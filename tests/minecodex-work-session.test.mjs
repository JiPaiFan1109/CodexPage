import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import vm from 'node:vm';
import { followRendererWorkSession } from '../engine/minecodex/renderer-work-session.mjs';

const url = 'app://codex/index.html';

// A page that answers the few requests a mounted work needs.
function fakePage() {
  const session = new EventEmitter();
  let context = 0;
  const page = { session, loader: 'first', applies: [], failures: 0, silent: 0, releases: 0 };
  session.send = async (method, { expression = '' } = {}) => {
    if (method === 'Page.getFrameTree') {
      if (page.silent) {
        page.silent--;
        throw new Error('CDP command timed out: Page.getFrameTree');
      }
      return { frameTree: { frame: { id: 'main', loaderId: page.loader, url } } };
    }
    if (method === 'Page.createIsolatedWorld') return { executionContextId: ++context };
    if (method !== 'Runtime.evaluate') return {};
    let value = null;
    if (expression === 'location.href') value = url;
    else if (expression.includes('mineCodexRenew?.()')) value = !page.expired;
    else if (expression.includes('mineCodexRelease?.()')) { page.releases++; page.cancel?.(); }
    else if (expression.includes('entry.apply(')) {
      page.applies.push(/playOpening: (true|false)/.exec(expression)[1]);
      page.expired = false;
      if (page.failures) {
        page.failures--;
        throw new Error('CDP command timed out: Runtime.evaluate');
      }
      if (page.loading) await new Promise(resolve => { page.cancel = resolve; });
      value = { applied: !page.cancel, started: !page.cancel, problems: page.problems };
    }
    return { result: { value } };
  };
  page.reload = () => {
    page.loader += '+';
    session.emit('Runtime.executionContextsCleared');
    session.emit('Page.frameNavigated', { frame: { id: 'main', loaderId: page.loader, url } });
  };
  return page;
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };

async function follow(t, page) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const errors = [], incomplete = [];
  const live = await followRendererWorkSession(page.session, {
    bundle: '/* renderer */', contract: {}, acceptsDocument: () => true, onError: error => errors.push(error.message),
    onIncomplete: problems => incomplete.push(problems),
    prepare: async () => ({ id: 'a', openAsset: async () => null, work: { launch: { when: 'always' }, layers: [], assets: [] } }),
  });
  const pass = async ms => { t.mock.timers.tick(ms); await settle(); };
  return { live, errors, incomplete, pass };
}

test('a work that could not return after a reload is tried again until it does, without its opening', async t => {
  const page = fakePage();
  const { live, errors, pass } = await follow(t, page);
  assert.deepEqual(page.applies, ['true']);
  page.failures = 2;
  page.reload();
  await settle();
  assert.equal(page.applies.length, 2);
  assert.equal(errors.length, 1);
  await pass(2999);
  assert.equal(page.applies.length, 2);
  await pass(1);
  assert.equal(page.applies.length, 3);
  // The second attempt waits longer than the first one.
  await pass(5999);
  assert.equal(page.applies.length, 3);
  await pass(1);
  assert.deepEqual(page.applies, ['true', 'false', 'false', 'false']);
  for (let i = 0; i < 40; i++) await pass(2000);
  assert.equal(page.applies.length, 4, 'A mounted work was applied again');
  assert.equal(errors.length, 2);

  // After it was back once, the next failure starts with the short wait.
  page.failures = 1;
  page.reload();
  await settle();
  await pass(3000);
  assert.equal(page.applies.length, 6);
  await live.dispose();
});

test('neither a newer document nor a released work leaves an old attempt behind', async t => {
  const page = fakePage();
  const { live, pass } = await follow(t, page);
  page.failures = 1;
  page.reload();
  await settle();
  page.reload();
  await settle();
  assert.equal(page.applies.length, 3);
  await pass(30000);
  assert.equal(page.applies.length, 3);
  page.failures = 1;
  page.reload();
  await settle();
  await live.dispose();
  for (let i = 0; i < 5; i++) await pass(30000);
  assert.equal(page.applies.length, 4);
});

test('a work that ran out comes back even if the page does not answer at first', async t => {
  const page = fakePage();
  const { live, errors, pass } = await follow(t, page);
  // The page released the work while the computer slept, and is still busy waking up.
  const runOut = (silent = 0) => { page.expired = true; page.silent = silent; };
  runOut(2);
  await pass(2000);
  assert.deepEqual([page.applies.length, errors.length], [1, 1]);
  await pass(3000);
  assert.deepEqual([page.applies.length, errors.length], [1, 2]);
  await pass(5999);
  assert.equal(page.applies.length, 1);
  await pass(1);
  assert.deepEqual(page.applies, ['true', 'false']);
  for (let i = 0; i < 40; i++) await pass(2000);
  assert.equal(page.applies.length, 2, 'A mounted work was applied again');

  // Another conversation or a saved change must not talk to the work that is gone.
  runOut(1);
  await pass(2000);
  page.session.emit('Page.navigatedWithinDocument', { frameId: 'main' });
  await settle();
  assert.equal(page.applies.length, 3);
  runOut(2);
  await pass(2000);
  await live.updateWork().catch(() => {});
  await pass(6000);
  assert.equal(page.applies.length, 4);

  runOut(1);
  await pass(2000);
  await live.dispose();
  for (let i = 0; i < 5; i++) await pass(30000);
  assert.equal(page.applies.length, 4, 'A released work came back');
});

test('parts of a work that could not be shown are reported once it is mounted', async t => {
  const page = fakePage();
  page.problems = [['Decoded work image budget exceeded', 2], ['Media request failed', 1]];
  const { live, errors, incomplete } = await follow(t, page);
  assert.deepEqual(incomplete, ['2 x Decoded work image budget exceeded; 1 x Media request failed']);
  assert.deepEqual(errors, []);
  page.problems = [];
  page.reload();
  await settle();
  assert.equal(page.applies.length, 2);
  assert.equal(incomplete.length, 1);
  await live.dispose();
});

test('a work that is still loading is given up at once and leaves nothing behind', { timeout: 5000 }, async () => {
  const start = (page, options = {}) => {
    const stop = new AbortController(), errors = [];
    const done = followRendererWorkSession(page.session, {
      bundle: '/* renderer */', contract: {}, acceptsDocument: () => true, onError: error => errors.push(error.message), signal: stop.signal,
      prepare: async () => ({ id: 'a', openAsset: async () => null, work: { launch: { when: 'always' }, layers: [], assets: [] } }), ...options,
    }).then(live => live.dispose(), () => {});
    return { stop, errors, done };
  };
  const loading = fakePage();
  loading.loading = true;
  const first = start(loading);
  await settle();
  assert.equal(loading.applies.length, 1);
  first.stop.abort();
  await first.done;
  assert.equal(loading.releases, 1);
  assert.deepEqual(first.errors, [], 'Choosing another theme is no failure');
  loading.reload();
  await settle();
  assert.equal(loading.applies.length, 1, 'A later document must not get the abandoned work');

  // The choice can also change just before the work is sent.
  for (const step of ['prepare', 'quality']) {
    const page = fakePage();
    let given;
    const early = start(page, step === 'prepare'
      ? { prepare: async () => { given.abort(); return { id: 'a', work: { launch: {}, layers: [], assets: [] } }; } }
      : { quality: { read: async () => { given.abort(); return 'high'; }, report: async () => {} } });
    given = early.stop;
    await early.done;
    assert.deepEqual([step, page.applies, early.errors], [step, [], []]);
  }
});

// Runs the request the way a page does, with a clock that can jump like a computer that wakes up.
async function leasedPage(t) {
  const page = fakePage(), send = page.session.send;
  let source;
  page.session.send = async (method, params) => {
    if (params?.expression?.includes('entry.apply(')) source = params.expression;
    return send(method, params);
  };
  const { live } = await follow(t, page);
  await live.dispose();
  let clock = 0, released = 0;
  const timers = new Map();
  const context = vm.createContext({
    document: {}, media: {}, location: { href: url },
    setTimeout: (run, ms) => { const id = {}; timers.set(id, { run, at: clock + ms }); return id; },
    clearTimeout: id => { timers.delete(id); },
    MineCodexRenderer: { createRendererEntry: () => ({ apply: async () => true, started: true, dispose() { released++; } }) },
  });
  await vm.runInContext(source.replace(/globalThis\.minecodexMedia_\w+/g, 'globalThis.media'), context);
  return {
    renew: () => vm.runInContext('globalThis.mineCodexRenew?.() ?? false', context),
    // Everything that became due during the jump runs once, late, at the new time.
    jump(ms) {
      clock += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.run(); }
    },
    released: () => released,
  };
}

test('a theme outlives the sleep of the computer, and leaves within 8 s when nobody renews it', async t => {
  const page = await leasedPage(t);
  page.jump(600000);
  assert.equal(page.released(), 0, 'The watcher has not had its turn yet');
  page.jump(2500);
  assert.equal(page.renew(), true);
  page.jump(2000);
  assert.equal(page.renew(), true);
  for (let i = 0; i < 7; i++) page.jump(1000);
  assert.equal(page.released(), 0);
  page.jump(1000);
  assert.equal(page.released(), 1);
  assert.equal(page.renew(), false);
});
