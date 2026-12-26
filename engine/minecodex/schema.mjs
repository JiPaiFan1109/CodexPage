export const SCHEMA_VERSION = 1;

const MiB = 1024 * 1024;
const MAX_LAYERS = 300;
export const MAX_ASSETS = 64;
export const MAX_INLINE_ASSET = 4 * MiB;
export const MAX_INLINE_WORK = 16 * MiB;
const MAX_EXTERNAL_ASSET = 1024 * MiB;
export const MAX_WORK_JSON_BYTES = 24 * MiB;
const fonts = ['sans', 'serif', 'kai', 'round', 'mono'];
const scenes = ['launch', 'home', 'chat'];
const hexPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const idPattern = /^[a-z0-9]{1,16}$/i;
const assetIdPattern = /^a[A-Za-z0-9]{1,16}$/;
const blockedIds = new Set(['constructor', 'prototype', '__proto__']);
const activeText = /<\/?[a-z!][^>]*>|\b(?:https?|ftp|file|javascript|vbscript|data|blob)\s*:|\b(?:url|expression)\s*\(|@import\b|\bwww\.|(?:^|\s)(?:[a-z]:[\\/]|\\\\|\/(?:[^\s/]+\/)+)/iu;
const variables = new Set(['问候', '称呼', '时间', '日期', '作品名', '运势', '宜', '忌']);
const imageMime = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
const videoMime = new Set(['video/mp4', 'video/webm']);

function record(value) {
  if (value === null || typeof value !== 'object') return null;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value : null;
}

function own(source, key) {
  return source == null ? undefined : Object.getOwnPropertyDescriptor(source, key)?.value;
}

function boundedArray(value, limit) {
  if (!Array.isArray(value)) return [];
  const items = [];
  for (let index = 0; index < Math.min(limit, value.length); index++) items.push(own(value, index));
  return items;
}

const one = (fallback, ...choices) => value => choices.includes(value) ? value : fallback;
const bool = fallback => value => typeof value === 'boolean' ? value : fallback;
const decimal = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
function numeric(value) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.length <= 64 && decimal.test(value) ? Number(value) : undefined;
}
const num = (fallback, min, max) => value => {
  const number = numeric(value);
  if (number === undefined) return fallback;
  return Math.min(max, Math.max(min, Number.isFinite(number) ? number : 0));
};
const integer = (fallback, min, max) => value => Math.trunc(num(fallback, min, max)(value));
const hex = fallback => value => typeof value === 'string' && hexPattern.test(value) ? value : fallback;
const font = fallback => one(fallback, ...fonts);
const color = fallback => (value, { palette }) => {
  if (typeof value === 'string' && value.startsWith('@') && palette.has(value.slice(1))) return value;
  return hex(fallback)(value);
};
const id = (value, pattern = idPattern) => typeof value === 'string' && pattern.test(value) && !blockedIds.has(value) ? value : null;

function text(limit, fallback = '', interpolate = false) {
  return value => {
    if (typeof value !== 'string') return fallback;
    let clean = value.slice(0, limit).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').toWellFormed();
    // A text layer can contain a pasted web address mid-sentence. Strip
    // that address without weakening the existing checks for active content.
    if (interpolate && /\b(?:https?|ftp):|\bwww\./iu.test(clean)) clean = clean.replace(/\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>{}，。！？；、（）【】“”]+/giu, '').replace(/[ \t]+(?=[，。！？；、])/g, '').trim();
    if (activeText.test(clean) || /[{}]/.test(clean) && !interpolate) return fallback;
    if (interpolate) {
      const token = /\{([^{}]*)\}/g;
      if (/[{}]/.test(clean.replace(token, ''))) return fallback;
      clean = clean.replace(token, (match, key) => variables.has(key) ? match : '');
    }
    return clean || fallback;
  };
}

function fields(input, rules, context) {
  const source = record(input);
  return Object.fromEntries(Object.entries(rules).map(([key, normalize]) => [key, normalize(own(source, key), context)]));
}

const attribution = { name: text(60), author: text(40) };
function normalizeAttribution(value) {
  const entry = fields(value, attribution);
  return entry.name || entry.author ? entry : null;
}
const metaRules = {
  name: text(60, '未命名作品'), author: text(40), desc: text(140),
  tags: value => [...new Set(boundedArray(value, 6).map(text(12)).filter(Boolean))],
  license: one('remix', 'remix', 'params'), nick: text(20, '你'),
  remixOf: normalizeAttribution,
};
const themeRules = {
  ink: one('dark', 'dark', 'light'), accent: hex('#7fb2ff'), panel: hex('#0e1a2e'),
  panelA: num(.5, 0, 1), sideA: num(.35, 0, 1), blur: num(18, 0, 40), radius: num(14, 0, 30),
  font: font('sans'), bubble: one('glass', 'soft', 'line', 'glass', 'none'),
  input: one('glow', 'card', 'line', 'glow'), hideGreeting: bool(false),
  // Which built-in theme the editor's quick settings applied last; '' means none or hand-made.
  // Built-in themes, older built-in names kept for saved works, or a local theme read from the user's theme folder.
  look: value => typeof value === 'string' && /^(?:night|sakura|term|fortune|plain|kawaii|macho|bit|pitch|hoop|girl|ninja|ukiyo|aurora|gallery-[a-z]{3,15}|local-[a-f0-9]{12})$/.test(value) ? value : '',
};
const launchRules = {
  duration: num(4.5, 1, 12), skip: bool(true), when: one('always', 'always', 'daily', 'never'),
  // The launch animation picked in quick settings. A theme's own opening is named after the theme (its look key);
  // 'theme' is kept for older works that followed their theme.
  style: value => typeof value === 'string' && /^(?:term|bit|gallery-[a-z]{3,15})$/.test(value) ? value : one('theme', 'theme', 'stars', 'petal', 'boot', 'video', 'custom', 'greet', 'cat', 'coffee', 'fortune', 'plane', 'battery', 'sunrise', 'anya', 'focus', 'kickoff',
    'daybreak', 'soft-rain', 'nightfall', 'signal', 'switch-on', 'mail-in', 'sync-in', 'check-in', 'route-in', 'spark-in')(value),
};
const motionRules = {
  enter: one('fade', 'none', 'fade', 'rise', 'drop', 'zoom', 'grow', 'blur', 'left', 'right'),
  ed: num(.8, 0, 10), delay: num(0, 0, 10),
  loop: one('none', 'none', 'float', 'breathe', 'drift', 'sway', 'spin', 'pulse', 'flow'),
  speed: num(1, 0, 10), parallax: num(0, -2, 2),
};
const reaction = one('none', 'none', 'glow', 'dim', 'blur', 'speed', 'pulse', 'bounce', 'shake', 'tint', 'hide', 'only');
const reactRules = { thinking: reaction, done: reaction, error: reaction };
const transformRules = {
  x: num(0, -1000, 1000), y: num(0, -1000, 1000), w: num(100, 0, 1000), h: num(100, 0, 1000),
  opacity: num(1, 0, 1), rotate: num(0, -180, 180), scale: num(1, .1, 3), kblur: num(0, 0, 30),
};
const layerRules = {
  visible: bool(true), locked: bool(false), region: one('full', 'full', 'side', 'main', 'front', 'launch'),
  scenes: value => {
    const selected = [...new Set(boundedArray(value, scenes.length).filter(scene => scenes.includes(scene)))];
    return selected.length ? selected : ['home'];
  },
  time: one('all', 'all', 'day', 'night'), ...transformRules,
  blend: one('normal', 'normal', 'screen', 'multiply', 'overlay', 'soft-light', 'lighten', 'color-dodge', 'difference'),
  start: num(0, 0, 12), end: num(4, 0, 12), kfEase: one('smooth', 'smooth', 'linear', 'back', 'step'),
  // Who owns the layer: the applied theme, the user, or the user's own background picture.
  part: one('theme', 'theme', 'mine', 'bg'),
};
const resource = (value, { assets }) => assets.has(value) ? value : null;
const spriteResource = (value, { assets }) => assets.get(value)?.kind === 'image' ? value : null;
const layerTypes = {
  gradient: ['渐变背景', { kind: one('linear', 'linear', 'radial', 'conic'),
    c1: color('#0b1a33'), c2: color('#1d3b66'), c3: color('#3a2d5c'), angle: num(160, 0, 360), flow: num(0, 0, 1) }],
  media: ['图片或视频', { asset: resource, fit: one('cover', 'cover', 'contain', 'fill'),
    bright: num(1, 0, 2), sat: num(1, 0, 2), hue: num(0, -180, 180), blur: num(0, 0, 30),
    radius: num(0, 0, 50), mask: one('none', 'none', 'fadeb', 'fadel', 'fadee', 'circle'), rate: num(1, .25, 2) }],
  shape: ['装饰', { kind: one('blob', 'blob', 'ring', 'moon', 'sun', 'grid', 'wave', 'hills', 'beam', 'branch', 'heart', 'bow',
    'bolt', 'dumbbell', 'dots', 'burst', 'cloud', 'ball', 'bball', 'hoop', 'pitch', 'stands', 'court', 'shuriken', 'roofs',
    'greatwave', 'seigaiha', 'seal', 'aurora', 'peaks', 'pines', 'orb', 'cup', 'battery', 'plane', 'trail', 'birds', 'paper', 'speech'),
    color: color('#4fb3ff'), color2: color('#1b4f86'), blur: num(30, 0, 80), thick: num(2, .5, 6) }],
  particles: ['粒子', { kind: one('star', 'star', 'rain', 'snow', 'petal', 'firefly', 'bubble', 'ember', 'steam', 'confetti'),
    count: integer(80, 0, 300), speed: num(1, 0, 3), size: num(1, .3, 3), wind: num(0, -1, 1), color: color('#ffffff') }],
  text: ['文字', { text: text(2000, '写点什么', true), font: font('sans'), size: num(32, 8, 120),
    weight: value => one(600, 300, 400, 500, 600, 700, 900)(numeric(value)), color: color('#ffffff'), spacing: num(0, -2, 30),
    glow: num(0, 0, 1.5), align: one('left', 'left', 'center', 'right'), typing: bool(false) }],
  clock: ['时钟', { style: one('digital', 'digital', 'stack', 'analog'), color: color('#ffffff'),
    size: num(22, 8, 80), font: font('mono'), date: bool(true) }],
  effect: ['效果', { kind: one('vignette', 'vignette', 'grain', 'scan', 'leak'), amount: num(.5, 0, 1), color: color('#000000') }],
  sprite: ['伙伴', { asset: spriteResource, cols: integer(8, 1, 16), rows: integer(9, 1, 16),
    frames: integer(6, 1, 16), fps: integer(8, 1, 24), rowIdle: integer(0, 0, 15), rowThinking: integer(7, 0, 15),
    rowDone: integer(3, 0, 15), rowError: integer(5, 0, 15), face: bool(true), pixel: bool(false),
    // 灵动伙伴: the picture breathes, sways, follows the pointer and acts out Codex's state (2026-11-18).
    live: bool(false) }],
  sendButton: ['发送按钮', { icon: one('arrow', 'arrow', 'ball', 'plane', 'bolt', 'spark', 'drop', 'flag', 'term', 'image', 'tide', 'apex', 'moth', 'orbit', 'blaze', 'seal', 'knot', 'prompt', 'mist', 'coil', 'gust', 'beat', 'summit'),
    color: color('#ffffff'), color2: color('@accent'), feedback: one('pulse', 'pulse', 'flight', 'kick', 'ripple', 'sparks', 'glitch', 'none'),
    asset: (value, context) => context.assets.get(value)?.anim ? null : spriteResource(value, context) }],
  // A to-do list card on the Codex home page. The work keeps only its look; the tasks themselves stay on this computer.
  todo: ['待办清单', { title: text(24, '今日待办'), font: font('sans'), size: num(14, 11, 22),
    color: color('#ffffff'), color2: color('#ff5fa2'), glass: num(.6, 0, 1) }],
};

export function matchesMediaHeader(mime, payload) {
  const bytes = atob(payload.slice(0, 48));
  switch (mime) {
    case 'image/png': return bytes.startsWith('\x89PNG\r\n\x1a\n');
    case 'image/jpeg': return bytes.startsWith('\xff\xd8\xff');
    case 'image/gif': return bytes.startsWith('GIF87a') || bytes.startsWith('GIF89a');
    case 'image/webp': return bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
    case 'image/avif': return bytes.slice(4, 8) === 'ftyp' && /^(?:avif|avis)$/.test(bytes.slice(8, 12));
    case 'video/mp4': return bytes.slice(4, 8) === 'ftyp';
    case 'video/webm': return bytes.startsWith('\x1a\x45\xdf\xa3');
    default: return false;
  }
}

function embeddedAsset(value, kind, remaining) {
  if (typeof value !== 'string' || value.length > Math.ceil(Math.min(remaining, MAX_INLINE_ASSET) / 3) * 4 + 48) return null;
  const header = /^data:([a-z0-9/]+);base64,/.exec(value);
  if (!header || !(kind === 'video' ? videoMime : imageMime).has(header[1])) return null;
  const payload = value.slice(header[0].length);
  if (!payload.length || payload.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  const size = payload.length / 4 * 3 - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0);
  return size <= remaining && size <= MAX_INLINE_ASSET && matchesMediaHeader(header[1], payload) ? { data: value, size } : null;
}

// Companions drawn by the editor itself: asset id -> [name, sheet width, sheet height].
const builtinAssets = { aslime: ['slime', 512, 630], agirl: ['girl', 768, 640], afootballer: ['footballer', 768, 640],
  aballer: ['baller', 768, 640], aninja: ['ninja', 768, 640], acat: ['cat', 768, 640] };
function normalizeAssets(value) {
  const assets = new Map();
  const inlineSources = new Map();
  for (const item of boundedArray(value, MAX_ASSETS)) {
    const source = record(item);
    const assetId = id(own(source, 'id'), assetIdPattern);
    if (!assetId || assets.has(assetId)) continue;
    const asset = { id: assetId, ...fields(source, {
      name: text(80, '素材'), kind: one('image', 'image', 'video'), anim: bool(false),
      size: integer(0, 0, MAX_EXTERNAL_ASSET), w: integer(0, 0, 16384), h: integer(0, 0, 16384),
    }) };
    // Where a companion picture's eyes are (fractions of the picture) and its skin colour, so a 灵动伙伴 can close them
    // while asleep: "cx,cy,rx,ry;cx,cy,rx,ry;#rrggbb" (2026-11-19).
    const eyes = own(source, 'eyes');
    if (typeof eyes === 'string' && /^(?:0?\.\d{1,3},){3}0?\.\d{1,3};(?:0?\.\d{1,3},){3}0?\.\d{1,3};#[0-9a-f]{6}(?:;(?:0?\.\d{1,3},){2}0?\.\d{1,3})?$/i.test(eyes)) asset.eyes = eyes;
    const builtin = Object.hasOwn(builtinAssets, assetId) && builtinAssets[assetId][0] === own(source, 'builtin') ? builtinAssets[assetId] : null;
    if (builtin) {
      Object.assign(asset, { builtin: builtin[0], kind: 'image', anim: false, size: 0, w: builtin[1], h: builtin[2] });
    } else {
      inlineSources.set(assetId, own(source, 'data'));
    }
    assets.set(assetId, asset);
  }
  return { assets, inlineSources };
}

function attachReferencedMedia(assets, inlineSources, layers) {
  const referenced = new Set([...layers.values()].map(layer => layer.props.asset));
  let remaining = MAX_INLINE_WORK;
  for (const [assetId, source] of inlineSources) {
    if (!referenced.has(assetId)) continue;
    const asset = assets.get(assetId);
    const embedded = embeddedAsset(source, asset.kind, remaining);
    if (!embedded) continue;
    remaining -= embedded.size;
    Object.assign(asset, embedded);
  }
}

function normalizePalette(value) {
  const palette = new Map();
  for (const item of boundedArray(value, 24)) {
    const source = record(item);
    const colorId = id(own(source, 'id'));
    if (!colorId || colorId === 'accent' || palette.has(colorId)) continue;
    palette.set(colorId, { id: colorId, ...fields(source, { name: text(20, '颜色'), v: hex('#888888') }) });
  }
  return palette;
}

function keyframes(value) {
  const source = record(value);
  const tracks = {};
  for (const [key, normalize] of Object.entries(transformRules)) {
    const frames = new Map();
    for (const item of boundedArray(own(source, key), 100)) {
      const point = record(item);
      if (!point) continue;
      const t = num(0, 0, 60)(own(point, 't'));
      const v = normalize(own(point, 'v'));
      frames.set(t, { t, v });
    }
    if (frames.size) tracks[key] = [...frames.values()].sort((left, right) => left.t - right.t);
  }
  return tracks;
}

function normalizeLayers(value, context) {
  const layers = new Map();
  let hasSendButton = false;
  let hasTodo = false;
  for (const item of boundedArray(value, MAX_LAYERS)) {
    const source = record(item);
    const type = own(source, 'type');
    const layerId = id(own(source, 'id'));
    if (!layerId || layers.has(layerId) || typeof type !== 'string' || !Object.hasOwn(layerTypes, type)) continue;
    if (type === 'sendButton' && hasSendButton) continue;
    if (type === 'todo' && hasTodo) {
      context.repairs.todo = true;
      continue;
    }
    const [defaultName, rules] = layerTypes[type];
    const layer = { id: layerId, type, name: text(40, defaultName)(own(source, 'name')), ...fields(source, layerRules),
      props: fields(own(source, 'props'), rules, context),
      motion: fields(own(source, 'motion'), motionRules), react: fields(own(source, 'react'), reactRules) };
    layer.end = Math.max(layer.start, layer.end);
    // Whose words the name is: of the file that the layer was made from, or of the user or a published work. Older
    // works do not tell.
    const named = own(source, 'named');
    if (named === 'file' || named === 'user') layer.named = named;
    if (type === 'sprite') {
      layer.props.frames = Math.min(layer.props.frames, layer.props.cols);
      for (const key of ['rowIdle', 'rowThinking', 'rowDone', 'rowError']) layer.props[key] = Math.min(layer.props[key], layer.props.rows - 1);
    } else if (type === 'sendButton') {
      layer.scenes = ['home', 'chat'];
      layer.region = 'front';
      if (layer.props.icon !== 'image') layer.props.asset = null;
      if (layer.props.icon === 'image' && !layer.props.asset) layer.props.icon = 'arrow';
      hasSendButton = true;
    }
    if (type === 'todo') {
      hasTodo = true;
      // A clickable layer must remain visible and inside the composer's safe area.
      if (layer.opacity < .65 || layer.scale > 1 || layer.rotate || layer.kblur || own(source, 'kf')) context.repairs.todo = true;
      layer.opacity = Math.max(.65, layer.opacity);
      layer.scale = Math.min(1, layer.scale);
      layer.rotate = layer.kblur = 0;
    }
    const tracks = type === 'todo' ? {} : keyframes(own(source, 'kf'));
    if (Object.keys(tracks).length) layer.kf = tracks;
    layers.set(layerId, layer);
  }
  return layers;
}

const openLayerFields = new Set([...Object.keys(transformRules), 'start', 'end']);
function isOpenParameter(key, layers, palette) {
  if (key === 'meta.nick') return true;
  const parts = key.split('.');
  if (parts[0] === 'theme' && parts.length === 2) return Object.hasOwn(themeRules, parts[1]);
  const ref = parts[1]?.startsWith('#') ? parts[1].slice(1) : null;
  if (parts[0] === 'palette') return parts.length === 3 && parts[2] === 'v' && palette.has(ref);
  if (parts[0] !== 'layers' || !layers.has(ref)) return false;
  const [,, group, property] = parts;
  if (parts.length === 3) return openLayerFields.has(group);
  if (parts.length !== 4) return false;
  const rules = group === 'props' ? layerTypes[layers.get(ref).type][1] :
    group === 'motion' ? motionRules : group === 'react' ? reactRules : null;
  return rules !== null && property !== 'asset' && Object.hasOwn(rules, property);
}

function normalizeParams(value, layers, palette) {
  const params = new Map();
  for (const item of boundedArray(value, 40)) {
    const source = record(item);
    const key = own(source, 'key');
    if (typeof key !== 'string' || key.length > 80 || params.has(key) || !isOpenParameter(key, layers, palette)) continue;
    params.set(key, { key, label: text(24, '参数')(own(source, 'label')) });
  }
  return [...params.values()];
}

export function migrateWork(input, repairs = {}) {
  const root = record(input);
  if (!root) throw new TypeError('Work must be a JSON object');
  const version = own(root, 'v');
  if (version !== SCHEMA_VERSION) throw new RangeError('Unsupported MineCodex work version');
  const rawLayers = own(root, 'layers');
  if (!Array.isArray(rawLayers) || !record(own(root, 'meta')) || !record(own(root, 'theme'))) {
    throw new TypeError('Work must include layers, meta and theme');
  }
  if (rawLayers.length > MAX_LAYERS) throw new RangeError('Work exceeds 300 layers');
  // Refuse oversize works before normalization can quietly detach a referenced image.
  if (Array.isArray(own(root, 'assets')) && root.assets.length > MAX_ASSETS) throw new RangeError('Work exceeds 64 assets');
  const palette = normalizePalette(own(root, 'palette'));
  const { assets, inlineSources } = normalizeAssets(own(root, 'assets'));
  const layers = normalizeLayers(rawLayers, { assets, repairs, palette: new Set(['accent', ...palette.keys()]) });
  attachReferencedMedia(assets, inlineSources, layers);
  const rawMeta = own(root, 'meta');
  const meta = fields(rawMeta, metaRules);
  const origin = normalizeAttribution(own(rawMeta, 'origin'));
  if (origin) meta.origin = origin;
  return {
    v: SCHEMA_VERSION, meta, theme: fields(own(root, 'theme'), themeRules),
    launch: fields(own(root, 'launch'), launchRules), layers: [...layers.values()],
    params: normalizeParams(own(root, 'params'), layers, palette), assets: [...assets.values()],
    palette: [...palette.values()], loopLen: num(8, 1, 60)(own(root, 'loopLen')),
  };
}

export function validateWork(input) {
  try {
    const repairs = {};
    const work = migrateWork(input, repairs);
    return { ok: true, work, errors: [], ...(repairs.todo && { todoAdjusted: true }) };
  } catch (error) {
    return { ok: false, work: null, errors: [error.message] };
  }
}
