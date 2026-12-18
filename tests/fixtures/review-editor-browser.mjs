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
for (const [, name] of html.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g)) {
  const file = ['work-summary.js', 'todo-view.js', 'fortune-cards.js', 'buddy-sheet.js'].includes(name)
    ? new URL(name.replace('.js', '.cjs'), engine) : new URL(name, host);
  sources.set(name, await readFile(file, 'utf8'));
}
const store = createWorkStore(output);
const { id } = await store.create({ v: 1, meta: { name: '文字测试' }, theme: {},
  layers: [{ type: 'text', id: 'title', name: '标题', region: 'main', x: 15, y: 28, w: 70, h: 14, props: { text: '草稿', color: '#ffffff', size: 18 } }] });
const session = createEditorSession({ store, workId: id, getAppearance: () => ({ theme: 'day', reducedMotion: true }) });
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 820 } });
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  await page.route('**/*', route => {
    const { origin: from, pathname } = new URL(route.request().url());
    const source = sources.get(pathname.slice(1));
    if (from !== 'https://minecodex.test' || !source) return route.abort();
    return route.fulfill({ body: source, contentType: pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  });
  await page.exposeFunction('sendToEditor', message => session.receive(origin, JSON.stringify(message)));
  await page.addInitScript({ content: `
    window.chrome ??= {};
    window.chrome.webview = new EventTarget();
    chrome.webview.postMessage = async message => {
      const data = await sendToEditor(message);
      chrome.webview.dispatchEvent(new MessageEvent('message', { data }));
    };
    ${await readFile(new URL('editor-adapter.js', host), 'utf8')}` });
  await page.goto(origin);
  await page.waitForFunction(() => window.minecodexHostReady, null, { timeout: 6000 });
  await page.evaluate(() => { W().layers[0].props.text = '教程 https://example.test/a，明天看'; draw(); save(); });
  await page.waitForFunction(() => document.querySelector('#saved').textContent.includes('调整'), null, { timeout: 4500 });
  assert.equal((await store.load(id)).work.layers[0].props.text, '教程，明天看');
  assert.match(await page.locator('#toast').innerText(), /教程，明天看/);
  assert.ok(await page.locator('#toast').isVisible());
  await page.screenshot({ path: join(output, 'text-normalization.png') });
  assert.deepEqual(errors, []);
  console.log('Passed isolated save, notification and persisted text check');
} finally { await browser.close(); }
