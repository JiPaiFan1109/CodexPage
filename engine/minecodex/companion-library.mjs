// Companion metadata is local to a state root. Only the selected image and
// its playback settings enter a work. Reuse the normal, content-addressed
// media store, so installing a theme or importing a file never copies a pack.
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import sheet from './buddy-sheet.cjs';

const folder = root => join(root, 'minecodex', 'companions');
const idPattern = /^a[a-f0-9]{16}$/;
const fail = (code, message) => Object.assign(new Error(message), { code });
const clean = s => String(s || '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80) || '小玩偶';
const standard = {cols:8,rows:9,frames:6,fps:8,rowIdle:0,rowThinking:7,rowDone:3,rowError:5,face:false,pixel:false};
const label = name => clean(name.replace(/\.png$/i, ''));

function inflate(data, size) {
  try {
    const { buffer, engine } = inflateSync(data, { maxOutputLength: size, info: true });
    if (buffer.length === size && engine.bytesWritten === data.length) return buffer;
  } catch { /* Report a stable, localized message for invalid deflate streams. */ }
  throw new Error('PNG 图像数据不完整或无法解压。请重新导出。');
}

async function readSelection(path) {
  if (!path) throw fail('cancelled', '已取消选择精灵图。');
  if (extname(path).toLowerCase() !== '.png' || !(await lstat(path)).isFile()) {
    throw fail('invalid', '请选择一张透明 PNG 精灵图。');
  }
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size < 1 || size > sheet.maxBytes) throw fail('too-large', '精灵图为空或超过 128 MiB。');
    const bytes = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== size) throw fail('io-failed', '读取期间文件发生变化，请重新选择。');
    return bytes.subarray(0, size);
  } finally { await file.close(); }
}

export async function importCompanion(root, assets, path) {
  const bytes = await readSelection(path);
  const report = await sheet.check(bytes, inflate);
  if (!report.ok) return { report };
  // Store exactly the bytes we checked. The original can change after selection.
  const hash = createHash('sha256').update(bytes).digest('hex');
  const stored = await assets.importChunks([bytes], 'image/png', label(basename(path)), hash, bytes.length);
  const { url, ...meta } = stored;
  const asset = { ...meta, w:sheet.width, h:sheet.height, anim:false };
  const dir = folder(root);
  await mkdir(dir, {recursive:true});
  if (!(await lstat(dir)).isDirectory()) throw fail('io-failed', '小玩偶目录不可用。');
  const file = join(dir, asset.id + '.json');
  const temp = join(dir, randomUUID() + '.tmp');
  // Layers of older works can still carry the name that the same picture had before.
  const known = (await readImports(root).catch(() => [])).find(row => row.id === asset.id)?.names ?? [];
  const names = [...new Set([asset.name, ...known])].slice(0, 5);
  try {
    await writeFile(temp, JSON.stringify({v:1, hash, name:asset.name, names, size:asset.size}), {flag:'wx',mode:0o600});
    await rename(temp, file);
  } finally { await rm(temp, {force:true}).catch(()=>{}); }
  return { asset, props:standard, url, report };
}

async function readImports(root) {
  const dir = folder(root);
  if (!(await lstat(dir).catch(()=>null))?.isDirectory()) return [];
  const found = [];
  for (const file of await readdir(dir, {withFileTypes:true})) {
    const id = file.name.slice(0,-5);
    if (!file.isFile() || !file.name.endsWith('.json') || !idPattern.test(id)) continue;
    try {
      const path = join(dir,file.name);
      const meta = await lstat(path);
      if (!meta.isFile() || meta.size > 8192) continue;
      const row = JSON.parse(await readFile(path,'utf8'));
      if (row?.v !== 1 || typeof row.name !== 'string' || !/^[a-f0-9]{64}$/.test(row.hash) ||
          'a' + row.hash.slice(0,16) !== id || !Number.isSafeInteger(row.size) || row.size < 1 || row.size > sheet.maxBytes) continue;
      const name = clean(row.name);
      const names = Array.isArray(row.names) ? row.names.filter(item => typeof item === 'string').map(clean) : [];
      found.push({ id, name, names:[...new Set([name, ...names])], hash:row.hash, size:row.size, t:meta.mtimeMs });
    } catch { /* A missing or unreadable entry does not hide the rest. */ }
  }
  return found.sort((a,b)=>b.t-a.t || a.id.localeCompare(b.id));
}

// Companions are named after their files, without the extension that would give such a name away.
export const companionNames = async root => (await readImports(root).catch(() => [])).flatMap(row => row.names);

// Also recover companions used in old saved works and works received by code.
// Never use unrelated media, opening-only figures, or arbitrary disk files.
export async function listCompanions(root, assets, store) {
  const [imports, rows] = await Promise.all([
    readImports(root).catch(()=>[]),
    store.list(work => {
      const map = new Map(work.assets.map(a=>[a.id,a]));
      const sprites = [];
      for (const layer of work.layers) {
        if (layer.type !== 'sprite' || !layer.scenes.some(scene=>scene==='home'||scene==='chat')) continue;
        const { asset:id, live, ...props } = layer.props;
        const asset = map.get(id);
        if (!asset || asset.builtin || asset.data || asset.kind !== 'image' || asset.anim || !idPattern.test(id)) continue;
        sprites.push({asset,props});
      }
      return {sprites};
    }).catch(()=>[])
  ]);
  const candidates = new Map();
  for (const item of imports) {
    candidates.set(item.id, {asset:{id:item.id,name:item.name,kind:'image',anim:false,
      w:sheet.width,h:sheet.height,size:item.size},props:standard,hash:item.hash});
  }
  for (const {sprites} of rows) for (const item of sprites ?? []) {
    if (!candidates.has(item.asset.id)) candidates.set(item.asset.id,item);
  }
  if (!candidates.size) return [];
  const media = await assets.describe([...candidates.keys()]);
  const result = [];
  for (const [id,{asset,props,hash}] of candidates) {
    const local = media.get(id);
    if (!local?.type.startsWith('image/') || !local.size || local.size > sheet.maxBytes) continue;
    if (hash && (local.sha256 !== hash || local.size !== asset.size || local.type !== 'image/png')) continue;
    // Only indexed imports are guaranteed to outlive the work that used
    // them. A picture discovered in an old work may be its only reference.
    result.push({asset:{...asset,size:local.size},props,...(hash && {registered:true})});
  }
  return result;
}
