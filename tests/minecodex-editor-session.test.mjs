import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEditorSession } from '../engine/minecodex/editor-session.mjs';

const origin = 'https://minecodex.test/index.html';
const envelope = (type, payload = {}, id = 'request') => JSON.stringify({ v: 1, id, type, payload });

test('a blocked preset does not delay saves, conflict checks or closing', async t => {
  const gate = Promise.withResolvers();
  t.after(() => gate.resolve());
  let revision = 1;
  const session = createEditorSession({ workId:'w', getAppearance:()=>({}),
    store:{ load:()=>({work:{},revision}), async save(id,r) {
      await new Promise(ok => setImmediate(ok));
      if (revision !== r) throw Object.assign(Error('stale'),{code:'conflict'});
      return {revision:++revision};
    } },
    getPreset: async () => { await gate.promise; return {work:{assets:[]}}; } });
  const send = (type,payload) => session.receive(origin,envelope(type,payload));
  await send('editor.ready');
  const download = send('theme.install',{key:'bit'});
  const save = r => send('work.save',{workId:'w',revision:r,work:{}});
  const results = await Promise.race([Promise.all([save(1),save(1),save(2),send('editor.close')]),
    new Promise(ok => setTimeout(()=>ok(null),500))]);
  assert.ok(results,'save/close waited behind download');
  assert.deepEqual(results.map(r=>r.payload?.revision ?? r.error?.code ?? r.payload?.closed),[2,'conflict',3,true]);
  gate.resolve();
  assert.equal((await download).error.code,'cancelled');
});

test('copying a large file delays neither saves nor downloads, and copies keep their order', async t => {
  const gates = [Promise.withResolvers(), Promise.withResolvers()];
  t.after(() => gates.forEach(gate => gate.resolve()));
  const copied = [];
  let revision = 1;
  const session = createEditorSession({ workId:'w', getAppearance:()=>({}),
    store:{ load:()=>({work:{},revision}), save:()=>({revision:++revision}) },
    getPreset: async () => ({work:{assets:[]}}),
    importAsset: async () => { copied.push('pc'); await gates[0].promise; return {id:'pc'}; },
    library: { use: async () => { copied.push('library'); await gates[1].promise; return {id:'library'}; } } });
  const send = (type,payload={},id='request') => session.receive(origin,envelope(type,payload,id));
  // Before the editor is ready everything stays in one queue.
  assert.equal((await send('library.use',{libraryId:'a'})).error.code,'invalid');
  await send('editor.ready');
  const first = send('asset.import',{kinds:['video']}), second = send('library.use',{libraryId:'a'});
  const quick = await Promise.race([Promise.all([send('work.save',{workId:'w',revision:1,work:{}}),send('theme.install',{key:'bit'})]),
    new Promise(ok => setTimeout(()=>ok(null),500))]);
  assert.ok(quick,'a copy blocked the save');
  assert.ok(quick.every(reply => reply.ok));
  assert.deepEqual(copied,['pc'],'two copies ran at once');
  gates[0].resolve();
  assert.equal((await first).payload.asset.id,'pc');
  gates[1].resolve();
  assert.equal((await second).payload.asset.id,'library');
});

test('abandoned return cannot close or apply after edits resume', async () => {
  let applied = 0;
  const session = createEditorSession({workId:'w',getAppearance:()=>({}),applyWork:()=>applied++,
    store:{load:()=>({work:{},revision:1}),save:()=>({revision:2})}});
  const send = (type,payload) => session.receive(origin,envelope(type,payload));
  await send('editor.ready');
  const ready = await send('editor.close',{prepare:true,apply:true});
  assert.equal(session.isClosed(),false);
  assert.equal(applied,0);
  assert.equal(ready.payload.prepared,true);
  await send('editor.dirty',{dirty:true});
  assert.equal((await send('work.save',{workId:'w',work:{},revision:1})).payload.revision,2);
});

test('local preset write errors do not blame the network or expose paths', async () => {
  const session = createEditorSession({workId:'w',getAppearance:()=>({}),
    store:{load:()=>({work:{},revision:1})},
    async getPreset(key) { throw Object.assign(Error('PrivateFolder'), {code:key==='full'?'ENOSPC':'EIO'}); } });
  await session.receive(origin, envelope('editor.ready'));
  for (const key of ['full','unknown']) {
    const response = await session.receive(origin, envelope('theme.install',{key}));
    assert.equal(response.error.code,'io-failed');
    assert.doesNotMatch(response.error.message,/PrivateFolder|网络/);
    if (key==='full') assert.match(response.error.message,/磁盘空间/);
  }
});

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
