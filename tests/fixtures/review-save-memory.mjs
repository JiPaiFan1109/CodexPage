// Exercise the real browser binding and renderer against a throwaway Edge page.
// Node <this script> <Playwright folder> <Edge executable> <empty evidence folder>.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { followRendererWorkSession } from '../../engine/minecodex/renderer-work-session.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
import { createAssetStore } from '../../engine/minecodex/asset-store.mjs';
import { prepareRuntimeWork } from '../../engine/minecodex/runtime-work-store.mjs';

const [playwright, executablePath, root] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const bundle = await readFile(new URL('../../engine/minecodex/renderer-bundle.js', import.meta.url), 'utf8');
const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'));
const store = createWorkStore(root);
const assets = createAssetStore(root);
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.abort());
  await page.setContent(`<!doctype html><main class="main-surface" style="height:100vh">
    <div class="Greeting-test" role="main"><div data-testid="home-icon"></div></div>
    <div class="composer-surface-chrome" style="position:fixed;bottom:0"><textarea></textarea></div></main>`);
  const images = [];
  for (const color of ['navy', 'teal']) {
    const png = await page.evaluate(color => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 360;
      const ctx = c.getContext('2d');
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      return c.toDataURL();
    }, color);
    images.push(await assets.importEmbedded(png, color));
  }
  const { id } = await store.create({ v: 1, meta: { name: 'test' }, theme: {}, launch: { when: 'never' },
    assets: images, layers: [
      { type: 'media', id: 'wall', props: { asset: images[0].id } },
      { type: 'text', id: 'title', props: { text: 'before' } },
      { type: 'todo', id: 'tasks', w: 22, h: 60 },
    ] });
  const cdp = await page.context().newCDPSession(page);
  let reads = 0, groups = 0, cleaned = 0;
  const contexts = new Set();
  const adapter = {
    on: cdp.on.bind(cdp), off: cdp.off.bind(cdp),
    async send(method, params) {
      const result = await cdp.send(method, params);
      if (method === 'Page.createIsolatedWorld') contexts.add(result.executionContextId);
      if (method === 'Runtime.releaseObjectGroup') groups++;
      if (method === 'Runtime.removeBinding') cleaned++;
      return result;
    },
  };
  const samples = [];
  const sample = async label => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize, embedderHeapUsedSize } = await cdp.send('Runtime.getHeapUsage');
    const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    samples.push({ label, usedSize, embedderHeapUsedSize, nodes, jsEventListeners, reads, worlds: contexts.size, cleaned, groups });
  };
  const live = await followRendererWorkSession(adapter, {
    bundle, contract, acceptsDocument: url => url === 'about:blank',
    onError: error => errors.push(error.message),
    async prepare() {
      const snapshot = await prepareRuntimeWork(root, id);
      return { ...snapshot, openAsset: id => { reads++; return snapshot.openAsset(id); } };
    },
  });
  try {
    const edit = async (text, image = images[0]) => {
      const { revision, work } = await store.load(id);
      work.layers[1].props.text = text;
      work.layers[0].props.asset = image.id;
      await store.save(id, revision, work);
      await live.updateWork();
      assert.equal(await page.locator('[data-minecodex-layer="title"]').textContent({ timeout: 3000 }), text);
      assert.equal(await page.locator('[data-minecodex-overlay] canvas').count(), 1);
    };
    await page.locator('.mct-input').fill('draft', { timeout: 3500 });
    await page.evaluate(() => { window.overlay = document.querySelector('[data-minecodex-overlay]'); });
    for (let i = 0; i < 12; i++) await edit('warm' + i);
    await sample('warm');
    for (let i = 1; i <= 120; i++) {
      await edit('revision ' + i);
      if (i % 40 === 0) await sample('edit ' + i);
    }
    assert.ok(await page.evaluate(() => overlay.isConnected && document.querySelector('.mct-input').value === 'draft'));
    assert.equal(reads, 1);
    assert.equal(groups, 0);
    await page.evaluate(() => { window.overlay = null; });
    for (let i = 1; i <= 8; i++) await edit('media ' + i, images[i % 2]);
    await sample('8 media changes');
    assert.equal(reads, 9);
    assert.equal(contexts.size, 1);
    assert.equal(cleaned, 8);
    assert.equal(groups, 8);
    const [first] = samples;
    for (const current of samples) {
      assert.ok(current.usedSize < first.usedSize + 4 * 1024 * 1024, JSON.stringify(current));
      assert.ok(current.nodes < first.nodes + 120, JSON.stringify(current));
      assert.ok(current.jsEventListeners < first.jsEventListeners + 24, JSON.stringify(current));
    }
  } finally {
    await live.dispose();
    await sample('disposed');
    await writeFile(join(root, 'memory.json'), JSON.stringify(samples, null, 2));
    console.table(samples);
  }
  assert.equal(await page.locator('[data-minecodex-overlay]').count(), 0);
  assert.equal(cleaned, 9);
  assert.equal(groups, 9);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
