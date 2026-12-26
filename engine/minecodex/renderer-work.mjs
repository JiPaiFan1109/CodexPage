import { connectRendererHost } from './renderer-host.mjs';
import { validateWork } from './schema.mjs';
import { drawSlimeSheet } from './slime-sheet.mjs';
import { createTodoStore } from './todo-card.mjs';
import { createAnimationQuality } from './animation-quality.mjs';

const MAX_PIXELS = 16 * 1024 * 1024;
const MAX_EDGE = 2048; // No picture layer is ever drawn larger than this.

// 'high' only looks at the nearest pixels. It breaks up fine lines unless a much smaller picture is halved first.
// The cells of a sprite sheet keep whole pixels, so nothing of one can get into the next.
async function shrink(view, bitmap, ratio, [cols, rows] = [1, 1]) {
  // An exotic combination of grids may not fit even one pixel per cell. Never enlarge the picture to fit it.
  const cells = (edge, count) => count * Math.floor(edge / count) || Math.max(1, Math.floor(edge));
  const width = cells(bitmap.width * ratio, cols), height = cells(bitmap.height * ratio, rows);
  while (ratio < 1) {
    const last = ratio >= .5, larger = bitmap;
    try {
      bitmap = await view.createImageBitmap(larger, { resizeWidth: last ? width : cells(larger.width / 2, cols),
        resizeHeight: last ? height : cells(larger.height / 2, rows), resizeQuality: ratio > .5 ? 'high' : 'medium' });
    } finally { larger.close(); }
    ratio = last ? 1 : ratio * 2;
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
  // How companions are cut, by picture: a sprite sheet into its cells. A live one can also be a single picture.
  function gridOf(layers) {
    // A copy can use another grid. The shared bitmap must divide evenly for both, in either layer order.
    const multiple = (a, b) => { let n = a; while (n % b) n += a; return n; };
    const cuts = new Map();
    for (const layer of layers) {
      if (!layer.visible || layer.type !== 'sprite') continue;
      const { asset, cols, rows, live } = layer.props;
      const single = cols * rows === 1;
      if (!asset || single && !live) continue;
      const [x, y, whole] = cuts.get(asset) ?? [1, 1, false];
      cuts.set(asset, [multiple(x, cols), multiple(y, rows), whole || single]);
    }
    return cuts;
  }
  const grids = gridOf(work.layers);
  // The pictures that became smaller, and the cells that was done for.
  const smaller = new Map();
  // While loading: where every picture came from, what it is, with its ratio and pixels at the size it is drawn.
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

  // The decoded pictures share one budget, and none is left out. The companions of buddy-art.js are cut at fixed
  // places, so they keep their size. They are small. Of the rest, a quarter is for photos and wallpapers, which often
  // fill the window, or all that they need. Sprite sheets only become smaller when they do not fit beside that. What
  // they leave goes to the others again.
  function share() {
    const need = { fixed: 0, sheet: 0, other: 0 };
    for (const { kind, pixels } of pictures.values()) need[kind] += pixels;
    const room = MAX_PIXELS - need.fixed, kept = Math.min(room / 4, need.other);
    const part = (kind, pixels) => Math.min(1, Math.sqrt(pixels / need[kind]));
    return { fixed: 1, sheet: part('sheet', room - kept), other: part('other', Math.max(kept, room - need.sheet)) };
  }

  async function keep({ id, eyes }, source) {
    const bitmap = await view.createImageBitmap(source), { width, height } = bitmap;
    const grid = grids.get(id), kind = grid?.[2] && view.MineCodexArt?.identify(width, height, eyes) ? 'fixed' :
      grid && grid[0] * grid[1] > 1 ? 'sheet' : 'other';
    const ratio = kind === 'other' ? Math.min(1, MAX_EDGE / Math.max(width, height)) : 1;
    pictures.set(id, { source, kind, grid, ratio, pixels: width * height * ratio ** 2 });
    const parts = share();
    // Resizing the first ones again for every later one would blur them. They wait until all sizes are known.
    for (const [key, picture] of pictures) {
      if (parts[picture.kind] === 1) continue;
      bitmaps.get(key)?.close();
      bitmaps.delete(key);
    }
    if (parts[kind] === 1) {
      if (ratio < 1) smaller.set(id, String(grid));
      bitmaps.set(id, await shrink(view, bitmap, ratio));
    } else bitmap.close();
  }

  async function keepWaiting() {
    const parts = share();
    for (const [id, { source, kind, grid, ratio }] of pictures) {
      if (parts[kind] === 1) continue;
      signal?.throwIfAborted();
      try {
        smaller.set(id, String(grid));
        bitmaps.set(id, await shrink(view, await view.createImageBitmap(source), ratio * parts[kind], grid));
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
        await keep(asset, source);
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
      // A picture that became smaller has to be read again when a companion cuts it in another way now.
      for (const [id, grid] of gridOf(next.layers)) if (smaller.has(id) && smaller.get(id) !== String(grid)) return false;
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
