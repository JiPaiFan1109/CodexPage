import { isDownload, loadPreset } from './preset-library.mjs';
import { MAX_WORK_JSON_BYTES, validateWork } from './schema.mjs';
import { withoutThemeParticles } from './theme-particles.mjs';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Source packs are opt-in for authoring and the isolated full-catalog fixture.
// Normal launches resolve official works through the download index only, even
// when run from a checkout or upgraded over a directory containing older packs.
export const SOURCE_THEMES = fileURLToPath(new URL('./themes/', import.meta.url));
export function catalogEntries(catalog) {
  if (catalog?.schema !== 1 || !Array.isArray(catalog.themes)) throw new Error('Invalid theme catalog');
  const keys = new Set();
  for (const row of catalog.themes) {
    if (!row || typeof row.key !== 'string' || !/^(?:gallery-[a-z]{3,15}|[a-z]{3,15})$/.test(row.key) || keys.has(row.key)
      || typeof row.name !== 'string' || !row.name.trim() || !['bundle', 'local', 'download'].includes(row.distribution) ||
      (row.distribution === 'download' && !isDownload(row))) {
      throw new Error('Invalid or duplicate theme entry');
    }
    keys.add(row.key);
  }
  return catalog.themes;
}

async function manifest() {
  const data = JSON.parse(await readFile(new URL('./theme-catalog.json', import.meta.url), 'utf8'));
  return { entries: catalogEntries(data), openingTimings: data.openingTimings ?? {}, fortuneTheme: data.fortuneTheme };
}

// Keep the index small so listing works doesn't have to re-import their video assets.
export async function readReferences() {
  return manifest().catch(() => ({ openingTimings: {} }));
}

export async function readCatalog() {
  return (await manifest()).entries;
}

const MAX_LOCAL_THEMES = 6;

async function themeFiles(folder) {
  try {
    return (await readdir(folder, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.minecodex$/i.test(entry.name)).map(entry => entry.name).sort();
  } catch { return []; }
}

async function readTheme(file, assets, entry) {
  if ((await stat(file)).size > MAX_WORK_JSON_BYTES) return null;
  const result = validateWork(JSON.parse(await readFile(file, 'utf8')));
  if (!result.ok) return null;
  const { work } = result;
  if (entry && work.assets.some(a=>!a.builtin && !a.data)) return null;
  if (entry && (work.theme.look !== entry.key || work.launch.style !== entry.key || work.meta.name !== entry.name)) return null;
  // Once it is used, all layers of it count as the theme's. Pictures that somebody added to it are named after their
  // files. In a theme of the user's own the others can be as well.
  for (const layer of work.layers) if (layer.type === 'media' && (layer.part === 'mine' || !entry)) layer.named ??= 'file';
  const replacements = new Map();
  const kept = [];
  for (const asset of work.assets) {
    if (!asset.data) { kept.push(asset); continue; }
    const { data, ...metadata } = asset;
    const stored = await assets.importEmbedded(data, asset.name);
    replacements.set(asset.id, stored.id);
    kept.push({ ...metadata, id: stored.id, size: stored.size });
  }
  work.assets = kept;
  for (const layer of work.layers) {
    if (replacements.has(layer.props.asset)) layer.props.asset = replacements.get(layer.props.asset);
  }
  return withoutThemeParticles(work);
}

export async function loadThemes(root, assets, directory) {
  return (await loadEditorCatalog(root, assets, directory)).themes;
}

export async function loadEditorCatalog(root, assets, directory) {
  const { entries, openingTimings } = await manifest().catch(() => ({ entries: [], openingTimings: {} }));
  const themes = [];
  const sourcePacks = directory !== undefined;
  const downloads = sourcePacks ? [] : entries.filter(isDownload).map(({ key, name, label, group }) =>
    ({ key, name: label ?? name, group }));
  for (const entry of entries) {
    const { key, group } = entry;
    try {
      const work = isDownload(entry) && !sourcePacks
        ? await loadPreset(root, entry, assets)
        : await readTheme(join(directory ?? SOURCE_THEMES, key + '.minecodex'), assets, entry);
      if (work) themes.push({ key, group, name: entry.label ?? work.meta.name, work });
    } catch { /* A damaged theme file is skipped; the others still load. */ }
  }
  for (const name of (await themeFiles(join(root, 'minecodex', 'themes'))).slice(0, MAX_LOCAL_THEMES)) {
    try {
      const work = await readTheme(join(root, 'minecodex', 'themes', name), assets);
      // A local copy of a bundled theme is shown once.
      if (!work || themes.some(theme => theme.name === work.meta.name)) continue;
      const key = `local-${createHash('sha256').update(name.normalize('NFC')).digest('hex').slice(0, 12)}`;
      themes.push({ key, name: work.meta.name, work });
    } catch { /* A damaged theme file is skipped; the others still load. */ }
  }
  return { themes, openingTimings, downloads };
}
