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
    STRONG_THEME_AUDIT_MS:30000, NEW_TARGET_WINDOW_MS:90000, PENDING_SHELL_WAIT_MS:1000, SESSION_REPORT_MS:3000,
    verifySession: async () => ({pass:true}),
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

// The watcher against a Codex that is still starting, with a clock of its own.
async function watch({ targets, probe, list, paused = () => false, verify = () => ({pass:true}), until }) {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../engine/scripts/injector.mjs', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('async function runWatch(options)'), source.indexOf('if (path.resolve(process.argv[1]'));
  const loaded = {revision:'rev', payload:'private', theme:{id:'theme'}};
  const log = {events:[], connections:new Map(), closed:[], unhandled:0};
  let stop, time = 0;
  const context = vm.createContext({
    process:{on: (_, fn) => { stop = fn; }, pid:7}, console:{log: line => log.events.push(line), error(){}},
    Date:Object.assign(function () { return {toISOString: () => String(time)}; }, {now: () => time}), Promise,
    setTimeout(fn, delay, ...args) { setImmediate(() => { time += delay; if (until(time, log)) stop(); fn(...args); }); },
    STRONG_THEME_AUDIT_MS:30000, NEW_TARGET_WINDOW_MS:90000, PENDING_SHELL_WAIT_MS:1000, SESSION_REPORT_MS:3000,
    verifySession: async () => { log.verified = (log.verified ?? 0) + 1; return verify(time); }, maintainSession: async () => true,
    connectBrowserIdentityAnchor: async () => ({close(){}}), createWatchWorks: async () => null,
    externalSourceUnavailable: async () => false, fileExists: async () => paused(time),
    loadPayload: async () => loaded, refreshWallpaperPayload: async () => loaded,
    listAppTargets: () => list ? list(time, log) : Promise.resolve(targets(time)),
    connectTarget: async target => { log.connections.set(target.id, (log.connections.get(target.id) ?? 0) + 1);
      return {id:target.id, closed:false, close(){ this.closed = true; log.closed.push(target.id); }, evaluate:async () => false}; },
    waitForCodexProbe: async (session, wait) => { time += Math.min(wait, 200); return probe(session.id, time); },
    registerEarlyPayload: async session => { log.events.push('early ' + session.id); return 'registered'; },
    removeEarlyPayload:async () => {}, removeFromSession:async session => { log.events.push('removed ' + session.id); },
    applyToSession:async session => { log.events.push(`applied ${session.id} ${time}`); },
  });
  vm.runInContext(body, context);
  await context.runWatch({});
  return log;
}
const page = id => ({id, url:'app://-/index.html'});
const starting = {appDocument:true, codex:false};

test('a page that is still starting keeps its connection and gets the wallpaper once, picture first', async () => {
  const log = await watch({
    targets: () => [page('main')], probe: (_, time) => time < 20000 ? starting : {codex:true}, until: time => time > 30000,
  });
  assert.equal(log.connections.get('main'), 1, 'Connecting again and again would queue behind the starting page');
  const applied = log.events.filter(x => x.startsWith('applied'));
  assert.equal(applied.length, 1);
  assert.ok(Number(applied[0].split(' ')[2]) < 21500, applied[0]);
  assert.ok(log.events.indexOf(applied[0]) < log.events.indexOf('early main'), 'The copy for later reloads must not delay the first picture');
  assert.ok(log.events.includes('@session:7:visible'), 'The monitor waits for this report');
});

test('a window that stays minimized is asked rarely, and still reports when it is shown', async () => {
  const log = await watch({
    targets: () => [page('main')], probe: () => ({codex:true}), until: time => time > 1_900_000,
    verify: time => time < 1_800_000 ? {pass:false, installed:true, documentHidden:true} : {pass:true},
  });
  assert.deepEqual(log.events.filter(x => x.startsWith('@session')), ['@session:7:hidden', '@session:7:visible']);
  assert.ok(log.verified < 100, `${log.verified} full page checks in half an hour`);
});

test('a slow window or an unanswered target list holds up nobody else', async () => {
  let asked = 0;
  const log = await watch({
    targets: null, list: async () => { if (++asked === 1) return [page('slow'), page('ready')]; return new Promise(() => {}); },
    probe: (id, time) => id === 'ready' && time > 3000 ? {codex:true} : starting, until: time => time > 12000,
  });
  const applied = log.events.filter(x => x.startsWith('applied'));
  assert.equal(applied.length, 1);
  assert.ok(applied[0].startsWith('applied ready') && Number(applied[0].split(' ')[2]) < 4500, applied[0]);
  assert.ok(log.closed.includes('slow'), 'Waiting connections end with the watcher');
});

test('a failing list request, a closed page and a pause are handled while waiting', async () => {
  let asked = 0;
  const failing = await watch({
    targets: null, list: async () => { if (++asked % 2 === 0) throw Error('aborted'); return [page('main')]; },
    probe: (_, time) => time < 5000 ? starting : {codex:true}, until: time => time > 9000,
  });
  assert.equal(failing.connections.get('main'), 1);
  assert.equal(failing.events.filter(x => x.startsWith('applied')).length, 1);

  const closed = await watch({ targets: time => time < 3000 ? [page('gone')] : [], probe: () => starting, until: time => time > 8000 });
  assert.deepEqual(closed.closed, ['gone']);
  assert.ok(!closed.events.some(x => x.startsWith('applied')));

  const pausedStart = await watch({ targets: () => [page('main')], paused: time => time < 8000, probe: (_, time) => time < 3000 ? starting : {codex:true}, until: time => time > 20000 });
  assert.equal(pausedStart.events.find(x => /applied|removed/.test(x)), 'removed main', 'Nothing may be shown during a pause');
});
