import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { attachVideoFile } from '../engine/scripts/video-cache.mjs';
import { installVideoBlob } from '../engine/scripts/video-blob.mjs';
import { CdpSession, loadPayload, localVideoFile, maintainSession } from '../engine/scripts/injector.mjs';

const bytes = Buffer.from('a short local video');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const video = { url: `http://127.0.0.1:23999/${'a'.repeat(64)}/video.mp4`, fileSize: bytes.length, fileSha256: sha256 };

// The page side: a file input as the receiver, and a video that loads or fails.
function page({ state = {}, readable = true, frame = true } = {}) {
  const made = [], revoked = [];
  const listeners = {};
  const media = frame ? { readyState: 0, error: null, addEventListener(name, handler) { listeners[name] = handler; } } : null;
  Object.assign(state, { installToken: 'now', videoFrame: media, attachVideoBlob(url) {
    state.attached = url;
    if (media) setTimeout(() => { if (readable) { media.readyState = 2; listeners.loadeddata?.(); } else { media.error = { code: 4 }; listeners.error?.(); } }, 0);
    return true;
  } });
  const window = { __CODEX_DREAM_SKIN_STATE__: state };
  const context = vm.createContext({ window, setTimeout, clearTimeout,
    URL: { createObjectURL(blob) { made.push(blob); return `blob:${made.length}`; }, revokeObjectURL(url) { revoked.push(url); } } });
  const file = { size: bytes.length, slice: (from, to, type) => ({ from, to, type }) };
  const run = (receiver, ...args) => vm.runInContext(`(${attachVideoFile.toString()})`, context).apply(receiver, args);
  return { state, window, media, made, revoked, file, run };
}

test('a page plays the checked file itself and drops the video it replaces', async () => {
  const f = page({ state: { videoBlobUrl: 'blob:old', videoBlobKey: 'old' } });
  assert.equal(await f.run({ files: [f.file] }, bytes.length, 'key', 'now', false), true);
  assert.deepEqual(f.made, [{ from: 0, to: bytes.length, type: 'video/mp4' }]);
  assert.equal(f.state.videoBlobUrl, 'blob:1');
  assert.equal(f.state.videoBlobKey, 'key');
  assert.deepEqual(f.revoked, ['blob:old']);
});

test('an unreadable, changed or superseded file leaves the previous video in place', async () => {
  const unreadable = page({ state: { videoBlobUrl: 'blob:old', videoBlobKey: 'old' }, readable: false });
  assert.equal(await unreadable.run({ files: [unreadable.file] }, bytes.length, 'key', 'now', false), false);
  assert.equal(unreadable.state.videoBlobUrl, 'blob:old');
  assert.deepEqual(unreadable.revoked, ['blob:1']);
  for (const [name, receiver, size, token] of [['another size', null, bytes.length + 1, 'now'], ['no file', { files: [] }, bytes.length, 'now'], ['another installation', null, bytes.length, 'later']]) {
    const f = page();
    assert.equal(await f.run(receiver ?? { files: [f.file] }, size, 'key', token, false), false, name);
    assert.equal(f.made.length, 0, name);
  }
});

test('a staged replacement attaches to the waiting frame only', async () => {
  const f = page({ state: { videoBlobUrl: 'blob:old' } });
  const pending = f.state.pendingVideo = { installToken: 'next', attachVideoBlob(url) { this.attached = url; return true; } };
  assert.equal(await f.run({ files: [f.file] }, bytes.length, 'key', 'next', true), true);
  assert.equal(pending.attached, 'blob:1');
  assert.equal(f.state.attached, undefined);
  assert.equal(f.state.videoBlobUrl, 'blob:old');
});

test('only a checked MP4 of this library is opened from disk, and no path reaches the page', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'local-video-')));
  try {
    const themeDir = path.join(root, 'active-theme'), items = path.join(root, 'wallpaper-library', 'items', 'one');
    await fs.mkdir(items, { recursive: true });
    await fs.mkdir(themeDir);
    const inside = path.join(items, 'wallpaper.mp4'), outside = path.join(root, 'elsewhere.mp4'), ready = path.join(root, 'video-ready.json');
    await fs.writeFile(inside, bytes);
    await fs.writeFile(outside, bytes);
    const choose = (filePath, extra = {}) => fs.writeFile(path.join(root, 'video-theme.json'), JSON.stringify({
      schema: 'codex-dream-skin-video/1', filePath, expectedSize: bytes.length, expectedSha256: sha256, ...extra }));
    await choose(inside);
    assert.equal(await localVideoFile(themeDir, video, ready), inside);
    assert.equal(await localVideoFile(path.join(root, 'other-theme'), video, ready), null, 'Only the installed layout is known');
    await choose(outside);
    assert.equal(await localVideoFile(themeDir, video, ready), null, 'A file outside the library is uploaded instead');
    await choose(path.join(items, '..', '..', '..', 'elsewhere.mp4'));
    assert.equal(await localVideoFile(themeDir, video, ready), null, 'A path must not lead out of the library');
    await choose(inside, { expectedSha256: 'b'.repeat(64) });
    assert.equal(await localVideoFile(themeDir, video, ready), null, 'Another selection than the one being shown');
    await choose(inside);
    await fs.writeFile(inside, Buffer.from('another short video'));
    assert.equal(await localVideoFile(themeDir, video, ready), null, 'Changed contents');
    await fs.writeFile(path.join(themeDir, 'theme.json'), JSON.stringify({ schemaVersion: 1, id: 'test', image: 'demo-background.png' }));
    await fs.copyFile(new URL('../engine/assets/demo-background.png', import.meta.url), path.join(themeDir, 'demo-background.png'));
    const loaded = await loadPayload(themeDir, null, { ...video, filePath: inside });
    assert.equal(loaded.video.filePath, inside);
    assert.ok(!JSON.stringify(loaded.video).includes('wallpaper-library') && !loaded.payload.includes('wallpaper-library'), 'The page must not learn where the file is');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('the file is offered through a file input of the verified document, and a refusal falls back to the upload', async () => {
  const session = Object.create(CdpSession.prototype);
  const calls = [];
  session.closed = false;
  const waits = new Map();
  session.send = async (method, params, timeoutMs) => {
    calls.push([method, params]);
    if (method === 'Runtime.callFunctionOn') {
      waits.set(params.functionDeclaration, timeoutMs);
      return params.functionDeclaration.includes('createElement("input")') ? { result: { objectId: 'input' } } : { result: { value: true } };
    }
    if (method === 'Runtime.evaluate') return { result: { objectId: 'document' } };
    return {};
  };
  const pinned = await session.pinDocument(() => true);
  assert.equal(await pinned.withFile('C:\\library\\a.mp4', attachVideoFile, 1, 'key', 'now', false), true);
  assert.equal(waits.get(attachVideoFile.toString()), 30000, 'A page that is busy opening the file must not be sent a copy as well');
  await pinned.evaluate('1');
  await pinned.evaluate('2', 30000);
  assert.deepEqual([...waits.values()].slice(-2), [undefined, 30000]);
  const offered = calls.find(([method]) => method === 'DOM.setFileInputFiles')[1];
  assert.deepEqual(offered, { files: ['C:\\library\\a.mp4'], objectId: 'input' });
  assert.ok(!calls.some(([method, params]) => method === 'Runtime.callFunctionOn' && JSON.stringify(params).includes('library')), 'No script receives the path');
  assert.ok(calls.some(([method, params]) => method === 'Runtime.releaseObject' && params.objectId === 'input'));

  const tried = [];
  const upload = { evaluate: async expression => { tried.push(expression); if (tried.length === 1) return { token: 'now', present: false }; throw Error('upload reached'); },
    withFile: async () => { throw Error('refused'); } };
  await assert.rejects(installVideoBlob(upload, Object.defineProperty({ ...video }, 'filePath', { value: 'C:\\library\\a.mp4' })), /upload reached/);
});

test('a video that can no longer be read from disk is replaced by a copy, once', async () => {
  const expressions = [];
  const session = { closed: false, evaluate: async expression => { expressions.push(expression); return expressions.length === 1 ? 'broken-file' : true; },
    send: async () => ({}), pinDocument: async () => { throw Error('replacement started'); } };
  const config = Object.defineProperty({ ...video }, 'filePath', { value: 'C:\\library\\a.mp4' });
  await maintainSession(session, 'payload', config).catch(() => {});
  assert.match(expressions[0], /if \(true && state\.videoBlobUrl/);
  const before = expressions.length;
  await maintainSession(session, 'payload', config);
  assert.match(expressions[before], /if \(false && state\.videoBlobUrl/, 'The copy keeps its own recovery and is not sent again and again');
});

test('a stored copy goes when every video was opened from disk, and stays once a page had to use it', async () => {
  // A separate copy of the module: it remembers what this process has done.
  const { installVideoBlob, dropUnusedVideoCopy } = await import('../engine/scripts/video-blob.mjs?copy');
  const config = Object.defineProperty({ ...video }, 'filePath', { value: 'C:\\library\\a.mp4' });
  let opened = true, dropped = 0;
  const session = { withFile: async () => opened, evaluate: async expression => {
    if (expression.includes('function dropVideoCache')) { dropped++; return true; }
    return expression.includes('function restoreVideoCache') ? true : { token: 'now', present: false };
  } };
  await installVideoBlob(session, config);
  assert.equal(await dropUnusedVideoCopy(session), true);
  opened = false;
  await installVideoBlob(session, { ...config, persistentCache: false }).catch(() => {});
  assert.equal(await dropUnusedVideoCopy(session), true, 'A video that is never stored does not need the copy');
  await installVideoBlob(session, config);
  assert.equal(await dropUnusedVideoCopy(session), false);
  assert.equal(dropped, 2);
});
