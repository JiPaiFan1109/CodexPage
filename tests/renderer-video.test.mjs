import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { makeFixture, fixture } from './support/renderer-fixture.mjs';
fixture.template = await fs.readFile(new URL('../engine/assets/renderer-inject.js', import.meta.url),'utf8');
test('local video attaches without a navigated iframe, pauses when hidden, and fully releases on restore', async()=>{
  const f=makeFixture();
  vm.runInNewContext(f.payloadFor({video:{url:'http://127.0.0.1:4567/'+'a'.repeat(64)+'/video.mp4'}}),f.context);
  const state=f.window.__CODEX_DREAM_SKIN_STATE__;
  assert.equal(state.artUrl,null,'a video must not allocate an unused image Blob');
  const v=f.document.getElementById('codex-dream-skin-video-frame');
  assert.equal(v.contentWindow,undefined,'A network iframe must not be used for local video');
  assert.equal(typeof state.attachVideoBlob,'function');
  assert.equal(v.muted,true);
  assert.equal(v.loop,true);
  assert.equal(v.getAttribute('tabindex'),'-1');
  assert.equal(v.getAttribute('aria-hidden'),'true');
  assert.equal(v.src,'');
  state.videoBlobUrl='blob:app://-/fixture';
  state.attachVideoBlob(state.videoBlobUrl);
  assert.equal(v.src,state.videoBlobUrl);
  f.listeners.get('video:playing')();
  assert.equal(f.attrs.get('data-dream-video-state'),'playing');
  f.document.hidden=true; f.listeners.get('document:visibilitychange')();
  assert.equal(v.paused,true);
  f.document.hidden=false; f.listeners.get('document:visibilitychange')();
  assert.equal(v.paused,false);
  state.videoUpload={chunks:['partial']};
  const lateError=f.listeners.get('video:error');
  state.cleanup();
  lateError();
  assert.equal(f.document.getElementById('codex-dream-skin-video-frame'),null);
  assert.equal(f.document.getElementById('codex-dream-skin-video-overlay'),null);
  assert.equal(f.attrs.has('data-dream-video-state'),false);
  assert.equal(f.listeners.has('document:visibilitychange'),false);
  assert.equal(f.listeners.has('video:playing'),false);
  assert.equal(state.videoUpload,undefined);
  assert.ok(f.revoked.includes('blob:app://-/fixture'));
});

test('a video behind a work that fills the window stands still, however it came to be there', async () => {
  const f = makeFixture();
  const seek = f.document.querySelector;
  let wall = true;
  f.document.querySelector = selector => selector === 'video[data-minecodex-wall]' ? wall && {} : seek(selector);
  vm.runInNewContext(f.payloadFor({video:{url:'http://127.0.0.1:4567/'+'a'.repeat(64)+'/video.mp4'}}),f.context);
  const state = f.window.__CODEX_DREAM_SKIN_STATE__, video = state.videoFrame;
  const changed = f.listeners.get('document:minecodex-wall'), tick = [...f.intervals.values()][0].callback;
  state.videoBlobUrl = 'blob:fixture-video'; state.attachVideoBlob(state.videoBlobUrl);
  assert.equal(video.playCalls, 0, 'a covered video was started');
  wall = false; changed();
  assert.equal(video.paused, false, 'the video stayed still without the work');
  // The work came back, but the page never heard of it.
  wall = true; tick();
  assert.equal(video.paused, true, 'the video plays on behind the work');
  f.document.hidden = true; f.listeners.get('document:visibilitychange')();
  f.document.hidden = false; f.listeners.get('document:visibilitychange')();
  assert.equal(video.playCalls, 1, 'the returning window started a covered video');
  // Covered again before its first picture: the browser rejects that play() with an AbortError.
  const states = [], mark = f.root.setAttribute;
  f.root.setAttribute = (name, value) => { if (name === 'data-dream-video-state') states.push(value); mark(name, value); };
  for (const [name, expected] of [['AbortError', []], ['NotSupportedError', ['error']]]) {
    video.play = () => Promise.reject(Object.assign(new Error(name), { name }));
    wall = false; changed();
    await new Promise(setImmediate);
    assert.deepEqual(states.splice(0), expected, name);
  }
  // Another copy of the file takes the place of the one that failed, still behind the work.
  wall = true; state.attachVideoBlob('blob:another-copy');
  assert.deepEqual([states, video.paused], [['loading'], true], 'the failure of the first file outlived it');
  state.cleanup();
  assert.equal(f.listeners.has('document:minecodex-wall'), false);
});

import { createHash } from 'node:crypto';
import { applyToSession } from '../engine/scripts/injector.mjs';

test('video replacement keeps the previous layer through upload and decode, even on failure', async t => {
  const f = makeFixture();
  const bytes = Buffer.alloc(900000, 42);
  const video = { url:'http://127.0.0.1:4567/'+'b'.repeat(64)+'/video.mp4', fileSize:bytes.length,
    fileSha256:createHash('sha256').update(bytes).digest('hex'), persistentCache:false };
  t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const run = expr => vm.runInNewContext(expr,f.context);
  const page = { evaluate:async expr => expr.startsWith('(() => {\n    const initialRoute') ? {codex:true} : run(expr) };
  run(f.payloadFor());
  const old = f.window.__CODEX_DREAM_SKIN_STATE__, image = old.imageLayer;
  const check = () => {
    assert.ok(f.window.__CODEX_DREAM_SKIN_STATE__ === old, 'old renderer removed before new video ready');
    assert.ok(image.parentElement === f.document.body);
    assert.ok(!f.revoked.includes(old.artUrl));
  };
  const create = f.document.createElement.bind(f.document);
  let reject = true, decoded;
  f.document.createElement = tag => {
    const node = create(tag);
    if (tag === 'video') {
      node.readyState = 0;
      queueMicrotask(() => {
        if (f.window.__CODEX_DREAM_SKIN_STATE__ !== old) return;
        check();
        if (reject) node.onerror();
        else { node.readyState = 4; decoded = node; node.oncanplay(); }
      });
    }
    return node;
  };
  const apply = () => applyToSession(page,f.payloadFor({video}),video,check);
  await assert.rejects(apply(),/decode|playable/);
  check();
  assert.ok(!old.pendingVideo);
  reject = false;
  await applyToSession(page,f.payloadFor({video}),video,phase => { if (phase !== 'attached') check(); });
  const current = f.window.__CODEX_DREAM_SKIN_STATE__;
  assert.ok(current !== old && current.videoFrame === decoded);
  assert.ok(current.videoBlobUrl && current.videoFrame.src === current.videoBlobUrl);
  assert.equal(current.videoFrame.paused,false);
  assert.equal(image.parentElement,null);
  assert.equal(f.revoked.length,2);
});
