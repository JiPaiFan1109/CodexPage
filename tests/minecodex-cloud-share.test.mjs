import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { clientLimits } from './support/cloud-share-limits.mjs';
import worker, { CHUNK, MAX_WORK_BYTES, MAX_WORK_JSON } from '../cloud/minecodex-share/src/worker.mjs';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { cloudShareSize, createCloudClient, downloadWork, normalizeCloudCode, readCloudConfig, rememberCloudShare, saveCloudKey, uploadWork }
  from '../engine/minecodex/cloud-share.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { encodeWork } from '../engine/minecodex/share-code.mjs';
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
  // The manager recognizes codes itself before it asks the worker. Both use these samples.
  const samples = JSON.parse(readFileSync(new URL('./support/cloud-code-samples.json', import.meta.url), 'utf8'));
  for (const { text, code } of samples) assert.equal(normalizeCloudCode(text), code, text);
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
  assert.deepEqual(manifest.work.assets, [work.assets[1], { id: 'aspare', kind: 'image', name: '图片 1' }]);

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
  // An older work has a layer named after a sprite sheet that is no longer in it. Another one got its name from the user.
  const older = structuredClone(created.work), typed = 'my-custom-title-my-custom-title-12345678';
  Object.assign(older.layers[0], { part: 'mine', name: '某某的玩偶 副本' });
  older.layers.push({ ...older.layers[0], id: 'typed', name: typed, named: 'user' });
  const sharing = createWorkStore(from), current = await sharing.load(created.id);
  await sharing.save(created.id, current.revision, older);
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
  assert.deepEqual(done.data.work.assets.map(asset => asset.name), ['图片 1']);
  const pictureLayers = ({ data }) => data.work.layers.filter(layer => layer.type === 'media').map(layer => layer.name);
  assert.deepEqual(pictureLayers(done), ['图片 副本', typed]);
  assert.equal(done.data.work.meta.license, 'remix');
  assert.ok(done.data.work.layers.every(layer => !layer.locked));
  assert.equal(done.data.work.meta.remixOf.author, '小王');
  assert.ok(adopted.slice(0, -1).some(line => line.progress?.stage === 'download'));
  const pictures = await readdir(join(to, 'minecodex', 'assets'));
  assert.deepEqual(pictures, [`${sha(bytes)}.png`]);
  // These names are public now. Whoever got the work can pass it on as it is.
  const again = (await runWorker(to, [{ kind: 'share-cloud', id: done.data.id, author: '小李', key }])).at(-1);
  assert.equal(again.ok, true, JSON.stringify(again));
  const passedOn = (await runWorker(to, [{ kind: 'adopt', code: again.data.code }])).at(-1);
  assert.deepEqual(pictureLayers(passedOn), ['图片 副本', typed]);
  // A long code was made without looking at the names in it.
  const long = (await runWorker(to, [{ kind: 'adopt', code: encodeWork({ ...older, assets: [], layers: [older.layers[0]] }) }])).at(-1);
  assert.deepEqual(long.data.work.layers.map(layer => [layer.name, layer.named]), [['某某的玩偶 副本', undefined]]);
  const missing = await runWorker(to, [{ kind: 'adopt', code: 'CP-0000000000000Z' }]);
  assert.equal(missing.at(-1).error, '这个 CodexPage 码不存在或已经失效。');
});

test('an imported work is passed on without the names of files, and its pictures are counted anew', async t => {
  const server = await startCloudServer();
  t.after(() => server.close());
  const root = await tempRoot(t, 'again'), store = createAssetStore(root);
  const pictures = [];
  for (const name of ['某某合同.png', '某某的照片.png', '某某.png']) {
    await writeFile(join(root, name), png(100 + pictures.length));
    const { url, ...asset } = await store.importFile(join(root, name), ['image']);
    pictures.push(asset);
  }
  await writeFile(join(root, 'minecodex', 'cloud.json'), JSON.stringify({ v: 1, urls: [server.url], key }));
  const typed = 'my-custom-title-my-custom-title-12345678';
  const layer = (id, asset, name, named) => ({ id, type: 'media', part: 'mine', name, ...named && { named }, props: { asset: asset.id } });
  const work = { v: 1, meta: { name: '作品' }, theme: {}, assets: pictures.slice(0, 2), layers: [
    layer('one', pictures[0], pictures[0].name, 'file'), layer('two', pictures[1], pictures[1].name, 'file'),
    layer('copy', pictures[1], pictures[1].name + ' 副本', 'file'), layer('typed', pictures[1], typed, 'user')] };
  const published = code => JSON.parse(server.bucket.objects.get('works/' + code + '.json'));
  const names = ({ layers }) => layers.map(layer => layer.name);
  const adopt = async code => (await runWorker(root, [{ kind: 'adopt', code }])).at(-1).data;
  const share = async id => (await runWorker(root, [{ kind: 'share-cloud', id, author: '小李' }])).at(-1).data.code;
  const { code } = await uploadWork({ client: createCloudClient({ urls: [server.url], key }), work: validateWork(work).work, store });
  const adopted = await adopt(code);
  assert.deepEqual(names(adopted.work), ['图片 1', '图片 2', '图片 2 副本', typed]);
  assert.deepEqual(names(published(await share(adopted.id)).work), names(adopted.work));
  // The first picture goes and another one comes. A number still tells which picture a layer shows.
  const { revision } = await createWorkStore(root).load(adopted.id);
  await createWorkStore(root).save(adopted.id, revision, { ...adopted.work, assets: [adopted.work.assets[1], pictures[2]],
    layers: [...adopted.work.layers.slice(1), layer('own', pictures[2], pictures[2].name, 'file')] });
  const counted = published(await share(adopted.id)).work;
  assert.deepEqual(counted.assets.map(asset => asset.name), ['图片 1', '图片 2']);
  assert.deepEqual(names(counted), ['图片 1', '图片 1 副本', typed, '图片 2']);
  // A layer that shows another picture by now is counted with that one, whether the first one is still in the work or not.
  // One that shows none any more has no number.
  const kept = adopted.work.assets.slice(0, 1);
  for (const [asset, first, name] of [[pictures[2].id, kept, '图片 2'], [pictures[2].id, [], '图片 2'], [null, kept, '图片']]) {
    const { id, work } = await adopt(code), { revision } = await createWorkStore(root).load(id);
    const layers = structuredClone(work.layers); layers[0].props.asset = asset;
    await createWorkStore(root).save(id, revision, { ...work, assets: [...first, work.assets[1], pictures[2]], layers });
    const exchanged = published(await share(id)).work;
    assert.deepEqual(names(exchanged), [name, '图片 1', '图片 1 副本', typed]);
    assert.deepEqual(exchanged.layers.map(layer => layer.named), [undefined, undefined, undefined, 'user']);
  }
  // Versions before 4.3.0 published a work as it was. The names of files in such a code go no further.
  const record = published(code), old = structuredClone(work);
  old.layers.push(layer('left', pictures[0], '某某的旧照片'), layer('cut', pictures[0], '某'.repeat(40)));
  for (const layer of old.layers) delete layer.named;
  server.bucket.objects.set('works/' + code + '.json', Buffer.from(JSON.stringify({ ...record, work: old })));
  const older = await adopt(code);
  assert.deepEqual(names(older.work), names(old));
  const passedOn = published(await share(older.id)).work;
  assert.doesNotMatch(JSON.stringify(passedOn), /某|\.png/);
  assert.deepEqual(names(passedOn), ['图片 1', '图片 2', '图片 2 副本', '图片', '图片', '图片']);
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
  const work = { v: 1, meta: {}, theme: {}, assets: assets.map(({ id }) => ({ id, name: id })), layers: assets.map(({ id }) => ({ props: { asset: id } })) };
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
  for (const [reason, attempts] of [['not-found', 1], ['network', 4]]) {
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

test('one stall that hits three downloads at once counts once, while repeated stalls still end the transfer', { timeout: 30000 }, async t => {
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  const run = async (name, stalls) => {
    const store = createAssetStore(await tempRoot(t, name));
    const fixture = downloadFixture([png(60), png(61), png(62)]);
    let requests = 0, waiting = [];
    const client = fixture.client(async bytes => {
      if (++requests > stalls * 3) return bytes;
      // All three wait for an answer over the same four and a half minutes.
      await new Promise(resolve => {
        waiting.push(resolve);
        if (waiting.length === 3) { clock += 270000; waiting.forEach(go => go()); waiting = []; }
      });
      throw Object.assign(Error('no answer'), { code: 'adoption-error', reason: 'network', transient: true });
    });
    return downloadWork({ client, code: fixture.code, store }).then(result => result.files, error => error.reason);
  };
  assert.equal(await run('stall', 1), 3);
  assert.equal(await run('stalls', 3), 'network');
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

// `change` may answer a request itself; `send` passes it on to the service.
function flakyClient(cloud, change) {
  const seen = [];
  return { seen, client: createCloudClient({ urls: [cloud.url], key, fetch: async (url, init) => {
    const step = init.method + ' ' + new URL(url).pathname.replace(/CP-\w+|[a-f0-9]{64}/g, '*');
    seen.push(step);
    return await change(step, seen.filter(entry => entry === step).length, () => fetch(url, init)) ?? fetch(url, init);
  } }) };
}

test('a short outage and single server errors neither fail nor repeat a charge when sharing and importing', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const root = await tempRoot(t, 'outage');
  const { created } = await workWithPicture(root, png(CHUNK * 2 + 500));
  const share = { work: created.work, store: createAssetStore(root) };
  const usage = () => JSON.parse(cloud.bucket.objects.get('meta/usage.json'));
  const plain = await startCloudServer();
  t.after(() => plain.close());
  await uploadWork({ ...share, client: createCloudClient({ urls: [plain.url], key }) });
  const expected = JSON.parse(plain.bucket.objects.get('meta/usage.json'));

  let back;
  const { client } = flakyClient(cloud, async (step, time, send) => {
    if (step.startsWith('PUT') && time > 1) {
      back ??= Date.now() + 1000;
      if (Date.now() < back) throw new TypeError('fetch failed');
    }
    // The service stored the part, but its answer never arrived.
    if (step.startsWith('PUT') && time === 1) { await send(); return new Response('error code: 520', { status: 520 }); }
    if (step.endsWith('/finish') && time === 1) return new Response('<html>', { status: 503 });
  });
  const { code } = await uploadWork({ ...share, client });
  assert.deepEqual([usage().bytes, usage().daily, Object.values(usage().starts)], [expected.bytes, expected.daily, [1]]);

  const other = await tempRoot(t, 'outage-import');
  const importer = flakyClient(cloud, (step, time) => time === 1 ? new Response('<html>', { status: step.endsWith('*') ? 503 : 520 }) : undefined);
  const imported = await downloadWork({ client: importer.client, code, store: createAssetStore(other) });
  assert.equal(imported.files, 1);
  assert.equal(importer.seen.length, 6);
});

test('a new share is requested again only when the first request certainly had no effect', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const work = { assets: [], layers: [] }, store = { describe: async () => new Map() };
  const pending = () => [...cloud.bucket.objects.keys()].filter(name => /^(pending|works)\/CP-/.test(name)).length;
  const attempt = async change => {
    const { client, seen } = flakyClient(cloud, (step, time, send) => step === 'POST /v1/shares' ? change(time, send) : undefined);
    const result = await uploadWork({ client, work, store }).then(() => 'ok', error => error.reason);
    return [result, seen.filter(step => step === 'POST /v1/shares').length];
  };
  // Nobody listens on this port, so the connection cannot be opened.
  const closed = await startCloudServer();
  await closed.close();
  assert.deepEqual(await attempt(time => time === 1 ? fetch(closed.url + '/v1/shares', { method: 'POST', body: '{}' }) : undefined), ['ok', 2]);
  assert.deepEqual(await attempt(time => time === 1 ? Response.json({ error: 'contention' }, { status: 503 }) : undefined), ['ok', 2]);
  assert.equal(pending(), 2);
  // The share exists, but the answer was lost.
  assert.deepEqual(await attempt(async (time, send) => { await send(); throw new TypeError('fetch failed'); }), ['network', 1]);
  assert.deepEqual(await attempt(async (time, send) => { await send(); return new Response('<html>', { status: 520 }); }), ['server', 1]);
  assert.equal(pending(), 4);
});

test('final answers are not retried and an outage during an upload ends after four attempts', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const root = await tempRoot(t, 'final');
  const { created } = await workWithPicture(root, png(5000));
  const upload = async answer => {
    const { client, seen } = flakyClient(cloud, step => step.startsWith('PUT') ? answer() : undefined);
    const reason = await uploadWork({ client, work: created.work, store: createAssetStore(root) }).then(() => 'ok', error => error.reason);
    return [reason, seen.filter(step => step.startsWith('PUT')).length];
  };
  for (const [status, error] of [[401, 'key'], [404, 'not-found'], [413, 'too-large'], [429, 'busy'], [507, 'full']]) {
    assert.deepEqual(await upload(() => Response.json({ error }, { status })), [error, 1]);
  }
  assert.deepEqual(await upload(() => { throw new TypeError('fetch failed'); }), ['network', 4]);
  assert.deepEqual(await upload(() => { throw new DOMException('aborted', 'AbortError'); }), ['timeout', 2]);
});

test('a share is made only when the service confirms its code, or lists it completely after the answer was lost', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const root = await tempRoot(t, 'confirmed');
  const { created } = await workWithPicture(root, png(700));
  const upload = async change => {
    const { client, seen } = flakyClient(cloud, change);
    const { code } = await uploadWork({ client, work: created.work, store: createAssetStore(root) });
    return [code, seen.at(-1)];
  };
  const unconfirmed = { code: 'adoption-error', message: 'CodexPage 云端没有确认这次分享，请重试。' };
  for (const answer of [null, {}, { error: 'server' }, { code: 'CP-7K2QX9M4ABCDEF' }]) {
    await assert.rejects(upload(step => step.endsWith('/finish') ? Response.json(answer) : undefined), unconfirmed, JSON.stringify(answer));
  }
  // Older services forget an upload once it is finished, and their lists have no part hashes.
  const older = change => async (step, time, send) => {
    if (step === 'GET /v1/shares/*') {
      const share = await (await send()).json();
      return Response.json(change({ ...share, assets: share.assets.map(({ parts, ...asset }) => asset) }));
    }
    if (!step.endsWith('/finish')) return;
    if (time > 1) return Response.json({ error: 'not-found' }, { status: 404 });
    await send();
    throw new TypeError('fetch failed');
  };
  const [code, last] = await upload(older(share => share));
  assert.match(code, /^CP-/);
  assert.equal(last, 'GET /v1/shares/*');
  for (const change of [() => null, () => ({}), share => ({ ...share, assets: undefined }), share => ({ ...share, assets: [] }),
    share => ({ ...share, assets: [null] }), share => ({ ...share, assets: [{ ...share.assets[0], sha256: sha('') }] }),
    share => ({ ...share, assets: [{ ...share.assets[0], id: 'aother' }] }), share => ({ ...share, assets: [...share.assets, { id: 'aother' }] }),
    share => ({ ...share, assets: [{ ...share.assets[0], size: 1 }] }), share => ({ ...share, assets: [{ ...share.assets[0], type: 'image/jpeg' }] }),
    share => ({ ...share, work: undefined }), share => ({ ...share, work: { ...share.work, layers: [] } })]) {
    await assert.rejects(upload(older(change)), unconfirmed, String(change));
  }
});

test('a damaged local file is named before anything is sent, and one that changes during the upload stops it', async t => {
  const root = await tempRoot(t, 'damaged');
  const bytes = png(CHUNK + 700);
  const { created } = await workWithPicture(root, bytes);
  const file = join(root, 'minecodex', 'assets', sha(bytes) + '.png');
  const broken = Buffer.from(bytes);
  broken[CHUNK + 5] ^= 1;
  const work = { ...created.work, assets: created.work.assets.map(entry => ({ ...entry, name: '海边.png' })) };
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const upload = change => uploadWork({ client: createCloudClient({ urls: [cloud.url], key }), work, store: createAssetStore(root), onCreated: change });
  const damaged = { code: 'adoption-error', reason: 'damaged-asset',
    message: '素材“海边.png”已损坏或无法读取，请在编辑器里重新添加后再分享。' };
  for (const content of [broken, bytes.subarray(0, CHUNK)]) {
    await writeFile(file, content);
    await assert.rejects(upload(), damaged);
  }
  assert.equal(cloud.requests, 0);
  // Adding the picture again repairs the stored file.
  await createAssetStore(root).importFile(join(root, 'picture.png'), ['image']);
  await assert.rejects(upload(() => writeFile(file, broken)), damaged);
  assert.equal([...cloud.bucket.objects.keys()].some(name => name.startsWith('works/')), false);
  await createAssetStore(root).importFile(join(root, 'picture.png'), ['image']);
  assert.match((await upload()).code, /^CP-/);
});

function memoryCloud() {
  const env = { SHARE: createMemoryBucket(), UPLOAD_KEYS: uploadKey().hash };
  const requests = [];
  const client = createCloudClient({ urls: ['https://share.test'], key, fetch(url, init) {
    requests.push(init.body);
    return worker.fetch(new Request(url, init), env);
  } });
  return { client, bucket: env.SHARE, requests };
}

test('the file names of this computer stay out of a shared work, while the names of theme pictures are kept', async t => {
  const { client, bucket } = memoryCloud();
  const root = await tempRoot(t, 'names');
  const store = createAssetStore(root);
  const add = async (name, bytes, kind = 'image') => {
    await writeFile(join(root, name), bytes);
    const { url, ...asset } = await store.importFile(join(root, name), [kind]);
    return asset;
  };
  const long = '某某体检报告'.repeat(12);
  const photo = await add('某某体检报告.png', png(90));
  const report = await add(long + '.png', png(91));
  const clip = await add('某某的婚礼.mp4', Buffer.concat([Buffer.from('00000018667479706d703432', 'hex'), randomBytes(80)]), 'video');
  const replaced = await add('某某的旧照片.png', png(92));
  const theme = await add('校徽.png', png(93));
  theme.name = '北京理工大学校徽（官方 VI）';
  // Another file of the same name, from another folder.
  const twin = { ...await add('某某体检报告 2.png', png(94)), name: photo.name };
  const layer = (id, name, asset) => ({ id, type: 'media', name, props: { asset: asset.id } });
  const { work } = validateWork({ v: 1, meta: { name: '周末' }, theme: {}, assets: [replaced, theme, photo, clip, report, twin],
    layers: [layer('l1', photo.name, photo), layer('l2', report.name, report), layer('l3', clip.name, clip), layer('l4', theme.name, theme),
      layer('l5', '我起的名字', photo),
      // Named after files that were exchanged for another one, or removed from the work.
      layer('l6', replaced.name, photo), layer('l7', '某某的合影.jpg', photo),
      // The number is the one of the picture that a layer shows by now, whichever one it was named after.
      layer('l8', twin.name, twin), layer('l9', photo.name + ' 副本', clip), layer('l10', clip.name, report),
      layer('l11', photo.name, theme), layer('l12', '图片 7', theme), layer('l13', replaced.name + ' 副本', clip),
      layer('l14', clip.name, {}), layer('l15', '视频 3', {}),
      // An earlier share gave these names. The kind follows the picture as well.
      layer('l16', '图片', clip), layer('l17', '视频 副本', photo),
      // Somebody typed these. No layer without a picture is named after one.
      { id: 'l18', type: 'text', name: '图片 3', props: {} }, { id: 'l19', type: 'clock', name: '视频 1 副本', props: {} }] });
  const original = structuredClone(work);
  const { code } = await uploadWork({ client, work, store,
    publicNames: new Set([theme.id + ' ' + theme.name]) });
  assert.deepEqual(work, original);
  for (const [name, content] of bucket.objects) {
    if (name.endsWith('.json')) assert.doesNotMatch(content.toString('utf8'), /某某|\.png|\.mp4|\.jpg/, name);
  }
  const recipient = createAssetStore(await tempRoot(t, 'names-to'));
  const received = await downloadWork({ client, code, store: recipient });
  const { work: opened } = validateWork(received.work);
  assert.deepEqual(opened.assets.map(asset => asset.name), [theme.name, '图片 1', '视频 1', '图片 2', '图片 3']);
  assert.deepEqual(opened.layers.map(entry => entry.name), ['图片 1', '图片 2', '视频 1', theme.name, '我起的名字', '图片', '图片',
    '图片 3', '视频 1 副本', '图片 2', '图片', '图片', '视频 副本', '视频', '视频', '视频', '图片 副本', '图片 3', '视频 1 副本']);
  // Only the layer named after the public asset would be renamed without the original theme installed.
  assert.deepEqual(opened.layers.filter(entry => entry.named).map(entry => entry.id), ['l4']);
  const again = await uploadWork({ client, work: opened, store: recipient });
  const passed = await client.request('/v1/shares/' + again.code);
  for (const i of [3, 4, 17, 18]) assert.equal(passed.work.layers[i].name, opened.layers[i].name);
  assert.deepEqual(opened.layers.map(entry => entry.props.asset), original.layers.map(entry => entry.props.asset));
});

// The shipped editor makes these layers, so they carry the names it really writes.
async function editorPage() {
  const html = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
  const part = (from, to) => {
    const start = html.indexOf(from), end = html.indexOf(to, start);
    assert.ok(start >= 0 && end > start, from);
    return html.slice(start, end);
  };
  const S = { work: { v: 1, meta: { name: '周末' }, theme: {}, assets: [], layers: [], params: [] }, undo: [], redo: [], sel: null, scene: 'home' };
  const page = vm.createContext({ S, assetLimit: 64, inScene: () => true, toast() {}, save() {}, draw() {}, renderLeft() {}, dismissUndoNotice() {},
    h: () => ({ value: page.typed }), bindInlineEditor: (field, done) => done(true) });
  vm.runInContext([part('const uid=', 'const RM='), part('const TYPES=', 'const LAUNCH='), part('function W(', 'function dismissUndoNotice('),
    part('function snap(', 'let statusProgress'), part('function renameRow(', '/* add popover */'),
    part('function addLayer(', 'function removeLayer('), part('function dupLayer(', '/* assets */'),
    part('function dropAsset(', '/* ================= inspector')].join('\n'), page);
  // The user types another name for the selected layer.
  const rename = name => {
    page.typed = name;
    page.renameRow({ stopPropagation() {}, currentTarget: { replaceWith() {} } }, page.selL());
  };
  return { S, page, rename };
}

test('looking at the name of a layer does not turn a file name that was cut off into a typed one', async () => {
  const { S, page, rename } = await editorPage();
  S.work.assets.push({ id: 'a0123456789abcdef', kind: 'image', name: 'client-2026-12-private-record-project-A draft.png' });
  page.useAsset(S.work.assets[0]);
  // Saving cuts the name off after 40 characters, here behind a space, which the name field leaves out.
  S.work = validateWork(JSON.parse(JSON.stringify(S.work))).work;
  S.sel = S.work.layers[0].id;
  const { name } = page.selL();
  assert.equal(name, 'client-2026-12-private-record-project-A ');
  rename(name);
  assert.deepEqual([page.selL().name, page.selL().named, S.undo.length], [name, 'file', 1]);
  // What is typed after the 40th character is not saved, so this still is the name of the file.
  rename(name + '合同');
  assert.deepEqual([page.selL().name, page.selL().named, S.undo.length], [name, 'file', 1]);
  rename('夏天');
  assert.deepEqual([page.selL().name, page.selL().named], ['夏天', 'user']);
  // Before it is saved, the whole name of the file is there.
  S.sel = null;
  page.useAsset(S.work.assets[0]);
  rename(page.selL().name);
  assert.deepEqual([page.selL().name, page.selL().named, S.undo.length], [S.work.assets[0].name, 'file', 3]);
  rename(page.selL().name.replace('.png', ''));
  assert.deepEqual([page.selL().name, page.selL().named], [name.trim(), 'file']);
});

test('characters removed on save cannot turn an unchanged file name into a typed one', async () => {
  const { S, page, rename } = await editorPage();
  S.work.assets.push({ id: 'a1', kind: 'image', name: '项目委托人.png' });
  page.useAsset(S.work.assets[0]);
  rename('\u202a项目委托人.png\u202c');
  const [saved] = validateWork(JSON.parse(JSON.stringify(S.work))).work.layers;
  assert.deepEqual([saved.name, saved.named], ['项目委托人.png', 'file']);
});

async function sharedManifest(work, publicNames) {
  const code = 'CP-7K2QX9M4ABCDEF';
  let shared;
  const client = { hasKey: true, async request(route, options) {
    if (route === '/v1/shares') shared = JSON.parse(options.body).work;
    return { code, chunk: CHUNK, need: [], deleteToken: key };
  } };
  await uploadWork({ client, work, store: { describe: async () => new Map() }, publicNames });
  return shared;
}

const video = Buffer.from('000000186674797069736f6d0000000069736f6d6d703432', 'hex');
const inline = (type, bytes) => 'data:' + type + ';base64,' + bytes.toString('base64');

test('an MC1 with a stale picture record shares the actual video once, without editing the original', async t => {
  const root = await tempRoot(t, 'mc1'), store = createAssetStore(root);
  await writeFile(join(root, '地球.mp4'), video);
  const { id } = await store.importFile(join(root, '地球.mp4'), ['video']);
  const code = encodeWork({ v: 1, meta: {}, theme: {}, assets: [{ id, name: '地球.mp4' }],
    layers: ['front', 'back'].map(name => ({ id: name, type: 'media', part: 'mine', name: '地球.mp4',
      visible: name === 'front', props: { asset: id } })) });
  const [{ data }] = await runWorker(root, [{ kind: 'adopt', code }]);
  assert.equal(data.work.assets[0].kind, 'image');
  const { client } = memoryCloud();
  const original = structuredClone(data.work);
  const share = await uploadWork({ client, work: data.work, store });
  assert.deepEqual(data.work, original);
  const manifest = await client.request('/v1/shares/' + share.code);
  assert.deepEqual(manifest.assets.map(a => a.type), ['video/mp4']);
  assert.deepEqual(manifest.work.assets.map(a => [a.kind, a.name]), [['video', '视频 1']]);
  assert.deepEqual(manifest.work.layers.map(l => l.name), ['视频 1', '视频 1']);
  const to = createAssetStore(await tempRoot(t, 'video-to'));
  const received = await downloadWork({ client, code: share.code, store: to });
  assert.deepEqual(validateWork(received.work).work.layers.map(l => l.props.asset), [id, id]);
  assert.equal(received.work.assets[0].kind, 'video');
});

test('any incompatible use or unlisted asset stops sharing before the first request', async t => {
  const { client, requests } = memoryCloud(), store = createAssetStore(await tempRoot(t, 'incompatible'));
  const clip = { id: 'av', name: '地球.mp4', kind: 'image', data: inline('video/mp4', video) };
  const first = { id: 'ai', name: '照片', kind: 'image', data: inline('image/png', png(50)) };
  const original = { v: 1, meta: {}, theme: {}, assets: [first, clip], layers: [
    { id: 'picture', type: 'media', props: { asset: 'ai' } }, { id: 'front', type: 'media', props: { asset: 'av' } }] };
  for (const type of ['sprite', 'sendButton']) {
    const work = { ...original, layers: [...original.layers, { id: 'still', type, visible: false, props: { asset: 'av', icon: 'image' } }] };
    await assert.rejects(uploadWork({ client, work, store }), { code: 'adoption-error', message: /地球\.mp4.*视频.*编辑器.*重新添加/ });
  }
  const unlisted = { ...original, assets: [first] };
  await assert.rejects(uploadWork({ client, work: unlisted, store }), /front.*编辑器.*重新添加/);
  const moving = { ...original, assets: [{ ...first, anim: true }],
    layers: [{ id: 'btn', type: 'sendButton', props: { asset: 'ai', icon: 'image' } }] };
  await assert.rejects(uploadWork({ client, work: moving, store }), /照片.*动图.*静态图片.*重新添加/);
  assert.equal(requests.length, 0);
});

test('the first part must actually be importable, even when its hash matches the stored name', async t => {
  const root = await tempRoot(t, 'header'), store = createAssetStore(root);
  const bytes = Buffer.alloc(40), id = 'a' + sha(bytes).slice(0, 16);
  const folder = join(root, 'minecodex', 'assets');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, sha(bytes) + '.png'), bytes);
  let calls = 0;
  const work = { v: 1, meta: {}, theme: {}, assets: [{ id, kind: 'image', name: '海浪' }],
    layers: [{ id: 'photo', type: 'media', props: { asset: id } }] };
  await assert.rejects(uploadWork({ client: { hasKey: true, request() { calls++; } }, work, store }),
    { code: 'adoption-error', message: /海浪.*编辑器.*重新添加/ });
  assert.equal(calls, 0);
  const empty = { ...work, assets: [{ id: 'aempty', data: inline('image/png', Buffer.alloc(0)) }],
    layers: [{ id: 'empty', type: 'media', props: { asset: 'aempty' } }] };
  await assert.rejects(uploadWork({ client: { hasKey: true, request() { calls++; } }, work: empty, store }), /aempty.*重新添加/);
  assert.equal(calls, 0);
  const mislabeled = { ...work, assets: [{ ...work.assets[0], data: inline('image/png', video) }] };
  const { client, requests } = memoryCloud();
  await uploadWork({ client, work: mislabeled, store });
  const manifest = JSON.parse(requests[0]);
  assert.deepEqual([manifest.assets[0].type, manifest.work.assets[0].kind], ['video/mp4', 'video']);
  const avif = { id, kind: 'video', data: inline('image/avif', Buffer.from('0000ftypavif')) };
  assert.equal((await sharedManifest({ ...work, assets: [avif] })).assets[0].kind, 'image');
  const picture = { id, name: '海浪', kind: 'video', data: inline('image/png', png(32)) };
  const shared = await sharedManifest({ ...work, assets: [picture] });
  assert.deepEqual(shared.assets, [{ id, name: '图片 1', kind: 'image' }]);
});

test('legacy downloads recover missing and wrong kinds for every reference, including inline-only art', async t => {
  const store = createAssetStore(await tempRoot(t, 'legacy-kinds'));
  const picture = png(40), spare = png(50);
  const { manifest, client, code } = downloadFixture([video, picture, spare]);
  manifest.assets[0].type = 'video/mp4';
  const media = (id, asset, type = 'media') => ({ id, type, props: { asset, icon: 'image' } });
  manifest.work.layers = [media('front', 'a0'), media('back', 'a0'), media('pet', 'a1', 'sprite'),
    media('button', 'a1', 'sendButton'), media('builtin', 'aslime', 'sprite'), media('clip', 'aclip')];
  manifest.work.assets[1].kind = 'video';
  manifest.work.assets.push({ id: 'aslime', builtin: 'slime' }, { id: 'aclip', data: inline('video/mp4', video) },
    { id: 'aunused', kind: 'video' });
  for (const kind of [undefined, 'image']) {
    if (kind) manifest.work.assets[0].kind = kind;
    const result = await downloadWork({ client: client(bytes => { assert.notDeepEqual(bytes, spare); return bytes; }), code, store });
    const checked = validateWork(result.work).work;
    assert.equal(result.files, 2);
    const [clip, still] = [video, picture].map(bytes => 'a' + sha(bytes).slice(0, 16));
    assert.deepEqual(checked.layers.map(l => l.props.asset), [clip, clip, still, still, 'aslime', 'aclip']);
    assert.deepEqual(checked.assets.slice(0, 4).map(a => a.kind), ['video', 'image', 'image', 'video']);
    assert.equal(checked.assets[3].data, inline('video/mp4', video));
  }
  const run = () => downloadWork({ client: client(() => assert.fail('unexpected part')), code, store });
  for (const type of ['sprite', 'sendButton']) {
    manifest.work.layers.push({ ...media('extra', 'a0', type), visible: false });
    await assert.rejects(run(), { code: 'adoption-error', message: /视频.*图片.*重新生成/ });
    manifest.work.layers.pop();
  }
  // The schema drops inline data when a sprite is its only user. It is still a video, not a missing file.
  manifest.work.layers.at(-1).type = 'sprite';
  await assert.rejects(run(), /视频.*小玩偶.*图片.*重新生成/);
  manifest.work.layers.at(-1).type = 'media';
  // A second source of a different kind is ambiguous even on a media layer.
  manifest.work.assets[0].data = inline('image/png', picture);
  await assert.rejects(run(), /图片.*视频.*重新生成/);
});

test('legacy parts addressed by file hash also restore a video without kind', async t => {
  const store = createAssetStore(await tempRoot(t, 'file-parts'));
  const { code, manifest } = downloadFixture([video]);
  manifest.work.layers = [{ id: 'bg', type: 'media', props: { asset: 'a0' } }];
  delete manifest.assets[0].parts;
  manifest.assets[0].type = 'video/mp4';
  const client = { request(route) {
    if (route === '/v1/shares/' + code) return manifest;
    assert.equal(route, '/v1/parts/' + sha(video) + '/0');
    return video;
  } };
  const { work } = await downloadWork({ client, store, code });
  assert.equal(work.assets[0].kind, 'video');
  assert.equal(work.layers[0].props.asset, 'a' + sha(video).slice(0, 16));
});

test('only names a recipient would change on the next share need named', async () => {
  const layer = (type, name) => ({ type, name, named: 'user', part: 'mine', props: {} });
  const { work } = validateWork({ v: 1, meta: {}, theme: {}, assets: [], layers: [
    layer('shape', '月亮'), layer('media', '我的背景'), layer('media', '左侧月光'), layer('text', '旅行.png'),
    layer('clock', '图片 1 副本'), layer('media', '图片'), layer('text', '姓名'),
    { ...layer('media', '星盘归位'), named: undefined, region: 'launch', part: 'theme' },
  ].map((l, i) => ({ ...l, id: 'l' + i })) });
  work.layers.push({ id: 'plain', type: 'shape', name: '图片 1', named: 'user' });
  const first = await sharedManifest(work, new Set(['layer 星盘归位']));
  const names = work => work.layers.map(l => l.name);
  assert.deepEqual(names(first), names(work));
  assert.deepEqual(names(await sharedManifest(first)), names(first));
  for (const layer of first.layers) {
    const unmarked = structuredClone(first);
    delete unmarked.layers.find(l => l.id === layer.id).named;
    const next = await sharedManifest(unmarked);
    const changed = next.layers.find(l => l.id === layer.id).name !== layer.name;
    assert.equal(Object.hasOwn(layer, 'named'), changed, layer.name);
  }
});

test('the standalone client ships the limits generated from the Worker', async () => {
  const source = await readFile(new URL('../engine/minecodex/cloud-share.mjs', import.meta.url), 'utf8');
  assert.ok(source.replaceAll('\r\n', '\n').includes(clientLimits), 'Run node tests/support/cloud-share-limits.mjs');
});

test('a 230-layer work fits exactly at the Worker limit and one more UTF-8 byte sends nothing', async () => {
  const frames = Array.from({ length: 100 }, (_, i) => ({ t: i / 2, v: i }));
  const layers = Array.from({ length: 230 }, (_, i) => ({ id: 'l' + i, type: 'shape',
    kf: { x: frames, y: frames, w: frames.slice(0, 25) } }));
  const { work } = validateWork({ v: 1, meta: { name: '海边' }, theme: {}, layers });
  const size = () => Buffer.byteLength(JSON.stringify({ work, assets: [] }));
  // Fill the remaining space with ordinary keyframes and a short title.
  let room = MAX_WORK_JSON - size();
  for (const { kf } of work.layers) {
    while (kf.w.length < frames.length) {
      const frame = frames[kf.w.length], bytes = 1 + JSON.stringify(frame).length;
      if (bytes > room) break;
      kf.w.push(frame);
      room -= bytes;
    }
  }
  assert.ok(room >= 0 && room < 40);
  work.meta.name += 'a'.repeat(room);
  assert.equal(size(), MAX_WORK_JSON);
  const { client, requests } = memoryCloud();
  const upload = () => uploadWork({ client, work, store: { describe: async () => new Map() } });
  const { code } = await upload();
  assert.equal(Buffer.byteLength(requests[0]), MAX_WORK_JSON);
  assert.equal((await downloadWork({ client, code })).work.layers.length, 230);
  requests.length = 0;
  work.meta.name += 'b';
  await assert.rejects(upload(), { code: 'adoption-error', reason: 'manifest-too-large', message: /图层.*动画.*减少/ });
  assert.equal(requests.length, 0);
});

test('413 distinguishes the share manifest from a media upload, even without JSON', async () => {
  const { client, requests } = memoryCloud();
  const work = { v: 1, meta: {}, theme: {}, assets: [{ id: 'a1', name: '电影', kind: 'video' }],
    layers: [{ id: 'bg', type: 'media', props: { asset: 'a1' } }] };
  const store = { describe: async () => new Map([['a1', { type: 'video/mp4', size: MAX_WORK_BYTES + 1 }]]) };
  await assert.rejects(uploadWork({ client, work, store }), { reason: 'too-large', message: /图片和视频.*压缩视频/ });
  assert.equal(requests.length, 0);
  for (const body of ['{"error":"too-large"}', 'Payload Too Large']) {
    const client = createCloudClient({ urls: ['https://share.test'], key, fetch: async () => new Response(body, { status: 413 }) });
    await assert.rejects(client.request('/v1/shares', { method: 'POST', body: '{}' }), error =>
      error.reason === 'manifest-too-large' && /图层.*动画.*减少/.test(error.message) && !/视频/.test(error.message));
    await assert.rejects(client.request('/v1/shares/CP-7K2QX9M4ABCDEF/parts/' + sha(video) + '/0', { method: 'PUT', body: video }),
      { reason: 'too-large', message: /图片和视频/ });
  }
});

test('putting a public picture in an old local opening does not publish its previous file name', async () => {
  const { work } = validateWork({ v: 1, meta: {}, theme: { look: 'bit' },
    assets: [{ id: 'astar', kind: 'image', name: '星盘刻度', data: 'data:image/png;base64,' + png(70).toString('base64') }],
    layers: ['某某的玩偶', '某某的玩偶 副本', '星盘归位', '自己起的名字'].map((name, i) => ({
      id: 'l' + i, name, region: 'launch', scenes: ['launch'], type: 'media', part: i === 1 ? 'mine' : 'theme',
      ...i === 3 && { named: 'user' }, props: { asset: 'astar' },
    })) });
  const shared = await sharedManifest(work, new Set(['astar 星盘刻度', 'layer 星盘归位']));
  assert.deepEqual(shared.layers.map(layer => layer.name), ['图片', '图片 副本', '星盘归位', '自己起的名字']);
});

test('a private file matching a theme character does not break the character name', async () => {
  const { work } = validateWork({ v: 1, meta: {}, theme: { look: 'gallery-giyu' },
    assets: [{ id: 'apet', name: '九柱伙伴', kind: 'image', data: 'data:image/png;base64,' + png(70).toString('base64') }],
    layers: [{ id: 'hero', name: '九柱伙伴', type: 'sprite', part: 'theme', props: { asset: 'apet' } },
      { id: 'own', name: '九柱伙伴', named: 'file', type: 'media', part: 'mine', props: { asset: 'apet' } }] });
  const shared = await sharedManifest(work, new Set(['layer 九柱伙伴']));
  assert.deepEqual(shared.layers.map(layer => layer.name), ['九柱伙伴', '图片 1']);
  assert.equal(shared.assets[0].name, '图片 1');
});

test('copies of a layer and layers whose picture was exchanged do not reveal a file name either', async t => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const root = await tempRoot(t, 'copies');
  const store = createAssetStore(root);
  const { S, page, rename } = await editorPage();
  const expected = [], companion = '某某的玩偶 v2';
  // Imports a picture, makes a layer of it and copies that. The names are the ones other people should see.
  const place = async (file, ...names) => {
    await writeFile(join(root, 'source.png'), png(100 + expected.length));
    const { url, ...asset } = await store.importFile(join(root, 'source.png'), ['image']);
    page.edit(() => S.work.assets.push({ ...asset, name: file }));
    S.sel = null;
    page.useAsset(S.work.assets.at(-1));
    for (let i = 1; i < names.length; i++) page.dupLayer(page.selL());
    expected.push(...names);
    return S.work.assets.at(-1);
  };
  const { id: other } = await place('某某体检报告.png', '图片 1', '图片 1 副本', '图片 1 副本 副本');
  // Saved names end after 40 characters. That can be in the middle of what a copy adds, or before the extension.
  await place('某'.repeat(33) + '.png', '图片 2', '图片 2 副本', '图片 2 副本');
  await place('某'.repeat(34) + '.png', '图片 3', '图片 3 副本', '图片 3 副本');
  await place('某'.repeat(35) + '.png', '图片 4', '图片 4 副本', '图片 4 副本');
  await place('某'.repeat(36) + '.png', '图片 5', '图片 5', '图片 5');
  await place('某'.repeat(56) + '.png', '图片 6', '图片 6', '图片 6');
  // Another picture takes the place of these, and then they are removed from the work.
  for (const [file, ...names] of [['某某的旧照片.png', '图片', '图片 副本'], ['旧某'.repeat(30) + '.png', '图片', '图片'],
    ['某'.repeat(35) + ' - 副本.png', '图片', '图片'], ['某某'.repeat(8) + ' '.repeat(40) + '.png', '图片', '图片'],
    // Sprite sheets lose their extension when they are imported.
    [companion, '图片', '图片 副本', '图片 副本 副本']]) {
    const old = await place(file, ...names);
    for (const layer of S.work.layers.filter(layer => layer.props.asset === old.id)) {
      S.sel = layer.id;
      page.useAsset(S.work.assets.find(asset => asset.id === other));
    }
    page.dropAsset(old);
    page.undo();
    page.redo();
  }
  // Names that the user typed stay as they are, however long they are and however many copies there are.
  const long = 'my-custom-title-my-custom-title-12345678';
  for (const [name, copies] of [['我起的名字', 13], ['夏天', 13], [long, 1]]) {
    S.sel = null;
    page.useAsset(S.work.assets[0]);
    rename(name);
    for (let i = 0; i < copies; i++) page.dupLayer(page.selL());
  }
  const { work } = validateWork(JSON.parse(JSON.stringify(S.work)));
  const typed = work.layers.slice(expected.length).map(layer => layer.name);
  assert.deepEqual([typed.length, typed[0], typed[1], typed.at(-3).length], [30, '我起的名字', '我起的名字 副本', 40]);
  const layerNames = async (work, publicNames) => {
    cloud.bucket.objects.clear();
    const { code } = await uploadWork({ client: createCloudClient({ urls: [cloud.url], key }), work, store, publicNames });
    for (const [name, content] of cloud.bucket.objects) {
      if (name.endsWith('.json')) assert.doesNotMatch(content.toString('utf8'), /某|\.png|"named":"file"/, name);
    }
    const { work: opened } = await downloadWork({ client: createCloudClient({ urls: [cloud.url] }), code, store: createAssetStore(await tempRoot(t, 'copies-to')) });
    return opened.layers.map(layer => layer.name);
  };
  assert.deepEqual(await layerNames(work), [...expected, ...typed]);
  // Works of older versions do not tell whose words a name is. Nothing may get out then, so typed names are lost too.
  const older = { ...work, layers: work.layers.map(({ named, ...layer }) => layer) };
  const shared = await layerNames(older);
  assert.deepEqual(shared.slice(0, expected.length), expected);
  for (const name of shared.slice(expected.length)) assert.match(name, /^图片(?: 副本)*$/);
  // Names that the app or a theme gave are kept, and so are those of their copies.
  const editor = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
  const names = [...editor.matchAll(/'media',(?:LAUNCH\()?\{name:(?:a\.kind==='video'\?)?'([^']+)'(?::'([^']+)')?/g)].flatMap(match => match.slice(1).filter(Boolean));
  const own = [...new Set(names)];
  assert.deepEqual(own.toSorted(), ['启动图片', '启动视频', '我的背景', '视频贴图', '贴图'].toSorted());
  const asset = work.assets[0].id, given = ['夜空', '夜空 副本', ...own, '视频贴图 副本', '图片或视频', '伙伴', '图片 1', '背景', '背景 副本'];
  const theme = { ...work, layers: given.map((name, i) => ({ id: 'l' + i, type: 'media', name, part: i ? 'mine' : 'theme', props: { asset } })) };
  assert.deepEqual(await layerNames(validateWork(theme).work), given);
  // Somebody's own theme can have got its names from files.
  assert.deepEqual(await layerNames(validateWork({ ...theme, theme: { look: 'local-0123456789ab' } }).work), ['图片', '图片 副本', ...given.slice(2)]);
  // An opening that was changed stays when another theme follows, also that of such a theme. What counts there is a
  // name beside a picture that came with a theme, or one that the theme uses elsewhere as well.
  const badge = { ...work.assets[1], name: '校徽' };
  const left = { ...work, assets: [work.assets[0], badge], layers: [['夜空', asset, 'full'], ['夜空', asset, 'launch'], ['星盘归位', badge.id, 'launch'], ['某某的玩偶', asset, 'launch']]
    .map(([name, asset, region], i) => ({ id: 'l' + i, type: 'media', name, part: 'theme', region, props: { asset } })) };
  assert.deepEqual(await layerNames(validateWork(left).work, new Set([badge.id + ' ' + badge.name, 'layer 星盘归位'])), ['夜空', '夜空', '星盘归位', '图片']);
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

test('an invalid work is refused before its media, and media no layer uses is never fetched', async t => {
  const root = await tempRoot(t, 'needed'), store = createAssetStore(root);
  const shown = png(70), unused = png(200);
  const fixture = downloadFixture([shown, unused]);
  let requests = 0;
  const client = fixture.client(bytes => { requests++; return bytes; });
  const run = onProgress => downloadWork({ client, code: fixture.code, store, onProgress });
  for (const broken of [{ v: 99 }, { layers: 'none' }, { theme: null }]) {
    const { work } = fixture.manifest;
    fixture.manifest.work = { ...work, ...broken };
    await assert.rejects(run(), { code: 'adoption-error', message: '这个 CodexPage 码里的作品无效。' });
    fixture.manifest.work = work;
  }
  assert.equal(requests, 0);
  fixture.manifest.work.layers.pop();
  const progress = [];
  const result = await run(value => progress.push(value));
  assert.equal(requests, Math.ceil(shown.length / 64));
  assert.deepEqual(progress.at(-1), { stage: 'download', done: shown.length, total: shown.length });
  assert.deepEqual([result.files, result.work.assets.map(a => a.name)], [1, ['a0']]);
  assert.deepEqual(await readdir(join(root, 'minecodex', 'assets')), [sha(shown) + '.png']);
});

test('a share without the file of a picture that its work uses is refused before any media is fetched', async t => {
  const store = createAssetStore(await tempRoot(t, 'incomplete'));
  const fixture = downloadFixture([png(70), Buffer.concat([Buffer.from('0000ftypisom'), randomBytes(59)])]);
  const { manifest } = fixture;
  const [first, second] = manifest.work.assets;
  let requests = 0;
  const client = fixture.client(bytes => { requests++; return bytes; });
  const run = (assets, layers = []) => {
    manifest.work = { ...manifest.work, assets, layers: [{ props: { asset: first.id } }, ...layers] };
    return downloadWork({ client, code: fixture.code, store });
  };
  const using = id => [{ id: 'pet', type: 'sprite', props: { asset: id } }];
  const incomplete = { code: 'adoption-error', message: '这个 CodexPage 码缺少作品用到的图片或视频，请让分享的人重新生成。' };
  const spare = manifest.assets.pop();
  // Its entry in the work may be there, be missing too, or claim to be a companion that the app draws.
  await assert.rejects(run([first, second], using(second.id)), incomplete);
  await assert.rejects(run([first], using(second.id)), incomplete);
  await assert.rejects(run([first, { id: 'acat', builtin: 'dog' }], using('acat')), incomplete);
  await assert.rejects(run([first, { ...second, data: 'data:image/png;base64,AAAA' }], using(second.id)), incomplete);
  // The file is there, but the work itself does not list the picture. The layer would become empty without a word.
  manifest.assets.push(spare);
  await assert.rejects(run([first], using(second.id)), incomplete);
  // It is there and listed, but as a video. A companion cannot show that.
  spare.type = 'video/mp4';
  await assert.rejects(run([first, second], using(second.id)), /视频.*图片.*重新生成/);
  // An embedded image does not make a conflicting download safe: the latter replaces its id and kind.
  await assert.rejects(run([first, { ...second, data: 'data:image/png;base64,' + png(72).toString('base64') }], using(second.id)), /图片.*视频.*重新生成/);
  manifest.assets.pop();
  assert.equal(requests, 0);
  // Nothing has to be fetched for these, nor for a picture that no layer shows.
  const picture = 'data:image/png;base64,' + png(72).toString('base64');
  for (const entry of [{ id: 'acat', builtin: 'cat' }, { ...second, data: picture }]) {
    assert.equal((await run([first, entry], using(entry.id))).files, 1);
  }
  assert.equal((await run([first, second])).files, 1);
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
