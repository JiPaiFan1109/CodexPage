import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAssetStore } from '../../engine/minecodex/asset-store.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
import { exportWorkFile, importWorkFile } from '../../engine/minecodex/work-file.mjs';
import { prepareRuntimeWork } from '../../engine/minecodex/runtime-work-store.mjs';
import { RUNTIME_MEDIA_CHUNK } from '../../engine/minecodex/runtime-media.mjs';
import { launchDay } from '../../engine/minecodex/launch.mjs';
import { createQualityChannel } from '../../engine/minecodex/quality-state.mjs';

const [playwrightModule, browserPath, evidencePath, rendererBundle, candidateRoot, acceptanceWorkFile, acceptanceFileDigest] = process.argv.slice(2);
const [managerExportFile, managerExportDigest] = process.argv.slice(9);
if (!playwrightModule || !browserPath || !evidencePath) throw new Error('Usage: node minecodex-static-browser.mjs <playwright module> <Edge executable> <evidence directory>');
const { chromium } = createRequire(import.meta.url)(path.resolve(playwrightModule));
const base = fileURLToPath(new URL('../../', import.meta.url));
const entries = new Map([
  ['/', ['tests/fixtures/minecodex-static-host.html', 'text/html']],
  ['/templates', ['tests/fixtures/minecodex-templates.json', 'application/json']],
  ['/static-layers.mjs', ['engine/minecodex/static-layers.mjs', 'text/javascript']],
  ['/fortune-cards.cjs', ['engine/minecodex/fortune-cards.cjs', 'text/javascript']],
  ['/send-marks.cjs', ['engine/minecodex/send-marks.cjs', 'text/javascript']],
  ['/todo-view.cjs', ['engine/minecodex/todo-view.cjs', 'text/javascript']],
  ['/schema.mjs', ['engine/minecodex/schema.mjs', 'text/javascript']],
  ['/timeline.mjs', ['engine/minecodex/timeline.mjs', 'text/javascript']],
  ['/particles.mjs', ['engine/minecodex/particles.mjs', 'text/javascript']],
  ['/launch.mjs', ['engine/minecodex/launch.mjs', 'text/javascript']],
  ['/scene-session.mjs', ['engine/minecodex/scene-session.mjs', 'text/javascript']],
  ['/renderer-host.mjs', ['engine/minecodex/renderer-host.mjs', 'text/javascript']],
  ['/renderer-buddy.mjs', ['engine/minecodex/renderer-buddy.mjs', 'text/javascript']],
  ['/prototypes/minecodex-host/buddy-art.js', ['prototypes/minecodex-host/buddy-art.js', 'text/javascript']],
  ['/prototypes/minecodex-host/buddy-play.js', ['prototypes/minecodex-host/buddy-play.js', 'text/javascript']],
  ['/prototypes/minecodex-host/buddy-controls.js', ['prototypes/minecodex-host/buddy-controls.js', 'text/javascript']],
  ['/prototypes/minecodex-host/live-buddy.js', ['prototypes/minecodex-host/live-buddy.js', 'text/javascript']],
  ['/football-send.mjs', ['engine/minecodex/football-send.mjs', 'text/javascript']],
  ['/chat-state.mjs', ['engine/minecodex/chat-state.mjs', 'text/javascript']],
  ['/renderer-work.mjs', ['engine/minecodex/renderer-work.mjs', 'text/javascript']],
  ['/animation-quality.mjs', ['engine/minecodex/animation-quality.mjs', 'text/javascript']],
  ['/slime-sheet.mjs', ['engine/minecodex/slime-sheet.mjs', 'text/javascript']],
  ['/todo.mjs', ['engine/minecodex/todo.mjs', 'text/javascript']],
  ['/todo-card.mjs', ['engine/minecodex/todo-card.mjs', 'text/javascript']],
  ['/selectors', ['engine/assets/selectors.json', 'application/json']],
]);
const videoFixture = (await readFile(path.join(base, 'docs/media/earth-demo.mp4'))).toString('base64');
// Two seconds of half transparent red.
const webmFixture = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAANNEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEXTbuMU6uEHFO7a1OsggM37AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECfQAAAAAAAFlSua8yuAQAAAAAAAEPXgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhA7msoDglLCBILqBIJqBAlPAgQFVsIRVuYEBElTDZ9Rzc9FjwItjxYgAAAAAAAAAAWfInEWjh0VOQ09ERVJEh49MYXZjIGxpYnZweC12cDlnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAyLjAwMDAwMDAwMAAfQ7Z1QcHngQCg0KGsgQAAAIJJg0IAAfAB9gA4JBwYQgAAMGAAABDf//mmV/////plr/////2KYAB1oZ+mne6BAaWYgkmDQgAB8AH2ADgkHBhCAAAwYAAAQzAAoLKhk4EA+gCGAECSnABJQAADIAAAQ0B1oZamlO6BAaWPhgBAkpwASUAAAyAAAENA+4L/BqCyoZOBAfQAhgBAkpwATeAAAyAAAENAdaGWppTugQGlj4YAQJKcAE3gAAMgAABDQPuC/wagsqGTgQLuAIYAQJKcAE3gAAMgAABDQHWhlqaU7oEBpY+GAECSnABN4AADIAAAQ0D7gv8GoLKhk4ED6ACGAECSnABN4AADIAAAQ0B1oZamlO6BAaWPhgBAkpwATeAAAyAAAENA+4L/BqCyoZOBBOIAhgBAkpwATeAAAyAAAENAdaGWppTugQGlj4YAQJKcAE3gAAMgAABDQPuC/wagsqGTgQXcAIYAQJKcAE3gAAMgAABDQHWhlqaU7oEBpY+GAECSnABN4AADIAAAQ0D7gv8GoLKhk4EG1gCGAECSnABN4AADIAAAQ0B1oZamlO6BAaWPhgBAkpwATeAAAyAAAENA+4L/BhxTu2uRu4+zgQC3iveBAfGCAXDwgQM=';
// Two seconds of silence without a picture.
const soundFixture = 'AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAA1Ntb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAH0AABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACfXRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAH0AAAAAAAAAAAAAAAAQEAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAB9AAAAQAAAEAAAAAAfVtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAB9AAABCgFXEAAAAAAAtaGRscgAAAAAAAAAAc291bgAAAAAAAAAAAAAAAFNvdW5kSGFuZGxlcgAAAAGgbWluZgAAABBzbWhkAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAFkc3RibAAAAH5zdHNkAAAAAAAAAAEAAABubXA0YQAAAAAAAAABAAAAAAAAAAAAAQAQAAAAAB9AAAAAAAA2ZXNkcwAAAAADgICAJQABAASAgIAXQBUAAAAAAB9AAAABPwWAgIAFFYhW5QAGgICAAQIAAAAUYnRydAAAAAAAAB9AAAABPwAAACBzdHRzAAAAAAAAAAIAAAAQAAAEAAAAAAEAAAKAAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAARAAAAAQAAAFhzdHN6AAAAAAAAAAAAAAARAAAAFQAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAUc3RjbwAAAAAAAAABAAADfwAAABpzZ3BkAQAAAHJvbGwAAAACAAAAAf//AAAAHHNiZ3AAAAAAcm9sbAAAAAEAAAARAAAAAQAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjIuMTIuMTAzAAAACGZyZWUAAABdbWRhdN4CAExhdmM2Mi4yOC4xMDMAAjBADgEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAc=';
async function savedMediaFixture(directory) {
  const assets = createAssetStore(directory);
  const store = createWorkStore(directory);
  const movie = path.join(directory, 'large.mp4');
  const padding = Buffer.alloc(4 * 1024 * 1024);
  padding.writeUInt32BE(padding.length);
  padding.write('free', 4);
  await writeFile(movie, Buffer.concat([Buffer.from(videoFixture, 'base64'), padding]));
  const video = await assets.importFile(movie, ['video']);
  const unused = await assets.importFile(path.join(base, 'engine/assets/demo-background.png'), ['image']);
  const record = await store.create({ v: 1, meta: {}, theme: {}, launch: { when: 'never' }, assets: [video, unused],
    layers: [{ id: 'largeclip', type: 'media', scenes: ['home'], props: { asset: video.id } }] });
  await assert.rejects(exportWorkFile(path.join(directory, 'limited.minecodex'), record.id, store, assets), { code: 'too-large' });
  await rm(movie);
  const prepared = await prepareRuntimeWork(directory, record.id);
  assert.equal(await prepared.loadAsset(unused.id), null);
  assert.equal(prepared.lastDay, null);
  await prepared.markPlayed('2026-11-13');
  const reopened = await prepareRuntimeWork(directory, record.id);
  assert.equal(reopened.lastDay, '2026-11-13');
  assert.equal(reopened.revision, record.revision);
  return prepared;
}
async function exportMediaFixture() {
  const directory = await mkdtemp(path.join(evidencePath, 'portable-'));
  try {
    const assets = createAssetStore(directory);
    const store = createWorkStore(directory);
    const image = await assets.importFile(path.join(base, 'engine/assets/demo-background.png'), ['image']);
    const video = await assets.importFile(path.join(base, 'docs/media/earth-demo.mp4'), ['video']);
    const slime = { id: 'aslime', builtin: 'slime', kind: 'image' };
    const record = await store.create({ v: 1, meta: {}, theme: {}, launch: { when: 'never' }, assets: [image, video, slime],
      layers: [
        { id: 'picture', type: 'media', scenes: ['home'], props: { asset: image.id } },
        { id: 'clip', type: 'media', scenes: ['home'], props: { asset: video.id } },
        { id: 'slime', type: 'sprite', scenes: ['home'], props: { asset: slime.id } },
      ] });
    const file = path.join(directory, 'media.minecodex');
    await exportWorkFile(file, record.id, store, assets);
    const reopened = path.join(directory, 'reopened');
    const imported = await importWorkFile(file, createWorkStore(reopened), createAssetStore(reopened));
    assert.deepEqual(imported.work.assets.map(asset => asset.kind), ['image', 'video', 'image']);
    assert.deepEqual(imported.work.layers.map(layer => layer.props.asset), [image.id, video.id, slime.id]);
    return JSON.parse(await readFile(file, 'utf8'));
  } finally { await rm(directory, { recursive: true, force: true }); }
}
const server = createServer(async (req, res) => {
  const entry = entries.get(req.url);
  if (!entry) { res.writeHead(404).end(); return; }
  try {
    const source = await readFile(path.join(base, entry[0]));
    // Native browser modules need the same CJS default export that esbuild supplies in the runtime.
    const body = req.url.endsWith('.cjs')
      ? `const module = { exports: {} };\n${source}\nexport default module.exports;\n`
      : source;
    res.writeHead(200, { 'content-type': entry[1], 'cache-control': 'no-store' }).end(body);
  } catch { res.destroy(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
await mkdir(evidencePath, { recursive: true });
let browser;
let profile;
let endpoint;
fixture: try {
  profile = await mkdtemp(path.join(tmpdir(), 'minecodex-browser-'));
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: browserPath, headless: true, args: ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'],
    viewport: { width: 1440, height: 840 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  });
  const page = browser.pages()[0] ?? await browser.newPage();
  const [port, browserPathId] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/);
  endpoint = `http://127.0.0.1:${Number(port)}`;
  const browserVersion = await (await fetch(endpoint + '/json/version')).json();
  assert.equal(browserVersion.webSocketDebuggerUrl, endpoint.replace('http:', 'ws:') + browserPathId);
  const pageErrors = [];
  const outside = [];
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    outside.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(origin);
  const checks = await page.evaluate(async () => {
    const { mount, planLayers } = await import('/static-layers.mjs');
    const templates = await (await fetch('/templates')).json();
    const root = document.querySelector('#overlay');
    const now = new Date(2026, 10, 13, 20, 7);
    const day = planLayers(templates[1], { now });
    const night = planLayers(templates[0], { now, time: 'night' });
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 18;
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#e0608f';
    paint.fillRect(0, 0, 2, 2);
    paint.fillStyle = '#2078ff';
    paint.fillRect(2, 0, 2, 2);
    const bitmap = await createImageBitmap(canvas);
    let fail = false;
    const resolver = id => {
      if (fail) throw new Error('fixture resource failure');
      return id === 'aslime' ? bitmap : null;
    };
    let listeners = 0;
    let schedules = 0;
    const add = EventTarget.prototype.addEventListener;
    const clock = [window.setTimeout, window.setInterval, window.requestAnimationFrame];
    const started = performance.now();
    const snapshot = root.innerHTML;
    const expect = (condition, message) => { if (!condition) throw new Error(message); };
    EventTarget.prototype.addEventListener = function (...args) { listeners++; return add.apply(this, args); };
    const schedule = original => function (...args) { schedules++; return original.apply(window, args); };
    [window.setTimeout, window.setInterval, window.requestAnimationFrame] = clock.map(schedule);
    try {
      for (let i = 0; i < 15; i++) {
        const mounted = mount(day, root, { resolveBitmap: resolver });
        const tile = root.querySelector('canvas');
        const pixel = Array.from(tile.getContext('2d').getImageData(0, 0, 1, 1).data);
        expect(tile.width === 2 && tile.height === 2 && pixel.join() === '224,96,143,255', 'Sprite crop missed idle frame zero');
        mounted.update(night);
        expect(tile.width === 0 && tile.height === 0, 'Replaced canvas was not released');
        expect(root.querySelectorAll('[data-minecodex-static]').length === 1, 'Update duplicated overlay');
        mounted.unmount();
        mounted.unmount();
        expect(root.innerHTML === snapshot && root.style.getPropertyValue('--fixture-owned') === '1', 'Unmount changed host');
      }
      const mounted = mount(night, root, { resolveBitmap: resolver });
      const original = root.querySelector('[data-minecodex-static]');
      fail = true;
      let updateFailed = false;
      try { mounted.update(day); } catch (error) { updateFailed = error.message === 'fixture resource failure'; }
      expect(updateFailed && root.querySelector('[data-minecodex-static]') === original, 'Failed update replaced previous overlay');
      mounted.unmount();
      let initialFailed = false;
      try { mount(day, root, { resolveBitmap: resolver }); } catch (error) { initialFailed = error.message === 'fixture resource failure'; }
      expect(initialFailed && root.innerHTML === snapshot, 'Failed mount left a partial overlay');
      fail = false;
      const restored = mount(day, root, { resolveBitmap: resolver });
      const finalTile = root.querySelector('canvas');
      expect(document.elementFromPoint(64, 66)?.id === 'native', 'Overlay intercepted native hit target');
      expect(root.getAnimations({ subtree: true }).length === 0, 'Static mode started an animation');
      restored.unmount();
      expect(finalTile.width === 0 && finalTile.height === 0, 'Unmounted canvas was not released');
      expect(listeners === 0 && schedules === 0, 'Runtime registered listeners or timers');
    } finally {
      EventTarget.prototype.addEventListener = add;
      [window.setTimeout, window.setInterval, window.requestAnimationFrame] = clock;
      bitmap.close();
    }
    const mediaWork = { v: 1, meta: {}, theme: {}, assets: [{ id: 'alarge' }],
      layers: Array.from({ length: 5 }, (_, index) => ({ id: `m${index}`, type: 'media', props: { asset: 'alarge' } })) };
    const large = document.createElement('canvas');
    large.width = large.height = 2048;
    const largeBitmap = await createImageBitmap(large);
    large.width = large.height = 0;
    const budgetMount = mount(night, root, { resolveBitmap: () => largeBitmap });
    try {
      // Five canvases of the full size would need more than the budget, so all of them are smaller.
      budgetMount.update(planLayers(mediaWork));
      const sizes = Array.from(root.querySelectorAll('canvas'), canvas => canvas.width * canvas.height);
      const total = sizes.reduce((sum, size) => sum + size, 0);
      expect(sizes.length === 5 && new Set(sizes).size === 1 && total <= 16 * 1024 * 1024 && total > 16e6, 'Copies did not share the canvas budget: ' + sizes);
      const prior = root.querySelector('[data-minecodex-static]');
      largeBitmap.close();
      let closedRejected = false;
      try { budgetMount.update(planLayers(mediaWork)); } catch (error) { closedRejected = /open ImageBitmap/.test(error.message); }
      expect(closedRejected && root.querySelector('[data-minecodex-static]') === prior, 'Closed bitmap was not rejected safely');
    } finally {
      budgetMount.unmount();
      largeBitmap.close();
    }
    window.fixture = { mount, planLayers, templates, root, now };
    return { cycles: 15, listeners, schedules, failedUpdatePreserved: true, initialRollback: true,
      spriteFrame: true, nativeHitTarget: true, canvasReleased: true, budgetShared: true, closedBitmapRejected: true,
      elapsedMs: Math.round(performance.now() - started) };
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const animation = await page.evaluate(async () => {
    const { planAnimatedLayers } = await import('/static-layers.mjs');
    const { mount, root } = window.fixture;
    const work = { v: 1, meta: {}, theme: {}, loopLen: 1, launch: { duration: 1 }, layers: [
      { id: 'still', type: 'text', kfEase: 'linear', kf: { x: [{ t: 0, v: 0 }, { t: 1, v: 50 }] } },
      { id: 'intro', type: 'text', region: 'launch', scenes: ['launch'], start: .2, end: 2 },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `particle${i}`, type: 'particles', props: { kind: 'rain', count: 80 } })),
    ] };
    let hidden = false;
    const raf = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    const queue = new Map();
    let nextId = 0;
    window.requestAnimationFrame = fn => { const id = nextId++; queue.set(id, fn); return id; };
    window.cancelAnimationFrame = id => queue.delete(id);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const step = time => {
      const pending = [...queue.values()];
      queue.clear();
      for (const callback of pending) callback(time);
    };
    const check = (value, message) => { if (!value) throw new Error(message); };
    const mounted = mount(planAnimatedLayers(work), root);
    try {
      const node = root.querySelector('[data-minecodex-layer="still"]');
      const canvases = [...root.querySelectorAll('canvas')];
      check(canvases.length === 4 && canvases.every(canvas => canvas.width === 640 && canvas.height === 360), 'Particle canvas budget exceeded');
      const particles = canvases[0];
      const first = particles.toDataURL();
      step(0);
      step(500);
      check(node.style.left === '25%', 'Linear motion missed midpoint');
      check(particles.toDataURL() !== first, 'Particle canvas did not advance');
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      check(queue.size === 0, 'Hidden runtime has a pending frame');
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      step(10000);
      check(node.style.left === '25%', 'Hidden time advanced the track');
      step(10600);
      check(Math.abs(parseFloat(node.style.left) - 5) < .01, 'Scene did not wrap at work.loopLen');
      const requestFrame = window.requestAnimationFrame;
      window.requestAnimationFrame = () => { throw new Error('Animation initialization rejected'); };
      let rejected = false;
      try { mounted.update(planAnimatedLayers(work)); }
      catch (error) { rejected = error.message === 'Animation initialization rejected'; }
      finally { window.requestAnimationFrame = requestFrame; }
      check(rejected && root.contains(node) && queue.size === 1 && particles.width === 640,
        'Failed animation initialization did not preserve the active scene');
      mounted.update(planAnimatedLayers(work, { scene: 'launch' }));
      check(canvases.every(canvas => canvas.width === 0 && canvas.height === 0), 'Retired particle canvas survived the scene change');
      const intro = root.querySelector('[data-minecodex-layer="intro"]');
      check(intro.hidden && queue.size === 1, 'Launch did not start hidden or left a second loop');
      step(11000);
      step(11300);
      check(!intro.hidden, 'Launch clip never became visible');
      step(12000);
      check(intro.hidden && queue.size === 0, 'Launch clip survived the work duration');
      // One continuous layer must not restart work on its stationary siblings.
      mounted.update(planAnimatedLayers({ ...work, layers: [
        { id: 'wall', type: 'gradient', motion: { enter: 'fade', ed: .5 } },
        { id: 'frozen', type: 'particles', props: { speed: 0 } },
        { id: 'moving', type: 'particles', props: { kind: 'firefly' } },
      ] }));
      step(0);
      step(250);
      const wall = root.querySelector('[data-minecodex-layer="wall"]').firstElementChild;
      check(Number(wall.style.opacity) === .5, 'Entrance skipped its midpoint');
      step(1000);
      check(Number(wall.style.opacity) === 1, 'Entrance did not settle');
      const [frozen, moving] = root.querySelectorAll('canvas');
      const before = moving.toDataURL();
      let clears = 0, writes = 0;
      const ctx = frozen.getContext('2d');
      const clear = ctx.clearRect.bind(ctx);
      ctx.clearRect = (...args) => { clears++; clear(...args); };
      const style = wall.style;
      Object.defineProperty(wall, 'style', { configurable: true, value: new Proxy(style, {
        set(target, key, value) { writes++; target[key] = value; return true; },
      }) });
      for (let i = 1; i <= 60; i++) step(1000 + i * 1000 / 60);
      check(before !== moving.toDataURL() && queue.size === 1, 'Active particles stopped with the still layers');
      check(!clears && !writes, `Settled layers repeated ${clears} canvas clears and ${writes} style writes`);
    } finally {
      mounted.unmount();
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
      delete document.hidden;
    }
    check(queue.size === 0, 'Unmount left a pending frame');
    const spriteSource = document.createElement('canvas');
    spriteSource.width = 2;
    spriteSource.height = 2;
    const spriteContext = spriteSource.getContext('2d');
    spriteContext.fillStyle = '#00ff00';
    spriteContext.fillRect(0, 1, 1, 1);
    spriteContext.fillStyle = '#0000ff';
    spriteContext.fillRect(1, 1, 1, 1);
    const bitmap = await createImageBitmap(spriteSource);
    const spriteWork = { v: 1, meta: {}, theme: {}, assets: [{ id: 'asprite', kind: 'image' }],
      layers: [{ id: 'sprite', type: 'sprite', props: { asset: 'asprite', cols: 2, rows: 2, frames: 2, fps: 2, rowThinking: 1 },
        motion: { enter: 'none' } }] };
    window.requestAnimationFrame = fn => { const id = nextId++; queue.set(id, fn); return id; };
    window.cancelAnimationFrame = id => queue.delete(id);
    try {
      const sprite = mount(planAnimatedLayers(spriteWork, { hostState: 'thinking' }), root, { resolveBitmap: () => bitmap });
      try {
        const context = root.querySelector('canvas').getContext('2d');
        check(context.getImageData(0, 0, 1, 1).data[1] === 255, 'Thinking sprite row is wrong');
        step(0);
        step(500);
        check(context.getImageData(0, 0, 1, 1).data[2] === 255, 'Sprite frame did not advance');
      } finally { sprite.unmount(); }
      check(queue.size === 0, 'Sprite frame remained scheduled after unmount');
    } finally {
      bitmap.close();
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
    }
    window.fixture.animationWork = work;
    window.fixture.animatedPlan = planAnimatedLayers;
    return { keyframeMidpoint: true, hiddenPause: true, loopWrap: true, launchEnd: true, frameCleanup: true,
      particlesBounded: true, settledLayersSkipped: true, animationRollback: true, spriteAnimation: true };
  });
  const launch = await page.evaluate(async () => {
    const { playLaunch } = await import('/launch.mjs');
    const { root, animationWork, mount, planLayers } = window.fixture;
    const work = structuredClone(animationWork);
    work.launch = { duration: 1, skip: true, when: 'daily' };
    const original = root.innerHTML;
    const outcomes = [];
    const dates = [];
    const now = new Date(2026, 10, 13, 9);
    const options = { now, handoff: value => outcomes.push(value), markPlayed: value => dates.push(value) };
    const playback = playLaunch(work, root, options);
    const skip = root.querySelector('button');
    if (!skip || skip.textContent !== '跳过启动动画') throw new Error('Missing keyboard-accessible skip control');
    skip.click();
    playback.dispose();
    playLaunch(work, root, { ...options, lastDay: dates[0] });
    if (outcomes.join() !== 'skipped,already-played' || dates.join() !== '2026-11-13' || root.innerHTML !== original) {
      throw new Error('Skip, daily policy or DOM cleanup failed');
    }
    work.launch.skip = false;
    let home;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Launch timed out')), 4000);
      playLaunch(work, root, { ...options, handoff: value => {
        clearTimeout(timeout);
        outcomes.push(value);
        home = mount(planLayers(work, { scene: 'home', now }), root);
        resolve();
      } });
      if (root.querySelector('button')) reject(new Error('Disabled skip was available'));
    });
    if (outcomes.at(-1) !== 'completed' || !root.querySelector('[data-minecodex-layer="still"]') ||
        root.querySelector('[data-minecodex-layer="intro"]')) throw new Error('Timed handoff to the home scene failed');
    home.unmount();
    if (root.innerHTML !== original) throw new Error('Timed handoff left stale markup');
    return outcomes;
  });
  const reactions = await page.evaluate(async () => {
    const { mount, animatedPlan: planAnimatedLayers, root } = window.fixture;
    const work = { v: 1, meta: {}, theme: {}, layers: [
      { id: 'badge', type: 'text', motion: { enter: 'none' }, react: { done: 'only' } },
      { id: 'glow', type: 'text', motion: { enter: 'none' }, react: { thinking: 'glow', error: 'hide' } },
    ] };
    const overlay = mount(planAnimatedLayers(work, { hostState: 'thinking' }), root);
    try {
      const glow = root.querySelector('[data-minecodex-layer="glow"]');
      if (!glow.style.filter.includes('drop-shadow') || root.querySelector('[data-minecodex-layer="badge"]')) {
        throw new Error('Thinking reaction projected the wrong visual state');
      }
      overlay.update(planAnimatedLayers(work, { hostState: 'done' }));
      if (!root.querySelector('[data-minecodex-layer="badge"]')) throw new Error('Completion-only layer is absent');
      overlay.update(planAnimatedLayers(work, { hostState: 'error' }));
      if (root.querySelector('[data-minecodex-layer="glow"]')) throw new Error('Error reaction did not hide its layer');
      return true;
    } finally { overlay.unmount(); }
  });
  const { sceneClockContinuity, displayCadence } = await page.evaluate(async () => {
    const { startSceneSession } = await import('/scene-session.mjs');
    const { root } = window.fixture;
    const raf = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    const queue = new Map();
    let nextId = 0;
    window.requestAnimationFrame = callback => { queue.set(++nextId, callback); return nextId; };
    window.cancelAnimationFrame = id => queue.delete(id);
    const step = time => { const callbacks = [...queue.values()]; queue.clear(); callbacks.forEach(callback => callback(time)); };
    const layer = () => root.querySelector('[data-minecodex-layer="clock"]');
    const session = startSceneSession({ v: 1, meta: {}, theme: {}, loopLen: 8, layers: [{
      id: 'clock', type: 'text', scenes: ['home', 'chat'], kfEase: 'linear',
      kf: { x: [{ t: 0, v: 0 }, { t: 4, v: 40 }] }, motion: { enter: 'fade', ed: .8 }, react: { done: 'bounce' },
    }] }, root, { playOpening: false });
    try {
      let paints = 0;
      let left = layer().style.left;
      let stamp = 0;
      step(stamp);
      for (let frame = 1; frame <= 60; frame++) {
        stamp += frame % 2 ? 16.6 : 16.7;
        step(stamp);
        if (layer().style.left !== left) {
          if (frame % 2) throw new Error('60 Hz fixture painted at an uneven interval');
          left = layer().style.left;
          paints++;
        }
      }
      if (paints !== 30) throw new Error(`Expected 30 paints, got ${paints}`);
      step(2000);
      session.update({ hostState: 'thinking' });
      if (layer().style.left !== '20%' || Number(layer().firstElementChild.style.opacity) < .99) throw new Error('Host state restarted the scene clock');
      if (queue.size !== 1) throw new Error('Host state update leaked animation scheduling');
      session.update({ time: 'night', hostState: 'done' });
      step(2000); step(2350);
      if (parseFloat(layer().style.left) <= 20 || !layer().firstElementChild.style.transform.includes('scale(1.14)')) {
        throw new Error('Completion reaction did not start independently of the scene clock');
      }
      step(2900);
      if (!layer().firstElementChild.style.transform.includes('scale(1)')) throw new Error('Completion reaction did not settle');
      session.update({ scene: 'chat' });
      if (layer().style.left !== '0%' || Number(layer().firstElementChild.style.opacity) !== 0) throw new Error('New route did not start a fresh scene clock');
      if (queue.size !== 1) throw new Error('Scene clock update leaked animation scheduling');
      const cadence = {};
      for (const hz of [75, 120, 144]) {
        session.update({ scene: 'home' });
        let left = layer().style.left;
        let previousFrame = 0;
        const gaps = [];
        step(0);
        for (let frame = 1; frame <= hz; frame++) {
          step(frame * 1000 / hz);
          if (layer().style.left === left) continue;
          gaps.push(frame - previousFrame);
          previousFrame = frame;
          left = layer().style.left;
        }
        if (gaps.length !== 30 || previousFrame !== hz ||
            gaps.some(gap => gap < Math.floor(hz / 30) || gap > Math.ceil(hz / 30))) {
          throw new Error(`${hz} Hz fixture painted ${gaps.length} times, with gaps of ${[...new Set(gaps)].join('/')} frames`);
        }
        cadence[hz] = { paints: gaps.length, gaps: [...new Set(gaps)].sort((a, b) => a - b) };
        step(2000);
        if (layer().style.left !== '20%' || queue.size !== 1) throw new Error('Stall did not advance on a single frame');
        step(2000 + 1000 / hz);
        if (layer().style.left !== '20%' || queue.size !== 1) throw new Error('Stall replayed a missed paint');
        step(2000 + Math.ceil(hz / 30) * 1000 / hz);
        if (layer().style.left === '20%' || queue.size !== 1) throw new Error('Cadence did not resume after stall');
        session.update({ scene: 'chat' });
      }
      return { sceneClockContinuity: true, displayCadence: cadence };
    } finally { session.dispose(); window.requestAnimationFrame = raf; window.cancelAnimationFrame = cancel; }
  });
  const pointerCadence = await page.evaluate(() => {
    const { mount, animatedPlan, root } = window.fixture;
    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    const media = window.matchMedia;
    const frames = new Map();
    const motionPreference = new EventTarget();
    motionPreference.matches = false;
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    window.matchMedia = query => query === '(prefers-reduced-motion: reduce)' ? motionPreference : media.call(window, query);
    let id = 0;
    window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
    window.cancelAnimationFrame = key => frames.delete(key);
    const overlay = mount(animatedPlan({ v: 1, meta: {}, theme: {}, layers: [
      { id: 'pointer', type: 'text', motion: { enter: 'none', parallax: 1 } },
    ] }), root);
    const layer = root.querySelector('[data-minecodex-layer="pointer"]');
    const transform = () => layer.firstElementChild.style.transform;
    const surface = layer.parentElement.parentElement;
    const readBounds = surface.getBoundingClientRect.bind(surface);
    const { left, top, width, height } = readBounds();
    let boundsReads = 0;
    surface.getBoundingClientRect = () => { boundsReads++; return readBounds(); };
    const move = ratio => document.dispatchEvent(new MouseEvent('pointermove', {
      clientX: left + width * ratio, clientY: top + height / 2,
    }));
    const step = time => {
      const callbacks = [...frames.values()];
      if (callbacks.length > 1) throw new Error('Pointer scheduled multiple frames');
      frames.clear();
      for (const callback of callbacks) callback(time);
    };
    try {
      const origin = transform();
      let previous = origin;
      let paints = 0;
      for (let frame = 0; frame < 144; frame++) {
        move(.1);
        move(.2);
        move(frame % 7 / 7 + .05);
        step(frame * 1000 / 144);
        if (transform() !== previous) {
          previous = transform();
          paints++;
        }
      }
      if (paints < 29 || paints > 31) throw new Error(`Pointer painted ${paints} times at 144 Hz`);
      if (boundsReads !== paints) throw new Error(`Pointer read layout ${boundsReads} times for ${paints} paints`);
      move(.95);
      for (let frame = 144; frame <= 150; frame++) step(frame * 1000 / 144);
      if (transform() === previous || transform() === origin || frames.size) throw new Error('Final pointer position was lost');
      document.documentElement.dispatchEvent(new MouseEvent('pointerleave'));
      for (let frame = 151; frame <= 158; frame++) step(frame * 1000 / 144);
      if (transform() !== origin || frames.size) throw new Error('Pointer leave did not clear the offset');
      move(.25);
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      move(.75);
      if (frames.size) throw new Error('Hidden scene retained pointer scheduling');
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      move(.25);
      motionPreference.matches = true;
      motionPreference.dispatchEvent(new Event('change'));
      move(.75);
      if (transform() || frames.size) throw new Error('Reduced motion retained a pointer transform or frame');
      motionPreference.matches = false;
      motionPreference.dispatchEvent(new Event('change'));
      move(.25);
      overlay.unmount();
      move(.75);
      if (frames.size) throw new Error('Unmount retained pointer scheduling');
      return paints;
    } finally {
      overlay.unmount();
      window.requestAnimationFrame = request;
      window.cancelAnimationFrame = cancel;
      window.matchMedia = media;
      delete document.hidden;
    }
  });
  const liveClock = await page.evaluate(() => {
    const { mount, animatedPlan, root } = window.fixture;
    const set = window.setTimeout;
    const clear = window.clearTimeout;
    const timers = new Map();
    let hidden = false;
    let id = 0;
    let now = new Date(2026, 10, 14, 10, 59, 58);
    window.setTimeout = (callback, delay) => { timers.set(++id, { callback, delay }); return id; };
    window.clearTimeout = key => timers.delete(key);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const fixture = mount(animatedPlan({ v: 1, meta: {}, theme: {}, layers: [
      { id: 'clock', type: 'clock', props: { date: true }, motion: { enter: 'none' } },
      { id: 'text', type: 'text', props: { text: '{问候} {时间}' }, motion: { enter: 'none' } },
    ] }, { now }), root, { readTime: () => now });
    try {
      const text = () => root.querySelector('[data-minecodex-layer="text"]').textContent;
      const clock = root.querySelector('[data-minecodex-layer="clock"]');
      const [key, timer] = [...timers][0];
      if (timer.delay !== 2000 || text() !== '早上好 10:59') throw new Error('Live text did not schedule the minute boundary');
      timers.delete(key);
      now = new Date(2026, 10, 14, 11);
      timer.callback();
      if (!clock.textContent.includes('11:00') || text() !== '下午好 11:00') throw new Error('Time and greeting did not advance');
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      if (timers.size) throw new Error('Hidden clock retained a timer');
      now = new Date(2026, 10, 14, 11, 8);
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      if (text() !== '下午好 11:08' || timers.size !== 1) throw new Error('Live clock did not catch up when shown');
      fixture.unmount();
      if (timers.size) throw new Error('Unmounted clock retained a timer');
      return true;
    } finally { fixture.unmount(); window.setTimeout = set; window.clearTimeout = clear; delete document.hidden; }
  });
  const sceneSession = await page.evaluate(async () => {
    const { startSceneSession } = await import('/scene-session.mjs');
    const { root } = window.fixture;
    const original = root.innerHTML;
    const work = { v: 1, meta: {}, theme: {}, launch: { duration: 1, skip: true }, layers: [
      { id: 'opening', type: 'text', region: 'launch', scenes: ['launch'] },
      { id: 'home', type: 'text', scenes: ['home'] },
      { id: 'chat', type: 'text', scenes: ['chat'] },
    ] };
    let outcome;
    const session = startSceneSession(work, root, { onHandoff: value => { outcome = value; } });
    try {
      session.update({ scene: 'chat' });
      if (!root.querySelector('[data-minecodex-layer="opening"]')) throw new Error('Route change interrupted launch');
      root.querySelector('button').click();
      const chat = root.querySelector('[data-minecodex-layer="chat"]');
      if (!chat || outcome !== 'skipped') throw new Error('Launch did not hand off to the latest scene');
      session.update({ scene: 'chat' });
      if (chat !== root.querySelector('[data-minecodex-layer="chat"]')) throw new Error('Unchanged host signal remounted the scene');
      session.update({ scene: 'home' });
      if (!root.querySelector('[data-minecodex-layer="home"]')) throw new Error('Host route update was not applied');
    } finally { session.dispose(); }
    if (root.innerHTML !== original) throw new Error('Scene session left stale content');
    const errors = [];
    const brokenWork = { ...work, assets: [{ id: 'abroken', kind: 'image' }], layers: [
      work.layers[0], { id: 'image', type: 'media', scenes: ['home'], props: { asset: 'abroken' } },
    ] };
    const brokenOptions = { resolveBitmap() { throw new Error('Handoff bitmap unavailable'); },
      onError(error) { errors.push(error.message); } };
    let initializationRejected = false;
    try { startSceneSession({ ...brokenWork, launch: { when: 'never' } }, root, brokenOptions); }
    catch (error) { initializationRejected = error.message === 'Handoff bitmap unavailable'; }
    if (!initializationRejected || root.innerHTML !== original) throw new Error('Invalid initial scene replaced the available scene');
    const failed = startSceneSession(brokenWork, root, brokenOptions);
    try {
      root.querySelector('button').click();
      if (errors.length !== 1 || errors[0] !== 'Handoff bitmap unavailable' || root.innerHTML !== original) {
        throw new Error(`Failed launch handoff: errors=${errors.join(',')} changed=${root.innerHTML !== original}`);
      }
    } finally { failed.dispose(); failed.dispose(); }
    return true;
  });
  await page.evaluate(encoded => {
    const { mount, animatedPlan, root } = window.fixture;
    const source = new Blob([Uint8Array.from(atob(encoded), character => character.charCodeAt(0))], { type: 'video/mp4' });
    const work = { v: 1, meta: {}, theme: {}, assets: [{ id: 'avideo', kind: 'video' }],
      layers: Array.from({ length: 4 }, (_, index) => ({
        id: `video${index}`, type: 'media', props: { asset: 'avideo', rate: 1.25 }, motion: { enter: 'none' },
      })) };
    const live = mount(animatedPlan(work), root, { resolveVideo: () => source });
    const videos = [...root.querySelectorAll('video')];
    if (videos.length !== 3 || videos.some(video => !video.muted || video.playbackRate !== 1.25)) {
      live.unmount();
      throw new Error(`Unexpected videos: ${JSON.stringify(videos.map(video => [video.muted, video.playbackRate]))}`);
    }
    window.fixture.videoRun = { live, videos, source, work };
  }, videoFixture);
  await page.waitForFunction(() => window.fixture.videoRun.videos[0].currentTime > .15);
  const videoContinuity = await page.evaluate(() => {
    const { live, videos, work } = window.fixture.videoRun;
    const { root, animatedPlan } = window.fixture;
    const previous = videos.map(video => ({ time: video.currentTime, src: video.src }));
    const requestFrame = window.requestAnimationFrame;
    window.requestAnimationFrame = () => { throw new Error('Fixture rejected candidate animation'); };
    let rolledBack = false;
    try {
      live.update(animatedPlan({ ...work, layers: [...work.layers, { id: 'fade', type: 'text' }] }), { carry: true });
    } catch (error) { rolledBack = error.message === 'Fixture rejected candidate animation'; }
    finally { window.requestAnimationFrame = requestFrame; }
    if (!rolledBack || videos.some((video, index) => !root.contains(video) || video.src !== previous[index].src)) {
      throw new Error('Failed scene update disturbed playing video');
    }
    live.update(animatedPlan(work, { hostState: 'thinking' }), { carry: true, restartReaction: true });
    const current = [...root.querySelectorAll('video')];
    if (current.length !== videos.length || current.some((video, index) => video !== videos[index] || video.src !== previous[index].src ||
      video.currentTime < previous[index].time - .01)) throw new Error('State change restarted video playback');
    window.fixture.videoRun.continuedFrom = current[0].currentTime;
    return true;
  });
  await page.waitForFunction(() => window.fixture.videoRun.videos[0].currentTime > window.fixture.videoRun.continuedFrom + .08);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => window.fixture.videoRun.videos.every(video =>
    video.paused && !video.hasAttribute('src') && !video.hasAttribute('data-minecodex-wall')));
  const videos = await page.evaluate(() => {
    const { live, videos } = window.fixture.videoRun;
    live.unmount();
    if (videos.some(video => video.isConnected || video.hasAttribute('src'))) throw new Error('Unmount retained video resources');
    return { played: true, reducedMotionPaused: true, released: true, limit: videos.length };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => {
    const { startSceneSession } = await import('/scene-session.mjs');
    const { root, videoRun: { source } } = window.fixture;
    const work = { v: 1, meta: {}, theme: {}, launch: { duration: 3, skip: true },
      assets: [{ id: 'avideo', kind: 'video' }], layers: [{ id: 'clip', type: 'media', region: 'launch',
        scenes: ['launch'], start: .4, end: 1.8, props: { asset: 'avideo' } }] };
    const session = startSceneSession(work, root, { resolveVideo: () => source });
    const video = root.querySelector('video');
    if (!video || video.hasAttribute('src')) { session.dispose(); throw new Error('Launch clip did not wait for its start'); }
    window.fixture.launchVideo = { session, video };
  });
  await page.waitForFunction(() => window.fixture.launchVideo.video.currentTime > .12);
  await page.waitForFunction(() => !window.fixture.launchVideo.video.hasAttribute('src'));
  await page.evaluate(() => {
    const { root, launchVideo } = window.fixture;
    root.querySelector('button').click();
    if (launchVideo.video.isConnected) throw new Error('Skipping retained a launch video');
    launchVideo.session.dispose();
  });
  videos.launchClip = true;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const f = window.fixture;
    const original = window.requestAnimationFrame;
    window.requestAnimationFrame = () => { throw new Error('Reduced motion scheduled animation'); };
    try {
      const mounted = f.mount(f.animatedPlan(f.animationWork, { scene: 'launch' }), f.root);
      try {
        if (!f.root.querySelector('[data-minecodex-layer="intro"]').hidden) throw new Error('Reduced motion displayed a launch clip');
      } finally { mounted.unmount(); }
    } finally { window.requestAnimationFrame = original; }
  });
  await page.evaluate(async () => {
    const { playLaunch } = await import('/launch.mjs');
    const { root, animationWork } = window.fixture;
    const original = root.innerHTML;
    let outcome;
    playLaunch(animationWork, root, { handoff: value => { outcome = value; } });
    if (outcome !== 'reduced-motion' || root.innerHTML !== original) throw new Error('Reduced motion did not bypass launch');
  });

  for (const [index, time, width, height, file] of [[0, 'night', 1440, 840, 'mist-night'], [1, 'day', 900, 525, 'sakura-day'], [2, 'night', 1440, 840, 'terminal-night']]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async ({ index, time }) => {
      const f = window.fixture;
      f.live?.unmount();
      const icon = document.createElement('canvas');
      icon.width = 256;
      icon.height = 288;
      const ctx = icon.getContext('2d');
      ctx.fillStyle = '#f59bbb';
      ctx.beginPath();
      ctx.ellipse(16, 19, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a2236';
      ctx.fillRect(11, 16, 2, 3);
      ctx.fillRect(20, 16, 2, 3);
      const bitmap = index === 1 ? await createImageBitmap(icon) : null;
      f.live = f.mount(f.planLayers(f.templates[index], { time, now: f.now }), f.root,
        { resolveBitmap: id => id === 'aslime' ? bitmap : null });
      bitmap?.close();
    }, { index, time });
    await page.screenshot({ path: path.join(evidencePath, `${file}.png`) });
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(outside, []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const openingAssets = await page.evaluate(async () => {
    const { openRendererWork } = await import('/renderer-work.mjs');
    const contract = await (await fetch('/selectors')).json();
    const shell = document.createElement('main');
    shell.className = 'main-surface';
    shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
    document.body.append(shell);
    const work = { v: 1, meta: {}, theme: {}, launch: { when: 'always', skip: true, duration: 4 },
      assets: ['aopening', 'ashared'].map(id => ({ id, kind: 'image' })),
      layers: [
        { id: 'intro', type: 'media', region: 'launch', scenes: ['launch'], props: { asset: 'aopening' } },
        { id: 'other', type: 'media', region: 'launch', scenes: ['launch'], props: { asset: 'ashared' } },
        { id: 'wall', type: 'media', props: { asset: 'ashared' } },
      ] };
    const png = await new Promise(resolve => document.createElement('canvas').toBlob(resolve));
    const decode = window.createImageBitmap.bind(window);
    const bitmaps = [];
    window.createImageBitmap = async source => {
      const bitmap = await decode(source);
      bitmaps.push(bitmap);
      return bitmap;
    };
    try {
      for (const mode of ['skip', 'never', 'play', 'interrupt']) {
        const loads = [];
        const root = document.createElement('div');
        work.launch.when = mode === 'never' ? 'never' : 'always';
        const instance = await openRendererWork(work, root, contract, {
          playOpening: mode !== 'skip', loadAsset(id) { loads.push(id); return png; },
        });
        try {
          if (mode === 'play' || mode === 'interrupt') {
            if (!bitmaps[0]?.width || !bitmaps[1]?.width) throw new Error('Opening art released too early');
            if (mode === 'interrupt') {
              shell.hidden = true;
              instance.refresh();
              await new Promise(requestAnimationFrame);
              if (root.isConnected) throw new Error('Interrupted opening remained attached');
              shell.hidden = false;
              instance.refresh();
              await new Promise(requestAnimationFrame);
            } else root.querySelector('button').click();
            if (bitmaps[0].width) throw new Error('Opening-only art retained after handoff');
          } else if (loads.join() !== 'ashared') throw new Error(`${mode} still loaded ${loads}`);
          if (!bitmaps.at(-1)?.width || !root.querySelector('[data-minecodex-layer="wall"] canvas')) {
            throw new Error('Shared art was lost during handoff');
          }
        } finally { instance.dispose(); }
        if (bitmaps.some(bitmap => bitmap.width)) throw new Error('Decoded art leaked on unmount');
        bitmaps.length = 0;
      }
      return true;
    } finally { window.createImageBitmap = decode; shell.remove(); }
  });
  await page.evaluate(async work => {
    const { openRendererWork } = await import('/renderer-work.mjs');
    const contract = await (await fetch('/selectors')).json();
    const shell = document.createElement('main');
    shell.className = 'main-surface';
    shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
    document.body.append(shell);
    const root = document.createElement('div');
    const bitmaps = [];
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (...args) => {
      const bitmap = await decode(...args);
      bitmaps.push(bitmap);
      return bitmap;
    };
    try {
      const errors = [];
      const cancellation = new AbortController();
      const live = await openRendererWork(work, root, contract, { signal: cancellation.signal,
        onError(error) { errors.push(error.message); } });
      const canvas = root.querySelector('[data-minecodex-layer="picture"] canvas');
      const video = root.querySelector('[data-minecodex-layer="clip"] video');
      if (!canvas?.width || !video || bitmaps.length !== 2) {
        const details = { canvas: Boolean(canvas?.width), video: Boolean(video), decoded: bitmaps.length, connected: root.isConnected, errors };
        live.dispose();
        throw new Error(`Exported work media did not reach the renderer: ${JSON.stringify(details)}`);
      }
      const sprite = root.querySelector('[data-minecodex-layer="slime"] canvas');
      if (sprite?.width !== 64 || sprite.height !== 70 || sprite.getContext('2d').getImageData(32, 42, 1, 1).data[3] < 200) {
        live.dispose();
        throw new Error('Built-in companion frame did not render');
      }
      window.fixture.portableRun = { live, cancellation, video, canvas, sprite, bitmaps, root, shell };
      const early = new AbortController();
      const detached = document.createElement('div');
      window.createImageBitmap = async (...args) => {
        const bitmap = await decode(...args);
        bitmaps.push(bitmap);
        early.abort();
        return bitmap;
      };
      try {
        await openRendererWork(work, detached, contract, { signal: early.signal });
        throw new Error('Cancelled work opened after image decoding');
      } catch (error) {
        if (error.name !== 'AbortError' || bitmaps.length !== 3 || bitmaps[2].width || detached.isConnected) throw error;
      }
    } finally { window.createImageBitmap = decode; }
  }, await exportMediaFixture());
  await page.waitForFunction(() => window.fixture.portableRun.video.currentTime > .12);
  const portableMedia = await page.evaluate(() => {
    const { live, cancellation, video, canvas, sprite, bitmaps, root, shell } = window.fixture.portableRun;
    cancellation.abort();
    live.dispose();
    shell.remove();
    if (video.hasAttribute('src') || canvas.width || sprite.width || bitmaps.some(bitmap => bitmap.width) || root.isConnected) {
      throw new Error('Disposed work retained media resources');
    }
    return true;
  });
  // The approved 2026-11-13 baseline is still embedded verbatim at the
  // start of the editor's stock art. Check it independently in a clean clone.
  const editor = await readFile(new URL('../../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
  const slimeSource = editor.replaceAll('\r\n', '\n').match(/let SLIME=null;[\s\S]*?return SLIME=c\.toDataURL\('image\/png'\)\}\n/)[0];
  assert.equal(createHash('sha256').update(slimeSource).digest('hex'), '8ab2ed285dfd6c84b3f7bbcd98eb987da0ff43c38fafba87f0a45925c08dc1a7');
  const builtinParity = await page.evaluate(async source => {
    const { drawSlimeSheet } = await import('/slime-sheet.mjs');
    return drawSlimeSheet(document).toDataURL('image/png') === new Function(`${source}\nreturn slimeSheet();`)();
  }, slimeSource);
  assert.equal(builtinParity, true, 'The built-in companion changed from the approved editor preview');
  await page.evaluate(async () => {
    const { connectRendererHost } = await import('/renderer-host.mjs');
    const contract = await (await fetch('/selectors')).json();
    const shell = document.createElement('main');
    shell.className = 'main-surface';
    Object.assign(shell.style, { position: 'fixed', inset: '0', isolation: 'isolate', background: 'white' });
    shell.innerHTML = '<div class="_WorkspaceContent_fixture" style="position:relative;height:100%;background:white"><section role="main" style="height:100%;background:white"><i data-testid="home-icon"></i><input style="position:absolute;left:240px;top:200px"></section></div>';
    document.body.append(shell);
    const root = document.createElement('div');
    const work = { v: 1, meta: {}, theme: {}, layers: [
      { id: 'opaque', type: 'gradient', region: 'full', x: 0, y: 0, w: 100, h: 100, opacity: 1,
        props: { c1: '#224466', c2: '#224466', c3: '#224466' } },
      { id: 'grain', type: 'effect', region: 'front', x: 0, y: 0, w: 100, h: 100, props: { kind: 'grain' } },
    ] };
    const host = connectRendererHost(work, root, contract, { playOpening: false });
    try {
      const input = shell.querySelector('input');
      const workspace = shell.firstElementChild;
      const [back, front] = ['background', 'foreground'].map(plane => root.querySelector(`[data-minecodex-plane="${plane}"]`));
      if (!back?.querySelector('[data-minecodex-layer="opaque"]') || !front?.querySelector('[data-minecodex-layer="grain"]')) {
        throw new Error('Opaque background and grain were not mounted on separate planes');
      }
      if (getComputedStyle(root).pointerEvents !== 'none' || [back, front].some(plane => getComputedStyle(plane).pointerEvents !== 'none') ||
          document.elementFromPoint(250, 210) !== input || !input.checkVisibility()) {
        throw new Error('Work layers interfered with native input');
      }
      if ([shell, workspace, input.parentElement].some(surface => getComputedStyle(surface).backgroundColor !== 'rgba(0, 0, 0, 0)')) {
        throw new Error('An opaque Codex surface hides the background plane');
      }
      // Temporarily make the decorative elements hit-testable to inspect actual paint order.
      for (const plane of [back, front]) {
        plane.inert = false;
        plane.style.pointerEvents = 'auto';
      }
      const stack = document.elementsFromPoint(250, 210);
      if (stack.indexOf(front) < 0 || stack.indexOf(front) >= stack.indexOf(input) ||
          stack.indexOf(back) <= stack.indexOf(input)) {
        throw new Error('The paint order is not foreground, native input, background');
      }
    } finally {
      host.dispose();
      if (root.isConnected || root.querySelector('[data-minecodex-plane]') ||
          getComputedStyle(shell.firstElementChild).backgroundColor !== 'rgb(255, 255, 255)') {
        throw new Error('Disposal retained a plane or its transparency');
      }
      shell.remove();
    }
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => {
    const { connectRendererHost } = await import('/renderer-host.mjs');
    const contract = await (await fetch('/selectors')).json();
    const shell = document.createElement('main');
    shell.className = 'main-surface';
    shell.style.isolation = 'isolate';
    shell.innerHTML = '<section role="main"><i data-testid="home-icon"></i></section>';
    const sidebar = document.createElement('aside');
    Object.assign(sidebar.style, { position: 'fixed', inset: '0 auto 0 0', width: '200px', zIndex: 99, pointerEvents: 'auto' });
    document.body.append(shell, sidebar);
    const root = document.createElement('div');
    const host = connectRendererHost({ v: 1, meta: {}, theme: {}, launch: { when: 'always', duration: 3, skip: true },
      layers: [{ id: 'launch', type: 'gradient', region: 'launch', scenes: ['launch'] }] }, root, contract);
    try {
      const opening = root.querySelector('[data-minecodex-plane="opening"]');
      opening.inert = false;
      opening.style.pointerEvents = 'auto';
      if (!opening.contains(document.elementFromPoint(100, 100))) throw new Error('The native sidebar painted above the opening');
      root.querySelector('button').click();
      if (root.querySelector('[data-minecodex-plane="opening"]') || root.matches(':popover-open') ||
          root.querySelectorAll('[data-minecodex-plane]').length !== 2) throw new Error('Opening did not hand off to both planes');
    } finally {
      host.dispose();
      shell.remove();
      sidebar.remove();
    }
  });
  const hostMotion = process.env.MINECODEX_FIXTURE_HOST_MOTION === 'normal' ? 'no-preference' : 'reduce';
  await page.emulateMedia({ reducedMotion: hostMotion });
  const rendererHost = await page.evaluate(async (hostMotion) => {
    const { connectRendererHost } = await import('/renderer-host.mjs');
    const contract = await (await fetch('/selectors')).json();
    const shell = document.createElement('main');
    shell.className = 'main-surface';
    shell.style.minHeight = '100px';
    document.body.append(shell);
    const root = document.createElement('div');
    const work = { v: 1, meta: {}, theme: {}, launch: { when: 'always', duration: 3, skip: true }, layers: [
      { id: 'opening', type: 'text', region: 'launch', scenes: ['launch'] },
      { id: 'home', type: 'text', scenes: ['home'] },
      { id: 'thread', type: 'text', scenes: ['chat'] },
      { id: 'night', type: 'text', scenes: ['chat'], time: 'night' },
      { id: 'thinking', type: 'text', scenes: ['chat'], react: { thinking: 'only' } },
      { id: 'done', type: 'text', scenes: ['chat'], react: { done: 'only' } },
      { id: 'error', type: 'text', scenes: ['chat'], react: { error: 'only' } },
    ] };
    async function waitFor(condition, message) {
      const deadline = performance.now() + 1500;
      while (!condition()) {
        if (performance.now() >= deadline) throw new Error(message);
        await new Promise(requestAnimationFrame);
      }
    }
    const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const find = name => root.querySelector(`[data-minecodex-layer="${name}"]`);
    let openings = 0;
    let setChatState;
    let released = 0;
    let chatKey = 'first';
    let keyFailure = false;
    let renderFailure = false;
    let subscriptionAttempts = 0;
    let initialState;
    const hostErrors = [];
    const playOpening = hostMotion === 'reduce';
    const host = connectRendererHost(work, root, contract, { playOpening, onHandoff() { openings++; },
      onError(error) { hostErrors.push(error.message); },
      now() { if (renderFailure) throw new Error('render failed'); return new Date(); },
      getChatKey: () => { if (keyFailure) throw new Error('key failed'); return chatKey; },
      onChatScope(update) {
        subscriptionAttempts++;
        setChatState = update;
        if (chatKey === 'failed-subscription') throw new Error('subscribe failed');
        if (initialState && !update(initialState)) throw new Error('Current state replay was rejected');
        return () => { released++; };
      } });
    try {
      if (root.isConnected) throw new Error('Mounted on an unknown route');
      shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section><div class="thread-scroll-container" hidden>Retained thread</div>';
      // The surrounding fixture requests reduced motion. The first handoff still counts as an opening.
      await waitFor(() => find('home') && root.isConnected && !find('thread'), 'Home route did not mount');
      let repeated = false;
      const observer = new MutationObserver(() => { repeated = true; });
      observer.observe(root, { attributeFilter: ['data-minecodex-scene'] });
      host.refresh();
      await nextPaint();
      observer.disconnect();
      if (repeated) throw new Error('Refreshing the same route rewrote the scene attribute');
      shell.querySelector('section').hidden = true;
      shell.querySelector('.thread-scroll-container').hidden = false;
      document.documentElement.classList.add('electron-dark');
      await waitFor(() => find('thread') && find('night') && !find('home'), 'Thread route or appearance did not update');
      const previousUpdate = setChatState;
      for (const state of ['thinking', 'done', 'error']) {
        if (!previousUpdate(state) || !find(state)) throw new Error(`Current conversation did not reflect ${state}`);
      }
      const replacement = Object.assign(document.createElement('div'), { className: 'thread-scroll-container', textContent: 'Next chat' });
      shell.querySelector('.thread-scroll-container').replaceWith(replacement);
      if (previousUpdate('done')) throw new Error('An update for the detached conversation was accepted');
      await waitFor(() => setChatState !== previousUpdate && !find('error') && !find('done'), 'Old chat state leaked into the new conversation');
      if (released !== 1 || setChatState('unsupported')) throw new Error('Scope cleanup or invalid state validation failed');
      if (!setChatState('thinking') || !find('thinking')) throw new Error('Replacement conversation did not accept its own state');
      const reusedUpdate = setChatState;
      chatKey = 'reused-surface';
      window.dispatchEvent(new PopStateEvent('popstate'));
      if (reusedUpdate('done')) throw new Error('A reused conversation surface accepted an old update');
      await waitFor(() => setChatState !== reusedUpdate && !find('thinking'), 'Conversation key change did not reset state');
      if (released !== 2 || !setChatState('thinking')) throw new Error('Reused surface did not start a fresh scope');
      const lastUpdate = setChatState;
      chatKey = 'explicit-notification';
      host.refresh();
      await waitFor(() => setChatState !== lastUpdate && !find('thinking'), 'Host notification did not reset a reused surface');
      if (released !== 3 || !setChatState('thinking')) throw new Error('Notified route did not subscribe');
      shell.setAttribute('aria-hidden', 'true');
      await nextPaint();
      if (released !== 3 || !root.isConnected || !find('thinking') || !setChatState('done') || !find('done')) {
        throw new Error('Accessibility-only hiding lost the active conversation');
      }
      shell.removeAttribute('aria-hidden');
      keyFailure = true;
      if (setChatState('thinking') || hostErrors.at(-1) !== 'key failed' || !find('done')) {
        throw new Error('Chat key error escaped or changed the active state');
      }
      keyFailure = false;
      renderFailure = true;
      if (setChatState('thinking') || hostErrors.at(-1) !== 'render failed' || !find('done')) {
        throw new Error('Render error escaped or changed the active state');
      }
      renderFailure = false;
      if (!setChatState('thinking') || !find('thinking')) throw new Error('The active scene could not recover from a render error');
      const thread = find('thread');
      shell.querySelector('.thread-scroll-container').append(document.createElement('p'));
      await nextPaint();
      if (find('thread') !== thread) throw new Error('Message updates remounted the scene');
      if (getComputedStyle(root).pointerEvents !== 'none') throw new Error('Overlay intercepted native input');
      const settings = document.createElement('div');
      settings.dataset.settingsPanelSlug = 'general-settings';
      settings.textContent = 'Settings';
      document.body.append(settings);
      await waitFor(() => !root.isConnected, 'Mounted on settings');
      if (released !== 4 || setChatState('done')) throw new Error('Settings did not invalidate the previous scope');
      settings.remove();
      await waitFor(() => find('thread'), 'Settings exit did not restore thread');
      if (find('opening') || find('thinking') || openings !== Number(playOpening)) throw new Error('Settings exit did not reset context');
      shell.querySelector('.thread-scroll-container').replaceWith(document.createElement('div'));
      await waitFor(() => !root.isConnected && !find('thread'), 'Leaving the route did not release the overlay');
      if (released !== 5) throw new Error('Leaving the route retained the state subscription');
      chatKey = 'failed-subscription';
      shell.innerHTML = '<div class="thread-scroll-container">Failure fixture</div>';
      await waitFor(() => hostErrors.includes('subscribe failed'), 'Failed subscription did not report its error');
      const failedUpdate = setChatState;
      const attempts = subscriptionAttempts;
      host.refresh();
      await nextPaint();
      if (subscriptionAttempts !== attempts || failedUpdate('thinking')) throw new Error('A failed subscription remained active or retried');
      chatKey = 'replay';
      initialState = 'thinking';
      host.refresh();
      await waitFor(() => find('thinking'), 'New subscription did not replay the current state');
      shell.innerHTML = '<section role="main"><i data-testid="home-icon"></i></section>';
      host.dispose();
      await nextPaint();
      if (root.isConnected) throw new Error('Disposed host remounted from queued changes');
    } finally { host.dispose(); document.documentElement.classList.remove('electron-dark'); shell.remove(); }
    return { motion: hostMotion, replaced: true, popstate: true, notified: true, settings: true, leave: true,
      ariaHidden: true, replay: true, callbackError: true, renderError: true, subscribeError: true };
  }, hostMotion);
  rendererHost.sha256 = createHash('sha256').update(await readFile(path.join(base, 'engine/minecodex/renderer-host.mjs'))).digest('hex');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(outside, []);
  let bundleEntry;
  if (rendererBundle) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const cdp = await page.context().newCDPSession(page);
    const evaluated = await cdp.send('Runtime.evaluate', { expression: await readFile(rendererBundle, 'utf8') });
    assert.equal(evaluated.exceptionDetails, undefined);
    const wallpaperRoot = path.join(candidateRoot ?? base, 'engine/assets');
    const qualityCadence = await page.evaluate(async () => {
      const shell = document.createElement('main');
      shell.className = 'main-surface';
      shell.innerHTML = '<section class="thread-scroll-container" style="height:600px">Chat</section>';
      document.body.append(shell);
      const entry = MineCodexRenderer.createRendererEntry(document, await (await fetch('/selectors')).json());
      const raf = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
      const pending = new Map();
      let id = 0, index = 0;
      const random = Math.random;
      Math.random = () => .75; // Keep spontaneous buddy actions outside the idle sample.
      window.requestAnimationFrame = cb => { pending.set(++id, cb); return id; };
      window.cancelAnimationFrame = key => pending.delete(key);
      const step = () => {
        const callbacks = [...pending.values()];
        pending.clear();
        for (const cb of callbacks) cb(index * 1000 / 60);
        index++;
      };
      try {
        await entry.apply({ v: 1, meta: {}, theme: {}, launch: { when: 'never' },
          assets: [{ id: 'aslime', builtin: 'slime', kind: 'image' }],
          layers: [
            { id: 'weather', type: 'particles', scenes: ['chat'], props: { kind: 'firefly' } },
            { id: 'buddy', type: 'sprite', scenes: ['chat'], region: 'main', w: 15, h: 25,
              props: { asset: 'aslime', live: true, cols: 8, rows: 9, frames: 6 } },
          ] });
        const counts = {}, report = {};
        const buddy = document.querySelector('[data-minecodex-buddy]');
        if (!buddy) throw new Error('Expected a live buddy in ' + shell.innerHTML.slice(-550));
        for (const key of ['weather','buddy']) {
          const ctx = document.querySelector('[data-minecodex-layer="'+key+'"] canvas').getContext('2d');
          const clear = ctx.clearRect.bind(ctx);
          ctx.clearRect = (...args) => { counts[key]++; clear(...args); };
        }
        for (const mode of ['fine','balanced','eco']) {
          if (entry.setQuality({ mode }).level !== mode) throw new Error('Tier did not change');
          step();
          counts.weather = counts.buddy = 0;
          let painted = 0;
          for (let i = 0; i < 60; i++) {
            const before = counts.weather + counts.buddy;
            step();
            if (before !== counts.weather + counts.buddy) painted++;
          }
          if (painted > 30) throw new Error('Tier added extra composite frames');
          if (!buddy.isConnected) throw new Error('Changing quality remounted the buddy');
          report[mode] = { ...counts };
        }
        buddy.click();
        counts.buddy = 0;
        for (let i = 0; i < 20; i++) step();
        report.interaction = counts.buddy;
        return report;
      } finally {
        Math.random = random;
        entry.dispose(); shell.remove();
        window.requestAnimationFrame = raf;
        window.cancelAnimationFrame = cancel;
      }
    });
    assert.deepEqual(qualityCadence, { fine: { weather: 30, buddy: 30 }, balanced: { weather: 20, buddy: 30 },
      eco: { weather: 15, buddy: 15 }, interaction: 10 });
    const wallpaperCss = await readFile(path.join(wallpaperRoot, 'earth-background.css'), 'utf8');
    const wallpaperTemplate = await readFile(path.join(wallpaperRoot, 'renderer-inject.js'), 'utf8');
    const png = `data:image/png;base64,${(await readFile(path.join(base, 'engine/assets/demo-background.png'))).toString('base64')}`;
    bundleEntry = await page.evaluate(async ({ png, wallpaperCss, wallpaperTemplate, videoFixture, webmFixture, soundFixture }) => {
      const contract = await (await fetch('/selectors')).json();
      const shell = document.createElement('main');
      shell.className = 'main-surface';
      shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
      document.body.append(shell);
      const installWallpaper = video => {
        const values = { CSS: wallpaperCss, ART: png, THEME: { id: 'fixture', video }, VERSION: 'fixture',
          STYLE_REVISION: 'fixture-style', PAYLOAD_REVISION: 'fixture-payload' };
        return (0, eval)(wallpaperTemplate.replace(/__DREAM_SKIN_([A-Z_]+)_JSON__/g,
          (_, field) => JSON.stringify(values[field])));
      };
      const wallpaperState = () => window.__CODEX_DREAM_SKIN_STATE__;
      const entry = MineCodexRenderer.createRendererEntry(document, contract);
      const work = id => ({ v: 1, meta: {}, theme: {}, launch: { when: 'never' }, layers: [{ id, type: 'text', scenes: ['home'] }] });
      const overlays = () => shell.querySelectorAll('[data-minecodex-overlay]');
      try {
        if (!installWallpaper().installed) throw new Error('Existing wallpaper runtime did not install');
        const wallpaper = document.getElementById('codex-dream-skin-image');
        if (!wallpaper) throw new Error('Existing wallpaper image was not mounted');
        await wallpaper.decode();
        if (!await entry.apply(work('original')) || overlays().length !== 1) throw new Error('Bundle did not mount the first work');
        await entry.apply({ v: 99 }).then(() => { throw new Error('Unsupported work was applied'); }, () => {});
        if (!shell.querySelector('[data-minecodex-layer="original"]')) throw new Error('Failed work removed the original');
        const results = await Promise.all([entry.apply(work('outdated')), entry.apply(work('latest'))]);
        if (results[0] || !results[1] || overlays().length !== 1 || !shell.querySelector('[data-minecodex-layer="latest"]')) {
          throw new Error('A superseded work survived a replacement');
        }
        if (document.getElementById(wallpaper.id) !== wallpaper || !wallpaper.complete) {
          throw new Error('Applying or replacing the work disturbed the wallpaper');
        }
        const animationFrame = window.requestAnimationFrame;
        const cancelFrame = window.cancelAnimationFrame;
        const frames = new Map();
        let frameId = 0;
        let updateState;
        let now = new Date(2026, 10, 14, 10, 59, 58);
        window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
        window.cancelAnimationFrame = id => frames.delete(id);
        const step = time => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(time)); };
        const bundledCadence = {};
        try {
          shell.innerHTML = '<div class="thread-scroll-container">Fixture thread</div>';
          await entry.apply({ ...work('continuity'), loopLen: 8,
            assets: [{ id: 'avideo', kind: 'video', data: `data:video/mp4;base64,${videoFixture}` }], layers: [{
            id: 'continuity', type: 'text', scenes: ['chat'], kfEase: 'linear',
            kf: { x: [{ t: 0, v: 0 }, { t: 4, v: 40 }] }, motion: { enter: 'fade', ed: .8 },
          }, { id: 'clock', type: 'clock', scenes: ['chat'], motion: { enter: 'none' } },
          { id: 'movie', type: 'media', scenes: ['chat'], props: { asset: 'avideo' }, motion: { enter: 'none' } }],
          }, { now: () => now, onChatScope(update) { updateState = update; } });
          const video = shell.querySelector('[data-minecodex-layer="movie"] video');
          const clock = shell.querySelector('[data-minecodex-layer="clock"]');
          const waitFor = async (condition, message) => {
            const deadline = performance.now() + 4000;
            while (!condition()) {
              if (performance.now() >= deadline) throw new Error(message);
              await new Promise(resolve => setTimeout(resolve, 20));
            }
          };
          await waitFor(() => video?.currentTime > .15, 'Bundled media did not start');
          if (!clock?.textContent.includes('10:59')) throw new Error('Bundled clock started with the wrong time');
          now = new Date(2026, 10, 14, 11);
          await waitFor(() => clock.textContent.includes('11:00'), 'Bundled clock did not refresh at the minute boundary');
          const animatedLayer = () => shell.querySelector('[data-minecodex-layer="continuity"]');
          let previousLeft = animatedLayer().style.left;
          let stamp = 0;
          let paints = 0;
          step(stamp);
          for (let frame = 1; frame <= 60; frame++) {
            stamp += frame % 2 ? 16.6 : 16.7;
            step(stamp);
            const left = animatedLayer().style.left;
            if (left === previousLeft) continue;
            if (frame % 2) throw new Error('Bundled animation painted unevenly at 60 Hz');
            previousLeft = left;
            paints++;
          }
          if (paints !== 30) throw new Error(`Bundled animation painted ${paints} times at 60 Hz`);
          step(2000);
          const before = video.currentTime;
          const src = video.src;
          if (!updateState?.('thinking')) throw new Error('Bundled runtime did not accept a conversation state');
          if (shell.querySelector('[data-minecodex-layer="movie"] video') !== video || video.src !== src || video.currentTime < before - .01) {
            throw new Error('Bundled media restarted on a state change');
          }
          const animated = animatedLayer();
          if (animated.style.left !== '20%' || Number(animated.firstElementChild.style.opacity) < .99) {
            throw new Error('Bundled runtime restarted the animation on a state change');
          }
          for (const hz of [75, 120, 144]) {
            await entry.apply({ ...work('cadence'), loopLen: 8, layers: [{
              id: 'cadence', type: 'text', scenes: ['chat'], kfEase: 'linear',
              kf: { x: [{ t: 0, v: 0 }, { t: 4, v: 40 }] }, motion: { enter: 'none', parallax: 1 },
            }] });
            const animated = shell.querySelector('[data-minecodex-layer="cadence"]');
            const body = animated.firstElementChild;
            const surface = animated.parentElement.parentElement;
            const readBounds = surface.getBoundingClientRect.bind(surface);
            const { left: surfaceLeft, top, width, height } = readBounds();
            let boundsReads = 0;
            surface.getBoundingClientRect = () => { boundsReads++; return readBounds(); };
            if (width <= 0 || height <= 0) throw new Error('Bundled pointer fixture has no surface');
            const neutralTransform = body.style.transform;
            let pointerMoved = false;
            let left = animated.style.left;
            let previousFrame = 0;
            const gaps = [];
            step(0);
            for (let frame = 1; frame <= hz; frame++) {
              const previousTransform = body.style.transform;
              const pendingFrames = [...frames.keys()];
              if (!pendingFrames.length) throw new Error('Bundled animation lost its frame callback');
              document.dispatchEvent(new MouseEvent('pointermove', {
                clientX: surfaceLeft + width * (.6 + frame % 7 / 30), clientY: top + height * .7,
              }));
              if (frames.size !== pendingFrames.length || pendingFrames.some(id => !frames.has(id))) {
                throw new Error(`Pointer input changed the bundle's frame queue at ${hz} Hz, frame ${frame}`);
              }
              step(frame * 1000 / hz);
              if (animated.style.left === left) {
                if (body.style.transform !== previousTransform) throw new Error('Bundled pointer repainted between animation frames');
                continue;
              }
              pointerMoved ||= body.style.transform !== neutralTransform;
              gaps.push(frame - previousFrame);
              previousFrame = frame;
              left = animated.style.left;
            }
            if (gaps.length !== 30 || previousFrame !== hz ||
                gaps.some(gap => gap < Math.floor(hz / 30) || gap > Math.ceil(hz / 30))) {
              throw new Error(`Bundled animation painted ${gaps.length} times at ${hz} Hz`);
            }
            if (!pointerMoved) throw new Error('Bundled animation did not apply the pointer offset');
            if (boundsReads !== gaps.length) throw new Error(`Bundled pointer read layout ${boundsReads} times at ${hz} Hz`);
            bundledCadence[hz] = { paints: gaps.length, boundsReads, gaps: [...new Set(gaps)].sort((a, b) => a - b), sharedPointerFrame: true };
          }
        } finally {
          entry.dispose();
          window.requestAnimationFrame = animationFrame;
          window.cancelAnimationFrame = cancelFrame;
          shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
          await entry.apply(work('latest'));
        }
        const launchErrors = [];
        let outcome;
        await entry.apply({ ...work('handoff'), launch: { when: 'always', skip: true, duration: 1 },
          assets: [{ id: 'abroken', kind: 'image' }], layers: [
            { id: 'launch', type: 'text', region: 'launch', scenes: ['launch'] },
            { id: 'media', type: 'media', scenes: ['home'], props: { asset: 'abroken' } },
          ] }, { resolveBitmap() { throw new Error('Missing handoff bitmap'); },
          onError(error) { launchErrors.push(error.message); }, onHandoff(value) { outcome = value; } });
        shell.querySelector('[data-minecodex-overlay] button').click();
        if (outcome !== 'skipped' || launchErrors.join(',') !== 'Missing handoff bitmap' || shell.querySelector('[data-minecodex-static]')) {
          throw new Error('Bundled launch handoff did not report the error and clear the candidate');
        }
        await entry.apply(work('latest'));
        wallpaperState().cleanup();
        if (wallpaper.isConnected || overlays().length !== 1) throw new Error('Wallpaper cleanup removed the work');
        installWallpaper();
        const restoredWallpaper = document.getElementById(wallpaper.id);
        if (!restoredWallpaper) throw new Error('Wallpaper could not be restored with the work active');
        const originalDecode = window.createImageBitmap;
        let finishDecode;
        window.createImageBitmap = () => new Promise(resolve => { finishDecode = resolve; });
        try {
          const loading = entry.apply({ ...work('slow'), assets: [{ id: 'apng', kind: 'image', data: png }],
            layers: [{ id: 'slow', type: 'media', scenes: ['home'], props: { asset: 'apng' } }] });
          entry.dispose();
          if (!finishDecode || overlays().length) throw new Error('Disposal did not clear the active work during decoding');
          let closed = false;
          finishDecode({ width: 1, height: 1, close() { closed = true; } });
          if (await loading || !closed || overlays().length) throw new Error('Disposed bundle accepted a delayed decode');
        } finally { window.createImageBitmap = originalDecode; }
        if (document.getElementById(wallpaper.id) !== restoredWallpaper) throw new Error('Disposing the work removed the wallpaper');
        wallpaperState().cleanup();
        if (!installWallpaper({ url: location.origin + '/' + 'a'.repeat(64) + '/video.mp4' }).installed) {
          throw new Error('Existing video wallpaper runtime did not install');
        }
        const video = document.getElementById('codex-dream-skin-video-frame');
        const bytes = Uint8Array.from(atob(videoFixture), character => character.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
        wallpaperState().videoBlobUrl = url;
        if (!wallpaperState().attachVideoBlob(url)) throw new Error('Video wallpaper rejected the fixture media');
        await video.play();
        await entry.apply(work('videoFirst'));
        await entry.apply(work('videoSecond'));
        entry.dispose();
        const before = video.currentTime;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { video.removeEventListener('timeupdate', advanced); reject(new Error('Wallpaper stopped advancing')); }, 4000);
          function advanced() {
            if (video.currentTime === before) return;
            clearTimeout(timer);
            video.removeEventListener('timeupdate', advanced);
            resolve();
          }
          video.addEventListener('timeupdate', advanced);
        });
        if (video.paused || document.getElementById(video.id) !== video || video.src !== url || overlays().length) {
          throw new Error('Switching or unloading the work disturbed the video wallpaper');
        }
        // A work whose own video fills the window keeps the wallpaper behind it still. Whatever
        // lets the wallpaper through leaves it playing, and so does a video without a picture.
        const scene = (id, { props, ...layer } = {}, data = `mp4;base64,${videoFixture}`) => ({ ...work(id),
          launch: { when: 'always', duration: 6 },
          assets: [{ id: 'amovie', kind: 'video', data: `data:video/${data}` }],
          layers: [{ id, type: 'media', scenes: ['home'], motion: { enter: 'none' }, ...layer, props: { asset: 'amovie', ...props } }] });
        const settle = async (condition, message) => {
          const deadline = performance.now() + 5000;
          while (!condition()) {
            if (performance.now() >= deadline) throw new Error(message);
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        };
        const show = async (id, layer, data) => {
          await entry.apply(scene(id, layer, data));
          const wall = shell.querySelector(`[data-minecodex-layer="${id}"] video`);
          let pictures = 0;
          wall.addEventListener('timeupdate', () => { pictures += wall.readyState > 1; });
          await settle(() => pictures > 1, `The video of ${id} did not play`);
        };
        await show('covering');
        await settle(() => video.paused, 'A hidden wallpaper went on playing');
        entry.dispose();
        if (video.paused) throw new Error('The wallpaper stayed still without the work');
        for (const [id, layer] of Object.entries({ seeThrough: { opacity: .9 }, narrow: { w: 90 }, cutOff: { region: 'main', scale: 2 }, framed: { props: { fit: 'contain' } },
          softEdges: { props: { blur: 4 } }, breathing: { motion: { enter: 'none', loop: 'breathe' } }, leaning: { motion: { enter: 'none', parallax: 1 } },
          entering: { motion: { enter: 'fade', ed: 2 } },
          opening: { region: 'launch', scenes: ['launch'], start: 2, end: 6, motion: { enter: 'fade', ed: 2 } } })) {
          await show(id, layer);
          if (video.paused) throw new Error(`The wallpaper stands still behind ${id}`);
          if (layer.motion?.ed) await settle(() => video.paused, `The wallpaper went on after the entrance of ${id}`);
        }
        for (const [id, data] of [['holes', `webm;base64,${webmFixture}`], ['soundOnly', `mp4;base64,${soundFixture}`]]) {
          await show(id, {}, data);
          if (video.paused) throw new Error(`The wallpaper stands still behind ${id}`);
        }
        // The main part is the whole window while the side one is closed.
        await show('mainPart', { region: 'main' });
        if (video.paused) throw new Error('The wallpaper stands still beside the main part');
        const { cssText } = shell.style;
        Object.assign(shell.style, { position: 'fixed', inset: 0, margin: 0 });
        await settle(() => video.paused, 'The wallpaper went on behind a main part that fills the window');
        // The video of the work can stand still while the side part opens. It tells nothing then.
        const movie = shell.querySelector('[data-minecodex-layer="mainPart"] video');
        movie.pause();
        await new Promise(done => setTimeout(done, 400));
        if (!video.paused || !movie.paused) throw new Error('A pause of the work changed what is visible');
        shell.style.cssText = cssText;
        await settle(() => !video.paused, 'The wallpaper stayed still beside the main part');
        if (!movie.paused) throw new Error('The video of the work was meant to stand still');
        await entry.apply(scene('broken', {}, `mp4;base64,${videoFixture.slice(0, 400)}`));
        await settle(() => shell.querySelector('[data-minecodex-layer="broken"] video').error, 'The broken video was accepted');
        if (video.paused) throw new Error('A video that cannot be shown keeps the wallpaper still');
        entry.dispose();
        await entry.apply(work('videoCleanup'));
        wallpaperState().cleanup();
        if (video.isConnected || !video.paused || video.hasAttribute('src') || overlays().length !== 1) {
          throw new Error('Video wallpaper did not release independently of the work');
        }
        entry.dispose();
        const waitingUrl = location.href;
        shell.hidden = true;
        try {
          if (!await entry.apply(work('delayedShell'), { canMount: () => location.href === waitingUrl }) || overlays().length) {
            throw new Error('Hidden shell must defer the initial mount');
          }
          history.pushState(null, '', '/?excluded');
          shell.hidden = false;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (overlays().length) throw new Error('Delayed shell mounted on an excluded URL');
          history.replaceState(null, '', waitingUrl);
          window.dispatchEvent(new Event('popstate'));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (overlays().length !== 1) throw new Error('Delayed shell did not mount after returning');
        } finally {
          history.replaceState(null, '', waitingUrl);
          shell.hidden = false;
        }
        entry.dispose();
        const beforeHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
        const requestFrame = window.requestAnimationFrame;
        const cancelStalledFrame = window.cancelAnimationFrame;
        const stalledFrames = new Map();
        let nextFrame = 0;
        let hidden = false;
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        window.requestAnimationFrame = callback => { stalledFrames.set(++nextFrame, callback); return nextFrame; };
        window.cancelAnimationFrame = id => stalledFrames.delete(id);
        try {
          shell.hidden = true;
          await entry.apply(work('backgroundShell'), { canMount: () => location.href === waitingUrl });
          shell.hidden = false;
          await new Promise(resolve => setTimeout(resolve, 0));
          if (!stalledFrames.size || overlays().length) throw new Error('Expected a pending visible-page refresh');
          hidden = true;
          document.dispatchEvent(new Event('visibilitychange'));
          await new Promise(resolve => setTimeout(resolve, 50));
          if (overlays().length !== 1 || stalledFrames.size) throw new Error('Hidden page did not move its pending refresh off the frame queue');
          entry.dispose();
          if (overlays().length || stalledFrames.size) throw new Error('Hidden page retained the disposed work');
        } finally {
          entry.dispose();
          if (beforeHidden) Object.defineProperty(document, 'hidden', beforeHidden);
          else delete document.hidden;
          window.requestAnimationFrame = requestFrame;
          window.cancelAnimationFrame = cancelStalledFrame;
          shell.hidden = false;
        }
        const sidebar = document.createElement('aside');
        const row = document.createElement('div');
        row.setAttribute('data-app-action-sidebar-thread-id', 'fixture-thread-a');
        row.setAttribute('aria-current', 'page');
        sidebar.append(row);
        shell.before(sidebar);
        const originalHome = shell.querySelector('[role="main"]');
        originalHome.hidden = true;
        const chat = document.createElement('section');
        chat.className = 'thread-scroll-container';
        const composer = document.createElement('div');
        composer.className = 'composer-surface-chrome';
        const stop = document.createElement('button');
        stop.setAttribute('aria-label', '停止生成');
        const waitFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const badgeVisible = () => !!shell.querySelector('[data-minecodex-layer="responseDone"]');
        const thinkingVisible = () => !!shell.querySelector('[data-minecodex-layer="responseThinking"]');
        const replacementComposer = composer.cloneNode(false);
        const otherChat = chat.cloneNode(false);
        otherChat.hidden = true;
        let cancelledTurn;
        let backgroundCompletion;
        shell.append(chat, composer);
        try {
          await entry.apply({ ...work('desktopSignals'), layers: [
            { id: 'responseDone', type: 'text', scenes: ['chat'], react: { done: 'only' } },
            { id: 'responseThinking', type: 'text', scenes: ['chat'], react: { thinking: 'only' } },
          ] });
          if (badgeVisible()) throw new Error('Initial conversation reported completion');
          composer.append(stop);
          await waitFrame();
          const final = document.createElement('article');
          final.setAttribute('data-local-conversation-final-assistant', '');
          chat.append(final);
          await waitFrame();
          if (badgeVisible()) throw new Error('Final marker signaled completion before Stop disappeared');
          stop.remove();
          await waitFrame();
          if (!badgeVisible()) throw new Error('Observed completed turn did not render its reaction');
          row.setAttribute('data-app-action-sidebar-thread-id', 'fixture-thread-b');
          await waitFrame();
          if (badgeVisible()) throw new Error('A stale completion crossed conversation scope');
          composer.append(stop);
          await waitFrame();
          if (!thinkingVisible()) throw new Error('Expected a turn before replacing its composer');
          composer.replaceWith(replacementComposer);
          chat.append(final.cloneNode());
          await waitFrame();
          if (badgeVisible() || thinkingVisible()) throw new Error('A replacement composer inherited the previous turn');

          replacementComposer.append(stop);
          await waitFrame();
          if (!thinkingVisible()) throw new Error('Expected an active turn before simulating cancellation');
          stop.remove();
          await waitFrame();
          cancelledTurn = !badgeVisible() && !thinkingVisible();
          if (!cancelledTurn) throw new Error('Stopping without a new final marker was classified as completion');

          replacementComposer.append(stop);
          await waitFrame();
          if (!thinkingVisible()) throw new Error('Expected an active turn before switching conversations');
          // The composer shows the state of the conversation it belongs to now.
          stop.remove();
          shell.append(otherChat);
          chat.hidden = true;
          otherChat.hidden = false;
          row.setAttribute('data-app-action-sidebar-thread-id', 'fixture-thread-c');
          await waitFrame();
          if (badgeVisible() || thinkingVisible()) throw new Error('An active turn crossed conversation scope');
          chat.append(final.cloneNode());
          await waitFrame();
          if (badgeVisible() || thinkingVisible()) throw new Error('Background completion changed the foreground conversation');
          otherChat.hidden = true;
          chat.hidden = false;
          row.setAttribute('data-app-action-sidebar-thread-id', 'fixture-thread-b');
          await waitFrame();
          backgroundCompletion = !badgeVisible() && !thinkingVisible();
          if (!backgroundCompletion) throw new Error('Returning to a finished background turn replayed its state');
        } finally {
          entry.dispose();
          composer.remove();
          replacementComposer.remove();
          chat.remove();
          otherChat.remove();
          sidebar.remove();
          originalHome.hidden = false;
        }
        return { applied: true, wallpaperCoexistence: true, videoWallpaperCoexistence: true,
          sceneClockContinuity: true, liveClock: true, videoContinuity: true, frameCadence: true, displayCadence: bundledCadence,
          handoffFailure: true, delayedShellRespectsRoute: true, hiddenShellRefreshWithoutFrames: true, desktopChatSignals: true,
          desktopChatCancelledTurn: cancelledTurn, desktopChatBackgroundCompletion: backgroundCompletion };
      } finally { entry.dispose(); wallpaperState()?.cleanup(); shell.remove(); }
    }, { png, wallpaperCss, wallpaperTemplate, videoFixture, webmFixture, soundFixture });
    bundleEntry.qualityCadence = qualityCadence;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (process.env.MINECODEX_BUNDLE_ONLY === '1') {
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(outside, []);
      const result = { ...animation, openingAssets, bundleEntry, pageErrors, outside };
      await writeFile(path.join(evidencePath, 'browser-result.json'), `${JSON.stringify(result, null, 2)}\n`);
      console.log(JSON.stringify(result));
      break fixture;
    }
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(outside, []);
  const runtimeDirectory = await mkdtemp(path.join(evidencePath, 'saved-work-'));
  let savedMedia;
  let chunkedMedia;
  let processMedia;
  let workSession;
  try {
    const prepared = await savedMediaFixture(runtimeDirectory);
    await page.exposeFunction('readFixtureWorkAsset', async id => {
      const media = await prepared.loadAsset(id);
      return media && { type: media.type, data: media.bytes.toString('base64') };
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(async work => {
      const { openRendererWork } = await import('/renderer-work.mjs');
      const contract = await (await fetch('/selectors')).json();
      const shell = document.createElement('main');
      shell.className = 'main-surface';
      shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
      document.body.append(shell);
      const root = document.createElement('div');
      const live = await openRendererWork(work, root, contract, {
        async loadAsset(id) {
          const media = await window.readFixtureWorkAsset(id);
          if (!media) return null;
          return new Blob([Uint8Array.from(atob(media.data), character => character.charCodeAt(0))], { type: media.type });
        },
      });
      const video = root.querySelector('[data-minecodex-layer="largeclip"] video');
      if (!video) { live.dispose(); throw new Error('Saved video was not mounted'); }
      window.fixture.savedMedia = { live, video, shell };
    }, prepared.work);
    await page.waitForFunction(() => window.fixture.savedMedia.video.currentTime > .12);
    savedMedia = await page.evaluate(() => {
      const { live, video, shell } = window.fixture.savedMedia;
      live.dispose();
      shell.remove();
      if (video.isConnected || video.hasAttribute('src')) throw new Error('Saved video resources were retained');
      return true;
    });
    if (rendererBundle) {
      const hostRoot = path.resolve(candidateRoot ?? base, 'tools/isolated-host');
      const { attachRendererMediaBinding } = await import(pathToFileURL(path.join(hostRoot, 'renderer-media-binding.mjs')).href);
      const { applyRendererWorkSession, followRendererWorkSession } =
        await import(pathToFileURL(path.join(hostRoot, 'renderer-work-session.mjs')).href);
      let reader;
      let chunkCount = 0;
      let closed = 0;
      await page.exposeFunction('openFixtureAsset', async id => {
        if (reader) throw new Error('A previous reader was left open');
        reader = await prepared.openAsset(id);
        return reader && { type: reader.type, size: reader.size };
      });
      await page.exposeFunction('nextFixtureAssetChunk', () => {
        chunkCount++;
        return reader.next();
      });
      await page.exposeFunction('closeFixtureAsset', () => {
        reader.close();
        reader = undefined;
        closed++;
      });
      await page.evaluate(async work => {
        const contract = await (await fetch('/selectors')).json();
        const shell = document.createElement('main');
        shell.className = 'main-surface';
        shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
        document.body.append(shell);
        const entry = MineCodexRenderer.createRendererEntry(document, contract);
        const openAsset = async id => ({ ...await window.openFixtureAsset(id), next: window.nextFixtureAssetChunk, close: window.closeFixtureAsset });
        if (!await entry.apply(work, { openAsset })) throw new Error('Chunked runtime apply was cancelled');
        const video = shell.querySelector('video');
        if (!video) { entry.dispose(); throw new Error('Chunked video was not mounted'); }
        window.fixture.chunked = { work, entry, video, shell, openAsset };
      }, prepared.work);
      await page.waitForFunction(() => window.fixture.chunked.video.currentTime > .12);
      const expected = Math.ceil(prepared.work.assets[0].size / RUNTIME_MEDIA_CHUNK);
      assert.equal(chunkCount, expected);
      assert.equal(closed, 1);
      await page.evaluate(async () => {
        const { entry, video, work, shell, openAsset } = window.fixture.chunked;
        try {
          const applied = await entry.apply(work, { openAsset: async id => {
            const reader = await openAsset(id);
            return { ...reader, async next() {
              const chunk = await reader.next();
              entry.dispose();
              return chunk;
            } };
          } });
          if (applied || video.isConnected || video.hasAttribute('src') || shell.querySelector('[data-minecodex-overlay]')) {
            throw new Error('Cancelled chunk transfer retained an active work');
          }
        } finally { entry.dispose(); shell.remove(); }
      });
      assert.equal(chunkCount, expected + 1);
      assert.equal(closed, 2);
      assert.equal(reader, undefined);
      chunkedMedia = { chunks: expected, cancelledAfter: 1, closed };
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Runtime.enable');
      const { frameTree } = await cdp.send('Page.getFrameTree');
      const worldName = 'MineCodexFixture';
      const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName });
      let delayOpen;
      let signalOpen;
      let recordedDuringOpen;
      const binding = await attachRendererMediaBinding(cdp, {
        contextId, worldName,
        async openAsset(id) {
          signalOpen?.();
          await delayOpen;
          return prepared.openAsset(id);
        },
        markPlayed(day) { recordedDuringOpen = day; },
      });
      try {
        assert.equal(await page.evaluate(expression => {
          const key = expression.split('.')[1];
          return Object.hasOwn(globalThis, key) || Object.keys(globalThis).some(name => name.startsWith('minecodexAsset_'));
        }, binding.openExpression), false);
        const evaluate = async expression => {
          const result = await cdp.send('Runtime.evaluate', { contextId, expression, awaitPromise: true, returnByValue: true });
          if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
          return result.result.value;
        };
        await evaluate(await readFile(rendererBundle, 'utf8'));
        const contract = JSON.parse(await readFile(path.join(base, 'engine/assets/selectors.json'), 'utf8'));
        assert.equal(await evaluate(`(async () => {
          const shell = document.createElement('main');
          shell.className = 'main-surface';
          shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
          document.body.append(shell);
          globalThis.mediaFixtureEntry = MineCodexRenderer.createRendererEntry(document, ${JSON.stringify(contract)});
          return mediaFixtureEntry.apply(${JSON.stringify(prepared.work)}, { openAsset: ${binding.openExpression} });
        })()`), true);
        await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
        assert.deepEqual(binding.stats(), { chunks: expected, closed: 1, open: false });
        let releaseOpen;
        delayOpen = new Promise(resolve => { releaseOpen = resolve; });
        const opened = new Promise(resolve => { signalOpen = resolve; });
        const opening = evaluate(`${binding.openExpression}(${JSON.stringify(prepared.work.assets[0].id)})`);
        const day = launchDay(new Date());
        try {
          await opened;
          await evaluate(`${binding.markExpression}(${JSON.stringify(day)})`);
          assert.equal(recordedDuringOpen, day);
        } finally { releaseOpen(); await opening; }
        assert.equal(binding.stats().open, true);
        await page.goto(origin);
        assert.deepEqual(binding.stats(), { chunks: expected, closed: 2, open: false });
        processMedia = { chunks: expected, contextDestroyed: true, closed: 2, recordedDuringOpen: true };
      } finally { await binding.dispose(); await cdp.detach(); }
      const createHomeShell = () => page.evaluate(() => {
        const shell = document.createElement('main');
        shell.className = 'main-surface';
        shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
        document.body.append(shell);
      });
      await createHomeShell();
      const fixtureCdp = await page.context().newCDPSession(page);
      const { targetInfo } = await fixtureCdp.send('Target.getTargetInfo');
      await fixtureCdp.detach();
      const targets = await (await fetch(endpoint + '/json/list')).json();
      const target = targets.find(item => item.id === targetInfo.targetId && item.url === page.url());
      assert.ok(target, 'Owned fixture page was not discovered');
      const { CdpSession } = await import(pathToFileURL(path.join(candidateRoot ?? base, 'engine/scripts/injector.mjs')).href);
      const workCdp = await new CdpSession(target, Number(port)).open();
      const bundle = await readFile(rendererBundle, 'utf8');
      const contract = JSON.parse(await readFile(path.join(candidateRoot ?? base, 'engine/assets/selectors.json'), 'utf8'));
      const dailyWork = { ...prepared.work, launch: { when: 'daily', duration: 12, skip: true },
        layers: [...prepared.work.layers, { id: 'opening', type: 'text', region: 'launch', scenes: ['launch'], end: 12 }] };
      const quality = createQualityChannel(runtimeDirectory);
      const live = await applyRendererWorkSession(workCdp, { bundle, contract, quality, prepared: { ...prepared, work: dailyWork } });
      try {
        assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 1);
        await page.getByRole('button', { name: '跳过启动动画' }).click();
        await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
        assert.deepEqual(live.stats(), { chunks: expected, closed: 1, open: false, recorded: true, writeFailed: false });
        assert.equal(await createWorkStore(runtimeDirectory).lastLaunchDay(prepared.id), launchDay(new Date()));
        const beforeQuality = await page.locator('[data-minecodex-overlay] video').elementHandle();
        const pref = { schema: 1, mode: 'auto', revision: 'c'.repeat(32) };
        await writeFile(path.join(runtimeDirectory, 'animation-quality.json'), JSON.stringify(pref));
        const timeout = Date.now() + 6000;
        let status;
        while (Date.now() < timeout) {
          const json = await readFile(path.join(runtimeDirectory, 'animation-quality-status.json'), 'utf8').catch(() => null);
          if (json && (status = JSON.parse(json)).revision === pref.revision) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.equal(status?.revision, pref.revision);
        assert.equal(await beforeQuality.evaluate(node => node.isConnected && !node.paused), true);
        await live.dispose();
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        const reopened = await prepareRuntimeWork(runtimeDirectory, prepared.id);
        const replay = await applyRendererWorkSession(workCdp, { bundle, contract, prepared: { ...reopened, work: dailyWork } });
        try {
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(replay.stats().recorded, false);
          await page.reload();
          await replay.dispose();
          assert.equal(replay.stats().open, false);
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        } finally { await replay.dispose(); }
        await createHomeShell();
        const savedAfterReload = await prepareRuntimeWork(runtimeDirectory, prepared.id);
        const restored = await applyRendererWorkSession(workCdp, { bundle, contract,
          prepared: { ...savedAfterReload, work: dailyWork } });
        try {
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 1);
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.deepEqual(restored.stats(), { chunks: expected, closed: 1, open: false, recorded: false, writeFailed: false });
        } finally { await restored.dispose(); }
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        const realDate = globalThis.Date;
        let fixtureTime = new realDate(2031, 10, 14, 23, 59, 59).getTime();
        const openingDay = launchDay(new realDate(fixtureTime));
        const fixtureClockStarted = realDate.now();
        let advanceBeforeApply = false;
        let invalidReportedDay;
        let invalidReportContext;
        const midnightCdp = {
          on: workCdp.on.bind(workCdp),
          off: workCdp.off.bind(workCdp),
          async send(method, params) {
            if (params?.expression === bundle) {
              const clock = `const RealDate = globalThis.Date;
                globalThis.Date = class extends RealDate {
                  constructor(...args) { super(...(args.length ? args : [${fixtureTime}])); }
                  static now() { return ${fixtureTime}; }
                };`;
              return workCdp.send(method, { ...params, expression: `${clock}\n${bundle}` });
            }
            if (params?.expression?.includes('const entry = MineCodexRenderer.createRendererEntry')) {
              let expression = params.expression;
              if (advanceBeforeApply) {
                fixtureTime += 2000;
                expression = `globalThis.Date = class extends globalThis.Date {
                  constructor(...args) { super(...(args.length ? args : [${fixtureTime}])); }
                };\n${expression}`;
              }
              if (invalidReportedDay) {
                const original = /markPlayed: day => \{ void (globalThis\.minecodexMedia_[a-f0-9]+\.markPlayed)\(day\)\.catch\(\(\) => \{\}\); \}/;
                assert.ok(original.test(expression), 'Expected the work session date binding');
                expression = expression.replace(original, (_, mark) =>
                  `markPlayed: () => { globalThis.fixtureReport = ${mark}(${JSON.stringify(invalidReportedDay)}).then(() => true, () => false); }`);
                invalidReportedDay = undefined;
                invalidReportContext = params.contextId;
              }
              return workCdp.send(method, { ...params, expression });
            }
            return workCdp.send(method, params);
          },
        };
        globalThis.Date = class extends realDate {
          constructor(...args) { super(...(args.length ? args : [fixtureTime])); }
          static now() { return fixtureTime + (realDate.now() - fixtureClockStarted); }
        };
        try {
          const beforeMidnight = await applyRendererWorkSession(midnightCdp, {
            bundle, contract, prepared: { ...savedAfterReload, work: dailyWork },
          });
          try {
            assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 1);
            fixtureTime += 2000;
            await page.getByRole('button', { name: '跳过启动动画' }).click();
            await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          } finally { await beforeMidnight.dispose(); }
          const nextDayWork = await prepareRuntimeWork(runtimeDirectory, prepared.id);
          assert.equal(nextDayWork.lastDay, openingDay, 'A launch started yesterday must be recorded against yesterday');
          const nextDay = await applyRendererWorkSession(midnightCdp, {
            bundle, contract, prepared: { ...nextDayWork, work: dailyWork },
          });
          try {
            assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 1);
            await page.getByRole('button', { name: '跳过启动动画' }).click();
            await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          } finally { await nextDay.dispose(); }
          assert.equal(await createWorkStore(runtimeDirectory).lastLaunchDay(prepared.id), launchDay(new Date()));

          fixtureTime = new realDate(2031, 10, 15, 23, 59, 59).getTime();
          advanceBeforeApply = true;
          const afterMidnight = await applyRendererWorkSession(midnightCdp, {
            bundle, contract, prepared: { ...await prepareRuntimeWork(runtimeDirectory, prepared.id), work: dailyWork },
          });
          advanceBeforeApply = false;
          try {
            await page.getByRole('button', { name: '跳过启动动画' }).click();
          } finally { await afterMidnight.dispose(); }
          const recordedAfterMidnight = await prepareRuntimeWork(runtimeDirectory, prepared.id);
          assert.equal(recordedAfterMidnight.lastDay, '2031-11-16');

          fixtureTime = new realDate(2031, 10, 17, 12).getTime();
          invalidReportedDay = '2031-11-19';
          const invalidReport = await applyRendererWorkSession(midnightCdp, {
            bundle, contract, prepared: { ...recordedAfterMidnight, work: dailyWork },
          });
          try {
            await page.getByRole('button', { name: '跳过启动动画' }).click();
            const receipt = await workCdp.send('Runtime.evaluate', { contextId: invalidReportContext,
              expression: 'globalThis.fixtureReport', awaitPromise: true, returnByValue: true });
            assert.equal(receipt.result.value, false, 'The host must reject a date outside the session');
            assert.equal(invalidReport.stats().recorded, false);
          } finally { await invalidReport.dispose(); }
          assert.equal(await createWorkStore(runtimeDirectory).lastLaunchDay(prepared.id), '2031-11-16');
        } finally { globalThis.Date = realDate; }
        await page.addInitScript(() => {
          document.addEventListener('DOMContentLoaded', () => {
            const shell = document.createElement('main');
            shell.className = 'main-surface';
            shell.innerHTML = '<section role="main"><i data-testid="home-icon">Home</i></section>';
            document.body.append(shell);
          }, { once: true });
        });
        const reconnectErrors = [];
        let preparations = 0;
        const oldFrame = (await workCdp.send('Page.getFrameTree')).frameTree.frame;
        await page.reload();
        assert.equal(await applyRendererWorkSession(workCdp, { bundle, contract,
          prepared: { ...savedAfterReload, work: dailyWork }, expectedFrame: oldFrame }), null);
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        const following = await followRendererWorkSession(workCdp, {
          bundle, contract, acceptsDocument: url => new URL(url).href === origin + '/',
          onError: error => reconnectErrors.push(error.message),
          async prepare() {
            preparations++;
            const saved = await prepareRuntimeWork(runtimeDirectory, prepared.id);
            return { ...saved, work: { ...dailyWork, launch: { ...dailyWork.launch, when: 'always' } } };
          },
        });
        try {
          await page.getByRole('button', { name: '跳过启动动画' }).click();
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          await page.reload();
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          assert.equal(preparations, 2);
          const overlay = await page.locator('[data-minecodex-overlay]').elementHandle();
          await page.evaluate(() => new Promise(resolve => {
            const frame = document.createElement('iframe');
            frame.addEventListener('load', resolve, { once: true });
            frame.src = '/?child';
            document.body.append(frame);
          }));
          assert.equal(await overlay.evaluate(node => node.isConnected), true);
          assert.equal(preparations, 2);
          await page.goto(origin + '/?excluded');
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
          assert.equal(preparations, 2);
          await page.goto(origin);
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(preparations, 3);
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          await page.evaluate(() => history.pushState(null, '', '/?excluded'));
          await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 2500 });
          assert.equal(preparations, 3);
          await page.evaluate(() => history.back());
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(preparations, 4);
        } finally { await following.dispose(); }
        await page.reload();
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        assert.equal(preparations, 4);
        assert.deepEqual(reconnectErrors, []);
        const { connectVerifiedWorkTarget, runWorkAcceptance, observeTemporaryWork, observeIsolatedWork, withTemporaryAcceptanceWork } = await import(pathToFileURL(
          path.join(candidateRoot ?? base, 'tools/isolated-host/work-acceptance.mjs')).href);
        const { webSocketDebuggerUrl } = await (await fetch(endpoint + '/json/version')).json();
        const browserId = new URL(webSocketDebuggerUrl).pathname.split('/').at(-1);
        const selected = await connectVerifiedWorkTarget({ port: Number(port), browserId }, async (observedPort, _, expectedId, readOnly) => {
          assert.equal(observedPort, Number(port));
          assert.equal(expectedId, browserId);
          assert.equal(readOnly, true);
          return [{ session: workCdp, target, probe: { scene: 'home' } }];
        });
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        const sourceStore = createWorkStore(runtimeDirectory);
        const sourceDay = await sourceStore.lastLaunchDay(prepared.id);
        assert.notEqual(sourceDay, launchDay(new Date()));
        const sourceRevision = (await sourceStore.load(prepared.id)).revision;
        const acceptsDocument = url => url.pathname === '/' && ['', '?allowed', '?thread=fixture'].includes(url.search);
        const observeAcceptance = async chatLayer => {
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 1);
          await page.getByRole('button', { name: '跳过启动动画' }).click();
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          await page.reload();
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          const mountedWork = await page.locator('[data-minecodex-overlay]').elementHandle();
          await page.evaluate(() => {
            const shell = document.querySelector('.main-surface');
            shell.querySelector('section').hidden = true;
            const thread = document.createElement('section');
            thread.className = 'thread-scroll-container';
            shell.append(thread);
            history.pushState(null, '', '/?thread=fixture');
          });
          await page.locator(`[data-minecodex-layer="${chatLayer}"]`).waitFor({ state: 'attached' });
          assert.equal(await page.locator('[data-minecodex-overlay] video').count(), 0);
          assert.equal(await mountedWork.evaluate(node => node.isConnected), true);
          await page.evaluate(() => {
            const shell = document.querySelector('.main-surface');
            shell.querySelector('.thread-scroll-container').remove();
            shell.querySelector('section').hidden = false;
            history.replaceState(null, '', '/');
          });
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(await mountedWork.evaluate(node => node.isConnected), true);
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          await page.evaluate(() => {
            history.pushState(null, '', '/?allowed');
            for (const shell of document.querySelectorAll('.main-surface')) shell.hidden = true;
          });
          await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'));
          await page.evaluate(() => {
            for (const shell of document.querySelectorAll('.main-surface')) shell.hidden = false;
          });
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 1);
          await page.evaluate(() => history.pushState(null, '', '/?excluded'));
          await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 2500 });
          await page.evaluate(() => history.back());
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(await page.getByRole('button', { name: '跳过启动动画' }).count(), 0);
          await page.evaluate(() => history.replaceState(null, '', '/'));
        };
        if (acceptanceWorkFile) {
          const options = { scratchParent: evidencePath, workFile: acceptanceWorkFile, expectedSha256: acceptanceFileDigest };
          const before = (await readdir(evidencePath)).filter(name => name.startsWith('acceptance-work-'));
          await assert.rejects(withTemporaryAcceptanceWork({ ...options, expectedSha256: '0'.repeat(64) },
            () => assert.fail('A mismatched work reached the renderer')), /SHA-256/);
          await assert.rejects(withTemporaryAcceptanceWork(options, () => { throw new Error('Fixture: acceptance failed'); }),
            /Fixture: acceptance failed/);
          await assert.rejects(observeTemporaryWork(selected, options, { bundle, contract, acceptsDocument,
            observe() { throw new Error('Fixture: observer failed'); } }), /Fixture: observer failed/);
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
          await observeTemporaryWork(selected, options, { bundle, contract, acceptsDocument, async observe({ store, imported }) {
            assert.deepEqual(imported.work.layers.map(layer => layer.id), ['testOpening', 'testVideo', 'testChat']);
            assert.equal(imported.work.assets[0].data, undefined);
            await observeAcceptance('testChat');
            assert.equal(await store.lastLaunchDay(imported.id), launchDay(new Date()));
          } });
          assert.deepEqual((await readdir(evidencePath)).filter(name => name.startsWith('acceptance-work-')), before);
          assert.equal(createHash('sha256').update(await readFile(acceptanceWorkFile)).digest('hex'), acceptanceFileDigest);
        } else {
          const acceptanceRoot = await mkdtemp(path.join(evidencePath, 'acceptance-work-'));
          try {
            const copiedStore = createWorkStore(acceptanceRoot);
            const chatLayer = 'acceptanceChat';
            await cp(runtimeDirectory, acceptanceRoot, { recursive: true });
            await copiedStore.save(prepared.id, sourceRevision, {
              ...dailyWork,
              layers: [...dailyWork.layers, { id: chatLayer, type: 'text', scenes: ['chat'] }],
            });
            const acceptance = await runWorkAcceptance(selected, {
              bundle, contract, stateRoot: acceptanceRoot, workId: prepared.id, acceptsDocument,
            });
            try { await observeAcceptance(chatLayer); }
            finally { await acceptance.dispose(); }
            assert.equal(await copiedStore.lastLaunchDay(prepared.id), launchDay(new Date()));
          } finally { await rm(acceptanceRoot, { recursive: true, force: true }); }
        }
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        assert.equal(await sourceStore.lastLaunchDay(prepared.id), sourceDay);
        assert.equal((await sourceStore.load(prepared.id)).revision, sourceRevision);
        if (managerExportFile) {
          const options = { scratchParent: evidencePath, workFile: managerExportFile, expectedSha256: managerExportDigest };
          await observeTemporaryWork(selected, options, { bundle, contract, acceptsDocument, async observe({ imported }) {
            const media = imported.work.layers.find(layer => layer.type === 'media');
            assert.ok(media, 'The manager export must preserve its saved media layer');
            const canvas = page.locator(`[data-minecodex-layer="${media.id}"] canvas`);
            await canvas.waitFor({ state: 'attached' });
            assert.equal(await canvas.evaluate(node => {
              const context = node.getContext('2d');
              return node.width > 0 && node.height > 0 && context.getImageData(0, 0, node.width, node.height)
                .data.some((byte, index) => index % 4 === 3 && byte > 0);
            }), true);
          } });
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
          assert.deepEqual((await readdir(evidencePath)).filter(name => name.startsWith('acceptance-work-')), []);
          assert.equal(createHash('sha256').update(await readFile(managerExportFile)).digest('hex'), managerExportDigest);
        }
        let rejectRenewal = true;
        let dropRenewals = false;
        let rejectRelease = false;
        const renewalReplies = [];
        let renewalPreparations = 0;
        const renewalErrors = [];
        const renewalCdp = {
          on: workCdp.on.bind(workCdp),
          off: workCdp.off.bind(workCdp),
          async send(method, params) {
            if (rejectRelease && params?.expression === 'globalThis.mineCodexRelease?.()') {
              rejectRelease = false;
              throw new Error('Fixture: one lost release');
            }
            if (!params?.expression?.startsWith('globalThis.mineCodexRenew?.()')) return workCdp.send(method, params);
            if (rejectRenewal || dropRenewals) {
              rejectRenewal = false;
              throw new Error('Fixture: one lost renewal');
            }
            const reply = await workCdp.send(method, params);
            renewalReplies.push(reply.result?.value);
            return reply;
          },
        };
        const recovering = await followRendererWorkSession(renewalCdp, {
          bundle, contract, acceptsDocument: url => new URL(url).search === '',
          onError: error => renewalErrors.push(error.message),
          async prepare() {
            renewalPreparations++;
            return savedAfterReload;
          },
        });
        try {
          const overlay = await page.locator('[data-minecodex-overlay]').elementHandle();
          await new Promise(resolve => setTimeout(resolve, 9000));
          assert.ok(renewalReplies.length >= 2, 'A lost renewal must not stop renewal');
          assert.ok(renewalReplies.every(reply => reply === true));
          assert.equal(await overlay.evaluate(node => node.isConnected), true);
          assert.equal(renewalPreparations, 1);
          dropRenewals = true;
          await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 12000 });
          dropRenewals = false;
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(renewalPreparations, 2);
          assert.equal(await overlay.evaluate(node => node.isConnected), false);
          rejectRelease = true;
          await page.evaluate(() => history.pushState(null, '', '/?excluded'));
          await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 12000 });
          assert.equal(renewalPreparations, 2);
          assert.deepEqual(renewalErrors, ['Fixture: one lost release']);
          await page.evaluate(() => history.back());
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(renewalPreparations, 3);
        } finally { await recovering.dispose(); }
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        const slowWork = await applyRendererWorkSession(workCdp, { bundle, contract, prepared: {
          ...savedAfterReload,
          async openAsset(id) {
            await new Promise(resolve => setTimeout(resolve, 8300));
            return savedAfterReload.openAsset(id);
          },
        } });
        try {
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
          assert.equal(slowWork.stats().open, false);
        } finally { await slowWork.dispose(); }
        assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        await page.evaluate(() => {
          window.fixtureMountCount = 0;
          window.fixtureMountObserver = new MutationObserver(records => {
            for (const record of records) {
              for (const node of record.addedNodes) {
                if (node.matches?.('[data-minecodex-overlay]')) window.fixtureMountCount++;
              }
            }
          });
          window.fixtureMountObserver.observe(document.body, { childList: true, subtree: true });
        });
        const routeOpen = Promise.withResolvers();
        const finishRouteOpen = Promise.withResolvers();
        const routeFollower = followRendererWorkSession(workCdp, {
          bundle, contract, acceptsDocument: url => new URL(url).search === '',
          prepare: async () => ({
            ...savedAfterReload,
            async openAsset(id) {
              routeOpen.resolve();
              await finishRouteOpen.promise;
              return savedAfterReload.openAsset(id);
            },
          }),
        });
        try {
          await Promise.race([routeOpen.promise, routeFollower.then(() => { throw new Error('Apply ended before opening route media'); })]);
          await page.evaluate(() => history.pushState(null, '', '/?excluded'));
          finishRouteOpen.resolve();
          await (await routeFollower).dispose();
          assert.equal(await page.evaluate(() => window.fixtureMountCount), 0, 'A changed URL must prevent even a transient mount');
        } finally {
          finishRouteOpen.resolve();
          await (await routeFollower).dispose();
          await page.evaluate(() => { history.replaceState(null, '', '/'); });
        }
        const roundTripOpen = Promise.withResolvers();
        const finishRoundTripOpen = Promise.withResolvers();
        let roundTripPreparations = 0;
        let roundTrip;
        const roundTripReady = followRendererWorkSession(workCdp, {
          bundle, contract, acceptsDocument: url => new URL(url).search === '',
          async prepare() {
            roundTripPreparations++;
            return { ...savedAfterReload, async openAsset(id) {
              roundTripOpen.resolve();
              await finishRoundTripOpen.promise;
              return savedAfterReload.openAsset(id);
            } };
          },
        });
        try {
          await Promise.race([roundTripOpen.promise, roundTripReady.then(() => { throw new Error('Apply ended before opening round-trip media'); })]);
          await page.evaluate(() => {
            history.pushState(null, '', '/?excluded');
            history.replaceState(null, '', '/');
          });
          finishRoundTripOpen.resolve();
          roundTrip = await roundTripReady;
          await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .25);
          assert.equal(roundTripPreparations, 1, 'Returning to the same document must retain the prepared work');
          assert.equal(await page.evaluate(() => window.fixtureMountCount), 1);
        } finally {
          finishRoundTripOpen.resolve();
          await (roundTrip ?? await roundTripReady).dispose();
        }
        await page.evaluate(() => window.fixtureMountObserver.disconnect());
        const pendingCdp = await new CdpSession(target, Number(port)).open();
        const startedOpen = Promise.withResolvers();
        const resumeOpen = Promise.withResolvers();
        const closedLateReader = Promise.withResolvers();
        const pendingWork = applyRendererWorkSession(pendingCdp, { bundle, contract, prepared: {
          ...savedAfterReload,
          async openAsset(id) {
            startedOpen.resolve();
            await resumeOpen.promise;
            const reader = await savedAfterReload.openAsset(id);
            return { ...reader, close() { reader.close(); closedLateReader.resolve(); } };
          },
        } });
        try {
          const rejected = assert.rejects(pendingWork, /CDP session closed/);
          await Promise.race([startedOpen.promise, rejected.then(() => { throw new Error('Apply ended before opening media'); })]);
          pendingCdp.close();
          await rejected;
          resumeOpen.resolve();
          await closedLateReader.promise;
          assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
        } finally {
          pendingCdp.close();
          resumeOpen.resolve();
          await pendingWork.catch(() => {});
        }
        const disconnected = await applyRendererWorkSession(workCdp, { bundle, contract, prepared: savedAfterReload });
        await page.waitForFunction(() => document.querySelector('[data-minecodex-overlay] video')?.currentTime > .12);
        workCdp.close();
        await disconnected.dispose();
        await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 12000 });
        let isolatedObservation;
        if (acceptanceWorkFile) {
          const options = { scratchParent: evidencePath, workFile: acceptanceWorkFile, expectedSha256: acceptanceFileDigest };
          isolatedObservation = {};
          for (const outcome of ['elapsed', 'interrupted', 'disconnected']) {
            const session = await new CdpSession(target, Number(port)).open();
            const interruption = new AbortController();
            const events = [];
            try {
              if (outcome === 'elapsed') {
                await page.evaluate(() => {
                  const overlay = document.createElement('div');
                  overlay.id = 'existing-fixture-overlay';
                  overlay.setAttribute('data-minecodex-overlay', '');
                  document.body.append(overlay);
                });
                await assert.rejects(observeIsolatedWork({ ...selected, session }, options, {
                  bundle, contract, acceptsDocument, seconds: 1, report: () => assert.fail(),
                }), /already has a MineCodex overlay/);
                assert.equal(await page.locator('#existing-fixture-overlay').count(), 1);
                await page.locator('#existing-fixture-overlay').evaluate(node => node.remove());
              }
              await observeIsolatedWork({ ...selected, session }, options, {
                bundle, contract, acceptsDocument, seconds: 1, signal: interruption.signal, sampleChat: true,
                report(event) {
                  events.push(event);
                  if (event.phase !== 'observing') return;
                  if (outcome === 'interrupted') interruption.abort();
                  if (outcome === 'disconnected') session.close();
                },
              });
              assert.deepEqual(events.map(event => event.phase), outcome === 'elapsed'
                ? ['observing', 'sample', 'finished', 'disposed'] : ['observing', 'finished', 'disposed']);
              const connected = outcome !== 'disconnected';
              assert.equal(events.at(-2).outcome, outcome);
              assert.deepEqual(events.at(-1), { phase: 'disposed', outcome, rendererConnected: connected, overlayRemovalVerified: connected });
            } finally { session.close(); }
            await page.waitForFunction(() => !document.querySelector('[data-minecodex-overlay]'), null, { timeout: 12000 });
            assert.deepEqual((await readdir(evidencePath)).filter(name => name.startsWith('acceptance-work-')), []);
            isolatedObservation[outcome] = events.slice(-2);
          }
        }
        workSession = { played: true, persisted: true, suppressedOnReopen: true, removed: true,
          disposedAfterNavigation: true, reboundAfterReload: true, automaticReconnect: true,
          navigationScope: true, staleDocumentRejected: true, sameDocumentScope: true, codexPageTransport: true,
          releasedAfterDisconnect: true, transientRenewalRecovered: true, restoredAfterRenewalExpiry: true,
          recoveredAfterReleaseFailure: true, crossMidnightLaunch: true, crossMidnightPreparation: true,
          rejectedOutOfSessionLaunchDate: true, isolatedAcceptanceEntry: true, slowMediaMount: true,
          closedLateMediaAfterDisconnect: true, noTransientMountAfterNavigation: true, retainedSameUrlMount: true,
          acceptanceChatRoundTrip: true, portableAcceptanceWork: Boolean(acceptanceWorkFile), isolatedObservation,
          managerExportRoundTrip: Boolean(managerExportFile) };
      } finally { await live.dispose(); workCdp.close(); }
    }
  } finally { await rm(runtimeDirectory, { recursive: true, force: true }); }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(outside, []);
  const result = { browser: browserVersion.Browser.split('/').at(-1), deviceScaleFactor: 1, ...checks, ...animation, openingAssets, launch, reactions, sceneClockContinuity, displayCadence, pointerCadence, liveClock, sceneSession, rendererHost, videos, videoContinuity, portableMedia, builtinParity, bundleEntry, savedMedia, chunkedMedia, processMedia, workSession, reducedMotion: true, pageErrors, outside };
  await writeFile(path.join(evidencePath, 'browser-result.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result));
} finally {
  try { await browser?.close(); }
  finally {
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    await new Promise(resolve => server.close(resolve));
  }
}
