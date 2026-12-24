// Exercise the shipped adapter with the real editor protocol, synthetic transport and throwaway store.
import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { createEditorSession } from '../../engine/minecodex/editor-session.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
import { createAssetStore } from '../../engine/minecodex/asset-store.mjs';
import { fileURLToPath } from 'node:url';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const host = new URL('../../prototypes/minecodex-host/', import.meta.url);
const engine = new URL('../../engine/minecodex/', import.meta.url);
const origin = 'https://minecodex.test/index.html';
const html = await readFile(new URL('editor.html', host), 'utf8');
const sources = new Map([['index.html', html]]);
sources.set('skin-manager.ico', await readFile(new URL('../../appearance/skin-manager.ico', import.meta.url)));
for (const [, name] of html.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g)) {
  const file = ['work-summary.js', 'todo-view.js', 'fortune-cards.js', 'buddy-sheet.js', 'icon-progress.js'].includes(name)
    ? new URL(name.replace('.js', '.cjs'), engine) : new URL(name, host);
  sources.set(name, await readFile(file, 'utf8'));
}
const store = createWorkStore(output);
const { id } = await store.create({ v: 1, meta: { name: '文字测试' }, theme: {},
  layers: [{ type: 'text', id: 'title', name: '标题', region: 'main', x: 15, y: 28, w: 70, h: 14, props: { text: '草稿', color: '#ffffff', size: 18 } }] });
const holds = new Map(), sent = [];
const picture = fileURLToPath(new URL('../../engine/assets/demo-background.png', import.meta.url));
const assets = createAssetStore(output);
let copies = 0;
function hold(name) {
  const gate = Promise.withResolvers();
  holds.set(name, gate.promise);
  return () => { holds.delete(name); gate.resolve(); };
}
const session = createEditorSession({
  store, workId: id, getAppearance: () => ({ theme: 'day', reducedMotion: true }),
  importAsset: (kinds, file) => file ? assets.importFile(file, kinds) : copies > 1 ? assets.importFile(picture, ['image']) : Promise.reject(Object.assign(Error('已取消导入'), { code: 'cancelled' })),
  getCatalog: () => ({ downloads: [{ key: 'bit', name: '研习室' }] }),
  async getPreset(key, report) {
    assert.equal(key, 'bit');
    await report({ done: 37, total: 100 });
    await holds.get('transfer');
    throw Error('fixture verification failure');
  },
  library: {
    list: () => ({ items: [{ id: 'fixture', kind: 'image', size: 4096, name: '测试图片' }] }),
    use: () => { if (++copies === 1) throw Error('fixture copy failure'); return assets.importFile(picture, ['image']); },
  },
});
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 820 } });
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  await page.route('**/*', route => {
    const { origin: from, pathname } = new URL(route.request().url());
    // Imported files, as the host serves them.
    if (from === 'https://media.minecodex.test') return route.fulfill({ path: join(output, 'minecodex/assets', pathname) });
    const source = sources.get(pathname.slice(1));
    if (from !== 'https://minecodex.test' || !source) return route.abort();
    return route.fulfill({ body: source, contentType: pathname.endsWith('.ico') ? 'image/x-icon' : pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  });
  await page.exposeFunction('sendToEditor', async (message, dropped) => {
    sent.push(message);
    await holds.get(message.type);
    return session.receive(origin, JSON.stringify(message), dropped && join(output, dropped), (id, { done, total }) =>
      page.evaluate(payload => chrome.webview.dispatchEvent(new MessageEvent('message', {
        data: { v: 1, type: 'host.progress', payload },
      })), { id, percent: Math.floor(100 * done / total) }));
  });
  await page.addInitScript({ content: `
    window.chrome ??= {};
    window.chrome.webview = new EventTarget();
    chrome.webview.postMessage = async message => {
      const data = await sendToEditor(message);
      chrome.webview.dispatchEvent(new MessageEvent('message', { data }));
    };
    // The real host receives the path of each attached file. Here its name finds it again.
    chrome.webview.postMessageWithAdditionalObjects = async (message, files) => {
      if (files.length !== 1 || !(files[0] instanceof File)) throw Error('expected one file');
      const data = await sendToEditor(message, files[0].name);
      chrome.webview.dispatchEvent(new MessageEvent('message', { data }));
    };
    ${await readFile(new URL('editor-adapter.js', host), 'utf8')}` });
  async function progress(selector, percent) {
    const meter = page.locator(selector + ' .cp-icon-progress[aria-valuenow="' + percent + '"]');
    await meter.waitFor({ state: 'visible', timeout: 5000 });
    await meter.locator('img').evaluateAll(images => Promise.all(images.map(i => i.decode())));
    assert.equal(await meter.textContent(), percent + '%');
    assert.equal(await meter.locator('img').count(), 2);
    const [bounds, parent] = await meter.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      const parent = node.parentElement.getBoundingClientRect();
      return [bounds.toJSON(), parent.toJSON()];
    });
    assert.ok(bounds.top >= parent.top - 1 && bounds.bottom <= parent.bottom + 1 &&
      bounds.left >= parent.left - 1 && bounds.right <= parent.right + 1,
      'clipped icon or number in ' + selector + ' ' + JSON.stringify({ bounds, parent }));
  }
  const opened = hold('editor.ready');
  await page.goto(origin);
  await progress('.topl', 50);
  opened();
  await page.waitForFunction(() => window.minecodexHostReady, null, { timeout: 6000 });
  const saved = hold('work.save');
  await page.evaluate(() => { W().layers[0].props.text = '教程 https://example.test/a，明天看'; draw(); save(); });
  await progress('.topl', 0);
  await progress('.topl', 50);
  await page.screenshot({ path: join(output, 'editor-save.png') });
  saved();
  await page.waitForFunction(() => document.querySelector('#saved').textContent.includes('调整'), null, { timeout: 4500 });
  assert.equal((await store.load(id)).work.layers[0].props.text, '教程，明天看');
  assert.match(await page.locator('#toast').innerText(), /教程，明天看/);
  assert.ok(await page.locator('#toast').isVisible());
  await page.screenshot({ path: join(output, 'text-normalization.png') });
  const loaded = hold('library.list');
  await page.evaluate(() => window.mcOpenLibrary());
  await progress('.libnote', 50);
  await page.screenshot({ path: join(output, 'editor-library.png') });
  loaded();
  const copied = hold('library.use');
  await page.locator('.libcard').click({ timeout: 5000 });
  await progress('.libnote', 50);
  copied();
  await page.locator('.libcard:enabled').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('.libnote .cp-icon-progress').count(), 0);
  // Copying a large video can outlast the ten seconds that other requests may take.
  const slow = hold('library.use');
  await page.locator('.libcard').click({ timeout: 5000 });
  await page.waitForTimeout(10600);
  assert.equal(await page.locator('.libnote .cp-icon-progress').count(), 1, 'a slow copy was given up');
  slow();
  await page.waitForFunction(() => W().assets.length === 1 && !document.querySelector('.libdlg'), null, { timeout: 5000 });
  const imported = hold('asset.import');
  await page.evaluate(() => { window.landed = []; pickAsset(asset => window.landed.push('first')); });
  // While the file dialog is open nothing has been copied yet.
  await progress('.pending-asset', 0);
  assert.equal(await page.locator('#saved').isVisible(), false);
  assert.match(await page.locator('.pending-asset').textContent(), /请选择图片或视频/);
  // A second request must neither replace the first one nor fail silently.
  await page.evaluate(() => { pickAsset(asset => window.landed.push('second')); });
  assert.match(await page.locator('#toast').innerText(), /正在导入上一个素材/);
  await page.evaluate(() => { openLib(asset => window.landed.push('library')); });
  assert.equal(await page.locator('.libdlg').count(), 0);
  assert.equal(sent.filter(message => message.type === 'asset.import').length, 1);
  await page.evaluate(id => chrome.webview.dispatchEvent(new MessageEvent('message', { data: { v: 1, type: 'host.progress', payload: { id, percent: 50 } } })),
    sent.findLast(message => message.type === 'asset.import').id);
  await progress('.pending-asset', 50);
  assert.match(await page.locator('.pending-asset').textContent(), /正在导入素材/);
  imported();
  await page.locator('.pending-asset').waitFor({ state: 'detached', timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => window.landed), ['first'], 'the imported file went to the wrong card');
  assert.equal(await page.locator('#saved').isVisible(), true);
  const transferred = hold('transfer');
  await page.evaluate(() => { S.qopen = 'theme'; renderQuick(); });
  const tile = page.locator('#quick [data-look="bit"][data-download="true"]');
  await tile.click({ timeout: 5000 });
  await progress('.install-mark', 37);
  await page.screenshot({ path: join(output, 'editor-download.png') });
  for (const [width, height] of [[1040, 640], [1440, 840]]) {
    await page.setViewportSize({ width, height });
    await progress('.install-mark', 37);
  }
  transferred();
  await page.locator('#quick [data-look="bit"]:enabled').waitFor({ timeout: 5000 });
  assert.equal(await page.locator('.install-mark .cp-icon-progress').count(), 0);

  // The browser itself performs these drops, so the page receives genuine files.
  const devtools = await page.context().newCDPSession(page);
  await Promise.all([copyFile(fileURLToPath(new URL('../../appearance/minecodex-wordmark.png', import.meta.url)), join(output, '晨光 一.png')), writeFile(join(output, 'broken.png'), 'not a picture'), writeFile(join(output, 'notes.txt'), 'text'), writeFile(join(output, 'unknown.xyz'), 'data'),
    copyFile(fileURLToPath(new URL('../../appearance/codexpage-wordmark.png', import.meta.url)), join(output, 'second.png'))]);
  const drag = (type, names) => devtools.send('Input.dispatchDragEvent', { type, x: 620, y: 420,
    data: { items: [], files: names.map(name => join(output, name)), dragOperationsMask: 1 } });
  // Only entering tells the page what is being dragged.
  const over = async names => { for (const type of ['dragEnter', 'dragOver']) await drag(type, names); };
  const drop = async names => { await over(names); await drag('drop', names); };
  const imports = () => sent.filter(message => message.type === 'asset.import').length;
  const toast = text => page.waitForFunction(text => document.querySelector('#toast').textContent.includes(text), text, { timeout: 5000 })
    .catch(async () => assert.fail(`expected “${text}”, but the page says “${await page.locator('#toast').textContent()}”`));
  const background = () => page.evaluate(() => W().assets.find(a => a.id === W().layers.find(l => l.part === 'bg')?.props.asset)?.name);
  const hint = page.locator('.filedrop');
  await page.evaluate(() => { S.qopen = 'bg'; renderQuick(); });
  await over(['晨光 一.png']);
  assert.match(await hint.innerText(), /换成背景/);
  await page.screenshot({ path: join(output, 'editor-drop.png') });
  await hint.waitFor({ state: 'detached', timeout: 3000 });   // the files left the window
  // The browser refuses a file that the page marked as unusable. One of unknown type is refused after the drop.
  await over(['notes.txt']);
  assert.match(await hint.innerText(), /暂不支持这种文件\s*可以拖入 PNG/);
  await drop(['unknown.xyz']);
  await toast('暂不支持这种文件。可以拖入 PNG');
  let before = imports();
  await drop(['晨光 一.png', 'second.png']);
  await toast('其余 1 个没有导入');
  assert.equal(await hint.count(), 0);
  assert.equal(await background(), '晨光 一.png');
  assert.equal(imports(), before + 1);
  assert.ok(await page.evaluate(() => W().assets.every(a => a.w > 0 && a.h > 0)), 'an imported picture has no size');
  // One bit per pixel: small on disk, but more pixels than the wallpaper library accepts.
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
    size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body)); return Buffer.concat([size, body, sum]); };
  const size = Buffer.alloc(13); size.writeUInt32BE(10000); size.writeUInt32BE(5001, 4); size[8] = 1;
  await writeFile(join(output, 'huge.png'), Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', size), chunk('IDAT', deflateSync(Buffer.alloc(1251 * 5001))), chunk('IEND', Buffer.alloc(0))]));
  await drop(['huge.png']);
  await toast('图片太大（10000×5001）');
  assert.equal(await background(), '晨光 一.png');
  await drop(['broken.png']);
  await toast('「broken.png」');
  assert.equal(await background(), '晨光 一.png', 'a damaged file replaced the background');
  // While one file is being copied, or a dialog is open, nothing else may start.
  const copying = hold('asset.import');
  await drop(['second.png']);
  await page.locator('.pending-asset').waitFor({ timeout: 5000 });
  before = imports();
  await over(['晨光 一.png']);
  assert.match(await hint.innerText(), /正在导入上一个素材/);
  await drop(['晨光 一.png']);
  await page.waitForTimeout(300);
  assert.equal(imports(), before);
  // Leaving now would lose the file that is still being copied.
  const closes = () => sent.filter(message => message.type === 'editor.close').length;
  const closed = closes();
  for (const button of ['#bBack', '#bDone']) {
    await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
    await page.locator(button).click();
    await toast('素材仍在导入');
  }
  assert.equal(closes(), closed, 'the editor closed during an import');
  const tell = data => page.evaluate(data => chrome.webview.dispatchEvent(new MessageEvent('message', { data })), data);
  const askToClose = async token => {
    await tell({ v: 1, type: 'host.requestClose', payload: { token } });
    const deadline = Date.now() + 5000;
    const replies = () => sent.filter(message => message.type === 'editor.closeResult' && message.id === token);
    // The first answer may only announce that the cover is still being made.
    while (!replies().some(message => !message.payload.pendingThumbnail) && Date.now() < deadline) await page.waitForTimeout(50);
    // The user stays, so editing goes on in this page.
    await tell({ v: 1, type: 'host.closeCancelled', payload: {} });
    return replies().map(message => message.payload);
  };
  assert.deepEqual(await askToClose('close-importing'), [{ saved: false, importing: true }]);
  copying();
  await toast('已换成你的背景');
  assert.equal(await background(), 'second.png');
  await page.locator('.pending-asset').waitFor({ state: 'detached', timeout: 5000 });
  assert.deepEqual((await askToClose('close-imported')).at(-1), { saved: true }, 'a finished import still blocks closing');

  // Copying from the wallpaper library is an import as well, even after its dialog was closed.
  await page.evaluate(() => { window.landed = []; openLib(asset => window.landed.push('first')); });
  await page.locator('.libcard:enabled').waitFor({ timeout: 5000 });
  const borrowing = hold('library.use');
  await page.locator('.libcard').click();
  await page.waitForFunction(() => document.querySelector('.libcard').disabled, null, { timeout: 5000 });
  assert.deepEqual(await askToClose('close-copying'), [{ saved: false, importing: true }]);
  await page.keyboard.press('Escape');
  await page.locator('.libdlg').waitFor({ state: 'detached', timeout: 5000 });
  // The late copy must not land in whatever the user chooses next.
  await page.evaluate(() => openLib(asset => window.landed.push('second')));
  await toast('正在导入上一个素材');
  await page.evaluate(() => pickAsset(asset => window.landed.push('third')));
  assert.equal(await page.locator('.libdlg').count(), 0);
  await page.locator('#bBack').click();
  await toast('素材仍在导入');
  assert.equal(closes(), closed, 'the editor closed during a library copy');
  borrowing();
  await page.waitForFunction(() => !importPending(), null, { timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => window.landed), [], 'a cancelled choice was applied');
  assert.equal(await background(), 'second.png');
  assert.deepEqual((await askToClose('close-copied')).at(-1), { saved: true });
  // The copy may arrive after the dialog closed but before its close event.
  await page.evaluate(() => { window.landed = []; openLib(asset => window.landed.push('closing')); });
  await page.locator('.libcard:enabled').waitFor({ timeout: 5000 });
  const racing = hold('library.use');
  await page.locator('.libcard').click();
  await page.waitForFunction(() => document.querySelector('.libcard').disabled, null, { timeout: 5000 });
  await page.evaluate(() => {
    // Keep the close event back until the copy has been handled.
    const dialog = document.querySelector('.libdlg');
    window.lateClose = new Promise(resolve => dialog.addEventListener('close', event => {
      if (event.isTrusted) { event.stopImmediatePropagation(); resolve(); }
    }, { capture: true }));
    dialog.close();
  });
  await page.evaluate(() => window.lateClose);
  racing();
  await page.waitForFunction(() => !importPending(), null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector('.libdlg')?.dispatchEvent(new Event('close')));
  assert.deepEqual(await page.evaluate(() => window.landed), [], 'a copy was applied after its dialog closed');

  // A choice made while a dropped file is still being copied is the newer one.
  const lateCopy = async (prepare, meanwhile) => {
    await page.evaluate(prepare);
    const slowly = hold('asset.import');
    await drop(['second.png']);
    await page.locator('.pending-asset').waitFor({ timeout: 5000 });
    await page.evaluate(meanwhile);
    slowly();
    await page.waitForFunction(() => !importPending(), null, { timeout: 5000 });
    await toast('放进了素材库');
  };
  await lateCopy(() => { S.qopen = 'launch'; renderQuick(); }, () => chooseLaunch('none'));
  assert.equal(await page.evaluate(() => W().launch.when), 'never', 'a dropped opening replaced a newer choice');
  assert.equal(await page.evaluate(() => W().layers.some(l => l.name === '启动图片')), false);
  await lateCopy(() => { undo(); S.qopen = 'theme'; renderQuick(); }, () => clearBackground());
  assert.equal(await page.evaluate(() => !!bgLayer()), false, 'a dropped background replaced a newer choice');
  await page.evaluate(() => undo());
  assert.equal(await background(), 'second.png');
  // The send button and picture modules have their own import buttons.
  const lateChoice = async (prepare, button, meanwhile) => {
    await page.evaluate(prepare);
    const slowly = hold('asset.import');
    await page.getByRole('button', { name: button, exact: true }).click({ timeout: 5000 });
    await page.locator('.pending-asset').waitFor({ timeout: 5000 });
    await meanwhile();
    slowly();
    await page.waitForFunction(() => !importPending(), null, { timeout: 5000 });
    await toast('放进了素材库');
  };
  await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await lateChoice(() => { setDepth(4); addSendButton(); S.qopen = 'send'; sendMode = 'detail'; renderQuick(); }, '导入图片',
    () => page.locator('[data-send-module-icon="ball"]').click());
  assert.equal(await page.evaluate(() => sendLayer().props.icon), 'ball', 'a late picture replaced the icon chosen after it');
  await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await lateChoice(() => { addModuleLayer('media', { name: '贴图', region: 'front', props: { asset: W().assets[0].id } }, false, ['home']); S.qopen = 'mods'; renderQuick(); },
    '从电脑选择', () => page.evaluate(() => removeLayer(selL())));
  const steps = await page.evaluate(() => S.undo.length);
  await page.evaluate(() => undo());
  assert.ok(await page.evaluate(() => W().layers.some(l => l.name === '贴图')), 'undo did not bring the removed module back');
  assert.equal(await page.evaluate(() => S.undo.length), steps - 1);
  await page.evaluate(() => { edit(() => { W().layers = W().layers.filter(l => l.name !== '贴图' && l.type !== 'sendButton'); }); S.sel = null; setDepth(3); S.qopen = 'theme'; renderQuick(); });
  before = imports();
  await page.evaluate(() => window.mcOpenLibrary());
  await page.locator('.libcard:enabled').waitFor({ timeout: 5000 });
  await drop(['晨光 一.png']);
  await page.waitForTimeout(300);
  assert.equal(imports(), before, 'a file was imported behind a dialog');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { S.qopen = 'launch'; renderQuick(); });
  await over(['second.png']);
  assert.match(await hint.innerText(), /设为启动画面/);
  await drop(['second.png']);
  await page.waitForFunction(() => W().launch.style === 'video' && W().layers.some(l => l.name === '启动图片'), null, { timeout: 5000 });
  assert.equal(await background(), 'second.png', 'the opening replaced the background');
  await page.evaluate(() => { finishLaunchPreview(); S.qopen = 'theme'; renderQuick(); });

  // Layers, pictures and templates also work without a mouse.
  const focused = () => page.evaluate(() => document.activeElement?.dataset.key ?? document.activeElement?.tagName);
  const layer = key => page.evaluate(key => { const l = W().layers.find(l => l.id === key); return l && { name: l.name, x: l.x, locked: l.locked }; }, key);
  const selected = () => page.evaluate(() => S.sel);
  assert.deepEqual(await page.evaluate(() => {
    FEAT.add('layers'); setDepth(5);
    edit(() => {
      W().layers = [L('gradient', { id: 'back', name: '背景' }), L('shape', { id: 'glow', name: '光斑', x: 10 }), L('text', { id: 'words', name: '标题', x: 10, w: 40, h: 20 })];
      S.sel = null;
    }, null, { insp: true });
    S.left = 'layers'; renderLeft();
    return $$('#leftBody .lname').map(node => node.dataset.key);
  }), ['words', 'glow', 'back']);
  await page.locator('#leftTabs button').last().focus();
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'words');
  await page.keyboard.press('ArrowDown');
  assert.deepEqual([await focused(), await selected()], ['glow', null], 'moving through the list must not select or move a layer');
  await page.keyboard.press('Enter');
  assert.deepEqual([await focused(), await selected()], ['glow', 'glow'], 'the keyboard lost its place after selecting');
  assert.equal(await page.locator('[data-key="glow"]').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  assert.deepEqual([await focused(), (await layer('glow')).x], ['glow', 10], 'list keys moved the layer on the canvas');
  await page.screenshot({ path: join(output, 'editor-layer-keys.png') });
  await page.keyboard.press('F2');
  await page.keyboard.type('微光');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.dataset.key === 'glow', null, { timeout: 2000 });
  assert.equal((await layer('glow')).name, '微光');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'glow:lock');
  const lock = await page.locator('[data-key="glow:lock"]').evaluate(node => [node.getBoundingClientRect().width, getComputedStyle(node).opacity]);
  assert.ok(lock[0] > 15 && lock[1] === '1', 'the focused button is invisible ' + lock);
  await page.keyboard.press('Space');
  assert.deepEqual([await focused(), (await layer('glow')).locked], ['glow:lock', true]);
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Delete');
  assert.deepEqual([await focused(), await layer('glow')], ['back', undefined], 'deleting must continue at the next layer');
  await page.keyboard.press('Control+z');
  assert.deepEqual([await focused(), (await layer('glow')).name], ['back', '微光'], 'undo must keep the keyboard in place');
  // With the mouse nothing changes: after a click the arrow keys move the layer itself.
  await page.locator('[data-key="words"]').click();
  assert.deepEqual([await focused(), await selected()], ['BODY', 'words']);
  await page.keyboard.press('ArrowRight');
  assert.equal((await layer('words')).x, 10.5, 'arrow keys no longer move a layer chosen with the mouse');
  await page.evaluate(() => { S.left = 'assets'; renderLeft(); });
  const layers = await page.evaluate(() => W().layers.length);
  await page.locator('.acard').first().focus();
  const card = await focused();
  // Dragging the thumbnail itself must not look like a file from outside. Layer rows can still be dragged.
  assert.deepEqual(await page.evaluate(() => {
    const starts = node => node.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
    const picture = starts(document.querySelector('.acard img'));
    S.left = 'layers'; renderLeft();
    const row = starts(document.querySelector('.lrow'));
    S.left = 'assets'; renderLeft();
    return [picture, row];
  }), [false, true]);
  await page.locator('.acard').first().focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => W().layers.length), layers + 1, 'Enter did not place the picture');
  assert.equal(await focused(), card);
  await page.evaluate(() => { S.left = 'templates'; renderLeft(); });
  if (await page.locator('.tcard').count() > 1) {
    await page.locator('.tcard').first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 'tpl1');
    await page.keyboard.press('Space');
    assert.match(await page.locator('#toast').innerText(), /已载入模板/);
  }
  // Trying the send button borrows the chat page for a few seconds.
  await page.evaluate(() => { setDepth(4); setScene('home'); edit(() => { W().layers = W().layers.filter(l => l.type !== 'sendButton'); }); addSendButton(); });
  await page.locator('#stage [data-preview-send-button]').click();
  assert.equal(await page.evaluate(() => S.scene), 'chat');
  await page.waitForFunction(() => S.scene === 'home' && S.state === 'idle', null, { timeout: 8000 });
  // The first click after typing an opening text must reach its button.
  await page.evaluate(() => {
    chooseLaunch('boot'); stopPlay(); setScene('home'); S.qopen = 'launch'; S.inspect = false; renderQuick();
    window.clicks = []; document.addEventListener('click', event => window.clicks.push(event.target.closest('[data-launch-play]') ? 'play' : event.target.tagName), true);
  });
  await page.locator('.qlaunch input[type=text]').first().fill('早');
  assert.equal(await page.evaluate(() => S.scene), 'launch');
  await page.locator('[data-launch-play]').hover();
  await page.mouse.down();
  await page.waitForTimeout(60);
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => window.clicks), ['play']);
  await page.evaluate(() => { stopPlay(); setScene('home'); });
  // The length of an opening video arrives late. It must not undo what was chosen meanwhile.
  let answer;
  await page.route('**/slow-*.mp4', async route => { await new Promise(resolve => { answer = resolve; }); await route.abort(); });
  const opening = () => page.evaluate(() => ({ when: W().launch.when, mine: W().layers.some(l => l.name === '启动视频') }));
  const slowOpening = async (id, meanwhile) => {
    answer = undefined;
    await page.evaluate(id => {
      ASSET_URL.set(id, `https://minecodex.test/${id}.mp4`);
      edit(() => { W().launch.when = 'always'; W().layers = W().layers.filter(l => l.name !== '启动视频'); });
      edit(() => W().assets.push({ id, name: id, kind: 'video' }));
      setLaunchMedia(W().assets.at(-1));
    }, id);
    assert.equal(await page.evaluate(() => importPending()), true, 'the editor may close before the opening is set');
    if (meanwhile) await page.evaluate(meanwhile);
    while (!answer) await page.waitForTimeout(20);
    answer();
    await page.waitForFunction(() => !importPending(), null, { timeout: 5000 });
    return opening();
  };
  assert.deepEqual(await slowOpening('slow-none', () => chooseLaunch('none')), { when: 'never', mine: false }, 'a late video replaced a newer choice');
  assert.equal((await slowOpening('slow-undo', () => undo())).mine, false, 'a late video came back after undo');
  assert.equal((await slowOpening('slow-kept', () => edit(() => { W().meta.name = '改名'; }))).mine, true, 'an unrelated edit cancelled the opening');
  assert.deepEqual(errors, []);
  console.log('PASS editor readiness, save, normalization, library loading, retry and slow copies, one import at a time, dropped files, download progress, failed verification and keyboard use');
} finally { await browser.close(); }
