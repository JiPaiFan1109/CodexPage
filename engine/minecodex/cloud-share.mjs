// CodexPage cloud codes (CP-…): the manager uploads a work with its pictures and videos, and anyone with
// the code imports all of it in one step. The service is cloud/minecodex-share (Cloudflare Worker + R2).
// Offline MC1 codes keep working; they carry settings only.
import { createHash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { readStateFile, updateStateFile } from './state-file.mjs';
import { validateWork } from './schema.mjs';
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
// They are also pasted together with the message they came in. Then exactly one code may be there:
// two different ones need a choice, and an old offline code can contain the same letters by chance.
// Get-MineCodexCloudCode in the manager follows the same rules.
export function normalizeCloudCode(text) {
  const raw = String(text ?? '').toUpperCase();
  const whole = /^CP-?([0-9A-Z]{14})$/.exec(raw.replace(/\s+/g, ''));
  if (!whole && /(?<![0-9A-Z])MC[01]\./.test(raw)) return null;
  const found = whole ? [whole] : [...raw.matchAll(/(?<![0-9A-Z])CP-?([0-9A-Z]{14})(?![0-9A-Z])/g)];
  const codes = new Set(found.map(match => `CP-${match[1].replace(/O/g, '0').replace(/[IL]/g, '1')}`).filter(code => CODE.test(code)));
  return codes.size === 1 ? [...codes][0] : null;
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

const readJsonFile = file => readStateFile(file, 16 * 1024).catch(() => null);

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
  await updateStateFile(file, async () => {
    const current = await readStateFile(file, 16 * 1024, { archive: 'unreadable' }) ?? {};
    return { v: 1, ...change(current) };
  });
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
  await updateStateFile(file, async () => {
    const current = await readStateFile(file, SHARES_FILE_MAX_BYTES, {
      valid: data => Array.isArray(data?.shares), archive: 'unreadable',
    });
    const shares = (current?.shares ?? []).filter(item => item?.code !== entry.code).slice(-199);
    shares.push(entry);
    return { v: 1, shares };
  });
}

const messages = {
  key: '上传钥匙无效，请向维护者确认。',
  'too-large': '作品的图片和视频超过 100 MB，请先压缩视频再分享。',
  full: 'CodexPage 云端空间已满，请联系维护者。',
  rate: '上传请求过多，请一分钟后重试。',
  busy: '今天上传到 CodexPage 云端的内容已经很多，请明天再分享。',
  'not-found': '这个 CodexPage 码不存在或已经失效。',
  invalid: 'CodexPage 云端拒绝了这个作品，请重试。',
};

// Connections that could not be opened. Nothing of their requests can have reached the service.
const unopened = new WeakSet();
channel('undici:client:connectError').subscribe(({ error }) => unopened.add(error));

// Requests carrying or returning a file part get more time: about 60 s plus 20 KB/s for the bytes.
export const partTimeout = bytes => 60000 + Math.ceil(bytes / 20);

export function createCloudClient({ urls, key = '', fetch: fetchImpl = globalThis.fetch, timeoutMs = 60000 }) {
  if (!urls?.length) throw fail('CodexPage 云端还没有开通，只能生成不带图片和视频的码。', 'unavailable');
  let preferred = 0;
  // A network failure moves on to the backup address; an answer from the service is final. A request marked `once`
  // must not take effect twice, so its error is transient only when the service certainly did nothing.
  async function request(pathname, { method = 'GET', body, headers = {}, auth = false, expect = 'json', timeout = timeoutMs, signal, once = false } = {}) {
    let lastError;
    const first = preferred;
    for (let attempt = 0; attempt < urls.length; attempt++) {
      signal?.throwIfAborted();
      const index = (first + attempt) % urls.length;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const requestSignal = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
        const response = await fetchImpl(urls[index] + pathname, { method, body, redirect: 'error', signal: requestSignal,
          headers: { ...headers, ...(auth ? { authorization: `Bearer ${key}` } : {}) } });
        preferred = index;
        const limit = !response.ok ? 65536 : expect === 'bytes' ? MAX_PART : 2 * 1024 * 1024;
        const chunks = [];
        let size = 0;
        if (Number(response.headers.get('content-length')) > limit) {
          controller.abort();
          throw fail(messages.invalid, 'invalid');
        }
        for await (const chunk of response.body ?? []) {
          size += chunk.length;
          if (size > limit) {
            controller.abort();
            throw fail(messages.invalid, 'invalid');
          }
          chunks.push(chunk);
        }
        const data = Buffer.concat(chunks);
        if (!response.ok) {
          let reason = 'server';
          try {
            const code = JSON.parse(data)?.error;
            if (typeof code === 'string' && /^[a-z][a-z-]{0,39}$/.test(code) && !Object.hasOwn(Object.prototype, code)) reason = code;
          } catch { /* not json */ }
          throw Object.assign(fail(messages[reason] ?? 'CodexPage 云端暂时出错，请稍后再试。', reason),
            { transient: response.status >= 500 && response.status !== 507 && (!once || reason === 'contention') });
        }
        return expect === 'bytes' ? data : JSON.parse(data);
      } catch (error) {
        signal?.throwIfAborted();
        if (error.code === 'adoption-error') throw error;
        lastError = error;
        if (once && !unopened.has(error.cause)) break;
      } finally { clearTimeout(timer); }
    }
    throw Object.assign(fail('连不上 CodexPage 云端，请检查网络后重试。', lastError?.name === 'AbortError' ? 'timeout' : 'network'),
      { transient: !once || unopened.has(lastError?.cause) });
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

const damagedAsset = file => fail(`素材“${file.label}”已损坏或无法读取，请在编辑器里重新添加后再分享。`, 'damaged-asset');
const typeOfData = data => /^data:([a-z]+\/[a-z0-9.+-]+);base64,/.exec(data)?.[1];

// Pictures and videos are named after the files they came from, and so are the layers made from them. Those names
// stay on this computer. publicNames lists the 'id name' pairs that came with a downloaded theme and may be shown.
// fileNames lists what other files of this computer are called that a layer can have been made from.
const layerName = name => String(name ?? '').slice(0, 40).toWellFormed();
function withoutFileNames(work, referenced, publicNames, fileNames) {
  const count = { 图片: 0, 视频: 0 };
  const shown = new Map(), renamed = new Map(), kept = new Set();
  const kindLabel = asset => asset?.kind === 'video' ? '视频' : '图片';
  for (const asset of work.assets) {
    const name = layerName(asset.name);
    if (asset.builtin || publicNames.has(`${asset.id} ${asset.name}`)) { kept.add(name); continue; }
    const label = kindLabel(asset);
    if (referenced.includes(asset)) shown.set(asset.id, `${label} ${++count[label]}`);
    if (shown.has(asset.id) || !renamed.has(name)) renamed.set(name, shown.get(asset.id) ?? label);
  }
  for (const name of fileNames) if (!renamed.has(layerName(name))) renamed.set(layerName(name), '图片');
  function rename({ name = '', named, type, props }) {
    if (named === 'user') return name;
    const current = kindLabel(work.assets.find(asset => asset.id === props.asset));
    // Every copy of a layer adds " 副本" to its name, which may be cut off in the middle of that.
    for (let base = name, copies = 0, shorter; ; base = shorter, copies++) {
      if (kept.has(base)) return name;
      const label = renamed.get(base) ?? (/\.(?:mp4|webm)$/i.test(base) ? '视频' : /\.(?:png|jpe?g|gif|webp|avif)$/i.test(base) ? '图片' : null);
      if (label) return label + ' 副本'.repeat(copies);
      shorter = base.replace(copies ? / 副本$/ : /(?<! ) (?:副本?)?$/, '');
      if (shorter !== base) continue;
      // The file has left the work. In works of older versions only the full length tells that a long name was cut off.
      const cut = name.length === 40 && base.length > 30;
      if (named === 'file') return cut ? current : current + ' 副本'.repeat(copies);
      return cut && type === 'media' ? current : name;
    }
  }
  return { ...work, assets: referenced.map(({ data, ...asset }) => ({ ...asset, name: shown.get(asset.id) ?? asset.name })),
    layers: work.layers.map(({ named, ...layer }) => ({ ...layer, name: rename({ named, ...layer }) })) };
}

async function readFilePart(file, offset, length) {
  try { return await file.read(offset, length); }
  catch { throw damagedAsset(file); }
}

export async function uploadWork({ client, work, store, publicNames = new Set(), fileNames = [], onCreated, onProgress = () => {} }) {
  if (!client.hasKey) throw fail('需要先填写上传钥匙。', 'key');
  const referenced = referencedAssets(work);
  const assets = referenced.filter(asset => !asset.builtin);
  const stored = await store.describe(assets.filter(asset => !asset.data).map(asset => asset.id));
  const files = [];
  for (const asset of assets) {
    if (asset.data) {
      const bytes = Buffer.from(asset.data.slice(asset.data.indexOf(',') + 1), 'base64');
      files.push({ id: asset.id, label: asset.name, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
        type: typeOfData(asset.data), read: (offset, length) => bytes.subarray(offset, offset + length) });
    } else {
      const file = stored.get(asset.id);
      if (!file) throw fail(`素材“${asset.name}”在这台电脑上找不到了，请在编辑器里重新添加后再分享。`, 'missing-asset');
      files.push({ ...file, id: asset.id, label: asset.name, read: (offset, length) => store.readPart(file.name, offset, length) });
    }
  }
  if (files.some(file => !TYPES.has(file.type))) throw fail('作品里有暂不支持分享的素材格式。', 'invalid');
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_CLOUD_WORK_BYTES) throw fail(messages['too-large'], 'too-large');
  // The service stores each part under the hash of its own bytes, so the list of part hashes goes first.
  // Importers check the hash of the whole file, so a damaged one is found here instead of on their computers.
  for (const file of files) {
    file.parts = [];
    const whole = createHash('sha256');
    for (let offset = 0; offset < file.size; offset += SHARE_PART) {
      const bytes = await readFilePart(file, offset, Math.min(SHARE_PART, file.size - offset));
      file.parts.push(createHash('sha256').update(bytes).digest('hex'));
      whole.update(bytes);
    }
    if (whole.digest('hex') !== file.sha256) throw damagedAsset(file);
  }
  const shared = withoutFileNames(work, referenced, publicNames, fileNames);
  const manifest = JSON.stringify({ work: shared,
    assets: files.map(({ id, sha256, size, type, parts }) => ({ id, sha256, size, type, parts })) });
  const lost = { ms: 0, until: 0 };
  // Every new share reserves storage and one of the day's starts, even when its answer is lost.
  const created = await requestWithRetry(client, '/v1/shares', { method: 'POST', auth: true, body: manifest, once: true,
    headers: { 'content-type': 'application/json' } }, lost);
  if (typeof created?.code !== 'string' || !CODE.test(created.code) ||
      typeof created.deleteToken !== 'string' || !KEY.test(created.deleteToken)) throw fail(messages.invalid, 'invalid');
  await onCreated?.({ code: created.code, deleteToken: created.deleteToken });
  const chunk = created.chunk;
  if (chunk !== SHARE_PART) throw fail(messages.invalid, 'invalid');
  const bySha = new Map(files.map(file => [file.sha256, file]));
  const jobs = [];
  if (!Array.isArray(created.need) || created.need.length > files.length) throw fail(messages.invalid, 'invalid');
  for (const entry of created.need) {
    const file = bySha.get(entry?.sha256);
    if (!file || !Array.isArray(entry.parts) || entry.parts.length > file.parts.length ||
        new Set(entry.parts).size !== entry.parts.length) throw fail(messages.invalid, 'invalid');
    bySha.delete(entry.sha256);
    for (const index of entry.parts) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= file.parts.length) throw fail(messages.invalid, 'invalid');
      jobs.push({ file, index, length: Math.min(chunk, file.size - index * chunk) });
    }
  }
  const needed = jobs.reduce((sum, job) => sum + job.length, 0);
  let done = 0;
  onProgress({ stage: 'upload', done, total: needed });
  for (const job of jobs) {
    const bytes = await readFilePart(job.file, job.index * chunk, job.length);
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (hash !== job.file.parts[job.index]) throw damagedAsset(job.file);
    await requestWithRetry(client, `/v1/shares/${created.code}/parts/${job.file.sha256}/${job.index}`, { method: 'PUT', auth: true,
      body: bytes, headers: { 'content-type': 'application/octet-stream', 'x-part-sha256': hash }, timeout: partTimeout(job.length) }, lost);
    done += job.length;
    onProgress({ stage: 'upload', done, total: needed });
  }
  let confirmed;
  try {
    const answer = await requestWithRetry(client, `/v1/shares/${created.code}/finish`, { method: 'POST', auth: true }, lost);
    confirmed = answer?.code === created.code;
  } catch (error) {
    // Older services forget the upload once it is finished. After a lost answer the share itself tells that it worked.
    // The oldest ones do not keep the part hashes.
    if (error.reason !== 'not-found') throw error;
    const share = await requestWithRetry(client, `/v1/shares/${created.code}`, {}, lost);
    confirmed = JSON.stringify(share?.work) === JSON.stringify(shared) && share.assets?.length === files.length &&
      files.every((file, index) => ['id', 'sha256', 'size', 'type'].every(key => share.assets[index]?.[key] === file[key]));
  }
  if (!confirmed) throw fail('CodexPage 云端没有确认这次分享，请重试。', 'invalid');
  return { code: created.code, deleteToken: created.deleteToken, bytes: total, uploaded: needed, files: files.length };
}

// A dropped connection or a passing server error is tried again after a short pause, a request that got no
// answer in time only once more. `lost` adds up the time a whole transfer spent on failed attempts, so a bad line
// ends it. Downloads that fail side by side lose that time once, not once each.
const MAX_LOST_MS = 10 * 60000;
async function requestWithRetry(client, route, options, lost) {
  const { signal } = options;
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    const started = performance.now();
    try {
      return await client.request(route, options);
    } catch (error) {
      signal?.throwIfAborted();
      const pause = 350 * 3 ** attempt;
      const until = performance.now() + pause;
      lost.ms += Math.max(0, until - Math.max(started, lost.until));
      lost.until = Math.max(lost.until, until);
      if (!error.transient || attempt >= (error.reason === 'timeout' ? 1 : 3) || lost.ms > MAX_LOST_MS) throw error;
      await wait(pause, undefined, { signal });
    }
  }
}

export async function downloadWork({ client, code, store, onProgress = () => {} }) {
  const normalized = normalizeCloudCode(code);
  if (!normalized) throw fail('CodexPage 码无效。', 'invalid');
  const lost = { ms: 0, until: 0 };
  const share = await requestWithRetry(client, `/v1/shares/${normalized}`, {}, lost);
  const chunk = share?.chunk;
  if (!share || !share.work || Array.isArray(share.work) || typeof share.work !== 'object' || !Array.isArray(share.assets) || share.assets.length > MAX_ASSETS ||
      !Number.isSafeInteger(chunk) || chunk < 1 || chunk > MAX_PART) throw fail(messages.invalid, 'invalid');
  let total = 0, requests = 0;
  for (const asset of share.assets) {
    if (typeof asset?.id !== 'string' || !/^a[A-Za-z0-9]{1,16}$/.test(asset.id) ||
        typeof asset.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(asset.sha256) || !TYPES.has(asset.type) ||
        !Number.isSafeInteger(asset.size) || asset.size < 1) throw fail(messages.invalid, 'invalid');
    // Shares made since 2026-11-29 list the hash of every part; older ones are fetched by the file hash.
    if (asset.parts !== undefined && (!Array.isArray(asset.parts) || asset.parts.length !== Math.ceil(asset.size / chunk) ||
        !asset.parts.every(part => typeof part === 'string' && /^[a-f0-9]{64}$/.test(part)))) throw fail(messages.invalid, 'invalid');
    total += asset.size;
    // Current 2 MiB chunks require at most 113 requests. Leave room for
    // legacy chunk sizes without accepting an unbounded request plan.
    requests += Math.ceil(asset.size / chunk);
    if (requests > 1024) throw fail(messages.invalid, 'invalid');
  }
  if (total > MAX_CLOUD_WORK_BYTES) throw fail(messages['too-large'], 'too-large');
  if (new Set(share.assets.map(asset => asset.id)).size !== share.assets.length) throw fail(messages.invalid, 'invalid');
  const work = share.work;
  const { ok, work: checked } = validateWork(work);
  if (!ok) throw fail('这个 CodexPage 码里的作品无效。', 'invalid');
  const used = new Set(work.layers.map(layer => layer?.props?.asset));
  // Every version has sent the files of all pictures and videos that layers use. Only built-in companions have none.
  // The work has to list them as well. A layer would lose its picture without a word otherwise.
  const files = new Set(share.assets.map(asset => asset.id));
  const complete = new Set(checked.assets.filter(asset => asset.builtin || asset.data || files.has(asset.id)).map(asset => asset.id));
  if ([...used].some(id => id && !complete.has(id))) throw fail('这个 CodexPage 码缺少作品用到的图片或视频，请让分享的人重新生成。', 'missing-asset');
  // Codes made by older versions can list files that no layer shows any more.
  const needed = share.assets.filter(asset => used.has(asset.id));
  const unused = new Set(share.assets.filter(asset => !used.has(asset.id)).map(asset => asset.id));
  const size = needed.reduce((sum, asset) => sum + asset.size, 0);
  const names = new Map((Array.isArray(work.assets) ? work.assets : []).map(asset => [asset?.id, asset?.name]));
  const ids = new Map();
  let done = 0;
  onProgress({ stage: 'download', done, total: size });
  const stop = new AbortController();
  const advance = bytes => {
    stop.signal.throwIfAborted();
    done += bytes;
    onProgress({ stage: 'download', done, total: size });
  };
  async function receive(asset) {
    let streamed = false;
    async function* parts() {
      streamed = true;
      for (let index = 0; index * chunk < asset.size; index++) {
        const expected = Math.min(chunk, asset.size - index * chunk);
        const route = asset.parts ? `/v1/chunks/${asset.parts[index]}` : `/v1/parts/${asset.sha256}/${index}`;
        const bytes = await requestWithRetry(client, route, { expect: 'bytes', timeout: partTimeout(expected), signal: stop.signal }, lost);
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
      if (error.code === 'ENOSPC' || error.code === 'EDQUOT') throw fail('磁盘空间不足，请释放空间后重试。', 'disk-full');
      throw fail(error.code === 'validation-failed' ? '下载的图片或视频校验失败，请重新导入。' : '无法保存下载的图片或视频。', 'asset');
    }
    if (!streamed) advance(asset.size);
    ids.set(asset.id, saved);
  }
  // Only one part per file is in flight. Bound the number of open streams, cancel
  // sibling requests on failure and drain their temporary files before returning.
  let next = 0;
  async function downloadNext() {
    while (!stop.signal.aborted && next < needed.length) {
      try { await receive(needed[next++]); }
      catch (error) { stop.abort(error); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, needed.length) }, downloadNext));
  stop.signal.throwIfAborted();
  // Pictures land in this computer's asset store under their own ids; point the work at them.
  work.assets = (Array.isArray(work.assets) ? work.assets : []).filter(entry => !unused.has(entry?.id)).map(entry => {
    const saved = ids.get(entry?.id);
    return saved ? { ...entry, id: saved.id, kind: saved.kind, size: saved.size } : entry;
  });
  for (const layer of Array.isArray(work.layers) ? work.layers : []) {
    const saved = ids.get(layer?.props?.asset);
    if (saved) layer.props.asset = saved.id;
  }
  return { work, files: ids.size, bytes: total };
}
