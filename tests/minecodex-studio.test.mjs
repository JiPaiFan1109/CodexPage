import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';

const worker = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'studio-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const run = command => JSON.parse(execFileSync(process.execPath, [worker, root], {
    input: JSON.stringify(command) + '\n', encoding: 'utf8', windowsHide: true,
  }));
  const path = join(root, '我的壁纸 [01].png');
  const data = await readFile(new URL('../engine/assets/demo-background.png', import.meta.url));
  const sha256 = createHash('sha256').update(data).digest('hex');
  await writeFile(path, data);
  const command = { kind: 'create-from-media', mediaKind: 'image', name: '山海', path, sha256 };
  return { root, run, store: createWorkStore(root), command, bytes: data.length };
}

test('a media-based work has its own verified asset and editable copy on both pages', async t => {
  const { run, root, command, store, bytes } = await fixture(t);
  const saved = run(command);
  assert.equal(saved.ok, true);
  const { id } = saved.data;
  await rm(command.path);
  const { work } = await store.load(id);
  assert.equal(work.meta.name, '山海');
  assert.equal(work.layers[0].part, 'bg');
  assert.deepEqual(work.layers[0].scenes, ['home', 'chat']);
  assert.equal(work.layers[0].props.asset, work.assets[0].id);
  assert.ok((await createAssetStore(root).resolve([work.assets[0].id]))[work.assets[0].id]);
  const copy = run({ kind: 'duplicate', id });
  assert.notEqual(copy.data.id, id);
  const duplicate = await store.load(copy.data.id);
  assert.equal(duplicate.work.meta.name, '山海 副本');
  await store.renameWork(id, 1, '新名称');
  assert.equal((await store.load(copy.data.id)).work.meta.name, '山海 副本');
  const items = run({ kind: 'works.library' }).data;
  assert.equal(items.find(row => row.id === id).bytes, bytes);
  assert.equal(items.filter(row => row.remote).length, 13);
});

test('changed or incorrectly classified media cannot create a misleading new work', async t => {
  const { run, command, store } = await fixture(t);
  for (const changes of [{ sha256: 'a'.repeat(64) }, { sha256: '' }, { mediaKind: 'video' }]) {
    assert.equal(run({ ...command, ...changes }).ok, false);
  }
  assert.deepEqual(await store.list(), []);
});
