import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
const part = (from, to) => {
  const start = html.indexOf(from), end = html.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
};
const all = n => n?.kids ? [n, ...n.kids.flatMap(all)] : [];
const text = n => typeof n === 'string' ? n : n.kids.map(text).join('');

class Node {
  constructor(tag) { this.tag = tag; this.nodeType = 1; this.kids = []; this.attrs = {}; this.style = {}; this.dataset = {}; this.classList = { add() {}, remove() {} }; this.events = {}; this.playing = false; }
  set innerHTML(_) { this.kids = []; }
  append(...kids) { this.kids.push(...kids); }
  setAttribute(name, value) { this.attrs[name] = value; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(type, fn) { this.events[type] = fn; }
  contains() { return false; }
  play() { this.playing = true; return Promise.resolve(); }
  pause() { this.playing = false; }
  removeAttribute(name) { delete this.attrs[name]; }
  load() { this.loaded = this.attrs.src ?? 'nothing'; }
}
const helper = part('const h=(tag', 'const icon=');

function open(assets, { layers = [], limit = 64, sheets = {} } = {}) {
  const nodes = {}, toasts = [];
  const S = { work: { assets, layers, params: [], theme: {} }, undo: [], redo: [], left: 'assets', sel: null, scene: 'home' };
  const page = vm.createContext({
    S, W: () => S.work, document: { createElement: tag => new Node(tag), createTextNode: String, addEventListener() {}, activeElement: null },
    $: key => nodes[key] ??= new Node('div'), $$: () => [], window: { mcNativeImport: true }, icon: name => new Node('svg-' + name),
    assetUrl: (work, id) => 'https://media.minecodex.test/' + id, reduceStageMotion: () => false, assetLimit: limit,
    toast: (message, ms, act) => toasts.push({ message, act }), save() {}, focusLeft() {}, cardKeys() {}, dismissUndoNotice() {}, followWorkDepth() {}, clone: structuredClone,
    draw() { page.renderLeft(); }, setTimeout, clearTimeout, requestAnimationFrame: fn => fn(), Date,
    selL: () => S.work.layers.find(l => l.id === S.sel), editable: () => true, buddyLibrary: { find: id => sheets[id] }, isLaunchL: l => l.scenes?.includes('launch'),
    TYPES: { sprite: { props: { asset: null, cols: 8, rows: 9, frames: 6, live: true } }, media: { props: { asset: null, fit: 'cover' } } },
    addLayer(type, o) { page.edit(() => S.work.layers.push({ id: 'added', type, x: 0, y: 0, w: 100, h: 100, ...o })); },
  });
  vm.runInContext([helper, part('const STILL_NOTE=', 'function useAsset('), part('function singleBuddy(', 'function buddyDemo('), part('function snap(', 'function redo('), part('const THUMBS=', 'function renameRow('),
    part('function useAsset(', '/* ================= inspector'), 'renderLeft()'].join('\n'), page);
  return { S, page, toasts, panel: () => nodes['#leftBody'], videos: () => all(nodes['#leftBody']).filter(n => n.tag === 'video') };
}
const video = id => ({ id, name: id, kind: 'video', size: 1000 });
const image = (id, more) => ({ id, name: id, kind: 'image', size: 1000, ...more });

test('video thumbnails stay loaded across edits, silent, and play only under the pointer', () => {
  const e = open([video('one'), video('two'), image('still')]);
  const first = e.videos();
  assert.equal(first.length, 2);
  for (const v of first) {
    assert.equal(v.muted, true);
    assert.equal(v.attrs.autoplay, undefined);
    assert.equal(v.attrs.preload, 'metadata');
  }
  e.page.edit(() => { e.S.work.theme.look = 'x'; });
  assert.deepEqual(e.videos().map((v, i) => v === first[i]), [true, true], 'an edit reloaded the thumbnails');
  const card = all(e.panel()).find(n => n.kids.includes(first[0]));
  card.events.pointerenter();
  assert.deepEqual(first.map(v => v.playing), [true, false]);
  card.events.pointerleave();
  assert.deepEqual(first.map(v => v.playing), [false, false]);
});

test('the thumbnail of a video that left the work, or got another file, lets go of it', () => {
  const e = open([video('one'), video('two')]);
  const [one, two] = e.videos(), released = v => [v.playing, v.attrs.src, v.loaded];
  one.play();
  e.page.dropAsset(e.S.work.assets[0]);
  assert.deepEqual(released(one), [false, undefined, 'nothing']);
  assert.equal(e.videos()[0], two);
  e.page.undo();
  assert.equal(e.videos()[0].attrs.src, 'https://media.minecodex.test/one');
  e.page.assetUrl = (work, id) => 'https://media.minecodex.test/new-' + id;
  two.play();
  e.page.renderLeft();
  assert.deepEqual(released(two), [false, undefined, 'nothing']);
  assert.equal(e.videos()[1].attrs.src, 'https://media.minecodex.test/new-two');
  // Trying out many videos leaves none of them behind.
  for (let i = 0; i < 80; i++) {
    e.page.edit(() => e.S.work.assets.push(video('try' + i)));
    e.page.dropAsset(e.S.work.assets.at(-1));
  }
  assert.equal(vm.runInContext('THUMBS.size', e.page), 2);
});

test('a full work makes room by letting go of the oldest pictures nothing uses', () => {
  const used = Array.from({ length: 4 }, (_, i) => image('used' + i)), spare = Array.from({ length: 60 }, (_, i) => image('spare' + i));
  const layers = used.map(a => ({ id: 'l' + a.id, type: 'media', props: { asset: a.id } }));
  const e = open([spare[0], ...used, ...spare.slice(1)], { layers });
  const before = JSON.stringify(e.S.work.assets);
  assert.notEqual(e.page.edit(() => e.S.work.assets.push(image('fresh'))), false);
  const ids = e.S.work.assets.map(a => a.id);
  assert.equal(ids.length, 64);
  assert.ok(used.every(a => ids.includes(a.id)) && ids.includes('fresh') && ids.includes('spare1') && !ids.includes('spare0'));
  assert.match(e.toasts.at(-1).message, /撤销/);
  e.page.undo();
  assert.equal(JSON.stringify(e.S.work.assets), before, 'undo did not bring the old picture back');
});

test('a work whose pictures are all in use says how to make room and stays unchanged', () => {
  const assets = Array.from({ length: 64 }, (_, i) => image('used' + i));
  const e = open(assets, { layers: assets.map(a => ({ id: 'l' + a.id, type: 'media', props: { asset: a.id } })) });
  assert.equal(e.page.edit(() => e.S.work.assets.push(image('fresh'))), false);
  assert.equal(e.S.work.assets.length, 64);
  assert.equal(e.S.undo.length, 0);
  assert.match(e.toasts.at(-1).message, /删掉.*(?:图层|模块)/);
  // Nothing is given up when that would still not be enough.
  const f = open([image('spare'), ...assets.slice(1)], { layers: assets.slice(1).map(a => ({ id: 'l' + a.id, type: 'media', props: { asset: a.id } })) });
  assert.equal(f.page.edit(() => f.S.work.assets.push(image('one'), image('two'))), false);
  assert.equal(f.S.work.assets[0].id, 'spare');
});

test('only pictures that nothing uses offer to be removed', () => {
  const e = open([image('used'), image('spare')], { layers: [{ id: 'l', type: 'media', props: { asset: 'used' } }] });
  const buttons = () => all(e.panel()).filter(n => n.attrs.title === '移除素材');
  assert.equal(buttons().length, 1);
  let through = true;
  buttons()[0].events.click({ stopPropagation() { through = false; } });
  assert.equal(through, false, 'the click also placed the picture');
  assert.deepEqual(e.S.work.assets.map(a => a.id), ['used']);
  assert.equal(e.toasts.at(-1).act.label, '撤销');
  e.toasts.at(-1).act.fn();
  assert.equal(e.S.work.assets.length, 2);
});

test('an upright picture lands in the corner with its own shape and a wide one fills the window', () => {
  const e = open([image('tall', { w: 200, h: 400 }), image('wide', { w: 1600, h: 900 }), image('strip', { w: 100, h: 9000 })]);
  e.page.useAsset(e.S.work.assets[0]);
  const { x, y, w, h } = e.S.work.layers[0];
  assert.deepEqual([x, y], [70, 50]);
  // The window is 1.6 times as wide as it is high.
  assert.ok(w <= 22 && y + h <= 100 && Math.abs(w * 1.6 / h - .5) < 1e-9, `${w}x${h}`);
  e.page.useAsset(e.S.work.assets[1]);
  assert.equal(e.S.work.layers[1].w, 100);
  e.page.useAsset(e.S.work.assets[2]);
  assert.ok(e.S.work.layers[2].y + e.S.work.layers[2].h <= 100);
});

test('a photo chosen for a companion is shown whole, and only a matching sheet keeps the frames', () => {
  const sheet = image('sheet', { w: 1536, h: 1872 });
  const assets = [sheet, image('photo', { w: 800, h: 600 }), image('large', { w: 4032, h: 3024 }), image('redrawn', { w: 1536, h: 1872 }),
    image('other', { w: 768, h: 640 }), image('old')];
  const pet = () => ({ id: 'pet', name: '伙伴', type: 'sprite', scenes: ['home'], props: { asset: 'sheet', cols: 8, rows: 9, frames: 6, live: true } });
  const pick = id => {
    const e = open(structuredClone(assets), { layers: [pet()], sheets: { other: { props: { cols: 6, rows: 4, frames: 4 } } } });
    e.S.sel = 'pet';
    e.page.useAsset(e.S.work.assets.find(a => a.id === id));
    assert.equal(e.S.work.layers.length, 1);
    const { type, props: { asset, cols, rows, live } } = e.S.work.layers[0];
    return [type, asset, cols, rows, live];
  };
  assert.deepEqual(pick('photo'), ['sprite', 'photo', 1, 1, true]);
  assert.deepEqual(pick('large'), ['media', 'large', undefined, undefined, undefined]);
  assert.deepEqual(pick('redrawn'), ['sprite', 'redrawn', 8, 9, true]);
  assert.deepEqual(pick('other'), ['sprite', 'other', 6, 4, true]);
  assert.deepEqual(pick('old'), ['sprite', 'old', 8, 9, true]);
});
