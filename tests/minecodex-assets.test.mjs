import assert from 'node:assert/strict';
import { copyFile, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';

test('copies supported media to the work store and resolves it after the source is removed', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, '原图.png');
  await copyFile(fileURLToPath(new URL('../engine/assets/demo-background.png', import.meta.url)), path);
  const store = createAssetStore(root);
  const asset = await store.importFile(path, ['image']);
  assert.match(asset.id, /^a[a-f0-9]{16}$/);
  assert.match(asset.url, /^https:\/\/media\.minecodex\.test\/[a-f0-9]{64}\.png$/);
  assert.deepEqual(await store.importFile(path, ['image']), asset);
  await unlink(path);
  assert.deepEqual(await createAssetStore(root).resolve([asset.id, '../outside']), { [asset.id]: asset.url });
  await writeFile(path, 'this is not an image');
  await assert.rejects(store.importFile(path, ['image']), { code: 'validation-failed' });
  await assert.rejects(store.importFile(path, ['video']), { code: 'invalid' });
});

test('reads a verified runtime video larger than the portable limit and rejects altered bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-runtime-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'large.mp4');
  const bytes = Buffer.alloc(5 * 1024 * 1024);
  bytes.write('ftyp', 4);
  await writeFile(path, bytes);
  const store = createAssetStore(root);
  const asset = await store.importFile(path, ['video']);
  const load = await store.prepareRuntimeAssets([asset]);
  const media = await load(asset.id);
  assert.equal(media.type, 'video/mp4');
  assert.deepEqual(media.bytes, bytes);
  assert.equal(await load('../outside'), null);
  await assert.rejects(store.readEmbedded(asset.id, 4 * 1024 * 1024), { code: 'too-large' });
  bytes[bytes.length - 1] = 1;
  await writeFile(join(root, 'minecodex', 'assets', new URL(asset.url).pathname.slice(1)), bytes);
  await assert.rejects(load(asset.id), { code: 'validation-failed' });
});
