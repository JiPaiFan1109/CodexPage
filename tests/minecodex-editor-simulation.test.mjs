import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
const part = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));

function open(scene = 'home', sel = 'clock') {
  let now = 0, timers = [], next = 0;
  const clock = { id: 'clock', scenes: ['home'] }, both = { id: 'both', scenes: ['home', 'chat'] };
  const S = { scene, sel, state: 'idle', launchBack: null };
  const segments = {}, stops = [];
  const page = vm.createContext({
    S, W: () => ({ layers: [clock, both, { id: 'l', scenes: ['launch'] }], launch: { duration: 4, when: 'always' } }),
    stage: {}, document: { activeElement: null, documentElement: { hasAttribute: () => false } },
    $: () => null, seg: (key, fn) => { segments[key] = fn; }, draw() {}, togglePlay() { S.playing = true; }, toast() {},
    stopPlay() { if (S.playing) stops.push(now); S.playing = false; }, reduceStageMotion: () => true, isLaunchL: l => l.scenes.includes('launch'),
    selL: () => [clock, both].find(l => l.id === S.sel), editable: l => l.scenes.includes(S.scene),
    setTimeout(fn, ms) { timers.push({ id: ++next, at: now + ms, fn }); return next; }, clearTimeout(id) { timers = timers.filter(t => t.id !== id); },
  });
  vm.runInContext([part("seg('#sceneSeg'", "seg('#todSeg'"), part('function endSimulation()', "$('#pvSim').onclick"),
    part('function playLaunch()', '/* modules */'), part('function tryState(', 'function quickStates(')].join('\n'), page);
  return { S, page, segments, stops, run(ms) {
    for (const end = now + ms; ;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > end) { now = end; return; }
      const { at, fn } = timers.shift(); now = at; fn();
    }
  } };
}

test('trying the send button shows the chat and returns to the page and selection it started from', () => {
  const e = open();
  e.page.simulateChat();
  assert.deepEqual([e.S.scene, e.S.state], ['chat', 'thinking']);
  e.run(2800);
  assert.deepEqual([e.S.scene, e.S.state], ['chat', 'done']);
  e.run(2600);
  assert.deepEqual([e.S.scene, e.S.state, e.S.sel], ['home', 'idle', 'clock']);
  // Pressing send again while it runs still ends on the first page.
  e.page.simulateChat(); e.run(1000); e.page.simulateChat(); e.run(20000);
  assert.deepEqual([e.S.scene, e.S.sel], ['home', 'clock']);
  // So does the stop button.
  e.page.simulateChat(); e.run(1000); e.page.updateSimulatedChat('idle'); e.run(20000);
  assert.deepEqual([e.S.scene, e.S.state], ['home', 'idle']);
  const chat = open('chat', 'both');
  chat.page.simulateChat(); chat.run(20000);
  assert.deepEqual([chat.S.scene, chat.S.state, chat.S.sel], ['chat', 'idle', 'both']);
});

test('a page chosen while the simulation runs is kept', () => {
  const e = open('chat', 'both');
  e.page.simulateChat(); e.run(500);
  e.segments['#sceneSeg']('home');
  for (let i = 0; i < 20; i++) { e.run(500); assert.deepEqual([e.S.scene, e.S.state], ['home', 'idle']); }
});

test('a state chosen while the simulation runs is kept', () => {
  const e = open();
  e.page.simulateChat(); e.run(500);
  e.segments['#stateSeg']('error');
  e.run(20000);
  assert.equal(e.S.state, 'error');
});

test('the simulation neither stops an opening preview nor changes where it returns to', () => {
  const e = open();
  e.page.simulateChat(); e.run(500);
  e.page.playLaunch();
  e.run(20000);
  assert.deepEqual([e.S.scene, e.S.playing, e.S.openingTarget], ['launch', true, 'home']);
  assert.deepEqual(e.stops, []);
});

test('trying a state replaces a running simulation', () => {
  const e = open();
  e.page.simulateChat(); e.run(500);
  e.page.tryState('error');
  assert.deepEqual([e.S.scene, e.S.state], ['home', 'error']);
  e.run(20000);
  assert.deepEqual([e.S.scene, e.S.state], ['home', 'idle']);
});
