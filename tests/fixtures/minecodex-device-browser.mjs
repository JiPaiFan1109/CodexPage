// Run with Node, a Playwright module path, Edge path, evidence directory,
// built renderer and a local gallery-shinobu.minecodex fixture. No model call.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const [playwright, edge, output, bundle, workFile] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(path.resolve(playwright));
const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'));
const work = JSON.parse(await readFile(workFile, 'utf8'));
assert.equal(work.theme.look, 'gallery-shinobu');
const errors = [];
const checks = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: edge, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1368, height: 872 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html>
    <html lang="zh-CN" data-theme="dark"><head><style>
      body { margin:0; background:#10131a; color:#fff; }
      #frame { position:relative; height:100vh; --rail:260px; }
      [data-app-shell-surface-backing] { position:absolute; inset:0; background:#fff; }
      [data-app-shell-surface-backing]::before { content:""; position:absolute; inset:0; z-index:-1; background:#fff; }
      aside { position:absolute; width:var(--rail); inset:0 auto 0 0; background:#111; }
      main { position:absolute; inset:36px 0 0 var(--rail); background:#222; }
      [data-app-shell-titlebar] { height:46px; }
      .composer-surface-chrome { position:absolute; bottom:12px; width:90%; height:140px; background:#333; left:5%; }
      .Greeting-test { position:absolute; top:50%; left:35%; }
      #native { position:fixed; width:44px; height:44px; }
    </style></head><body><div id="frame" data-app-shell-frame>
    <div data-app-shell-surface-backing></div>
    <aside class="app-shell-left-panel"><button data-app-action-sidebar-thread-id="a" aria-current="page">会话</button></aside>
    <main class="main-surface"><div data-app-shell-titlebar></div>
      <div id="home" role="main"><div class="Greeting-test">
        <div><div data-testid="home-icon"></div><div class="heading-xl">欢迎 <button id="project">切换项目</button></div></div>
      </div></div>
      <section class="thread-scroll-container" hidden></section>
      <div class="composer-surface-chrome"><textarea aria-label="输入框"></textarea></div>
      <button id="native" hidden>原生</button>
    </main></div></body></html>`);
  await page.addScriptTag({ path: path.resolve(bundle) });
  const buddy = '[data-minecodex-buddy]';
  const overlay = '[data-minecodex-overlay]';
  const card = '[data-minecodex-todo]';
  const check = message => { checks.push(message); console.log('ok', message); };
  const tick = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const click = selector => page.locator(selector).first().click({ timeout: 2600 });
  const count = selector => page.locator(selector).count();
  const get = (selector, name) => page.locator(selector).first().getAttribute(name);
  const task = text => page.locator('.mct-input').fill(text);
  const poke = async () => {
    const r = await page.locator(buddy + ' canvas').boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height * .61;
    await page.mouse.click(x, y);
    assert.equal(await get(buddy, 'data-poked'), '');
  };
  await page.evaluate(async ({contract,work}) => {
    window.renderer = window.MineCodexRenderer.createRendererEntry(document, contract);
    window.faults = [];
    window.saved = {items:[]};
    window.fail = false;
    window.counts = { native:0, project:0, background:0 };
    for (const name of ['native','project']) document.getElementById(name).onclick = () => counts[name]++;
    document.querySelector('main').onclick = () => counts.background++;
    window.start = () => renderer.apply(work, {
      playOpening:false, todo:window.saved,
      loadTodo:async () => saved,
      saveTodo:async value => { if (fail) throw new Error('offline'); window.saved = value; },
      onError:error => faults.push(error.message),
    });
    if (!await start()) throw new Error('No overlay');
  }, { contract, work });
  await page.waitForTimeout(950);
  assert.deepEqual(await page.evaluate(() => faults), []);
  assert.equal(await count(overlay), 1);
  const rail = () => page.locator(overlay).evaluate(n => n.style.getPropertyValue('--minecodex-sidebar-width'));
  assert.equal(await rail(), '260px');
  const layout = await page.evaluate(() => {
    const q = s => document.querySelector(s);
    const wall = q('[data-minecodex-layer="wall"]').getBoundingClientRect();
    const side = getComputedStyle(q('aside')).backgroundColor;
    return {x:wall.x,width:wall.width,side,bg:['','::before'].map(part => getComputedStyle(q('[data-app-shell-surface-backing]'), part).backgroundColor)};
  });
  assert.equal(layout.x, 0);
  assert.equal(layout.width, 1368);
  assert.match(layout.side, /^rgba\(.+, 0\.[0-9]+\)$/);
  assert.deepEqual(layout.bg, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  await click('#project');
  assert.equal(await page.evaluate(() => counts.project), 1);
  await page.evaluate(() => document.querySelector('#frame').style.setProperty('--rail','0px'));
  await tick();
  assert.equal(await rail(), '0px');
  await page.evaluate(() => document.querySelector('#frame').style.removeProperty('--rail'));
  await tick();
  assert.equal(await rail(), '260px');
  check('one continuous wall, toggle sidebar, native project action');

  const canvas = await page.locator(buddy + ' canvas').boundingBox();
  await page.mouse.click(canvas.x + 1, canvas.y + 1);
  assert.equal(await get(buddy, 'data-poked'), null);
  await page.evaluate(r => {
    const btn = document.getElementById('native');
    btn.style.left = r.x + r.width / 2 - 22 + 'px';
    btn.style.top = r.y + r.height * .61 - 22 + 'px';
    btn.hidden = false;
  }, canvas);
  await click('#native');
  assert.equal(await page.evaluate(() => counts.native), 1);
  assert.equal(await get(buddy, 'data-poked'), null);
  await page.evaluate(() => document.getElementById('native').hidden = true);
  const before = await page.evaluate(() => counts.background);
  await poke();
  assert.equal(await page.evaluate(() => counts.background), before);
  await page.waitForFunction(() => !document.querySelector('[data-poked]'));
  await page.locator(buddy).focus();
  await page.keyboard.press('Enter');
  assert.equal(await get(buddy, 'data-poked'), '');
  await page.waitForFunction(() => !document.querySelector('[data-poked]'));
  // Real pointer input over the native page. The catch surface is the
  // painted alpha, never a full-screen hit layer or the actor's large canvas.
  const buddyBox = () => page.locator(buddy).boundingBox();
  const center = r => [r.x + r.width / 2,r.y + r.height * .42];
  const samePoint = (a,b,tolerance=1) => assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<tolerance,JSON.stringify({a,b}));
  const moveAcross = async (origin,dx,dy) => {
    const [x,y] = center(origin);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:6});
    assert.equal(await get(buddy,'data-carry'),'');
  };
  const home = await buddyBox();
  await page.keyboard.press('ArrowLeft');
  samePoint(await buddyBox(),{...home,x:home.x-12});
  await page.keyboard.press('Home');
  samePoint(await buddyBox(),home);
  const initialClicks = await page.evaluate(() => counts.background);
  await moveAcross(home,-163,-55);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await get(buddy,'data-carry'),null);
  samePoint(await buddyBox(),home);
  assert.equal(await page.evaluate(() => counts.background),initialClicks);
  await moveAcross(home,-333,-97);
  await page.mouse.up();
  const drop = await buddyBox();
  samePoint(drop,{x:home.x-333,y:home.y-97},2);
  assert.equal(await page.evaluate(() => counts.background),initialClicks);
  await page.waitForTimeout(720);
  const [mx,my] = center(drop);
  await page.mouse.move(mx,my);
  await page.mouse.down();
  await page.waitForFunction(() => document.querySelector('[data-minecodex-buddy]').hasAttribute('data-poked'));
  await page.mouse.up();
  samePoint(await buddyBox(),drop);
  await page.waitForTimeout(920);
  await page.mouse.dblclick(mx,my);
  assert.equal(await get(buddy,'data-following'),'');
  await page.mouse.move(mx-204,my-69,{steps:4});
  await page.waitForFunction(x => Math.abs(document.querySelector('[data-minecodex-buddy]').getBoundingClientRect().x-x)>26,drop.x);
  await page.waitForFunction(() => !document.querySelector('[data-following]'),null,{timeout:24000});
  samePoint(await buddyBox(),drop);
  await page.evaluate(() => { document.documentElement.classList.toggle('electron-dark'); renderer.refresh(); });
  await tick();
  samePoint(await buddyBox(),drop,2);
  await page.locator(buddy).focus();
  await page.keyboard.press('Home');
  samePoint(await buddyBox(),home,2);
  assert.equal(await page.evaluate(() => counts.background),initialClicks);
  check('key nudge and reset, Escape rollback, drag and hold, chase returns to drop, reflow and no page clicks');
  const menu = '[data-minecodex-pet-tools]';
  const ball = '[data-minecodex-ball]';
  const item = kind => '[data-pet-action="' + kind + '"]';
  await page.keyboard.press('Shift+F10');
  assert.equal(await count(menu),1);
  assert.equal(await page.locator(item('fetch')).evaluate(n => n === document.activeElement),true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator(item('follow')).evaluate(n => n === document.activeElement),true);
  await page.keyboard.press('Escape');
  assert.equal(await count(menu),0);
  assert.equal(await page.locator(buddy).evaluate(n => n === document.activeElement),true);
  await page.waitForTimeout(850);
  await page.mouse.click(...center(home),{button:'right'});
  await click(item('fetch'));
  await page.waitForFunction(() => !!document.querySelector('[data-minecodex-ball]'),null,{timeout:2800});
  assert.equal(await get(buddy,'data-catching'),'');
  await page.waitForFunction(x => Math.abs(document.querySelector('[data-minecodex-buddy]').getBoundingClientRect().x-x)>50,home.x);
  await page.waitForFunction(() => !document.querySelector('[data-catching]'),null,{timeout:22000});
  samePoint(await buddyBox(),home,2);
  assert.equal(await count(ball),0);
  assert.equal(await count(menu),0);
  assert.equal(await page.evaluate(() => counts.background),initialClicks);
  check('context actions, menu keyboard and focus, fetch, return and cleanup');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await tick();
  await poke();
  await page.locator(buddy).focus();
  await page.keyboard.press('Shift+F10');
  assert.equal(await count(item('fetch')+','+item('follow')),0);
  assert.equal(await count(item('pat')),1);
  await page.keyboard.press('Escape');
  check('transparent pixels and native buttons pass through, pointer and keyboard feedback, reduced motion');

  await task('中文输入中');
  await page.locator('.mct-input').evaluate(node => node.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true, isComposing:true})));
  assert.equal(await count('.mct-item'), 0);
  await page.keyboard.press('Enter');
  assert.equal(await count('.mct-item'), 1);
  assert.equal(await page.locator('textarea').inputValue(), '');
  await task('第二项');
  await click('.mct-submit');
  await click('.mct-text');
  await page.locator('.mct-edit').fill('新名字');
  await click('.mct-check');
  assert.equal(await get('.mct-check','aria-checked'), 'true');
  await page.locator('.mct-check').first().focus();
  await page.keyboard.press('Alt+ArrowDown');
  assert.deepEqual(await page.locator('.mct-text').allTextContents(), ['第二项','新名字']);
  await click('.mct-more');
  await click('[data-clear-all]');
  await click('#project');
  assert.equal(await get('.mct-more','aria-expanded'), 'false');
  assert.equal(await count('.mct-item'), 2);
  await click('.mct-more');
  await click('.mct-clear:not([data-clear-all])');
  await task('第三项');
  await page.keyboard.press('Enter');
  await click('.mct-undo button');
  assert.deepEqual(await page.locator('.mct-text').allTextContents(), ['第二项','新名字','第三项']);
  check('Chinese IME, Enter, edit then toggle, keyboard reordering, cancel clear, undo after new item');
  await page.evaluate(() => window.fail = true);
  await task('断开后的任务');
  await page.keyboard.press('Enter');
  await page.locator('.mct-retry').waitFor({state:'visible',timeout:3200});
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.equal(await count('.mct-item'), 4);
  await page.evaluate(() => window.fail = false);
  await click('.mct-retry');
  await page.locator('.mct-retry').waitFor({ state:'hidden', timeout:2500 });
  assert.equal(await page.evaluate(() => saved.items.length), 4);
  check('save failure, focus, retry');
  await task('切换前保留草稿');
  await page.evaluate(() => { document.documentElement.classList.add('electron-dark'); renderer.refresh(); });
  await tick();
  assert.equal(await page.locator('.mct-input').inputValue(), '切换前保留草稿');
  await page.setViewportSize({ width:720, height:520 });
  await tick();
  const rect = async selector => page.locator(selector).boundingBox();
  const taskRect = await rect(card), pet = await rect(buddy), chrome = await rect('.composer-surface-chrome');
  assert.ok(taskRect.y >= 82 && taskRect.y + taskRect.height <= pet.y && pet.y + pet.height < chrome.y,
    JSON.stringify({taskRect,pet,chrome}));
  check('short window and preserved draft');
  await page.setViewportSize({ width:1368, height:872 });
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(() => {
    document.getElementById('home').hidden = true;
    document.querySelector('.thread-scroll-container').hidden = false;
  });
  const state = async expected => {
    await tick();
    assert.equal(await get(buddy,'data-state'), expected);
  };
  await state('idle');
  await page.evaluate(() => {
    const message = document.createElement('div');
    message.dataset.messageAuthorRole = 'user';
    message.innerHTML = '<div role="alert">已达到使用额度</div>';
    document.querySelector('.thread-scroll-container').append(message);
  });
  await state('idle');
  const startTurn = () => page.evaluate(() => {
    const stop = document.createElement('button');
    stop.id = 'stop'; stop.setAttribute('aria-label','停止生成');
    document.querySelector('.composer-surface-chrome').append(stop);
  });
  await startTurn();
  await state('thinking');
  await page.evaluate(() => {
    document.getElementById('stop').remove();
    const end = document.createElement('div');
    end.setAttribute('data-local-conversation-final-assistant','');
    document.querySelector('.thread-scroll-container').append(end);
  });
  await state('done');
  await startTurn();
  await state('thinking');
  await page.evaluate(() => {
    document.getElementById('stop').remove();
    const alert = document.createElement('div');
    alert.setAttribute('role','alert');
    alert.textContent = '已达到使用额度';
    document.querySelector('.composer-surface-chrome').append(alert);
  });
  await state('error');
  await page.evaluate(() => document.querySelector('aside button').setAttribute('data-app-action-sidebar-thread-id','b'));
  await state('idle');
  check('synthetic native stop, final marker, usage alert, chat switch, no message-text trigger');
  await page.evaluate(() => {
    const panel = document.createElement('div');
    panel.dataset.settingsPanelSlug = 'general-settings';
    document.body.append(panel);
  });
  await tick();
  assert.equal(await count(overlay), 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('aside')).backgroundColor),'rgb(17, 17, 17)');
  await page.evaluate(() => document.querySelector('[data-settings-panel-slug]').remove());
  await tick();
  assert.equal(await count(overlay), 1);
  // Preserve native one-finger scrolling unless the gesture began on the
  // painted companion. Exercise the browser's touch-to-pan conversion.
  const touch = await page.context().newCDPSession(page);
  const pan = async (x,y) => {
    const send = (type,...touchPoints) => touch.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',{x,y});
    for(let i=1;i<=9;i++) await send('touchMove',{x:x-9*i,y:y-13*i});
    await send('touchEnd');
    await tick();
  };
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await page.evaluate(()=>{document.body.style.minHeight='250vh'});
  await page.waitForTimeout(520);
  const touchHome = await buddyBox();
  await pan(...center(touchHome));
  assert.ok(Math.abs((await buddyBox()).x-touchHome.x)>35);
  assert.equal(await page.evaluate(()=>scrollY),0);
  await pan(582,572);
  await page.waitForFunction(()=>scrollY>40,null,{timeout:3200});
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await touch.detach();
  await page.evaluate(()=>{document.body.style.minHeight='';window.scrollTo(0,0)});
  check('touch drag on painted art, ordinary scrolling outside, gesture cleanup');
  await page.evaluate(() => renderer.dispose());
  await tick();
  assert.equal(await count(overlay), 0);
  assert.deepEqual(await page.evaluate(() => faults), []);
  assert.deepEqual(errors, []);
  check('settings, remount, cleanup without duplicate styles or handlers');
  await writeFile(path.join(output, 'device-checks.json'), JSON.stringify({ checks, errors }, null, 2));
} finally {
  await browser.close();
}
