import assert from 'node:assert/strict';
import test from 'node:test';
import { createChatStateObserver, readActiveChatKey, readChatSignals } from '../engine/minecodex/chat-state.mjs';

const sample = (stop, finalCount = 0, finalMarker = null, rest = {}) => ({ stop, finalCount, finalMarker, ...rest });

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
  assert.equal(state(sample(true)), 'thinking');
  assert.equal(state(sample(false, 1, {})), 'idle');
  assert.equal(state(null), 'idle');
});

test('a turn needs continuous observation across composer removal', () => {
  const state = createChatStateObserver();
  const historicalReply = {};
  assert.equal(state(sample(false)), 'idle');
  assert.equal(state(sample(true)), 'thinking');
  assert.equal(state(null), 'idle');
  assert.equal(state(sample(true, 1, historicalReply)), 'thinking');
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

test('a draft written during an answer keeps the thinking state and its completion', () => {
  const first = {}, second = {};
  const draft = (count, marker) => sample(false, count, marker, { followUp: true });
  let state = createChatStateObserver();
  assert.equal(state(sample(false, 1, first)), 'idle');
  assert.equal(state(sample(true, 1, first)), 'thinking');
  assert.equal(state(draft(1, first)), 'thinking');
  assert.equal(state(sample(true, 1, first)), 'thinking');
  assert.equal(state(draft(2, second)), 'thinking');
  assert.equal(state(sample(true, 2, second)), 'thinking');
  assert.equal(state(sample(false, 2, second)), 'done');
  // The draft can also stay until the end, and the answer can be stopped below it.
  assert.equal(state(sample(true, 2, second)), 'thinking');
  assert.equal(state(draft(2, second)), 'thinking');
  assert.equal(state(sample(false, 3, {})), 'done');
  state = createChatStateObserver();
  state(sample(false, 1, first));
  state(sample(true, 1, first));
  state(draft(1, first));
  assert.equal(state(sample(false, 1, first)), 'idle');
  // The label alone is no proof of an answer that is being written.
  assert.equal(createChatStateObserver()(draft(1, first)), 'idle');
});

test('the first answer of a new conversation completes even when Stop was there from the start', () => {
  const only = { userCount: 1 }, draft = (count, marker, rest) => sample(false, count, marker, { followUp: true, ...rest });
  let state = createChatStateObserver();
  assert.equal(state(sample(true)), 'thinking');
  assert.equal(state(sample(true, 0, null, only)), 'thinking');
  assert.equal(state(draft(0, null, only)), 'thinking');
  assert.equal(state(sample(true, 1, {}, only)), 'thinking');
  assert.equal(state(sample(false, 1, {}, only)), 'done');
  // Cancelled before an answer.
  state = createChatStateObserver();
  state(sample(true, 0, null, only));
  assert.equal(state(sample(false)), 'idle');
  // A running conversation whose older messages appear later is not a new one. They can
  // come while Stop is there, together with its end, or while a draft takes its place.
  const older = { userCount: 4 };
  for (const [name, frames] of Object.entries({
    before: [sample(true, 3, {}, older), sample(false, 3, {}, older)],
    with: [sample(false, 3, {}, older)],
    draft: [draft(3, {}, older), sample(true, 3, {}, older), sample(false, 3, {}, older)],
    'end of draft': [draft(0, null, only), sample(false, 3, {}, older)],
    // The answers can come before the messages that they belong to.
    'answers first': [sample(false, 2, {}, only)],
    'answers alone': [sample(true, 2, {}, only), sample(false, 2, {}, { userCount: 0 })],
  })) {
    state = createChatStateObserver();
    state(sample(true, 0, null, only));
    for (const frame of frames.slice(0, -1)) assert.equal(state(frame), 'thinking', name);
    assert.equal(state(frames.at(-1)), 'idle', name);
  }
});

test('the labels of the native button tell an answer in progress from a queued message', () => {
  const node = (label, text = '') => ({
    textContent: text, getAttribute: name => name === 'aria-label' ? label : null, matches: () => false, closest: () => null,
  });
  const read = (buttons, users = 1, finals = 0) => {
    const composer = { querySelectorAll: () => buttons };
    const all = { '[data-local-conversation-final-assistant]': finals };
    const chat = { querySelectorAll: selector => Array(all[selector] ?? users).fill({}) };
    const { stop, followUp, userCount } = readChatSignals({ querySelectorAll: () => [composer] }, chat, '.composer', () => true);
    return [stop, followUp, userCount];
  };
  assert.deepEqual(read([node('停止')]), [true, false, 1]);
  assert.deepEqual(read([node('停止')], 2), [true, false, 2]);
  assert.deepEqual(read([node('发送')], 2), [false, false, 2]);
  for (const label of ['引导', '排队', '引導', '加入佇列', 'Steer', 'Queue']) assert.deepEqual(read([node(label)]), [false, true, 1]);
  // The same word on a message that waits in the queue carries visible text.
  assert.deepEqual(read([node('引导', '引导')]), [false, false, 1]);
});

test('a unique active thread ID survives duplicate rows but rejects conflicting active IDs', () => {
  const read = (...ids) => readActiveChatKey({ querySelectorAll: () => ids.map(id => ({ getAttribute: () => id })) });
  assert.equal(read('a', 'a'), 'a');
  assert.equal(read('a', 'b'), undefined);
  assert.equal(read(), undefined);
});
