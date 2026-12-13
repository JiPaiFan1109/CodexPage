import assert from 'node:assert/strict';
import test from 'node:test';
import { createChatStateObserver, readActiveChatKey } from '../engine/minecodex/chat-state.mjs';

const sample = (stop, finalCount = 0, finalMarker = null) => ({ stop, finalCount, finalMarker });

test('completion requires a newly observed turn and an additional final assistant marker', () => {
  const first = {};
  const second = {};
  const state = createChatStateObserver();
  assert.equal(state(sample(false, 1, first)), 'idle');
  assert.equal(state(sample(true, 1, first)), 'thinking');
  assert.equal(state(sample(true, 2, second)), 'thinking');
  assert.equal(state(sample(false, 2, second)), 'done');
  assert.equal(state(sample(true, 2, second)), 'thinking');
  assert.equal(state(sample(false, 2, {})), 'idle');
});

test('a switched scope does not infer completion from stale stop and final markers', () => {
  const state = createChatStateObserver();
  assert.equal(state(sample(true)), 'idle');
  assert.equal(state(sample(false, 1, {})), 'idle');
  assert.equal(state(null), 'idle');
});

test('a turn needs continuous observation across composer removal', () => {
  const state = createChatStateObserver();
  const historicalReply = {};
  assert.equal(state(sample(false)), 'idle');
  assert.equal(state(sample(true)), 'thinking');
  assert.equal(state(null), 'idle');
  assert.equal(state(sample(true, 1, historicalReply)), 'idle');
  assert.equal(state(sample(false, 1, historicalReply)), 'idle');
  assert.equal(state(sample(true, 1, historicalReply)), 'thinking');
  assert.equal(state(sample(false, 2, {})), 'done');
});

test('replacing the composer clears the previous turn in the same conversation', () => {
  const state = createChatStateObserver();
  const composer = {};
  assert.equal(state({ ...sample(false), composer }), 'idle');
  assert.equal(state({ ...sample(true), composer }), 'thinking');
  assert.equal(state({ ...sample(false, 1, {}), composer: {} }), 'idle');
});

test('a unique active thread ID survives duplicate rows but rejects conflicting active IDs', () => {
  const read = (...ids) => readActiveChatKey({ querySelectorAll: () => ids.map(id => ({ getAttribute: () => id })) });
  assert.equal(read('a', 'a'), 'a');
  assert.equal(read('a', 'b'), undefined);
  assert.equal(read(), undefined);
});
