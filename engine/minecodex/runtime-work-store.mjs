import { createAssetStore } from './asset-store.mjs';
import { createWorkStore } from './work-store.mjs';
import { openRuntimeMedia } from './runtime-media.mjs';
import { readTodo, writeTodo } from './todo-store.mjs';
import { MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS, readPictureDimensions } from '../scripts/image-metadata.mjs';

// A small file can describe a picture that fills the memory of Codex when it is decoded.
function assertDecodable(type, bytes) {
  const { width, height } = (type.startsWith('image/') && readPictureDimensions(bytes)) || { width: 0, height: 0 };
  if (Math.max(width, height) > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw new RangeError('Picture is too large to decode');
  }
}

// Whether a picture covers everything behind it. Only file types that say so
// themselves count; an unreadable header is treated as transparent.
export function opaqueImage(type, bytes) {
  if (type === 'image/jpeg') return true;
  if (type === 'image/webp') {
    const chunk = bytes.toString('latin1', 12, 16);
    if (chunk === 'VP8 ') return true;
    if (chunk === 'VP8L') return bytes.length > 25 && bytes[20] === 0x2f && !(bytes[24] & 0x10);
    return chunk === 'VP8X' && bytes.length > 21 && !(bytes[20] & 0x10);
  }
  if (type !== 'image/png' || bytes.length < 33 || ![0, 2, 3].includes(bytes[25])) return false;
  for (let at = 33; at + 12 <= bytes.length;) {
    const chunk = bytes.toString('latin1', at + 4, at + 8);
    if (chunk === 'tRNS') return false;
    if (chunk === 'IDAT') return true;
    at += 12 + bytes.readUInt32BE(at);
  }
  return false;
}

// A full-page still shared by both routes is also the wallpaper during a
// remount or fade. Conditional layers, decorations and cutouts need the
// original wallpaper behind them. Never use the opening movie as a backdrop.
export async function readWorkBackdrop(stateRoot, id, maxBytes) {
  const { work } = await createWorkStore(stateRoot).load(id);
  const walls = work.layers.filter(layer =>
    layer.visible && layer.type === 'media' && layer.part !== 'mine' && layer.region === 'full' &&
    layer.scenes.includes('home') && layer.scenes.includes('chat') && layer.time === 'all' &&
    layer.x <= 0 && layer.y <= 0 && layer.x + layer.w >= 100 && layer.y + layer.h >= 100 &&
    layer.opacity === 1 && layer.scale >= 1 && !layer.rotate && !layer.kf && layer.blend === 'normal' &&
    ['cover', 'fill'].includes(layer.props.fit) && layer.props.mask === 'none' && !layer.props.radius &&
    !Object.values(layer.react).some(value => value === 'hide' || value === 'only'));
  // Later layers cover earlier ones, so look from the top for a picture that hides
  // everything behind it. A background somebody chose counts as one, whatever its file
  // says: many PNG files have an alpha channel without a single hole. Without any, take
  // the first cropped picture, as it always was. A lost picture does not hide the others.
  const base = walls.find(wall => wall.props.fit === 'cover');
  let fallback = null, failure;
  for (const wall of walls.toReversed()) {
    const art = work.assets.find(asset => asset.id === wall.props.asset);
    if (!art || art.kind !== 'image' || art.anim || art.builtin || art.size > maxBytes) continue;
    let still;
    try { still = await readStill(stateRoot, art, maxBytes); }
    catch (error) {
      if (!['missing-asset', 'validation-failed', 'too-large'].includes(error.code)) throw error;
      failure = error;
      continue;
    }
    if (still && (wall.part === 'bg' || opaqueImage(still.type, still.bytes))) return still;
    if (wall === base) fallback = still;
  }
  if (!fallback && failure) throw failure;
  return fallback;
}

async function readStill(stateRoot, art, maxBytes) {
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
  const readAsset = await createAssetStore(stateRoot).prepareRuntimeAssets(work.assets.filter(asset => referenced.has(asset.id)));
  // Inline art goes to the page with the work. One that is refused is asked for like a file instead, and fails there.
  const refused = new Map();
  for (const asset of work.assets) {
    if (!asset.data) continue;
    const [header, body] = asset.data.split(',');
    try { assertDecodable(header.slice(5), Buffer.from(body, 'base64')); }
    catch (error) { refused.set(asset.id, error); delete asset.data; }
  }
  const loadAsset = async id => {
    if (refused.has(id)) throw refused.get(id);
    const media = await readAsset(id);
    if (media) assertDecodable(media.type, media.bytes);
    return media;
  };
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
