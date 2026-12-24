// Node <this script> <Playwright folder> <Edge executable> <empty evidence folder> [one part only].
// A synthetic page with the structure of Codex, a private browser profile and in-memory data only.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [playwright, executablePath, output, only] = process.argv.slice(2);
const bundle = await readFile(new URL('../../engine/minecodex/renderer-bundle.js', import.meta.url), 'utf8');
const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'));
const video = (await readFile(new URL('../../docs/media/earth-demo.mp4', import.meta.url))).toString('base64');
const browser = await createRequire(import.meta.url)(resolve(playwright)).chromium.launch({ executablePath, headless: true });
const errors = [];
const checks = {};
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8"><style>
  body { margin:0; background:#191919; color:#ddd; font:16px system-ui; overflow:hidden }
  #frame { position:relative; display:flex; width:calc(100vw / var(--codex-window-zoom)); height:calc(100vh / var(--codex-window-zoom)); zoom:var(--codex-window-zoom) }
  aside { width:240px; flex:none; background:#222 } main { position:relative; flex:1; min-width:0 }
  header { height:46px } [role=main], .thread-scroll-container { position:absolute; inset:46px 0 160px }
  .composer-surface-chrome { position:absolute; top:46%; left:12%; width:76%; height:120px; background:#333; border-radius:18px }
  textarea { width:80%; height:60px } [hidden] { display:none !important }
</style><body style="--codex-window-zoom:1"><div id="frame" data-app-shell-frame>
  <aside class="app-shell-left-panel"><div data-app-action-sidebar-thread-id="one">对话</div></aside>
  <main class="main-surface"><header data-app-shell-titlebar>标题</header>
    <section id="home" role="main"><i data-testid="home-icon">图标</i></section>
    <section id="chat" class="thread-scroll-container" hidden></section>
    <div class="composer-surface-chrome"><textarea placeholder="输入消息"></textarea>
      <button id="send" aria-label="发送"><svg width="16" height="16"></svg></button></div>
  </main></div></body></html>`;

async function openPage(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, ...options });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url() === 'http://codex.test/'
    ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
  await page.goto('http://codex.test/');
  await page.addScriptTag({ content: bundle });
  // Codex reports the rectangles of a zoomed frame in window pixels, as every Chromium
  // since version 128 does. An older browser gets the same answers here.
  await page.evaluate(() => {
    if ('currentCSSZoom' in Element.prototype) return;
    const measure = Element.prototype.getBoundingClientRect;
    Object.defineProperty(Element.prototype, 'currentCSSZoom', { get() {
      let zoom = 1;
      for (let node = this; node; node = node.parentElement) zoom *= Number(getComputedStyle(node).zoom);
      return zoom;
    } });
    Element.prototype.getBoundingClientRect = function () {
      const { x, y, width, height } = measure.call(this), zoom = this.currentCSSZoom;
      return new DOMRect(x * zoom, y * zoom, width * zoom, height * zoom);
    };
  });
  await page.evaluate(contract => {
    window.failures = [];
    window.entry = MineCodexRenderer.createRendererEntry(document, contract);
    window.apply = (work, options) => entry.apply(work, { playOpening: false, onError: error => failures.push(error.message), ...options });
    window.go = chat => {
      document.querySelector('#home').hidden = chat;
      document.querySelector('#chat').hidden = !chat;
      document.querySelector('[data-app-action-sidebar-thread-id]').toggleAttribute('aria-current', chat);
      if (chat) document.querySelector('[data-app-action-sidebar-thread-id]').setAttribute('aria-current', 'page');
    };
    window.tick = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    window.wait = ms => new Promise(done => setTimeout(done, ms));
  }, contract);
  return page;
}

async function windowZoom() {
  const page = await openPage({ reducedMotion: 'reduce' });
  await page.evaluate(() => apply({ v: 1, meta: {}, theme: {}, assets: [{ id: 'aslime', kind: 'image', builtin: 'slime' }], layers: [
    { type: 'gradient', id: 'wall', region: 'main', x: 0, y: 0, w: 100, h: 100 },
    { type: 'gradient', id: 'rail', region: 'side', x: 0, y: 0, w: 100, h: 100 },
    { type: 'todo', id: 'todo', region: 'main', x: 4, y: 4, w: 30, h: 90 },
    { type: 'sprite', id: 'pet', region: 'main', x: 72, y: 74, w: 16, h: 24, props: { asset: 'aslime', live: true } },
  ] }, { todo: { items: [] }, saveTodo: async state => state }));
  const measured = {};
  for (const zoom of [1, 1.1, 1.2, .8, 1.5, 1]) {
    measured[zoom] = await page.evaluate(async zoom => {
      document.body.style.setProperty('--codex-window-zoom', zoom);
      await tick(); await tick();
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const layer = id => box(`[data-minecodex-layer="${id}"]`);
      return { main: box('main').left, header: box('header').bottom, composer: box('.composer-surface-chrome').top,
        wall: layer('wall').left, rail: layer('rail').right, todo: { top: layer('todo').top, bottom: layer('todo').bottom },
        pet: { top: layer('pet').top, bottom: layer('pet').bottom, right: layer('pet').right },
        compact: document.querySelector('[data-minecodex-overlay]').hasAttribute('data-compact-widgets') };
    }, zoom);
    await page.screenshot({ path: join(output, `zoom-${zoom}.png`) });
    const { main, header, composer, wall, rail, todo, pet } = measured[zoom];
    const at = `${zoom}: ${JSON.stringify(measured[zoom])}`;
    assert.ok(Math.abs(wall - main) <= 1 && Math.abs(rail - main) <= 1, `The artwork missed the sidebar edge at ${at}`);
    assert.ok(todo.top >= header && todo.bottom <= composer && todo.bottom - todo.top > 90, `The task card left its room at ${at}`);
    assert.ok(pet.top >= header && pet.bottom <= composer + 1, `The companion left its room at ${at}`);
  }
  // The companion can still be moved, and it stops at the same edges.
  const moved = await page.evaluate(async () => {
    document.body.style.setProperty('--codex-window-zoom', 1.2);
    await tick(); await tick();
    const pet = document.querySelector('[data-minecodex-buddy]'), layer = pet.closest('[data-minecodex-layer]');
    pet.focus();
    const press = async (key, count) => {
      for (let i = 0; i < count; i++) pet.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await tick();
      return layer.getBoundingClientRect();
    };
    const step = (await press('ArrowLeft', 0)).left - (await press('ArrowLeft', 2)).left;
    const top = (await press('ArrowUp', 60)).top, bottom = (await press('ArrowDown', 80)).bottom;
    return { step, top, bottom, header: document.querySelector('header').getBoundingClientRect().bottom,
      composer: document.querySelector('.composer-surface-chrome').getBoundingClientRect().top };
  });
  assert.ok(Math.abs(moved.step - 24) < .5 && moved.top >= moved.header && moved.top < moved.header + 20 &&
    moved.bottom <= moved.composer && moved.bottom > moved.composer - 20, `A moved companion missed its edges ${JSON.stringify(moved)}`);
  await page.evaluate(() => entry.dispose());
  await page.close();
  return { ...measured, moved };
}

async function videoAcrossPages() {
  const page = await openPage();
  await page.evaluate(async encoded => {
    const clip = new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: 'video/mp4' });
    const other = clip.slice(0, clip.size, clip.type);
    await apply({ v: 1, meta: {}, theme: {}, assets: [{ id: 'aclip', kind: 'video' }, { id: 'aother', kind: 'video' }], layers: [
      { type: 'media', id: 'wall', region: 'full', x: 0, y: 0, w: 100, h: 100, scenes: ['home', 'chat'], props: { asset: 'aclip' } },
      { type: 'media', id: 'small', region: 'full', x: 0, y: 0, w: 9, h: 9, scenes: ['home'], props: { asset: 'aother' } },
      { type: 'text', id: 'note', region: 'full', x: 0, y: 0, w: 9, h: 9, scenes: ['home', 'chat'], props: { text: '文字' } },
    ] }, { resolveVideo: id => id === 'aclip' ? clip : other });
    // The element that fades in, and how visible it is on its way to the screen.
    window.shown = id => Number(getComputedStyle(document.querySelector(`[data-minecodex-layer="${id}"]`).firstElementChild).opacity);
    window.clip = document.querySelector('[data-minecodex-layer="wall"] video');
    window.revoked = [];
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => { revoked.push(url); revoke(url); };
  }, video);
  await page.waitForFunction(() => clip.currentTime > 1 && shown('wall') === 1);
  const result = await page.evaluate(async () => {
    const steps = [];
    const small = document.querySelector('[data-minecodex-layer="small"] video').src;
    for (const chat of [true, false]) {
      const before = clip.currentTime;
      go(chat);
      let lowest = 1, first;
      for (let i = 0; i < 12; i++) {
        await new Promise(done => requestAnimationFrame(done));
        if (document.querySelector('[data-minecodex-overlay]').dataset.minecodexScene !== (chat ? 'chat' : 'home')) continue;
        lowest = Math.min(lowest, shown('wall'));
        first ??= shown('note');
      }
      const now = document.querySelector('[data-minecodex-layer="wall"] video');
      steps.push({ chat, same: now === clip, went: now.currentTime - before, playing: !now.paused, lowest, note: first });
      // A later change on the same page must not start the entrance again.
      document.documentElement.dataset.theme = chat ? 'light' : 'dark';
      for (let i = 0; i < 6; i++) { await new Promise(done => requestAnimationFrame(done)); lowest = Math.min(lowest, shown('wall')); }
      steps.at(-1).afterTheme = lowest;
    }
    const playing = [...document.querySelectorAll('[data-minecodex-overlay] video')].map(v => v.src);
    entry.dispose();
    return { steps, small: revoked.includes(small), leftovers: playing.filter(url => !revoked.includes(url)).length };
  });
  await page.close();
  for (const step of result.steps) {
    const at = JSON.stringify(step);
    assert.ok(step.same && step.playing && step.went > 0 && step.went < 2, `The video started again ${at}`);
    assert.ok(step.lowest === 1 && step.afterTheme === 1, `The video faded in again ${at}`);
    assert.ok(step.note < .5, `Another layer lost its entrance ${at}`);
  }
  assert.ok(result.small && result.leftovers === 0, 'A video address was kept');
  return result;
}

async function firstMessage() {
  const page = await openPage();
  await page.evaluate(() => {
    const send = document.querySelector('#send'), field = document.querySelector('textarea'), chat = document.querySelector('#chat');
    const label = text => send.setAttribute('aria-label', text);
    // What Codex shows on its button, in the order of a real conversation.
    window.codex = {
      running: false,
      submit() {
        if (!field.value.trim()) return;
        field.value = '';
        if (!this.running) chat.append(Object.assign(document.createElement('p'), { textContent: '问题' }));
        chat.lastElementChild.setAttribute('data-local-conversation-user-anchor', '');
        this.running = true;
        label('停止');
        go(true);
      },
      finish() {
        chat.append(document.createElement('article'));
        chat.lastElementChild.setAttribute('data-local-conversation-final-assistant', '');
        this.running = false;
        label('发送');
      },
    };
    field.addEventListener('input', () => label(field.value && codex.running ? '引导' : codex.running ? '停止' : '发送'));
    field.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      codex.submit();
    });
    window.played = 0;
    new MutationObserver(records => {
      for (const { addedNodes } of records) for (const node of addedNodes) played += Number(node.hasAttribute?.('data-minecodex-send-feedback') ?? 0);
    }).observe(document.body, { childList: true });
    window.state = async () => {
      await tick();
      return { layers: [...document.querySelectorAll('[data-minecodex-layer]')].map(layer => layer.dataset.minecodexLayer).join(),
        glyph: document.querySelector('[data-minecodex-send-glyph]')?.dataset.minecodexSendGlyph ?? null, played };
    };
    return apply({ v: 1, meta: {}, theme: {}, layers: [
      { type: 'sendButton', id: 'send', props: { icon: 'bolt', feedback: 'ripple' } },
      { type: 'text', id: 'thinking', scenes: ['chat'], react: { thinking: 'only' } },
      { type: 'text', id: 'done', scenes: ['chat'], react: { done: 'only' } },
    ] });
  });
  const state = () => page.evaluate(() => window.state());
  const log = {};
  log.home = await state();
  await page.locator('textarea').fill('你好');
  await page.locator('textarea').press('Shift+Enter');
  log.newLine = await state();
  await page.locator('textarea').press('Enter');
  log.sent = await state();
  await page.locator('textarea').pressSequentially('还有');
  log.draft = await state();
  await page.locator('textarea').fill('');
  log.cleared = await state();
  await page.evaluate(() => codex.finish());
  log.answered = await state();
  await page.evaluate(() => { document.querySelector('[data-app-action-sidebar-thread-id]').setAttribute('data-app-action-sidebar-thread-id', 'two'); });
  log.switched = await state();
  // Codex opens a running conversation at its end and may add the earlier turns only as the answer stops.
  await page.evaluate(() => {
    const chat = document.querySelector('#chat');
    chat.replaceChildren(chat.firstElementChild);
    document.querySelector('[data-app-action-sidebar-thread-id]').setAttribute('data-app-action-sidebar-thread-id', 'three');
    document.querySelector('#send').setAttribute('aria-label', '停止');
  });
  log.running = await state();
  await page.evaluate(() => {
    document.querySelector('#chat').insertAdjacentHTML('afterbegin', '<p data-local-conversation-user-anchor>以前的问题</p><article data-local-conversation-final-assistant></article>');
    document.querySelector('#send').setAttribute('aria-label', '发送');
  });
  log.stopped = await state();
  await page.evaluate(() => entry.dispose());
  await page.close();
  const bolt = { glyph: 'bolt' };
  assert.deepEqual(log, {
    home: { layers: '', ...bolt, played: 0 }, newLine: { layers: '', ...bolt, played: 0 },
    sent: { layers: 'thinking', glyph: null, played: 1 }, draft: { layers: 'thinking', ...bolt, played: 1 },
    cleared: { layers: 'thinking', glyph: null, played: 1 }, answered: { layers: 'done', ...bolt, played: 1 },
    switched: { layers: '', ...bolt, played: 1 },
    running: { layers: 'thinking', glyph: null, played: 1 }, stopped: { layers: '', ...bolt, played: 1 },
  });
  return log;
}

async function largePhotos() {
  const page = await openPage();
  const result = await page.evaluate(async () => {
    // Red on the left and blue on the right, as large as a photo of a camera and of two phones.
    const photo = async (width, height) => {
      const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, width / 2, height);
      ctx.fillStyle = '#00f'; ctx.fillRect(width / 2, 0, width / 2, height);
      return canvas.convertToBlob({ type: 'image/jpeg' });
    };
    const show = async files => {
      const ids = Object.keys(files), started = performance.now();
      await apply({ v: 1, meta: {}, theme: {}, assets: ids.map(id => ({ id, kind: 'image' })),
        layers: ids.map((id, i) => ({ type: 'media', id: 'l' + id, x: i * 100 / ids.length, y: 0, w: 100 / ids.length, h: 100, props: { asset: id } })),
      }, { openAsset: async id => {
        const bytes = new Uint8Array(await files[id].arrayBuffer());
        let offset = 0;
        return { type: files[id].type, size: bytes.length, close() {}, next() {
          const part = bytes.subarray(offset, offset += 256 * 1024);
          let text = '';
          for (const byte of part) text += String.fromCharCode(byte);
          return btoa(text);
        } };
      } });
      const ms = Math.round(performance.now() - started);
      await tick();
      return { ms, shown: ids.map(id => {
        const canvas = document.querySelector(`[data-minecodex-layer="l${id}"] canvas`);
        if (!canvas) return null;
        const color = x => [...canvas.getContext('2d').getImageData(canvas.width * x, canvas.height / 2, 1, 1).data].map(v => Math.round(v / 255)).join('');
        return [canvas.width, canvas.height, color(.25), color(.75)].join();
      }) };
    };
    const few = await show({ acamera: await photo(6000, 4000), aday: await photo(4032, 3024), anight: await photo(3024, 4032) });
    // Together these are larger than the budget. The first one must not pay for the others.
    const square = await photo(2048, 2048);
    const many = await show(Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['ap' + i, square])));
    return { few, many, failures };
  });
  await page.screenshot({ path: join(output, 'large-photos.png') });
  await page.evaluate(() => entry.dispose());
  await page.close();
  assert.deepEqual(result.few.shown, ['2048,1365,1001,0011', '2048,1536,1001,0011', '1536,2048,1001,0011'], JSON.stringify(result));
  assert.deepEqual(result.many.shown, Array(6).fill('1672,1672,1001,0011'), JSON.stringify(result));
  assert.deepEqual(result.failures, []);
  return result;
}

const parts = { windowZoom, videoAcrossPages, firstMessage, largePhotos };
try {
  for (const [name, run] of Object.entries(parts)) if (!only || name === only) checks[name] = await run();
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'browser-checks.json'), JSON.stringify(checks, null, 2));
  console.log('Passed', Object.keys(checks).join(', '));
} finally { await browser.close(); }
