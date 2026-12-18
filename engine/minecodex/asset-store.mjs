import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { link, lstat, mkdir, open, readdir, rename, rm } from 'node:fs/promises';
import { basename, extname, isAbsolute, join } from 'node:path';

const MAX_BYTES = 128 * 1024 * 1024;
const filePattern = /^[a-f0-9]{64}\.(?:png|jpg|gif|webp|avif|mp4|webm)$/;
const assetId = name => `a${name.slice(0, 16)}`;
const assetUrl = name => `https://media.minecodex.test/${name}`;
const formats = {
  '.png': ['image', 'png', b => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))],
  '.jpg': ['image', 'jpg', b => b.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))],
  '.gif': ['image', 'gif', b => /^(GIF87a|GIF89a)$/.test(b.toString('ascii', 0, 6))],
  '.webp': ['image', 'webp', b => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'],
  '.avif': ['image', 'avif', b => b.toString('ascii', 4, 8) === 'ftyp' && /^avi[fs]$/.test(b.toString('ascii', 8, 12))],
  '.mp4': ['video', 'mp4', b => b.toString('ascii', 4, 8) === 'ftyp'],
  '.webm': ['video', 'webm', b => b.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))],
};
formats['.jpeg'] = formats['.jpg'];
const error = (code, message) => Object.assign(new Error(message), { code });

async function hasExpectedContent(path, size, expectedHash, valid) {
  const metadata = await lstat(path);
  if (!metadata.isFile()) throw error('io-failed', '已有素材路径无效。');
  if (metadata.size !== size) return false;
  const hash = createHash('sha256');
  let total = 0;
  for await (const chunk of createReadStream(path)) {
    if (!total && valid && !valid(chunk)) return false;
    total += chunk.length;
    if (total > size) return false;
    hash.update(chunk);
  }
  return total === size && hash.digest('hex') === expectedHash;
}

export function createAssetStore(root) {
  if (!isAbsolute(root)) throw new TypeError('Expected an absolute state directory');
  const directory = join(root, 'minecodex', 'assets');
  async function prepare() {
    for (const path of [root, join(root, 'minecodex'), directory]) {
      await mkdir(path).catch(reason => { if (reason.code !== 'EEXIST') throw reason; });
      if (!(await lstat(path)).isDirectory()) throw error('io-failed', '素材目录无效。');
    }
  }
  async function findAssets(ids) {
    await prepare();
    const wanted = new Set(ids);
    const entries = await readdir(directory, { withFileTypes: true });
    return new Map(entries.filter(entry => entry.isFile() && filePattern.test(entry.name) && wanted.has(assetId(entry.name)))
      .map(({ name }) => [assetId(name), name]));
  }
  async function resolve(ids) {
    return Object.fromEntries([...await findAssets(ids)].map(([id, name]) => [id, assetUrl(name)]));
  }
  async function readEmbedded(id, maxBytes) {
    const name = (await findAssets([id])).get(id);
    if (!name) throw error('missing-asset', '有引用素材缺失，无法导出完整作品。');
    const { bytes, type } = await readVerified(name, maxBytes);
    return { size: bytes.length, data: `data:${type};base64,${bytes.toString('base64')}` };
  }
  async function readVerified(name, maxBytes) {
    const path = join(directory, name);
    if (!(await lstat(path)).isFile()) throw error('missing-asset', '有引用素材缺失，无法导出完整作品。');
    const file = await open(path, 'r');
    try {
      const metadata = await file.stat();
      if (!metadata.isFile()) throw error('io-failed', '引用素材路径无效。');
      const { size } = metadata;
      if (size < 1 || size > maxBytes) throw error('too-large', '引用素材超出大小限制。');
      const buffer = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      const bytes = buffer.subarray(0, offset);
      const extension = extname(name);
      const [kind, , valid] = formats[extension];
      const subtype = extension === '.jpg' ? 'jpeg' : extension.slice(1);
      if (offset !== size || !valid(bytes) || createHash('sha256').update(bytes).digest('hex') !== name.slice(0, 64)) {
        throw error('validation-failed', '有引用素材校验失败，请重新导入。');
      }
      return { bytes, type: `${kind}/${subtype}` };
    } finally { await file.close(); }
  }
  async function prepareRuntimeAssets(references) {
    const wanted = new Map(references.filter(asset => !asset.builtin && !asset.data).map(({ id, kind }) => [id, kind]));
    if (!wanted.size) return async () => null;
    const entries = await findAssets(wanted.keys());
    return async id => {
      const name = entries.get(id);
      if (!name) return null;
      const [kind] = formats[extname(name)];
      if (kind !== wanted.get(id)) throw error('validation-failed', '素材类型与作品记录不一致。');
      return readVerified(name, MAX_BYTES);
    };
  }
  async function importFile(path, kinds, expectedHash) {
    const format = formats[extname(path).toLowerCase()];
    if (!format || !kinds.includes(format[0]) || !(await lstat(path)).isFile()) throw error('invalid', '请选择支持的图片或视频。');
    return importStream(createReadStream(path), format, basename(path), expectedHash);
  }
  // Local originals, embedded art and downloaded themes share the same content-addressed files.
  async function verifiedCopy(format, label, size, digest) {
    const [kind, extension, valid] = format;
    const filename = digest + '.' + extension;
    const id = assetId(filename);
    const found = await resolve([id]);
    if (found[id] !== assetUrl(filename)) return null;
    try {
      if (!await hasExpectedContent(join(directory, filename), size, digest, valid)) return null;
    } catch (reason) {
      if (reason.code === 'ENOENT') return null;
      throw reason;
    }
    return { id, name: label.slice(0, 80), kind, size, url: found[id] };
  }
  async function importEmbedded(data, name) {
    const media = /^data:(image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm));base64,/.exec(data);
    if (!media) throw error('invalid', '内嵌素材的格式暂不支持。');
    const extension = media[1].split('/')[1];
    const format = formats[`.${extension}`];
    const bytes = Buffer.from(data.slice(media[0].length), 'base64');
    // Embedded theme images are revisited on each editor open. Reuse a verified
    // cache hit without a temporary file, fsync, or link for every picture.
    if (!format[2](bytes)) throw error('validation-failed', '素材文件格式无效。');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const hit = await verifiedCopy(format, name, bytes.length, digest);
    if (hit) return hit;
    return importStream([bytes], format, name);
  }
  // Cloud sharing: the full hash, size and type of stored files, read back in parts for upload.
  async function describe(ids) {
    const found = new Map();
    for (const [id, name] of await findAssets(ids)) {
      const path = join(directory, name);
      const metadata = await lstat(path);
      if (!metadata.isFile()) continue;
      const extension = extname(name);
      const [kind] = formats[extension];
      const subtype = extension === '.jpg' ? 'jpeg' : extension.slice(1);
      found.set(id, { id, name, sha256: name.slice(0, 64), size: metadata.size, type: `${kind}/${subtype}` });
    }
    return found;
  }
  async function readPart(name, offset, length) {
    if (!filePattern.test(name)) throw error('invalid', '素材名称无效。');
    const file = await open(join(directory, name), 'r');
    try {
      const buffer = Buffer.alloc(length);
      let read = 0;
      while (read < length) {
        const { bytesRead } = await file.read(buffer, read, length - read, offset + read);
        if (!bytesRead) break;
        read += bytesRead;
      }
      if (read !== length) throw error('validation-failed', '素材文件在上传时发生了变化。');
      return buffer;
    } finally { await file.close(); }
  }
  // Downloaded files are kept only when their SHA-256 matches the one the share promised.
  async function importChunks(chunks, type, label, expectedHash, expectedSize) {
    const media = /^(image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm))$/.exec(type ?? '');
    if (!media || !/^[a-f0-9]{64}$/.test(expectedHash ?? '')) throw error('invalid', '素材格式暂不支持。');
    const format = formats[`.${type.split('/')[1]}`];
    // The network iterator stays lazy until the entire local file has been checked.
    if (Number.isSafeInteger(expectedSize) && expectedSize > 0 && expectedSize <= MAX_BYTES) {
      const hit = await verifiedCopy(format, label, expectedSize, expectedHash);
      if (hit) return hit;
    }
    return importStream(chunks, format, label, expectedHash);
  }
  async function importStream(chunks, format, label, expectedHash) {
    await prepare();
    const [kind, extension, valid] = format;
    const temporary = join(directory, `${randomUUID()}.tmp`);
    try {
      const file = await open(temporary, 'wx', 0o600);
      const hash = createHash('sha256');
      let size = 0;
      try {
        for await (const chunk of chunks) {
          if (size === 0 && !valid(chunk)) throw error('validation-failed', '素材文件格式无效。');
          size += chunk.length;
          if (size > MAX_BYTES) throw error('too-large', '素材超过 128 MiB。');
          hash.update(chunk);
          await file.writeFile(chunk);
        }
        if (!size) throw error('validation-failed', '素材文件为空。');
        await file.sync();
      } finally { await file.close(); }
      const digest = hash.digest('hex');
      if (expectedHash && digest !== expectedHash) throw error('validation-failed', '下载的素材校验失败。');
      const name = `${digest}.${extension}`;
      const existing = await resolve([assetId(name)]);
      if (existing[assetId(name)] && existing[assetId(name)] !== assetUrl(name)) throw error('conflict', '素材编号冲突。');
      const destination = join(directory, name);
      await link(temporary, destination).catch(async reason => {
        if (reason.code !== 'EEXIST') throw reason;
        if (!await hasExpectedContent(destination, size, digest)) await rename(temporary, destination);
      });
      return { id: assetId(name), name: label.slice(0, 80), kind, size, url: assetUrl(name) };
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }
  return { importFile, importEmbedded, importChunks, resolve, readEmbedded, prepareRuntimeAssets, describe, readPart };
}
