// CodexPage cloud sharing (MineCodex 4.0.0): short CodexPage codes that carry a work together with its
// pictures and videos. Runs as a Cloudflare Worker with one R2 bucket bound as SHARE:
//   pending/<code>.json   an upload that has not finished (an R2 lifecycle rule removes these after a day)
//   works/<code>.json     a finished share: the work, its asset list and the hash of the delete token
//   chunks/<sha256>       one 2 MiB part of a shared picture or video, stored under the hash of its own bytes
//                         and written once, so nobody can put other bytes under it (2026-11-29)
//   blobs/<sha256>/<n>    parts addressed by the whole file's hash. Only a maintainer key may write them; the
//                         cloud wallpaper catalog uses them and released 3.9.x clients download them
//   pending/<code>/...    private parts, eligible for lifecycle cleanup
//   recovery/<code>.json  keys this upload may promote, removed once committed or recovered
//   meta/usage.json       atomic storage and UTC daily reservations including per-IP limits
//   pending/rate/<hash>   per-minute request count, automatically expires
//   catalog/signed.json   index, signature and monotonic sequence in a single conditional write
//   catalog/index.json    the cloud wallpaper catalog (3.9.0)
//   catalog/index.sig     RSA signature of index.json made with the CodexPage update key. The Worker accepts
//                         a new catalog only with a valid signature, and clients verify it again with the
//                         public key they already ship. Catalog files are stored as blobs/ parts.
// Uploading needs a key. UPLOAD_KEYS holds SHA-256 hashes of the shared keys (one ships with the app, so it is
// public); MAINTAINER_KEYS holds hashes of keys that only the maintainer has. Never the keys themselves.
// Anyone with a code can download; the importer checks every file's SHA-256 before keeping it.
// Daily pseudonymous IP counters are retained. Platform request logs depend on account settings.

// Small parts keep progress moving and retries cheap on slow connections (tested at about 50 KB/s).
export const CHUNK = 2 * 1024 * 1024;
export const MAX_WORK_BYTES = 100 * 1024 * 1024;
export const MAX_ASSETS = 64;
export const MAX_WORK_JSON = 1024 * 1024;
const DEFAULT_TOTAL = 9 * 1024 * 1024 * 1024;
const DEFAULT_DAILY = 2 * 1024 * 1024 * 1024;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'video/mp4', 'video/webm']);
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE = /^CP-[0-9A-HJKMNP-TV-Z]{14}$/;
const SHA = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();

function json(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), { status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
const fail = (status, error) => json({ error }, status);

async function sha256(data) {
  const digest = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? encoder.encode(data) : data);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomText(length, alphabet = ALPHABET) {
  // 256 is a multiple of 32, so each byte maps evenly onto the alphabet.
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map(byte => alphabet[byte % alphabet.length]).join('');
}
const newCode = () => `CP-${randomText(14)}`;
const newToken = () => randomText(43, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.repeat(4));

const parts = size => Math.ceil(size / CHUNK);
const partSize = (size, index) => Math.min(CHUNK, size - index * CHUNK);

const keyHashes = value => String(value ?? '').split(/[\s,]+/).filter(entry => SHA.test(entry));

// Returns 'maintainer', 'shared' or null.
async function authorized(request, env) {
  const header = request.headers.get('authorization') ?? '';
  const key = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(header)?.[1];
  if (!key) return null;
  const hash = await sha256(key);
  if (keyHashes(env.MAINTAINER_KEYS).includes(hash)) return 'maintainer';
  return keyHashes(env.UPLOAD_KEYS).includes(hash) ? 'shared' : null;
}

const today = () => new Date().toISOString().slice(0, 10);
const totalLimit = env => Number(env.MAX_TOTAL_BYTES) > 0 ? Number(env.MAX_TOTAL_BYTES) : DEFAULT_TOTAL;
const dailyLimit = env => Number(env.DAILY_UPLOAD_BYTES) > 0 ? Number(env.DAILY_UPLOAD_BYTES) : DEFAULT_DAILY;

const unchanged = Symbol('already charged');
async function editCounter(bucket, key, update) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const object = await bucket.get(key);
    const state = object ? JSON.parse(await object.text()) : { bytes: 0 };
    if (!Number.isSafeInteger(state.bytes) || state.bytes < 0) throw new Error('invalid counter');
    const result = await update(state);
    if (result === unchanged) return null;
    if (result) return result;
    const onlyIf = object ? { etagMatches: object.etag } : new Headers({ 'If-None-Match': '*' });
    try {
      if (await bucket.put(key, JSON.stringify(state), { onlyIf })) return null;
    } catch (error) {
      if (!/429|rate limit/i.test(String(error))) throw error;
      await new Promise(resolve => setTimeout(resolve, 1050));
    }
  }
  return fail(503, 'contention');
}

const DAY = 86400000;
const ipId = (request, day = today()) => sha256(day + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown'));
async function limitWrites(request, env) {
  const minute = Math.floor(Date.now() / 60000);
  return editCounter(env.SHARE, 'pending/rate/' + await ipId(request), state => {
    state.count = state.minute === minute ? state.count + 1 : 1;
    state.minute = minute;
    if (state.count > (Number(env.WRITES_PER_MINUTE) || 150)) return fail(429, 'rate');
  });
}

// One CAS covers the global, daily and per-IP limits. A pending reservation expires
// after the upload window plus a lifecycle grace day. Only the scheduled
// recovery task can release a sealed reservation after checking its owner.
async function reserve(request, env, role, code, bytes, { anticipated = 0, seal = false, slot = null } = {}) {
  return editCounter(env.SHARE, 'meta/usage.json', async state => {
    const now = Date.now();
    const day = today();
    if (state.day !== day) {
      state.daily = state.day ? 0 : (await readJson(env.SHARE, 'meta/day-' + day + '.json'))?.bytes ?? 0;
      state.day = day;
      state.ips = {};
      state.starts = {};
    }
    if (!Number.isSafeInteger(state.daily) || state.daily < 0) throw new Error('invalid daily counter');
    state.open ??= {};
    for (const [id, entry] of Object.entries(state.open)) {
      if (!entry.sealed && entry.until <= now) {
        state.bytes -= entry.bytes;
        delete state.open[id];
      }
    }
    if (state.bytes < 0) throw new Error('invalid reservation');
    const entry = state.open[code];
    if (!entry && (seal || slot !== null)) return fail(409, 'expired');
    if (seal) {
      if (entry.sealed) return unchanged;
      entry.sealed = true;
      entry.until = now + 2 * DAY;
      return;
    }
    if (entry?.sealed || (entry && slot === null)) return fail(409, 'sealed');
    // A conditional part write may lose its response or race a retry. The
    // manifest is immutable. Each asset/index pair reserves exactly once.
    if (slot !== null && entry.slots?.includes(slot)) return unchanged;
    const ip = await ipId(request, day);
    if (state.bytes + bytes + anticipated > totalLimit(env)) return fail(507, 'full');
    if (role === 'shared') {
      const used = state.ips[ip] ?? 0;
      if (state.daily + bytes + anticipated > dailyLimit(env) ||
          used + bytes + anticipated > (Number(env.IP_DAILY_BYTES) || 256 * 1024 * 1024)) return fail(429, 'busy');
      if (!used && Object.keys(state.ips).length >= 8192) return fail(429, 'busy');
      state.daily += bytes;
      state.ips[ip] = used + bytes;
    }
    if (!entry && role === 'shared') {
      state.starts ??= {};
      if ((state.starts[ip] ?? 0) >= 64) return fail(429, 'busy');
      state.starts[ip] = (state.starts[ip] ?? 0) + 1;
    }
    if (!entry && Object.keys(state.open).length >= 8192) return fail(503, 'contention');
    const lease = state.open[code] ??= { until: now + 2 * DAY, bytes: 0 };
    if (slot !== null) (lease.slots ??= []).push(slot);
    lease.until = now + 2 * DAY;
    lease.bytes += bytes;
    state.bytes += bytes;
  });
}

const fresh = pending => pending?.metered && Date.now() - pending.createdAt < DAY;
const createOnly = () => new Headers({ 'If-None-Match': '*' });
async function published(bucket, object) {
  const owner = object?.customMetadata?.owner;
  return object && (!owner || await bucket.head('works/' + owner + '.json'));
}

async function bounded(source, limit) {
  if (Number(source.headers.get('content-length')) > limit) return null;
  const reader = source.body?.getReader();
  if (!reader) return new Uint8Array();
  const buffers = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    buffers.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const buffer of buffers) { result.set(buffer, offset); offset += buffer.byteLength; }
  return result;
}

async function readJson(bucket, key) {
  const object = await bucket.get(key);
  return object ? JSON.parse(await object.text()) : null;
}

// The share list is checked here only for shape and size; the importer validates the work itself.
// With the shared key every asset must list the hash of each of its parts.
function checkManifest(body, role) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { work, assets } = body;
  if (!work || typeof work !== 'object' || Array.isArray(work) || !Array.isArray(assets) || assets.length > MAX_ASSETS) return null;
  const seen = new Set();
  let total = 0;
  const clean = [];
  for (const asset of assets) {
    if (!asset || typeof asset.id !== 'string' || !/^a[A-Za-z0-9]{1,16}$/.test(asset.id) || seen.has(asset.id) ||
        typeof asset.sha256 !== 'string' || !SHA.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size < 1 || !TYPES.has(asset.type)) return null;
    seen.add(asset.id);
    total += asset.size;
    const entry = { id: asset.id, sha256: asset.sha256, size: asset.size, type: asset.type };
    if (asset.parts !== undefined || role !== 'maintainer') {
      if (!Array.isArray(asset.parts) || asset.parts.length !== parts(asset.size) || !asset.parts.every(part => typeof part === 'string' && SHA.test(part))) return null;
      entry.parts = [...asset.parts];
    }
    clean.push(entry);
  }
  return { work, assets: clean, total };
}

// Where a part lives: under its own hash when the asset lists part hashes, otherwise under the file hash.
const partKey = (asset, index) => asset.parts ? `chunks/${asset.parts[index]}` : `blobs/${asset.sha256}/${index}`;

async function missingParts(bucket, assets) {
  const need = [];
  const counted = new Set();
  let bytes = 0;
  for (const asset of assets) {
    const identity = asset.parts ? asset.parts.join(',') : asset.sha256;
    if (counted.has(identity)) continue;
    counted.add(identity);
    const missing = [];
    for (let index = 0; index < parts(asset.size); index++) {
      const head = await bucket.head(partKey(asset, index));
      if (!await published(bucket, head) || head.size !== partSize(asset.size, index)) {
        missing.push(index);
        bytes += partSize(asset.size, index);
      }
    }
    if (missing.length) need.push({ sha256: asset.sha256, parts: missing });
  }
  return { need, bytes };
}

async function createShare(request, env) {
  const role = await authorized(request, env);
  if (!role) return fail(401, 'key');
  // The declared length is checked first when present; the body itself is always measured.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_WORK_JSON) return fail(413, 'too-large');
  const input = await bounded(request, MAX_WORK_JSON);
  if (!input) return fail(413, 'too-large');
  const text = new TextDecoder().decode(input);
  if (encoder.encode(text).length > MAX_WORK_JSON) return fail(413, 'too-large');
  let body;
  try { body = JSON.parse(text); } catch { return fail(400, 'invalid'); }
  const manifest = checkManifest(body, role);
  if (!manifest) return fail(400, 'invalid');
  if (manifest.total > MAX_WORK_BYTES) return fail(413, 'too-large');
  const bucket = env.SHARE;
  const { need, bytes } = await missingParts(bucket, manifest.assets);
  let code;
  do code = newCode();
  while (await bucket.head(`works/${code}.json`) || await bucket.head(`pending/${code}.json`));
  const deleteToken = newToken();
  const record = JSON.stringify({ v: 1, metered: true, work: manifest.work, assets: manifest.assets, role,
    deleteHash: await sha256(deleteToken), createdAt: Date.now() });
  const rejected = await reserve(request, env, role, code, encoder.encode(record).length + 64, { anticipated: bytes });
  if (rejected) return rejected;
  if (!await bucket.put('pending/' + code + '.json', record, { onlyIf: createOnly() })) return fail(503, 'contention');
  return json({ code, deleteToken, chunk: CHUNK, need }, 201);
}

async function putPart(request, env, code, sha, index) {
  const role = await authorized(request, env);
  if (!role) return fail(401, 'key');
  const bucket = env.SHARE;
  const pending = await readJson(bucket, `pending/${code}.json`);
  if (!fresh(pending)) return fail(404, 'not-found');
  // A share started with the maintainer key can only be continued with it.
  if (pending?.role === 'maintainer' && role !== 'maintainer') return fail(401, 'key');
  const asset = pending?.assets.find(entry => entry.sha256 === sha);
  if (!asset) return fail(404, 'not-found');
  if (!Number.isSafeInteger(index) || index < 0 || index >= parts(asset.size)) return fail(400, 'invalid');
  const expected = partSize(asset.size, index);
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) !== expected) return fail(400, 'size');
  const bytes = await bounded(request, expected);
  if (!bytes || bytes.byteLength !== expected) return fail(400, 'size');
  // Each part carries its own hash, so a damaged upload is refused here instead of at import time.
  const hash = await sha256(bytes);
  if (hash !== request.headers.get('x-part-sha256')) return fail(400, 'hash');
  // A part stored under its own hash must be exactly those bytes.
  if (asset.parts && hash !== asset.parts[index]) return fail(400, 'hash');
  const key = partKey(asset, index);
  // Written once: an existing part is never replaced, so a second upload cannot damage a file others use.
  const existing = await bucket.head(key);
  const staged = 'pending/' + code + '/' + key;
  if ((await published(bucket, existing) && existing.size === expected) ||
      (await bucket.head(staged))?.size === expected) return json({ ok: true });
  if (!asset.parts && role !== 'maintainer') return fail(401, 'key');
  if (!fresh(pending)) return fail(409, 'expired');
  const slot = pending.assets.indexOf(asset) * parts(MAX_WORK_BYTES) + index;
  const rejected = await reserve(request, env, pending.role, code, expected, { slot });
  if (rejected) return rejected;
  const saved = await bucket.put(staged, bytes, { onlyIf: createOnly() });
  if (!saved && (await bucket.head(staged))?.size !== expected) return fail(503, 'contention');
  return json({ ok: true });
}

async function finishShare(request, env, code) {
  const role = await authorized(request, env);
  if (!role) return fail(401, 'key');
  const bucket = env.SHARE;
  const pending = await readJson(bucket, 'pending/' + code + '.json');
  const completed = await readJson(bucket, 'works/' + code + '.json');
  if (completed && !completed.deleted && completed.role === role) return json({ code });
  if (!fresh(pending)) return fail(404, 'not-found');
  if (pending.role !== role) return fail(401, 'key');
  // At most 64 + 49 parts. Even with owner checks and promotion we stay below
  // 1,000 internal R2 calls. Only one part is buffered at a time.
  const promotions = new Map();
  for (const asset of pending.assets) {
    for (let i = 0; i < parts(asset.size); i++) {
      const key = partKey(asset, i);
      const existing = await bucket.head(key);
      const size = partSize(asset.size, i);
      if (existing?.size === size && await published(bucket, existing)) continue;
      const staged = 'pending/' + code + '/' + key;
      if ((await bucket.head(staged))?.size !== size) return fail(409, 'incomplete');
      promotions.set(key, staged);
    }
  }
  const rejected = await reserve(request, env, role, code, 0, { seal: true });
  if (rejected) return rejected;
  // Record the complete plan before writing any public-prefix object. A
  // second finish can only shrink the plan as other shares publish parts.
  const recoveryKey = 'recovery/' + code + '.json';
  if (promotions.size) {
    const plan = JSON.stringify([...promotions.keys()]);
    if (!await bucket.put(recoveryKey, plan, { onlyIf: createOnly() })) {
      const saved = await readJson(bucket, recoveryKey);
      if (!Array.isArray(saved) || [...promotions.keys()].some(key => !saved.includes(key)))
        return fail(503, 'contention');
    }
  }
  for (const [key, staged] of promotions) {
    if (!fresh(pending)) return fail(409, 'expired');
    const part = await bucket.get(staged);
    if (!part) return fail(409, 'incomplete');
    const stored = await bucket.put(key, await part.arrayBuffer(), {
      onlyIf: createOnly(), customMetadata: { owner: code },
    });
    if (!stored) {
      const current = await bucket.head(key);
      if (current?.size !== part.size || (current.customMetadata?.owner !== code && !await published(bucket, current)))
        return fail(503, 'contention');
    }
  }
  if (!fresh(pending)) return fail(409, 'expired');
  // This single object makes the entire set visible. A deletion leaves a small
  // tombstone for other shares referencing the same immutable parts.
  const committed = await bucket.put('works/' + code + '.json', JSON.stringify({ ...pending, finishedAt: Date.now() }),
    { onlyIf: createOnly(), httpMetadata: { contentType: 'application/json' } });
  if (!committed) {
    const existing = await readJson(bucket, 'works/' + code + '.json');
    return existing?.deleteHash === pending.deleteHash ? json({ code }) : fail(409, 'sealed');
  }
  await bucket.delete(['pending/' + code + '.json', recoveryKey, ...promotions.values()]);
  return json({ code });
}

async function readShare(env, code) {
  const share = await readJson(env.SHARE, `works/${code}.json`);
  if (!share || share.deleted) return fail(404, 'not-found');
  return json({ v: 1, work: share.work, assets: share.assets, chunk: CHUNK });
}

// Stored bytes are served as downloads only, never as something a browser would render.
function partResponse(object) {
  return new Response(object.body, { headers: { 'content-type': 'application/octet-stream',
    'content-length': String(object.size), 'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff', 'content-disposition': 'attachment' } });
}

async function readPart(env, sha, index) {
  const object = await env.SHARE.get(`blobs/${sha}/${index}`);
  return await published(env.SHARE, object) ? partResponse(object) : fail(404, 'not-found');
}

async function readChunk(env, hash) {
  const object = await env.SHARE.get(`chunks/${hash}`);
  return await published(env.SHARE, object) ? partResponse(object) : fail(404, 'not-found');
}

// The author can make a code stop working. Parts stay, since other shares may use the same files.
async function deleteShare(request, env, code) {
  const token = request.headers.get('x-delete-token') ?? '';
  const share = await readJson(env.SHARE, `works/${code}.json`);
  if (!share || share.deleted) return fail(404, 'not-found');
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token) || await sha256(token) !== share.deleteHash) return fail(403, 'token');
  await env.SHARE.put(`works/${code}.json`, '{"deleted":true}');
  return json({ ok: true });
}

// The CodexPage update public key (scripts/update-public-key.xml), RSASSA-PKCS1-v1_5 with SHA-256.
const CATALOG_KEY = { kty: 'RSA', e: 'AQAB', n: '3SJvhdTY3luIaOomLIMcrPXLqocV5xuBNBZhO6TjZxXygBW9U7T3JM3KQFOCjtnaVKITfy3fqmeDoYy42nT6X8tLeeUAFRBXy_fVb1t4-N-vXtNnOFJHccjnxFhI4WhV6bKGwFwuMspraGfJAatP30LUM9LEdniKgWfLHXG2Iuofbtq7ckId86W9RjJzSXaj8v9JwH1vz-p1MORQElzSevBdZg4DdJZSpEBSePsqVbeaKF3O8yA_EvAYgcnYuzJStmbRsGp8t8vbc8B1nEpZ0Bs2hEW1K9rXtYMx65S4eljO2r5LGCK3wZC-hcCFu6GJirKKRfhdJWR3jpJfCK-HWw7mBoQdHsfR7CaFivNg6l0trkgA2lYmBvC3YXTS9yOvmxYwDi1rbnA3lVz8eC28MP1CkQW8_v-ZlfWF3wsssQEtbIqbur5iCXfZcFyuciK-a0H_KzngiCK9YcLbjxXgKztN4vvxkf7NuIbGDpGD1VyJtihmOkzJGcukHmZf2hkh', alg: 'RS256', ext: true };
const CATALOG_SCHEMA = 'codexpage-catalog/1';
const MAX_CATALOG = 1024 * 1024;

export { CATALOG_KEY };
export async function verifyCatalogSignature(text, signature, jwk = CATALOG_KEY) {
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const bytes = Uint8Array.from(atob(signature), char => char.charCodeAt(0));
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes, encoder.encode(text));
  } catch { return false; }
}

// Publishing needs no account key: only a catalog signed with the CodexPage update key is accepted, and an
// older catalog cannot replace a newer one.
async function publishCatalog(request, env) {
  const data = await bounded(request, MAX_CATALOG * 2);
  if (!data) return fail(413, 'too-large');
  const body = new TextDecoder().decode(data);
  if (body.length > MAX_CATALOG * 2) return fail(413, 'too-large');
  let input;
  try { input = JSON.parse(body); } catch { return fail(400, 'json'); }
  const index = typeof input?.index === 'string' ? input.index : '';
  const signature = typeof input?.signature === 'string' ? input.signature.trim() : '';
  if (!index || encoder.encode(index).length > MAX_CATALOG || !/^[A-Za-z0-9+/=]{100,1024}$/.test(signature)) return fail(400, 'shape');
  if (!await verifyCatalogSignature(index, signature)) return fail(403, 'signature');
  let parsed;
  try { parsed = JSON.parse(index); } catch { return fail(400, 'index'); }
  if (!Number.isSafeInteger(parsed?.sequence) || parsed.sequence < 1) return fail(400, 'sequence');
  let checks = 0;
  const generated = Date.parse(parsed?.generatedAt ?? '');
  if (parsed?.schema !== CATALOG_SCHEMA || !Number.isFinite(generated) || !Array.isArray(parsed.items)) return fail(400, 'index');
  for (const item of parsed.items) {
    for (const hash of [item?.sha256, item?.thumbnailSha256]) {
      if (!SHA.test(hash ?? '')) return fail(400, 'item');
    }
    for (const size of [item.size, item.thumbnailSize]) {
      if (!Number.isSafeInteger(size) || size <= 0 || size > 256 * 1024 * 1024) return fail(400, 'item');
    }
    checks += parts(item.size) + parts(item.thumbnailSize);
    if (checks > 450) return fail(413, 'too-large');
    const { need } = await missingParts(env.SHARE, [
      { sha256: item.sha256, size: Number(item.size) }, { sha256: item.thumbnailSha256, size: Number(item.thumbnailSize) }]);
    if (need.length) return json({ error: 'incomplete', need }, 409);
  }
  const key = 'catalog/signed.json';
  const current = await env.SHARE.get(key);
  if (current && JSON.parse(await current.text()).sequence >= parsed.sequence) return fail(409, 'stale');
  const onlyIf = current ? { etagMatches: current.etag } : createOnly();
  const saved = await env.SHARE.put(key, JSON.stringify({ index, signature, sequence: parsed.sequence }), { onlyIf });
  if (!saved) return fail(409, 'stale');
  return json({ ok: true, items: parsed.items.length });
}

async function readCatalog(env) {
  const signed = await readJson(env.SHARE, 'catalog/signed.json');
  if (signed) return json({ v: 1, index: signed.index, signature: signed.signature, chunk: CHUNK }, 200,
    { 'cache-control': 'public, max-age=300' });
  const [index, signature] = await Promise.all([env.SHARE.get('catalog/index.json'), env.SHARE.get('catalog/index.sig')]);
  if (!index || !signature) return fail(404, 'not-found');
  return json({ v: 1, index: await index.text(), signature: (await signature.text()).trim(), chunk: CHUNK }, 200,
    { 'cache-control': 'public, max-age=300' });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  if (path === '/v1/health' && method === 'GET') return json({ ok: true, v: 1, build: '20261217.3' });
  if (method !== 'GET' && path.startsWith('/v1/shares') && await authorized(request, env)) {
    const rejected = await limitWrites(request, env);
    if (rejected) return rejected;
  }
  if (path === '/v1/shares' && method === 'POST') return createShare(request, env);
  if (path === '/v1/catalog' && method === 'GET') return readCatalog(env);
  if (path === '/v1/catalog' && method === 'PUT') return publishCatalog(request, env);
  let match = /^\/v1\/shares\/(CP-[0-9A-Z]{14})$/.exec(path);
  if (match && CODE.test(match[1])) {
    if (method === 'GET') return readShare(env, match[1]);
    if (method === 'DELETE') return deleteShare(request, env, match[1]);
  }
  match = /^\/v1\/shares\/(CP-[0-9A-Z]{14})\/finish$/.exec(path);
  if (match && CODE.test(match[1]) && method === 'POST') return finishShare(request, env, match[1]);
  match = /^\/v1\/shares\/(CP-[0-9A-Z]{14})\/parts\/([a-f0-9]{64})\/(\d{1,4})$/.exec(path);
  if (match && CODE.test(match[1]) && method === 'PUT') return putPart(request, env, match[1], match[2], Number(match[3]));
  match = /^\/v1\/parts\/([a-f0-9]{64})\/(\d{1,4})$/.exec(path);
  if (match && method === 'GET') return readPart(env, match[1], Number(match[2]));
  match = /^\/v1\/chunks\/([a-f0-9]{64})$/.exec(path);
  if (match && method === 'GET') return readChunk(env, match[1]);
  return fail(404, 'route');
}

// The recovery lease prevents overlapping cron invocations from deleting an
// object after another invocation freed the key. It outlives the scheduled
// Worker execution limit. Replays after a crash always re-read ownership.
export async function sweepPromotions(bucket) {
  const token = randomText(16);
  const codes = [];
  const rejected = await editCounter(bucket, 'meta/usage.json', state => {
    codes.length = 0;
    const now = Date.now();
    if (state.sweep?.until > now) return unchanged;
    for (const [code, entry] of Object.entries(state.open ?? {})) {
      if (entry.sealed && entry.until <= now && CODE.test(code)) codes.push(code);
      if (codes.length >= 200) break;
    }
    if (!codes.length) return unchanged;
    state.sweep = { token, until: now + 20 * 60000 };
  });
  if (rejected || !codes.length) return;
  const retired = new Map();
  let operations = 0;
  for (const code of codes) {
    if (operations >= 500) break; // leave room for the final 113-part plan and counter retries
    const recoveryKey = 'recovery/' + code + '.json';
    const committed = await bucket.head('works/' + code + '.json');
    operations++;
    if (!committed) {
      const keys = await readJson(bucket, recoveryKey);
      operations++;
      if (keys !== null && (!Array.isArray(keys) || keys.length > MAX_ASSETS + parts(MAX_WORK_BYTES) ||
          keys.some(key => typeof key !== 'string' || !/^(chunks\/[a-f0-9]{64}|blobs\/[a-f0-9]{64}\/\d{1,4})$/.test(key))))
        continue; // malformed recovery data must not release the reservation
      const owned = [];
      for (const key of keys ?? []) {
        if ((await bucket.head(key))?.customMetadata?.owner === code) owned.push(key);
        operations++;
      }
      if (owned.length) { await bucket.delete(owned); operations++; }
    }
    // Deletion of a code leaves a tombstone. Its chunks are still referenced
    // and must remain charged. Remove the plan only after all deletes succeeded.
    await bucket.delete(recoveryKey);
    operations++;
    retired.set(code, !committed);
  }
  const failed = await editCounter(bucket, 'meta/usage.json', state => {
    if (state.sweep?.token !== token) return unchanged;
    for (const [code, refund] of retired) {
      const entry = state.open?.[code];
      if (!entry?.sealed) continue;
      if (refund) state.bytes -= entry.bytes;
      delete state.open[code];
    }
    if (!Number.isSafeInteger(state.bytes) || state.bytes < 0) throw new Error('invalid reservation');
    delete state.sweep;
  });
  if (failed) throw new Error('recovery contention');
}

export default {
  async scheduled(event, env) { await sweepPromotions(env.SHARE); },
  async fetch(request, env) {
    try { return await route(request, env); }
    catch { return fail(500, 'server'); }
  },
};
