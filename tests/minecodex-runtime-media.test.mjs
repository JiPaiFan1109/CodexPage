import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRuntimeMedia, RUNTIME_MEDIA_CHUNK } from '../engine/minecodex/runtime-media.mjs';

test('native and fallback decoding keep identical bytes across a chunk boundary', async () => {
  const data = Buffer.alloc(RUNTIME_MEDIA_CHUNK + 2);
  for (let i = 0; i < data.length; i++) data[i] = i & 255;
  for (const view of [globalThis, { Blob, atob }]) {
    let reads = 0, closes = 0;
    const reader = {
      size: data.length, type: 'image/webp',
      next() {
        const start = reads++ * RUNTIME_MEDIA_CHUNK;
        return data.subarray(start, start + RUNTIME_MEDIA_CHUNK).toString('base64');
      },
      close() { closes++; },
    };
    const media = await loadRuntimeMedia(view, reader);
    assert.deepEqual(Buffer.from(await media.arrayBuffer()), data);
    assert.equal(reads, 2);
    assert.equal(closes, 1);
  }
});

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
