import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { loadRuntimeMedia, RUNTIME_MEDIA_CHUNK } from '../engine/minecodex/runtime-media.mjs';
import { prepareRuntimeWork } from '../engine/minecodex/runtime-work-store.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { readPictureDimensions } from '../engine/scripts/image-metadata.mjs';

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

// Only the parts of each format that say how large the picture is.
const header = {
  png(width, height) {
    const bytes = Buffer.alloc(33);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    bytes.write('IHDR', 12);
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return bytes;
  },
  gif(width, height) {
    const bytes = Buffer.alloc(14);
    bytes.write('GIF89a');
    bytes.writeUInt16LE(width, 6);
    bytes.writeUInt16LE(height, 8);
    return bytes;
  },
  avif(width, height) {
    const box = (name, w, h) => {
      const bytes = Buffer.alloc(20);
      bytes.writeUInt32BE(20);
      bytes.write(name, 4);
      bytes.writeUInt32BE(w, 12);
      bytes.writeUInt32BE(h, 16);
      return bytes;
    };
    const type = Buffer.from('\0\0\0\x18ftypavif\0\0\0\0avifmif1', 'latin1');
    return Buffer.concat([type, box('ispe', 512, 512), box('ispe', width, height), box('ispe', 512, 512)]);
  },
};

test('the size of a picture is read from its header', () => {
  for (const [type, make] of Object.entries(header)) {
    assert.deepEqual(readPictureDimensions(make(6000, 4000)), { width: 6000, height: 4000 }, type);
  }
  assert.equal(readPictureDimensions(Buffer.from('not a picture at all')), null);
});

test('a small file with an enormous picture is never handed to the page', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-large-picture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const assets = [];
  for (const [name, bytes] of Object.entries({
    'photo.png': header.png(6000, 4000), 'many.png': header.png(16384, 16384), 'long.png': header.png(20000, 1),
    'moving.gif': header.gif(60000, 60000), 'modern.avif': header.avif(30000, 30000),
  })) {
    await writeFile(join(root, name), bytes);
    const { url, ...asset } = await createAssetStore(root).importFile(join(root, name), ['image']);
    assets.push(asset);
  }
  const inline = bytes => 'data:image/png;base64,' + bytes.toString('base64');
  for (const [id, bytes] of [['ainline', header.png(300, 200)], ['abomb', header.png(30000, 30000)]]) {
    assets.push({ id, name: id, kind: 'image', size: bytes.length, data: inline(bytes) });
  }
  const { id } = await createWorkStore(root).create({ v: 1, meta: { name: '大图' }, theme: {}, assets,
    layers: assets.map((asset, i) => ({ id: 'l' + i, type: 'media', props: { asset: asset.id } })) });
  const prepared = await prepareRuntimeWork(root, id);
  const opened = [];
  for (const { id, name } of assets) {
    if (prepared.work.assets.find(asset => asset.id === id).data) opened.push(name);
    else await prepared.openAsset(id).then(reader => { opened.push(name); reader.close(); },
      error => assert.match(error.message, /too large to decode/));
  }
  assert.deepEqual(opened, ['photo.png', 'ainline']);
});
