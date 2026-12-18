import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeWork, encodeWork } from '../engine/minecodex/share-code.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';

test('the desktop worker validates a code and imports the work fully editable with the original author', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-adopt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const code = encodeWork({
    v: 1, meta: { name: '原作品', author: '原作者', license: 'params' }, theme: {},
    layers: [{ id: 'layer', type: 'text' }], params: [{ key: 'layers.#layer.x', label: '位置' }],
  });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  child.stdin.end([
    JSON.stringify({ kind: 'adopt', code: 'MC1.invalid' }),
    JSON.stringify({ kind: 'adopt', code }),
    JSON.stringify({ kind: 'list' }),
    '',
  ].join('\n'));
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const [invalid, adopted, listed] = stdout.join('').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.equal(invalid.ok, false);
  assert.equal(adopted.ok, true);
  assert.deepEqual(listed.data.map(({ id }) => id), [adopted.data.id]);
  const persisted = await createWorkStore(root).load(adopted.data.id);
  // Codes made under the old "parameters only" rule import fully editable.
  assert.equal(Object.hasOwn(persisted, 'restricted'), false);
  assert.equal(persisted.work.meta.license, 'remix');
  assert.deepEqual(persisted.work.meta.remixOf, { name: '原作品', author: '原作者' });
  assert.equal(persisted.work.layers[0].locked, false);
});

test('the desktop worker accepts a UTF-8 BOM that .NET hosts prepend to redirected stdin', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-bom-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  child.stdin.write(Buffer.from([0xef, 0xbb, 0xbf]));
  child.stdin.end(JSON.stringify({ kind: 'create', work: { v: 1, meta: { name: 'BOM' }, theme: {}, layers: [] } }) +
    '\r\n' + JSON.stringify({ kind: 'list' }) + '\r\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const [created, listed] = stdout.join('').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.equal(created.ok, true);
  assert.deepEqual(listed.data.map(({ id }) => id), [created.data.id]);
});

test('codes always carry the whole work: share info describes the cloud upload and settings-only codes are gone', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-share-info-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const store = createWorkStore(root);
  const own = await store.create({ v: 1, meta: { name: '自己的', author: '小王' }, theme: {}, layers: [{ id: 'title', type: 'text' }] });
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  child.stdin.end([
    JSON.stringify({ kind: 'share-info', id: own.id }),
    JSON.stringify({ kind: 'share-code', id: own.id }),
    JSON.stringify({ kind: 'share-info', id: 'f'.repeat(32) }),
    '',
  ].join('\n'));
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const [info, retired, missing] = stdout.join('').trimEnd().split('\n').map(line => JSON.parse(line));
  // Whether the cloud is offered depends on the service address and key shipped in engine/minecodex/cloud.json.
  const { cloud, ...shareInfo } = info.data;
  assert.deepEqual(shareInfo, { author: '小王', missingAssets: [] });
  assert.equal(typeof cloud.available, 'boolean');
  assert.equal(typeof cloud.hasKey, 'boolean');
  assert.deepEqual({ bytes: cloud.bytes, files: cloud.files }, { bytes: 0, files: 0 });
  assert.deepEqual(retired, { ok: true, data: null });
  assert.equal(missing.ok, false);
});

test('retired gallery works and the fortune suite keep their stored theme and opening keys on import', () => {
  for (const look of ['gallery-messi', 'gallery-coast', 'fortune']) {
    const work = { v: 1, meta: { name: '导入作品' }, theme: { look }, launch: { style: look },
      layers: [{ id: 'label', type: 'text', region: 'launch', scenes: ['launch'], props: { text: '我的开场' } },
        { id: 'send', type: 'sendButton', props: { icon: 'ball', feedback: 'flight' } }] };
    const result = decodeWork(encodeWork(work));
    assert.equal(result.ok, true);
    assert.equal(result.work.theme.look, look);
    assert.equal(result.work.launch.style, look);
    assert.equal(result.work.layers[0].props.text, '我的开场');
    assert.equal(result.work.layers[1].props.icon, 'ball');
    assert.equal(result.work.layers[1].props.feedback, 'flight');
  }
});

test('a normal editor opened from source lists downloads without importing any pack', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-first-run-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const created = await createWorkStore(root).create({ v: 1, meta: { name: '作品' }, theme: {}, layers: [] });
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root, created.id], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  const message = JSON.stringify({ v: 1, id: 'ready', type: 'editor.ready', payload: {} });
  child.stdin.end(JSON.stringify({ kind: 'web', source: 'https://minecodex.test/index.html', message }) + '\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const reply = JSON.parse(stdout.join('').trim());
  const { themes, downloads, assetUrls } = JSON.parse(reply.post).payload;
  assert.deepEqual(themes, []);
  assert.deepEqual(Object.keys(assetUrls), []);
  assert.equal(downloads.length, 13);
  assert.deepEqual(downloads.slice(0, 4).map(item => item.name), ['北理工', 'F1 赛道维修区', '每日一签', '嘉豪黑客']);
  const { readdir } = await import('node:fs/promises');
  const files = await readdir(join(root, 'minecodex'), { recursive: true });
  assert.equal(files.some(path => /\.(?:mp4|jpg|png|webp|minecodex)$/i.test(path)), false);
});

test('bundled and local themes load with their pictures copied into the asset store', async t => {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const root = await mkdtemp(join(tmpdir(), 'minecodex-themes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const created = await createWorkStore(root).create({ v: 1, meta: { name: '作品' }, theme: {}, layers: [] });
  const folder = join(root, 'minecodex', 'themes');
  await mkdir(folder, { recursive: true });
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await writeFile(join(folder, '我的主题.minecodex'), JSON.stringify({ v: 1, meta: { name: '我的主题' }, theme: { ink: 'dark' },
    layers: [{ id: 'bg', type: 'media', props: { asset: 'anight' } }], assets: [{ id: 'anight', name: '夜色', kind: 'image', data: png }] }));
  // A local copy of the bundled 北理工 theme is listed once.
  await writeFile(join(folder, '北理工副本.minecodex'), JSON.stringify({ v: 1, meta: { name: '北理工' }, theme: {}, layers: [] }));
  await writeFile(join(folder, '损坏.minecodex'), '{');
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root, created.id, '--fixture-source-themes'], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  const message = JSON.stringify({ v: 1, id: 'ready', type: 'editor.ready', payload: {} });
  child.stdin.end(JSON.stringify({ kind: 'web', source: 'https://minecodex.test/index.html', message }) + '\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const reply = JSON.parse(stdout.join('').trim());
  const { themes, assetUrls } = JSON.parse(reply.post).payload;
  // Bundled works in display order, then the one valid, non-duplicate local work.
  const { readCatalog } = await import('../engine/minecodex/theme-catalog.mjs');
  const catalog = await readCatalog();
  const listed = themes.map(theme => [theme.key.replace(/[a-f0-9]{12}$/, '#'), theme.name]);
  assert.deepEqual(listed, [...catalog.map(({ key, name, label }) => [key, label ?? name]), ['local-#', '我的主题']]);
  const companions = new Set(), openingVideos = new Set();
  const pillars = themes.filter(item => item.group === 'pillars');
  for (const { work, key } of pillars) {
    const doll = work.layers.find(layer => layer.type === 'sprite' && layer.visible && layer.name === '九柱伙伴' && layer.scenes.includes('home'));
    assert.ok(doll?.props.live && assetUrls[doll.props.asset], 'Expected a live companion for ' + key);
    companions.add(doll.props.asset);
    const openingAssets = new Set(work.layers.filter(layer => layer.scenes.includes('launch')).map(layer => layer.props.asset));
    const videos = work.assets.filter(asset => asset.kind === 'video' && openingAssets.has(asset.id));
    assert.equal(videos.length, 1, 'Missing shared opening video for ' + key);
    assert.equal(work.launch.duration, 4.5);
    assert.ok(assetUrls[videos[0].id]);
    openingVideos.add(videos[0].id);
  }
  assert.equal(openingVideos.size, pillars.length ? 1 : 0, 'Opening media should be deduplicated');
  assert.equal(companions.size, pillars.length, 'Each pillar should have its own default doll');
  const theme = themes.at(-1);
  for (const { work, key } of themes.slice(0, -1)) {
    assert.equal(work.theme.look, key);
    assert.equal(work.launch.style, key);
    assert.ok(work.assets.length >= (key === 'bit' ? 3 : 1), key);
    for (const asset of work.assets) {
      assert.equal(asset.data, undefined);
      assert.ok(assetUrls[asset.id], asset.name);
    }
    assert.ok(work.layers.some(layer => layer.scenes.includes('launch')), key);
    assert.ok(work.layers.some(layer => !layer.scenes.includes('launch') && assetUrls[layer.props.asset]), key);
  }
  const [asset] = theme.work.assets;
  assert.equal(asset.data, undefined);
  assert.equal(theme.work.layers[0].props.asset, asset.id);
  assert.ok(assetUrls[asset.id]);
});

test('legacy imports keep a single visible todo without animated hit boxes and report the repair', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-adopt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const draft = { v: 1, meta: { name: '旧清单' }, theme: {}, layers: [
    { id: 'one', type: 'todo', scale: 3, opacity: 0, rotate: 45, kblur: 25, kf: { y: [{ t: 0, v: 80 }] } },
    { id: 'two', type: 'todo' }, { id: 'ok', type: 'text', scale: 2, opacity: .1 },
  ] };
  const code = 'MC0.' + Buffer.from(JSON.stringify(draft)).toString('base64url');
  const decoded = decodeWork(code);
  assert.equal(decoded.todoAdjusted, true);
  assert.equal(decodeWork(encodeWork(decoded.work)).todoAdjusted, undefined);
  const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stdin.end(JSON.stringify({ kind: 'adopt', code }) + '\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  const { data } = JSON.parse(output);
  assert.equal(data.todoAdjusted, true);
  const { work } = await createWorkStore(root).load(data.id);
  assert.deepEqual(work.layers.map(layer => layer.id), ['one', 'ok']);
  const [list, text] = work.layers;
  assert.equal(list.opacity, .65);
  assert.equal(list.scale, 1);
  assert.equal(list.rotate, 0);
  assert.equal(list.kblur, 0);
  assert.equal(list.kf, undefined);
  assert.equal(text.opacity, .1);
  assert.equal(text.scale, 2);
});
