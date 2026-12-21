import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import worker, { CHUNK } from '../cloud/minecodex-share/src/worker.mjs';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { cloudShareSize, createCloudClient, downloadWork, normalizeCloudCode, readCloudConfig, rememberCloudShare, saveCloudKey, uploadWork }
  from '../engine/minecodex/cloud-share.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { createMemoryBucket, startCloudServer, uploadKey } from './support/cloud-share-server.mjs';

const { key } = uploadKey();
const png = size => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), randomBytes(size - 8)]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function tempRoot(t, label) {
  const root = await mkdtemp(join(tmpdir(), `minecodex-cloud-${label}-`));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function workWithPicture(root, bytes) {
  const file = join(root, 'picture.png');
  await writeFile(file, bytes);
  const asset = await createAssetStore(root).importFile(file, ['image']);
  const work = { v: 1, meta: { name: '云端作品', author: '小王' }, theme: {},
    assets: [{ id: asset.id, name: '大图', kind: 'image', size: asset.size }],
    layers: [{ id: 'bg', type: 'media', props: { asset: asset.id } }, { id: 't1', type: 'text', props: { text: '你好' } }] };
  return { asset, work, created: await createWorkStore(root).create(work) };
}

const call = (env, path, init = {}) => worker.fetch(new Request(`https://share.test${path}`, init), env);
const authed = (extra = {}) => ({ authorization: `Bearer ${key}`, ...extra });

test('cloud codes are normalized for retyping and rejected when malformed', () => {
  assert.equal(normalizeCloudCode(' cp-7k2qx9m4abcdef '), 'CP-7K2QX9M4ABCDEF');
  assert.equal(normalizeCloudCode('CP7K2QX9M4ABCDEF'), 'CP-7K2QX9M4ABCDEF');
  assert.equal(normalizeCloudCode('CP-OIL2QX9M4ABCDE'), 'CP-0112QX9M4ABCDE');
  assert.equal(normalizeCloudCode('CP-7K2QX9M4ABCDEU'), null);
  assert.equal(normalizeCloudCode('MC1.abc'), null);
});

test('the service address must be https, or http on this computer for testing', async t => {
  const root = await tempRoot(t, 'config');
  const shipped = join(root, 'shipped.json');
  await writeFile(shipped, JSON.stringify({ v: 1, urls: ['http://example.com', 'https://share.example.workers.dev/', 'https://user:pw@x.test'] }));
  assert.deepEqual(await readCloudConfig(root, { packageFile: shipped }),
    { urls: ['https://share.example.workers.dev'], key: '', available: true });
  await assert.rejects(saveCloudKey(root, 'short'), /上传钥匙/);
  await saveCloudKey(root, key);
  await mkdir(join(root, 'minecodex'), { recursive: true });
  const user = JSON.parse(await readFile(join(root, 'minecodex', 'cloud.json'), 'utf8'));
  assert.equal(user.key, key);
  assert.equal((await readCloudConfig(root, { packageFile: join(root, 'missing.json') })).available, false);
});

test('the worker accepts uploads only with a key, checks every part, and serves finished shares', async () => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const bytes = png(CHUNK + 1000);
  const part = index => bytes.subarray(index * CHUNK, Math.min(bytes.length, (index + 1) * CHUNK));
  const asset = { id: 'aabc', sha256: sha(bytes), size: bytes.length, type: 'image/png', parts: [sha(part(0)), sha(part(1))] };
  const manifest = JSON.stringify({ work: { v: 1, meta: { name: '作品' }, theme: {}, layers: [] }, assets: [asset] });
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: manifest })).status, 401);
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: manifest, headers: { authorization: 'Bearer wrong_key_0123456789abc' } })).status, 401);
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: '{"work":1}', headers: authed() })).status, 400);
  // The shared key must list part hashes.
  const { parts: _, ...legacy } = asset;
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: JSON.stringify({ work: {}, assets: [legacy] }), headers: authed() })).status, 400);
  const huge = JSON.stringify({ work: {}, assets: [{ ...asset, size: 101 * 1024 * 1024, parts: Array(51).fill('a'.repeat(64)) }] });
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: huge, headers: authed() })).status, 413);
  const created = await (await call(env, '/v1/shares', { method: 'POST', body: manifest, headers: authed() })).json();
  assert.match(created.code, /^CP-[0-9A-HJKMNP-TV-Z]{14}$/);
  assert.deepEqual(created.need, [{ sha256: asset.sha256, parts: [0, 1] }]);
  const put = (index, body, hash = sha(body)) => call(env, `/v1/shares/${created.code}/parts/${asset.sha256}/${index}`,
    { method: 'PUT', body, headers: authed({ 'x-part-sha256': hash }) });
  assert.equal((await put(0, part(0), '0'.repeat(64))).status, 400);
  assert.equal((await put(1, part(0))).status, 400);
  assert.equal((await put(2, part(1))).status, 400);
  assert.equal((await put(0, part(0))).status, 200);
  assert.equal((await call(env, `/v1/shares/${created.code}/finish`, { method: 'POST', headers: authed() })).status, 409);
  assert.equal((await call(env, `/v1/shares/${created.code}`)).status, 404);
  assert.equal((await put(1, part(1))).status, 200);
  assert.equal((await call(env, `/v1/shares/${created.code}/finish`, { method: 'POST', headers: authed() })).status, 200);
  const share = await (await call(env, `/v1/shares/${created.code}`)).json();
  assert.deepEqual(share.assets, [asset]);
  assert.equal(share.deleteHash, undefined);
  const response = await call(env, `/v1/chunks/${sha(part(1))}`);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(part(1)));
  // Both the work record and the parts count.
  assert.ok(JSON.parse(env.SHARE.objects.get('meta/usage.json')).bytes > bytes.length + Buffer.byteLength(manifest));
  // The same picture in a second share is not uploaded again.
  const again = await (await call(env, '/v1/shares', { method: 'POST', body: manifest, headers: authed() })).json();
  assert.deepEqual(again.need, []);
  assert.equal((await call(env, `/v1/shares/${created.code}`, { method: 'DELETE', headers: { 'x-delete-token': 'x'.repeat(43) } })).status, 403);
  assert.equal((await call(env, `/v1/shares/${created.code}`, { method: 'DELETE', headers: { 'x-delete-token': created.deleteToken } })).status, 200);
  assert.equal((await call(env, `/v1/shares/${created.code}`)).status, 404);
  assert.equal((await call(env, '/v1/nothing')).status, 404);
});

test('the worker refuses new files once the storage limit is reached', async () => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash, MAX_TOTAL_BYTES: '1000' };
  const manifest = JSON.stringify({ work: {}, assets: [{ id: 'a1', sha256: 'a'.repeat(64), size: 2000, type: 'image/png', parts: ['b'.repeat(64)] }] });
  const response = await call(env, '/v1/shares', { method: 'POST', body: manifest, headers: authed() });
  assert.equal(response.status, 507);
  assert.equal((await response.json()).error, 'full');
});

test('a work and its pictures travel through the cloud and are verified on import', async t => {
  const server = await startCloudServer();
  t.after(() => server.close());
  const from = await tempRoot(t, 'from');
  const bytes = png(CHUNK * 2 + 4096);
  const { asset, created } = await workWithPicture(from, bytes);
  const fromStore = createAssetStore(from);
  const progress = [];
  const shared = await uploadWork({ client: createCloudClient({ urls: [server.url], key }), work: created.work, store: fromStore,
    onProgress: value => progress.push(value) });
  assert.match(shared.code, /^CP-/);
  assert.equal(shared.files, 1);
  assert.equal(shared.uploaded, bytes.length);
  assert.deepEqual(progress.at(-1), { stage: 'upload', done: bytes.length, total: bytes.length });

  const to = await tempRoot(t, 'to');
  const toStore = createAssetStore(to);
  const downloaded = await downloadWork({ client: createCloudClient({ urls: [server.url] }), code: shared.code.toLowerCase(), store: toStore });
  assert.equal(downloaded.files, 1);
  assert.equal(downloaded.work.layers[0].props.asset, asset.id);
  const saved = await readdir(join(to, 'minecodex', 'assets'));
  assert.deepEqual(saved, [`${sha(bytes)}.png`]);
  assert.ok((await readFile(join(to, 'minecodex', 'assets', saved[0]))).equals(bytes));

  // A damaged part on the server is caught and nothing is kept.
  const partKey = `chunks/${sha(bytes.subarray(CHUNK, 2 * CHUNK))}`;
  const damaged = Buffer.from(server.bucket.objects.get(partKey));
  damaged[10] ^= 0xff;
  server.bucket.objects.set(partKey, damaged);
  const other = await tempRoot(t, 'other');
  await assert.rejects(downloadWork({ client: createCloudClient({ urls: [server.url] }), code: shared.code, store: createAssetStore(other) }),
    /校验失败/);
  assert.deepEqual((await readdir(join(other, 'minecodex', 'assets'))).filter(name => !name.endsWith('.tmp')), []);
  await assert.rejects(downloadWork({ client: createCloudClient({ urls: [server.url] }), code: 'CP-0000000000000Z', store: toStore }),
    /不存在或已经失效/);
});

test('cloud shares keep referenced built-ins and hidden art, without sending unused asset metadata', async t => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const client = {
    hasKey: true,
    async request(route, { method, body, headers, expect } = {}) {
      const response = await call(env, route, { method, body, headers: authed(headers) });
      assert.ok(response.ok, route + ' returned ' + response.status);
      return expect === 'bytes' ? Buffer.from(await response.arrayBuffer()) : response.json();
    },
  };
  const bytes = png(120);
  const work = {
    v: 1, meta: { name: '切换后的作品' }, theme: {},
    assets: [
      { id: 'aold', kind: 'image', name: '已移除的本机图片.png' },
      { id: 'aslime', kind: 'image', name: '内置伙伴', builtin: 'slime' },
      { id: 'aspare', kind: 'image', name: '伙伴备选', data: 'data:image/png;base64,' + bytes.toString('base64') },
      { id: 'acat', kind: 'image', name: '上个主题的伙伴', builtin: 'cat' },
    ],
    layers: [
      { id: 'pet', type: 'sprite', props: { asset: 'aslime' } },
      { id: 'spare', type: 'media', visible: false, props: { asset: 'aspare' } },
    ],
  };
  const original = structuredClone(work);
  const store = createAssetStore(await tempRoot(t, 'references'));
  assert.deepEqual(await cloudShareSize(work, store), { bytes: bytes.length, count: 1, missing: [] });
  const { code, files } = await uploadWork({ client, work, store });
  assert.equal(files, 1);
  assert.deepEqual(work, original);
  const manifest = await client.request('/v1/shares/' + code);
  assert.deepEqual(manifest.assets.map(a => a.id), ['aspare']);
  assert.deepEqual(manifest.work.assets, [work.assets[1], { id: 'aspare', kind: 'image', name: '伙伴备选' }]);

  const received = await downloadWork({ client, code, store });
  const checked = validateWork(received.work);
  assert.ok(checked.ok);
  assert.equal(checked.work.assets[0].builtin, 'slime');
  assert.equal(checked.work.layers[0].props.asset, 'aslime');
  assert.equal(checked.work.layers[1].props.asset, 'a' + sha(bytes).slice(0, 16));
  assert.equal(checked.work.layers[1].visible, false);

  // Older codes could carry an unused entry with no corresponding file.
  manifest.work.assets.unshift(original.assets[0]);
  const legacy = { request: route => route === '/v1/shares/' + code ? manifest : client.request(route, { expect: 'bytes' }) };
  const previous = await downloadWork({ client: legacy, code, store });
  assert.deepEqual(validateWork(previous.work).work.layers, checked.work.layers);
});

test('a backup address is used when the first one cannot be reached', async t => {
  const server = await startCloudServer();
  t.after(() => server.close());
  const client = createCloudClient({ urls: ['http://127.0.0.1:9', server.url], timeoutMs: 3000 });
  assert.deepEqual(await client.request('/v1/health'), { ok: true, v: 1, build: '20261217.3' });
  await assert.rejects(createCloudClient({ urls: ['http://127.0.0.1:9'], timeoutMs: 2000 }).request('/v1/health'), /连不上/);
  assert.throws(() => createCloudClient({ urls: [] }), /还没有开通/);
});

async function runWorker(root, commands) {
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const out = [];
  child.stdout.setEncoding('utf8').on('data', chunk => out.push(chunk));
  child.stdin.end(commands.map(command => JSON.stringify(command)).join('\n') + '\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  return out.join('').trim().split('\n').map(line => JSON.parse(line));
}

test('the manager worker shares to the cloud and adopts a cloud code with progress lines', async t => {
  const server = await startCloudServer();
  t.after(() => server.close());
  const from = await tempRoot(t, 'share');
  const bytes = png(3 * 1024 * 1024);
  const { created } = await workWithPicture(from, bytes);
  await mkdir(join(from, 'minecodex'), { recursive: true });
  await writeFile(join(from, 'minecodex', 'cloud.json'), JSON.stringify({ v: 1, urls: [server.url] }));
  const [info, refused, shared] = await runWorker(from, [
    { kind: 'share-info', id: created.id },
    { kind: 'share-cloud', id: created.id, author: '小王', key: 'not_a_registered_key_000' },
    { kind: 'share-cloud', id: created.id, author: '小王', key },
  ].flatMap(command => [command]));
  assert.deepEqual({ ...info.data.cloud, hasKey: undefined }, { available: true, hasKey: undefined, bytes: bytes.length, files: 1 });
  assert.equal(refused.ok, false);
  assert.equal(refused.error, '上传钥匙无效，请向维护者确认。');
  // Progress lines come before the reply.
  const lines = await runWorker(from, [{ kind: 'share-cloud', id: created.id, author: '小王' }]);
  assert.ok(lines.slice(0, -1).every(line => line.progress?.stage === 'upload'));
  const reply = lines.at(-1);
  assert.equal(reply.ok, true, JSON.stringify(reply));
  assert.match(reply.data.code, /^CP-/);
  assert.ok(shared.progress || shared.ok);
  const savedKey = JSON.parse(await readFile(join(from, 'minecodex', 'cloud.json'), 'utf8')).key;
  assert.equal(savedKey, key);
  const tokens = JSON.parse(await readFile(join(from, 'minecodex', 'cloud-shares.json'), 'utf8'));
  assert.ok(tokens.shares.some(entry => entry.code === reply.data.code && entry.deleteToken));

  const to = await tempRoot(t, 'adopt');
  await mkdir(join(to, 'minecodex'), { recursive: true });
  await writeFile(join(to, 'minecodex', 'cloud.json'), JSON.stringify({ v: 1, urls: [server.url] }));
  const adopted = await runWorker(to, [{ kind: 'adopt', code: reply.data.code }]);
  const done = adopted.at(-1);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(done.data.files, 1);
  assert.equal(done.data.work.meta.license, 'remix');
  assert.ok(done.data.work.layers.every(layer => !layer.locked));
  assert.equal(done.data.work.meta.remixOf.author, '小王');
  assert.ok(adopted.slice(0, -1).some(line => line.progress?.stage === 'download'));
  const pictures = await readdir(join(to, 'minecodex', 'assets'));
  assert.deepEqual(pictures, [`${sha(bytes)}.png`]);
  const missing = await runWorker(to, [{ kind: 'adopt', code: 'CP-0000000000000Z' }]);
  assert.equal(missing.at(-1).error, '这个 CodexPage 码不存在或已经失效。');
});

test('delete tokens survive 200 long shares and an unreadable list is kept aside', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-shares-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const name = '很长的作品名字'.repeat(8);
  for (let index = 0; index < 200; index++) {
    await rememberCloudShare(root, { code: `CP-${String(index).padStart(6, '0')}`, deleteToken: 'x'.repeat(43), name, at: index });
  }
  const file = join(root, 'minecodex', 'cloud-shares.json');
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(saved.shares.length, 200);
  assert.equal(saved.shares[0].code, 'CP-000000');
  await writeFile(file, '{ broken');
  await rememberCloudShare(root, { code: 'CP-NEW001', deleteToken: 'y'.repeat(43), name: 'n', at: 1 });
  const names = await readdir(join(root, 'minecodex'));
  assert.ok(names.some(entry => entry.startsWith('cloud-shares.json.unreadable-')), 'unreadable list was overwritten');
});

test('shared parts cannot be replaced or pre-claimed, and file-hash parts need the maintainer key', async () => {
  const maintainer = uploadKey('maintainer');
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash, MAINTAINER_KEYS: maintainer.hash, DAILY_UPLOAD_BYTES: String(CHUNK * 3) };
  const good = png(1000);
  const evil = png(1000);
  // Someone claims the good file's hash but tries to store other bytes: the part key is the hash of the bytes.
  const claim = { id: 'a1', sha256: sha(good), size: 1000, type: 'image/png', parts: [sha(good)] };
  const created = await (await call(env, '/v1/shares', { method: 'POST', body: JSON.stringify({ work: {}, assets: [claim] }), headers: authed() })).json();
  const wrong = await call(env, `/v1/shares/${created.code}/parts/${sha(good)}/0`, { method: 'PUT', body: evil, headers: authed({ 'x-part-sha256': sha(evil) }) });
  assert.equal(wrong.status, 400);
  assert.equal(env.SHARE.objects.has(`chunks/${sha(good)}`), false);
  // The shared key cannot write the file-hash parts used by the cloud wallpaper catalog.
  const legacy = JSON.stringify({ work: {}, assets: [{ id: 'a1', sha256: sha(good), size: 1000, type: 'image/png' }] });
  assert.equal((await call(env, '/v1/shares', { method: 'POST', body: legacy, headers: authed() })).status, 400);
  const owner = { authorization: `Bearer ${maintainer.key}` };
  const catalog = await (await call(env, '/v1/shares', { method: 'POST', body: legacy, headers: owner })).json();
  const sneaky = await call(env, `/v1/shares/${catalog.code}/parts/${sha(good)}/0`, { method: 'PUT', body: good, headers: authed({ 'x-part-sha256': sha(good) }) });
  assert.equal(sneaky.status, 401);
  const stored = await call(env, `/v1/shares/${catalog.code}/parts/${sha(good)}/0`, { method: 'PUT', body: good, headers: { ...owner, 'x-part-sha256': sha(good) } });
  assert.equal(stored.status, 200);
  assert.equal((await call(env, `/v1/shares/${catalog.code}/finish`, { method: 'POST', headers: owner })).status, 200);
  // An existing part is never rewritten.
  const before = env.SHARE.objects.get(`blobs/${sha(good)}/0`);
  await call(env, `/v1/shares/${catalog.code}/parts/${sha(good)}/0`, { method: 'PUT', body: good, headers: { ...owner, 'x-part-sha256': sha(good) } });
  assert.equal(env.SHARE.objects.get(`blobs/${sha(good)}/0`), before);
  // The daily budget of the shared key stops large uploads.
  const big = png(CHUNK * 4);
  const bigParts = [0, 1, 2, 3].map(index => sha(big.subarray(index * CHUNK, (index + 1) * CHUNK)));
  const refused = await call(env, '/v1/shares', { method: 'POST', headers: authed(),
    body: JSON.stringify({ work: {}, assets: [{ id: 'a2', sha256: sha(big), size: big.length, type: 'image/png', parts: bigParts }] }) });
  assert.equal(refused.status, 429);
  assert.equal((await refused.json()).error, 'busy');
});

function downloadFixture(files) {
  const code = 'CP-7K2QX9M4ABCDEF';
  const chunk = 64;
  const chunks = new Map();
  const assets = files.map((bytes, i) => {
    const parts = [];
    for (let pos = 0; pos < bytes.length; pos += chunk) {
      const part = bytes.subarray(pos, pos + chunk);
      parts.push(sha(part));
      chunks.set('/v1/chunks/' + sha(part), part);
    }
    return { id: 'a' + i, sha256: sha(bytes), type: 'image/png', size: bytes.length, parts };
  });
  const work = { assets: assets.map(({ id }) => ({ id, name: id })), layers: assets.map(({ id }) => ({ props: { asset: id } })) };
  const manifest = { chunk, assets, work };
  const client = get => ({
    async request(route, options) {
      if (route === '/v1/shares/' + code) return structuredClone(manifest);
      assert.ok(chunks.has(route), 'Unexpected media request');
      return get(chunks.get(route), options);
    },
  });
  return { manifest, client, code };
}

test('asset writes distinguish a full disk from a download failure', async () => {
  const fixture = downloadFixture([png(34)]);
  const store = { async importChunks() { throw Object.assign(Error('PrivateFolder'),{code:'ENOSPC'}); } };
  await assert.rejects(downloadWork({client:fixture.client(bytes=>bytes),code:fixture.code,store}),
    error => error.code === 'adoption-error' && /磁盘空间/.test(error.message) && !/PrivateFolder/.test(error.message));
});

test('transient errors while reading the manifest and a media part recover independently', async t => {
  const bytes = png(34);
  const fixture = downloadFixture([bytes]);
  const store = createAssetStore(await tempRoot(t, 'transient'));
  let reads = 0, parts = 0;
  const client = createCloudClient({ urls: ['https://share.invalid'], fetch: async (url, options) => {
    assert.equal(options.method, 'GET');
    if (url.endsWith('/v1/shares/' + fixture.code)) {
      if (++reads === 1) throw new TypeError('connection interrupted');
      return Response.json(fixture.manifest);
    }
    if (++parts === 1) throw new DOMException('connection timed out', 'AbortError');
    return new Response(bytes);
  } });
  const progress = [];
  const result = await downloadWork({ client, code: fixture.code, store, onProgress: p => progress.push(p.done) });
  assert.equal(result.files, 1);
  assert.deepEqual([reads, parts], [2, 2]);
  assert.deepEqual(progress, [0, bytes.length]);
});

test('a missing share fails immediately and a persistent outage has a finite retry budget', async () => {
  const { code } = downloadFixture([]);
  for (const [reason, attempts] of [['not-found', 1], ['network', 3]]) {
    let count = 0;
    const client = createCloudClient({ urls: ['https://share.invalid'], fetch: async () => {
      count++;
      if (reason === 'network') throw new TypeError('offline');
      return Response.json({ error: reason }, { status: 404 });
    } });
    await assert.rejects(downloadWork({ client, code }), error => error.reason === reason);
    assert.equal(count, attempts);
  }
});

test('sharing reuses only complete local media, repairs damage, and counts cache hits once', async t => {
  const root = await tempRoot(t, 'local-media');
  const store = createAssetStore(root);
  const opening = png(157), cover = png(56);
  const fixture = downloadFixture([opening, cover]);
  const openingPath = join(root, 'minecodex', 'assets', sha(opening) + '.png');
  const amounts = [];
  const run = async expected => {
    let count = 0;
    amounts.length = 0;
    const client = fixture.client(bytes => { count++; return bytes; });
    const result = await downloadWork({ client, code: fixture.code, store, onProgress: ({ done }) => amounts.push(done) });
    assert.equal(count, expected);
    assert.equal(result.files, 2);
    assert.equal(result.bytes, 213);
    assert.equal(amounts[0], 0);
    assert.equal(amounts.at(-1), 213);
    assert.deepEqual(amounts, [...new Set(amounts)].sort((a, b) => a - b));
    assert.deepEqual(await readFile(openingPath), opening);
    assert.deepEqual(result.work.layers.map(l => l.props.asset), [opening, cover].map(bytes => 'a' + sha(bytes).slice(0, 16)));
  };
  await run(4);
  await run(0);
  // Same length and signature, different bytes.
  const broken = Buffer.from(opening);
  broken[broken.length - 1] ^= 1;
  await writeFile(openingPath, broken);
  await run(3);
  await writeFile(openingPath, opening.subarray(0, 90));
  await run(3);
  await run(0);
});

test('a matching filename and digest cannot bypass the declared media format', async t => {
  const root = await tempRoot(t, 'media-format'), store = createAssetStore(root);
  const wrong = Buffer.alloc(50);
  const fixture = downloadFixture([wrong]);
  const folder = join(root, 'minecodex', 'assets');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, sha(wrong) + '.png'), wrong);
  let requests = 0;
  const client = fixture.client(bytes => { requests++; return bytes; });
  await assert.rejects(downloadWork({ client, code: fixture.code, store }), /校验失败/);
  assert.equal(requests, 1);
});

test('independent downloads overlap in a bounded pool and keep layer order', { timeout: 30000 }, async t => {
  const store = createAssetStore(await tempRoot(t, 'concurrent'));
  const files = Array.from({ length: 7 }, (_, i) => png(39 + i));
  const fixture = downloadFixture(files);
  let waiting = 0, peak = 0, release;
  const firstBatch = new Promise(resolve => { release = resolve; });
  const client = fixture.client(async bytes => {
    waiting++;
    peak = Math.max(peak, waiting);
    if (waiting === 3) release();
    await firstBatch;
    waiting--;
    return bytes;
  });
  const result = await downloadWork({ client, code: fixture.code, store });
  assert.equal(peak, 3);
  assert.deepEqual(result.work.assets.map(a => a.size), files.map(f => f.length));
  assert.deepEqual(result.work.layers.map(l => l.props.asset), files.map(f => 'a' + sha(f).slice(0, 16)));
});

test('failed media cancels sibling requests and cleans up before returning', { timeout: 30000 }, async t => {
  const root = await tempRoot(t, 'abort'), store = createAssetStore(root);
  const fixture = downloadFixture([png(52), png(53), png(54), png(55)]);
  let requested = 0, cancelled = 0;
  const client = fixture.client((bytes, { signal }) => {
    if (++requested === 3) return Buffer.alloc(bytes.length);
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => { cancelled++; reject(signal.reason); }, { once: true });
    });
  });
  await assert.rejects(downloadWork({ client, code: fixture.code, store }), /校验失败/);
  assert.equal(requested, 3);
  assert.equal(cancelled, 2);
  assert.deepEqual(await readdir(join(root, 'minecodex', 'assets')), []);
});

test('duplicate asset ids are rejected before any media is requested', async t => {
  const fixture = downloadFixture([png(43), png(42)]);
  fixture.manifest.assets[1].id = fixture.manifest.assets[0].id;
  const store = createAssetStore(await tempRoot(t, 'repeated-id'));
  let calls = 0;
  const client = fixture.client(bytes => { calls++; return bytes; });
  await assert.rejects(downloadWork({ client, code: fixture.code, store }), e => e.reason === 'invalid');
  assert.equal(calls, 0);
});

test('precreated uploads race for the last part, staged data stays private and counters do not lose updates', async () => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const bytes = png(4096), hash = sha(bytes);
  const body = JSON.stringify({ work: {}, assets: [{ id: 'a1', sha256: hash, parts: [hash], size: bytes.length, type: 'image/png' }] });
  const start = async () => (await call(env, '/v1/shares', { method: 'POST', body, headers: authed() })).json();
  const usage = () => JSON.parse(env.SHARE.objects.get('meta/usage.json'));
  const jobs = await Promise.all(Array.from({ length: 6 }, start));
  assert.equal(Object.keys(usage().open).length, jobs.length);
  const before = usage().bytes;
  env.MAX_TOTAL_BYTES = before + bytes.length;
  const put = ({ code }) => call(env, '/v1/shares/' + code + '/parts/' + hash + '/0',
    { method: 'PUT', headers: authed({ 'x-part-sha256': hash }), body: bytes });
  const results = await Promise.all(jobs.map(put));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 507, 507, 507, 507, 507]);
  assert.equal(usage().bytes, env.MAX_TOTAL_BYTES);
  assert.equal(usage().daily, usage().bytes);
  assert.equal((await call(env, '/v1/chunks/' + hash)).status, 404);
  env.DAILY_UPLOAD_BYTES = env.MAX_TOTAL_BYTES;
  delete env.MAX_TOTAL_BYTES;
  assert.equal((await put(jobs[results.findIndex(r => r.status === 507)])).status, 429);
});

test('empty-asset records have per-IP byte and request budgets', async () => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash, IP_DAILY_BYTES: 1800, WRITES_PER_MINUTE: 2 };
  const start = ip => call(env, '/v1/shares', { method: 'POST', headers: authed({ 'CF-Connecting-IP': ip }),
    body: JSON.stringify({ work: { text: 'x'.repeat(1000) }, assets: [] }) });
  assert.equal((await start('a')).status, 201);
  assert.equal((await start('a')).status, 429);
  assert.equal((await (await start('a')).json()).error, 'rate');
  assert.equal((await start('b')).status, 201);
});

test('redirects are disabled, streaming limits apply even to errors and null works are refused', async () => {
  for (const status of [200, 400]) {
    const client = createCloudClient({ urls: ['https://example.test'], fetch: async (_, opts) => {
      assert.equal(opts.redirect, 'error');
      return new Response(new Uint8Array(2097153), { status });
    } });
    await assert.rejects(client.request('/'), e => e.reason === 'invalid');
  }
  await assert.rejects(downloadWork({ client: { request: async () => ({ chunk: CHUNK, work: null, assets: [] }) },
    code: 'CP-7K2QX9M4ABCDEF' }), e => e.reason === 'invalid');
});

test('a failed publication stays private, then only one cleanup refunds its storage, never its daily budget', async t => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const bytes = png(100), hash = sha(bytes);
  const body = JSON.stringify({ work: {}, assets: [{ id: 'a1', sha256: hash, parts: [hash], size: 100, type: 'image/png' }] });
  const { code } = await (await call(env, '/v1/shares', { method: 'POST', headers: authed(), body })).json();
  await call(env, '/v1/shares/' + code + '/parts/' + hash + '/0',
    { method: 'PUT', headers: authed({ 'x-part-sha256': hash }), body: bytes });
  const put = env.SHARE.put;
  env.SHARE.put = (key, ...args) => { if (key.startsWith('works/')) throw Error(); return put(key, ...args); };
  assert.equal((await call(env, '/v1/shares/' + code + '/finish', { method: 'POST', headers: authed() })).status, 500);
  assert.equal((await call(env, '/v1/chunks/' + hash)).status, 404);
  const key = 'chunks/' + hash;
  assert.ok(await env.SHARE.head(key));
  const usage = () => JSON.parse(env.SHARE.objects.get('meta/usage.json'));
  const daily = usage().daily;
  await worker.scheduled({}, env);
  assert.ok(await env.SHARE.head(key), 'the interrupted share can still retry');
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 3 * 86400000);
  let deletions = 0;
  const remove = env.SHARE.delete;
  env.SHARE.delete = async ids => {
    if ([ids].flat().includes(key)) deletions++;
    return remove(ids);
  };
  await Promise.all([worker.scheduled({}, env),worker.scheduled({}, env)]);
  await worker.scheduled({}, env);
  assert.equal(deletions, 1);
  assert.equal(await env.SHARE.head(key), null);
  assert.equal(await env.SHARE.head('recovery/'+code+'.json'), null);
  assert.equal(usage().bytes, 0);
  assert.equal(usage().daily, daily);
  assert.deepEqual(usage().open, {});
});

test('a lost finish reply is safe and the delete token is saved before finishing', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  let attempts = 0, saved;
  const client = createCloudClient({ urls: [cloud.url], key, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (url.endsWith('/finish')) {
      assert.ok(saved?.deleteToken);
      if (++attempts === 1) throw Error('lost');
    }
    return response;
  } });
  const result = await uploadWork({ client, store: { describe: async () => new Map() },
    work: { assets: [], layers: [] }, onCreated: entry => { saved = entry; } });
  assert.equal(attempts, 2);
  assert.equal(saved.code, result.code);
  assert.equal(saved.deleteToken, result.deleteToken);
});

test('concurrent duplicate writes and interrupted storage use one reservation, even at the limit', async () => {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const bytes = png(200), hash = sha(bytes);
  const body = JSON.stringify({ work: {}, assets: [{ id:'a1',sha256:hash,parts:[hash],size:bytes.length,type:'image/png' }] });
  const { code } = await (await call(env, '/v1/shares', { method:'POST',body,headers:authed() })).json();
  const usage = () => JSON.parse(env.SHARE.objects.get('meta/usage.json'));
  env.MAX_TOTAL_BYTES = usage().bytes + bytes.length;
  const write = () => call(env, '/v1/shares/' + code + '/parts/' + hash + '/0',
    { method:'PUT', headers:authed({'x-part-sha256':hash}),body:bytes });
  const put = env.SHARE.put;
  let interrupted = true;
  env.SHARE.put = (id,...args) => {
    if (interrupted && id.startsWith('pending/'+code+'/')) { interrupted = false; throw Error('storage interruption'); }
    return put(id,...args);
  };
  assert.equal((await write()).status,500);
  const results = await Promise.all(Array.from({ length:4 },write));
  assert.deepEqual(results.map(r=>r.status), [200,200,200,200]);
  assert.equal(usage().bytes,env.MAX_TOTAL_BYTES);
  assert.equal(usage().daily,env.MAX_TOTAL_BYTES);
  assert.equal((await call(env, '/v1/chunks/' + hash)).status,404);
  assert.equal((await call(env, '/v1/shares/' + code + '/finish', { method:'POST',headers:authed() })).status,200);
  assert.equal((await call(env, '/v1/chunks/' + hash)).status,200);
  assert.equal(usage().bytes,env.MAX_TOTAL_BYTES);
});

test('stale pending shares cannot finish and expired leases release only unfinished storage', async t => {
  const env = { SHARE:createMemoryBucket(), UPLOAD_KEYS:uploadKey().hash };
  const start = async () => (await call(env,'/v1/shares',{method:'POST',headers:authed(),body:'{"work":{},"assets":[]}'})).json();
  const finish = code => call(env,'/v1/shares/'+code+'/finish',{method:'POST',headers:authed()});
  const usage = () => JSON.parse(env.SHARE.objects.get('meta/usage.json'));
  const first = await start();
  const one = usage().bytes;
  assert.equal((await finish(first.code)).status,200);
  const second = await start();
  const now = Date.now();
  t.mock.method(Date,'now',()=>now+3*86400000);
  assert.equal((await finish(second.code)).status,404);
  await start();
  assert.equal(usage().bytes,2*one);
  assert.equal((await call(env,'/v1/shares/'+first.code)).status,200);
  await worker.scheduled({},env);
  assert.equal(usage().bytes,2*one);
  assert.equal(usage().open[first.code],undefined);
});

test('a malformed part plan cannot trigger arbitrary reads or repeated network requests', async () => {
  const bytes = png(100);
  const id = 'a1', sha256 = sha(bytes);
  const work = { layers:[{props:{asset:id}}], assets:[{id, data:'data:image/png;base64,'+bytes.toString('base64')}] };
  const store = {describe:async()=>new Map()};
  for (const need of [null, {}, [null], [{sha256,parts:[-1]}], [{sha256,parts:[1]}],
    [{sha256,parts:[0,0]}], [{sha256,parts:[0]}, {sha256,parts:[0]}]]) {
    let calls = 0;
    const client = {hasKey:true,request:async()=>{
      calls++;
      return {code:'CP-7K2QX9M4ABCDEF',deleteToken:'x'.repeat(43),chunk:CHUNK,need};
    }};
    await assert.rejects(uploadWork({client,store,work}), e => e.reason === 'invalid');
    assert.equal(calls,1);
  }
  let calls = 0;
  const client = {request:async()=>{calls++;return {chunk:1,work:{},assets:[{id,sha256,type:'image/png',size:99999999}]};}};
  await assert.rejects(downloadWork({client,store,code:'CP-7K2QX9M4ABCDEF'}),e=>e.reason === 'invalid');
  assert.equal(calls,1);
});

test('recovery retries a failed delete, leaves newer owners intact and preserves charges for deleted shares', async t => {
  const bucket = createMemoryBucket();
  const env = { SHARE: bucket, UPLOAD_KEYS: uploadKey().hash };
  const bad = 'CP-7K2QX9M4ABCDEF', valid = 'CP-7K2QX9M4ABCDEG';
  const a = 'chunks/' + sha('a'), b = 'chunks/' + sha('b');
  await bucket.put(a, 'a', {customMetadata: {owner:bad}});
  await bucket.put(b, 'b', {customMetadata: {owner:valid}});
  await bucket.put('recovery/'+bad+'.json',JSON.stringify([a,b]));
  await bucket.put('works/'+valid+'.json','{"deleted":true}');
  const open = Object.fromEntries([bad, valid].map(code=>[code,{bytes:100,sealed:true,until:1}]));
  await bucket.put('meta/usage.json',JSON.stringify({bytes:200,open}));
  const state = () => JSON.parse(bucket.objects.get('meta/usage.json'));
  const remove = bucket.delete;
  bucket.delete = async () => { throw new Error('interrupted'); };
  await assert.rejects(worker.scheduled({}, env),/interrupted/);
  assert.equal(state().bytes,200);
  assert.ok(await bucket.head('recovery/'+bad+'.json'));
  bucket.delete = remove;
  await worker.scheduled({}, env);
  assert.ok(await bucket.head(a), 'unexpired recovery lease');
  const now = Date.now();
  t.mock.method(Date,'now',()=>now+21*60000);
  await worker.scheduled({}, env);
  assert.equal(state().bytes,100);
  assert.deepEqual(state().open,{});
  assert.equal(await bucket.head(a),null);
  assert.equal((await call(env,'/v1/'+b)).status,200);
  assert.equal((await call(env,'/v1/shares/'+valid)).status,404);
});

test('largest manifest finish stays within the internal R2 operation budget even on promotion races', async () => {
  // Stub only payload storage. Count the real finish path, including owner
  // lookups, failed conditional writes, ledger retries and per-key cleanup.
  const bucket = createMemoryBucket();
  const env = { SHARE:bucket, UPLOAD_KEYS:uploadKey().hash };
  const code = 'CP-7K2QX9M4ABCDEF', other = 'CP-7K2QX9M4ABCDEG';
  const assets = [], sizes = new Map(), promoted = new Set();
  for (let n = 0; n < 64; n++) {
    const size = n===0 ? 100*1024*1024-63 : 1;
    const parts = [];
    for (let i = 0; i < Math.ceil(size/CHUNK); i++) {
      const id = sha(n+'#'+i);
      parts.push(id);
      sizes.set('chunks/'+id, Math.min(CHUNK,size-i*CHUNK));
    }
    assets.push({id:'a'+n,type:'image/png',size,parts,sha256:sha(String(n))});
  }
  assert.equal(sizes.size,113);
  await bucket.put('pending/'+code+'.json',JSON.stringify({assets,work:{},role:'shared',metered:true,createdAt:Date.now()}));
  await bucket.put('meta/usage.json',JSON.stringify({bytes:300000000,open:{[code]:{bytes:300000000,until:Date.now()+86400000}}}));
  const retries = new Map();
  const payload = new ArrayBuffer(CHUNK);
  let calls = 0;
  for (const op of ['head','get','put','delete']) {
    const actual = bucket[op];
    bucket[op] = async (key,...rest) => {
      calls += Array.isArray(key) ? key.length : 1;
      if (typeof key==='string' && key.startsWith('pending/'+code+'/chunks/')) {
        const size = sizes.get(key.slice(('pending/'+code+'/').length));
        return {size, arrayBuffer:async()=>size===CHUNK ? payload : new ArrayBuffer(size)};
      }
      if (sizes.has(key)) {
        if (op==='put') { promoted.add(key); return null; }
        return {size:sizes.get(key),customMetadata:{owner:other}};
      }
      if (key==='works/'+other+'.json') return promoted.size ? {size:1} : null;
      if (op==='put' && (key.startsWith('pending/rate/') || key==='meta/usage.json')) {
        const count = (retries.get(key)??0)+1;
        retries.set(key,count);
        if (count<12) return null;
      }
      return actual(key,...rest);
    };
  }
  const result = await call(env,'/v1/shares/'+code+'/finish',{method:'POST',headers:authed()});
  assert.equal(result.status,200);
  assert.equal(promoted.size,113);
  assert.ok(calls<1000,'R2 operations: '+calls);
});
