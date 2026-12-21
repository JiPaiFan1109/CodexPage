import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { loadThemes, readCatalog, SOURCE_THEMES } from '../engine/minecodex/theme-catalog.mjs';
import { withoutThemeParticles } from '../engine/minecodex/theme-particles.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';

const rows = await readCatalog();
const published = async key => validateWork(JSON.parse(await readFile(join(SOURCE_THEMES, key + '.minecodex'), 'utf8'))).work;
const moving = work => work.layers.filter(l => l.type === 'particles');

async function temporaryRoot(t) {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-particles-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  return root;
}

test('every official theme opens without its particles and is otherwise unchanged', async t => {
  let removed = 0;
  for (const { key } of rows) {
    const before = await published(key);
    const after = withoutThemeParticles(structuredClone(before));
    removed += moving(before).length;
    assert.deepEqual(moving(after), [], key);
    assert.deepEqual(after.layers, before.layers.filter(l => l.type !== 'particles'), key);
    assert.ok(validateWork(after).ok);
    assert.deepEqual(validateWork(after).work.params, after.params, key + ' must not keep a control for nothing');
    if (key !== 'bit') assert.deepEqual({ ...after, layers: 0 }, { ...before, layers: 0 }, key);
    else {
      assert.match(before.meta.desc, /星火/);
      assert.doesNotMatch(JSON.stringify([after.meta.desc, after.params]), /星火/, 'the description must not promise them');
      assert.equal(after.params.length, before.params.length - 1);
    }
  }
  assert.equal(removed, 11);
  const root = await temporaryRoot(t);
  const themes = await loadThemes(root, createAssetStore(root), SOURCE_THEMES);
  assert.equal(themes.length, rows.length);
  for (const { key, work } of themes) assert.deepEqual(moving(work), [], key);
});

test('particles that somebody added, copied or changed stay', async () => {
  const theme = await published('gallery-rengoku');
  const [own] = moving(theme);
  const kept = (change, look = theme.theme.look) => {
    const work = structuredClone(theme);
    work.theme.look = look;
    Object.assign(work.layers.find(l => l.type === 'particles'), change);
    return moving(withoutThemeParticles(work)).length === 1;
  };
  assert.equal(kept({}), false);
  assert.equal(kept({ id: 'x7k2', visible: false }), false, 'the editor gives the layers of a theme new ids');
  assert.ok(kept({ part: 'mine' }), 'a copy belongs to the user');
  assert.ok(kept({ name: '我的火星' }));
  for (const change of [{ opacity: 1 }, { y: 10 }, { w: 50 }, { scale: 2 }, { rotate: 5 }, { blend: 'screen' }, { scenes: ['home'] }, { time: 'night' },
    { region: 'main' }, { kf: { opacity: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }, { motion: { ...own.motion, loop: 'float' } }, { react: { ...own.react, done: 'none' } }]) {
    assert.ok(kept(change), JSON.stringify(change));
  }
  for (const change of [{ count: 80 }, { color: '#ffffff' }, { speed: 1 }, { size: 1 }, { wind: 0 }, { kind: 'snow' }]) {
    assert.ok(kept({ props: { ...own.props, ...change } }), JSON.stringify(change));
  }
  assert.ok(kept({}, 'bit') && kept({}, '') && kept({}, 'gallery-paddock'), 'only the layer of that very theme is meant');
  const both = structuredClone(theme);
  both.layers.push({ ...structuredClone(own), id: 'mine', part: 'mine' });
  assert.deepEqual(moving(withoutThemeParticles(both)).map(l => l.id), ['mine']);
});

test('works that are in a library already lose them without being rewritten', async t => {
  const root = await temporaryRoot(t);
  const store = createWorkStore(root);
  const { work } = validateWork({ ...await published('gallery-giyu'), assets: [] });
  const { id } = await store.create({ v: 1, meta: { name: '旧作品' }, theme: {}, layers: [] });
  const file = join(root, 'minecodex', 'works', id + '.json');
  const old = JSON.stringify({ revision: 3, createdAt: 1, work });
  await writeFile(file, old);
  const loaded = await store.load(id);
  assert.equal(loaded.revision, 3);
  assert.deepEqual(moving(loaded.work), []);
  assert.equal(await readFile(file, 'utf8'), old);
  loaded.work.layers.push({ ...moving(work)[0], id: 'snow', part: 'mine' });
  await store.save(id, 3, loaded.work);
  assert.deepEqual(moving((await store.load(id)).work).map(l => l.id), ['snow']);
});

test('the editor names changed particles before another theme takes their place', async () => {
  const editor = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
  const theme = await published('gallery-rengoku');
  const app = vm.createContext({ LOOKS: [['gallery-rengoku']], isLaunchL: l => l.region === 'launch',
    freshLook: () => withoutThemeParticles(structuredClone(theme)) });
  vm.runInContext(editor.slice(editor.indexOf('function themeEdits(w){'), editor.indexOf('function applyLook(k){')), app);
  const changed = structuredClone(theme);
  moving(changed)[0].props.count = 80;
  const names = work => Array.from(app.themeEdits(withoutThemeParticles(work)), l => l.name);
  assert.deepEqual(names(changed), ['余烬']);
  assert.deepEqual(names(structuredClone(theme)), []);
});
