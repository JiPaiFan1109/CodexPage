import { connectRendererHost } from './renderer-host.mjs';
import { validateWork } from './schema.mjs';
import { drawSlimeSheet } from './slime-sheet.mjs';
import { createTodoStore } from './todo-card.mjs';
import { createAnimationQuality } from './animation-quality.mjs';

function embeddedBlob(view, data) {
  const comma = data.indexOf(',');
  const type = data.slice(5, comma - ';base64'.length);
  const encoded = view.atob(data.slice(comma + 1));
  const bytes = Uint8Array.from(encoded, character => character.charCodeAt(0));
  return new view.Blob([bytes], { type });
}

// The renderer owns only the resources it decodes from the portable work.
export async function openRendererWork(input, root, contract, options = {}) {
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  const work = result.work;
  const view = root?.ownerDocument?.defaultView;
  if (!view || root.parentNode) throw new TypeError('Expected a detached browser overlay');
  const bitmaps = new Map();
  const videos = new Map();
  const referenced = new Set();
  const openingOnly = new Set();
  for (const layer of work.layers) {
    if (!layer.visible || !layer.props.asset) continue;
    (layer.region === 'launch' ? openingOnly : referenced).add(layer.props.asset);
  }
  for (const id of referenced) openingOnly.delete(id);
  // A delayed shell can appear tomorrow or after a reduced-motion change. Only
  // skip the transfer when the caller or the work has disabled the opening.
  if (options.playOpening !== false && work.launch.when !== 'never') {
    for (const id of openingOnly) referenced.add(id);
  }
  let remainingPixels = 16 * 1024 * 1024;
  let remainingBytes = 384 * 1024 * 1024;
  const { signal } = options;

  function release() {
    for (const bitmap of bitmaps.values()) bitmap.close();
    bitmaps.clear();
    videos.clear();
  }

  function releaseOpening() {
    for (const id of openingOnly) {
      bitmaps.get(id)?.close();
      bitmaps.delete(id);
      videos.delete(id);
    }
    openingOnly.clear();
  }

  try {
    for (const asset of work.assets) {
      signal?.throwIfAborted();
      if (!referenced.has(asset.id)) {
        delete asset.data;
        continue;
      }
      try {
        const source = asset.builtin === 'slime' ? drawSlimeSheet(root.ownerDocument) :
          asset.data ? embeddedBlob(view, asset.data) : await options.loadAsset?.(asset.id, signal);
        signal?.throwIfAborted();
        if (source == null) continue;
        if (asset.builtin !== 'slime') {
          if (!(source instanceof view.Blob) || !source.type.startsWith(`${asset.kind}/`) ||
              source.size < 1 || source.size > Math.min(128 * 1024 * 1024, remainingBytes)) {
            throw new RangeError('Invalid runtime asset type or size');
          }
          remainingBytes -= source.size;
        }
        if (asset.kind === 'video') {
          videos.set(asset.id, source);
          continue;
        }
        const bitmap = await view.createImageBitmap(source);
        const pixels = bitmap.width * bitmap.height;
        if (pixels > remainingPixels) {
          bitmap.close();
          throw new RangeError('Decoded work image budget exceeded');
        }
        remainingPixels -= pixels;
        bitmaps.set(asset.id, bitmap);
      } catch (error) {
        signal?.throwIfAborted();
        options.onError?.(error);
      } finally {
        delete asset.data;
      }
    }
    signal?.throwIfAborted();
    if (options.canMount && !options.canMount()) {
      release();
      return null;
    }
    // One task list per applied work, shared by every scene session the host starts.
    const hasTodo = work.layers.some(layer => layer.type === 'todo' && layer.visible);
    const todoStore = hasTodo && typeof options.saveTodo === 'function' ?
      createTodoStore({ state: options.todo, save: options.saveTodo, load: options.loadTodo }) : undefined;
    const quality = createAnimationQuality(view, work, options.quality);
    const host = connectRendererHost(work, root, contract, {
      ...options,
      quality,
      todoStore,
      releaseOpening,
      resolveBitmap: id => bitmaps.get(id) ?? options.resolveBitmap?.(id),
      resolveVideo: id => videos.get(id) ?? options.resolveVideo?.(id),
    });
    function dispose() {
      signal?.removeEventListener('abort', dispose);
      try { host.dispose(); }
      finally { release(); }
    }
    signal?.addEventListener('abort', dispose, { once: true });
    if (signal?.aborted) {
      dispose();
      signal.throwIfAborted();
    }
    return Object.freeze({ refresh: host.refresh, dispose, quality });
  } catch (error) {
    release();
    throw error;
  }
}
