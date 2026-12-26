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

test('early script ignores small windows, both pet routes and child frames before scheduling', () => {
  for (const location of [{ search:'?initialRoute=%2Favatar-overlay%2Fpet' },
    { pathname:'/detached-window.html', search:'?initialRoute=%2Fdetached-window' }, { search:'?initialRoute=%2Fspotlight' },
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
    ...delays(source),
    process:{on: (_, fn) => { stop = fn; }}, console:{log(){},error(){}},
    Date:{now: () => time}, setTimeout(fn) { time += 31000; fn(); },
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
    removeEarlyPayload:async () => {}, applyToSession:async () => { sent++; }, dropUnusedVideoCopy: async () => false,
  });
  vm.runInContext(body, context);
  await context.runWatch({});
  assert.deepEqual({loops, connected, cleaned, sent}, {loops:4, connected:2, cleaned:1, sent:2});
});

// How long the injector waits for what.
function delays(source) {
  return Object.fromEntries([...source.matchAll(/^const ([A-Z_]+_MS) = (\d+);/gm)].map(([, name, value]) => [name, Number(value)]));
}

// The watcher against a Codex that is still starting, with a clock of its own.
async function watch({ targets, probe, list, paused = () => false, verify = () => ({pass:true}), maintain = async () => true, reapply = () => {}, video, until }) {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../engine/scripts/injector.mjs', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('async function runWatch(options)'), source.indexOf('if (path.resolve(process.argv[1]'));
  const loaded = {revision:'rev', payload:'private', theme:{id:'theme'}, video};
  const log = {events:[], connections:new Map(), closed:[], unhandled:0};
  let stop, time = 0;
  const context = vm.createContext({
    ...delays(source),
    process:{on: (_, fn) => { stop = fn; }, pid:7}, console:{log: line => log.events.push(line), error(){}},
    Date:Object.assign(function () { return {toISOString: () => String(time)}; }, {now: () => time}), Promise,
    setTimeout(fn, delay, ...args) { setImmediate(() => { time += delay; if (until(time, log)) stop(); fn(...args); }); },
    verifySession: async () => { log.verified = (log.verified ?? 0) + 1; return verify(time); },
    reapplyToSession: async () => { log.events.push(`reapplied ${time}`); return reapply(time); },
    maintainSession: session => maintain(time, ms => { time += ms; }, session),
    connectBrowserIdentityAnchor: async () => ({close(){}}), createWatchWorks: async () => null,
    externalSourceUnavailable: async () => false, fileExists: async () => paused(time),
    loadPayload: async () => loaded, refreshWallpaperPayload: async () => loaded,
    listAppTargets: () => list ? list(time, log) : Promise.resolve(targets(time)),
    connectTarget: async target => { log.connections.set(target.id, (log.connections.get(target.id) ?? 0) + 1);
      return {id:target.id, closed:false, close(){ this.closed = true; log.closed.push(target.id); }, evaluate:async () => false,
        on(name, listener) { log.load = listener; }}; },
    waitForCodexProbe: async (session, wait) => { time += Math.min(wait, 200); return probe(session.id, time); },
    registerEarlyPayload: async session => { log.events.push('early ' + session.id); return 'registered'; },
    removeEarlyPayload:async () => {}, removeFromSession:async session => { log.events.push('removed ' + session.id); },
    applyToSession:async session => { log.events.push(`applied ${session.id} ${time}`); },
    dropUnusedVideoCopy: async session => { (log.dropped ??= []).push([session.id, time]); throw Error('storage denied'); },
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

test('the wallpaper follows when somebody has signed in, however long that takes', async () => {
  const signIn = {...starting, signIn:true}, main = {codex:true}, said = log => log.events.filter(x => x.startsWith('@session'));
  for (const [pages, wait] of [
    [[[0, starting], [20000, signIn], [60000, main]], 1500],
    [[[0, starting], [20000, signIn], [480000, main]], 1500],
    [[[0, starting], [20000, signIn], [1500000, main]], 40000],
    // Codex loads on the way, with nothing on the page: after signing in, and between the pages that welcome somebody.
    [[[0, starting], [20000, signIn], [200000, starting], [202000, main]], 1500],
    [[[0, starting], [20000, signIn], [200000, starting], [201000, signIn], [230000, starting], [231000, signIn], [260000, starting], [265000, main]], 1500],
  ]) {
    const end = pages.at(-1)[0];
    const log = await watch({
      targets: () => [page('main')], probe: (_, time) => pages.findLast(([from]) => from <= time)[1], until: time => time > end + 60000,
    });
    const applied = log.events.filter(x => x.startsWith('applied')).map(x => Number(x.split(' ')[2]) - end);
    assert.equal(applied.length, 1);
    assert.ok(applied[0] >= 0 && applied[0] < wait, `${JSON.stringify(pages)}: ${applied[0]} ms`);
    assert.equal(log.connections.get('main') === 1, wait === 1500, `${JSON.stringify(pages)}: ${log.connections.get('main')} connections`);
    // The monitor hears why there is no wallpaper, so that the manager can say it.
    assert.deepEqual(said(log), ['@session:7:sign-in', '@session:7:visible']);
  }
  const paused = await watch({ targets: () => [page('main')], probe: () => signIn, paused: () => true, until: time => time > 20000 });
  assert.deepEqual(said(paused), [], 'During a pause nobody waits for a wallpaper');
  const beside = await watch({ targets: () => [page('main'), page('other')], probe: id => id === 'main' ? main : signIn, until: time => time > 20000 });
  assert.deepEqual(said(beside), ['@session:7:visible'], 'Another window has the wallpaper');
  // Signing out and in again takes another window.
  const again = await watch({
    targets: time => [page(time < 30000 ? 'main' : 'again')], probe: (id, time) => id === 'main' || time > 60000 ? main : signIn, until: time => time > 90000,
  });
  assert.deepEqual(said(again), ['@session:7:visible', '@session:7:sign-in', '@session:7:visible']);
});

test('a page returning after leaving the target list gets a fresh startup wait', async () => {
  const log = await watch({
    targets: time => time >= 10000 && time < 650000 ? [] : [page('main')],
    probe: (_, time) => time < 10000 ? { ...starting, signIn: true } : time < 655000 ? starting : { codex: true },
    until: time => time > 680000,
  });
  assert.equal(log.connections.get('main'), 2, 'An old sign-in timeout disconnected a new loading page');
  assert.ok(log.events.some(x => x.startsWith('applied main ')));
});

test('a new route on the same target does not inherit a long retry delay', async () => {
  const changed = 145000;
  const log = await watch({
    targets: time => [{ ...page('main'), url: time < changed ? 'app://-/loading.html' : 'app://-/index.html' }],
    probe: (_, time) => time < changed ? starting : { codex: true },
    until: time => time > changed + 35000,
  });
  const applied = log.events.find(x => x.startsWith('applied main '));
  assert.ok(applied && Number(applied.split(' ')[2]) - changed < 2000, applied);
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

// A page that does not answer within 10 s, as the connection reports it.
const unanswered = async wait => { wait(10000); throw Error('CDP command timed out: Runtime.evaluate'); };

test('a page too busy to answer keeps its connection and its wallpaper', async () => {
  let asked = 0;
  const log = await watch({
    targets: () => [page('main')], probe: () => ({codex:true}), until: time => time > 400000,
    // Silent for 100 s, then able to answer only now and then.
    maintain: async (time, wait) => time < 20000 || time > 300000 || (time > 120000 && ++asked % 4 === 0) ? true : unanswered(wait),
  });
  assert.equal(log.connections.get('main'), 1);
  assert.equal(log.events.filter(x => x.startsWith('applied')).length, 1, 'Sending the wallpaper again makes a busy page busier');
});

test('a page that answers without a wallpaper is connected again after a minute, also when it was silent before', async () => {
  const reconnected = async (maintain, until) => {
    const log = await watch({ targets: () => [page('main')], probe: () => ({codex:true}), until: time => time > until, maintain });
    return log.events.filter(x => x.startsWith('applied')).map(x => Number(x.split(' ')[2]))[1];
  };
  const missing = await reconnected(async time => time < 20000, 100000);
  assert.ok(missing > 80000 && missing < 90000, String(missing));
  const afterSilence = await reconnected(async (time, wait) => time < 20000 ? true : time < 60000 ? unanswered(wait) : false, 160000);
  assert.ok(afterSilence > 120000 && afterSilence < 140000, String(afterSilence));
  const silentForGood = await reconnected(async (time, wait) => time < 20000 ? true : unanswered(wait), 760000);
  assert.ok(silentForGood > 610000 && silentForGood < 720000, `A connection that never answers is not kept for good: ${silentForGood}`);
});

test('a closed connection is replaced at once, whatever its last error was', async () => {
  let failed = false;
  const log = await watch({
    targets: () => [page('main')], probe: () => ({codex:true}), until: time => time > 40000,
    maintain: async (time, wait, session) => { if (time < 20000 || failed) return true; failed = true; session.closed = true; return unanswered(wait); },
  });
  assert.equal(log.connections.get('main'), 2);
  assert.ok(Number(log.events.filter(x => x.startsWith('applied'))[1].split(' ')[2]) < 35000);
});

test('a video wallpaper returns soon after a reload whose interface comes late', async () => {
  // The regular check runs every 10 s, so the moment of the reload matters.
  for (let reload = 21000; reload < 31000; reload += 1000) for (const late of [100, 600, 4000]) {
    let loadedAt = 0, shownAt = 0;
    const show = time => { if (loadedAt && !shownAt && time >= loadedAt + late) shownAt = time; return !loadedAt || shownAt > 0; };
    const log = await watch({
      targets: null, list: async (time, log) => { if (time > reload && !loadedAt) { loadedAt = time; log.load(); } return [page('main')]; },
      probe: () => ({codex:true}), video: {}, until: time => time > 60000,
      maintain: async time => show(time), reapply: show,
    });
    assert.ok(shownAt > 0 && shownAt - loadedAt - late <= 3000, `${reload} ${late}: ${shownAt - loadedAt}`);
    assert.equal(log.connections.get('main'), 1);
  }
});

test('the leftover video copy is looked at once, late, and only when every page got its wallpaper here', async () => {
  const shown = await watch({ targets: () => [page('main'), page('other')], probe: () => ({codex:true}), until: time => time > 300000 });
  assert.equal(shown.dropped.length, 1);
  assert.ok(shown.dropped[0][1] >= 90000);
  const unknown = await watch({ targets: () => [page('main'), page('error')], probe: id => ({codex:id === 'main'}), until: time => time > 300000 });
  assert.equal(unknown.dropped, undefined, 'The other page could still be playing it');
  const paused = await watch({ targets: () => [page('main')], paused: () => true, probe: () => ({codex:true}), until: time => time > 300000 });
  assert.equal(paused.dropped, undefined);
});
