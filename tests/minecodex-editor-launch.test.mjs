import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const documentText = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
const code = documentText.slice(documentText.indexOf('function togglePlay()'),
  documentText.indexOf('function finishLaunchPreview()'));
function setup({video = true} = {}) {
  const frames = [];
  const clip = {currentTime: 1, readyState: 0, isConnected: true, plays: 0,
    async play() { this.plays++; }};
  const S = {playing: false, t: 0, handoff:false};
  let reduced = false, finished = 0;
  const app = vm.createContext({
    W: () => ({layers:[{type:'media'}], launch:{duration: 3}}), S, isLaunchL: () => true,
    draw(){}, setManualMotion(){}, reduceStageMotion: () => reduced,
    finishLaunchPreview() { S.playing=false; finished++; },
    setLaunchT(){}, $: () => ({}), performance:{now: () => 0}, raf: null,
    requestAnimationFrame(fn){ frames.push(fn); return frames.length; },
    stage:{querySelectorAll: selector => video && selector === '.launch video' ? [clip] : []},
  });
  vm.runInContext(code+'\ntogglePlay()', app);
  return { clip, S, get finished(){return finished}, frame: time=>frames.shift()(time), reduce(){reduced=true} };
}

test('editor video previews reset, play, and wait for a first frame without losing opening time', () => {
  const p = setup();
  assert.equal(p.clip.currentTime, 0);
  assert.equal(p.clip.plays, 1);
  p.frame(200); p.frame(1800);
  assert.equal(p.S.t, 0);
  p.clip.readyState=2; p.frame(2100); p.frame(2500);
  assert.equal(p.S.t, 0.4);
  p.frame(5100);
  assert.equal(p.finished, 1);
});

test('a missing clip cannot keep the editor waiting indefinitely', () => {
  const p = setup();
  p.frame(510); p.frame(2510); p.frame(5520);
  assert.equal(p.finished, 1);
});

test('motion preferences and cancellation end a cold start, while image previews start at once', () => {
  const a = setup();
  a.reduce(); a.frame(10);
  assert.equal(a.finished, 1);
  const b = setup();
  b.S.playing=false; b.frame(10);
  assert.equal(b.S.t, 0);
  assert.equal(b.finished, 0);
  const still = setup({video:false});
  still.frame(300);
  assert.equal(still.S.t, 0.3);
});
