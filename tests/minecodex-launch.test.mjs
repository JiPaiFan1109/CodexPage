import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideLaunch, launchDay } from '../engine/minecodex/launch.mjs';

test('launch policy uses the local calendar and honors reduced motion and daily playback', () => {
  const now = new Date(2026, 10, 13, 0, 5);
  const day = launchDay(now);
  assert.equal(day, '2026-11-13');
  assert.equal(decideLaunch({ when: 'always' }, { now, lastDay: day }), 'play');
  assert.equal(decideLaunch({ when: 'daily' }, { now, lastDay: day }), 'already-played');
  assert.equal(decideLaunch({ when: 'daily' }, { now, lastDay: '2026-11-12' }), 'play');
  assert.equal(decideLaunch({ when: 'never' }, { now }), 'disabled');
  assert.equal(decideLaunch({ when: 'always' }, { now, reducedMotion: true }), 'reduced-motion');
});
