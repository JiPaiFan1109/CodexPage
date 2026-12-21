// Developer-only, offline. Run in current/ with local Playwright, Edge and an empty
// temp output directory. Never use a production CDP port.
import assert from 'node:assert/strict';
import { CdpSession, applyToSession, loadPayload, verifySession, oneShotSucceeded } from '../../engine/scripts/injector.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, mkdir } from 'node:fs/promises';
import { largeVideoSource } from './large-video-source.mjs';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';

const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const {source, bytes} = await largeVideoSource();
const sha = data => createHash('sha256').update(data).digest('hex');
const fileSha256 = sha(bytes);
let expectedPath = '', requests = 0, broken = false;
const server = createServer((req,res) => {
  if(req.method !== 'GET' || !expectedPath || req.url !== expectedPath) { res.writeHead(404).end(); return; }
  requests++;
  if (broken) { res.writeHead(200, {'Content-Length':source.length}); res.end(source); return; }
  res.writeHead(200, {'Content-Type':'video/mp4','Content-Length':bytes.length,'Cache-Control':'no-store'});
  res.end(bytes);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
let browser, bridge;
try {
  const profile=join(output,'isolated');
  await mkdir(profile);
  browser = await chromium.launchPersistentContext(profile, { executablePath, headless:true,
    args:['--remote-debugging-port=0','--remote-debugging-address=127.0.0.1'] });
  const page = browser.pages()[0] ?? await browser.newPage();
  const [port, browserId] = (await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);
  const endpoint = 'http://127.0.0.1:'+Number(port);
  const metadata = async route => (await fetch(endpoint+route,{redirect:'error',signal:AbortSignal.timeout(5000)})).json();
  const version=await metadata('/json/version');
  assert.equal(version.webSocketDebuggerUrl,endpoint.replace('http:', 'ws:')+browserId);
  await page.route('**/*', route => route.request().url() === 'https://fixture.invalid/'
    ? route.fulfill({contentType:'text/html',body:'<!doctype html><title>offline</title><style>body{margin:0;display:flex}aside{width:230px;height:100vh}main{flex:1;height:100vh}</style><aside class="app-shell-left-panel"></aside><main class="main-surface"><header data-app-shell-titlebar>Fixture</header><div class="composer-surface-chrome"><textarea></textarea></div></main>'}) : route.abort());
  await page.goto('https://fixture.invalid/');
  const cdp = await page.context().newCDPSession(page);
  const {targetInfo} = await cdp.send('Target.getTargetInfo');
  await cdp.detach();
  const target = (await metadata('/json/list')).find(t=>t.id === targetInfo.targetId && t.url === page.url());
  assert.ok(target,'Owned fixture page not found');
  bridge = await new CdpSession(target,Number(port)).open();
  // Only the surface probe is stubbed. This fixture is HTTPS, not app://.
  const pin = bridge.pinDocument.bind(bridge);
  bridge.pinDocument = async current => {
    const pinned = await pin(current);
    const evaluate = pinned.evaluate;
    pinned.evaluate = exp => exp.startsWith('(() => {\n    const initialRoute') ? {codex:true} : evaluate(exp);
    return pinned;
  };
  expectedPath = '/' + randomBytes(32).toString('hex') + '/video.mp4';
  const config = {url:'http://127.0.0.1:'+server.address().port+expectedPath,
    fileSize:bytes.length,fileSha256,persistentCache:false};
  const before = await loadPayload();
  const next = await loadPayload(undefined,null,config);
  await applyToSession(bridge,before.payload);
  const previous = await page.evaluate(() => window.__CODEX_DREAM_SKIN_STATE__.installToken);
  await page.waitForFunction(()=>window.__CODEX_DREAM_SKIN_STATE__.imageLayer.naturalWidth>0);
  const verify = (loaded, video) => verifySession(bridge,target.id,loaded.theme.id,loaded.revision,video);
  const initial = await verify(before,false);
  assert.ok(initial.pass,JSON.stringify(initial.failedChecks));
  // Deliberately fail the hash of a short body before sending the full MP4.
  const badConfig = { ...config, fileSize:source.length, fileSha256:'0'.repeat(64) };
  broken=true;
  await assert.rejects(applyToSession(bridge,next.payload,badConfig),/SHA256/);
  broken=false;
  assert.equal((await verify(before,false)).pass,true);
  assert.equal(await page.evaluate(()=>window.__CODEX_DREAM_SKIN_STATE__.installToken),previous);
  assert.equal(requests,1);
  requests=0;
  let sample, uploads = 0, attached = 0;
  const started = performance.now();
  const result = await applyToSession(bridge,next.payload,config,(phase,done,total) => {
    if (phase === 'upload' && done >= total/2 && !sample) sample = page.evaluate(() => {
      const s = window.__CODEX_DREAM_SKIN_STATE__;
      return [s.installToken, s.imageLayer?.isConnected, s.pendingVideo?.videoUpload?.size];
    });
    if (phase === 'upload' && done === total) uploads++;
    if (phase === 'attached') attached++;
  });
  const [token,connected,received] = await sample;
  assert.equal(token,previous);
  assert.ok(connected && received > 0 && received < bytes.length);
  assert.equal(requests,1);
  assert.equal(uploads,1);
  assert.equal(attached,1);
  assert.equal(result.revision,next.revision);
  await page.waitForFunction(() => {
    const v = document.querySelector('video');
    return v && v.videoWidth && v.currentTime > 0 && !v.paused;
  });
  const visible=await verify(next,true);
  assert.ok(visible.pass,JSON.stringify(visible.failedChecks));
  // Exercise the real renderer pause handler and probe in a hidden document.
  // Headless Edge has no native taskbar, so only visibility is simulated.
  await page.evaluate(() => {
    Object.defineProperties(document,{hidden:{value:true,configurable:true},visibilityState:{value:'hidden',configurable:true}});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>document.querySelector('video').paused);
  const hidden=await verify(next,true);
  assert.equal(hidden.pass,false);
  assert.ok(hidden.video.ready && !hidden.video.playing,JSON.stringify(hidden.video));
  assert.ok(oneShotSucceeded([{result:visible},{result:hidden}],'verify'),JSON.stringify(hidden.failedChecks));
  assert.ok(!oneShotSucceeded([{result:hidden}],'verify'));
  await page.evaluate(() => {
    delete document.hidden; delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>!document.querySelector('video').paused);
  const digest = await page.evaluate(async () => {
    const s = window.__CODEX_DREAM_SKIN_STATE__;
    const bytes = await (await fetch(s.videoBlobUrl)).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), v=>v.toString(16).padStart(2,'0')).join('');
  });
  assert.equal(digest,fileSha256);
  console.log(JSON.stringify({bytes:bytes.length,requests,uploads,attached,received,oldLayerConnected:connected,
    digest,playing:true,verified:visible.pass,previousVerifiedAfterFailure:true,hiddenChecks:hidden.failedChecks,elapsedMs:Math.round(performance.now()-started)}));
} finally {
  bridge?.close();
  server.close();
  server.closeAllConnections();
  await browser?.close();
}
