import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';

const work = name => ({ v: 1, meta: { name }, theme: {}, layers: [] });

test('writes revisioned works atomically and preserves the last good version', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-works-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const initial = await store.create(work('初稿'));
  assert.match(initial.id, /^[a-f0-9]{32}$/);
  assert.equal(initial.revision, 1);
  const [saved, stale] = await Promise.allSettled([
    store.save(initial.id, 1, work('有效版本')), store.save(initial.id, 1, work('冲突版本')),
  ]);
  assert.equal(saved.value.revision, 2);
  assert.equal(stale.reason.code, 'conflict');
  await assert.rejects(store.save(initial.id, 2, { v: 999 }), { code: 'validation-failed' });
  await assert.rejects(store.load('../outside'), { code: 'invalid' });
  const reopened = createWorkStore(root);
  assert.equal((await reopened.load(initial.id)).work.meta.name, '有效版本');
  const directory = join(root, 'minecodex', 'works');
  assert.deepEqual(await readdir(directory), [`${initial.id}.json`]);
  const malformed = 'f'.repeat(32);
  await writeFile(join(directory, `${malformed}.json`), '{invalid');
  assert.deepEqual(await reopened.list(), [
    { id: initial.id, revision: 2, createdAt: initial.createdAt, name: '有效版本' },
    { id: malformed, error: 'validation-failed' },
  ]);
});

test('renames and deletes only the selected work revision', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-works-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const selected = await store.create(work('原名'));
  const other = await store.create(work('另一份作品'));
  const directory = join(root, 'minecodex', 'works');
  for (const { id } of [selected, other]) await writeFile(join(directory, `${id}.png`), 'thumbnail fixture');
  const renamed = await store.renameWork(selected.id, 1, '新名称');
  assert.equal(renamed.work.meta.name, '新名称');
  assert.equal(renamed.createdAt, selected.createdAt);
  await assert.rejects(store.deleteWork(selected.id, 1), { code: 'conflict' });
  assert.ok((await readdir(directory)).includes(`${selected.id}.png`));
  await store.deleteWork(selected.id, renamed.revision);
  assert.deepEqual((await store.list()).map(({ id }) => id), [other.id]);
  assert.deepEqual((await readdir(directory)).sort(), [`${other.id}.json`, `${other.id}.png`]);
});

test('sets aside only works that cannot be read as a valid work', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-works-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const healthy = await store.create(work('正常作品'));
  const directory = join(root, 'minecodex', 'works');
  const [broken, newer, missing] = ['d', 'e', 'f'].map(letter => letter.repeat(32));
  await writeFile(join(directory, `${broken}.json`), '{"revision":3,"work":{"me');
  await writeFile(join(directory, `${broken}.png`), 'cover');
  const fromNewerVersion = JSON.stringify({ revision: 2, createdAt: 5, work: { v: 99, meta: { name: '新版作品' } } });
  await writeFile(join(directory, `${newer}.json`), fromNewerVersion);
  await store.archiveDamaged(broken);
  await store.archiveDamaged(newer);
  assert.deepEqual((await store.list()).map(({ id }) => id), [healthy.id]);
  // Nothing is lost: both files keep their content under a name that says what happened.
  const files = await readdir(directory);
  const kept = id => files.filter(name => name.startsWith(id));
  assert.equal(kept(broken).length, 2);
  assert.equal(kept(newer).length, 1);
  assert.match(kept(newer)[0], /\.json\.damaged-/);
  assert.equal(await readFile(join(directory, kept(newer)[0]), 'utf8'), fromNewerVersion);
  // A readable work, a missing one and a malformed ID are refused.
  await assert.rejects(store.archiveDamaged(healthy.id), { code: 'conflict' });
  await assert.rejects(store.archiveDamaged(missing), { code: 'ENOENT' });
  await assert.rejects(store.archiveDamaged('../outside'), { code: 'invalid' });
  assert.equal((await store.load(healthy.id)).work.meta.name, '正常作品');
  // The same ID can be created and set aside again without replacing the first copy.
  await writeFile(join(directory, `${newer}.json`), '{again');
  await store.archiveDamaged(newer);
  assert.equal((await readdir(directory)).filter(name => name.startsWith(newer)).length, 2);
});

test('tracks the last local launch date independently of work edits', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-launch-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const entry = await store.create(work('启动作品'));
  assert.equal(await store.lastLaunchDay(entry.id), null);
  await store.markLaunchDay(entry.id, '2026-11-13');
  const reopened = createWorkStore(root);
  assert.equal(await reopened.lastLaunchDay(entry.id), '2026-11-13');
  assert.equal((await reopened.load(entry.id)).revision, 1);
  await assert.rejects(reopened.markLaunchDay(entry.id, '2026-13-01'), { code: 'invalid' });
  await assert.rejects(reopened.markLaunchDay(entry.id, '2026-02-30'), { code: 'invalid' });
  await reopened.deleteWork(entry.id, 1);
  assert.equal(await reopened.lastLaunchDay(entry.id), null);
});

test('a work once imported as parameters-only opens unlocked and saves any change', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-license-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const created = await store.create({ ...work('原作'), layers: [{ id: 'layer', type: 'shape', x: 4, y: 8 }] });
  // A record written by an earlier version for a "parameters only" import.
  const { readFile, writeFile } = await import('node:fs/promises');
  const file = join(root, 'minecodex', 'works', `${created.id}.json`);
  const record = JSON.parse(await readFile(file, 'utf8'));
  record.restricted = true;
  record.work.meta.license = 'params';
  record.work.layers[0].locked = true;
  record.work.params = [{ key: 'layers.#layer.x', label: '横向位置' }];
  await writeFile(file, JSON.stringify(record));
  const loaded = await createWorkStore(root).load(created.id);
  assert.equal(Object.hasOwn(loaded, 'restricted'), false);
  assert.equal(loaded.work.meta.license, 'remix');
  assert.equal(loaded.work.layers[0].locked, false);
  const edits = structuredClone(loaded.work);
  edits.meta.author = '新作者';
  edits.layers[0].x = 30;
  edits.layers[0].y = 50;
  const saved = await store.save(created.id, loaded.revision, edits);
  assert.equal(saved.work.layers[0].x, 30);
  assert.equal(saved.work.layers[0].y, 50);
  assert.equal(saved.work.meta.author, '新作者');
  await assert.rejects(store.setShareInfo(created.id, saved.revision, { author: 7 }), /分享设置无效/);
  const credited = await store.setShareInfo(created.id, saved.revision, { author: '  小王  ' });
  assert.deepEqual([credited.work.meta.author, credited.work.meta.license], ['小王', 'remix']);
});

test('missing or outdated thumbnails are retried without removing a usable cover', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-thumbs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createWorkStore(root);
  const { id } = await store.create(work('海上来信'));
  const cover = join(root, 'minecodex', 'works', id + '.png');
  await assert.rejects(store.needsThumbnail('../x'), { code: 'invalid' });
  assert.equal(await store.needsThumbnail(id), true);
  await writeFile(cover, 'previous cover');
  await utimes(cover, 1, 1);
  assert.equal(await store.needsThumbnail(id), true);
  await utimes(cover, new Date(), new Date(Date.now() + 60000));
  assert.equal(await store.needsThumbnail(id), false);
  await writeFile(cover, '');
  assert.equal(await store.needsThumbnail(id), true);
  assert.equal((await store.load(id)).revision, 1);
});

test('failed reads are distinct from invalid files in a work listing', async t => {
  const root = await mkdtemp(join(tmpdir(), 'work-read-failure-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  const store = createWorkStore(root);
  const row = await store.create(work('Valid'));
  const list = await store.list(() => { throw Object.assign(new Error('busy'), {code:'EBUSY'}); });
  assert.deepEqual(list, [{id:row.id, error:'io-failed'}]);
  assert.equal((await store.list())[0].name, 'Valid');
  for (const bad of ['null', Buffer.from([0xff,0xff]), 'not JSON']) {
    await writeFile(join(root, 'minecodex','works',row.id+'.json'), bad);
    assert.deepEqual(await store.list(), [{id:row.id,error:'validation-failed'}]);
  }
});
