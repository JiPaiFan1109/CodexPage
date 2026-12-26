import { createHash } from 'node:crypto';
// Build-time only. Stage into a fresh package or recheck an extracted package without writing to it.
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_WORK_JSON_BYTES, validateWork } from '../engine/minecodex/schema.mjs';
import { renderCover, usesIllustration } from './theme-cover-art.mjs';
import { catalogEntries } from '../engine/minecodex/theme-catalog.mjs';

const [mode, source, target] = process.argv.slice(2);
if (!['stage', 'verify'].includes(mode) || !source || !target) throw new Error('Expected stage|verify <source> <target>');
const catalog = 'theme-catalog.json';
const readCatalog = async dir => JSON.parse(await readFile(join(dir, catalog), 'utf8'));
const entries = catalogEntries(await readCatalog(source));
const themes = entries.filter(row => ['bundle', 'download'].includes(row.distribution));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
if (!themes.length) throw new Error('No distributable themes.');

// Downloadable works contribute only their small poster and verified metadata to the installer.
// Derive the lightweight library metadata from these same validated bytes.
const openingTimings = {};
let fortuneTheme;
const folder = join(target, 'themes');
const previews = join(target, 'previews');
const bundled = themes.filter(row => row.distribution === 'bundle');
const remote = themes.filter(row => row.distribution === 'download');
if (mode === 'stage') {
  if (bundled.length) await mkdir(folder);
  if (remote.length) await mkdir(previews);
}
for (const { key, name, distribution, download } of themes) {
  const file = key + '.minecodex';
  const bytes = await readFile(join(source, 'themes', file));
  if (bytes.length > MAX_WORK_JSON_BYTES) throw new Error('Oversized theme: ' + key);
  const { work } = validateWork(JSON.parse(bytes.toString('utf8')));
  if (!work || work.theme.look !== key || work.launch.style !== key || work.meta.name !== name ||
      work.assets.some(a => !a.builtin && !a.data)) throw new Error('Invalid or mismatched theme: ' + key);
  if (key === 'fortune') fortuneTheme = work.theme;
  const layers = work.layers.filter(l => l.visible && l.scenes.includes('launch')).map(({ start, end, kfEase, kf }) =>
    ({ start, end, kfEase, kf }));
  if (layers.length) openingTimings[key] = { duration: work.launch.duration, layers };
  if (distribution === 'download') {
    // Reproduce cloud adoption: only referenced assets, with content-derived
    // local IDs and decoded lengths, and layers that do not tell whose words their
    // names are. Check the exact schema used by preset-library.
    const adopted = structuredClone(work);
    const used = new Set(adopted.layers.map(layer => layer.props.asset));
    const ids = new Map();
    adopted.assets = adopted.assets.filter(a => used.has(a.id));
    for (const asset of adopted.assets) {
      if (!asset.data) continue;
      const bytes = Buffer.from(asset.data.split(',')[1], 'base64');
      delete asset.data;
      const id = 'a' + sha(bytes).slice(0, 16);
      ids.set(asset.id, id);
      asset.id = id;
      asset.size = bytes.length;
    }
    for (const layer of adopted.layers) {
      delete layer.named;
      if (ids.has(layer.props.asset)) layer.props.asset = ids.get(layer.props.asset);
    }
    if (sha(JSON.stringify(validateWork(adopted).work)) !== download.workHash)
      throw new Error('Downloaded workHash differs under the current schema: ' + key);
    const preview = key + '.jpg';
    const poster = await readFile(join(source, 'previews', preview));
    if (sha(bytes) !== download.sourceHash || sha(poster) !== download.posterHash ||
        poster.length > 256 * 1024) throw new Error('The cloud record or preview is out of date: ' + key);
    // A digest establishes integrity, not redistribution rights. Never fall
    // back to a historical preview when a new theme has no review decision.
    const illustrated = usesIllustration(key);
    if (!illustrated && !['gallery-paddock', 'term', 'fortune'].includes(key))
      throw new Error('No reviewed cover for ' + key);
    const cover = illustrated ? renderCover(key) : poster;
    if (cover.length > 256 * 1024) throw new Error('Oversized cover: ' + key);
    const path = join(previews, illustrated ? key + '.png' : preview);
    if (mode === 'stage') await writeFile(path, cover, { flag: 'wx' });
    else if (!cover.equals(await readFile(path))) throw new Error('Packaged preview differs from source: ' + key);
    continue;
  }
  const output = join(folder, file);
  if (mode === 'stage') await writeFile(output, bytes, { flag: 'wx' });
  else if (!bytes.equals(await readFile(output))) throw new Error('Packaged theme differs from source: ' + key);
}
const manifest = { schema: 1, themes, openingTimings, ...(fortuneTheme && { fortuneTheme }) };
if (mode === 'stage') await writeFile(join(target, catalog), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
assert.deepEqual(await readCatalog(target), manifest, 'Packaged theme catalog mismatch');
async function inventory(directory) {
  try { return (await readdir(directory)).sort(); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
assert.deepEqual(await inventory(folder), bundled.map(row => row.key + '.minecodex').sort(), 'Unexpected packaged theme files');
assert.deepEqual(await inventory(previews), remote.map(row => row.key + (usesIllustration(row.key) ? '.png' : '.jpg')).sort(), 'Unexpected packaged previews');
