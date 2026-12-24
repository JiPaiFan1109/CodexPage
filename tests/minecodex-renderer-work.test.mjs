import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRendererWork } from '../engine/minecodex/renderer-work.mjs';

const MAX_PIXELS = 16 * 1024 * 1024;

// Decodes the names of the given pictures to their sizes. The work is never drawn.
async function decode(pictures, layers) {
  const open = new Set(), errors = [];
  let peak = 0;
  const bitmap = (width, height, resized = 0) => {
    const made = { width, height, resized, close() { open.delete(made); } };
    open.add(made);
    peak = Math.max(peak, [...open].reduce((sum, item) => sum + item.width * item.height, 0));
    return made;
  };
  const view = { Blob, createImageBitmap: async (source, options) => options
    ? bitmap(options.resizeWidth, options.resizeHeight, source.resized + 1) : bitmap(...pictures[(await source.text())]) };
  const root = { ownerDocument: { defaultView: view } };
  let kept, resized;
  const result = await openRendererWork({ v: 1, meta: {}, theme: {},
    assets: Object.keys(pictures).map(id => ({ id, kind: 'image' })),
    layers: layers ?? Object.keys(pictures).map((id, i) => ({ id: 'l' + i, type: 'media', props: { asset: id } })),
  }, root, {}, {
    loadAsset: async id => new Blob([id], { type: 'image/jpeg' }), onError: error => errors.push(error.message),
    canMount() {
      kept = [...open].map(({ width, height }) => [width, height]);
      resized = Math.max(...[...open].map(item => item.resized));
      return false;
    },
  });
  assert.equal(result, null);
  assert.equal(open.size, 0, 'A decoded picture was left open');
  return { kept, resized, errors, peak, pixels: kept.reduce((sum, [w, h]) => sum + w * h, 0) };
}
const sprite = (id, asset) => ({ id, type: 'sprite', props: { asset, cols: 8, rows: 4 } });

test('photos and large wallpapers are kept at the size they are drawn', async () => {
  for (const [name, size, expected] of [
    ['phone photo', [5712, 4284], [2048, 1536]], ['upright photo', [4284, 5712], [1536, 2048]],
    ['8K wallpaper', [7680, 4320], [2048, 1152]], ['camera', [6000, 4000], [2048, 1365]],
    ['full HD', [1920, 1080], [1920, 1080]], ['a line', [16000, 1], [2048, 1]],
  ]) {
    const { kept, errors } = await decode({ aone: size });
    assert.deepEqual(kept, [expected], name);
    assert.deepEqual(errors, [], name);
  }
  assert.deepEqual((await decode({ aday: [4032, 3024], anight: [4032, 3024] })).kept, [[2048, 1536], [2048, 1536]]);
});

test('many photos share the budget instead of losing the last ones', async () => {
  const photos = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['ap' + i, [4032, 3024]]));
  const { kept, errors, pixels, peak } = await decode({ ...photos, asticker: [300, 200] });
  assert.equal(kept.length, 13);
  assert.deepEqual(errors, []);
  assert.ok(pixels <= MAX_PIXELS && pixels > MAX_PIXELS * .9, String(pixels));
  assert.ok(peak < MAX_PIXELS * 2 + 4032 * 3024, String(peak));
  for (const [width, height] of kept.slice(0, 12)) assert.ok(Math.abs(width / height - 4 / 3) < .01 && width > 1100);
});

test('the first of many pictures is as large and as sharp as the last', async () => {
  for (const count of [6, 24, 40, 64]) {
    const pictures = Object.fromEntries(Array.from({ length: count }, (_, i) => ['ap' + i, [2048, 2048]]));
    const { kept, resized, errors, pixels, peak } = await decode(pictures);
    assert.equal(kept.length, count);
    assert.equal(new Set(kept.map(String)).size, 1, `${count}: ${kept[0]} … ${kept.at(-1)}`);
    assert.deepEqual(errors, []);
    assert.ok(pixels <= MAX_PIXELS && pixels > MAX_PIXELS * .9, String(pixels));
    assert.ok(peak < MAX_PIXELS + 2048 * 2048 * 2, String(peak));
    // Resizing a picture again for every later one blurs it just as much.
    assert.ok(resized <= 2, String(resized));
  }
});

test('sprite sheets keep their pixels and one that cannot fit is reported', async () => {
  const layers = [sprite('pet', 'asheet'), { id: 'wall', type: 'media', props: { asset: 'awall' } },
    // The same picture as a plain layer does not make the sheet smaller.
    { id: 'again', type: 'media', props: { asset: 'asheet' } }];
  const both = await decode({ awall: [7680, 4320], asheet: [4096, 3600] }, layers);
  assert.ok(both.kept.some(([w, h]) => w === 4096 && h === 3600));
  assert.equal(both.kept.length, 2);
  assert.ok(both.pixels <= MAX_PIXELS);
  assert.deepEqual(both.errors, []);
  // Coming last, a sheet takes its room from all the others alike.
  const walls = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['ap' + i, [2048, 2048]]));
  const late = await decode({ ...walls, asheet: [3072, 2048] }, [sprite('pet', 'asheet'),
    ...Object.keys(walls).map(id => ({ id, type: 'media', props: { asset: id } }))]);
  assert.deepEqual(late.errors, []);
  assert.equal(late.kept.filter(([w, h]) => w === 3072 && h === 2048).length, 1);
  assert.deepEqual([late.kept.length, new Set(late.kept.map(String)).size], [9, 2]);
  assert.ok(late.pixels <= MAX_PIXELS && late.pixels > MAX_PIXELS * .9, String(late.pixels));
  const tooLarge = await decode({ awall: [1920, 1080], asheet: [5000, 5000] }, layers);
  assert.deepEqual(tooLarge.kept, [[1920, 1080]]);
  assert.deepEqual(tooLarge.errors, ['Decoded work image budget exceeded']);
});

test('no order of large companions and photos costs a work one of its pictures', async () => {
  const sizes = { ac1: [2048, 2048], ac2: [2048, 2048], ac3: [2048, 2048], ac4: [2048, 2000], ap1: [3000, 3000], ap2: [3000, 3000] };
  const run = (order, companion) => decode(Object.fromEntries(order.map(id => [id, sizes[id]])), order.map((id, i) => id.startsWith('ac')
    ? companion('l' + i, id) : { id: 'l' + i, type: 'media', props: { asset: id } }));
  const whole = (id, asset) => ({ id, type: 'sprite', props: { asset, cols: 1, rows: 1, frames: 1 } });
  for (const order of ['ac1 ac2 ac3 ap1 ap2 ac4', 'ac1 ac2 ac3 ac4 ap1 ap2', 'ap1 ap2 ac1 ac2 ac3 ac4', 'ac1 ap1 ac2 ap2 ac3 ac4']) {
    // A companion that is one whole picture can become smaller like a photo, so all of them stay sharp.
    let { kept, errors, pixels, peak } = await run(order.split(' '), whole);
    assert.deepEqual([kept.length, errors], [6, []], order);
    assert.ok(kept.every(([width]) => width > 1600), order + ': ' + kept.join(' '));
    assert.ok(pixels <= MAX_PIXELS && pixels > MAX_PIXELS * .9, String(pixels));
    assert.ok(peak <= MAX_PIXELS + 3000 * 3000, String(peak));
    // Sprite sheets keep their pixels. Little is left for the photos then, but none is lost: together they get
    // at least 512 × 512 pixels.
    ({ kept, errors, pixels } = await run(order.split(' '), sprite));
    assert.deepEqual([kept.length, errors], [6, []], order);
    assert.deepEqual(kept.map(String).filter(size => size === '2048,2048' || size === '2048,2000').sort(), ['2048,2000', '2048,2048', '2048,2048', '2048,2048'], order);
    assert.ok(kept.filter(([width]) => width < 2048).every(([width, height]) => width === height && width > 200), order + ': ' + kept.join(' '));
    assert.ok(pixels <= MAX_PIXELS + 512 * 512, String(pixels));
  }
  // Even when the sheets need everything, the photos are blurred rather than missing.
  sizes.ac4 = [2048, 2048];
  const full = await run(['ap1', 'ac1', 'ac2', 'ac3', 'ac4', 'ap2'], sprite);
  assert.deepEqual(full.kept.map(String).sort(), [...Array(4).fill('2048,2048'), ...Array(2).fill('362,362')]);
  assert.deepEqual(full.errors, []);
  // A small picture that fits into that part stays as it is.
  const sticker = await decode({ ac1: [4096, 4096], ap1: [300, 200] }, [sprite('pet', 'ac1'), { id: 'sticker', type: 'media', props: { asset: 'ap1' } }]);
  assert.deepEqual([sticker.kept, sticker.resized, sticker.errors], [[[4096, 4096], [300, 200]], 0, []]);
});
