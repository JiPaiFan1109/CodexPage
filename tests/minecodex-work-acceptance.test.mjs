import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { acceptsCodexDocument, connectVerifiedWorkTarget, runWorkAcceptance, sampleIsolatedChatStructure } from '../tools/isolated-host/work-acceptance.mjs';

const receipt = { port: 12345, browserId: 'fixture-browser', timeoutMs: 500 };

test('read-only chat sampling deduplicates repeated states and omits private fields', async () => {
  const home = { scene: 'home' };
  const snapshot = (kind, count) => ({ scene: 'chat', privateTitle: 'private fixture title', structure: {
    composerActions: [{ kind, disabled: false }], finalAssistantMarkerCount: count,
  } });
  const thinking = snapshot('stop', 0);
  const finished = snapshot('send', 1);
  const queue = [home, thinking, thinking, new Error('Execution context was destroyed'), finished];
  const session = { closed: false, async evaluate() {
    const probe = queue.shift();
    if (probe instanceof Error) throw probe;
    return probe;
  } };
  const events = [];
  await sampleIsolatedChatStructure(session, { durationMs: 5000, intervalMs: 20, report(event) {
    events.push(event);
    if (event.finalAssistantMarkerCount === 1) session.closed = true;
  } });
  assert.deepEqual(events.map(({ elapsedMs, ...event }) => event), [
    { phase: 'sample', scene: 'home', enabledStop: false, enabledSend: false, finalAssistantMarkerCount: 0 },
    { phase: 'sample', scene: 'chat', enabledStop: true, enabledSend: false, finalAssistantMarkerCount: 0 },
    { phase: 'sample', scene: null, enabledStop: false, enabledSend: false, finalAssistantMarkerCount: 0 },
    { phase: 'sample', scene: 'chat', enabledStop: false, enabledSend: true, finalAssistantMarkerCount: 1 },
    { phase: 'finished', outcome: 'disconnected', sampleCount: 5, transitionCount: 4 },
  ]);
});

test('the document policy accepts the observed desktop home and excludes companion windows', () => {
  for (const url of ['app://-/index.html', 'app://codex/']) assert.equal(acceptsCodexDocument(new URL(url)), true, url);
  for (const url of ['https://-/index.html', 'app://other/index.html', 'app://-:60/index.html',
    'app://user@-/index.html', 'app://-/avatar-overlay-composition-surface.html',
    'app://-/index.html?initialRoute=%2Favatar-overlay%2Fpreview']) {
    assert.equal(acceptsCodexDocument(new URL(url)), false, url);
  }
});

test('work target discovery always uses the supplied browser identity and read-only probing', async () => {
  for (const scene of ['home', 'chat']) {
    const target = { target: { id: 'fixture-page' }, probe: { scene }, session: { close: () => assert.fail() } };
    assert.equal(await connectVerifiedWorkTarget(receipt, async (...args) => {
      assert.deepEqual(args, [receipt.port, receipt.timeoutMs, receipt.browserId, true]);
      return [target];
    }), target);
  }
  let identityChecks = 0;
  await assert.rejects(connectVerifiedWorkTarget(receipt, async () => {
    identityChecks++;
    throw new Error('Browser identity changed');
  }), /identity changed/i);
  assert.equal(identityChecks, 1);
  await assert.rejects(connectVerifiedWorkTarget({ ...receipt, browserId: '' }, () => assert.fail()), /browser identity/i);
  for (const port of [0, 70000, NaN]) {
    await assert.rejects(connectVerifiedWorkTarget({ ...receipt, port }, () => assert.fail()), /loopback port/i);
  }
  await assert.rejects(connectVerifiedWorkTarget({ ...receipt, timeoutMs: NaN }, () => assert.fail()), /timeout/i);
});

test('missing and ambiguous pages are refused and open sessions are closed', async () => {
  for (const scenes of [[], ['home', 'chat'], ['home', null]]) {
    const closed = [];
    let calls = 0;
    const targets = scenes.map((scene, index) => ({
      probe: { scene },
      session: { close() { closed.push(index); } },
    }));
    await assert.rejects(connectVerifiedWorkTarget(receipt, async () => {
      calls++;
      return targets;
    }), /exactly one/);
    assert.equal(calls, 1);
    assert.deepEqual(closed, scenes.map((_, index) => index));
  }
});

test('a loading page is closed and rediscovered within the original budget', async () => {
  let calls = 0;
  let closed = 0;
  const ready = { probe: { scene: 'home' }, session: { close: () => assert.fail() } };
  assert.equal(await connectVerifiedWorkTarget(receipt, async (port, timeout, identity, readOnly) => {
    assert.equal(port, receipt.port);
    assert.equal(identity, receipt.browserId);
    assert.equal(readOnly, true);
    if (++calls === 1) return [{ probe: { scene: null }, session: { close() { closed++; } } }];
    assert.ok(timeout > 0 && timeout < receipt.timeoutMs);
    return [ready];
  }), ready);
  assert.equal(calls, 2);
  assert.equal(closed, 1);
});

test('a single page without a scene never becomes an accepted target', async () => {
  let probes = 0;
  let closed = 0;
  await assert.rejects(connectVerifiedWorkTarget({ ...receipt, timeoutMs: 250 }, async () => {
    probes++;
    return [{ probe: { scene: null }, session: { close() { closed++; } } }];
  }), /did not reach home or chat/);
  assert.equal(closed, probes);
  assert.ok(probes >= 2);
});

test('waiting stops immediately when identity changes or discovery becomes ambiguous', async () => {
  for (const identityChanged of [false, true]) {
    const closed = [];
    let probes = 0;
    const page = (id, scene) => ({ probe: { scene }, session: { close() { closed.push(id); } } });
    await assert.rejects(connectVerifiedWorkTarget({ ...receipt, timeoutMs: 1500 }, async () => {
      if (++probes === 1) return [page('loading', null)];
      assert.equal(probes, 2);
      if (identityChanged) throw new Error('Browser identity changed');
      return [page('first', 'home'), page('second', 'chat')];
    }), identityChanged ? /identity changed/ : /exactly one/);
    assert.equal(probes, 2);
    assert.deepEqual(closed, identityChanged ? ['loading'] : ['loading', 'first', 'second']);
  }
});

test('a ready page returned after the deadline is closed and never accepted', async () => {
  let closed = 0;
  await assert.rejects(connectVerifiedWorkTarget({ ...receipt, timeoutMs: 250 }, async () => {
    await delay(300);
    return [{ probe: { scene: 'home' }, session: { close() { closed++; } } }];
  }), /probe timeout/);
  assert.equal(closed, 1);
});

test('a different protocol or host is rejected before reading or applying a work', async () => {
  for (const url of ['https://codex/', 'app://other/', 'app://codex:123/']) {
    const commands = [];
    const listeners = new Map();
    const session = {
      async send(method) {
        commands.push(method);
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'page', url } } };
        assert.equal(method, 'Page.enable');
      },
      on(event, listener) { listeners.set(event, listener); },
      off(event, listener) {
        assert.equal(listeners.get(event), listener);
        listeners.delete(event);
      },
    };
    const following = await runWorkAcceptance({ session, target: { url: 'app://codex/' } }, {
      acceptsDocument: () => assert.fail('The route policy must not see an unrelated document'),
    });
    await following.dispose();
    assert.deepEqual(commands, ['Page.enable', 'Page.getFrameTree']);
    assert.equal(listeners.size, 0);
  }
});

for (const asyncReporter of [false, true]) test(`navigation recovers when the ${asyncReporter ? 'async' : 'sync'} error callback fails`, async () => {
  const listeners = new Map();
  const checkedNextDocument = Promise.withResolvers();
  const reportedError = Promise.withResolvers();
  const initial = { id: 'page', url: 'app://codex/' };
  const session = {
    async send(method) {
      if (method === 'Page.getFrameTree') return { frameTree: { frame: initial } };
      assert.equal(method, 'Page.enable');
    },
    on(event, listener) { listeners.set(event, listener); },
    off(event) { listeners.delete(event); },
  };
  const follower = await runWorkAcceptance({ session, target: initial }, {
    acceptsDocument(url) {
      if (url.pathname === '/failed') throw new Error('Fixture navigation failure');
      if (url.pathname === '/next') checkedNextDocument.resolve();
      return false;
    },
    onError: asyncReporter ? async error => {
      reportedError.resolve(error);
      throw new Error('Fixture async reporting failure');
    } : error => {
      reportedError.resolve(error);
      throw new Error('Fixture reporting failure');
    },
  });
  const navigate = pathname => listeners.get('Page.frameNavigated')({ frame: { ...initial, url: 'app://codex' + pathname } });
  try {
    navigate('/failed');
    assert.match((await reportedError.promise).message, /navigation failure/);
    navigate('/next');
    const didCheck = await Promise.race([checkedNextDocument.promise.then(() => true), delay(250, false)]);
    assert.equal(didCheck, true);
    await follower.dispose();
    assert.equal(listeners.size, 0);
  } finally {
    await follower.dispose().catch(() => {});
  }
});
