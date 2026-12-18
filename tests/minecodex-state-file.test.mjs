import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rememberCloudShare } from '../engine/minecodex/cloud-share.mjs';
import { readTodo, todoPath, writeTodo } from '../engine/minecodex/todo-store.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'minecodex-local-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 4 }));
  const dir = join(root, 'minecodex');
  const file = join(dir, 'cloud-shares.json');
  const add = n => rememberCloudShare(root, { code: 'sample-' + n, name: 'Test ' + n });
  await add(0);
  return { root, dir, file, add, read: async () => JSON.parse(await fs.readFile(file, 'utf8')).shares };
}

function busy(code) { return Object.assign(new Error('File in use'), { code }); }

test('a temporarily busy share history is retried on read and replace without losing the previous row', async t => {
  const { dir, file, add, read } = await fixture(t);
  const { readFile, rename } = fs;
  let reads = 0, attempts = 0;
  t.mock.method(fs, 'readFile', async (path, ...rest) => {
    if (path === file && ++reads === 1) throw busy('EACCES');
    return readFile(path, ...rest);
  });
  t.mock.method(fs, 'rename', async (src, to) => {
    if (to === file && ++attempts <= 2) throw busy(attempts === 1 ? 'EPERM' : 'EBUSY');
    return rename(src, to);
  });
  await add(1);
  assert.ok(reads >= 2 && attempts >= 3);
  assert.deepEqual((await read()).map(x => x.code), ['sample-0', 'sample-1']);
  assert.deepEqual(await fs.readdir(dir), ['cloud-shares.json']);
});

test('permanent rename failure keeps the old share history intact and the next save still works', async t => {
  const { dir, file, add, read } = await fixture(t);
  const { rename } = fs;
  const patch = t.mock.method(fs, 'rename', async (src, to) => {
    if (to === file) throw busy('EPERM');
    return rename(src, to);
  });
  await assert.rejects(add(1), { code: 'EPERM' });
  patch.mock.restore();
  assert.deepEqual((await read()).map(x => x.code), ['sample-0']);
  assert.deepEqual(await fs.readdir(dir), ['cloud-shares.json']);
  await add(2);
  assert.deepEqual((await read()).map(x => x.code), ['sample-0', 'sample-2']);
});

test('a failed read or archive never replaces the existing history with a partial list', async t => {
  const { dir, file, add } = await fixture(t);
  const original = await fs.readFile(file);
  const { readFile, rename } = fs;
  const patch = t.mock.method(fs, 'readFile', (path, ...rest) => {
    if (path === file) throw busy('EIO');
    return readFile(path, ...rest);
  });
  await assert.rejects(add(1), { code: 'EIO' });
  patch.mock.restore();
  assert.deepEqual(await fs.readFile(file), original);
  const bad = '{"shares":"unknown format"}';
  await fs.writeFile(file, bad);
  const block = t.mock.method(fs, 'rename', (src, to) => {
    if (src === file) throw busy('EROFS');
    return rename(src, to);
  });
  await assert.rejects(add(2), { code: 'EROFS' });
  assert.equal(await fs.readFile(file, 'utf8'), bad);
  block.mock.restore();
  await add(3);
  const saved = (await fs.readdir(dir)).find(n => n.startsWith('cloud-shares.json.unreadable-'));
  assert.ok(saved);
  assert.equal(await fs.readFile(join(dir, saved), 'utf8'), bad);
});

test('same-process concurrent share updates retain the newest 200 distinct entries and private tasks remain separate', async t => {
  const { dir, root, add, read } = await fixture(t);
  await Promise.all([writeTodo(root, { items: [{ id: 'one', text: 'Local only' }] }),
    ...Array.from({ length: 205 }, (_, i) => add(i + 1))]);
  await add(46);
  const rows = await read();
  assert.equal(rows.length, 200);
  assert.equal(new Set(rows.map(x => x.code)).size, 200);
  assert.equal(rows[0].code, 'sample-6');
  assert.equal(rows.at(-1).code, 'sample-46');
  assert.doesNotMatch(JSON.stringify(rows), /Local only/);
  assert.equal((await readTodo(root)).items[0].text, 'Local only');
  assert.deepEqual((await fs.readdir(dir)).sort(), ['cloud-shares.json', 'todo.json']);
  assert.equal((await fs.stat(todoPath(root))).isFile(), true);
});

test('failed flush never replaces the old state and the next operation recovers', async t => {
  const { dir, file, read, add } = await fixture(t);
  const open = fs.open;
  let synced = 0;
  const patch = t.mock.method(fs, 'open', async (path, flags, ...args) => {
    const handle = await open(path, flags, ...args);
    if (flags === 'wx' && path.startsWith(file+'.')) {
      handle.sync = async () => {
        synced++;
        assert.ok((await handle.stat()).size > 0);
        throw busy('EIO');
      };
    }
    return handle;
  });
  await assert.rejects(add(1), {code:'EIO'});
  assert.equal(synced, 1);
  assert.deepEqual((await read()).map(x => x.code), ['sample-0']);
  assert.deepEqual(await fs.readdir(dir), ['cloud-shares.json']);
  patch.mock.restore();
  await add(2);
  assert.deepEqual((await read()).map(x => x.code), ['sample-0', 'sample-2']);
});
