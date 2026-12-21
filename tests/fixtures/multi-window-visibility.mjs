// Run with local Playwright, Edge and a fresh temporary directory. Only the two
// windows created by this headless browser are inspected or minimized.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { loadPayload, oneShotSucceeded, verifySession } from '../../engine/scripts/injector.mjs';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const browser = await chromium.launch({ executablePath, headless:true });
try {
  const context = await browser.newContext({ viewport:null });
  const first = await context.newPage();
  const control = await context.newCDPSession(first);
  const { targetInfo } = await control.send('Target.getTargetInfo');
  const otherPage = context.waitForEvent('page');
  const other = await control.send('Target.createTarget', {
    url:'about:blank', browserContextId:targetInfo.browserContextId, newWindow:true,
  });
  const second = await otherPage;
  const loaded = await loadPayload();
  const open = async (page, targetId) => {
    const cdp = await context.newCDPSession(page);
    assert.equal((await cdp.send('Target.getTargetInfo')).targetInfo.targetId,targetId);
    const { windowId } = await cdp.send('Browser.getWindowForTarget',{ targetId });
    const set = bounds => cdp.send('Browser.setWindowBounds',{ windowId, bounds });
    await set({width:1280,height:800});
    await page.setContent('<!doctype html><style>body{margin:0;display:flex}aside{width:230px;height:100vh}main{flex:1;height:100vh}</style><aside class="app-shell-left-panel"></aside><main class="main-surface"><header data-app-shell-titlebar>Test</header><div class="composer-surface-chrome"><textarea></textarea></div></main>');
    await page.evaluate(loaded.payload);
    await page.waitForFunction(()=>window.__CODEX_DREAM_SKIN_STATE__.imageLayer.naturalWidth>0);
    const session = { send:cdp.send.bind(cdp), evaluate:expression=>page.evaluate(expression) };
    const verify = async (revision=loaded.revision) => ({
      result: await verifySession(session,targetId,loaded.theme.id,revision,false),
    });
    const minimize = async () => {
      await set({windowState:'minimized'});
      assert.equal((await cdp.send('Browser.getWindowBounds',{windowId})).bounds.windowState,'minimized');
    };
    return { windowId,verify,minimize };
  };
  const a=await open(first,targetInfo.targetId);
  const b=await open(second,other.targetId);
  assert.notEqual(a.windowId,b.windowId);
  for(const entry of [await a.verify(),await b.verify()]) {
    assert.ok(entry.result.pass,JSON.stringify(entry.result.failedChecks));
  }
  await first.screenshot({path:join(output,'verified-window.png')});
  await b.minimize();
  const [visible,minimized]=await Promise.all([a.verify(),b.verify()]);
  assert.ok(visible.result.pass);
  assert.equal(minimized.result.pass,false);
  assert.equal(minimized.result.nativeWindow.state,'minimized');
  console.log(JSON.stringify({windowIds:[a.windowId,b.windowId],visible:visible.result.pass,
    minimized:minimized.result.nativeWindow.state, document:minimized.result.documentVisibility,
    failedChecks:minimized.result.failedChecks}));
  assert.ok(oneShotSucceeded([visible,minimized],'verify'));
  assert.ok(!oneShotSucceeded([visible,await b.verify('stale')],'verify'));
  await a.minimize();
  assert.ok(!oneShotSucceeded([await a.verify(),await b.verify()],'verify'));
  console.log('PASS two distinct windows, native minimization, mismatched revision, all minimized');
} finally { await browser.close(); }
