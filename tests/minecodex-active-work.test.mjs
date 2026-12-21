import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptsCodexDocument, activeWorkPath, readActiveWork, readActiveWorkStamp, stateRootForThemeDir }
  from '../engine/minecodex/active-work.mjs';
import { createWorkFollowerController } from '../engine/minecodex/work-follower.mjs';

const ID = 'a'.repeat(32);
const OTHER = 'b'.repeat(32);

async function tempRoot(t) {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-active-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'minecodex', 'works'), { recursive: true });
  return root;
}

test('works are enabled only for the standard active-theme layout', () => {
  assert.equal(stateRootForThemeDir(join('C:\\state', 'active-theme')), 'C:\\state');
  assert.equal(stateRootForThemeDir('C:\\state\\custom-theme'), null);
  assert.equal(stateRootForThemeDir(undefined), null);
});

test('active work state accepts only a strict small selection file', async t => {
  const root = await tempRoot(t);
  assert.equal(await readActiveWork(root), null);
  for (const text of ['{', '[]', '{"v":2,"id":"' + ID + '"}', '{"v":1,"id":"ABC"}',
    '{"v":1,"id":"' + ID + '","path":"C:\\\\x"}', JSON.stringify({ v: 1, id: ID, pad: 'x'.repeat(300) })]) {
    await writeFile(activeWorkPath(root), text);
    await assert.rejects(readActiveWork(root));
  }
  await writeFile(activeWorkPath(root), '\uFEFF' + JSON.stringify({ v: 1, id: ID }));
  assert.deepEqual(await readActiveWork(root), { id: ID });
  const before = await readActiveWorkStamp(root, ID);
  await writeFile(join(root, 'minecodex', 'works', `${ID}.json`), '{}');
  assert.notEqual(await readActiveWorkStamp(root, ID), before);
});

test('document policy excludes the pet overlay and foreign origins', () => {
  assert.equal(acceptsCodexDocument('app://-/index.html'), true);
  assert.equal(acceptsCodexDocument('app://codex/index.html?initialRoute=/thread/1'), true);
  assert.equal(acceptsCodexDocument('app://-/index.html?initialRoute=/avatar-overlay'), false);
  assert.equal(acceptsCodexDocument('app://-/avatar-overlay-composition-surface.html'), false);
  assert.equal(acceptsCodexDocument('https://codex/index.html'), false);
});

test('controller mounts, switches, pauses and releases followers with their sessions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'minecodex-follow-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'bundle.js'), '/* bundle */');
  await writeFile(join(dir, 'selectors.json'), '{}');
  let selection = null;
  let stamp = 'missing';
  const events = [];
  const controller = createWorkFollowerController({
    stateRoot: dir, bundlePath: join(dir, 'bundle.js'), contractPath: join(dir, 'selectors.json'),
    readSelection: async () => { if (selection instanceof Error) throw selection; return selection && { id: selection }; },
    readStamp: async () => stamp,
    prepare: async (root, id) => ({ id }),
    follow: async (session, { prepare, bundle }) => {
      assert.equal(bundle, '/* bundle */');
      const prepared = await prepare();
      events.push(`mount:${session.name}:${prepared.id[0]}`);
      return { dispose: async () => { events.push(`dispose:${session.name}:${prepared.id[0]}`); } };
    },
    log: () => {},
  });
  const settle = () => new Promise(resolve => setTimeout(resolve, 10));
  // Followers start asynchronously; under a loaded test run 10 ms is not always enough, so wait for the expected count.
  const until = async count => {
    const deadline = Date.now() + 3000;
    while (events.length < count && Date.now() < deadline) await settle();
    await settle();
  };
  const a = { name: 'A', closed: false };
  const b = { name: 'B', closed: false };
  const sessions = new Map([['a', a]]);
  await controller.sync(sessions, false);
  await settle();
  assert.deepEqual(events, []);
  selection = ID; stamp = 'one';
  await controller.sync(sessions, false); await until(1);
  assert.deepEqual(events, ['mount:A:a']);
  sessions.set('b', b);
  await controller.sync(sessions, false); await until(2);
  assert.deepEqual(events.slice(1), ['mount:B:a']);
  selection = OTHER; stamp = 'two';
  await controller.sync(sessions, false); await until(6);
  assert.deepEqual(events.slice(2).sort(), ['dispose:A:a', 'dispose:B:a', 'mount:A:b', 'mount:B:b']);
  events.length = 0;
  await controller.sync(sessions, true); await until(2);
  assert.deepEqual(events.sort(), ['dispose:A:b', 'dispose:B:b']);
  events.length = 0;
  await controller.sync(sessions, false); await until(2);
  assert.deepEqual(events.sort(), ['mount:A:b', 'mount:B:b']);
  events.length = 0;
  sessions.delete('a');
  await controller.sync(sessions, false); await until(1);
  assert.deepEqual(events, ['dispose:A:b']);
  events.length = 0;
  selection = new Error('broken'); stamp = 'bad';
  await controller.sync(sessions, false); await until(1);
  assert.deepEqual(events, ['dispose:B:b']);
  assert.equal(controller.followerCount, 0);
  selection = ID; stamp = 'three';
  await controller.sync(sessions, false); await until(2);
  events.length = 0;
  await controller.disposeAll();
  assert.deepEqual(events, ['dispose:B:a']);
});

test('a missing renderer bundle disables works without throwing', { timeout: 10000 }, async t => {
  const unavailable = Promise.withResolvers();
  const logs = [];
  let followed = 0;
  const controller = createWorkFollowerController({
    stateRoot: 'C:\\missing-state', bundlePath: join(tmpdir(), 'no-such-bundle-' + Date.now() + '.js'), contractPath: 'nope.json',
    readSelection: async () => ({ id: ID }), readStamp: async () => 'one',
    follow: async () => { followed += 1; return { dispose: async () => {} }; },
    log: message => { logs.push(message); unavailable.resolve(); },
  });
  const sessions = new Map([['a', { closed: false }]]);
  await controller.sync(sessions, false);
  await unavailable.promise;
  await controller.sync(sessions, false);
  await controller.disposeAll();
  assert.equal(followed, 0);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /renderer unavailable/);
});

test('a starting Codex gets its work before it has an interface, and the opening plays once per window', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'minecodex-early-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const name of ['bundle.js', 'selectors.json']) await writeFile(join(dir, name), '{}');
  let selection = ID, clock = 0, fail = true;
  const starts = [];
  const controller = createWorkFollowerController({
    stateRoot: dir, bundlePath: join(dir, 'bundle.js'), contractPath: join(dir, 'selectors.json'),
    readSelection: async () => ({ id: selection }), readStamp: async () => selection,
    follow: async (session, options) => {
      starts.push([session.name, options.playOpening]);
      if (fail) throw new Error('busy page');
      session.drawn = options.onStarted;
      return { dispose: async () => {}, updateWork: async () => {} };
    },
    log: () => {}, now: () => clock,
  });
  const sync = async (sessions, waiting, paused = false) => {
    const before = starts.length;
    await controller.sync(new Map(sessions), paused, waiting && new Map(waiting));
    for (let i = 0; i < 50 && starts.length === before; i++) await new Promise(resolve => setTimeout(resolve, 2));
    await new Promise(resolve => setTimeout(resolve, 5));
    return starts.slice(before);
  };
  const page = { name: 'first', closed: false };
  assert.deepEqual(await sync([], [['a', page]]), [['first', true]]);
  clock = 2999;
  assert.deepEqual(await sync([], [['a', page]]), []);
  clock = 3000; fail = false;
  assert.deepEqual(await sync([['a', page]]), [['first', true]], 'A failure while Codex starts must not cost half a minute');
  assert.deepEqual(await sync([['a', page]]), []);
  page.drawn();
  const again = { name: 'second', closed: false };
  assert.deepEqual(await sync([['a', again]]), [['second', false]], 'A repaired connection is no new start');
  assert.deepEqual(await sync([['a', again]], [['b', { name: 'other', closed: false }]]), [['other', true]], 'Another window has its own opening');
  selection = OTHER;
  assert.deepEqual((await sync([['a', again]])).at(-1), ['second', true], 'Another work brings its own opening');
  again.drawn();
  await sync([['a', again]], undefined, true);
  assert.deepEqual(await sync([['a', again]]), [['second', true]], 'So does a wallpaper that was switched on again');
  await controller.disposeAll();
});

test('a follower that fails to start is retried after the back-off window', { timeout: 10000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'minecodex-retry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'bundle.js'), '');
  await writeFile(join(dir, 'selectors.json'), '{}');
  let clock = 0;
  let attempts = 0;
  const firstFailure = Promise.withResolvers();
  const controller = createWorkFollowerController({
    stateRoot: dir, bundlePath: join(dir, 'bundle.js'), contractPath: join(dir, 'selectors.json'),
    readSelection: async () => ({ id: ID }), readStamp: async () => 'one',
    follow: async () => { attempts += 1; throw new Error('page not ready'); },
    // The failure is logged after the retry clock starts. Disk IO can take
    // longer than a fixed sleep when the Windows runner is busy.
    log: message => { if (message.includes('page not ready')) firstFailure.resolve(); },
    now: () => clock,
  });
  const sessions = new Map([['a', { closed: false }]]);
  await controller.sync(sessions, false);
  await firstFailure.promise;
  assert.equal(attempts, 1);
  clock = 29999;
  await controller.sync(sessions, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts, 1);
  clock = 30000;
  await controller.sync(sessions, false);
  await controller.disposeAll();
  assert.equal(attempts, 2);
});

test('saving the same work reuses the live follower and coalesces saves while an update is pending', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'test.json');
  await writeFile(file, '{}');
  let stamp = 1, mounts = 0, disposals = 0;
  const updates = [];
  const ready = Promise.withResolvers(), first = Promise.withResolvers();
  const controller = createWorkFollowerController({
    stateRoot: root, bundlePath: file, contractPath: file,
    readSelection: async () => ({ id: ID }), readStamp: async () => stamp,
    follow: async () => {
      mounts++;
      ready.resolve();
      return {
        async updateWork() { updates.push(stamp); if (updates.length === 1) await first.promise; },
        async dispose() { disposals++; },
      };
    },
  });
  const sessions = new Map([['a', { closed: false }]]);
  await controller.sync(sessions, false);
  await ready.promise;
  await new Promise(resolve => setImmediate(resolve));
  for (stamp = 2; stamp <= 10; stamp++) await controller.sync(sessions, false);
  first.resolve();
  await new Promise(resolve => setImmediate(resolve));
  await controller.sync(sessions, false);
  await controller.disposeAll();
  assert.deepEqual(updates, [2, 11]);
  assert.equal(mounts, 1);
  assert.equal(disposals, 1);
});
