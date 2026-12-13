import sendArtwork from '../../engine/minecodex/send-marks.cjs';
// Local presets are standalone works, ordered by the same manifest as the host.
import { readCatalog } from '../../engine/minecodex/theme-catalog.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { MAX_INLINE_ASSET, validateWork } from '../../engine/minecodex/schema.mjs';

const artwork = new URL('./theme-art/', import.meta.url);
const themes = new URL('../../engine/minecodex/themes/', import.meta.url);
const HOME_CHAT = ['home', 'chat'];

function imageDimensions(data, extension) {
  if (extension === 'png' && data.subarray(1, 4).toString() === 'PNG') return [data.readUInt32BE(16), data.readUInt32BE(20)];
  if (extension === 'webp' && data.toString('ascii', 8, 12) === 'WEBP') {
    switch (data.toString('ascii', 12, 16)) {
      case 'VP8X': return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
      case 'VP8 ': return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
      case 'VP8L': { const bits = data.readUInt32LE(21); return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]; }
    }
  }
  throw new Error(`Unsupported image format: ${extension}`);
}
async function embedded(id, name, filename) {
  const extension = filename.split('.').pop();
  const data = await readFile(new URL(filename, artwork));
  if (data.length > MAX_INLINE_ASSET) throw new Error(`Artwork too large: ${filename}`);
  const [w, h] = imageDimensions(data, extension);
  return { id, name, w, h, kind: 'image', data: `data:image/${extension};base64,${data.toString('base64')}` };
}

// Launch layers fill the stage. Every layer but the companion that walks into its corner fades out in the last
// third of a second, so the opening hands over to the workspace instead of cutting.
function launch(duration, layers, keep = []) {
  return layers.map(layer => {
    const out = { region: 'launch', scenes: ['launch'], start: 0, end: duration, motion: { enter: 'none', ed: 0 }, ...layer };
    out.motion = { enter: 'none', ed: 0, ...layer.motion };
    if (!keep.includes(layer.id) && out.end >= duration - .05) {
      const fadeStart = Math.max(out.start, duration - .32);
      const opacity = (out.kf?.opacity ?? []).filter(point => point.t < fadeStart);
      const base = opacity.length ? opacity.at(-1).v : (layer.opacity ?? 1);
      out.kf = { ...out.kf, opacity: [...opacity, { t: fadeStart, v: base }, { t: duration - .01, v: 0 }] };
    }
    return out;
  });
}
const track = (...pairs) => pairs.map(([t, v]) => ({ t, v }));
const todo = (title, color, color2, extra = {}) => ({ id: 'todo', type: 'todo', name: '待办清单', region: 'main', scenes: ['home'],
  x: 70, y: 12, w: 27, h: 40, props: { title, font: 'sans', size: 14, color, color2, glass: .55, ...extra } });
const send = (icon, color, color2, feedback) => ({ id: 'sendbutton', type: 'sendButton', name: '发送按钮', region: 'front',
  scenes: HOME_CHAT, props: { icon, color, color2, feedback } });
const welcome = (text, font, color, glow = .25) => ({ id: 'welcome', type: 'text', name: '欢迎语', region: 'main', scenes: ['home'],
  x: 7, y: 17, w: 60, h: 25, props: { text, font, size: 32, weight: 700, color, glow }, motion: { enter: 'fade', ed: .35 } });

const suites = {
  async bit() { return (await import('./suite-bit.mjs')).bit(helpers); },
  async term() { return (await import('./suite-term.mjs')).term(helpers); },
  async fortune() { return (await import('./suite-fortune.mjs')).fortune(helpers); },
  async paddock() { return (await import('./suite-paddock.mjs')).paddock(helpers); },
};
const helpers = { embedded, launch, track, todo, send, welcome, HOME_CHAT };

async function build(entry) {
  const { key: look, name } = entry;
  const key = look.replace(/^gallery-/, '');
  if (entry.source === 'existing') {
    const { work } = validateWork(JSON.parse(await readFile(new URL(look + '.minecodex', themes), 'utf8')));
    if (work?.meta.name !== name || work.theme.look !== look || work.launch.style !== look) throw new Error('Invalid existing theme ' + look);
    return;
  }
  const suite = entry.group === 'pillars'
    ? await (await import('./suite-pillars.mjs')).pillar(key, entry, helpers)
    : await suites[key]();
  (suite.raw ?? suite).meta.name = name;
  let raw = suite.raw;
  if (!raw) {
    const { meta, theme, palette, assets, layers, launch: opening } = suite;
    const light = theme.ink === 'light';
    raw = { v: 1, meta, theme: { look, panelA: light ? .59 : .55, sideA: light ? .75 : .7, blur: 5, radius: 14,
        bubble: light ? 'soft' : 'glass', input: light ? 'card' : 'glow', hideGreeting: true, ...theme },
      launch: { duration: opening.duration, skip: true, when: opening.when ?? 'always', style: look },
      assets, layers: [...layers, ...opening.layers], palette,
      params: [{ key: 'theme.accent', label: '主题色' }, { key: 'meta.nick', label: '你的称呼' }] };
  }
  const mark=sendArtwork.marks.find(m=>m.theme===look);
  if(mark){
    const spec=send(mark.icon,mark.color,mark.color2,mark.feedback);
    const index=raw.layers.findIndex(l=>l.type==='sendButton');
    if(index>=0)raw.layers[index]=spec;
    else raw.layers.push(spec);
  }
  const result = validateWork(raw);
  if (!result.ok) throw new Error(`Invalid suite ${look}: ${JSON.stringify(result.error ?? result)}`);
  const lost = raw.layers.length - result.work.layers.length;
  if (lost) throw new Error(`${look}: ${lost} layers were rejected by the schema`);
  if (result.work.assets.some(a => !a.builtin && !a.data)) throw new Error(look + ': missing or oversized media');
  await writeFile(new URL(`${look}.minecodex`, themes), JSON.stringify(result.work) + '\n');
  const opening = result.work.layers.filter(l => l.scenes.includes('launch')).length;
  console.log(`${look}: ${result.work.layers.length - opening} workspace layers, ${opening} opening layers, ${result.work.launch.duration}s`);
}

const entries = await readCatalog();
const requested = process.argv.slice(2);
for (const key of requested.length ? requested : entries.map(entry => entry.key)) {
  const entry = entries.find(item => item.key === key || item.key === 'gallery-' + key);
  if (!entry) throw new Error('Unknown suite: ' + key);
  await build(entry);
}

// Pre-index numeric timings so the WPF library can show the same depth as the editor.
const indexFile = new URL('../theme-catalog.json', themes);
const index = JSON.parse(await readFile(indexFile, 'utf8'));
index.openingTimings ??= {};
for (const entry of entries) {
  if (requested.length && !requested.some(key => [key,'gallery-'+key].includes(entry.key))) continue;
  const work = JSON.parse(await readFile(new URL(entry.key+'.minecodex',themes),'utf8'));
  if (entry.key === 'fortune') index.fortuneTheme = work.theme;
  index.openingTimings[entry.key] = {duration:work.launch.duration,
    layers:work.layers.filter(l=>l.visible&&l.scenes.includes('launch')).map(({start,end,kfEase,kf})=>({start,end,kfEase,kf}))};
}
await writeFile(indexFile,JSON.stringify(index,null,2)+'\n');
