// Node <file> <Playwright module> <Edge executable> <evidence directory>
// Draws the same layers on the editor's stage and with the renderer used in Codex, at Codex's default window width.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { validateWork } from '../../engine/minecodex/schema.mjs';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const engine = new URL('../../engine/minecodex/', import.meta.url), host = new URL('../../prototypes/minecodex-host/', import.meta.url);
const width = 1280, height = 800, sidebar = 300;
const text = (id, layer, props) => ({ id, type: 'text', scenes: ['home'], ...layer, props: { text: '写点什么', size: 28, ...props } });
const clock = (id, layer, props) => ({ id, type: 'clock', scenes: ['home'], ...layer, props: { size: 22, ...props } });
const layers = [
  // What the editor adds by default.
  clock('clock', { region: 'main', x: 66, y: 4, w: 30, h: 12 }),
  text('text', { region: 'main', x: 10, y: 58, w: 80, h: 14 }),
  text('center', { region: 'full', x: 5, y: 20, w: 40, h: 14 }, { align: 'center', size: 45, spacing: 4, glow: .5 }),
  text('right', { region: 'front', x: 50, y: 30, w: 45, h: 14 }, { align: 'right', font: 'serif', weight: 700 }),
  text('lines', { region: 'side', x: 8, y: 40, w: 84, h: 20 }, { text: '第一行\n\n  缩进的第三行', size: 18 }),
  text('wrapped', { region: 'main', x: 4, y: 75, w: 20, h: 6 }, { text: '这段文字比它的框宽得多也高得多 abcdefghijklmnopqrstuvwxyz0123456789', size: 20 }),
  clock('stack', { region: 'full', x: 30, y: 60, w: 10, h: 20 }, { style: 'stack', size: 40 }),
  clock('analog', { region: 'side', x: 5, y: 70, w: 60, h: 20 }, { style: 'analog', size: 30 }),
  { id: 'soft', type: 'shape', region: 'main', scenes: ['home'], x: 70, y: 30, w: 20, h: 20, kblur: 8, props: { kind: 'ring' } },
];
const themes = [];
for (const name of await readdir(new URL('themes/', engine))) {
  if (!name.endsWith('.minecodex')) continue;
  const work = JSON.parse(await readFile(new URL(`themes/${name}`, engine), 'utf8'));
  themes.push([name.slice(0, -10), { ...work, assets: [], layers: work.layers.filter(layer => ['text', 'clock'].includes(layer.type) && !layer.scenes.includes('launch')) }]);
}
const works = [['各种文字', { v: 1, meta: { name: '对比' }, theme: {}, layers }], ...themes].filter(([, work]) => work.layers.length)
  .map(([name, input]) => { const { ok, work } = validateWork(input); assert.ok(ok, name); return [name, work]; });

const html = await readFile(new URL('editor.html', host), 'utf8');
const shared = ['work-summary', 'todo-view', 'fortune-cards', 'buddy-sheet', 'icon-progress'];
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const reply = (body, contentType = 'text/javascript; charset=utf-8') => route.fulfill({ body, contentType });
    if (name === 'editor') return reply(html, 'text/html; charset=utf-8');
    if (name === 'codex') return reply('<!doctype html><style>body{margin:0;background:#123}#root{position:relative}</style><div id="root"></div>', 'text/html');
    if (!/^(?:engine\/)?[a-z-]+\.(?:mjs|cjs|js)$/.test(name)) return route.fulfill({ status: 404, body: '' });
    const plain = name.replace('engine/', '');
    // Browser modules need the default export that esbuild supplies in the shipped file.
    if (name.endsWith('.cjs')) return reply(`const module = { exports: {} };\n${await readFile(new URL(plain, engine), 'utf8')}\nexport default module.exports;`);
    if (name.endsWith('.mjs')) return reply(await readFile(new URL(plain, engine)));
    return reply(await readFile(shared.includes(plain.slice(0, -3)) ? new URL(plain.replace('.js', '.cjs'), engine) : new URL(plain, host)));
  });
  // Where the first line starts and how it looks, relative to the window.
  const measure = `window.measure = (root, node) => {
    const base = root.getBoundingClientRect(), walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const rects = [];
    let first;
    for (let item; (item = walker.nextNode());) {
      if (!item.data.trim()) continue;
      first ??= item;
      const range = document.createRange();
      range.selectNodeContents(item);
      rects.push(...range.getClientRects());
    }
    rects.push(...[...node.querySelectorAll('svg')].map(svg => svg.getBoundingClientRect()));
    const face = [...node.querySelectorAll('span')].find(item => getComputedStyle(item).borderRadius === '50%' && item.children.length > 1);
    if (face) rects.unshift(face.getBoundingClientRect());
    const boxes = rects.filter(r => r.width > 1).map(r => ({ x: r.x + r.width / 2 - base.x, y: r.y + r.height / 2 - base.y, w: r.width, h: r.height }));
    const small = node.querySelector('small'), look = first && getComputedStyle(first.parentElement);
    let clipped = false;
    for (let item = node.firstElementChild; item; item = item.firstElementChild) {
      if (getComputedStyle(item).overflow === 'hidden' && item.scrollHeight > item.clientHeight + 1) clipped = true;
    }
    return { boxes, clipped, size: look && parseFloat(look.fontSize), spacing: look && (parseFloat(look.letterSpacing) || 0),
      small: small && parseFloat(getComputedStyle(small).fontSize), blur: parseFloat(getComputedStyle(node).filter.slice(5)) || 0 };
  }`;
  const drawn = {};
  await page.goto('https://layout.test/codex');
  await page.evaluate(measure);
  for (const [name, work] of works) {
    drawn[name] = [await page.evaluate(async ({ work, width, height, sidebar }) => {
      const { planLayers, mount } = await import('/engine/static-layers.mjs');
      const root = document.querySelector('#root');
      Object.assign(root.style, { width: width + 'px', height: height + 'px' });
      root.style.setProperty('--minecodex-sidebar-width', sidebar + 'px');
      window.shown?.unmount();
      window.shown = mount(planLayers(work), root);
      return Object.fromEntries([...root.querySelectorAll('[data-minecodex-layer]')].map(node => [node.dataset.minecodexLayer, measure(root, node)]));
    }, { work, width, height, sidebar })];
    if (name === '各种文字') await page.locator('#root').screenshot({ path: join(output, 'codex.png') });
  }
  await page.goto('https://layout.test/editor');
  await page.evaluate(measure);
  for (const [name, work] of works) {
    drawn[name].push(await page.evaluate(({ work, width }) => {
      let root = document.querySelector('#compare');
      if (!root) {
        root = document.createElement('div');
        document.body.append(root);
        root.id = 'compare';
        Object.assign(root.style, { position: 'fixed', left: 0, top: 0, zIndex: 9999, width: width + 'px' });
      }
      renderStage(root, work, { key: 'compare', scene: 'home', state: 'idle', tod: 'day' });
      return Object.fromEntries([...root.querySelectorAll('.ly')].map(node => [node.dataset.id, measure(root, node)]));
    }, { work, width }));
    if (name === '各种文字') await page.locator('#compare').screenshot({ path: join(output, 'editor.png') });
  }
  // A to-do list offers only what Codex keeps when the work is saved.
  const offered = await page.evaluate(() => {
    document.querySelector('#compare').remove();
    const card = L('todo', { region: 'main', x: 70, y: 9, w: 27, h: 46, scenes: ['home'] });
    const words = L('text', { region: 'main', x: 10, y: 58, w: 30, h: 14, scenes: ['home'] });
    Object.assign(S, { work: { ...baseWork('清单'), layers: [card, words] }, scene: 'home', depth: 5, preview: false });
    FEAT.add('motion');
    const read = (layer, tab) => {
      S.sel = layer.id;
      S.tab = tab;
      draw({ insp: true });
      const fields = [...document.querySelectorAll('#insp .f')].map(row => [row.querySelector('label')?.textContent, row.querySelector('input[type=range]')])
        .map(([name, range]) => range ? `${name} ${range.min}-${range.max}` : name);
      return { fields, text: document.querySelector('#insp').textContent };
    };
    return { card: read(card, 'props'), motion: read(card, 'motion'), words: read(words, 'props'), moving: read(words, 'motion') };
  });
  const shows = (view, ...names) => names.map(name => offered[view].fields.some(field => field?.startsWith(name)));
  assert.deepEqual(shows('words', '不透明度 0-1', '旋转 -180-180', '缩放 0.1-3', '模糊 0-30'), [true, true, true, true], JSON.stringify(offered.words.fields));
  assert.deepEqual(shows('card', '不透明度 0.65-1', '缩放 0.1-1', '旋转', '模糊'), [true, true, false, false], JSON.stringify(offered.card.fields));
  assert.doesNotMatch(offered.card.text, /关键帧/);
  assert.match(offered.motion.text, /保持不动/);
  assert.deepEqual([offered.motion.fields.length, offered.moving.fields.length > 3], [0, true]);
  const wrong = [];
  let compared = 0;
  for (const [name, [codex, editor]] of Object.entries(drawn)) for (const [id, actual] of Object.entries(codex)) {
    const preview = editor[id], a = actual.boxes[0], b = preview?.boxes[0];
    if (!b) { wrong.push(`${name}/${id}: not drawn`); continue; }
    compared++;
    const off = [Math.abs(a.x - b.x), Math.abs(a.y - b.y)].map(Math.round);
    const same = (x, y) => Math.abs((x ?? 0) - (y ?? 0)) <= Math.max(.5, Math.abs(x ?? 0) * .05);
    if (Math.max(...off) > 8) wrong.push(`${name}/${id}: ${off[0]} px beside and ${off[1]} px above or below`);
    if (!same(actual.size, preview.size) || !same(actual.small, preview.small) || !same(actual.spacing, preview.spacing) || !same(actual.blur, preview.blur)) {
      wrong.push(`${name}/${id}: ${JSON.stringify({ codex: { ...actual, boxes: 0 }, editor: { ...preview, boxes: 0 } })}`);
    }
    if (actual.boxes.length !== preview.boxes.length) wrong.push(`${name}/${id}: ${actual.boxes.length} lines in Codex, ${preview.boxes.length} in the editor`);
    if (actual.size && preview.clipped) wrong.push(`${name}/${id}: cut off in the editor only`);
  }
  assert.deepEqual(errors, []);
  assert.equal(wrong.join('\n'), '');
  assert.ok(compared >= layers.length + 10, `only ${compared} layers were compared`);
  console.log(`PASS ${compared} texts and clocks sit in the same place and size as in Codex`);
} finally { await browser.close(); }
