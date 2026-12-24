import test from 'node:test';
import assert from 'node:assert/strict';
import { openAdapter as open, settle } from './fixtures/editor-adapter.mjs';

test('uninterrupted editing is still saved every few seconds', async () => {
  const e = await open();
  for (let i = 0; i < 60; i++) { e.edit(); await e.run(900); }
  assert.ok(e.saves.length >= 9 && e.saves.length <= 13, `${e.saves.length} saves in 54 seconds`);
  for (let i = 1; i < e.saves.length; i++) assert.ok(e.saves[i] - e.saves[i - 1] <= 6000, 'a longer stretch was left unsaved');
  await e.run(1000);
  assert.equal(e.status.at(-1), '已自动保存');
  // Nothing more is written once the last change is on disk, and a pause still saves after one second.
  const count = e.saves.length;
  await e.run(600000);
  assert.equal(e.saves.length, count);
  e.edit(); await e.run(999);
  assert.equal(e.saves.length, count);
  await e.run(1);
  assert.equal(e.saves.length, count + 1);
});

test('a failed save is tried again on its own, less and less often', async () => {
  let broken = true;
  const e = await open(() => broken ? { ok: false, error: { code: 'io-failed', message: '无法读取或保存作品，请重试。' } } : { ok: true });
  e.edit(); await e.run(1000);
  assert.equal(e.saves.length, 1);
  assert.match(e.status.at(-1), /^未保存/);
  assert.equal(e.nodes['重试保存'].hidden, false);
  await e.run(300000);
  const gaps = e.saves.slice(1).map((at, i) => at - e.saves[i]);
  assert.deepEqual(gaps.slice(0, 5), [5000, 10000, 20000, 40000, 60000]);
  assert.ok(gaps.every(gap => gap <= 60000));
  broken = false;
  await e.run(60000);
  assert.equal(e.status.at(-1), '已自动保存');
  assert.equal(e.nodes['重试保存'].hidden, true);
  const count = e.saves.length;
  await e.run(600000);
  assert.equal(e.saves.length, count);
});

test('the retry button saves at once', async () => {
  const e = await open(count => count === 1 ? { ok: false, error: { code: 'io-failed', message: '磁盘空间不足，请释放空间后重试。' } } : { ok: true });
  e.edit(); await e.run(1000);
  e.nodes['重试保存'].onclick();
  await settle();
  assert.equal(e.saves.length, 2);
  assert.equal(e.status.at(-1), '已自动保存');
});

test('a save that can never succeed is not repeated', async () => {
  for (const code of ['conflict', 'validation-failed', 'too-large', 'invalid', undefined]) {
    const e = await open(() => ({ ok: false, error: { code, message: '不能保存。' } }));
    e.edit(); await e.run(300000);
    assert.equal(e.saves.length, 1, String(code));
  }
});

const failed = { ok: false, error: { code: 'io-failed', message: '无法读取或保存作品，请重试。' } };

test('while the window asks whether to give the changes up, they are not saved behind its back', async () => {
  const e = await open(() => failed);
  e.edit();
  await e.askToClose();
  assert.deepEqual(e.closeResults, [{ saved: false }]);
  assert.equal(e.saves.length, 1);
  await e.run(600000);
  assert.equal(e.saves.length, 1);
  // Staying in the editor continues with the retries.
  await e.stay();
  await e.run(5000);
  assert.equal(e.saves.length, 2);
  await e.run(10000);
  assert.equal(e.saves.length, 3);
});

test('the window can also ask while a save or an import is still under way', async () => {
  // It stops waiting after a few seconds. The save fails only after that.
  let finish;
  const e = await open(count => count > 1 ? { ok: true } : new Promise(resolve => { finish = resolve; }));
  e.edit();
  await e.askToClose();
  assert.equal(e.saves.length, 1);
  finish(failed);
  await e.run(600000);
  assert.equal(e.saves.length, 1);
  await e.stay();
  await e.run(5000);
  assert.equal(e.saves.length, 2);
  assert.equal(e.status.at(-1), '已自动保存');

  // The imported picture arrives before the user has decided whether to wait for it.
  let importing = true;
  const f = await open(undefined, { page: { importPending: () => importing } });
  await f.askToClose();
  assert.deepEqual(f.closeResults, [{ saved: false, importing: true }]);
  importing = false;
  f.edit();
  await f.run(600000);
  assert.equal(f.saves.length, 0);
  await f.stay();
  await f.run(1000);
  assert.equal(f.saves.length, 1);
});

test('the same holds for the question asked on the way back to the library', async () => {
  const e = await open(() => failed);
  e.edit();
  const leaving = e.nodes['#bBack'].onclick();
  await settle();
  assert.equal(e.saves.length, 1);
  await e.run(120000);
  assert.equal(e.saves.length, 1);
  // Not closing the window after all leads back to the same question.
  await e.askToClose();
  await e.stay();
  await e.run(120000);
  assert.equal(e.saves.length, 2);
  e.nodes['继续编辑'].onclick();
  await leaving;
  await e.run(10000);
  assert.equal(e.saves.length, 3);
});
