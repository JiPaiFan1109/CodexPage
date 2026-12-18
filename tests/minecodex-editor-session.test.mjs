import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEditorSession } from '../engine/minecodex/editor-session.mjs';

const origin = 'https://minecodex.test/index.html';
const envelope = (type, payload = {}, id = 'request') => JSON.stringify({ v: 1, id, type, payload });

test('theme progress stays on its originating editor request and never replaces a terminal response', async () => {
  const session = createEditorSession({
    store: { load: async () => ({ work: {}, revision: 0 }) }, workId: 'fixture', getAppearance: () => ({}),
    async getPreset(key, report) {
      report?.({ done: 0, total: 100 });
      report?.({ done: 37, total: 100 });
      if (key === 'broken') throw Error('fixture verification failed');
      return { key, work: { assets: [] } };
    },
  });
  await session.receive(origin, envelope('editor.ready'));
  const events = [];
  const report = (id, progress) => events.push([id, progress.done]);
  const [failed, ok, legacy] = await Promise.all([
    session.receive(origin, envelope('theme.install', { key: 'broken' }, 'a'), undefined, report),
    session.receive(origin, envelope('theme.install', { key: 'bit' }, 'b'), undefined, report),
    session.receive(origin, envelope('theme.install', { key: 'term' }, 'c')),
  ]);
  assert.deepEqual(events, [['a', 0], ['a', 37], ['b', 0], ['b', 37]]);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'io-failed');
  assert.equal(ok.payload.theme.key, 'bit');
  assert.equal(legacy.payload.theme.key, 'term');
});

test('validates and serializes browser messages with explicit dirty and close transitions', async () => {
  let revision = 1;
  let work = { meta: { name: '原稿' } };
  const store = {
    async load() { return { work, revision }; },
    async save(id, expected, next) {
      if (id !== 'fixture' || expected !== revision) throw Object.assign(new Error('作品已更新'), { code: 'conflict' });
      work = next;
      return { revision: ++revision };
    },
  };
  let time = 5000;
  const session = createEditorSession({ store, workId: 'fixture', library: { list: () => ({ items: [] }) },
    getAppearance: () => ({ theme: 'night', reducedMotion: true }), now: () => time });
  const send = (type, payload) => session.receive(origin, envelope(type, payload));
  assert.equal(await session.receive('https://minecodex.test/frame.html', envelope('editor.ready')), null);
  assert.equal(await session.receive(origin, '{'), null);
  assert.equal((await session.receive(origin, envelope('editor.ready', { text: '雨'.repeat(400000) }))).error.code, 'too-large');
  assert.equal((await send('editor.close')).error.code, 'invalid');
  assert.equal((await send('editor.ready')).payload.reducedMotion, true);
  assert.equal((await send('unknown')).error.code, 'unsupported');
  assert.equal((await send('editor.dirty', { dirty: true })).ok, true);
  assert.equal((await send('editor.close')).error.code, 'conflict');
  assert.equal((await send('work.save', { workId: 'fixture', revision: 0, work })).error.code, 'conflict');
  assert.equal((await send('work.save', { workId: 'fixture', revision: 1, work })).payload.revision, 2);
  for (let i = 0; i < 43; i++) assert.equal((await send('library.list', { page: 0 })).ok, true);
  assert.equal((await send('library.list', { page: 0 })).error.code, 'busy');
  time += 1000;
  assert.equal((await send('editor.close')).payload.closed, true);
  assert.equal((await send('editor.ready')).error.code, 'cancelled');
});

test('after a save error, close requires an explicit discard decision', async () => {
  const session = createEditorSession({
    store: {
      load: () => ({ work: {}, revision: 1 }),
      save: () => { throw Object.assign(new Error('保存失败'), { code: 'io-failed' }); },
    },
    workId: 'fixture', getAppearance: () => ({}),
  });
  const send = (type, payload) => session.receive(origin, envelope(type, payload));
  await send('editor.ready');
  await send('editor.dirty', { dirty: true });
  assert.equal((await send('editor.ready')).error.code, 'conflict');
  assert.equal((await send('work.save', { workId: 'fixture', revision: 1, work: {} })).error.code, 'io-failed');
  assert.equal((await send('editor.close')).error.code, 'conflict');
  assert.equal((await send('editor.close', { discard: true })).payload.closed, true);
});

test('the editor cannot write work files because CodexPage codes are the only way to share', async () => {
  const session = createEditorSession({
    store: { load: () => ({ work: {}, revision: 1 }) },
    workId: 'fixture', getAppearance: () => ({}),
  });
  await session.receive(origin, envelope('editor.ready'));
  const reply = await session.receive(origin, envelope('work.export', { path: 'page-controlled' }), 'native-destination');
  assert.equal(reply.error.code, 'unsupported');
});

test('saving a recovery copy switches subsequent writes to that copy', async () => {
  const writes = [];
  const session = createEditorSession({
    store: {
      load: () => ({ work: {}, revision: 1 }),
      create: () => ({ id: 'copy', revision: 1 }),
      save: (id, revision) => { writes.push(id); return { revision: revision + 1 }; },
    },
    workId: 'original', getAppearance: () => ({}),
  });
  const send = (type, payload) => session.receive(origin, envelope(type, payload));
  await send('editor.ready');
  assert.deepEqual((await send('work.saveAsCopy', { work: {} })).payload, { workId: 'copy', revision: 1 });
  assert.equal((await send('work.save', { workId: 'original', revision: 1, work: {} })).error.code, 'invalid');
  assert.equal((await send('work.save', { workId: 'copy', revision: 1, work: {} })).payload.revision, 2);
  assert.deepEqual(writes, ['copy']);
});

test('save and save-as report normalized text, keeping words on either side of a URL', async () => {
  const { validateWork } = await import('../engine/minecodex/schema.mjs');
  const work = { v: 1, theme: {}, meta: {}, layers: [
    { type: 'text', id: 'l1', props: { text: '教程 https://example.test/a?q=3，明天看' } },
    { type: 'text', id: 'l2', props: { text: '保留 {时间}' } },
    { type: 'text', id: 'l3', props: { text: 'https://example.test' } },
    { type: 'text', id: 'l4', props: { text: 'www.example.test。下午再看' } },
  ] };
  const store = {
    load: () => ({ work, revision: 1 }),
    save: (id, revision, input) => ({ revision: revision + 1, work: validateWork(input).work }),
    create: input => ({ id: 'copy', revision: 1, work: validateWork(input).work }),
  };
  const editor = createEditorSession({ store, workId: 'fixture', getAppearance: () => ({}) });
  const send = (type, payload) => editor.receive(origin, envelope(type, payload));
  await send('editor.ready');
  const expected = [{ id: 'l1', text: '教程，明天看' }, { id: 'l3', text: '写点什么' }, { id: 'l4', text: '。下午再看' }];
  assert.deepEqual((await send('work.save', { work, workId: 'fixture', revision: 1 })).payload.textChanges, expected);
  assert.deepEqual((await send('work.saveAsCopy', { work })).payload.textChanges, expected);
  assert.equal((await send('work.save', { work: validateWork(work).work, workId: 'copy', revision: 1 })).payload.textChanges, undefined);
});
