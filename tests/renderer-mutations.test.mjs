import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { makeFixture, fixture } from './support/renderer-fixture.mjs';

fixture.template = await fs.readFile(process.env.CODEXPAGE_RENDERER_BASELINE ?? new URL('../engine/assets/renderer-inject.js', import.meta.url), 'utf8');

function install(withIdle = false) {
  const f = makeFixture({ modernMessages: true });
  const idle = new Map();
  let nextId = 0;
  if (withIdle) {
    f.window.requestIdleCallback = (callback, options) => { const id = nextId++; idle.set(id, { callback, options }); return id; };
    f.window.cancelIdleCallback = id => idle.delete(id);
  }
  vm.runInNewContext(f.payloadFor(), f.context);
  const state = f.window.__CODEX_DREAM_SKIN_STATE__;
  return { ...f, state, idle };
}

test('streaming message content does not repeatedly rescan parts', () => {
  const f = install();
  const { partObserver, metrics } = f.state;
  const start = { ...metrics };
  const markdownBlock = { nodeType: 1, matches: () => false, querySelector: () => null };
  for (let index = 0; index < 120; index++) {
    partObserver.callback([{ target: f.partFixtures.assistantMessage,
      addedNodes: [{ nodeType: 3 }, markdownBlock], removedNodes: [] }]);
    f.flushTimers();
  }
  const result = { partPasses: metrics.partPasses - start.partPasses, ensureCalls: metrics.ensureCalls - start.ensureCalls };
  console.log(`Streaming fixture: ${JSON.stringify(result)}`);
  assert.equal(result.partPasses, 0);
  f.state.cleanup();
});

test('queues one bounded idle scan for route and nested part changes without delaying root work', () => {
  const f = install(true);
  const { partObserver, rootObserver, metrics } = f.state;
  const message = f.addDynamicMessage();
  const before = { ...metrics };
  partObserver.callback([{ target: f.partFixtures.thread, addedNodes: [message], removedNodes: [] }]);
  partObserver.callback([{ target: f.partFixtures.assistantMessage, addedNodes: [{ nodeType: 1,
    matches: selector => selector.includes('overlay-dialog') || selector.includes('[role="dialog"]'), querySelector: () => null }], removedNodes: [] }]);
  f.listeners.get('navigation:navigate')();
  rootObserver.callback();
  f.flushTimers();
  assert.equal(metrics.partPasses, before.partPasses);
  assert.equal(metrics.ensureCalls, before.ensureCalls + 1);
  assert.equal(f.idle.size, 1);
  const [id, queued] = [...f.idle][0];
  assert.equal(queued.options.timeout, 250);
  f.idle.delete(id);
  queued.callback();
  assert.equal(message.getAttribute('data-ds-part'), 'message');
  assert.equal(metrics.partPasses, before.partPasses + 1);
  partObserver.callback([{ target: f.partFixtures.thread, addedNodes: [], removedNodes: [message] }]);
  assert.equal(f.idle.size, 1);
  f.state.cleanup();
  assert.equal(f.idle.size, 0);
  assert.equal(f.timers.size, 0);
  assert.equal(f.intervals.size, 0);
  assert.equal(f.listeners.size, 0);
});

test('visible resume immediately rechecks parts after skipping hidden safety ticks', () => {
  const f = install(true);
  const { metrics } = f.state;
  const safety = [...f.intervals.values()][0].callback;
  f.document.hidden = true;
  const before = { ...metrics };
  safety();
  assert.equal(metrics.safetyPasses, before.safetyPasses);
  assert.equal(metrics.ensureCalls, before.ensureCalls);
  f.state.partObserver.callback([{ target: f.partFixtures.thread, addedNodes: [], removedNodes: [] }]);
  f.document.hidden = false;
  f.listeners.get('document:visibilitychange')();
  assert.equal(metrics.partPasses, before.partPasses + 1);
  assert.equal(f.idle.size, 0);
  f.state.cleanup();
});
