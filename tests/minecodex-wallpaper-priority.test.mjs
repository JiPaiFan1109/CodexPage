import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { activeWorkPath } from '../engine/minecodex/active-work.mjs';
import { loadPayload, refreshWallpaperPayload } from '../engine/scripts/injector.mjs';

const video = { url: 'http://127.0.0.1:4567/' + 'c'.repeat(64) + '/video.mp4',
  fileSize: 4096, fileSha256: 'b'.repeat(64) };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'work-wallpaper-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'active-theme');
  await mkdir(dir);
  await copyFile(new URL('../engine/assets/demo-background.png', import.meta.url), join(dir, 'old.png'));
  await writeFile(join(dir, 'theme.json'), JSON.stringify({ schemaVersion: 1, image: 'old.png', imageOpacity: 0.3 }));
  const title = new URL('../engine/minecodex/themes/gallery-shinobu.minecodex', import.meta.url);
  const original = JSON.parse(await readFile(title, 'utf8'));
  const wall = original.layers.find(layer => layer.id === 'wall');
  const art = original.assets.find(asset => asset.id === wall.props.asset);
  const stored = await createAssetStore(root).importEmbedded(art.data, art.name);
  wall.props.asset = stored.id;
  const work = { ...original, layers: [wall], assets: [{ ...art, id: stored.id, data: undefined }] };
  const id = 'a'.repeat(32);
  const record = join(root, 'minecodex', 'works', id + '.json');
  const select = () => writeFile(activeWorkPath(root), JSON.stringify({ v: 1, id }));
  const save = revision => writeFile(record, JSON.stringify({ revision, createdAt: 1, work }));
  await mkdir(join(root, 'minecodex', 'works'));
  await save(1);
  await select();
  return { dir, root, wall, work, save, select, data: art.data };
}

test('a shared full-screen image replaces the old video and poster before the work mounts', async t => {
  const { dir, data, root } = await fixture(t);
  const loaded = await loadPayload(dir, null, video);
  assert.equal(loaded.video, null);
  const verified = await loadPayload(dir, null, video, { verifyOnly: true });
  assert.equal(verified.revision, loaded.revision);
  assert.equal(verified.video, null);
  assert.equal(verified.payload, undefined);
  assert.ok(loaded.payload.includes(data));
  assert.ok(!loaded.payload.includes(video.url));
  assert.ok(!loaded.payload.includes((await readFile(join(dir, 'old.png'))).toString('base64')));
  assert.equal((await loadPayload(dir)).revision, loaded.revision, 'identical with the video service offline');
  assert.equal(await refreshWallpaperPayload(dir, loaded, video), loaded);
  assert.equal(await refreshWallpaperPayload(dir, loaded, video, true), loaded, 'a healthy audit keeps the installed script');
  assert.equal(loaded.theme.artMetadata.width, 1600);
  assert.equal(loaded.theme.artMetadata.height, 900);
  await rm(activeWorkPath(root));
  const normal = await refreshWallpaperPayload(dir, loaded, video);
  assert.deepEqual(normal.video, video);
  assert.notEqual(normal.revision, loaded.revision);
  assert.ok(!normal.payload.includes(data));
  assert.equal((await loadPayload(dir)).theme.imageOpacity, 0.3);
});

test('selection, edits and damaged media re-evaluate the wallpaper without a restart', async t => {
  const { dir, root, wall, save, select } = await fixture(t);
  await rm(activeWorkPath(root));
  let current = await loadPayload(dir, null, video);
  assert.ok(current.video);
  await select();
  current = await refreshWallpaperPayload(dir, current, video);
  assert.equal(current.video, null);
  wall.visible = false;
  await save(2);
  current = await refreshWallpaperPayload(dir, current, video);
  assert.ok(current.video);
  wall.visible = true;
  await save(100);
  current = await refreshWallpaperPayload(dir, current, video);
  assert.equal(current.video, null);
  await rm(join(root, 'minecodex', 'assets'), { recursive: true });
  const damaged = await refreshWallpaperPayload(dir, current, video, true);
  assert.ok(damaged.video);
  assert.equal(damaged.workWarning, 'backdrop-unavailable');
  await writeFile(activeWorkPath(root), '{private');
  const invalid = await loadPayload(dir, null, video);
  assert.ok(invalid.video);
  assert.equal(invalid.workWarning, 'selection-unavailable');
  await rm(activeWorkPath(root));
  assert.equal((await refreshWallpaperPayload(dir, invalid, video)).workWarning, undefined);
});

test('decorations and conditional or translucent layers keep the local wallpaper', async t => {
  const { dir, work, wall, save } = await fixture(t);
  let revision = 1;
  for (const change of [{ part: 'mine' }, { w: 75 }, { visible: false }, { opacity: .4 },
    { scenes: ['home'] }, { time: 'night' }, { region: 'side' }, { react: { thinking: 'hide' } },
    { props: { ...wall.props, mask: 'circle' } }, { type: 'sprite' }]) {
    work.layers = [{ ...wall, ...change }];
    await save(++revision);
    assert.ok((await loadPayload(dir, null, video)).video, JSON.stringify(change));
  }
});

test('a transient read lock keeps the last good backdrop without exposing file names', async t => {
  const { dir } = await fixture(t);
  const original = await loadPayload(dir);
  const fs = (await import('node:fs/promises')).default;
  const access = fs.access;
  const blocked = t.mock.method(fs, 'access', async file => {
    if (file.endsWith('renderer-bundle.js')) throw Object.assign(new Error('private-name'), {code:'EBUSY'});
    return access(file);
  });
  await assert.rejects(refreshWallpaperPayload(dir, original, null, true), {message:'backdrop-read-busy'});
  assert.equal(original.usesBackdrop, true);
  blocked.mock.restore();
  assert.equal(await refreshWallpaperPayload(dir, original, null, true), original);
});
