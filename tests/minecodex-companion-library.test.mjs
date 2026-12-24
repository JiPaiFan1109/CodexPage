import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chunk, png } from './support/minecodex-companion-sheet.mjs';
import { mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { createEditorSession } from '../engine/minecodex/editor-session.mjs';
import { companionNames, importCompanion, listCompanions } from '../engine/minecodex/companion-library.mjs';
import { cloudShareSize, createCloudClient, uploadWork } from '../engine/minecodex/cloud-share.mjs';
import { installPreset } from '../engine/minecodex/preset-library.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { startCloudServer, uploadKey } from './support/cloud-share-server.mjs';
import sheet from '../engine/minecodex/buddy-sheet.cjs';

const valid = png();
const getRoot = async t => {
  const dir = await mkdtemp(join(tmpdir(), 'minecodex-companions-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
const save = async (root, name) => {
  const path = join(root, name);
  await writeFile(path, valid);
  return path;
};
const blank = () => ({ v: 1, meta: { name: '新作品' }, theme: {}, layers: [], assets: [] });
const home = (id, props, asset) => ({ id, type: 'sprite', scenes: ['home'], props: { ...props, asset } });

test('8 × 9 sheet uses six poses per row and two completely clear columns', async () => {
  const report = await sheet.check(valid);
  assert.equal(report.ok, true);
  assert.deepEqual([report.filled, report.empty, report.notes.length], [54, 18, 0]);
  const classic = await sheet.check(png({ rows: [6, 8, 8, 4, 5, 8, 6, 6, 6] }));
  assert.equal(classic.classicLayout, true);
  assert.equal(classic.ok, false);
  for (const [mode, line, frame] of [
    ['missing', 3, 2], ['margin', 1, 1], ['reserve', 2, 8], ['flat', 5, 4],
    ['repeat', 1, 0], ['slide', 1, 0], ['matte', 1, 1]
  ]) {
    const r = await sheet.check(png({ mode }));
    assert.equal(r.ok, false, mode);
    assert.ok(r.errors.some(e => e.line === line && e.frame === frame), mode);
  }
});

test('sheet decoder rejects wrong dimensions, fake PNGs, corrupt streams, APNG and overlong data', async () => {
  const badCrc = Buffer.from(valid);
  badCrc[54] ^= 1;
  for (const [input, message] of [
    [Buffer.from('bad'), /静态 PNG/], [badCrc, /校验和/], [valid.subarray(0, -2), /PNG/],
    [png({ width: 400, height: 400 }), /400 × 400/], [png({ height: 2288 }), /8 × 11/],
    [png({ mode: 'rgb' }), /RGBA/], [png({ mode: 'interlaced' }), /非交错/],
    [png({ extra: chunk('acTL', Buffer.alloc(8)) }), /APNG/],
    [png({ mode: 'filter' }), /扫描行/], [png({ mode: 'overflow' }), /长度|解压/]
  ]) {
    const report = await sheet.check(input);
    assert.equal(report.ok, false);
    assert.match(report.decode, message);
  }
});

test('successful imports persist independently of the work and duplicate bytes have one local entry', async t => {
  const root = await getRoot(t), media = createAssetStore(root), store = createWorkStore(root);
  const path = join(root, '桃子.PNG');
  await writeFile(path, valid);
  const result = await importCompanion(root, media, path);
  assert.equal(result.report.ok, true);
  const { asset, props } = result;
  const hash = createHash('sha256').update(valid).digest('hex');
  assert.equal(asset.id, 'a' + hash.slice(0, 16));
  assert.equal(asset.name, '桃子');
  assert.equal(result.url, 'https://media.minecodex.test/' + hash + '.png');
  assert.deepEqual([asset.w, asset.h, props.cols, props.rows, props.frames, props.fps,
    props.rowIdle, props.rowThinking, props.rowDone, props.rowError, props.face],
    [1536, 1872, 8, 9, 6, 8, 0, 7, 3, 5, false]);
  await importCompanion(root, media, path);
  await unlink(path);
  const index = join(root, 'minecodex', 'companions');
  const files = join(root, 'minecodex', 'assets');
  assert.deepEqual(await readdir(index), [asset.id + '.json']);
  assert.deepEqual(await readdir(files), [hash + '.png']);
  assert.deepEqual(await readFile(join(files, hash + '.png')), valid);
  await writeFile(join(index, 'a123456789abcdeff.json'), '{truncated');
  assert.deepEqual(await listCompanions(root, createAssetStore(root), createWorkStore(root)), [{ asset, props, registered: true }]);
  const second = await store.create(blank());
  assert.deepEqual(await cloudShareSize(second.work, media), { bytes: 0, count: 0, missing: [] });
  const work = { ...blank(), assets: [asset], layers: [home('buddy', props, asset.id)] };
  const saved = await store.create(work);
  assert.equal((await listCompanions(root, media, store)).length, 1);
  assert.deepEqual(await cloudShareSize(saved.work, media), { bytes: valid.length, count: 1, missing: [] });
  await unlink(join(files, hash + '.png'));
  assert.deepEqual(await listCompanions(root, media, store), []);
});

test('a sprite sheet that is imported again under another name keeps the earlier name off shared works', async t => {
  const root = await getRoot(t), assets = createAssetStore(root), store = createWorkStore(root);
  const { asset } = await importCompanion(root, assets, await save(root, '某某的玩偶.png'));
  // Entries of earlier versions know one name only.
  const file = join(root, 'minecodex', 'companions', asset.id + '.json');
  const { names, ...older } = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(names, ['某某的玩偶']);
  await writeFile(file, JSON.stringify(older));
  assert.deepEqual(await companionNames(root), ['某某的玩偶']);
  await importCompanion(root, assets, await save(root, '新名字.png'));
  await importCompanion(root, assets, await save(root, '新名字.png'));
  assert.deepEqual(await companionNames(root), ['新名字', '某某的玩偶']);
  assert.deepEqual((await listCompanions(root, assets, store)).map(row => row.asset.name), ['新名字']);
  // However often that happens, the entry stays readable.
  for (let i = 0; i < 8; i++) await importCompanion(root, assets, await save(root, '某'.repeat(70) + i + '.png'));
  assert.equal((await companionNames(root)).length, 5);
});

test('old and received works preserve their own sprite layout and exclude decorations and openings', async t => {
  const root = await getRoot(t), media = createAssetStore(root), store = createWorkStore(root);
  const items = [];
  for (const color of [65, 66, 67]) {
    const path = join(root, color + '.png');
    await writeFile(path, png({ color }));
    const { url, ...asset } = await media.importFile(path, ['image']);
    items.push(asset);
  }
  const [one, two, three] = items;
  const props = { cols: 4, rows: 3, frames: 3, fps: 11, live: true };
  const work = { ...blank(), assets: items, layers: [
    home('old', props, one.id), { ...home('start', props, two.id), scenes: ['launch'] },
    { id: 'bg', type: 'media', scenes: ['home'], props: { asset: three.id } }
  ] };
  await store.create(work);
  await store.create(work);
  const found = await listCompanions(root, media, store);
  assert.deepEqual(found.map(a => a.asset.id), [one.id]);
  const { cols, rows, frames, fps } = found[0].props;
  assert.deepEqual([cols, rows, frames, fps], [4, 3, 3, 11]);
  assert.equal(Object.hasOwn(found[0].props, 'live'), false);
  assert.equal(found[0].registered, undefined);
  assert.deepEqual(await cloudShareSize({ ...work, layers: [work.layers[0]] }, media), { bytes: one.size, count: 1, missing: [] });
});

test('host import validates only the native selection, keeps failures out of the library and reopens the roster', async t => {
  const root = await getRoot(t), media = createAssetStore(root), store = createWorkStore(root);
  const { id: workId } = await store.create(blank());
  const make = () => createEditorSession({
    store, workId, resolveAssets: ids => media.resolve(ids), getAppearance: () => ({}),
    getCatalog: async () => ({ companions: await listCompanions(root, media, store) }),
    importCompanion: path => importCompanion(root, media, path),
    importAsset: (kinds, path) => media.importFile(path, kinds)
  });
  let session = make(), seq = 0;
  const send = (type, payload = {}, path) => session.receive('https://minecodex.test/index.html',
    JSON.stringify({ v: 1, id: 'req-' + ++seq, type, payload }), path);
  const params = { purpose: 'companion', kinds: ['image'] };
  const file = join(root, 'heart.png');
  assert.ok((await send('editor.ready')).ok);
  const put = (path, data = params) => send('asset.import', data, path);
  assert.equal((await put(null, { ...params, path: file })).error.code, 'cancelled');
  assert.equal((await put(file, { ...params, kinds: ['video'] })).error.code, 'invalid');
  assert.equal((await put(file, { ...params, purpose: 'other' })).error.code, 'invalid');
  await writeFile(file, png({ mode: 'missing' }));
  const failed = await put(file);
  assert.equal(failed.error.code, 'validation-failed');
  assert.equal(failed.error.report.errors[0].line, 3);
  assert.equal((await listCompanions(root, media, store)).length, 0);
  assert.deepEqual(await readdir(join(root, 'minecodex', 'assets')), []);
  assert.ok((await put(file, { kinds: ['image'] })).ok);
  assert.equal((await listCompanions(root, media, store)).length, 0);
  await writeFile(file, valid);
  const result = await put(file);
  assert.ok(result.ok);
  assert.equal(session.isDirty(), false);
  assert.ok((await send('editor.close')).ok);
  session = make();
  const { payload } = await send('editor.ready');
  assert.equal(payload.companions.length, 1);
  assert.equal(payload.companions[0].asset.id, result.payload.asset.id);
  assert.deepEqual(payload.work.assets, []);
  assert.equal(payload.assetUrls[result.payload.asset.id], result.payload.url);
});

test('a downloaded theme contributes its companion offline, even when a different work is open', async t => {
  const author = await getRoot(t), root = await getRoot(t);
  const source = createAssetStore(author), media = createAssetStore(root), store = createWorkStore(root);
  const sheetFile = join(author, '桃子.png');
  await writeFile(sheetFile, valid);
  const { asset, props } = await importCompanion(author, source, sheetFile);
  const { work } = validateWork({
    ...blank(), theme:{look:'bit'}, launch:{style:'bit'}, assets:[asset],
    layers:[home('peach',props,asset.id)]
  });
  const server = await startCloudServer();
  t.after(() => server.close());
  const client = createCloudClient({urls:[server.url], key:uploadKey().key});
  const { code, bytes } = await uploadWork({client,work,store:source,publicNames:{has:()=>true}});
  const sha = x => createHash('sha256').update(x).digest('hex');
  const row = {key:'bit', name:work.meta.name, distribution:'download',
    download:{code,bytes,workHash:sha(JSON.stringify(work)),sourceHash:sha('fixture'),posterHash:sha(valid)}};
  const unrelated = await store.create(blank());
  assert.deepEqual(await listCompanions(root,media,store),[]);
  const params = {root,store,assets:media,entries:[row],key:row.key};
  await installPreset({...params,client});
  const offline = {request:async()=>{throw new Error('no network')}};
  await installPreset({...params,client:offline});
  const reopened = createWorkStore(root);
  const entries = await listCompanions(root,createAssetStore(root),reopened);
  assert.deepEqual(entries.map(e=>e.asset.id),[asset.id]);
  assert.equal(entries[0].props.frames,6);
  assert.deepEqual((await reopened.load(unrelated.id)).work.assets,[]);
  await importCompanion(root,media,sheetFile);
  assert.equal((await listCompanions(root,media,store)).length,1);
});
