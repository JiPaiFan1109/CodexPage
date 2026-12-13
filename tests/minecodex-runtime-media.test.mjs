import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRuntimeMedia } from '../engine/minecodex/runtime-media.mjs';

test('cancels an in-flight chunk and closes its reader', { timeout: 2000 }, async () => {
  const controller = new AbortController();
  let closed = 0;
  const reader = { type: 'video/mp4', size: 3, next: () => new Promise(() => {}), close() { closed++; } };
  const loading = loadRuntimeMedia(globalThis, reader, controller.signal);
  controller.abort();
  await assert.rejects(loading, { name: 'AbortError' });
  assert.equal(closed, 1);
});

test('rejects an incomplete chunk and closes its reader', async () => {
  let closed = 0;
  const reader = { type: 'image/png', size: 3, next: () => 'AA==', close() { closed++; } };
  await assert.rejects(loadRuntimeMedia(globalThis, reader), /Incomplete runtime media chunk/);
  assert.equal(closed, 1);
});
