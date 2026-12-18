import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { earlyPayloadFor, removeFromSession } from '../engine/scripts/injector.mjs';

function sandbox() {
  let now = 0;
  let surface = false;
  const timers = [];
  const schedule = (fn, ms, repeat) => { const t = { fn, at: now + ms, ms, repeat, live: true }; timers.push(t); return t; };
  const clear = t => { if (t) t.live = false; };
  const window = {};
  const context = {
    window, URLSearchParams,
    location: { protocol: 'app:' },
    document: {
      documentElement: {},
      querySelector: () => (surface ? {} : null),
      addEventListener() {},
      getElementById() { return null; },
      querySelectorAll() { return []; },
    },
    setInterval: (fn, ms) => schedule(fn, ms, true),
    clearInterval: clear,
    setTimeout: (fn, ms) => schedule(fn, ms, false),
    clearTimeout: clear,
  };
  vm.createContext(context);
  return {
    context, window,
    showSurface() { surface = true; },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = timers.filter(t => t.live && t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        if (next.repeat) next.at += next.ms; else next.live = false;
        next.fn();
      }
      now = end;
    },
    pending: () => timers.some(t => t.live),
  };
}

test('early wallpaper waits for a Codex shell that appears 20 s after a reload', () => {
  const box = sandbox();
  vm.runInContext(earlyPayloadFor('window.__installed = (window.__installed ?? 0) + 1;', 'rev-1'), box.context);
  box.advance(20000);
  assert.equal(box.window.__installed, undefined);
  box.showSurface();
  box.advance(300);
  assert.equal(box.window.__installed, 1);
  assert.equal(box.window.__CODEX_DREAM_SKIN_EARLY_APPLIED__, 'rev-1');
  assert.equal(box.pending(), false, 'polling and the deadline stop after installing');
});

test('early wallpaper still stops polling when no Codex shell ever appears', () => {
  const box = sandbox();
  vm.runInContext(earlyPayloadFor('window.__installed = 1;', 'rev-2'), box.context);
  box.advance(46000);
  assert.equal(box.pending(), false);
  box.showSurface();
  box.advance(1000);
  assert.equal(box.window.__installed, undefined);
});

test('pause invalidates pending and late early scripts even when the shell arrives later', async () => {
  const box = sandbox();
  const early = earlyPayloadFor('window.__installed = 1;', 'paused');
  vm.runInContext(early, box.context);
  assert.equal(box.pending(), true);
  await removeFromSession({ evaluate: source => vm.runInContext(source, box.context) });
  assert.equal(box.pending(), false);
  box.showSurface();
  vm.runInContext(early, box.context);
  box.advance(46000);
  assert.equal(box.window.__installed, undefined);
  assert.equal(box.window.__CODEX_DREAM_SKIN_DISABLED__, true);
  assert.equal(box.window.__CODEX_DREAM_SKIN_EARLY_GENERATION__, undefined);
});

test('early script ignores both pet routes and child frames before scheduling', () => {
  for (const location of [{ search:'?initialRoute=%2Favatar-overlay%2Fpet' },
    { pathname:'/avatar-overlay-composition-surface.html' }, { child:true }]) {
    const box = sandbox();
    Object.assign(box.context.location, location);
    if (location.child) box.window.top = {};
    box.showSurface();
    vm.runInContext(earlyPayloadFor('window.__installed = 1;', 'pet'), box.context);
    assert.equal(box.window.__installed, undefined);
    assert.equal(box.pending(), false);
  }
});

test('watcher cleans a pet once with no payload, then accepts a main page on the same target', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../engine/scripts/injector.mjs', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('async function runWatch(options)'), source.indexOf('if (path.resolve(process.argv[1]'));
  let stop, loops = 0, time = 0, connected = 0, sent = 0, cleaned = 0;
  const loaded = {revision:'rev', payload:'private', theme:{}};
  const context = vm.createContext({
    process:{on: (_, fn) => { stop = fn; }}, console:{log(){},error(){}},
    Date:{now: () => time}, setTimeout(fn) { time += 31000; fn(); },
    STRONG_THEME_AUDIT_MS:30000, NEW_TARGET_WINDOW_MS:90000, PENDING_SHELL_WAIT_MS:5000,
    connectBrowserIdentityAnchor: async () => ({close(){}}), createWatchWorks: async () => null,
    externalSourceUnavailable: async () => false, fileExists: async () => false,
    loadPayload: async () => loaded, refreshWallpaperPayload: async () => loaded,
    listAppTargets: async () => {
      if (++loops === 4) stop();
      return [{id:'same',url:loops < 4 ? 'app://-/index.html?initialRoute=/avatar-overlay' : 'app://-/index.html'}];
    },
    connectTarget: async () => { connected++; return {close(){},evaluate:async () => false}; },
    waitForCodexProbe: async () => loops < 4 ? {excludedPetSurface:true} : {codex:true},
    cleanupExcludedSurface: async () => { cleaned++; return true; },
    registerEarlyPayload: async () => { sent++; return 'registered'; },
    removeEarlyPayload:async () => {}, applyToSession:async () => { sent++; },
  });
  vm.runInContext(body, context);
  await context.runWatch({});
  assert.deepEqual({loops, connected, cleaned, sent}, {loops:4, connected:2, cleaned:1, sent:2});
});
