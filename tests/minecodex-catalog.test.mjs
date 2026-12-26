import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import sendArtwork from '../engine/minecodex/send-marks.cjs';
import fortune from '../engine/minecodex/fortune-cards.cjs';
import { MAX_ASSETS, migrateWork, validateWork } from '../engine/minecodex/schema.mjs';
import { mount, planAnimatedLayers, planLayers } from '../engine/minecodex/static-layers.mjs';
import { catalogEntries, loadThemes, readCatalog } from '../engine/minecodex/theme-catalog.mjs';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function temporaryRoot(t) {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-catalog-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  return root;
}

function sample({ key, name }) {
  return {
    v: 1, meta: { name }, theme: { look: key }, launch: { style: key },
    assets: [{ id: 'acover', name, kind: 'image', data: png }],
    layers: [{ id: 'cover', type: 'media', props: { asset: 'acover' } }],
  };
}

test('the 13 bundled themes follow the flat selector order and retain matching send marks', async t => {
  const rows = await readCatalog();
  const publicKeys = ["bit","gallery-paddock","fortune","term","gallery-giyu","gallery-shinobu","gallery-rengoku","gallery-mitsuri","gallery-muichiro","gallery-obanai","gallery-sanemi","gallery-tengen","gallery-gyomei"];
  assert.deepEqual(rows.filter(row=>row.distribution==='download').map(row=>row.key),publicKeys);
  assert.equal(rows.filter(row=>row.group==='pillars').length,9);
  const marks = sendArtwork.marks;
  assert.deepEqual(rows.map(row=>row.key).sort(),marks.map(m=>m.theme).sort());
  assert.equal(new Set(marks.map(m=>m.d)).size,marks.length);
  let shared;
  for(const row of rows) {
    const raw = JSON.parse(await readFile(new URL('../engine/minecodex/themes/'+row.key+'.minecodex',import.meta.url),'utf8'));
    const {work,ok}=validateWork(raw);
    assert.ok(ok);
    const buttons=work.layers.filter(l=>l.type==='sendButton');
    assert.equal(buttons.length,1);
    assert.equal(buttons[0].props.icon,marks.find(m=>m.theme===row.key).icon);
    if(row.group==='pillars'){
      const opening=work.layers.filter(l=>l.region==='launch');
      assert.equal(work.launch.duration,4.5);
      assert.deepEqual(opening.map(l=>l.name),['黑场','九柱底光','九柱']);
      const data=work.assets.find(a=>a.kind==='video')?.data;
      assert.ok(data?.startsWith('data:video/mp4;base64,'));
      shared??={opening,data};
      assert.deepEqual(opening,shared.opening);
      assert.ok(data===shared.data);
    }
  }
  const root = await temporaryRoot(t);
  const folder = join(root, 'themes');
  await mkdir(folder);
  for (const row of rows) await writeFile(join(folder, row.key + '.minecodex'), JSON.stringify(sample(row)));
  const store = createAssetStore(root);
  const development = await loadThemes(root, store, folder);
  assert.deepEqual(development.map(theme => theme.key), rows.map(row => row.key));

  // Give the real loader a staged manifest. Even a stray local package on disk must stay unlisted.
  for (const file of ['theme-catalog.mjs', 'theme-particles.mjs', 'schema.mjs', 'preset-library.mjs', 'cloud-share.mjs', 'state-file.mjs', 'work-summary.cjs', 'send-marks.cjs']) {
    await copyFile(new URL('../engine/minecodex/' + file, import.meta.url), join(root, file));
  }
  const themes = rows.filter(row => row.distribution === 'download');
  await writeFile(join(root, 'theme-catalog.json'), JSON.stringify({ schema: 1, themes }));
  const staged = await import(pathToFileURL(join(root, 'theme-catalog.mjs')).href);
  const cold = await staged.loadEditorCatalog(root, store);
  assert.deepEqual(cold.themes, []);
  assert.deepEqual(cold.downloads.map(theme => theme.key), publicKeys);
  // Source files remain testable with an explicit fixture directory.
  assert.deepEqual((await staged.loadThemes(root, store, folder)).map(theme => theme.key), publicKeys);
});

test('catalog rejects malformed rows, path-like keys and duplicate keys across distributions', () => {
  const row = { key: 'bit', name: '北理工', distribution: 'bundle' };
  const check = (...themes) => catalogEntries({ schema: 1, themes });
  assert.throws(() => catalogEntries({ schema: 2, themes: [row] }), /Invalid theme catalog/);
  assert.throws(() => catalogEntries({ schema: 1, themes: {} }), /Invalid theme catalog/);
  for (const key of [null, undefined, true, ['bit'], '', '../bit', '..\\bit', '/bit', 'C:\\bit', 'bit.minecodex', 'BIT', 'gallery-']) {
    assert.throws(() => check({ ...row, key }), /theme entry/, String(key));
  }
  for (const entry of [null, { ...row, name: '  ' }, { ...row, distribution: 'all' }]) {
    assert.throws(() => check(entry), /theme entry/);
  }
  assert.throws(() => check(row, { ...row, distribution: 'local' }), /duplicate theme entry/);
});

test('damaged and mismatched packages are skipped while valid built-ins and user themes still load', async t => {
  const root = await temporaryRoot(t);
  const folder = join(root, 'themes');
  const local = join(root, 'minecodex', 'themes');
  await mkdir(folder);
  await mkdir(local, { recursive: true });
  const {bit,term,fortune,'gallery-paddock':paddock}=Object.fromEntries((await readCatalog()).map(row=>[row.key,sample(row)]));
  const put = (key, work) => writeFile(join(folder, key + '.minecodex'), JSON.stringify(work));
  await writeFile(join(folder, 'gallery-giyu.minecodex'), '{');
  await put('bit', { ...bit, theme: term.theme });
  await put('term', { ...term, launch: bit.launch });
  await put('fortune', { ...fortune, meta: { name: '错名' } });
  await put('gallery-paddock', paddock);
  await writeFile(join(local, '01.minecodex'), JSON.stringify(paddock));
  await writeFile(join(local, '02.minecodex'), '{');
  await writeFile(join(local, '03.minecodex'), JSON.stringify({ ...bit, meta: { name: '本地副本' } }));
  const store = createAssetStore(root);
  const loaded = await loadThemes(root, store, folder);
  assert.deepEqual(loaded.map(theme => theme.name), [paddock.meta.name, '本地副本']);
  assert.match(loaded[1].key, /^local-[a-f0-9]{12}$/);
  for (const { work } of loaded) {
    const [asset] = work.assets;
    assert.equal(asset.data, undefined);
    assert.equal(work.layers[0].props.asset, asset.id);
    assert.equal((await store.readEmbedded(asset.id, 1024)).data, png);
  }
  delete bit.assets[0].data;
  await put('bit', bit);
  await put('term', term);
  assert.deepEqual((await loadThemes(root, store, folder)).map(theme => theme.key),
    ['gallery-paddock', 'term', loaded[1].key]);
});

test("a theme of the user's own remembers which of its names came from files", async t => {
  const root = await temporaryRoot(t), local = join(root, 'minecodex', 'themes');
  await mkdir(local, { recursive: true });
  const layers = [['theme', 'media'], ['mine', 'media'], ['mine', 'media', 'user'], ['mine', 'text']].map(([part, type, named], i) => ({ id: 'l' + i, part, type, named, name: '图层', props: {} }));
  await writeFile(join(local, '01.minecodex'), JSON.stringify({ v: 1, meta: { name: '我的' }, theme: {}, layers }));
  const store = createAssetStore(root), folder = join(root, 'themes'), [row] = await readCatalog();
  const named = theme => theme.work.layers.map(layer => layer.named);
  assert.deepEqual((await loadThemes(root, store, folder)).map(named), [['file', 'file', 'user', undefined]]);
  // The names of an official theme were published with it.
  await mkdir(folder);
  await writeFile(join(folder, row.key + '.minecodex'), JSON.stringify({ ...sample(row), assets: [], layers }));
  assert.deepEqual(named((await loadThemes(root, store, folder))[0]), [undefined, 'file', 'user', undefined]);
});

test('the last referenced asset survives at 64 and a 65th is rejected before normalization', () => {
  assert.equal(MAX_ASSETS, 64);
  const work = sample({ key: 'term', name: '边界' });
  work.assets.unshift(...Array.from({ length: 63 }, (_, i) => ({ id: 'a' + i, kind: 'image' })));
  const accepted = migrateWork(work);
  assert.equal(accepted.assets.length, 64);
  assert.equal(accepted.layers[0].props.asset, 'acover');
  assert.equal(accepted.assets.at(-1).data, png);
  work.assets.unshift({ id: 'aextra', kind: 'image' });
  assert.throws(() => migrateWork(work), /exceeds 64 assets/);
  assert.deepEqual(validateWork(work), { ok: false, work: null, errors: ['Work exceeds 64 assets'] });
});

test('verified embedded images avoid temporary writes on re-open and repair same-size corruption', async t => {
  const root = await temporaryRoot(t);
  const store = createAssetStore(root);
  const first = await store.importEmbedded(png, '原图');
  const directory = join(root, 'minecodex', 'assets');
  const filename = new URL(first.url).pathname.slice(1);
  const file = join(directory, filename);
  // A temporary write followed by deletion also changes the directory timestamp.
  const past = new Date(2001, 0, 1);
  await utimes(directory, past, past);
  const before = (await stat(directory)).mtimeMs;
  const reopened = createAssetStore(root);
  assert.deepEqual(await reopened.importEmbedded(png, '另一标签'), { ...first, name: '另一标签' });
  assert.equal((await stat(directory)).mtimeMs, before);
  const damaged = await readFile(file);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(file, damaged);
  await assert.rejects(reopened.readEmbedded(first.id, 1024), { code: 'validation-failed' });
  assert.deepEqual(await reopened.importEmbedded(png, '原图'), first);
  assert.equal((await reopened.readEmbedded(first.id, 1024)).data, png);
  await assert.rejects(reopened.importEmbedded('data:image/png;base64,YWJj', '无效'), { code: 'validation-failed' });
  assert.deepEqual(await readdir(directory), [filename]);
});

// Only text nodes and one controllable timeout are needed to exercise the real mount lifecycle.
function textOverlay(reduced) {
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const timers = new Map();
  let nextId = 0;
  const view = Object.assign(new EventTarget(), {
    matchMedia: () => motion,
    setTimeout(callback, delay) { timers.set(++nextId, { callback, delay }); return nextId; },
    clearTimeout(id) { timers.delete(id); },
  });
  const doc = Object.assign(new EventTarget(), { defaultView: view, hidden: false });
  doc.createElement = () => ({
    ownerDocument: doc, nodeType: 1, dataset: {}, style: { setProperty() {} }, children: [],
    hasAttribute: () => false, setAttribute() {},
    append(...nodes) { this.children.push(...nodes); for (const node of nodes) node.parentElement = this; },
    remove() { this.parentElement.children = this.parentElement.children.filter(node => node !== this); },
    get firstElementChild() { return this.children[0]; },
    get firstChild() { return this.text ?? this.children[0]; },
    set textContent(value) { this.text = { nodeValue: value }; },
    get textContent() { return this.text?.nodeValue ?? this.children.map(node => node.textContent).join(''); },
  });
  return { root: doc.createElement(), doc, view, timers };
}

for (const reduced of [false, true]) {
  test(`date and daily fortune refresh at local midnight and on resume (reduced motion: ${reduced})`, () => {
    const { root, doc, view, timers } = textOverlay(reduced);
    const work = { v: 1, meta: {}, theme: { look: 'fortune' }, layers: [
      { id: 'daily', type: 'text', props: { text: '{日期}|{运势}|{宜}|{忌}' }, motion: { enter: 'none' } },
    ] };
    let now = new Date(2026, 11, 12, 23, 59, 58);
    const label = date => {
      const card = fortune.fortuneLabels(now);
      return [date, card.运势, card.宜, card.忌].join('|');
    };
    const saturday = label('12月12日 周六');
    assert.equal(planLayers(work, { now }).layers[0].props.text, saturday);
    const live = mount(planAnimatedLayers(work, { now }), root, { readTime: () => now });
    try {
      assert.equal(root.textContent, saturday);
      assert.equal(timers.size, 1);
      const [[id, midnight]] = timers;
      assert.equal(midnight.delay, 2000);
      timers.delete(id);
      now = new Date(2026, 11, 13);
      midnight.callback();
      const sunday = label('12月13日 周日');
      assert.notEqual(sunday.slice(9), saturday.slice(9));
      assert.equal(root.textContent, sunday);
      now = new Date(2026, 11, 13, 18, 30);
      view.dispatchEvent(new Event('focus'));
      assert.equal(root.textContent, sunday);
      assert.deepEqual([...timers.values()].map(timer => timer.delay), [new Date(2026, 11, 14) - now]);
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      assert.equal(timers.size, 0);
      now = new Date(2026, 11, 14, 1);
      doc.hidden = false;
      doc.dispatchEvent(new Event('visibilitychange'));
      assert.equal(root.textContent, label('12月14日 周一'));
      now = new Date(2026, 11, 15, 8);
      view.dispatchEvent(new Event('focus'));
      assert.equal(root.textContent, label('12月15日 周二'));
    } finally { live.unmount(); }
    view.dispatchEvent(new Event('focus'));
    doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(timers.size, 0);
    assert.equal(root.textContent, '');
  });

  test(`the clock and the greeting keep the right time (reduced motion: ${reduced})`, () => {
    const { root, doc, timers } = textOverlay(reduced);
    const work = { v: 1, meta: {}, theme: {}, layers: [
      { id: 'clock', type: 'clock', props: { date: false }, motion: { enter: 'none' } },
      { id: 'hello', type: 'text', props: { text: '|{问候}|{时间}|{日期}' }, motion: { enter: 'none' } },
    ] };
    let now = new Date(2026, 11, 13, 10, 59, 20);
    const live = mount(planAnimatedLayers(work, { now }), root, { readTime: () => now });
    try {
      assert.equal(root.textContent, '10:59|早上好|10:59|12月13日 周日');
      const [[id, minute]] = timers;
      assert.equal(minute.delay, 40000);
      timers.delete(id);
      now = new Date(2026, 11, 13, 11, 0);
      minute.callback();
      assert.equal(root.textContent, '11:00|下午好|11:00|12月13日 周日');
      assert.deepEqual([...timers.values()].map(timer => timer.delay), [60000]);
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      assert.equal(timers.size, 0);
      now = new Date(2026, 11, 14, 0, 5, 30);
      doc.hidden = false;
      doc.dispatchEvent(new Event('visibilitychange'));
      assert.equal(root.textContent, '00:05|早上好|00:05|12月14日 周一');
      assert.deepEqual([...timers.values()].map(timer => timer.delay), [30000]);
    } finally { live.unmount(); }
    assert.equal(timers.size, 0);
  });
}
