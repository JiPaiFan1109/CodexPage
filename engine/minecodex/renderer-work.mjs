import { connectRendererHost } from './renderer-host.mjs';
import { validateWork } from './schema.mjs';
import { drawSlimeSheet } from './slime-sheet.mjs';
import { createTodoStore } from './todo-card.mjs';
import { createAnimationQuality } from './animation-quality.mjs';

const MAX_PIXELS = 16 * 1024 * 1024;
const MIN_PIXELS = 512 * 512; // For all pictures together that sprite sheets leave no room for.
const MAX_EDGE = 2048; // No picture layer is ever drawn larger than this.

// 'high' only looks at the nearest pixels. It breaks up fine lines unless a much smaller picture is halved first.
async function shrink(view, bitmap, ratio) {
  while (ratio < 1) {
    const step = ratio > .5 ? ratio : .5, larger = bitmap;
    try {
      bitmap = await view.createImageBitmap(larger, { resizeWidth: Math.max(1, Math.floor(larger.width * step)),
        resizeHeight: Math.max(1, Math.floor(larger.height * step)), resizeQuality: step === .5 ? 'medium' : 'high' });
    } finally { larger.close(); }
    ratio /= step;
  }
  return bitmap;
}

function embeddedBlob(view, data) {
  const comma = data.indexOf(',');
  const type = data.slice(5, comma - ';base64'.length);
  const encoded = view.atob(data.slice(comma + 1));
  const bytes = Uint8Array.from(encoded, character => character.charCodeAt(0));
  return new view.Blob([bytes], { type });
}

// These options are captured by the shell's observers, styles and controls.
// Pure layer edits keep that shell, its task input and all decoded media alive.
function hostKey(work) {
  const visible = work.layers.filter(l => l.visible);
  return JSON.stringify([
    work.theme, visible.find(l => l.type === 'sendButton'),
    visible.some(l => l.type === 'todo'),
    visible.some(l => l.type === 'sprite' && l.props.live && l.region !== 'launch'),
    visible.some(l => l.type === 'particles' && l.props.speed && l.region !== 'launch'),
    visible.some(l => l.react.error !== 'none'),
  ]);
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
  // A sprite sheet is cut along its pixels. Other pictures may become smaller, also one that is a whole companion.
  const sheetIds = layers => layers.filter(l => l.visible && l.type === 'sprite' && l.props.cols * l.props.rows > 1).map(l => l.props.asset);
  const sheets = new Set(sheetIds(work.layers));
  const smaller = new Set();
  // While loading: where every picture came from, with its ratio and pixels at the size it is drawn.
  const pictures = new Map();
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

  // The decoded pictures share one budget. Sprite sheets come first. All others share what is left evenly,
  // and at least a little, instead of losing the last ones.
  function share() {
    let fixed = 0, flexible = 0;
    for (const { sheet, pixels } of pictures.values()) {
      if (sheet) fixed += pixels;
      else flexible += pixels;
    }
    return { fixed, part: fixed + flexible <= MAX_PIXELS ? 1 : Math.min(1, Math.sqrt(Math.max(MIN_PIXELS, MAX_PIXELS - fixed) / flexible)) };
  }

  async function keep(id, source) {
    const bitmap = await view.createImageBitmap(source), sheet = sheets.has(id);
    const ratio = sheet ? 1 : Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    pictures.set(id, { source, sheet, ratio, pixels: bitmap.width * bitmap.height * ratio ** 2 });
    const { fixed, part } = share();
    if (sheet && fixed > MAX_PIXELS) {
      pictures.delete(id);
      bitmap.close();
      throw new RangeError('Decoded work image budget exceeded');
    }
    if (sheet || part === 1) {
      if (ratio < 1) smaller.add(id);
      bitmaps.set(id, await shrink(view, bitmap, ratio));
    } else bitmap.close();
    if (part === 1) return;
    // Resizing the first ones again for every later one would blur them. They wait until all sizes are known.
    for (const [key, picture] of pictures) {
      if (picture.sheet) continue;
      bitmaps.get(key)?.close();
      bitmaps.delete(key);
    }
  }

  async function keepWaiting() {
    const { part } = share();
    if (part < 1) for (const [id, { source, sheet, ratio }] of pictures) {
      if (sheet) continue;
      signal?.throwIfAborted();
      try {
        smaller.add(id);
        bitmaps.set(id, await shrink(view, await view.createImageBitmap(source), ratio * part));
      } catch (error) { options.onError?.(error); }
    }
    pictures.clear();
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
        await keep(asset.id, source);
      } catch (error) {
        signal?.throwIfAborted();
        options.onError?.(error);
      } finally {
        delete asset.data;
      }
    }
    await keepWaiting();
    signal?.throwIfAborted();
    if (options.canMount && !options.canMount()) {
      release();
      return null;
    }
    let todoStore;
    let signature = hostKey(work);
    let quality = createAnimationQuality(view, work, options.quality);
    function attach(next, target, opening, animation) {
      if (next.layers.some(l => l.type === 'todo' && l.visible) && typeof options.saveTodo === 'function') {
        todoStore ??= createTodoStore({ state: options.todo, save: options.saveTodo, load: options.loadTodo });
      }
      return connectRendererHost(next, target, contract, {
        ...options, quality: animation, todoStore, releaseOpening, playOpening: opening,
        resolveBitmap: id => bitmaps.get(id) ?? options.resolveBitmap?.(id),
        resolveVideo: id => videos.get(id) ?? options.resolveVideo?.(id),
      });
    }
    let host = attach(work, root, options.playOpening, quality);
    function update(input) {
      const { ok, work: next } = validateWork(input);
      if (!ok || signal?.aborted || (options.canMount && !options.canMount())) return false;
      // A picture that is used as a sprite sheet now has to be read again in its full size.
      if (sheetIds(next.layers).some(id => smaller.has(id))) return false;
      const key = hostKey(next);
      if (signature === key) return host.updateLayers(next);
      // A different host control needs new listeners, not another media transfer.
      const animation = createAnimationQuality(view, next, quality.status());
      const replacement = attach(next, root.ownerDocument.createElement('div'), false, animation);
      host.dispose();
      host = replacement;
      quality = animation;
      signature = key;
      return true;
    }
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
    return Object.freeze({ refresh: () => host.refresh(), update, dispose, get quality() { return quality; },
      get started() { return host.started; } });
  } catch (error) {
    release();
    throw error;
  }
}
