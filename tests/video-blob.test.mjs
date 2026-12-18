import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { maintainSession } from '../engine/scripts/injector.mjs';
import { installVideoBlob } from '../engine/scripts/video-blob.mjs';
import { persistVideoCache } from '../engine/scripts/video-cache.mjs';

let fixtureIndex = 0;
function fixture(bytes = Buffer.alloc(700000, 9)) {
  const token = (++fixtureIndex).toString(16).padStart(64, '0');
  return { bytes, config: { url: `http://127.0.0.1:49152/${token}/video.mp4`,
    fileSize: bytes.length, fileSha256: createHash('sha256').update(bytes).digest('hex') } };
}
function sessionFixture() {
  const revoked = [], blobs = [], attached = [];
  const state = { installToken: 'installation-1', attachVideoBlob(url) { attached.push(url); } };
  const window = { __CODEX_DREAM_SKIN_STATE__: state, __CODEX_DREAM_SKIN_DISABLED__: false };
  const context = vm.createContext({ window, Blob, Uint8Array, atob, URL: {
    createObjectURL(blob) { blobs.push(blob); return `blob:fixture-${blobs.length}`; },
    revokeObjectURL(url) { revoked.push(url); },
  } });
  const session = { async evaluate(expression) { return vm.runInContext(expression, context); } };
  return { state, window, session, revoked, blobs, attached, context };
}
function mockFetch(t, bytes, check = () => {}) {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++; check(url, options);
    return new Response(bytes, { headers: { 'content-length': String(bytes.length) } });
  });
  return () => calls;
}

test('uploads exact bytes as MP4 and avoids duplicate upload and fetch', async t => {
  const { bytes, config } = fixture();
  const calls = mockFetch(t, bytes, (url, options) => {
    assert.equal(url, config.url); assert.equal(options.redirect, 'error'); assert.ok(options.signal);
  });
  const f = sessionFixture();
  await installVideoBlob(f.session, config);
  assert.equal(f.blobs.length, 1); assert.equal(f.blobs[0].type, 'video/mp4');
  assert.deepEqual(Buffer.from(await f.blobs[0].arrayBuffer()), bytes);
  assert.equal(f.state.videoBlobUrl, 'blob:fixture-1');
  assert.ok(f.state.videoBlobKey); assert.equal(f.state.videoUpload, undefined);
  await installVideoBlob(f.session, config);
  assert.equal(f.blobs.length, 1); assert.equal(calls(), 1); assert.equal(f.attached.length, 1);
});
test('rejects SHA mismatch without attaching media', async t => {
  const { bytes, config } = fixture(); config.fileSha256 = '0'.repeat(64);
  mockFetch(t, bytes); const f = sessionFixture();
  await assert.rejects(installVideoBlob(f.session, config), /SHA|hash/i);
  assert.equal(f.blobs.length, 0); assert.equal(f.state.videoUpload, undefined);
});

test('matching cache metadata cannot bypass verification and falls back to verified download', async t => {
  const { bytes, config } = fixture();
  const calls = mockFetch(t, bytes);
  const f = sessionFixture();
  let entry;
  let cacheDigests = 0;
  const store = {
    async match() { return entry?.clone(); },
    async put(_key, response) { entry = response; },
    async delete() { entry = undefined; },
  };
  Object.assign(f.context, {
    Response, setTimeout, clearTimeout,
    caches: { async open() { return store; } },
    crypto: { subtle: { digest(...args) { cacheDigests++; return webcrypto.subtle.digest(...args); } } },
  });
  const corruptBytes = Buffer.from(bytes);
  corruptBytes[0] ^= 1;
  f.context.corruptBlob = new Blob([corruptBytes]);
  await f.session.evaluate(`(${persistVideoCache.toString()})(corruptBlob, ${JSON.stringify(config)})`);
  await installVideoBlob(f.session, config);
  assert.equal(cacheDigests, 1);
  assert.equal(calls(), 1);
  assert.equal(f.blobs.length, 1);
  assert.deepEqual(Buffer.from(await f.blobs[0].arrayBuffer()), bytes);
});

test('Steam reference playback never opens the persistent video cache', async t => {
  const { bytes, config } = fixture(); config.persistentCache = false;
  mockFetch(t, bytes);
  const f = sessionFixture();
  let cacheReads = 0;
  Object.defineProperty(f.context, 'caches', {get(){cacheReads++; throw Error('Persistent cache is forbidden');}});
  const original = f.session.evaluate;
  f.session.evaluate = async expression => {
    assert.ok(!expression.startsWith('(async function restoreVideoCache'), 'must not attempt cache restore');
    return original(expression);
  };
  await installVideoBlob(f.session, config);
  assert.equal(f.attached.length, 1);
  assert.equal(cacheReads, 0);
});

test('concurrent windows share one verified download and attach independently', async t => {
  const { bytes, config } = fixture();
  const calls = mockFetch(t, bytes);
  const windows = Array.from({ length: 8 }, sessionFixture);
  await Promise.all(windows.map(f => installVideoBlob(f.session, config)));
  assert.equal(calls(), 1);
  for (const f of windows) {
    assert.equal(f.attached.length, 1);
    assert.deepEqual(Buffer.from(await f.blobs[0].arrayBuffer()), bytes);
    assert.equal(f.state.videoUpload, undefined);
  }
});

test('failed shared download is cleared so a later attempt can recover', async t => {
  const { bytes, config } = fixture();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) throw Error('temporary network failure');
    return new Response(bytes);
  });
  const windows = [sessionFixture(), sessionFixture()];
  const results = await Promise.allSettled(windows.map(f => installVideoBlob(f.session, config)));
  assert.ok(results.every(result => result.status === 'rejected'));
  assert.equal(calls, 1);
  await installVideoBlob(windows[0].session, config);
  assert.equal(calls, 2);
  assert.equal(windows[0].attached.length, 1);
});
test('rejects invalid endpoint and oversized media before fetch', async t => {
  let calls = 0; t.mock.method(globalThis, 'fetch', async () => { calls++; throw Error('unexpected'); });
  const { config } = fixture(); const f = sessionFixture();
  for (const url of ['http://localhost:49152/a/video.mp4', config.url + '?x=1', config.url.replace('127.0.0.1', 'example.com')]) {
    await assert.rejects(installVideoBlob(f.session, { ...config, url }));
  }
  await assert.rejects(installVideoBlob(f.session, { ...config, fileSize: 129 * 1024 * 1024 }));
  assert.equal(calls, 0);
});
test('pause during chunk upload cancels and clears partial bytes', async t => {
  const { bytes, config } = fixture(); mockFetch(t, bytes); const f = sessionFixture();
  const evaluate = f.session.evaluate;
  f.session.evaluate = async expression => {
    const result = await evaluate(expression);
    if (f.state.videoUpload?.chunks?.length) f.window.__CODEX_DREAM_SKIN_DISABLED__ = true;
    return result;
  };
  await assert.rejects(installVideoBlob(f.session, config), /cancel|changed|inactive/i);
  assert.equal(f.blobs.length, 0); assert.equal(f.state.videoUpload, undefined);
});
test('attachment failure revokes newly created Blob and clears state', async t => {
  const { bytes, config } = fixture(); mockFetch(t, bytes); const f = sessionFixture();
  f.state.attachVideoBlob = () => { throw Error('attach failed'); };
  await assert.rejects(installVideoBlob(f.session, config), /attach failed/);
  assert.deepEqual(f.revoked, ['blob:fixture-1']);
  assert.equal(f.state.videoUpload, undefined); assert.equal(f.state.videoBlobUrl, undefined);
});

test('attachment refusal preserves previous media and rejects the upload', async t => {
  const { bytes, config } = fixture(); mockFetch(t, bytes); const f = sessionFixture();
  f.state.videoBlobUrl = 'blob:previous';
  f.state.videoBlobKey = 'previous-key';
  f.state.attachVideoBlob = () => false;
  await assert.rejects(installVideoBlob(f.session, config), /cancel|refus/i);
  assert.deepEqual(f.revoked, ['blob:fixture-1']);
  assert.equal(f.state.videoBlobUrl, 'blob:previous');
  assert.equal(f.state.videoBlobKey, 'previous-key');
  assert.equal(f.state.videoUpload, undefined);
});
test('navigation during transfer never attaches to replacement runtime', async t => {
  const { bytes, config } = fixture(); mockFetch(t, bytes); const f = sessionFixture();
  const evaluate = f.session.evaluate;
  f.session.evaluate = async expression => {
    const result = await evaluate(expression);
    if (f.state.videoUpload?.chunks?.length) {
      f.window.__CODEX_DREAM_SKIN_STATE__ = { installToken: 'replacement', attachVideoBlob() { throw Error('wrong runtime'); } };
    }
    return result;
  };
  await assert.rejects(installVideoBlob(f.session, config), /cancel|changed|inactive/i);
  assert.equal(f.blobs.length, 0);
  assert.equal(f.window.__CODEX_DREAM_SKIN_STATE__.videoUpload, undefined);
});
test('size mismatch fails before renderer transfer', async t => {
  const { bytes, config } = fixture(); mockFetch(t, bytes.subarray(0, 100)); const f = sessionFixture();
  await assert.rejects(installVideoBlob(f.session, config), /size|length/i);
  assert.equal(f.blobs.length, 0);
});

test('health audit repairs a failed reload video without replaying the wallpaper', async t => {
  const { bytes, config } = fixture(Buffer.alloc(1000, 9));
  config.persistentCache = false;
  const f = sessionFixture();
  f.state.ensure = () => {};
  const evaluate = f.session.evaluate;
  let approved = true;
  f.session.evaluate = expression => {
    assert.notEqual(expression, 'do not send payload');
    return expression.includes('excludedPetSurface') ? {codex:approved} : evaluate(expression);
  };
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++attempts === 1) throw Error('connection lost');
    return new Response(bytes);
  });
  await assert.rejects(installVideoBlob(f.session, config), /connection lost/);
  approved = false;
  assert.equal(await maintainSession(f.session, 'do not send payload', config), false);
  assert.equal(attempts, 1);
  approved = true;
  assert.equal(await maintainSession(f.session, 'do not send payload', config), true);
  assert.equal(await maintainSession(f.session, 'do not send payload', config), true);
  assert.equal(attempts, 2);
  assert.equal(f.attached.length, 1);
});

test('unknown-length video fills one bounded buffer across uneven chunks and decodes with either renderer API', async t => {
  const { bytes, config } = fixture(Buffer.alloc(800123, 131));
  config.persistentCache = false;
  t.mock.method(globalThis,'fetch',async()=>new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0,1));
      controller.enqueue(bytes.subarray(1,502313));
      controller.enqueue(bytes.subarray(502313));
      controller.close();
    },
  })));
  for (const native of [true,false]) {
    const f = sessionFixture();
    let decoded = 0;
    f.context.Uint8Array = class extends Uint8Array {
      static fromBase64(text) { decoded++; return new Uint8Array(Buffer.from(text,'base64')); }
    };
    if (!native) f.context.Uint8Array.fromBase64 = undefined;
    await installVideoBlob(f.session,config);
    assert.equal(decoded, native ? Math.ceil(bytes.length / (256 * 1024)) : 0);
    assert.deepEqual(Buffer.from(await f.blobs[0].arrayBuffer()),bytes);
  }
});

test('stream overrun or truncation without content length never reaches the renderer', async t => {
  let stream;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(stream); controller.close(); },
  })));
  for (const length of [7,9]) {
    const { config } = fixture(Buffer.alloc(8));
    stream = Buffer.alloc(length);
    const f = sessionFixture();
    await assert.rejects(installVideoBlob(f.session, config), /size/);
    assert.equal(f.blobs.length,0);
  }
});

test('video transfer bounds in-flight bytes and orders a partial tail despite reversed delivery', async t => {
  const block = 256 * 1024;
  const {bytes,config} = fixture(Buffer.alloc(4 * block + 177));
  for (let i=0; i<bytes.length; i+=block) bytes.fill(i/block,i,Math.min(bytes.length,i+block));
  config.fileSha256 = createHash('sha256').update(bytes).digest('hex');
  config.persistentCache = false;
  mockFetch(t,bytes);
  const f = sessionFixture();
  const evaluate = f.session.evaluate;
  const order = [];
  let active = 0, peak = 0, n = 0;
  f.session.evaluate = async expression => {
    if (!expression.includes('const encoded =')) return evaluate(expression);
    const index = n++;
    active++;
    peak = Math.max(peak,active);
    if (index % 2 === 0) await new Promise(resolve => setImmediate(resolve));
    order.push(index);
    try { return await evaluate(expression); } finally { active--; }
  };
  await installVideoBlob(f.session,config);
  assert.equal(peak,2);
  assert.deepEqual(order,[1,0,3,2,4]);
  assert.deepEqual(Buffer.from(await f.blobs[0].arrayBuffer()),bytes);
});

test('a failed half of a video upload cancels the batch and a late half cannot attach', async t => {
  const {bytes,config} = fixture();
  config.persistentCache = false;
  mockFetch(t,bytes);
  const f = sessionFixture();
  const evaluate = f.session.evaluate;
  let complete, calls = 0;
  f.session.evaluate = async expression => {
    if (!expression.includes('const encoded =')) return evaluate(expression);
    calls++;
    if(calls === 1) throw Error('video transport failed');
    return new Promise(resolve=>{ complete = async () => {
      const accepted = await evaluate(expression);
      resolve(accepted);
      return accepted;
    }; });
  };
  await assert.rejects(installVideoBlob(f.session,config),/transport failed/);
  assert.equal(calls,2);
  assert.equal(f.state.videoUpload,undefined);
  assert.equal(await complete(),false);
  assert.equal(f.attached.length,0);
});
