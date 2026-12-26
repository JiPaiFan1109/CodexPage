import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRendererWork } from '../engine/minecodex/renderer-work.mjs';

const MAX_PIXELS = 16 * 1024 * 1024;

// Decodes the names of the given pictures to their sizes, and where their eyes are. The work is never drawn.
// There is not enough memory to resize pictures of the width 'heavy'.
async function decode(pictures, layers, heavy) {
  const open = new Set(), errors = [], steps = [];
  let peak = 0;
  const bitmap = (width, height, resized = 0) => {
    const made = { width, height, resized, close() { open.delete(made); } };
    open.add(made);
    peak = Math.max(peak, [...open].reduce((sum, item) => sum + item.width * item.height, 0));
    return made;
  };
  const view = { Blob, MineCodexArt: globalThis.MineCodexArt, createImageBitmap: async (source, options) => {
    if (!options) return bitmap(...pictures[(await source.text())].slice(0, 2));
    steps.push([options.resizeWidth, options.resizeHeight]);
    if (source.width === heavy) throw new Error('Out of memory');
    return bitmap(options.resizeWidth, options.resizeHeight, source.resized + 1);
  } };
  const root = { ownerDocument: { defaultView: view } };
  let kept, resized;
  const result = await openRendererWork({ v: 1, meta: {}, theme: {},
    assets: Object.entries(pictures).map(([id, [, , eyes]]) => ({ id, kind: 'image', eyes })),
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
  return { kept, resized, errors, peak, steps, pixels: kept.reduce((sum, [w, h]) => sum + w * h, 0) };
}
const sprite = (id, asset, more) => ({ id, type: 'sprite', props: { asset, cols: 8, rows: 4, ...more } });
const photo = (id, asset) => ({ id, type: 'media', props: { asset } });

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

test('sprite sheets keep their pixels while they fit beside a quarter for the others', async () => {
  const layers = [sprite('pet', 'asheet'), { id: 'wall', type: 'media', props: { asset: 'awall' } },
    // The same picture as a plain layer does not make the sheet smaller.
    { id: 'again', type: 'media', props: { asset: 'asheet' } }];
  const both = await decode({ awall: [7680, 4320], asheet: [4096, 3400] }, layers);
  assert.deepEqual([both.kept, both.errors], [[[2048, 1152], [4096, 3400]], []]);
  // Coming last, a sheet takes its room from all the others alike.
  const walls = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['ap' + i, [2048, 2048]]));
  const late = await decode({ ...walls, asheet: [3072, 2048] }, [sprite('pet', 'asheet'),
    ...Object.keys(walls).map(id => ({ id, type: 'media', props: { asset: id } }))]);
  assert.deepEqual(late.errors, []);
  assert.equal(late.kept.filter(([w, h]) => w === 3072 && h === 2048).length, 1);
  assert.deepEqual([late.kept.length, new Set(late.kept.map(String)).size], [9, 2]);
  assert.ok(late.pixels <= MAX_PIXELS && late.pixels > MAX_PIXELS * .9, String(late.pixels));
  // One that is too large on its own becomes smaller, and a wallpaper that needs less than a quarter stays as it is.
  const { kept: [wall, sheet], errors, pixels } = await decode({ awall: [1920, 1080], asheet: [5000, 5000] }, layers);
  assert.deepEqual([errors, wall, sheet[0] % 8, sheet[1] % 4], [[], [1920, 1080], 0, 0]);
  assert.ok(pixels <= MAX_PIXELS && sheet[0] > 3800 && sheet[1] > 3800, String(sheet));
});

test('a work with many companions shows all of them, cut between their cells', async () => {
  // Six sheets of the usual format need a little more than the budget: three on the home page, three in a chat.
  for (const count of [5, 6, 12, 62]) {
    const sheets = Object.fromEntries(Array.from({ length: count }, (_, i) => ['as' + i, [1536, 1872]]));
    const pets = Object.keys(sheets).map((id, i) => ({ ...sprite('l' + i, id, { cols: 8, rows: 9, live: i % 2 === 0 }), scenes: [i % 2 ? 'chat' : 'home'] }));
    for (const walls of [{}, { ap1: [2048, 1152], ap2: [2048, 1152] }]) {
      const { kept, resized, errors, pixels, peak } = await decode({ ...sheets, ...walls }, [...pets, ...Object.keys(walls).map(id => photo('l' + id, id))]);
      assert.deepEqual([kept.length, errors], [count + Object.keys(walls).length, []]);
      const cut = kept.filter(([width, height]) => width < height);
      assert.deepEqual([cut.length, new Set(cut.map(String)).size], [count, 1], cut.join(' '));
      const [[width, height]] = cut;
      assert.deepEqual([width % 8, height % 9], [0, 0], 'A cell ends within a pixel');
      assert.ok(Math.abs(width / height - 1536 / 1872) < .01);
      if (count < 7) assert.deepEqual([width, height], walls.ap1 ? { 5: [1432, 1746], 6: [1304, 1593] }[count] : { 5: [1536, 1872], 6: [1512, 1845] }[count]);
      // The wallpapers of a theme fill the window. They stay sharp beside any number of companions.
      assert.deepEqual(kept.filter(([width, height]) => width > height), walls.ap1 ? [[1930, 1086], [1930, 1086]] : []);
      assert.ok(pixels <= MAX_PIXELS && pixels > MAX_PIXELS * .8, String(pixels));
      assert.ok(peak <= MAX_PIXELS + 2 * 1536 * 1872, String(peak));
      assert.ok(resized <= 4, String(resized));
    }
  }
});

test('copies that cut a sheet differently share aligned cells in either order', async () => {
  const sheets = Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['as' + i, [1536, 1872]]));
  const pets = Object.keys(sheets).map((id, i) => sprite('pet' + i, id, { cols: 8, rows: 9 }));
  const copy = sprite('copy', 'as0', { cols: 6, rows: 4 });
  for (const layers of [[...pets, copy], [copy, ...pets]]) {
    const { kept, errors, pixels } = await decode(sheets, layers);
    assert.deepEqual([kept.length, errors], [6, []]);
    assert.ok(pixels <= MAX_PIXELS);
    assert.equal(kept[0][0] % 24, 0);
    assert.equal(kept[0][1] % 36, 0);
  }
});

test('intermediate resizes keep odd-sized cells separate too', async () => {
  const sheets = Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['as' + i, [4096, 4095]]));
  const pets = Object.keys(sheets).map((id, i) => sprite('pet' + i, id, { rows: 9 }));
  const { steps } = await decode(sheets, pets);
  assert.ok(steps.length > 6);
  for (const [w, h] of steps) assert.deepEqual([w % 8, h % 9], [0, 0]);
});

test('incompatible grids cannot expand a sheet beyond the budget', async () => {
  const grids = Array.from({ length: 16 }, (_, i) => sprite('l' + i, 'apet', { cols: i + 1, rows: i + 1 }));
  const { kept, pixels, errors } = await decode({ apet: [5000, 5000] }, grids);
  assert.deepEqual([kept.length, errors], [1, []]);
  assert.ok(pixels <= MAX_PIXELS && pixels > 0);
});

test('the companions of CodexPage are recognized beside any number of pictures', async () => {
  const shinobu = [366, 440, '.420,.580,.070,.060;.690,.580,.065,.060;#fff8e9'], other = [366, 440, '.4,.5,.1,.1;.6,.5,.1,.1;#ffffff'];
  const whole = (id, asset, live = true) => sprite(id, asset, { cols: 1, rows: 1, frames: 1, live });
  const walls = Object.fromEntries(Array.from({ length: 4 }, (_, i) => ['ap' + i, [2048, 2048]]));
  const photos = Object.keys(walls).map(id => photo('l' + id, id));
  const { kept, errors, pixels } = await decode({ apet: shinobu, ...walls }, [whole('pet', 'apet'), ...photos]);
  assert.deepEqual([kept.length, errors], [5, []]);
  assert.deepEqual(kept.find(([width]) => width < 1000), [366, 440], 'Its own movements only work at this size');
  assert.ok(pixels <= MAX_PIXELS && kept.filter(([width]) => width > 2000).length === 4, kept.join(' '));
  // A copy with a different grid must not disable recognition of the original.
  const copied = await decode({ apet: shinobu, ...walls }, [whole('pet', 'apet'), sprite('copy', 'apet'), ...photos]);
  assert.ok(copied.kept.some(([w, h]) => w === 366 && h === 440));
  // So do they beside sprite sheets that need more than there is.
  const crowd = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['as' + i, [1536, 1872]]));
  const full = await decode({ apet: shinobu, ...crowd }, [whole('pet', 'apet'), ...Object.keys(crowd).map(id => sprite('l' + id, id, { cols: 8, rows: 9 }))]);
  assert.deepEqual([full.kept.length, full.errors, full.kept.some(([width, height]) => width === 366 && height === 440)], [9, [], true]);
  assert.ok(full.pixels <= MAX_PIXELS, String(full.pixels));
  // Any other single picture becomes smaller like a photo, and so does this one when it only is a picture.
  for (const [picture, live] of [[other, true], [shinobu, false]]) {
    const { kept: shared } = await decode({ apet: picture, ...walls }, [whole('pet', 'apet', live), ...photos]);
    assert.ok(shared.every(([width]) => width !== 366), shared.join(' '));
  }
});

test('a photo that cannot be resized is the only one that is missing', async () => {
  const crowd = Object.fromEntries(Array.from({ length: 5 }, (_, i) => ['as' + i, [1536, 1872]]));
  const { kept, errors } = await decode({ ...crowd, awall: [3000, 3000] },
    [photo('lwall', 'awall'), ...Object.keys(crowd).map(id => sprite('l' + id, id, { cols: 8, rows: 9 }))], 3000);
  // The companions were open at their full size when it failed. They may not stay open beside the smaller ones.
  assert.deepEqual([kept.length, errors], [5, ['Out of memory']]);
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
    // Sprite sheets that need nearly everything leave a quarter to the photos.
    ({ kept, errors, pixels } = await run(order.split(' '), sprite));
    assert.deepEqual([kept.map(String).sort(), errors], [['1448,1448', '1448,1448', '1776,1736', '1776,1776', '1776,1776', '1776,1776'], []], order);
    assert.ok(pixels <= MAX_PIXELS, String(pixels));
  }
  // A small picture keeps its size, and the sheet only gives way as far as that one needs.
  const sticker = await decode({ ac1: [4096, 4096], ap1: [300, 200] }, [sprite('pet', 'ac1'), { id: 'sticker', type: 'media', props: { asset: 'ap1' } }]);
  assert.deepEqual([sticker.kept, sticker.errors], [[[300, 200], [4088, 4088]], []]);
});

// A page that takes everything and shows nothing.
const anything = () => new Proxy(function () {}, {
  get: (page, key) => key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? () => [].values() :
    key in page && !['name', 'length'].includes(key) ? page[key] : (page[key] = anything()),
  set: (page, key, value) => { page[key] = value; return true; }, apply: anything, construct: anything,
});

test('a smaller sprite sheet is read again when its companion cuts it into other cells', async () => {
  const bitmap = (width, height) => ({ width, height, close() {} });
  const view = Object.assign(anything(), { Blob, createImageBitmap: async (source, size) =>
    size ? bitmap(size.resizeWidth, size.resizeHeight) : bitmap(1536, 1872) });
  const root = Object.assign(anything(), { nodeType: 1, parentNode: null, ownerDocument: Object.assign(anything(), { defaultView: view }) });
  const pets = (count, cols) => {
    const ids = Array.from({ length: count }, (_, i) => 'as' + i);
    return { v: 1, meta: {}, theme: {}, assets: ids.map(id => ({ id, kind: 'image' })),
      layers: ids.map((id, i) => sprite('l' + i, id, { cols: i ? 8 : cols, rows: 9 })) };
  };
  const answers = [];
  // Two of them fit at their full size, which can be cut in any way.
  for (const count of [2, 6]) {
    const work = await openRendererWork(pets(count, 8), root, { selectors: [], appearanceSignal: {} },
      { playOpening: false, loadAsset: async () => new Blob(['sheet'], { type: 'image/png' }), onError: error => { throw error; } });
    const changed = pets(count, 6);
    changed.layers.push(sprite('copy', 'as0', { cols: 8, rows: 9 }));
    assert.equal(work.update(changed), count === 2, 'A later copy must not hide a change of grid');
    answers.push([work.update(pets(count, 8)), work.update(pets(count, 4))]);
    work.dispose();
  }
  assert.deepEqual(answers, [[true, true], [true, false]]);
});
