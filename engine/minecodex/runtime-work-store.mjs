import { createAssetStore } from './asset-store.mjs';
import { createWorkStore } from './work-store.mjs';
import { openRuntimeMedia } from './runtime-media.mjs';
import { readTodo, writeTodo } from './todo-store.mjs';

// A full-page still shared by both routes is also the wallpaper during a
// remount or fade. Conditional layers, decorations and cutouts need the
// original wallpaper behind them. Never use the opening movie as a backdrop.
export async function readWorkBackdrop(stateRoot, id, maxBytes) {
  const { work } = await createWorkStore(stateRoot).load(id);
  const wall = work.layers.find(layer =>
    layer.visible && layer.type === 'media' && layer.part !== 'mine' && layer.region === 'full' &&
    layer.scenes.includes('home') && layer.scenes.includes('chat') && layer.time === 'all' &&
    layer.x <= 0 && layer.y <= 0 && layer.x + layer.w >= 100 && layer.y + layer.h >= 100 &&
    layer.opacity === 1 && layer.scale >= 1 && !layer.rotate && !layer.kf && layer.blend === 'normal' &&
    layer.props.fit === 'cover' && layer.props.mask === 'none' && !layer.props.radius &&
    !Object.values(layer.react).some(value => value === 'hide' || value === 'only'));
  const art = wall && work.assets.find(asset => asset.id === wall.props.asset);
  if (!art || art.kind !== 'image' || art.anim || art.builtin || art.size > maxBytes) return null;
  const { data } = art.data ? art : await createAssetStore(stateRoot).readEmbedded(art.id, maxBytes);
  const match = /^data:(image\/(?:webp|jpeg|png));base64,/.exec(data);
  if (!match) return null;
  const bytes = Buffer.from(data.slice(match[0].length), 'base64');
  return bytes.length <= maxBytes ? { type: match[1], bytes } : null;
}

export async function prepareRuntimeWork(stateRoot, id) {
  const store = createWorkStore(stateRoot);
  const { work, revision } = await store.load(id);
  const lastDay = await store.lastLaunchDay(id);
  const referenced = new Set(work.layers.filter(layer => layer.visible).map(layer => layer.props.asset));
  const loadAsset = await createAssetStore(stateRoot).prepareRuntimeAssets(work.assets.filter(asset => referenced.has(asset.id)));
  // The resolver is tied to this work snapshot, even if another editor saves later.
  return {
    id,
    work,
    revision,
    lastDay,
    loadAsset,
    openAsset: id => openRuntimeMedia(loadAsset, id),
    markPlayed: day => store.markLaunchDay(id, day),
    // Tasks of the 待办清单 layer, kept on this computer apart from the work.
    todo: work.layers.some(layer => layer.type === 'todo') ? await readTodo(stateRoot) : null,
    loadTodo: () => readTodo(stateRoot),
    saveTodo: state => writeTodo(stateRoot, state),
  };
}
