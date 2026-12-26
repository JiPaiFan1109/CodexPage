import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readCatalog } from '../engine/minecodex/theme-catalog.mjs';

const script = fileURLToPath(new URL('../scripts/release-themes.mjs', import.meta.url));
const source = fileURLToPath(new URL('../engine/minecodex/', import.meta.url));
const run = (mode, input, target) => promisify(execFile)(process.execPath, [script, mode, input, target], { windowsHide: true });
async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'minecodex release-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

test('recompute all 13 downloaded work hashes, stage only previews and detect changed contents, unexpected full themes and manifest drift', async t => {
  const out = await scratch(t);
  const expected = (await readCatalog()).filter(row => row.distribution === 'download');
  await run('stage', source, out);
  await run('verify', source, out);
  const catalog = join(out, 'theme-catalog.json');
  const { themes, openingTimings } = JSON.parse(await readFile(catalog, 'utf8'));
  assert.deepEqual(themes, expected);
  assert.equal(themes.length, 13);
  for (const { key } of expected) {
    const original = JSON.parse(await readFile(join(source, 'themes', key + '.minecodex'), 'utf8'));
    const timeline = original.layers.filter(l => l.visible && l.scenes.includes('launch'));
    if (!timeline.length) continue;
    assert.equal(openingTimings[key].duration, original.launch.duration);
    assert.deepEqual(openingTimings[key].layers, timeline.map(({ start, end, kfEase, kf }) =>
      ({ start, end, kfEase, kf })));
  }
  assert.doesNotMatch(JSON.stringify(openingTimings), /data:|"asset"|"name"|"text"|"props"/);
  const folder = join(out, 'previews');
  const files = await readdir(folder);
  const jpg = ['fortune.jpg', 'gallery-paddock.jpg', 'term.jpg'];
  assert.deepEqual(files.filter(file => file.endsWith('.jpg')).sort(), jpg);
  assert.equal(files.length, 13);
  const art = new Set();
  for (const { key } of expected.filter(row => !jpg.includes(row.key + '.jpg'))) {
    const raw = await readFile(join(source, 'previews', key + '.jpg'));
    const cover = await readFile(join(folder, key + '.png'));
    assert.equal(cover.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(cover.readUInt32BE(16), 672);
    assert.equal(cover.readUInt32BE(20), 394);
    assert.ok(cover.length < 256 * 1024 && !cover.includes(raw));
    art.add(cover.toString('base64'));
  }
  assert.equal(art.size, 10, 'Every illustrated cover should be distinct');
  assert.ok(!(await readdir(out)).includes('themes'));
  const file = join(folder, 'bit.png');
  const original = await readFile(file);
  await writeFile(file, Buffer.concat([original, Buffer.from(' ')]));
  await assert.rejects(run('verify', source, out), /differs from source/);
  await writeFile(file, original);
  await mkdir(join(out, 'themes'));
  const extra = join(out,'themes', 'stray.minecodex');
  await writeFile(extra, '{}');
  await assert.rejects(run('verify', source, out), /Unexpected packaged theme files/);
  await rm(extra);
  await writeFile(catalog, JSON.stringify({ schema: 1, themes: expected.slice(1) }));
  await assert.rejects(run('verify', source, out), /catalog mismatch/);
});

test('the hash of a theme does not depend on whose words its layers say their names are', async t => {
  const input = await scratch(t), out = await scratch(t);
  for (const folder of ['themes', 'previews']) await mkdir(join(input, folder));
  const row = (await readCatalog()).find(({ key }) => key === 'fortune');
  const work = JSON.parse(await readFile(join(source, 'themes', 'fortune.minecodex'), 'utf8'));
  work.layers.forEach((layer, i) => { layer.named = i % 2 ? 'user' : 'file'; });
  const bytes = Buffer.from(JSON.stringify(work));
  const sourceHash = createHash('sha256').update(bytes).digest('hex');
  await writeFile(join(input, 'themes', 'fortune.minecodex'), bytes);
  await copyFile(join(source, 'previews', 'fortune.jpg'), join(input, 'previews', 'fortune.jpg'));
  await writeFile(join(input, 'theme-catalog.json'), JSON.stringify({ schema: 1, themes: [{ ...row, download: { ...row.download, sourceHash } }] }));
  await run('stage', input, out);
  assert.deepEqual(await readdir(join(out, 'previews')), ['fortune.jpg']);
});

test('reject accidental release of local artwork and packages with the wrong identity', async t => {
  const dir = await scratch(t);
  const input = join(dir, '源目录');
  await mkdir(join(input, 'themes'), { recursive: true });
  const row = { key: 'bit', name: '样例', distribution: 'bundle' };
  async function reject(entry, work, reason) {
    const out = await mkdtemp(join(dir, '包-'));
    await writeFile(join(input, 'theme-catalog.json'), JSON.stringify({ schema: 1, themes: [entry] }));
    if (work) await writeFile(join(input, 'themes', entry.key + '.minecodex'), JSON.stringify(work));
    await assert.rejects(run('stage', input, out), reason);
    assert.ok(!(await readdir(out)).includes('theme-catalog.json'));
  }
  await reject({ ...row, distribution: 'local' }, null, /No distributable themes/);
  await reject({ ...row, distribution: 'invalid' }, null, /Invalid or duplicate theme entry/);
  const sample = { v: 1, meta: { name: row.name }, theme: { look: row.key }, launch: { style: row.key }, layers: [] };
  for (const wrong of [{ theme: { look: 'term' } }, { launch: { style: 'fortune' } }, { meta: { name: '另一套' } }]) {
    await reject(row, { ...sample, ...wrong }, /Invalid or mismatched theme/);
  }
});
