import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { openAdapter } from './fixtures/editor-adapter.mjs';

const page = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
const between = (from, to) => page.slice(page.indexOf(from), page.indexOf(to));
const code = between('let lastT=performance.now()', 'function applyDyn(') +
  between('function frame(now)', 'const VIDS=new Map(),IMGS=new Map();') +
  between('let raf=null', 'function finishLaunchPreview(){') +
  between('function stopPlay(){', "stage.addEventListener('click'") + '\nglobalThis.stopPlay=stopPlay;';

function setup() {
  const waiting = new Map(), marks = new Set(), steps = [], videos = [], listeners = {};
  let time = 1000, nextId = 0;
  const addVideo = (paused, autoplay = true) => {
    const video = { tagName: 'VIDEO', paused, autoplay, isConnected: true, pause() { this.paused = true; },
      async play() { this.paused = false; listeners.play({ target: this }); } };
    videos.push(video);
    return video;
  };
  const app = vm.createContext({
    performance: { now: () => time },
    requestAnimationFrame(step) { waiting.set(++nextId, step); return nextId; },
    cancelAnimationFrame(id) { waiting.delete(id); },
    document: { hidden: false, addEventListener(type, listener, capture) { assert.ok(capture); listeners[type] = listener; }, documentElement: {
      hasAttribute: name => marks.has(name),
      toggleAttribute(name, on) { if (on) marks.add(name); else marks.delete(name); },
    } },
    $$: selector => selector === 'video' ? videos : [],
    PSYS: new Map([['snow', { c: { isConnected: true }, step: dt => steps.push(dt) }]]),
    S: { t: 0 }, syncReducedMotion() {}, setManualMotion() {}, tickLoop() {}, applyDyn() {},
    W: () => ({ layers: [{}], launch: { duration: 10 } }), isLaunchL: () => true, reduceStageMotion: () => false, draw() {},
    stage: { querySelectorAll: () => videos, classList: { remove() {} } }, setLaunchT() {}, $: () => ({}), renderTL() {},
    finishLaunchPreview() { app.stopPlay(); },
  });
  vm.runInContext(code, app);
  return {
    waiting, marks, steps, videos, addVideo, setUnseen: on => app.setUnseen(on), opening: app.S, playOpening: () => app.togglePlay(),
    draw(ms) {
      time += ms;
      const due = [...waiting.values()];
      waiting.clear();
      for (const step of due) step(time);
      return due.length;
    },
  };
}

test('the editor follows what its window reports', async () => {
  const seen = [], { see } = await openAdapter(undefined, { page: { setUnseen: on => seen.push(on) } });
  await see(false);
  await see(true);
  assert.deepEqual(seen, [true, false]);
});

test('an editor nobody can see draws nothing and plays nothing', () => {
  const editor = setup(), playing = editor.addVideo(false), stopped = editor.addVideo(true);
  assert.equal(editor.draw(16), 1);
  editor.setUnseen(true);
  assert.equal(editor.draw(16), 0);
  assert.equal(editor.steps.length, 1);
  assert.ok(playing.paused && stopped.paused);
  assert.ok(editor.marks.has('data-host-unseen'));
});

test('the editor goes on where it stopped, with one loop and without a jump', () => {
  const editor = setup(), playing = editor.addVideo(false), stopped = editor.addVideo(true);
  editor.setUnseen(true);
  editor.setUnseen(true);
  editor.draw(60000);
  editor.setUnseen(false);
  editor.setUnseen(false);
  assert.equal(editor.waiting.size, 1);
  editor.draw(16);
  assert.ok(editor.steps.at(-1) <= 0.017, `particles jumped ${editor.steps.at(-1)} s`);
  assert.ok(!playing.paused && stopped.paused);
  assert.ok(!editor.marks.has('data-host-unseen'));
});

test('a stage that is drawn anew meanwhile starts its videos only when somebody looks', () => {
  const editor = setup(), kept = editor.addVideo(false);
  editor.setUnseen(true);
  const added = editor.addVideo(true);
  kept.play();
  added.play();
  assert.ok(kept.paused && added.paused);
  editor.setUnseen(false);
  assert.ok(!kept.paused && !added.paused);
});

test('an opening nobody can see waits with its video', () => {
  const editor = setup(), video = Object.assign(editor.addVideo(true), { readyState: 4 });
  editor.playOpening();
  for (let i = 0; i < 10; i++) editor.draw(100);
  const { t } = editor.opening;
  assert.ok(t > 0.8 && !video.paused, `the opening plays: ${t}`);
  editor.setUnseen(true);
  editor.draw(60000);
  assert.equal(editor.waiting.size, 0);
  assert.ok(editor.opening.playing && editor.opening.t === t && video.paused);
  editor.setUnseen(false);
  assert.equal(editor.draw(100), 2);
  assert.ok(editor.opening.t > t && editor.opening.t < t + 0.2 && !video.paused, `it goes on from ${t}: ${editor.opening.t}`);
});

test('an opening that is started unseen begins when somebody looks', () => {
  const editor = setup(), video = Object.assign(editor.addVideo(true), { readyState: 4 });
  editor.setUnseen(true);
  editor.playOpening();
  assert.equal(editor.waiting.size, 0);
  editor.draw(60000);
  assert.ok(editor.opening.playing && editor.opening.t === 0 && video.paused);
  editor.setUnseen(false);
  editor.draw(100);
  editor.draw(100);
  assert.ok(editor.opening.t > 0 && editor.opening.t < 0.3 && !video.paused, `it begins at ${editor.opening.t}`);
});

test('the videos of an opening are let go when it ends, is stopped or is left while nobody looks', async () => {
  const { setFlagsFromString } = await import('node:v8');
  setFlagsFromString('--expose-gc');
  const collect = vm.runInNewContext('gc');
  for (const end of ['end', 'stop', 'unseen']) {
    const editor = setup();
    const video = new WeakRef(Object.assign(editor.addVideo(true), { readyState: 4 }));
    editor.playOpening();
    for (let i = 0; i < 5; i++) editor.draw(100);
    if (end === 'unseen') editor.setUnseen(true);
    if (end === 'end') editor.draw(20000); else editor.playOpening();
    assert.ok(!editor.opening.playing && editor.waiting.size === (end === 'unseen' ? 0 : 1), end);
    // The stage shows something else now.
    editor.videos.length = 0;
    for (let i = 0; i < 20 && video.deref(); i++) { await new Promise(setImmediate); collect(); }
    assert.equal(video.deref(), undefined, `after ${end} the page still holds a video that is gone`);
    if (end === 'unseen') editor.setUnseen(false);
    editor.draw(16);
  }
});

test('a short look elsewhere never starts a second loop', () => {
  const editor = setup();
  for (let i = 0; i < 5; i++) { editor.setUnseen(true); editor.setUnseen(false); }
  assert.equal(editor.draw(16), 1);
  assert.equal(editor.draw(16), 1);
});

test('videos that went away or were stopped meanwhile stay stopped', () => {
  const editor = setup(), removed = editor.addVideo(false), reduced = editor.addVideo(false);
  editor.setUnseen(true);
  removed.isConnected = false;
  reduced.autoplay = false;
  editor.setUnseen(false);
  assert.ok(removed.paused && reduced.paused);
});
