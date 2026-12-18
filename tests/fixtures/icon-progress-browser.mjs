// Node <file> <Playwright module> <Edge executable> <fresh evidence directory>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { presentOperationUi } from '../../engine/scripts/injector.mjs';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 340 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.abort());
  const session = { evaluate: expression => page.evaluate(expression) };
  const host = page.locator('#chatgpt-dream-skin-operation');
  const meter = host.getByRole('progressbar');
  const mark = meter.locator('span').first();
  const assertProgress = async value => {
    assert.equal(await meter.textContent(), value + '%');
    assert.equal(await meter.getAttribute('aria-valuenow'), String(value));
    assert.equal(await mark.locator('img').evaluateAll(images => images.every(i => i.complete && i.naturalWidth > 0)), true);
    const [icon, number] = await Promise.all([mark.boundingBox(), meter.locator('span').last().boundingBox()]);
    assert.ok(number.y >= icon.y + icon.height, 'number belongs below the application icon');
    assert.ok(Math.abs(number.x + number.width / 2 - icon.x - icon.width / 2) < 1, 'number is centered');
  };
  for (const tone of ['night', 'day']) {
    await page.setContent('<body style="margin:0;background:' + (tone === 'night' ? '#101b2b' : '#fff') + '"><main style="height:100vh"></main></body>');
    const token = '1:' + Date.now() + ':1';
    const frames = [];
    for (const value of [0, 25, 50, 75, 100]) {
      const state = value === 100 ? 'success' : 'loading';
      assert.ok(await presentOperationUi(session, token, state, value === 100 ? '已应用壁纸' : '正在应用壁纸…', 3000, value));
      await page.locator('[data-visible="true"][data-state="' + state + '"]').waitFor();
      await mark.locator('img').evaluateAll(images => Promise.all(images.map(i => i.decode())));
      await assertProgress(value);
      const buffer = await mark.screenshot();
      frames.push(buffer.toString('base64'));
      await page.screenshot({ path: join(output, tone + '-' + value + '.png') });
    }
    const samples = await page.evaluate(async frames => {
      const pixels = [];
      let w, h;
      for (const png of frames) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + png;
        await img.decode();
        const canvas = document.createElement('canvas');
        w = canvas.width = img.naturalWidth;
        h = canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        pixels.push(ctx.getImageData(0, 0, w, h).data);
      }
      let count = 0, incorrect = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (Math.abs(x - w / 2) < 2 || Math.abs(y - h / 2) < 2) continue;
        const i = (y * w + x) * 4;
        const delta = (a, b) => Math.max(...[0, 1, 2].map(k => Math.abs(pixels[a][i+k] - pixels[b][i+k])));
        if (delta(0, 4) < 40) continue;
        const q = x >= w / 2 ? (y < h / 2 ? 1 : 2) : (y >= h / 2 ? 3 : 4);
        for (let step = 1; step <= 3; step++) {
          count++;
          if (delta(step, step >= q ? 4 : 0) > 4) incorrect++;
        }
      }
      return { count, incorrect };
    }, frames);
    assert.ok(samples.count > 1000 && samples.incorrect === 0, JSON.stringify(samples));
    console.log(tone, samples);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const token = '2:' + Date.now() + ':2';
  await presentOperationUi(session, token, 'loading', '正在检查显示效果…', 3000, 67);
  await page.waitForFunction(() => document.querySelector('#chatgpt-dream-skin-operation').shadowRoot
    .querySelector('[role=progressbar]').getAttribute('aria-valuenow') === '67');
  await assertProgress(67);
  await presentOperationUi(session, token, 'error', '显示校验失败');
  await page.locator('[data-state=error]').waitFor();
  assert.equal(await host.locator('.cp-icon-progress').isVisible(), false);
  assert.equal(await host.locator('.message').textContent(), '显示校验失败');
  await page.locator('#chatgpt-dream-skin-operation').evaluate(element => element.remove());
  const newer = '3:' + Date.now() + ':3';
  await presentOperationUi(session, newer, 'loading', '正在暂停壁纸…', 3000, 50);
  await presentOperationUi(session, token, 'success', '过期的任务');
  assert.equal(await host.getAttribute('data-operation-token'), newer);
  assert.equal(await host.getAttribute('data-state'), 'loading');
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({ ok: true, errors }));
  console.log('PASS clockwise sweep, numeric alignment, reduced motion, real transitions, failure and stale task recovery');
} finally {
  await browser.close();
}
