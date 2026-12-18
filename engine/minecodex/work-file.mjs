import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, open, rm } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { MAX_INLINE_ASSET, MAX_INLINE_WORK, MAX_WORK_JSON_BYTES, validateWork } from './schema.mjs';

const importError = message => Object.assign(new Error(message), { code: 'invalid-work-file' });

export async function exportWorkFile(path, id, store, assets) {
  if (!isAbsolute(path) || extname(path).toLowerCase() !== '.minecodex') throw new TypeError('请选择 .minecodex 导出文件。');
  const { work } = await store.load(id);
  const referenced = new Set(work.layers.map(layer => layer.props.asset));
  let remaining = MAX_INLINE_WORK;
  for (const asset of work.assets) {
    if (!referenced.has(asset.id) || asset.builtin) continue;
    const media = asset.data ? { size: asset.size, data: asset.data } :
      await assets.readEmbedded(asset.id, Math.min(remaining, MAX_INLINE_ASSET));
    remaining -= media.size;
    if (remaining < 0) throw new RangeError('引用素材总量超出作品文件的内嵌大小限制。');
    Object.assign(asset, media);
  }
  const json = JSON.stringify(work);
  if (Buffer.byteLength(json) > MAX_WORK_JSON_BYTES) throw new RangeError('作品文件超出大小限制。');
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(json, 'utf8');
      await file.sync();
    } finally { await file.close(); }
    try { await link(temporary, path); }
    catch (error) {
      if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM'].includes(error.code)) throw error;
      if (await lstat(path).catch(() => null)) throw Object.assign(error, { code: 'EEXIST' });
      throw Object.assign(new Error('无法在此位置安全创建作品文件，请尝试本地 NTFS 文件夹。'), { code: 'io-failed' });
    }
  } finally { await rm(temporary, { force: true }).catch(() => {}); }
}

export async function importWorkFile(path, store, assets, { expectedSha256 } = {}) {
  const extension = extname(path).toLowerCase();
  if (!isAbsolute(path) || !['.minecodex', '.json'].includes(extension) || !(await lstat(path)).isFile()) {
    throw importError('请选择 .minecodex 或 .json 作品文件。');
  }
  const handle = await open(path, 'r');
  let input;
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) throw importError('请选择 .minecodex 或 .json 作品文件。');
    const { size } = metadata;
    if (size < 1 || size > MAX_WORK_JSON_BYTES) throw importError('作品文件为空或超出大小限制。');
    const bytes = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== size) throw importError('读取时作品文件发生变化。');
    const contents = bytes.subarray(0, offset);
    if (expectedSha256 !== undefined && createHash('sha256').update(contents).digest('hex') !== expectedSha256) {
      throw importError('作品文件与已核对的 SHA-256 不一致。');
    }
    try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(contents)); }
    catch { throw importError('作品文件损坏，无法解析。'); }
  } finally { await handle.close(); }
  const result = validateWork(input);
  if (!result.ok) throw importError('作品格式或版本无效。');
  const { work } = result;
  const referenced = new Set(work.layers.map(layer => layer.props.asset));
  for (const asset of work.assets) {
    if (referenced.has(asset.id) && !asset.data && !asset.builtin) {
      throw importError('作品引用的内嵌素材缺失，或未通过格式和大小校验。');
    }
  }
  const replacements = new Map();
  const local = new Map();
  for (const item of work.assets) {
    if (!item.data) {
      if (!local.has(item.id)) local.set(item.id, item);
      continue;
    }
    const { data, ...metadata } = item;
    const imported = await assets.importEmbedded(data, item.name);
    replacements.set(item.id, imported.id);
    local.set(imported.id, { ...metadata, id: imported.id, size: imported.size });
  }
  work.assets = [...local.values()];
  for (const layer of work.layers) {
    const replacement = replacements.get(layer.props.asset);
    if (replacement) layer.props.asset = replacement;
  }
  work.meta.remixOf ??= { name: work.meta.name, author: work.meta.author };
  work.meta.license = 'remix';
  const created = await store.create(work);
  return result.todoAdjusted ? { ...created, todoAdjusted: true } : created;
}
