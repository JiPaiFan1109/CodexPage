import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { basename } from 'node:path';

const [playwright, executablePath, bundledHost] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(playwright);
const assets = new URL('./', import.meta.url);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const name = basename(url.pathname);
    if (name === 'fixture.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html><main class="main-surface">
        <section role="main" id="home"><i data-testid="home-icon"></i></section>
        <section class="thread-scroll-container" hidden></section>
        <div class="composer-surface-chrome">
          <button aria-label="Send message"><svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 20V4"/></svg></button>
        </div></main>`);
      return;
    }
    if (!/^[a-z][a-z0-9.-]+$/i.test(name)) { res.writeHead(404).end(); return; }
    const file = url.pathname === '/runtime/renderer-host.mjs' ? bundledHost :
      new URL(name === 'work-summary.js' ? '../../engine/minecodex/work-summary.cjs' : name === 'fortune-cards.js' ? '../../engine/minecodex/fortune-cards.cjs' : name, assets);
    const type = url.pathname.endsWith('.html') ? 'text/html' : 'text/javascript';
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 700 }, reducedMotion: 'no-preference' });
  page.setDefaultTimeout(6000);
  const prefix = `http://127.0.0.1:${server.address().port}/`;
  const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', assets)));
  await page.goto(prefix + 'editor.html');
  await page.evaluate(() => {
    // The bundled catalog no longer contains this look, but existing works are editable.
    S.work = baseWork('旧版足球作品');
    W().theme.look = 'gallery-messi';
    W().layers.push(L('sendButton', { name: '发送按钮', region: 'front', props: { icon: 'ball', feedback: 'kick' } }));
    followWorkDepth();
  });
  assert.equal(await page.locator('#depthSlider').getAttribute('aria-valuenow'), '4');
  const previewSend = page.locator('[data-preview-football-send]');
  const previewFlight = page.locator('[data-preview-football-flight]');
  const previewStop = page.locator('[data-preview-football-stop]');
  await previewSend.click();
  // One main ball and three fading copies form a single kick.
  await previewFlight.first().waitFor();
  assert.equal(await previewFlight.count(), 4);
  assert.equal(await page.locator('#stage').getAttribute('data-state'), 'thinking');
  await previewFlight.first().waitFor({ state: 'detached' });
  await page.waitForFunction(() => S.scene === 'chat' && S.state === 'done');
  await previewSend.focus();
  await page.keyboard.press('Enter');
  await previewFlight.first().waitFor();
  assert.equal(await previewStop.evaluate(node => document.activeElement === node), true);
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#stage').getAttribute('data-state'), 'idle');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await previewSend.click();
  assert.equal(await previewFlight.count(), 0);
  assert.equal(await page.locator('#stage').getAttribute('data-state'), 'thinking');

  await previewStop.click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const more = page.locator('#bFeat');
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  await page.locator('#feat [data-tool="send"]').click();
  await page.locator('#quick [data-kind=detail]').click();
  await page.locator('#quick [data-send-module-icon="plane"]').click();
  const custom = page.locator('[data-preview-send-button]');
  assert.equal(await custom.getAttribute('data-send-icon'), 'plane');
  assert.equal(await page.evaluate(() => W().layers.find(layer => layer.type === 'sendButton').part), 'mine');
  await page.locator('#quick [data-send-module-feedback="none"]').click();
  await custom.click();
  assert.equal(await page.locator('[data-preview-send-feedback]').count(), 0);
  await page.locator('[data-preview-send-stop]').click();
  await page.getByRole('button', { name: '恢复标准按钮' }).click();
  assert.equal(await custom.count(), 0);
  await page.locator('#quick [data-send-customize]').click();
  assert.equal(await custom.getAttribute('data-send-icon'), 'arrow');
  assert.equal(await page.evaluate(() => W().layers.filter(layer => layer.type === 'sendButton').length), 1);
  const chooseFile = page.waitForEvent('filechooser');
  await page.locator('#quick').getByRole('button', { name: '导入图片' }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await (await chooseFile).setFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await custom.locator('img').waitFor();
  assert.equal(await custom.getAttribute('data-send-icon'), 'image');

  await page.goto(prefix + 'fixture.html');
  await page.evaluate(async contract => {
    const { connectRendererHost } = await import('/runtime/renderer-host.mjs');
    const button = document.querySelector('button');
    const composer = button.parentElement;
    const chat = document.querySelector('.thread-scroll-container');
    let sends = 0;
    let accepted = false;
    button.addEventListener('click', () => {
      sends++;
      if (!accepted) return;
      document.querySelector('#home').hidden = true;
      chat.hidden = false;
      chat.append(Object.assign(document.createElement('div'), { innerHTML: '<div data-local-conversation-user-anchor>fixture</div>' }));
      button.setAttribute('aria-label', 'Stop generating');
    });
    const root = document.createElement('div');
    const send = { type: 'sendButton', visible: true, props: { icon: 'ball', feedback: 'flight', color: '#172a37', color2: '#d3eafb' } };
    const host = connectRendererHost({ v: 1, meta: {}, theme: {}, layers: [send] }, root, contract, { playOpening: false });
    window.fixture = { host, button, composer, chat, send, get sends() { return sends; }, accept() { accepted = true; } };
  }, contract);
  const nativeIcon = page.locator('[data-minecodex-ball-icon]');
  const nativeFlight = page.locator('[data-minecodex-ball-flight]');
  const nativeSend = page.getByRole('button', { name: 'Send message' });
  await nativeIcon.waitFor();
  await nativeSend.click();
  assert.equal(await page.evaluate(() => fixture.sends), 1);
  assert.equal(await nativeFlight.count(), 0);
  await page.evaluate(() => fixture.accept());
  await nativeSend.focus();
  await page.keyboard.press('Enter');
  await nativeFlight.waitFor();
  assert.equal(await nativeIcon.count(), 0);
  assert.equal(await page.evaluate(() => fixture.sends), 2);
  assert.equal(await page.getByRole('button', { name: 'Stop generating' }).count(), 1);
  await nativeFlight.waitFor({ state: 'detached' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => fixture.button.setAttribute('aria-label', 'Send message'));
  await nativeIcon.waitFor();
  await nativeSend.click();
  await page.getByRole('button', { name: 'Stop generating' }).waitFor();
  assert.equal(await nativeFlight.count(), 0);
  // Confirm that each option has its own animation and that old overlays never outlive a reset.
  const effect = page.locator('[data-minecodex-send-feedback]');
  const modes = { kick: 5, ripple: 4, sparks: 13, glitch: 2, pulse: 1, none: 0 };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let sent = await page.evaluate(() => fixture.sends);
  for (const [mode, count] of Object.entries(modes)) {
    await page.evaluate(mode => {
      fixture.send.props.feedback = mode;
      fixture.button.setAttribute('aria-label', 'Send message');
    }, mode);
    await nativeIcon.waitFor();
    await nativeSend.click();
    await page.getByRole('button', { name: 'Stop generating' }).waitFor();
    assert.equal(await page.evaluate(() => fixture.sends), ++sent);
    if (!count) {
      await page.waitForFunction(() => !document.querySelector('[data-minecodex-ball-icon]'));
      assert.equal(await effect.count(), 0);
      continue;
    }
    await effect.waitFor();
    assert.deepEqual(await effect.evaluate(node => [
      node.dataset.minecodexSendFeedback, node.childElementCount, getComputedStyle(node).pointerEvents
    ]), [mode, count, 'none']);
    if (mode === 'sparks') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await effect.waitFor({ state: 'detached', timeout: 540 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    } else await effect.waitFor({ state: 'detached' });
  }
  await page.evaluate(() => {
    fixture.send.props.feedback = 'ripple';
    fixture.button.setAttribute('aria-label', 'Send message');
  });
  await nativeIcon.waitFor();
  await nativeSend.click();
  await effect.waitFor();
  await page.evaluate(() => fixture.host.dispose());
  assert.equal(await effect.count(), 0);
  assert.equal(await nativeIcon.count(), 0);
  const api = createRequire(import.meta.url)('../../engine/minecodex/send-marks.cjs');
  assert.equal(api.marks.length,13);
  for(const props of api.marks){
    await page.goto(prefix+'fixture.html');
    await page.evaluate(async ({contract, props})=>{
      const {connectRendererHost}=await import('/runtime/renderer-host.mjs');
      const root=document.createElement('div');
      window.subject=connectRendererHost({v:1,meta:{},theme:{},layers:[{type:'sendButton',visible:true,props}]},root,contract,{playOpening:false});
    },{contract,props});
    const glyph=page.locator('[data-minecodex-send-glyph]');
    await glyph.waitFor();
    assert.deepEqual(await glyph.evaluate(async node=>{
      const src=getComputedStyle(node).backgroundImage;
      const i=new Image();i.src=src.slice(5,-2);await i.decode();
      return [node.dataset.minecodexSendGlyph,node.parentElement.style.getPropertyValue('--minecodex-curve'),Boolean(i.naturalWidth)];
    }),[props.icon,props.radius+'%',true]);
    await page.evaluate(()=>window.subject.dispose());
    assert.equal(await glyph.count(),0);
  }
  console.log('13 native send styles verified.');
  console.log('Editor and native host football-send fixtures passed.');
} finally {
  await browser.close();
  server.close();
}
