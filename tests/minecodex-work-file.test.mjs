import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { exportWorkFile, importWorkFile } from '../engine/minecodex/work-file.mjs';

test('imports embedded work media to the dedicated asset store and preserves local references', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-file-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const assets = createAssetStore(root);
  const file = join(root, '夹具.minecodex');
  const png = await readFile(new URL('../engine/assets/demo-background.png', import.meta.url));
  await writeFile(file, JSON.stringify({
    v: 1, meta: { name: '夹具', author: '作者' }, theme: {},
    assets: [{ id: 'aold', name: '图', kind: 'image', data: `data:image/png;base64,${png.toString('base64')}` }],
    layers: [{ id: 'l', type: 'media', props: { asset: 'aold' } }],
  }));
  const imported = await importWorkFile(file, store, assets);
  await rm(file);
  const record = await store.load(imported.id);
  const [asset] = record.work.assets;
  assert.match(asset.id, /^a[a-f0-9]{16}$/);
  assert.equal(asset.data, undefined);
  assert.equal(record.work.layers[0].props.asset, asset.id);
  assert.match((await assets.resolve([asset.id]))[asset.id], /\.png$/);
  assert.deepEqual(record.work.meta.remixOf, { name: '夹具', author: '作者' });

  await exportWorkFile(file, imported.id, store, assets);
  const portable = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(portable.assets[0].data, `data:image/png;base64,${png.toString('base64')}`);
  await assert.rejects(exportWorkFile(file, imported.id, store, assets), { code: 'EEXIST' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), portable);
  assert.equal((await readdir(root)).some(name => name.endsWith('.tmp')), false);
  const other = await mkdtemp(join(tmpdir(), 'minecodex-file-reopen-'));
  t.after(() => rm(other, { recursive: true, force: true }));
  const otherStore = createWorkStore(other);
  const otherAssets = createAssetStore(other);
  const reopened = await importWorkFile(file, otherStore, otherAssets);
  assert.equal(reopened.work.layers[0].props.asset, asset.id);
  assert.match((await otherAssets.resolve([asset.id]))[asset.id], /\.png$/);
  const assetDirectory = join(root, 'minecodex', 'assets');
  const [storedFile] = await readdir(assetDirectory);
  const damaged = Buffer.from(png);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(join(assetDirectory, storedFile), damaged);
  const corruptTarget = join(root, '损坏素材.minecodex');
  await assert.rejects(exportWorkFile(corruptTarget, imported.id, store, assets), { code: 'validation-failed' });
  await assert.rejects(readFile(corruptTarget), { code: 'ENOENT' });
  await importWorkFile(file, store, assets);
  assert.deepEqual(await readFile(join(assetDirectory, storedFile)), png);
  await exportWorkFile(corruptTarget, imported.id, store, assets);
  assert.deepEqual(JSON.parse(await readFile(corruptTarget, 'utf8')), portable);
});

test('requires embedded data for referenced media even when that asset already exists locally', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-portable-required-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const assets = createAssetStore(root);
  const png = new URL('../engine/assets/demo-background.png', import.meta.url);
  const { id } = await assets.importEmbedded(`data:image/png;base64,${(await readFile(png)).toString('base64')}`, '图');
  const file = join(root, '引用.minecodex');
  const work = {
    v: 1, meta: {}, theme: {}, assets: [{ id, kind: 'image' }],
    layers: [{ id: 'l', type: 'media', props: { asset: id } }],
  };
  await writeFile(file, JSON.stringify(work));
  await assert.rejects(importWorkFile(file, store, assets), /内嵌素材/);
  work.assets[0].data = 'data:image/png;base64,AAAA';
  await writeFile(file, JSON.stringify(work));
  await assert.rejects(importWorkFile(file, store, assets), /内嵌素材/);
  assert.deepEqual(await store.list(), []);
});

test('refuses missing or oversized referenced media before creating a portable file', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-export-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const assets = createAssetStore(root);
  const destination = join(root, '作品.minecodex');
  const draft = {
    v: 1, meta: {}, theme: {}, assets: [{ id: 'amissing', kind: 'image' }],
    layers: [{ id: 'l', type: 'media', props: { asset: 'amissing' } }],
  };
  const missing = await store.create(draft);
  await assert.rejects(exportWorkFile(destination, missing.id, store, assets), { code: 'missing-asset' });
  const png = await readFile(new URL('../engine/assets/demo-background.png', import.meta.url));
  const largeFile = join(root, 'large.png');
  await writeFile(largeFile, Buffer.concat([png, Buffer.alloc(4 * 1024 * 1024)]));
  const asset = await assets.importFile(largeFile, ['image']);
  draft.assets = [asset];
  draft.layers[0].props.asset = asset.id;
  const large = await store.create(draft);
  await assert.rejects(exportWorkFile(destination, large.id, store, assets), { code: 'too-large' });
  await assert.rejects(readFile(destination), { code: 'ENOENT' });
});
