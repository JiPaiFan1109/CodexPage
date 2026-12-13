// CodexPage cloud codes (CP-…): the manager uploads a work with its pictures and videos, and anyone with
// the code imports all of it in one step. The service is cloud/minecodex-share (Cloudflare Worker + R2).
// Offline MC1 codes keep working; they carry settings only.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const MAX_CLOUD_WORK_BYTES = 100 * 1024 * 1024;
const MAX_ASSETS = 64;
const MAX_PART = 8 * 1024 * 1024;
// Part size of the share service (cloud/minecodex-share CHUNK); part hashes are computed for this size.
const SHARE_PART = 2 * 1024 * 1024;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'video/mp4', 'video/webm']);
const CODE = /^CP-[0-9A-HJKMNP-TV-Z]{14}$/;
const KEY = /^[A-Za-z0-9_-]{20,128}$/;
const PACKAGE_CONFIG = fileURLToPath(new URL('./cloud.json', import.meta.url));

const fail = (message, reason) => Object.assign(new Error(message), { code: 'adoption-error', reason });

// Codes are read aloud and retyped, so letters that look like digits are accepted.
export function normalizeCloudCode(text) {
  const raw = String(text ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const match = /^CP-?([0-9A-Z]{14})$/.exec(raw);
  if (!match) return null;
  const code = `CP-${match[1].replace(/O/g, '0').replace(/[IL]/g, '1')}`;
  return CODE.test(code) ? code : null;
}
export const isCloudCode = text => normalizeCloudCode(text) !== null;

// Only https addresses, plus plain http on this computer for local testing.
function cleanUrls(value) {
  const urls = [];
  for (const entry of Array.isArray(value) ? value.slice(0, 4) : []) {
    try {
      const url = new URL(String(entry));
      const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
      if ((url.protocol === 'https:' || local) && !url.username && !url.password && !url.search && !url.hash) {
        urls.push(url.href.replace(/\/+$/, ''));
      }
    } catch { /* skip */ }
  }
  return urls;
}

async function readJsonFile(file, maxBytes = 16 * 1024) {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.size > maxBytes) return null;
    return JSON.parse((await readFile(file, 'utf8')).replace(/^﻿/, ''));
  } catch { return null; }
}

const userConfigPath = stateRoot => path.join(stateRoot, 'minecodex', 'cloud.json');
const SHARES_FILE_MAX_BYTES = 1024 * 1024;

// The service address and the shared upload key ship with the package.
export async function readCloudConfig(stateRoot, { packageFile = PACKAGE_CONFIG } = {}) {
  const shipped = await readJsonFile(packageFile);
  const user = await readJsonFile(userConfigPath(stateRoot));
  const userUrls = cleanUrls(user?.urls);
  const urls = userUrls.length ? userUrls : cleanUrls(shipped?.urls);
  // The package carries a shared upload key (decided by the maintainer on 2026-11-16) so nobody has to
  // type one. It is basic protection only; a key saved in the state folder takes precedence.
  const pick = value => typeof value === 'string' && KEY.test(value) ? value : '';
  const key = pick(user?.key) || pick(shipped?.key);
  return { urls, key, available: urls.length > 0 };
}

async function writeUserConfig(stateRoot, change) {
  const file = userConfigPath(stateRoot);
  const current = await readJsonFile(file) ?? {};
  const next = { v: 1, ...change(current) };
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(next), 'utf8');
  await rename(temporary, file);
}

export async function saveCloudKey(stateRoot, key) {
  const value = String(key ?? '').trim();
  if (!KEY.test(value)) throw fail('上传钥匙格式不对，请向维护者确认后重新粘贴。');
  await writeUserConfig(stateRoot, current => ({ ...current, key: value }));
}

export async function clearCloudKey(stateRoot) {
  await writeUserConfig(stateRoot, ({ key, ...rest }) => rest);
}

// Delete tokens let the author make a code stop working later; they never leave this computer.
export async function rememberCloudShare(stateRoot, entry) {
  const file = path.join(stateRoot, 'minecodex', 'cloud-shares.json');
  // 200 entries with long work names reach about 70 KiB; the 16 KiB config limit used to drop the whole list.
  const current = await readJsonFile(file, SHARES_FILE_MAX_BYTES);
  if (current === null) {
    // Keep an unreadable list instead of overwriting it, so its delete tokens are not lost.
    try {
      await lstat(file);
      await rename(file, `${file}.unreadable-${Date.now()}`);
    } catch { /* no previous list */ }
  }
  const list = Array.isArray(current?.shares) ? current.shares.filter(item => item?.code !== entry.code).slice(-199) : [];
  list.push(entry);
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify({ v: 1, shares: list }), 'utf8');
  await rename(temporary, file);
}

const messages = {
  key: '上传钥匙无效，请向维护者确认。',
  'too-large': '作品的图片和视频超过 100 MB，请先压缩视频再分享。',
  full: 'CodexPage 云端空间已满，请联系维护者。',
  busy: '今天上传到 CodexPage 云端的内容已经很多，请明天再分享。',
  'not-found': '这个 CodexPage 码不存在或已经失效。',
  invalid: 'CodexPage 云端拒绝了这个作品，请重试。',
};

// Requests carrying or returning a file part get more time: about 60 s plus 20 KB/s for the bytes.
export const partTimeout = bytes => 60000 + Math.ceil(bytes / 20);

export function createCloudClient({ urls, key = '', fetch: fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  if (!urls?.length) throw fail('CodexPage 云端还没有开通，只能生成不带图片和视频的码。', 'unavailable');
  let preferred = 0;
  // A network failure moves on to the backup address; an answer from the service is final.
  async function request(pathname, { method = 'GET', body, headers = {}, auth = false, expect = 'json', timeout = timeoutMs, signal } = {}) {
    let lastError;
    const first = preferred;
    for (let attempt = 0; attempt < urls.length; attempt++) {
      signal?.throwIfAborted();
      const index = (first + attempt) % urls.length;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const requestSignal = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
        const response = await fetchImpl(urls[index] + pathname, { method, body, signal: requestSignal,
          headers: { ...headers, ...(auth ? { authorization: `Bearer ${key}` } : {}) } });
        preferred = index;
        if (!response.ok) {
          let reason = 'server';
          try { reason = (await response.json()).error ?? reason; } catch { /* not json */ }
          throw fail(messages[reason] ?? 'CodexPage 云端暂时出错，请稍后再试。', reason);
        }
        return expect === 'bytes' ? Buffer.from(await response.arrayBuffer()) : await response.json();
      } catch (error) {
        signal?.throwIfAborted();
        if (error.code === 'adoption-error') throw error;
        lastError = error;
      } finally { clearTimeout(timer); }
    }
    throw fail('连不上 CodexPage 云端，请检查网络后重试。', lastError?.name === 'AbortError' ? 'timeout' : 'network');
  }
  return Object.freeze({ request, hasKey: KEY.test(key) });
}

function referencedAssets(work) {
  // Hidden layers may carry alternate artwork. Built-ins need metadata, but no file transfer.
  const used = new Set(work.layers.map(layer => layer.props?.asset).filter(Boolean));
  return work.assets.filter(asset => used.has(asset.id));
}

// Size of the pictures and videos a cloud code would carry, for the share dialog.
export async function cloudShareSize(work, store) {
  const assets = referencedAssets(work).filter(asset => !asset.builtin);
  const stored = await store.describe(assets.filter(asset => !asset.data).map(asset => asset.id));
  let bytes = 0;
  for (const asset of assets) bytes += asset.data ? Math.floor((asset.data.length - asset.data.indexOf(',') - 1) * 3 / 4) : stored.get(asset.id)?.size ?? 0;
  return { bytes, count: assets.length, missing: assets.filter(asset => !asset.data && !stored.has(asset.id)).map(asset => asset.name) };
}

const typeOfData = data => /^data:([a-z]+\/[a-z0-9.+-]+);base64,/.exec(data)?.[1];

export async function uploadWork({ client, work, store, onProgress = () => {} }) {
  if (!client.hasKey) throw fail('需要先填写上传钥匙。', 'key');
  const referenced = referencedAssets(work);
  const assets = referenced.filter(asset => !asset.builtin);
  const stored = await store.describe(assets.filter(asset => !asset.data).map(asset => asset.id));
  const files = [];
  for (const asset of assets) {
    if (asset.data) {
      const bytes = Buffer.from(asset.data.slice(asset.data.indexOf(',') + 1), 'base64');
      files.push({ id: asset.id, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
        type: typeOfData(asset.data), read: (offset, length) => bytes.subarray(offset, offset + length) });
    } else {
      const file = stored.get(asset.id);
      if (!file) throw fail(`素材“${asset.name}”在这台电脑上找不到了，请在编辑器里重新添加后再分享。`, 'missing-asset');
      files.push({ ...file, id: asset.id, read: (offset, length) => store.readPart(file.name, offset, length) });
    }
  }
  if (files.some(file => !TYPES.has(file.type))) throw fail('作品里有暂不支持分享的素材格式。', 'invalid');
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_CLOUD_WORK_BYTES) throw fail(messages['too-large'], 'too-large');
  // The service stores each part under the hash of its own bytes, so the list of part hashes goes first.
  for (const file of files) {
    file.parts = [];
    for (let offset = 0; offset < file.size; offset += SHARE_PART) {
      const bytes = await file.read(offset, Math.min(SHARE_PART, file.size - offset));
      file.parts.push(createHash('sha256').update(bytes).digest('hex'));
    }
  }
  const shared = { ...work, assets: referenced.map(({ data, ...asset }) => asset) };
  const manifest = JSON.stringify({ work: shared,
    assets: files.map(({ id, sha256, size, type, parts }) => ({ id, sha256, size, type, parts })) });
  const created = await client.request('/v1/shares', { method: 'POST', auth: true, body: manifest,
    headers: { 'content-type': 'application/json' } });
  const chunk = created.chunk;
  if (chunk !== SHARE_PART) throw fail(messages.invalid, 'invalid');
  const bySha = new Map(files.map(file => [file.sha256, file]));
  const jobs = [];
  for (const entry of created.need ?? []) {
    const file = bySha.get(entry.sha256);
    if (!file) throw fail(messages.invalid, 'invalid');
    for (const index of entry.parts) {
      const length = Math.min(chunk, file.size - index * chunk);
      if (!Number.isSafeInteger(index) || length < 1) throw fail(messages.invalid, 'invalid');
      jobs.push({ file, index, length });
    }
  }
  const needed = jobs.reduce((sum, job) => sum + job.length, 0);
  let done = 0;
  onProgress({ stage: 'upload', done, total: needed });
  for (const job of jobs) {
    const bytes = await job.file.read(job.index * chunk, job.length);
    const hash = createHash('sha256').update(bytes).digest('hex');
    // Two retries cover a dropped connection in the middle of a large video.
    for (let attempt = 0; ; attempt++) {
      try {
        await client.request(`/v1/shares/${created.code}/parts/${job.file.sha256}/${job.index}`, { method: 'PUT', auth: true,
          body: bytes, headers: { 'content-type': 'application/octet-stream', 'x-part-sha256': hash }, timeout: partTimeout(job.length) });
        break;
      } catch (error) {
        if (attempt >= 2 || !['network', 'timeout'].includes(error.reason)) throw error;
      }
    }
    done += job.length;
    onProgress({ stage: 'upload', done, total: needed });
  }
  await client.request(`/v1/shares/${created.code}/finish`, { method: 'POST', auth: true });
  return { code: created.code, deleteToken: created.deleteToken, bytes: total, uploaded: needed, files: files.length };
}

// A dropped connection can happen before the manifest arrives as well as during
// a transfer. Retry reads only, with a short pause. Server replies are final.
async function downloadRequest(client, route, options) {
  const signal = options?.signal;
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await client.request(route, options);
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt >= 2 || !['network', 'timeout'].includes(error.reason)) throw error;
      await wait(350 * 3 ** attempt, undefined, { signal });
    }
  }
}

export async function downloadWork({ client, code, store, onProgress = () => {} }) {
  const normalized = normalizeCloudCode(code);
  if (!normalized) throw fail('CodexPage 码无效。', 'invalid');
  const share = await downloadRequest(client, `/v1/shares/${normalized}`);
  const chunk = share?.chunk;
  if (!share || typeof share.work !== 'object' || !Array.isArray(share.assets) || share.assets.length > MAX_ASSETS ||
      !Number.isSafeInteger(chunk) || chunk < 1 || chunk > MAX_PART) throw fail(messages.invalid, 'invalid');
  let total = 0;
  for (const asset of share.assets) {
    if (!/^a[A-Za-z0-9]{1,16}$/.test(asset?.id) || !/^[a-f0-9]{64}$/.test(asset.sha256) || !TYPES.has(asset.type) ||
        !Number.isSafeInteger(asset.size) || asset.size < 1) throw fail(messages.invalid, 'invalid');
    // Shares made since 2026-11-29 list the hash of every part; older ones are fetched by the file hash.
    if (asset.parts !== undefined && (!Array.isArray(asset.parts) || asset.parts.length !== Math.ceil(asset.size / chunk) ||
        !asset.parts.every(part => /^[a-f0-9]{64}$/.test(part)))) throw fail(messages.invalid, 'invalid');
    total += asset.size;
  }
  if (total > MAX_CLOUD_WORK_BYTES) throw fail(messages['too-large'], 'too-large');
  if (new Set(share.assets.map(asset => asset.id)).size !== share.assets.length) throw fail(messages.invalid, 'invalid');
  const work = share.work;
  const names = new Map((Array.isArray(work.assets) ? work.assets : []).map(asset => [asset?.id, asset?.name]));
  const ids = new Map();
  let done = 0;
  onProgress({ stage: 'download', done, total });
  const stop = new AbortController();
  const advance = size => {
    stop.signal.throwIfAborted();
    done += size;
    onProgress({ stage: 'download', done, total });
  };
  async function receive(asset) {
    let streamed = false;
    async function* parts() {
      streamed = true;
      for (let index = 0; index * chunk < asset.size; index++) {
        const expected = Math.min(chunk, asset.size - index * chunk);
        const route = asset.parts ? `/v1/chunks/${asset.parts[index]}` : `/v1/parts/${asset.sha256}/${index}`;
        const bytes = await downloadRequest(client, route, { expect: 'bytes', timeout: partTimeout(expected), signal: stop.signal });
        if (bytes.length !== expected) throw fail('下载的素材不完整，请重新导入。', 'size');
        if (asset.parts && createHash('sha256').update(bytes).digest('hex') !== asset.parts[index]) {
          throw fail('下载的图片或视频校验失败，请重新导入。', 'asset');
        }
        advance(bytes.length);
        yield bytes;
      }
    }
    let saved;
    try {
      saved = await store.importChunks(parts(), asset.type, String(names.get(asset.id) ?? '素材'), asset.sha256, asset.size);
    } catch (error) {
      if (error.code === 'adoption-error') throw error;
      throw fail(error.code === 'validation-failed' ? '下载的图片或视频校验失败，请重新导入。' : '无法保存下载的图片或视频。', 'asset');
    }
    if (!streamed) advance(asset.size);
    ids.set(asset.id, saved);
  }
  // Only one part per file is in flight. Bound the number of open streams, cancel
  // sibling requests on failure and drain their temporary files before returning.
  let next = 0;
  async function downloadNext() {
    while (!stop.signal.aborted && next < share.assets.length) {
      try { await receive(share.assets[next++]); }
      catch (error) { stop.abort(error); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, share.assets.length) }, downloadNext));
  stop.signal.throwIfAborted();
  // Pictures land in this computer's asset store under their own ids; point the work at them.
  work.assets = (Array.isArray(work.assets) ? work.assets : []).map(entry => {
    const saved = ids.get(entry?.id);
    return saved ? { ...entry, id: saved.id, kind: saved.kind, size: saved.size } : entry;
  });
  for (const layer of Array.isArray(work.layers) ? work.layers : []) {
    const saved = ids.get(layer?.props?.asset);
    if (saved) layer.props.asset = saved.id;
  }
  return { work, files: ids.size, bytes: total };
}
