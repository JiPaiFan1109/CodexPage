import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, stat, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createAssetStore } from '../engine/minecodex/asset-store.mjs';
import { createEditorSession } from '../engine/minecodex/editor-session.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';

const workerFile = fileURLToPath(new URL('../engine/minecodex/editor-worker.mjs', import.meta.url));
const daysAgo = days => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const picture = text => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(text)]);

// The manager starts one worker per command.
async function run(root, ...commands) {
  const child = spawn(process.execPath, [workerFile, root], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const stdout = [];
  child.stdout.setEncoding('utf8').on('data', chunk => stdout.push(chunk));
  child.stdin.end(commands.map(command => JSON.stringify(command) + '\n').join(''));
  assert.deepEqual(await once(child, 'close'), [0, null]);
  return stdout.join('').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}

async function library(t) {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-cleanup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'minecodex', 'assets'), store = createWorkStore(root), assets = createAssetStore(root);
  // Every file starts out unused for eight days, unless a test says otherwise.
  const add = async (text, days = 8) => {
    const path = join(root, `${text}.png`);
    await writeFile(path, picture(text));
    const asset = await assets.importFile(path, ['image']);
    const name = asset.url.split('/').at(-1);
    await utimes(join(folder, name), daysAgo(days), daysAgo(days));
    return { ...asset, file: join(folder, name), path };
  };
  const work = (name, ...used) => store.create({ v: 1, meta: { name }, theme: {}, assets: used,
    layers: used.map((asset, i) => ({ id: 'l' + i, type: 'media', props: { asset: asset.id } })) });
  const kept = async () => (await readdir(folder)).sort();
  const names = (...list) => list.map(asset => asset.url.split('/').at(-1)).sort();
  const drop = async ({ id, revision }) => assert.deepEqual(await run(root, { kind: 'delete', id, revision }), [{ ok: true, data: null }]);
  return { root, folder, store, assets, add, work, kept, names, drop };
}

test('deleting a work frees its pictures once no other work uses them', async t => {
  const e = await library(t);
  const shared = await e.add('shared'), own = await e.add('own'), recent = await e.add('recent', 6);
  const first = await e.work('一', shared, own, recent), second = await e.work('二', shared);
  await e.drop(first);
  assert.deepEqual(await e.kept(), e.names(shared, recent));
  await e.drop(second);
  assert.deepEqual(await e.kept(), e.names(recent));
  // A code that could not be imported leaves room for the next try as well.
  await e.add('abandoned');
  assert.equal((await run(e.root, { kind: 'adopt', code: 'MC1.invalid' }))[0].ok, false);
  assert.deepEqual(await e.kept(), e.names(recent));
});

test('pictures of a work that was put aside as damaged stay', async t => {
  const e = await library(t);
  const later = await e.add('later'), torn = await e.add('torn'), other = await e.add('other');
  const newer = await e.work('新版', later), broken = await e.work('坏了', torn), last = await e.work('删掉', other);
  const works = join(e.root, 'minecodex', 'works');
  // A newer version saved the first one. The second one was cut short.
  await writeFile(join(works, newer.id + '.json'), JSON.stringify({ revision: 1, work: { v: 2, assets: [{ id: later.id }] } }));
  await writeFile(join(works, broken.id + '.json'), JSON.stringify({ revision: 1, work: { v: 1, assets: [{ id: torn.id }] } }).slice(0, -3));
  for (const { id } of [newer, broken]) assert.equal((await run(e.root, { kind: 'archive-damaged', id }))[0].ok, true);
  assert.equal((await readdir(works)).filter(name => name.includes('.json.damaged-')).length, 2);
  await e.drop(last);
  assert.deepEqual(await e.kept(), e.names(later, torn));
});

test('a damaged work keeps its pictures however it names them', async t => {
  const e = await library(t);
  const escaped = value => value.replace(/./g, letter => '\\u' + letter.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const kept = [];
  for (const [name, write] of [
    ['escaped', id => `{"work":{"v":2,"assets":[{"id":"${escaped(id)}"}]}}`],
    ['partly', id => `{"work":{"v":2,"assets":[{"id":"${escaped(id[0])}${id.slice(1)}"}]}}`],
    ['closing', id => `{"work":{"v":1,"assets":[{"id":"${id}`], ['opening', id => `\0\0\0${id}","name":"大图"}]}}`],
    ['file', (id, { url }) => JSON.stringify({ work: { v: 2, files: [url.split('/').at(-1)] } })],
  ]) {
    const asset = await e.add(name);
    await e.store.list();
    await writeFile(join(e.root, 'minecodex', 'works', `${'c'.repeat(32)}.json.damaged-${name}`), write(asset.id, asset));
    kept.push(asset);
  }
  await e.drop(await e.work('删掉', await e.add('other')));
  assert.deepEqual(await e.kept(), e.names(...kept));
});

test('nothing is deleted through a folder link', async t => {
  for (const linked of ['', 'minecodex', 'minecodex/assets']) {
    const other = await library(t), e = await library(t);
    await other.add('picture');
    const copy = '11111111-1111-4111-8111-111111111111.tmp';
    await writeFile(join(other.folder, copy), 'x');
    await utimes(join(other.folder, copy), daysAgo(2), daysAgo(2));
    const before = await other.kept();
    const root = join(e.root, 'state');
    await mkdir(dirname(join(root, linked)), { recursive: true });
    await symlink(join(other.root, linked), join(root, linked), 'junction');
    // The worker cleans up when it starts, and again after a code that could not be imported.
    const replies = await run(root, { kind: 'list' }, { kind: 'adopt', code: 'MC1.invalid' });
    assert.deepEqual(await other.kept(), before, linked);
    if (linked.endsWith('assets')) assert.deepEqual(replies[0], { ok: true, data: [] });
  }
  // Behind a link to a drive that is not connected there may be works and themes.
  for (const folder of ['presets', 'companions', 'themes']) {
    const e = await library(t);
    const work = await e.work('删掉', await e.add('lonely'));
    await symlink(join(e.root, 'missing'), join(e.root, 'minecodex', folder), 'junction');
    await e.drop(work);
    assert.equal((await e.kept()).length, 1, folder);
  }
});

test('pictures of downloaded themes, imported companions and spare entries of a work stay', async t => {
  const e = await library(t);
  const theme = await e.add('theme'), doll = await e.add('doll'), spare = await e.add('spare'), unused = await e.add('unused');
  const minecodex = join(e.root, 'minecodex');
  await mkdir(join(minecodex, 'presets'));
  await writeFile(join(minecodex, 'presets', '0'.repeat(32) + '.json'), JSON.stringify({ v: 1, assets: [{ id: theme.id }] }));
  await mkdir(join(minecodex, 'companions'));
  const hash = e.names(doll)[0].slice(0, 64);
  await writeFile(join(minecodex, 'companions', doll.id + '.json'), JSON.stringify({ v: 1, hash, name: '玩偶', size: doll.size }));
  await e.store.create({ v: 1, meta: { name: '留着' }, theme: {}, assets: [spare], layers: [] });
  await e.drop(await e.work('删掉', unused));
  assert.deepEqual(await e.kept(), e.names(theme, doll, spare));
});

test('nothing is removed while any work, theme, companion or the work in use cannot be read', async t => {
  const id = 'b'.repeat(32);
  for (const [name, content] of [
    [`works/${id}.json`, '{"revision":1,'], [`works/${id}.json`, '{"revision":1}'], [`presets/${id}.json`, 'not json'],
    [`companions/a${'1'.repeat(16)}.json`, ''], ['themes/我的.minecodex', '{'], ['active-work.json', '{'], ['active-work.json', JSON.stringify({ v: 1, id })],
  ]) {
    const e = await library(t);
    const lonely = await e.add('lonely'), work = await e.work('删掉', lonely);
    const path = join(e.root, 'minecodex', name);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, content);
    await e.drop(work);
    assert.deepEqual(await e.kept(), e.names(lonely), `${name}: ${content}`);
    await unlink(path);
    await e.drop(await e.work('再删一份'));
    assert.deepEqual(await e.kept(), [], `${name}: ${content}`);
  }
});

test('choosing a stored picture again, or opening a work that shows it, starts its week anew', async t => {
  const e = await library(t);
  const again = await e.add('again'), embedded = await e.add('embedded'), opened = await e.add('opened');
  await e.assets.importFile(again.path, ['image']);
  await e.assets.importEmbedded('data:image/png;base64,' + picture('embedded').toString('base64'), '内嵌');
  const work = await e.work('打开过', opened);
  const child = spawn(process.execPath, [workerFile, e.root, work.id], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdout.resume();
  child.stdin.end(JSON.stringify({ kind: 'web', source: 'https://minecodex.test/index.html',
    message: JSON.stringify({ v: 1, id: 'one', type: 'editor.ready', payload: {} }) }) + '\n');
  assert.deepEqual(await once(child, 'close'), [0, null]);
  for (const { file } of [again, embedded, opened]) assert.ok((await stat(file)).mtime > daysAgo(1), file);
  await e.drop(work);
  assert.deepEqual(await e.kept(), e.names(again, embedded, opened));
});

test('copies cut short are removed the next day, other files are left alone', async t => {
  const e = await library(t);
  const picture = await e.add('picture', 90);
  const old = '11111111-1111-4111-8111-111111111111.tmp', running = '22222222-2222-4222-8222-222222222222.tmp';
  for (const name of [old, running, 'notes.txt', 'mine.tmp']) await writeFile(join(e.folder, name), 'x');
  for (const name of [old, 'notes.txt', 'mine.tmp']) await utimes(join(e.folder, name), daysAgo(2), daysAgo(2));
  await run(e.root, { kind: 'list' });
  assert.deepEqual(await e.kept(), [...e.names(picture), running, 'notes.txt', 'mine.tmp'].sort());
});

test('saving, importing and picking from the library all say when the disk is full', async () => {
  for (const code of ['ENOSPC', 'EDQUOT']) {
    const full = async () => { throw Object.assign(new Error('C:\\PrivateFolder'), { code }); };
    const session = createEditorSession({
      workId: 'w', store: { load: async () => ({ work: { assets: [] }, revision: 1 }), save: full, create: full },
      importAsset: full, library: { use: full }, getAppearance: () => ({}),
    });
    const send = (type, payload) => session.receive('https://minecodex.test/index.html', JSON.stringify({ v: 1, id: 'x', type, payload }));
    assert.equal((await send('editor.ready', {})).ok, true);
    for (const [type, payload] of [['work.save', { workId: 'w', revision: 1, work: {} }], ['work.saveAsCopy', { work: {} }],
      ['asset.import', { kinds: ['image'] }], ['library.use', { libraryId: 'one' }]]) {
      const { error } = await send(type, payload);
      assert.deepEqual(error, { code: 'io-failed', message: '磁盘空间不足，请释放空间后重试。' }, type);
    }
  }
});
