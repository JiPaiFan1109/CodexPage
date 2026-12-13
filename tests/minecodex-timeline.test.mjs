import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleTrack } from '../engine/minecodex/timeline.mjs';

const track = Object.freeze([{ t: 0, v: 0 }, { t: 1, v: 10 }, { t: 4, v: 16 }].map(Object.freeze));

test('samples normalized keyframes at boundaries and between adjacent frames', () => {
  assert.equal(sampleTrack(track, -1), 0);
  assert.equal(sampleTrack(track, 4), 16);
  assert.equal(sampleTrack(track, Infinity), 0);
  assert.equal(sampleTrack(track, 2, 'linear'), 12);
  assert.equal(sampleTrack(track, 1, 'step'), 10);
  assert.equal(sampleTrack(track, .999, 'step'), 0);
  assert.equal(sampleTrack(track, 1.001, 'step'), 10);
  assert.equal(sampleTrack([], 1), undefined);
});

test('matches the preview smooth and back curves with a safe fallback', () => {
  assert.equal(sampleTrack(track, .25, 'smooth'), 1.5625);
  assert.equal(sampleTrack(track, .25, '__proto__'), 1.5625);
  assert.ok(sampleTrack(track, .75, 'back') > 10);
});
