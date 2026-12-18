import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAnimationQuality } from '../engine/minecodex/animation-quality.mjs';
import { createQualityChannel } from '../engine/minecodex/quality-state.mjs';

function rig(mode = 'auto') {
  const view = { innerWidth: 1368, innerHeight: 872, devicePixelRatio: 2, document: { hidden: false },
    matchMedia: () => ({ matches: false }) };
  const layers = [{ visible: true, type: 'particles', props: { speed: 1 } },
    { visible: true, type: 'sprite', props: { live: true } }];
  const quality = createAnimationQuality(view, { layers }, { mode, revision: 'initial' });
  let now = 0;
  quality.sample(now);
  function run(ms, interval = 16.67) {
    const end = now + ms;
    while (now < end) quality.sample(now += interval);
  }
  return { quality, view, run };
}

test('manual tiers stay locked across slow frames, resize, fast frames and a new preference', () => {
  for (const mode of ['eco', 'balanced', 'fine']) {
    const { quality, view, run } = rig(mode);
    run(60000, 45);
    view.devicePixelRatio = 1;
    run(60000, 8.33);
    assert.equal(quality.level, mode);
    quality.configure({ mode: 'auto' });
    assert.equal(quality.level, 'fine');
    assert.equal(quality.status().reason, 'sampling');
  }
});

test('automatic quality needs three slow samples, tests the result, then recovers with headroom', () => {
  const { quality, run } = rig();
  run(13000, 33.34);
  assert.equal(quality.level, 'fine');
  run(4000, 33.34);
  assert.equal(quality.level, 'balanced');
  run(10500);
  assert.equal(quality.status().reason, 'relief');
  run(46000);
  assert.equal(quality.level, 'fine');
  run(11000);
  assert.equal(quality.status().reason, 'stable');
});

test('unrelated sustained load rolls back, transient stalls and suspended windows do not cause downgrades', () => {
  const { quality, run, view } = rig();
  run(12000, 40);
  quality.interrupt();
  run(6500, 40);
  run(1000, 1000);
  assert.equal(quality.level, 'fine');
  run(27000, 40);
  assert.equal(quality.level, 'fine');
  assert.equal(quality.status().reason, 'retained');
  view.document.hidden = true;
  assert.equal(quality.status().reason, 'hidden');
  view.document.hidden = false;
  view.matchMedia = () => ({ matches: true });
  assert.equal(quality.status().reason, 'reduced');
});

test('manual recheck and a different display invalidate old observations, identical revisions keep progress', () => {
  const { quality, run, view } = rig();
  for (let i = 0; i < 9; i++) {
    run(2000, 33.34);
    quality.configure({ mode: 'auto', revision: 'initial' });
  }
  assert.equal(quality.level, 'balanced');
  quality.configure({ mode: 'auto', revision: 'next' });
  assert.equal(quality.level, 'fine');
  run(16000, 33.34);
  assert.equal(quality.level, 'balanced');
  view.devicePixelRatio = 1;
  run(100);
  assert.equal(quality.level, 'fine');
  for (const hz of [60, 75, 120, 144]) {
    run(25000, 1000 / hz);
    assert.equal(quality.level, 'fine');
  }
});

test('local channel validates preferences, throttles status writes, ignores stale responses and never stores identifiers', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'codexpage-quality-state-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'animation-quality.json');
  const status = path.join(dir, 'animation-quality-status.json');
  let now = 1000;
  const channel = createQualityChannel(dir, () => now);
  const legacy = { mode: 'fine', revision: 'initial' };
  assert.deepEqual(await channel.read(), legacy);
  await writeFile(file, '{');
  assert.deepEqual(await channel.read(), legacy);
  await writeFile(file, JSON.stringify({ schema: 1, mode: 'auto', revision: 'bad' }));
  assert.deepEqual(await channel.read(), legacy);
  const pref = { mode: 'auto', revision: 'a'.repeat(32) };
  await writeFile(file, JSON.stringify({ schema: 1, ...pref, other: true }));
  assert.deepEqual(await channel.read(), pref);
  const report = { ...pref, level: 'balanced', reason: 'relief', id: 'private' };
  await channel.report({ ...report, revision: 'initial' });
  await channel.report({ ...report, level: 'invalid' });
  await assert.rejects(readFile(status), { code: 'ENOENT' });
  await channel.report(report);
  now += 2000;
  await channel.report(report);
  assert.deepEqual(JSON.parse(await readFile(status)), { schema: 1, revision: pref.revision, level: 'balanced', reason: 'relief', at: 1000 });
  now += 12000;
  await channel.report(report);
  assert.equal(JSON.parse(await readFile(status)).at, 1000);
  await channel.report({ ...report, level: 'fine', reason: 'stable' });
  assert.equal(JSON.parse(await readFile(status)).at, now);
});

test('a stable workload cannot oscillate every minute after failed promotions or small resizes', () => {
  const { quality, run, view } = rig();
  const changes = [];
  for (let tick = 0; tick < 6000; tick++) {
    const before = quality.level;
    run(100, before === 'fine' ? 33.34 : 16.67);
    if (quality.level !== before) changes.push(quality.level);
  }
  assert.deepEqual(changes, ['balanced', 'fine', 'balanced', 'fine', 'balanced']);
  for (let i = 0; i < 30; i++) {
    view.innerWidth += i % 2 ? -1 : 1;
    run(250);
    assert.equal(quality.level, 'balanced');
  }
  run(1000000);
  assert.equal(quality.level, 'fine', 'real headroom must eventually allow recovery');
});
