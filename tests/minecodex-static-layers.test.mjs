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

// Draws the pictures of a scene on a page that only counts canvases. Live companions get their whole sheet.
class Picture { constructor(width, height) { Object.assign(this, { width, height }); } }
function drawScene(layers, sizes, usable = () => true) {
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
    mountCompanion(body, layer, bitmap) {
      if (!usable(layer)) return null;
      live.push(bitmap.width * bitmap.height);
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

const companion = (id, asset, more) => ({ id, type: 'sprite', props: { asset, cols: 8, rows: 9, frames: 6, live: true, ...more } });
const single = { cols: 1, rows: 1, frames: 1 };
test('a live companion can be played with, however many pictures are beside it', () => {
  const budget = 16 * 1024 * 1024, sheet = [1536, 1872];
  for (const order of [layers => layers, layers => layers.reverse()]) {
    const few = drawScene(order([companion('pet', 'ac1', single), ...shown(5, 'ap1')]), { ac1: [2048, 2048], ap1: [2048, 1152] });
    assert.deepEqual([few.live, few.drawn], [[2048 * 2048], Array(5).fill([2048, 1152])]);
    // This fits to the last pixel: the lower half of the sprite sheet is drawn 644 pixels high, not 644.5.
    const exact = drawScene(order([companion('pet', 'ac1'), ...shown(3, 'ap1'), companion('still', 'ap2', { cols: 1, rows: 2, frames: 1, live: false })]),
      { ac1: sheet, ap1: [2048, 2048], ap2: [2048, 1289] });
    assert.deepEqual([exact.live, exact.pixels], [[1536 * 1872], budget], exact.drawn.join(' '));
    // Pictures that need more than what is left all become a little smaller.
    for (const count of [5, 6, 40]) {
      const many = drawScene(order([companion('pet', 'ac1'), ...shown(count, 'ap1')]), { ac1: sheet, ap1: [2048, 2048] });
      assert.deepEqual([many.live, many.drawn.length, new Set(many.drawn.map(String)).size], [[1536 * 1872], count, 1]);
      assert.ok(many.pixels <= budget && many.pixels > budget * .98, String(many.pixels));
    }
  }
});

test('only so many companions are live that a quarter of the room stays for the pictures', () => {
  const budget = 16 * 1024 * 1024, large = { ac1: [2048, 2048], ap1: [2048, 1152] };
  const pets = (count, more) => Array.from({ length: count }, (_, i) => companion('pet' + i, 'ac1', more));
  assert.equal(drawScene(pets(4), large).live.length, 4, 'Nothing else needs the room');
  const beside = drawScene([...shown(2, 'ap1'), ...pets(4)], large);
  assert.deepEqual([beside.live.length, beside.drawn.length], [3, 3]);
  assert.ok(beside.pixels <= budget && beside.drawn[0][0] > 1900, beside.drawn.join(' '));
  // A smaller one still fits after one that does not.
  const mixed = drawScene([...pets(4), companion('small', 'ac2'), ...shown(4, 'ap1')], { ...large, ac1: [2048, 1800], ac2: [768, 936] });
  assert.deepEqual([mixed.live, mixed.drawn.length], [[2048 * 1800, 2048 * 1800, 2048 * 1800, 768 * 936], 5]);
  assert.ok(mixed.pixels <= budget && mixed.pixels > budget * .98, String(mixed.pixels));
  // The fifth, one that is too large, and one that turns out to be empty are drawn like any other picture.
  assert.deepEqual(['live', 'drawn'].map(key => drawScene(pets(5), { ac1: [768, 936] })[key].length), [4, 1]);
  assert.deepEqual(['live', 'drawn'].map(key => drawScene(pets(1), { ac1: [4096, 1872] })[key].length), [0, 1]);
  const empty = drawScene([...pets(2), ...shown(1, 'ap1')], large, layer => layer.id !== 'pet0');
  assert.deepEqual([empty.live.length, empty.drawn], [1, [[256, 227], [2048, 1152]]]);
});
