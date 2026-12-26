// Only the manifest and card images ship in the app. A download produces a pristine
// template for the chooser and a separate, editable work in the user's library.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateWork } from './schema.mjs';
import { createCloudClient, downloadWork, isCloudCode, readCloudConfig } from './cloud-share.mjs';
import sendArtwork from './send-marks.cjs';
import summary from './work-summary.cjs';
import { withoutThemeParticles } from './theme-particles.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = text => typeof text === 'string' && /^[a-f0-9]{64}$/.test(text);
const folder = root => join(root, 'minecodex', 'presets');
export const presetId = key => sha('CodexPage:preset:' + key).slice(0, 32);
const indexFile = (root, row) => join(folder(root), presetId(row.key) + '.json');
const fail = message => Object.assign(new Error(message), {code:'adoption-error'});

export function cardForWork(work, refs) {
  const style = work.launch.style === 'theme' ? work.theme.look : work.launch.style;
  const { level } = summary.describe(work, refs.openingTimings?.[style], refs.fortuneTheme);
  const layer = work.layers.find(l => l.visible && l.type === 'sendButton');
  const mark = layer && sendArtwork.get(layer.props.icon);
  return { complexity: level, sendStyle: mark?.name ?? (layer ? '自定义' : ''),
    ...(mark && { sendPath: mark.d, sendFill: mark.color2, sendInk: mark.color }) };
}

export function isDownload(row) {
  const d = row?.download;
  return row?.distribution === 'download' && !!d && isCloudCode(d.code) &&
    Number.isSafeInteger(d.bytes) && d.bytes > 0 && d.bytes <= 100 * 1024 * 1024 &&
    [d.workHash, d.sourceHash, d.posterHash].every(digest);
}

// Preserve the relative order of the 13 starter slots, including after a rename or edit.
// Personal creations and works received by code remain easy to find at the top.
export function libraryRows(rows, entries) {
  const work = new Map(rows.map(row => [row.id, row]));
  const cards = [];
  for (const entry of entries.filter(isDownload)) {
    const id = presetId(entry.key);
    const existing = work.get(id);
    work.delete(id);
    const common = { id, presetKey: entry.key };
    if (existing) cards.push({ ...common, ...existing });
    else cards.push({ ...common, name: entry.label ?? entry.name, remote: true, bytes: entry.download.bytes });
  }
  return [...work.values(), ...cards];
}

function validatePreset(entry, input) {
  const { work, ok } = validateWork(input);
  // The hash covers the theme as it was made. Sharing adds to the layers whose words their names are.
  if (ok) for (const layer of work.layers) delete layer.named;
  if (!ok || work.theme.look !== entry.key || work.launch.style !== entry.key ||
      work.meta.name !== entry.name || sha(JSON.stringify(work)) !== entry.download.workHash) {
    throw fail('主题文件与原作不一致，请重新下载。');
  }
  return work;
}

export async function loadPreset(root, entry, assets) {
  try {
    const file = indexFile(root, entry);
    if ((await stat(file)).size > 1024 * 1024) return null;
    const work = validatePreset(entry, JSON.parse(await readFile(file, 'utf8')));
    const ids = work.assets.filter(a => !a.builtin).map(a => a.id);
    const local = await assets.resolve(ids);
    return ids.every(id => local[id]) ? withoutThemeParticles(work) : null;
  } catch { return null; }
}

// The names of the pictures in downloaded themes were published with them, unlike the names of the user's own files.
export async function presetAssetNames(root, entries, assets) {
  const works = await Promise.all(entries.filter(isDownload).map(entry => loadPreset(root, entry, assets)));
  const names = new Set(works.flatMap(work => work?.assets ?? []).map(asset => `${asset.id} ${asset.name}`));
  for (const work of works) for (const layer of work?.layers ?? []) {
    if (layer.type === 'media' || layer.type === 'sprite') names.add('layer ' + layer.name);
  }
  return names;
}

export async function removePresetIndex(root, id, entries) {
  const entry = entries.find(row => isDownload(row) && presetId(row.key) === id);
  // Media can be shared between several templates and the user's own works.
  if (entry) await rm(indexFile(root, entry), { force: true }).catch(() => {});
}

export async function installPreset({ root, key, entries, assets, store, onProgress, client }) {
  const row = entries.find(e => e.key === key && isDownload(e));
  if (!row) throw fail('这个主题不在当前版本的下载列表中。');
  const id = presetId(key);
  let work = await loadPreset(root, row, assets);
  if (!work) {
    const source = client ?? createCloudClient({ urls: (await readCloudConfig(root)).urls });
    const reply = await downloadWork({ client: source, code: row.download.code, store: assets, onProgress });
    if (reply.bytes !== row.download.bytes) throw fail('下载不完整，请重试。');
    work = validatePreset(row, reply.work);
    const file = indexFile(root, row);
    const temp = file + '.' + randomUUID() + '.tmp';
    await mkdir(folder(root), { recursive: true });
    try {
      await writeFile(temp, JSON.stringify(work), { flag: 'wx', mode: 0o600 });
      await rename(temp, file);
    } finally { await rm(temp, { force: true }).catch(() => {}); }
    // The file keeps what was published. Its hash is checked again on every start.
    withoutThemeParticles(work);
  } else {
    // With everything here already, only the short step of saving is left. Like after a download, it cannot be stopped.
    onProgress?.({ stage: 'download', done: 0, total: 0 });
  }
  // A repeated click never overwrites a previously edited copy.
  if (!(await store.load(id).catch(() => null))) {
    const copy = structuredClone(work);
    if (row.label) copy.meta.name = row.label;
    try { await store.create(copy, id); }
    catch (error) { if (!(await store.load(id).catch(() => null))) throw error; }
  }
  return { id, key, name: row.label ?? row.name, group: row.group, work };
}
