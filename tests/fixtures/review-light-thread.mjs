// Render a local comparison with the real renderer and synthetic artwork. No account or chat data.
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { loadPayload } from '../../engine/scripts/injector.mjs';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const browser = await chromium.launch({ executablePath, headless: true });
const measurements = [];
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 672 } });
  await page.route('**/*', route => route.abort());
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 672;
    const g = canvas.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 672);
    for (const [stop, color] of [[0,'#284563'],[.4,'#eb9a70'],[.49,'#ffdb9c'],[.5,'#627996'],[1,'#18344a']]) sky.addColorStop(stop, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, 1024, 672);
    g.fillStyle = '#fff7b6';
    g.beginPath(); g.arc(493, 267, 48, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = ['#634554','#323650','#0b263a'][i];
      g.beginPath(); g.moveTo(0,336);
      for (let x = 0; x <= 1024; x += 4) {
        g.lineTo(x, 277 + i * 23 + 28 * Math.sin(x / 95 + i) + 14 * Math.cos(x / 58) + 4 * Math.cos(x / 11 + i));
      }
      g.lineTo(1024, 336); g.fill();
    }
    for (let i = 0; i < 640; i++) {
      g.fillStyle = i % 3 ? '#fde7ac36' : '#29344c50';
      g.fillRect((i * 313) % 1050 - 36, 336 + (i * 73) % 336, 13 + i % 62, 1 + i % 2);
    }
    return canvas.toDataURL().split(',')[1];
  });
  await writeFile(join(output, 'landscape.png'), Buffer.from(image, 'base64'));
  await writeFile(join(output, 'theme.json'), JSON.stringify({ schemaVersion: 1, id: 'test', image: 'landscape.png' }));
  const { payload } = await loadPayload(output);
  await page.setContent(`<!doctype html><html class="electron-light" lang="zh-CN">
    <style>
      *{box-sizing:border-box}body{margin:0;color:#202328;font:15px/1.75 "Microsoft YaHei UI",system-ui}
      header{height:50px;line-height:50px;padding-left:32px;font-weight:600}
      main{position:relative;width:100vw;height:calc(100vh - 50px)}
      .thread-scroll-container{margin-left:112px;width:580px}
      .question{width:fit-content;margin:16px 0 16px auto;border-radius:18px;padding:8px 16px}
      article{padding:0 0 12px}h2{font-size:19px;margin:0 0 8px}ol{padding-left:22px;margin-top:4px}
      table{border-collapse:collapse;width:100%;text-align:left;margin:14px 0}
      td,th{border-bottom:1px solid #17213624;padding:5px 0}
      code{font:14px Consolas;background:#1118270e;border-radius:4px;padding:2px 5px}
      aside{position:absolute;top:0;right:24px;padding:14px 18px;width:212px;border-radius:14px;background:white;box-shadow:0 2px 12px #0001}
      .composer-surface-chrome{position:fixed;bottom:18px;left:112px;width:580px;height:92px;padding:12px 16px;
        border-radius:20px;border:1px solid #0002;box-shadow:0 2px 8px #0001}
      textarea{width:100%;font:inherit;background:none;resize:none;border:none;height:32px;display:block}
      button{float:right;color:white;border:none;border-radius:20px;height:28px;padding:0 12px;background:#2365c9}
    </style>
    <header data-app-shell-titlebar>旅行计划</header><main class="main-surface">
    <div class="thread-scroll-container"><div data-local-conversation-user-anchor>
    <div class="question max-w-lg rounded-2xl text-start">帮我安排一个周末的湖边散步路线。</div></div>
    <article data-local-conversation-final-assistant>
    <h2>傍晚从东岸出发</h2>
    <ol><li>沿着湖边的木栈道向西走，途中有几处长椅可以休息。</li>
    <li>在日落前半小时到达观景台，看看远山和水面的倒影。</li>
    <li>回程走北面的林间小路，沿途有路灯。</li></ol>
    <h2>时间安排</h2><table><thead><tr><th>路线</th><th>预计用时</th></tr></thead><tbody>
    <tr><td>东岸入口到芦苇荡</td><td>20 分钟</td></tr>
    <tr><td>芦苇荡到观景台</td><td>25 分钟</td></tr>
    <tr><td>林间小路回到起点</td><td>30 分钟</td></tr></tbody></table>
    可以把路线保存为 <code>route.gpx</code>，出发前离线打开一次。</article></div>
    <aside role="dialog"><b>路线信息</b><hr style="border:0;border-top:1px solid #0001">步行约 75 分钟<br>沿途有 3 处休息点</aside>
    <div class="composer-surface-chrome"><textarea placeholder="继续提问"></textarea>＋<button>发送</button></div></main></html>`);
  await page.evaluate(code => (0, eval)(code), payload);
  await page.evaluate(() => document.querySelector('img').decode());
  const measure = () => page.evaluate(() => Object.fromEntries(Object.entries({
    reply:'article', user:'.question', overlay:'#codex-dream-skin-video-overlay', code:'code', table:'td', pane:'aside', input:'.composer-surface-chrome',
  }).map(([id, selector]) => {
    const el = document.querySelector(selector), css = getComputedStyle(el);
    return [id, [css.backgroundColor, css.color, css.borderBottom, el.getBoundingClientRect().toJSON()]];
  })));
  for (const mode of ['light', 'dark']) {
    await page.evaluate(mode => { document.documentElement.className = 'electron-' + mode; }, mode);
    await page.waitForSelector('html[data-dream-shell="' + mode + '"]');
    const after = await measure();
    const restore = await page.evaluateHandle(() => {
      for (const sheet of [...document.adoptedStyleSheets, ...document.styleSheets]) {
        const rules = [...sheet.cssRules];
        const index = rules.findIndex(r => r.selectorText?.includes('data-local-conversation-final-assistant') &&
          r.style.backgroundColor === 'transparent');
        if (index < 0) continue;
        const text = rules[index].cssText;
        sheet.deleteRule(index);
        return () => sheet.insertRule(text, index);
      }
      throw new Error('Production light reply rule missing');
    });
    const before = await measure();
    if (mode === 'light') await page.screenshot({ path: join(output, 'light-before.png') });
    await restore.evaluate(fn => fn());
    await restore.dispose();
    assert.deepEqual(await measure(), after);
    if (mode === 'light') {
      assert.equal(before.reply[0], 'rgba(255, 255, 255, 0.34)');
      assert.equal(after.reply[0], 'rgba(0, 0, 0, 0)');
      await page.screenshot({ path: join(output, 'light-after.png') });
      before.reply[0] = after.reply[0];
    }
    assert.deepEqual(after, before);
    await page.fill('textarea', '输入正常');
    assert.equal(await page.inputValue('textarea'), '输入正常');
    await page.fill('textarea', '');
    await page.evaluate(() => {
      const box = document.querySelector('article');
      box.removeAttribute('data-local-conversation-final-assistant');
      box.setAttribute('data-message-author-role','assistant');
    });
    assert.deepEqual(await measure(), after);
    measurements.push({ mode, verified: true });
  }
  console.log(measurements);
} finally { await browser.close(); }
