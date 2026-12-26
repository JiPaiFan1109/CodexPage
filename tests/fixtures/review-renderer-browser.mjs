// Node <this script> <Playwright folder> <Edge executable> <empty evidence folder>.
// Synthetic page, private browser profile and in-memory tasks only.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const bundle = await readFile(new URL('../../engine/minecodex/renderer-bundle.js', import.meta.url), 'utf8');
const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath, headless: true });
const checks = {};
const errors = [];
try {
  for (const scale of [1, 1.5]) {
    const page = await browser.newPage({ viewport: { width: 1040, height: 740 }, deviceScaleFactor: scale });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.abort());
    await page.setContent(`<!doctype html><html lang="zh-CN"><style>
      body { margin:0; color:#172034; font:16px system-ui; }
      main {position:relative; width:100vw; height:100vh; background:#f3f5fa}
      [data-app-shell-titlebar] {height:46px; padding:0 24px; line-height:46px; background:#f3f5fa}
      .composer-surface-chrome {position:absolute; bottom:12px; left:5%; width:90%; height:140px}
      textarea {font:inherit; width:100%; height:100%; background:white; padding:16px; border:1px solid #617da9; border-radius:18px; box-sizing:border-box}
    </style><main class="main-surface"><div data-app-shell-titlebar>本地布局测试</div>
    <div class="Greeting-test" role="main"><div data-testid="home-icon"></div></div>
    <section class="thread-scroll-container" hidden></section>
    <div class="composer-surface-chrome"><textarea placeholder="输入消息"></textarea></div></main></html>`);
    await page.addScriptTag({ content: bundle });
    await page.evaluate(async contract => {
      window.entry = MineCodexRenderer.createRendererEntry(document, contract);
      window.tasks = { items: [] };
      window.options = {
        playOpening: false, loadTodo: async () => tasks, saveTodo: async value => { tasks = value; },
      };
      window.draft = { v: 1, meta: {}, theme: {}, layers: [
        { type: 'todo', id: 'card', scale: 3, rotate: 47, opacity: 0, kblur: 18, x: 10, y: 15, w: 999, h: 1000,
          motion: { loop: 'bounce', parallax: 2 }, kf: { y: [{ t: 0, v: 90 }] } },
        { type: 'todo', id: 'other' },
      ] };
      if (!await entry.apply(draft, options)) throw Error('Not applied');
    }, contract);
    const tick = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    for (const [width, height] of [[1040, 740], [560, 280], [420, 190]]) {
      await page.setViewportSize({ width, height });
      await tick();
      const bounds = await page.evaluate(() => {
        const q = s => document.querySelector(s);
        const input = q('textarea').getBoundingClientRect();
        const card = q('[data-minecodex-layer="card"]');
        const rect = card.getBoundingClientRect();
        const hits = [];
        for (let x = input.left + 4; x < input.right; x += 12) {
          for (let y = input.top + 4; y < input.bottom; y += 10) {
            if (document.elementFromPoint(x, y)?.closest('[data-minecodex-overlay]')) hits.push([x, y]);
          }
        }
        return { top: rect.top, bottom: rect.bottom, height: rect.height, composer: input.top,
          visible: getComputedStyle(q('[data-minecodex-todo]')).visibility,
          opacity: getComputedStyle(card).opacity, cards: document.querySelectorAll('[data-minecodex-todo]').length, hits };
      });
      assert.equal(bounds.cards, 1);
      assert.equal(bounds.opacity, '0.65');
      assert.ok(!bounds.height || bounds.bottom <= bounds.composer);
      assert.equal(bounds.hits.length, 0);
      assert.equal(bounds.visible, bounds.height < 94 ? 'hidden' : 'visible');
      await page.locator('textarea').click({ timeout: 2000 });
      await page.keyboard.type('test');
      assert.equal(await page.locator('textarea').inputValue(), 'test');
      await page.locator('textarea').fill('');
      checks[width + 'x' + height + '@' + scale] = bounds;
      await page.screenshot({ path: join(output, 'composer-' + width + '-' + scale + '.png') });
    }
    if (scale === 1) {
      await page.setViewportSize({ width: 1040, height: 740 });
      await page.evaluate(async () => {
        entry.dispose();
        window.failures = [];
        const source = document.createElement('canvas');
        source.width = source.height = 2048;
        const pen = source.getContext('2d');
        pen.fillStyle = '#4169b8';
        pen.fillRect(0, 0, 2048, 2048);
        pen.fillStyle = '#ffd27a';
        pen.fillRect(512, 512, 1024, 1024);
        window.large = await createImageBitmap(source);
        const work = { v: 1, meta: {}, theme: {}, assets: [{ id: 'am', kind: 'image' }], layers: [
          { type: 'todo', id: 'tasks', x: 10, y: 10, w: 30, scenes: ['home', 'chat'] },
          ...Array.from({ length: 5 }, (_, i) => ({ type: 'media', id: 'm' + i, scenes: ['chat'], x: i * 20, y: 0, w: 20, h: 60, props: { asset: 'am' } })),
        ] };
        await entry.apply(work, { ...options, resolveBitmap: () => large, onError: e => failures.push(e.message) });
        window.gotoChat = chat => {
          document.querySelector('.Greeting-test').hidden = chat;
          document.querySelector('section').hidden = !chat;
          entry.refresh();
        };
      });
      // Every layer has a canvas of its own. Together they would be too large, so all of them become smaller.
      await page.evaluate(() => gotoChat(true));
      await tick();
      const copies = await page.evaluate(() => Array.from(document.querySelectorAll('[data-minecodex-layer^="m"] canvas'), canvas => {
        const { width, height } = canvas, pen = canvas.getContext('2d');
        return [width, height, ...pen.getImageData(width / 2, height / 2, 1, 1).data.slice(0, 3), ...pen.getImageData(9, 9, 1, 1).data.slice(0, 3)];
      }));
      assert.deepEqual(copies, Array(5).fill([1831, 1831, 255, 210, 122, 65, 105, 184]));
      assert.deepEqual(await page.evaluate(() => failures), []);
      checks.copies = copies[0];
      await page.screenshot({ path: join(output, 'copies.png') });
      // A picture that cannot be drawn leaves the previous scene in place.
      await page.evaluate(() => { gotoChat(false); large.close(); });
      await tick();
      await page.locator('.mct-input').fill('unfinished');
      await page.evaluate(() => { window.priorTask = document.activeElement; gotoChat(true); });
      for (let i = 0; i < 12; i++) {
        await page.evaluate(() => { document.querySelector('section').textContent += 'x'; entry.refresh(); });
        await tick();
      }
      assert.deepEqual(await page.evaluate(() => failures), ['Expected an open ImageBitmap']);
      assert.ok(await page.evaluate(() => priorTask.isConnected && priorTask.value === 'unfinished' && priorTask === document.activeElement));
      await page.evaluate(() => gotoChat(false));
      await tick();
      await page.evaluate(() => gotoChat(true));
      await tick();
      assert.equal(await page.evaluate(() => failures.length), 2);
      await page.evaluate(() => entry.dispose());
      checks.sceneRollback = 'one error per input, live draft and focus preserved';
      await page.evaluate(async contract => {
        gotoChat(false);
        window.entry = MineCodexRenderer.createRendererEntry(document, contract);
        await entry.apply({ v:1, meta:{}, theme:{}, layers:['float', 'flow'].map((loop, i) => ({
          id:'dots' + i, type:'shape', w:70, h:60, x:i * 20, y:10, props:{kind:'dots',thick:3},
          motion:{loop, speed:1},
        })) }, options);
      }, contract);
      for (const reducedMotion of ['no-preference', 'reduce']) {
        await page.emulateMedia({ reducedMotion });
        await tick();
        const sizes = await page.evaluate(() => Array.from(document.querySelectorAll('[data-minecodex-layer^="dots"]'),
          n => getComputedStyle(n.firstElementChild.firstElementChild).backgroundSize));
        assert.deepEqual(sizes, ['20px 20px', '20px 20px']);
        checks['dots ' + reducedMotion] = sizes;
      }
      await page.screenshot({ path: join(output, 'dots.png') });
      await page.evaluate(() => entry.dispose());
      // Six sheets do not fit, so they become smaller, cut between their cells. With other cells a sheet has to be read again.
      const answers = await page.evaluate(async contract => {
        window.entry = MineCodexRenderer.createRendererEntry(document, contract);
        const source = new OffscreenCanvas(1536, 1872);
        source.getContext('2d').fillRect(0, 0, 1536, 1872);
        const sheet = await source.convertToBlob(), found = [];
        const pets = (count, cols) => ({ v: 1, meta: {}, theme: {}, assets: Array.from({ length: count }, (_, i) => ({ id: 'as' + i, kind: 'image' })),
          layers: Array.from({ length: count }, (_, i) => ({ id: 'pet' + i, type: 'sprite', x: i * 10, y: 10, w: 8, h: 30,
            props: { asset: 'as' + i, cols: i ? 8 : cols, rows: 9, frames: 4 } })) });
        for (const count of [2, 6]) {
          if (!await entry.apply(pets(count, 8), { playOpening: false, loadAsset: async () => sheet })) throw Error('Not applied');
          found.push([document.querySelectorAll('[data-minecodex-layer^="pet"] canvas').length, entry.update(pets(count, 8)), entry.update(pets(count, 4))]);
        }
        entry.dispose();
        return found;
      }, contract);
      assert.deepEqual(answers, [[2, true, true], [6, true, false]]);
      checks.recut = 'a smaller sheet is read again for other cells';
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'browser-checks.json'), JSON.stringify(checks, null, 2));
  console.log('Passed', Object.keys(checks).length, 'isolated renderer checks');
} finally { await browser.close(); }
