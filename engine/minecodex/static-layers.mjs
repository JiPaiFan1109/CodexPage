import { validateWork } from './schema.mjs';
import { sampleMotion, sampleTrack } from './timeline.mjs';
import { createParticles } from './particles.mjs';
import { createTodoCard } from './todo-card.mjs';
import fortune from './fortune-cards.cjs';

const regions = ['full', 'side', 'main', 'front'];
const staticTypes = new Set(['gradient', 'shape', 'effect', 'text', 'clock', 'media', 'sprite', 'todo']);
const colorKeys = ['c1', 'c2', 'c3', 'color', 'color2'];
const plans = new WeakSet();
const animatedTracks = new WeakMap();
const hosts = new WeakSet();
const fonts = {
  sans: '"Microsoft YaHei UI", system-ui, sans-serif', serif: '"Noto Serif SC", SimSun, serif',
  kai: 'KaiTi, STKaiti, serif', round: 'YouYuan, "Microsoft YaHei UI", sans-serif',
  mono: '"Cascadia Code", Consolas, monospace',
};

export function planLayers(input, options) {
  return planWork(input, options, false);
}

export function planAnimatedLayers(input, options) {
  return planWork(input, options, true);
}

function clockLabels(now) {
  const hour = now.getHours();
  const date = `${now.getMonth() + 1}月${now.getDate()}日 周${'日一二三四五六'[now.getDay()]}`;
  return {
    ...fortune.fortuneLabels(now), 日期: date, date,
    时间: `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    问候: hour < 11 ? '早上好' : hour < 18 ? '下午好' : '晚上好',
  };
}

function planWork(input, { scene = 'home', time = 'day', now = new Date(), nickname, hostState = 'idle' } = {}, animate) {
  if (scene !== 'home' && scene !== 'chat' && !(animate && scene === 'launch')) throw new RangeError('Unsupported scene');
  if (time !== 'day' && time !== 'night') throw new RangeError('Unsupported static time');
  if (!Number.isFinite(now.getTime())) throw new RangeError('Invalid static clock time');
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  const work = result.work;
  const state = animate && ['thinking', 'done', 'error'].includes(hostState) ? hostState : 'idle';
  const palette = new Map(work.palette.map(({ id, v }) => [id, v]));
  palette.set('accent', work.theme.accent);
  const assets = new Map(work.assets.map(({ id, kind, builtin, eyes }) => [id,
    Object.freeze({ id, kind, ...(builtin && { builtin }), ...(eyes && { eyes }) })]));
  const replacements = { ...clockLabels(now),
    称呼: typeof nickname === 'string' ? nickname.slice(0, 20).toWellFormed() : work.meta.nick,
    作品名: work.meta.name };
  const layers = [];
  const tracks = new Map();
  const reactions = new Map();
  const liveText = new Map();
  for (const layer of work.layers) {
    const { id, type, name, region, x, y, w, h, opacity, rotate, scale, kblur, blend } = layer;
    const regionMatches = scene === 'launch' ? region === 'launch' : regions.includes(region);
    if (!layer.visible || !(staticTypes.has(type) || (animate && type === 'particles')) || !regionMatches || !layer.scenes.includes(scene) ||
        (layer.time !== 'all' && layer.time !== time)) continue;
    if (animate && scene !== 'launch') {
      const reaction = layer.react[state] ?? 'none';
      if (reaction === 'hide' || (reaction !== 'only' && Object.values(layer.react).includes('only'))) continue;
      reactions.set(id, reaction);
    }
    const props = { ...layer.props };
    for (const key of colorKeys) {
      if (props[key]?.startsWith('@')) props[key] = palette.get(props[key].slice(1));
    }
    if (type === 'text') {
      const template = props.text;
      const expand = labels => template.replace(/\{(问候|称呼|时间|日期|作品名|运势|宜|忌)\}/g, (_, key) => labels[key] ?? replacements[key]);
      props.text = expand(replacements);
      if (animate && /\{(?:时间|问候|日期|运势|宜|忌)\}/.test(template)) {
        liveText.set(id, {
          minute: /\{(?:时间|问候)\}/.test(template),
          daily: /\{(?:日期|运势|宜|忌)\}/.test(template),
          paint(node, labels) {
            const next = expand(labels);
            if (node.textContent !== next) node.textContent = next;
          },
        });
      }
    }
    // The to-do card borrows the work's panel look so it sits with the rest of the interface.
    if (type === 'todo') Object.assign(props, { panel: work.theme.panel, blur: work.theme.blur, radius: work.theme.radius, look: work.theme.look });
    if (type === 'clock') {
      Object.assign(props, { clock: replacements.时间, dateLabel: props.date ? replacements.date : '' });
      if (animate) liveText.set(id, { minute: true, paint(node, labels) {
        if (props.style === 'analog') setClockHands(node.firstElementChild, labels.时间);
        else node.firstChild.nodeValue = props.style === 'stack' ? labels.时间.replace(':', '\n') : labels.时间;
        if (props.date) node.lastElementChild.textContent = labels.date;
      } });
    }
    layers.push(Object.freeze({ id, type, name, region, x, y, w, h, opacity, rotate, scale, kblur, blend,
      props: Object.freeze(props), asset: assets.get(props.asset) ?? null }));
    const { motion } = layer;
    const animated = layer.kf || type === 'particles' || type === 'sprite' ||
      motion.enter !== 'none' || motion.loop !== 'none' || motion.parallax;
    const reaction = reactions.get(id);
    if (animate && (animated || scene === 'launch' || ['pulse', 'bounce', 'shake'].includes(reaction))) {
      tracks.set(id, { frames: layer.kf, curve: layer.kfEase, start: layer.start, end: layer.end, motion, reaction });
    }
  }
  layers.sort((left, right) => regions.indexOf(left.region) - regions.indexOf(right.region));
  const plan = Object.freeze({ scene, time, layers: Object.freeze(layers) });
  plans.add(plan);
  if (animate) animatedTracks.set(plan, { tracks, reactions, liveText, state, accent: work.theme.accent,
    launch: scene === 'launch', duration: scene === 'launch' ? work.launch.duration : work.loopLen });
  return plan;
}

function style(element, properties) {
  for (const [key, value] of Object.entries(properties)) element.style.setProperty(key, value);
}

const svgNamespace = 'http://www.w3.org/2000/svg';
const moon = 'M62 8a42 42 0 1 0 30 62A36 36 0 1 1 62 8z';
const landscape = {
  wave: ['M0 30 Q50 10 100 30 T200 30 T300 30 T400 30 V100 H0z', 'M0 50 Q50 32 100 50 T200 50 T300 50 T400 50 V100 H0z'],
  hills: ['M0 85 L80 55 L150 80 L220 50 L300 82 L400 60 V100 H0z', 'M0 70 L60 30 L110 60 L170 15 L240 65 L300 35 L360 60 L400 20 V100 H0z'],
};

const bolt = 'M58 4 20 56h24l-8 40 44-58H56z';
// Sunburst rays around the centre, reaching past the box so the burst fills a corner when it spins.
function rays(count = 18, radius = 75) {
  let path = '';
  const point = angle => `${(50 + Math.cos(angle) * radius).toFixed(1)} ${(50 + Math.sin(angle) * radius).toFixed(1)}`;
  for (let index = 0; index < count; index++) {
    const angle = index / count * Math.PI * 2;
    path += `M50 50L${point(angle)}L${point(angle + Math.PI / count)}Z`;
  }
  return path;
}

function svgNode(parent, tag, attributes) {
  const node = parent.ownerDocument.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

function drawShape(layer, p) {
  const color = p.color;
  if (p.kind === 'blob') {
    style(layer, { background: `radial-gradient(ellipse, ${color}, transparent 70%)`, filter: `blur(${p.blur / 4}px)` });
    return;
  }
  if (p.kind === 'beam' || p.kind === 'grid') {
    const background = p.kind === 'beam' ? `conic-gradient(from 149deg at 50% 0%, transparent 0deg, ${color} 32deg, transparent 65deg)` :
      `repeating-linear-gradient(0deg, ${color} 0 1px, transparent 1px 12%), repeating-linear-gradient(90deg, ${color} 0 1px, transparent 1px 12%)`;
    style(layer, { background });
    return;
  }
  if (p.kind === 'dots') {
    // Halftone dots fading towards the opposite corner; thick sets their spacing.
    const gap = 8 + p.thick * 4;
    const mask = 'linear-gradient(135deg, #000 10%, transparent 80%)';
    style(layer, { background: `radial-gradient(circle, ${color} 30%, transparent 33%) 0 0 / ${gap}px ${gap}px`,
      '-webkit-mask-image': mask, 'mask-image': mask });
    return;
  }
  const wide = Object.hasOwn(landscape, p.kind);
  const customView = { speech: '0 0 200 100', paper: '0 0 100 140', trail: '0 0 400 100', pitch: '0 0 400 100', birds: '0 0 100 40' };
  const viewBox = customView[p.kind] ?? (wide ? '0 0 400 100' : '0 0 100 100');
  const svg = svgNode(layer, 'svg', { width: '100%', height: '100%', viewBox,
    preserveAspectRatio: wide || Object.hasOwn(customView, p.kind) ? 'none' : 'xMidYMid meet' });
  if (wide) {
    const [front, back] = landscape[p.kind];
    svgNode(svg, 'path', { d: back, fill: p.color2 });
    svgNode(svg, 'path', { d: front, fill: color });
  } else if (p.kind === 'ring') {
    svgNode(svg, 'circle', { cx: 50, cy: 50, r: 46, fill: 'none', stroke: color, 'stroke-width': p.thick });
    svgNode(svg, 'circle', { cx: 50, cy: 50, r: 38, fill: 'none', stroke: color, 'stroke-width': p.thick * .4, opacity: .45 });
  } else if (p.kind === 'moon') {
    svgNode(svg, 'path', { d: moon, fill: color });
  } else if (p.kind === 'heart') {
    svgNode(svg, 'path', { d: 'M50 90C22 70 5 52 5 31 5 16 16 6 30 6c9 0 16 5 20 12 4-7 11-12 20-12 14 0 25 10 25 25 0 21-17 39-45 59z', fill: color });
  } else if (p.kind === 'bow') {
    svgNode(svg, 'path', { d: 'M45 54 34 90l10-5 6 10V58zM55 54l11 36-10-5-6 10V58z', fill: p.color2 });
    svgNode(svg, 'path', { d: 'M48 46C38 30 14 18 7 31c-6 12 2 32 18 32 11 0 18-8 23-17zM52 46c10-16 34-28 41-15 6 12-2 32-18 32-11 0-18-8-23-17z', fill: color });
    svgNode(svg, 'rect', { x: 43, y: 39, width: 14, height: 16, rx: 5, fill: p.color2 });
  } else if (p.kind === 'bolt') {
    svgNode(svg, 'path', { d: bolt, fill: color, stroke: p.color2, 'stroke-width': p.thick, 'stroke-linejoin': 'round' });
  } else if (p.kind === 'dumbbell') {
    svgNode(svg, 'rect', { x: 27, y: 45, width: 46, height: 10, rx: 2, fill: p.color2 });
    for (const x of [4, 90]) svgNode(svg, 'rect', { x, y: 42, width: 6, height: 16, rx: 2, fill: p.color2 });
    for (const x of [10, 80]) svgNode(svg, 'rect', { x, y: 20, width: 10, height: 60, rx: 4, fill: color });
    for (const x of [20, 73]) svgNode(svg, 'rect', { x, y: 28, width: 7, height: 44, rx: 3, fill: color });
  } else if (p.kind === 'burst') {
    svg.style.overflow = 'visible';
    svgNode(svg, 'path', { d: rays(), fill: color });
  } else if (p.kind === 'sun') {
    svgNode(svg, 'path', { d: 'M8 55a42 42 0 1 1 84 0Z', fill: color });
    for (let i = 0; i < 5; i++) {
      svgNode(svg, 'rect', { x: 12 + i * 6, y: 59 + i * 6, width: 76 - i * 12, height: 3, fill: p.color2 });
    }
  } else if (p.kind === 'speech') {
    svgNode(svg, 'path', { d: 'M14 4H186Q196 4 196 14V70Q196 80 186 80H52L28 97L36 80H14Q4 80 4 70V14Q4 4 14 4Z',
      fill: color, stroke: p.color2, 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' });
  } else if (p.kind === 'paper') {
    svgNode(svg, 'rect', { x: 2, y: 2, width: 96, height: 136, rx: 6, fill: color });
    svgNode(svg, 'rect', { x: 8, y: 8, width: 84, height: 124, rx: 3, fill: 'none', stroke: p.color2, 'stroke-width': 1.6 });
    svgNode(svg, 'rect', { x: 8, y: 8, width: 84, height: 24, fill: p.color2 });
    svgNode(svg, 'circle', { cx: 50, cy: 128, r: 3, fill: p.color2 });
  } else if (p.kind === 'orb') {
    svgNode(svg, 'circle', { cx: 50, cy: 50, r: 44, fill: color });
    svgNode(svg, 'circle', { cx: 46, cy: 46, r: 36, fill: p.color2, opacity: .8 });
  } else if (p.kind === 'plane') {
    svgNode(svg, 'path', { d: 'M4 46L96 8L62 92L48 60Z', fill: color });
    svgNode(svg, 'path', { d: 'M48 60L96 8L36 54ZM48 60L44 78L58 66Z', fill: p.color2 });
  } else if (p.kind === 'trail') {
    svgNode(svg, 'path', { d: 'M-10 80C60 80 90 20 150 30S240 90 300 60 380 20 410 24', fill: 'none',
      stroke: color, 'stroke-width': 2.4, 'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round' });
  } else if (p.kind === 'cup') {
    svgNode(svg, 'ellipse', { cx: 50, cy: 90, rx: 42, ry: 7, fill: color });
    svgNode(svg, 'path', { d: 'M78 44h6a11 11 0 0 1 0 22h-8', fill: 'none', stroke: color, 'stroke-width': 6 });
    svgNode(svg, 'path', { d: 'M22 34H78L72 80Q70 86 64 86H36Q30 86 28 80Z', fill: color });
    svgNode(svg, 'path', { d: 'M24 45Q36 42 49 45T76 45L72 78Q70 83 64 83H36Q31 83 29 78Z', fill: p.color2 });
  } else if (p.kind === 'birds') {
    svgNode(svg, 'path', { d: 'M4 20q6-8 12 0 6-8 12 0M31 11q5-8 10 0 5-8 10 0M52 28q5-8 10 0 5-8 10 0M71 16q6-8 12 0 6-8 12 0',
      fill: 'none', stroke: color, 'stroke-width': 2.2, 'stroke-linecap': 'round' });
  } else if (p.kind === 'ball') {
    svgNode(svg, 'circle', { cx: 50, cy: 50, r: 46, fill: color });
    svgNode(svg, 'path', { d: 'M50 29L69 43L62 65H38L31 43ZM50 29V5M69 43L93 35M62 65L77 87M38 65L23 87M31 43L7 35',
      fill: p.color2, stroke: p.color2, 'stroke-width': 3 });
  } else if (p.kind === 'pitch') {
    for (let y = 0; y < 100; y += 20) svgNode(svg, 'rect', { x: 0, y, width: 400, height: 20, fill: y % 40 ? p.color2 : color });
    svgNode(svg, 'path', { d: 'M132 4H268L397 100H3ZM200 4V100M170 27C158 47 241 47 230 27C220 14 180 14 170 27Z',
      fill: 'none', stroke: '#f2f4d4', 'stroke-width': 1.7, 'vector-effect': 'non-scaling-stroke' });
  } else {
    svgNode(svg, 'path', { d: 'M100 4 C70 10 52 22 30 40 M62 18 L76 37 M40 34 L17 50 M30 40 L39 65',
      fill: 'none', stroke: color, 'stroke-width': 2.5 });
    for (const [cx, cy] of [[30, 40], [62, 18], [76, 37], [17, 50], [39, 65]]) {
      svgNode(svg, 'circle', { cx, cy, r: 5, fill: p.color2 });
    }
  }
}

const grain = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><filter id="n"><feTurbulence baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100" height="100" filter="url(#n)"/></svg>')}")`;
function drawEffect(layer, p) {
  const tint = `color-mix(in srgb, ${p.color} ${p.amount * 100}%, transparent)`;
  if (p.kind === 'grain') style(layer, { 'background-image': grain, opacity: p.amount, 'mix-blend-mode': 'overlay' });
  else if (p.kind === 'scan') style(layer, { background: `repeating-linear-gradient(${tint} 0 1px, transparent 1px 3px)` });
  else if (p.kind === 'leak') style(layer, { background: `linear-gradient(125deg, ${tint}, transparent 45%), radial-gradient(at 90% 100%, ${tint}, transparent 40%)` });
  else style(layer, { background: `radial-gradient(ellipse, transparent 40%, ${tint})` });
}

function drawText(layer, type, p) {
  style(layer, { color: p.color, 'font-family': fonts[p.font], 'font-size': `${p.size}px`, 'white-space': 'pre-wrap',
    'overflow-wrap': 'anywhere', 'line-height': 1.15 });
  if (type === 'text') {
    style(layer, { 'font-weight': p.weight, 'letter-spacing': `${p.spacing}px`, 'text-align': p.align,
      'text-shadow': p.glow ? `0 0 ${p.glow * 14}px ${p.color}` : 'none' });
    layer.textContent = p.text;
    return;
  }
  if (p.style === 'analog') drawClockFace(layer, p.clock);
  else layer.textContent = p.style === 'stack' ? p.clock.replace(':', '\n') : p.clock;
  if (p.dateLabel) {
    const label = layer.ownerDocument.createElement('small');
    style(label, { display: 'block', opacity: .78 });
    label.textContent = p.dateLabel;
    layer.append(label);
  }
}

// A round clock face drawn in the clock colour; the hands follow the same minute labels as the digital clock.
function drawClockFace(layer, time) {
  const doc = layer.ownerDocument;
  style(layer, { display: 'flex', 'flex-direction': 'column', 'align-items': 'center', 'justify-content': 'center' });
  const face = doc.createElement('span');
  style(face, { position: 'relative', display: 'block', flex: 'none', width: '2.6em', height: '2.6em', 'border-radius': '50%',
    border: '.09em solid currentColor', 'box-sizing': 'border-box' });
  for (const [length, width] of [[.62, .1], [.92, .065]]) {
    const hand = doc.createElement('span');
    style(hand, { position: 'absolute', left: '50%', bottom: '50%', width: `${width}em`, height: `${length}em`,
      'margin-left': `${-width / 2}em`, background: 'currentColor', 'border-radius': '1em', 'transform-origin': '50% 100%' });
    face.append(hand);
  }
  const pin = doc.createElement('span');
  style(pin, { position: 'absolute', left: '50%', top: '50%', width: '.16em', height: '.16em', margin: '-.08em',
    'border-radius': '50%', background: 'currentColor' });
  face.append(pin);
  setClockHands(face, time);
  layer.append(face);
}
function setClockHands(face, time) {
  const [hour, minute] = time.split(':').map(Number);
  style(face.children[0], { transform: `rotate(${(hour % 12) * 30 + minute / 2}deg)` });
  style(face.children[1], { transform: `rotate(${minute * 6}deg)` });
}

const mediaMasks = {
  none: 'none', fadeb: 'linear-gradient(#000 55%, transparent)', fadel: 'linear-gradient(to left, #000 55%, transparent)',
  fadee: 'radial-gradient(#000 50%, transparent)', circle: 'radial-gradient(circle closest-side, #000 99%, transparent)',
};
// The part of a picture that a layer shows, and the size it is drawn at when there is room.
function drawnSize(type, p, bitmap) {
  const sw = bitmap.width / (type === 'sprite' ? p.cols : 1);
  const sh = bitmap.height / (type === 'sprite' ? p.rows : 1);
  const ratio = Math.min(1, 2048 / Math.max(sw, sh));
  return { sw, sh, width: Math.max(1, Math.floor(sw * ratio)), height: Math.max(1, Math.floor(sh * ratio)) };
}
// Every picture layer has a canvas of its own, also when several show the same picture. Up to four live companions
// get their whole sheet instead, which their gestures need, as long as a quarter of the budget stays for the others,
// or all that they need. When these need more than what is left, all of them become smaller alike.
function shareCanvases(layers, resolveBitmap, budget) {
  const areas = new Map();
  let room = 16 * 1024 * 1024, total = 0;
  const quarter = room / 4;
  for (const layer of layers) {
    const bitmap = (layer.type === 'media' || layer.type === 'sprite') && layer.asset?.kind === 'image' ? resolveBitmap(layer.asset.id) : null;
    if (!bitmap) continue;
    const { width, height } = drawnSize(layer.type, layer.props, bitmap);
    areas.set(layer, width * height);
    total += width * height;
  }
  for (const [layer, area] of areas) {
    if (!budget.mountCompanion || layer.type !== 'sprite' || !layer.props.live || budget.companions.size === 4) continue;
    const { width, height } = resolveBitmap(layer.asset.id);
    // Larger ones are refused by the companion itself (live-buddy.js).
    if (width * height > Math.min(2048 * 2048, room - Math.min(quarter, total - area))) continue;
    budget.companions.add(layer);
    room -= width * height;
    total -= area;
  }
  budget.scale = total > room ? Math.sqrt(room / total) : 1;
}
function drawMedia(layer, type, asset, p, resolveBitmap, budget, state) {
  const doc = layer.ownerDocument;
  const bitmap = asset?.kind === 'image' ? resolveBitmap(asset.id) : null;
  if (bitmap == null) {
    layer.dataset.minecodexPlaceholder = asset?.kind === 'video' ? 'video' : 'image';
    style(layer, { background: 'rgb(122 136 155 / 12%)' });
    return;
  }
  const Bitmap = doc.defaultView.ImageBitmap;
  if (!Bitmap || !(bitmap instanceof Bitmap) || !bitmap.width || !bitmap.height) throw new TypeError('Expected an open ImageBitmap');
  const sprite = type === 'sprite';
  const { sw, sh, ...full } = drawnSize(type, p, bitmap);
  const width = Math.max(1, Math.floor(full.width * budget.scale));
  const height = Math.max(1, Math.floor(full.height * budget.scale));
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  budget.canvases.push(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.imageSmoothingEnabled = !sprite || !p.pixel;
  const row = { thinking: p.rowThinking, done: p.rowDone, error: p.rowError }[state] ?? p.rowIdle;
  let previousFrame = -1;
  function paint(seconds, pointerX) {
    if (sprite && p.face) canvas.style.transform = pointerX < 0 ? 'scaleX(-1)' : '';
    const frame = sprite ? Math.floor(seconds * p.fps) % p.frames : 0;
    if (frame === previousFrame || !bitmap.width || !bitmap.height) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, frame * sw, sprite ? sh * row : 0, sw, sh, 0, 0, width, height);
    previousFrame = frame;
  }
  paint(0, 0);
  style(canvas, { display: 'block', width: '100%', height: '100%', 'object-fit': sprite ? 'fill' : p.fit,
    'image-rendering': sprite && p.pixel ? 'pixelated' : 'auto' });
  if (!sprite) style(canvas, { filter: mediaFilter(p),
    'border-radius': `${p.radius}%`, 'mask-image': mediaMasks[p.mask] });
  layer.append(canvas);
  if (sprite && (p.frames > 1 || p.face)) return paint;
}

// Chromium does not skip a filter that changes nothing. On a full-window picture
// it costs an extra offscreen pass each time anything on the page is redrawn.
export function mediaFilter({ bright, sat, hue, blur }) {
  return [bright !== 1 && `brightness(${bright})`, sat !== 1 && `saturate(${sat})`,
    hue !== 0 && `hue-rotate(${hue}deg)`, blur !== 0 && `blur(${blur}px)`].filter(Boolean).join(' ') || 'none';
}

function releaseCanvases(canvases) {
  for (const canvas of canvases) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function prepareVideo(layer, body, asset, props, videos, resolveVideo) {
  if (!resolveVideo || videos.length >= 3) return;
  const doc = body.ownerDocument;
  const view = doc.defaultView;
  const blob = resolveVideo(asset.id);
  if (blob == null) return;
  if (!(blob instanceof view.Blob) || blob.size < 1 || blob.size > 128 * 1024 * 1024 ||
      !['video/mp4', 'video/webm'].includes(blob.type)) throw new TypeError('Expected a bounded MP4 or WebM Blob');
  const video = doc.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.defaultPlaybackRate = props.rate;
  style(video, { width: '100%', height: '100%', display: 'block', 'object-fit': props.fit,
    filter: mediaFilter(props),
    'border-radius': `${props.radius}%`, 'mask-image': mediaMasks[props.mask] });
  body.append(video);
  videos.push({ video, blob, assetId: asset.id, rate: props.rate, layer });
}

function prepareVideoPlayback(doc, videos) {
  if (!videos.length) return { sync() {}, stop() {}, urls: new Map() };
  const view = doc.defaultView;
  const preference = view.matchMedia('(prefers-reduced-motion: reduce)');
  const urls = new Map();
  function release(video) {
    if (!urls.has(video)) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    view.URL.revokeObjectURL(urls.get(video));
    urls.delete(video);
  }
  function sync() {
    for (const { video, blob, rate, layer } of videos) {
      if (doc.hidden || preference.matches || layer.hidden) {
        release(video);
        continue;
      }
      try {
        if (!urls.has(video)) {
          const url = view.URL.createObjectURL(blob);
          urls.set(video, url);
          video.src = url;
        }
        video.playbackRate = rate;
        video.play().catch(() => {});
      } catch {
        // A media failure must not remove the other layers in this scene.
        video.pause();
      }
    }
  }
  function stop() {
    doc.removeEventListener('visibilitychange', sync);
    preference.removeEventListener('change', sync);
    visibility.disconnect();
    for (const video of urls.keys()) release(video);
  }
  const visibility = new view.MutationObserver(sync);
  try {
    doc.addEventListener('visibilitychange', sync);
    preference.addEventListener('change', sync);
    for (const { layer } of videos) visibility.observe(layer, { attributeFilter: ['hidden'] });
    return { sync, stop, urls };
  } catch (error) {
    stop();
    throw error;
  }
}

// From which second of the scene nothing shows through a video or beside it: when its entrance
// is over. Never while it moves, is see-through or has soft edges.
function solidFrom({ opacity, rotate, kblur, blend, props }, track, reaction) {
  const { frames, motion } = track ?? {};
  if (opacity < 1 || rotate || kblur || blend !== 'normal' ||
      props.fit === 'contain' || props.mask !== 'none' || props.radius || props.blur ||
      ['pulse', 'bounce', 'shake', 'blur'].includes(reaction) ||
      frames || (motion && (motion.parallax || !['none', 'flow'].includes(motion.loop)))) return Infinity;
  return !motion || motion.enter === 'none' ? 0 : motion.delay + motion.ed;
}

function reactionFilter(reaction, accent) {
  return {
    dim: 'brightness(.5) saturate(.7)', glow: `brightness(1.3) drop-shadow(0 0 14px ${accent})`,
    blur: 'blur(6px)', tint: 'hue-rotate(150deg) saturate(1.6)',
  }[reaction] ?? '';
}

function applyFrame(node, layer, animation, seconds, launch) {
  if (launch) {
    // Changing hidden also wakes the video playback observer.
    const hidden = seconds < animation.start || seconds >= animation.end;
    if (node.hidden !== hidden) node.hidden = hidden;
    if (hidden) return;
  }
  const { frames, curve } = animation;
  if (!frames) return;
  const sample = key => sampleTrack(frames[key], seconds, curve) ?? layer[key];
  if (frames.x) node.style.left = `${sample('x')}%`;
  if (frames.y) node.style.top = `${sample('y')}%`;
  if (frames.w) node.style.width = `${Math.max(0, sample('w'))}%`;
  if (frames.h) node.style.height = `${Math.max(0, sample('h'))}%`;
  if (frames.opacity) node.style.opacity = Math.min(1, Math.max(0, sample('opacity')));
  if (frames.rotate || frames.scale) node.style.transform = `rotate(${sample('rotate')}deg) scale(${Math.min(3, Math.max(.1, sample('scale')))})`;
  if (frames.kblur) node.style.filter = `blur(${Math.min(30, Math.max(0, sample('kblur')))}px) ${animation.filter}`;
}

function buildLayer(doc, layer, resolveBitmap, budget, painters, animated, scene, resolveVideo, takeCard) {
  const node = doc.createElement('div');
  node.dataset.minecodexLayer = layer.id;
  style(node, { position: 'absolute', left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.w}%`, height: `${layer.h}%`,
    opacity: layer.opacity, transform: `rotate(${layer.rotate}deg) scale(${layer.scale})`,
    filter: layer.kblur ? `blur(${layer.kblur}px)` : 'none', 'mix-blend-mode': layer.blend });
  const body = doc.createElement('div');
  style(body, { width: '100%', height: '100%' });
  const { type, props: p } = layer;
  if (type === 'gradient') {
    const start = p.kind === 'radial' ? 'ellipse' : p.kind === 'conic' ? `from ${p.angle}deg` : `${p.angle}deg`;
    style(body, { background: `${p.kind}-gradient(${start}, ${p.c1}, ${p.c2}, ${p.c3})` });
  } else if (type === 'shape') drawShape(body, p);
  else if (type === 'effect') drawEffect(body, p);
  else if (type === 'text' || type === 'clock') drawText(body, type, p);
  else if (type === 'todo') body.append(takeCard ? takeCard(layer) : createTodoCard(doc, p, null, { fonts }).node);
  else if (type === 'particles') {
    const count = Math.min(p.count, budget.particles);
    if (count && budget.particleLayers > 0) {
      budget.particles -= count;
      budget.particleLayers--;
      const canvas = doc.createElement('canvas');
      style(canvas, { display: 'block', width: '100%', height: '100%' });
      budget.canvases.push(canvas);
      painters.set(layer.id, createParticles(canvas, p, count));
      body.append(canvas);
    }
  }
  else {
    if (scene && type === 'media' && layer.asset?.kind === 'video') {
      prepareVideo(node, body, layer.asset, p, budget.videos, resolveVideo);
    }
    const companion = budget.companions.has(layer) ? budget.mountCompanion(body, layer, resolveBitmap(layer.asset.id), scene, budget) : null;
    const paint = companion || (body.firstElementChild ? null : drawMedia(body, type, layer.asset, p, resolveBitmap, budget, scene?.state));
    if (animated && paint) painters.set(layer.id, paint);
  }
  const filter = reactionFilter(scene?.reactions.get(layer.id), scene?.accent);
  if (filter) style(node, { filter: layer.kblur ? `blur(${layer.kblur}px) ${filter}` : filter });
  if (animated) {
    const motionNode = doc.createElement('div');
    style(motionNode, { width: '100%', height: '100%' });
    motionNode.append(body);
    node.append(motionNode);
  } else node.append(body);
  return node;
}

// The caller supplies a positioned overlay root and retains ownership of its ImageBitmaps.
// The optional --minecodex-sidebar-width CSS property describes the host's sidebar geometry.
// todo: the page's to-do store (todo-card.mjs). With it, 待办清单 layers become clickable cards above Codex.
export function mount(plan, root, { resolveBitmap = () => null, resolveVideo, onLaunchEnd, readTime = () => new Date(), todo, mountCompanion, quality } = {}) {
  if (root?.nodeType !== 1 || !root.ownerDocument.defaultView) throw new TypeError('Expected a browser overlay element');
  if (hosts.has(root)) throw new Error('Static layers are already mounted in this overlay');
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  let current = [];
  const renderer = root.hasAttribute('data-minecodex-overlay');
  let currentCanvases = [];
  let currentEvents;
  let stopAnimation = () => {};
  let readAnimationClock = () => ({ time: 0, reactionStart: 0 });
  let playback;
  let stopClock = () => {};
  let currentVideos = [];
  let wallpaperHidden = false;
  let disposed = false;
  let updating = false;
  // Cards survive re-renders (day and night, scene changes) so a half-typed task is kept.
  let todoCards = new Map();
  hosts.add(root);

  // Behind a video that fills the window the wallpaper keeps its own one still (renderer-inject.js).
  // Only a picture on screen counts, not sound alone. One that jumps back to its beginning still shows the last.
  function markWalls() {
    const { time } = readAnimationClock();
    for (const { video, layer, solid } of currentVideos) {
      const marked = video.hasAttribute('data-minecodex-wall');
      // Its part of the window cuts it off. The main part is the whole window while the side one is closed.
      const fills = [video, layer.parentElement].every(node => {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        return left < 1 && top < 1 && right > view.innerWidth - 1 && bottom > view.innerHeight - 1;
      });
      video.toggleAttribute('data-minecodex-wall', fills && time >= solid && !video.error && video.videoWidth > 0 &&
        video.readyState > (marked ? 0 : 1));
    }
    const hidden = currentVideos.some(({ video }) => video.hasAttribute('data-minecodex-wall'));
    if (hidden === wallpaperHidden) return;
    wallpaperHidden = hidden;
    doc.dispatchEvent(new view.Event('minecodex-wall'));
  }
  // The sidebar can open while a video stands still, which has nothing to tell then.
  const parts = view.ResizeObserver && new view.ResizeObserver(markWalls);

  function update(next, { carry = false, restartReaction = false } = {}) {
    if (disposed || updating) throw new Error('Static layer mount is unavailable');
    if (!plans.has(next)) throw new TypeError('Expected a plan from planLayers');
    updating = true;
    const budget = { canvases: [], particles: 300, particleLayers: 4, videos: [], companions: new Set(),
      events: new AbortController(), mountCompanion: renderer && next.scene !== 'launch' ? mountCompanion : null };
    shareCanvases(next.layers, resolveBitmap, budget);
    let nextStop = () => {};
    const clock = carry ? readAnimationClock() : { time: 0, reactionStart: 0 };
    if (restartReaction) clock.reactionStart = clock.time;
    let nextClock = () => ({ ...clock });
    let nextVideos;
    let nextStopClock = () => {};
    const nextCards = new Map();
    const createdCards = [];
    const cardMoves = [];
    try {
      function createContainer(plane, zIndex, interactive = false) {
        const container = doc.createElement('div');
        container.dataset.minecodexStatic = '';
        if (!interactive) {
          container.setAttribute('aria-hidden', 'true');
          container.inert = true;
        }
        style(container, { position: zIndex === undefined ? 'absolute' : 'fixed', inset: 0,
          overflow: 'hidden', isolation: 'isolate', 'pointer-events': 'none' });
        if (plane) container.dataset.minecodexPlane = plane;
        if (zIndex !== undefined) container.style.zIndex = zIndex;
        return container;
      }
      const split = renderer && next.scene !== 'launch';
      const background = split ? createContainer('background', -1) : createContainer(renderer ? 'opening' : undefined);
      const foreground = split ? createContainer('foreground', 2147483646) : null;
      const isWidget = layer => (layer.type === 'todo' && todo?.canSave) ||
        (layer.type === 'sprite' && layer.props.live && budget.mountCompanion);
      const atLowerEdge = layer => layer.type === 'sprite' && isWidget(layer) &&
        (layer.x <= 25 || layer.x >= 65) && layer.y >= 40;
      const lowerBuddies = next.layers.filter(atLowerEdge);
      const widgets = split && next.layers.some(isWidget) ?
        createContainer('widgets', 2147483646, true) : null;
      const containers = [background, foreground, widgets].filter(Boolean);
      const groups = new Map();
      const takeCard = layer => {
        const key = `${layer.id}|${JSON.stringify(layer.props)}`;
        let entry = todoCards.get(key);
        if (entry) {
          // Do not detach a live input until the entire new scene is ready.
          const marker = doc.createComment('todo');
          cardMoves.push({ marker, node: entry.node });
          nextCards.set(key, entry);
          return marker;
        }
        entry = createTodoCard(doc, layer.props, widgets ? todo : null, { fonts });
        createdCards.push(entry);
        nextCards.set(key, entry);
        return entry.node;
      };
      const animation = animatedTracks.get(next);
      const actors = [];
      const painters = new Map();
      const clockNodes = [];
      // Some layouts stack a small digital clock above a to-do list. Desktop
      // window controls occupy the top of that stack on current Codex builds.
      const upperList = layer => layer.type === 'todo' && layer.x >= 60 && layer.y <= 20;
      const clockAboveList = widgets && next.layers.find(layer =>
        layer.type === 'clock' && layer.props.style === 'digital' && layer.x >= 60 && layer.y <= 10 &&
        !animation?.tracks.get(layer.id)?.frames &&
        next.layers.some(item => upperList(item) && item.region === layer.region && item.y > layer.y));
      const clockSpace = clockAboveList ? Math.ceil(clockAboveList.props.size * (clockAboveList.props.date ? 2.2 : 1.2)) + 7 : 0;
      for (const layer of next.layers) {
        const target = widgets && isWidget(layer) ? widgets : layer.region === 'front' && foreground ? foreground : background;
        const groupKey = `${target === widgets ? 'widget:' : ''}${layer.region}`;
        if (!groups.has(groupKey)) {
          const group = doc.createElement('div');
          group.dataset.minecodexRegion = layer.region;
          style(group, { position: 'absolute', inset: 0, overflow: 'hidden' });
          if (layer.region === 'side') style(group, { right: 'auto', width: 'var(--minecodex-sidebar-width, 24%)' });
          if (layer.region === 'main') style(group, { left: 'var(--minecodex-sidebar-width, 24%)' });
          groups.set(groupKey, group);
          target.append(group);
        }
        // No motion, parallax or reaction may transform an interactive hit area.
        const track = target === widgets && layer.type === 'todo' ? null : animation?.tracks.get(layer.id);
        const node = buildLayer(doc, layer, resolveBitmap, budget, painters, track, animation, resolveVideo, takeCard);
        // Leave the native titlebar and composer operable on a short display.
        // Lists and companions can be paired on either side of the wallpaper.
        if (layer === clockAboveList) {
          style(node, { top: 'var(--minecodex-widget-top, ' + layer.y + '%)', height: clockSpace + 'px',
            width: 'max(110px, ' + layer.w + '%)', left: 'min(' + layer.x + '%, calc(100% - 120px))' });
        } else if (target === widgets && layer.type === 'todo') {
          const width = `min(420px, calc(100% - 20px), max(216px, ${layer.w}%))`;
          const space = upperList(layer) && layer.region === clockAboveList?.region ? clockSpace : 0;
          const top = `max(calc(var(--minecodex-widget-top, 0px) + ${space}px), ${layer.y}%)`;
          const paired = layer.y <= 20 && lowerBuddies.some(other => other.region === layer.region &&
            other.x < layer.x + layer.w && other.x + other.w > layer.x);
          const share = paired ? .52 : 1;
          node.style.container = 'mcTodo / size';
          style(node, { top, width, 'z-index': 1, left: `clamp(10px, ${layer.x}%, calc(100% - ${width} - 10px))`,
            overflow: 'clip', 'max-height': `max(0px, calc((var(--minecodex-widget-bottom, 100%) - ${top}) * ${share}))` });
        } else if (target === widgets && atLowerEdge(layer) && !track?.frames) {
          const bottom = 'var(--minecodex-widget-bottom, 100%)';
          const height = `min(${layer.h}%, calc((${bottom} - var(--minecodex-widget-top, 0px)) * .39))`;
          style(node, { height, top: `min(${layer.y}%, calc(${bottom} - ${height}))` });
        }
        groups.get(groupKey).append(node);
        const refreshText = animation?.liveText.get(layer.id);
        if (refreshText) clockNodes.push({
          ...refreshText, node: track ? node.firstElementChild.firstElementChild : node.firstElementChild,
        });
        const paint = painters.get(layer.id);
        if (track && (layer.type !== 'particles' || paint)) {
          actors.push({ node, layer, track: { ...track, filter: reactionFilter(track.reaction, animation.accent) }, paint });
        }
      }
      if (disposed) throw new Error('Static layer mount was unmounted during update');
      for (const entry of budget.videos) {
        entry.previous = currentVideos.find(item => item.layer.dataset.minecodexLayer === entry.layer.dataset.minecodexLayer &&
          item.assetId === entry.assetId && item.blob === entry.blob);
        // A clip that is already playing has made its entrance. Other layers of a new scene replay theirs.
        entry.entered = Boolean(entry.previous && (!carry || entry.previous.entered));
        const actor = actors.find(({ node }) => node === entry.layer);
        if (actor && entry.entered) actor.track.motion = { ...actor.track.motion, enter: 'none' };
        const layer = next.layers.find(({ id }) => id === entry.layer.dataset.minecodexLayer);
        // A WebM video can have holes of its own. During the opening a layer comes in at its own time.
        entry.solid = entry.blob.type === 'video/mp4' ? (animation?.launch ? actor.track.start : 0) +
          solidFrom(layer, actor?.track, animation?.reactions.get(layer.id)) : Infinity;
        for (const type of ['timeupdate', 'emptied', 'error']) entry.video.addEventListener(type, markWalls);
      }
      if (actors.length) {
        const animationRun = animateScene(doc, view, animation, actors, onLaunchEnd, clock, quality);
        nextStop = animationRun.stop;
        nextClock = animationRun.readClock;
      }
      nextVideos = prepareVideoPlayback(doc, budget.videos);
      nextStopClock = scheduleLiveText(doc, view, clockNodes, readTime);
      root.append(...containers);
      for (const { marker, node } of cardMoves) {
        if (marker.parentNode.moveBefore && node.isConnected && marker.isConnected) {
          marker.parentNode.moveBefore(node, marker);
          marker.remove();
        } else marker.replaceWith(node);
      }
      currentEvents?.abort();
      currentEvents = budget.events;
      for (const container of current) container.remove();
      current = containers;
      if (renderer && next.scene === 'launch' && typeof root.showPopover === 'function') {
        // The native title bar and sidebar may live outside the shell's stacking context.
        root.setAttribute('popover', 'manual');
        root.showPopover();
      }
      if (playback) {
        for (const entry of budget.videos) {
          const { previous } = entry;
          delete entry.previous;
          if (!previous) continue;
          previous.video.style.cssText = entry.video.style.cssText;
          previous.video.defaultPlaybackRate = entry.rate;
          entry.video.replaceWith(previous.video);
          entry.video = previous.video;
          if (playback.urls.has(entry.video)) {
            nextVideos.urls.set(entry.video, playback.urls.get(entry.video));
            playback.urls.delete(entry.video);
          }
        }
      }
      stopClock();
      stopClock = nextStopClock;
      stopAnimation();
      stopAnimation = nextStop;
      readAnimationClock = nextClock;
      playback?.stop();
      playback = nextVideos;
      currentVideos = budget.videos;
      parts?.disconnect();
      for (const { layer } of currentVideos) parts?.observe(layer.parentElement);
      nextVideos.sync();
      markWalls();
      releaseCanvases(currentCanvases);
      currentCanvases = budget.canvases;
      for (const [key, entry] of todoCards) if (!nextCards.has(key)) entry.dispose();
      todoCards = nextCards;
    } catch (error) {
      budget.events.abort();
      for (const entry of createdCards) entry.dispose();
      nextStop();
      nextVideos?.stop();
      nextStopClock();
      releaseCanvases(budget.canvases);
      throw error;
    } finally {
      updating = false;
    }
  }

  function unmount() {
    if (disposed) return;
    disposed = true;
    stopAnimation();
    currentEvents?.abort();
    playback?.stop();
    stopClock();
    parts?.disconnect();
    currentVideos = [];
    if (renderer && root.hasAttribute('popover')) {
      if (root.matches(':popover-open')) root.hidePopover();
      root.removeAttribute('popover');
    }
    for (const container of current) container.remove();
    current = [];
    markWalls();
    releaseCanvases(currentCanvases);
    currentCanvases = [];
    for (const entry of todoCards.values()) entry.dispose();
    todoCards = new Map();
    hosts.delete(root);
  }

  try { update(plan); } catch (error) {
    unmount();
    throw error;
  }
  return Object.freeze({ update, unmount });
}

function scheduleLiveText(doc, view, updates, readTime) {
  if (!updates.length) return () => {};
  const hasClock = updates.some(update => update.minute);
  const hasCalendar = updates.some(update => update.daily);
  let timer;
  function sync() {
    if (timer !== undefined) view.clearTimeout(timer);
    timer = undefined;
    if (doc.hidden) return;
    const now = readTime();
    const labels = clockLabels(now);
    // The right time is content, not motion: it also changes with reduced motion.
    for (const { paint, node } of updates) paint(node, labels);
    // Use the next local midnight so a daylight-saving change cannot drift the card.
    const delay = hasClock ? 60000 - (now.getTime() % 60000)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
    timer = view.setTimeout(sync, delay);
  }
  sync();
  doc.addEventListener('visibilitychange', sync);
  if (hasCalendar) view.addEventListener('focus', sync);
  return () => {
    if (timer !== undefined) view.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', sync);
    if (hasCalendar) view.removeEventListener('focus', sync);
  };
}

function animateScene(doc, view, { launch, duration }, actors, onLaunchEnd, { time: startTime, reactionStart }, quality) {
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = null;
  let time = startTime;
  let last = null;
  const paintInterval = 1 / 30;
  const paintTolerance = .0011;
  let nextPaint = startTime + paintInterval;
  let nextPointerPaint = 0;
  let launchEnded = false;
  const pointer = { x: 0, y: 0 };
  let pendingPointer;
  const parallax = actors.some(({ track, layer, paint }) =>
    track.motion.parallax || (paint && layer.type === 'sprite' && layer.props.face));
  // The wrapper's entrance/reaction, keyframes and canvas have independent lifetimes.
  // A live canvas must not keep resampling every finished entrance in the scene.
  for (const actor of actors) {
    const { motion, reaction } = actor.track;
    actor.motionEnd = reaction === 'pulse' || (motion.speed > 0 && motion.loop !== 'none') ? Infinity :
      Math.max(reaction === 'shake' || reaction === 'bounce' ? reactionStart + .9 : 0,
        motion.enter === 'none' ? 0 : motion.delay + motion.ed);
  }
  const continuous = actors.some(({ track, layer, paint }) => track.frames ||
    (paint && (layer.type === 'sprite' ? paint.live || layer.props.frames > 1 : layer.props.speed > 0)));
  const motionEnd = Math.max(0, ...actors.map(actor => actor.motionEnd));
  const particles = actors.filter(({ layer, paint }) => layer.type === 'particles' && layer.props.speed > 0 && paint);
  const shareFrames = actors.some(({ layer, paint, track, motionEnd }) => track.frames || motionEnd === Infinity ||
    (layer.type === 'sprite' && paint && (paint.live || layer.props.frames > 1)));
  let level, nextParticle, nextBuddy;
  const surface = actors[0].node.parentElement.parentElement;
  function move(event) {
    if (!active()) return;
    pendingPointer = { x: event.clientX, y: event.clientY };
    if (frame === null) frame = view.requestAnimationFrame(paintPointer);
  }
  function readPointer() {
    if (!pendingPointer) return;
    const { left, top, width, height } = surface.getBoundingClientRect();
    const x = (pendingPointer.x - left) / width;
    const y = (pendingPointer.y - top) / height;
    pendingPointer = undefined;
    pointer.x = x >= 0 && x <= 1 ? (x * 2 - 1) * width * .024 : 0;
    pointer.y = y >= 0 && y <= 1 ? (y * 2 - 1) * width * .016 : 0;
  }
  function resetPointer() {
    pendingPointer = undefined;
    pointer.x = pointer.y = 0;
  }
  function leave() {
    resetPointer();
    if (active() && frame === null) frame = view.requestAnimationFrame(paintPointer);
  }
  const render = (seconds, elapsed = seconds, drawParticles = true, drawBuddy = true) => {
    if (launch && seconds >= duration) {
      for (const { node } of actors) node.hidden = true;
      return;
    }
    readPointer();
    for (const actor of actors) {
      const { node, layer, track } = actor;
      if (launch || track.frames) applyFrame(node, layer, track, seconds, launch);
      if (node.hidden) continue;
      let paint = actor.paint;
      if (paint && ((!drawParticles && layer.type === 'particles' && layer.props.speed > 0) ||
          (!drawBuddy && paint.live && !paint.interacting?.()))) paint = null;
      const speed = track.reaction === 'speed' ? 2.6 : 1;
      if (actor.settled && !motion.matches) {
        paint?.(elapsed * speed, pointer.x);
        continue;
      }
      const body = node.firstElementChild;
      const localTime = launch ? Math.max(0, elapsed - track.start) : elapsed;
      const reactionTime = launch ? localTime : Math.max(0, elapsed - reactionStart);
      const m = motion.matches ? null : sampleMotion(track.motion, localTime, speed);
      if (m) {
        if (track.reaction === 'pulse') m.opacity *= .725 + .275 * Math.cos(reactionTime * Math.PI / .7);
        else if (track.reaction === 'bounce' && reactionTime < .7) m.scale *= 1 + .14 * Math.sin(reactionTime * Math.PI / .7);
        else if (track.reaction === 'shake' && reactionTime < .9) m.x += 2 * Math.sin(reactionTime * 8 * Math.PI / .9) * (1 - reactionTime / .9);
      }
      const strength = track.motion.parallax;
      body.style.transform = m ? `translate(${pointer.x * strength}px, ${pointer.y * strength}px) translate(${m.x}%, ${m.y}%) rotate(${m.rotation}deg) scale(${m.scale})` : '';
      body.style.opacity = m ? m.opacity : '';
      body.style.filter = m?.blur ? `blur(${m.blur}px)` : '';
      const content = body.firstElementChild;
      // The dots' repeat size is their spacing. Only shift their origin
      // during flow, and keep the authored size even under reduced motion.
      const dots = layer.type === 'shape' && layer.props.kind === 'dots';
      if (!dots) content.style.backgroundSize = m?.flow == null ? '' : '220% 220%';
      content.style.backgroundPosition = m?.flow == null ? (dots ? '0 0' : '') : `${m.flow * 100}% ${30 + m.flow * 40}%`;
      actor.settled = !motion.matches && !strength && localTime >= actor.motionEnd;
      paint?.(motion.matches ? 0 : elapsed * speed, pointer.x);
    }
  };
  function completeLaunch(outcome) {
    if (!launch || launchEnded) return;
    launchEnded = true;
    // The callback can unmount or replace the scene. Deliver after the frame ends.
    view.queueMicrotask(() => { if (launchEnded) onLaunchEnd?.(outcome); });
  }
  const active = () => !doc.hidden && !motion.matches && (!launch || time < duration);
  const needsTick = () => active() && (launch || continuous || time < motionEnd);
  function paintPointer(now) {
    frame = null;
    if (!active()) return;
    const seconds = now / 1000;
    if (seconds + paintTolerance < nextPointerPaint) {
      frame = view.requestAnimationFrame(paintPointer);
      return;
    }
    // Pointer-only scenes keep their animation clock paused.
    if (seconds - nextPointerPaint >= paintInterval) nextPointerPaint = seconds;
    nextPointerPaint += paintInterval;
    render(launch ? time : time % duration, time);
  }
  function tick(now) {
    frame = null;
    if (!active()) return;
    if (last !== null) time += (now - last) / 1000;
    last = now;
    quality?.sample(now);
    const nextLevel = quality?.level ?? 'fine';
    if (level !== nextLevel) {
      level = nextLevel;
      const origin = nextPaint - paintInterval;
      nextParticle = origin + (level === 'balanced' ? 1 / 20 : 1 / 15);
      nextBuddy = origin + 1 / 15;
    }
    const paintScene = time + paintTolerance >= nextPaint || !needsTick();
    // In a mixed scene, align the 20 Hz layer with the existing 30 Hz paints.
    // Independent 20 + 30 Hz clocks would otherwise dirty the window up to 40 times/s.
    const drawParticles = level === 'fine' || ((!shareFrames || paintScene) && time + paintTolerance >= nextParticle);
    const drawBuddy = level !== 'eco' || time + paintTolerance >= nextBuddy;
    if (level !== 'fine' && drawParticles) {
      const fps = level === 'balanced' ? 20 : 15;
      nextParticle += (1 + Math.floor((time + paintTolerance - nextParticle) * fps)) / fps;
    }
    if (paintScene) {
      // Keep the cadence across display frames and skip missed slots after a stall.
      nextPaint += Math.max(1, Math.floor((time + paintTolerance - nextPaint) / paintInterval) + 1) * paintInterval;
      if (level === 'eco' && drawBuddy) nextBuddy += (1 + Math.floor((time + paintTolerance - nextBuddy) * 15)) / 15;
      render(launch ? Math.min(time, duration) : time % duration, time, drawParticles, drawBuddy);
    } else if (level !== 'fine' && drawParticles) {
      // A particle-only scene can use evenly spaced 20 Hz paints.
      for (const { paint, track } of particles) paint(time * (track.reaction === 'speed' ? 2.6 : 1));
    }
    if (needsTick()) frame = view.requestAnimationFrame(tick);
    else if (time >= duration) completeLaunch('completed');
  }
  function sync() {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    last = null;
    level = undefined;
    quality?.interrupt();
    nextPaint = time + paintInterval;
    nextPointerPaint = 0;
    if (doc.hidden || motion.matches) resetPointer();
    if (motion.matches) {
      render(launch ? duration : 0);
      completeLaunch('reduced-motion');
    }
    if (active()) {
      render(launch ? time : time % duration, time);
      if (needsTick()) frame = view.requestAnimationFrame(tick);
    }
  }
  function stop() {
    launchEnded = false;
    if (frame !== null) view.cancelAnimationFrame(frame);
    doc.removeEventListener('visibilitychange', sync);
    motion.removeEventListener('change', sync);
    if (parallax) {
      doc.removeEventListener('pointermove', move);
      doc.documentElement.removeEventListener('pointerleave', leave);
    }
  }
  try {
    // sync() already draws the initial frame unless the document starts hidden.
    if (doc.hidden && !motion.matches) render(launch ? time : time % duration, time);
    doc.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    if (parallax) {
      doc.addEventListener('pointermove', move, { passive: true });
      doc.documentElement.addEventListener('pointerleave', leave);
    }
    sync();
    return { stop, readClock: () => ({ time, reactionStart }) };
  } catch (error) {
    stop();
    throw error;
  }
}
