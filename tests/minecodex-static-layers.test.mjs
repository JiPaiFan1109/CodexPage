import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mount, planAnimatedLayers, planLayers } from '../engine/minecodex/static-layers.mjs';

const [night, sakura, terminal] = JSON.parse(readFileSync(new URL('./fixtures/minecodex-templates.json', import.meta.url), 'utf8'));

test('selects the static layers for the scene and time with preview region order', () => {
  const result = planLayers(night, { scene: 'home', time: 'night', now: new Date(2026, 10, 13, 21, 7) });
  assert.deepEqual(result.layers.map(layer => layer.name), ['夜空', '港口灯晕', '远山', '海面', '暗角', '欢迎语', '时钟', '月牙', '胶片颗粒']);
  assert.equal(result.layers.find(layer => layer.name === '港口灯晕').props.color, night.theme.accent);
  assert.equal(result.layers.find(layer => layer.name === '欢迎语').props.text, '晚上好，你\n今晚想造点什么');
  assert.equal(result.layers.find(layer => layer.type === 'clock').props.clock, '21:07');
  assert.equal(Object.hasOwn(result.layers[0], 'motion'), false);
  assert.equal(Object.hasOwn(result.layers[1], 'kf'), false);
  const chat = planLayers(night, { scene: 'chat', time: 'day' });
  assert.ok(chat.layers.some(layer => layer.name === '晨雾'));
  assert.ok(chat.layers.every(layer => !['夜空', '欢迎语', '启动底色', '细雨'].includes(layer.name)));
  assert.throws(() => planLayers(night, { scene: 'launch' }), /scene/i);
});

test('projects palette and asset descriptors without exposing inline sources or changing input', () => {
  const work = structuredClone(sakura);
  work.assets[0].data = 'javascript:invalid';
  work.layers.find(layer => layer.name === '樱枝').opacity = 999;
  const before = structuredClone(work);
  const result = planLayers(work);
  const branch = result.layers.find(layer => layer.name === '樱枝');
  assert.equal(branch.opacity, 1);
  assert.equal(branch.props.color2, '#f59bbb');
  const sprite = result.layers.find(layer => layer.type === 'sprite');
  assert.deepEqual(sprite.asset, { id: 'aslime', kind: 'image', builtin: 'slime' });
  assert.deepEqual(work, before);
  assert.throws(() => { branch.props.color = 'url(example)'; }, TypeError);
  assert.ok(planLayers(terminal).layers.some(layer => layer.name === '地平线网格'));
});

test('does not re-expand replacement text and omits invalid and hidden layers', () => {
  const work = { v: 1, meta: { name: '示例', nick: '你' }, theme: {}, layers: [
    { id: 'l1', type: 'text', props: { text: '{称呼} {作品名} {时间}' } },
    { id: 'l2', type: 'particles' }, { id: 'l3', type: 'shape', visible: false },
    { id: 'l4', type: 'effect', region: 'launch' },
  ] };
  const plan = planLayers(work, { now: new Date(2026, 10, 13, 8, 20), nickname: '{作品名}' });
  assert.equal(plan.layers.length, 1);
  assert.equal(plan.layers[0].props.text, '{作品名} 示例 08:20');
});

// Draws the pictures of a scene on a page that only counts canvases. Live companions are offered their whole sheet.
class Picture { constructor(width, height) { Object.assign(this, { width, height }); } }
function drawScene(layers, sizes) {
  const canvases = [], live = [];
  const doc = { addEventListener() {}, removeEventListener() {}, createElement(tag) {
    const node = { ownerDocument: doc, nodeType: 1, dataset: {}, style: { setProperty() {}, removeProperty() {} },
      append(...nodes) { this.firstElementChild ??= nodes[0]; for (const child of nodes) child.parentElement = this; },
      replaceChildren() {}, remove() {}, setAttribute() {}, hasAttribute: name => name === 'data-minecodex-overlay',
      getContext: () => ({ clearRect() {}, drawImage() {} }) };
    if (tag === 'canvas') canvases.push(node);
    return node;
  } };
  doc.documentElement = doc.createElement('html');
  Object.assign(doc.documentElement, { addEventListener() {}, removeEventListener() {} });
  doc.defaultView = { Blob, ImageBitmap: Picture, performance: { now: () => 1 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
  const pictures = new Map(Object.entries(sizes).map(([id, size]) => [id, new Picture(...size)]));
  const work = { v: 1, meta: {}, theme: {}, launch: { when: 'never' }, assets: Object.keys(sizes).map(id => ({ id, kind: 'image' })), layers };
  const plan = planAnimatedLayers(work, { scene: 'home', time: 'day', hostState: 'idle', now: new Date(0) });
  const mounted = mount(plan, doc.createElement('div'), { resolveBitmap: id => pictures.get(id),
    mountCompanion(body, layer, bitmap, scene, budget) {
      const pixels = bitmap.width * bitmap.height;
      if (pixels > budget.pixels) return null;
      budget.pixels -= pixels;
      live.push(pixels);
      return () => {};
    } });
  const drawn = canvases.map(canvas => [canvas.width, canvas.height]);
  mounted.unmount();
  return { drawn, live, pixels: [...drawn.map(([width, height]) => width * height), ...live].reduce((sum, item) => sum + item, 0) };
}
const shown = (count, asset, more) => Array.from({ length: count }, (_, i) => ({ id: asset + i, type: 'media', x: i, props: { asset }, ...more }));

test('a picture that many layers show makes all of them smaller instead of breaking the scene', () => {
  const budget = 16 * 1024 * 1024;
  // These fit exactly and keep their size.
  assert.deepEqual(drawScene(shown(4, 'ap1'), { ap1: [2048, 2048] }).drawn, Array(4).fill([2048, 2048]));
  for (const [layers, sizes] of [[shown(6, 'ap1'), { ap1: [1831, 1831] }], [shown(5, 'ap1'), { ap1: [2048, 2048] }],
    [[...shown(20, 'ap1'), ...shown(20, 'ap2')], { ap1: [2048, 1152], ap2: [2048, 1152] }]]) {
    const { drawn, pixels } = drawScene(layers, sizes);
    assert.equal(drawn.length, layers.length);
    assert.equal(new Set(drawn.map(String)).size, 1, drawn.join(' '));
    assert.ok(pixels <= budget && pixels > budget * .98, String(pixels));
  }
  // One pixel too many, from rounding while the pictures were read, is no reason to show nothing.
  assert.equal(drawScene([...shown(4, 'ap1'), ...shown(1, 'ap2')], { ap1: [2048, 2048], ap2: [1, 1] }).drawn.length, 5);
});

test('a live companion never takes the room of a picture that is drawn after it', () => {
  const companion = { id: 'pet', type: 'sprite', props: { asset: 'ac1', cols: 1, rows: 1, frames: 1, live: true } };
  const sizes = { ac1: [2048, 2048], ap1: [2048, 1152] };
  for (const order of [layers => layers, layers => layers.reverse()]) {
    const few = drawScene(order([companion, ...shown(5, 'ap1')]), sizes);
    assert.deepEqual([few.live, few.drawn], [[2048 * 2048], Array(5).fill([2048, 1152])]);
    // Without room for the whole sheet it is a still picture, and everything is there.
    const many = drawScene(order([companion, ...shown(6, 'ap1')]), sizes);
    assert.deepEqual([many.live, many.drawn.length], [[], 7]);
    assert.ok(many.pixels <= 16 * 1024 * 1024, String(many.pixels));
  }
});
