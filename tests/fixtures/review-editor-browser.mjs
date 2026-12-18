// Exercise the shipped adapter with the real editor protocol, synthetic transport and throwaway store.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createEditorSession } from '../../engine/minecodex/editor-session.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';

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
const holds = new Map();
function hold(name) {
  const gate = Promise.withResolvers();
  holds.set(name, gate.promise);
  return () => { holds.delete(name); gate.resolve(); };
}
const session = createEditorSession({
  store, workId: id, getAppearance: () => ({ theme: 'day', reducedMotion: true }),
  importAsset: () => { throw Object.assign(Error('已取消导入'), { code: 'cancelled' }); },
  getCatalog: () => ({ downloads: [{ key: 'bit', name: '研习室' }] }),
  async getPreset(key, report) {
    assert.equal(key, 'bit');
    await report({ done: 37, total: 100 });
    await holds.get('transfer');
    throw Error('fixture verification failure');
  },
  library: {
    list: () => ({ items: [{ id: 'fixture', kind: 'image', size: 4096, name: '测试图片' }] }),
    use: () => { throw Error('fixture copy failure'); },
  },
});
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 820 } });
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  await page.route('**/*', route => {
    const { origin: from, pathname } = new URL(route.request().url());
    const source = sources.get(pathname.slice(1));
    if (from !== 'https://minecodex.test' || !source) return route.abort();
    return route.fulfill({ body: source, contentType: pathname.endsWith('.ico') ? 'image/x-icon' : pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  });
  await page.exposeFunction('sendToEditor', async message => {
    await holds.get(message.type);
    return session.receive(origin, JSON.stringify(message), undefined, (id, { done, total }) =>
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
  await page.keyboard.press('Escape');
  const imported = hold('asset.import');
  await page.evaluate(() => { document.getElementById('fileIn').click(); });
  await progress('.pending-asset', 50);
  assert.equal(await page.locator('#saved').isVisible(), false);
  assert.match(await page.locator('.pending-asset').textContent(), /正在导入素材/);
  imported();
  await page.locator('.topl .cp-icon-progress').waitFor({ state: 'detached', timeout: 5000 });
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
  assert.deepEqual(errors, []);
  console.log('PASS editor readiness, save, normalization, library loading and retry, file cancellation, download progress and failed verification');
} finally { await browser.close(); }
