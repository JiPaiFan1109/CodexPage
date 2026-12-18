// Developer-only, offline. Run in current/ with local Playwright, Edge and an empty
// temp output directory. Compare trusted source snapshots, never a production CDP port.
import assert from 'node:assert/strict';
import { CdpSession } from '../../engine/scripts/injector.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [playwright, executablePath, output, oldCommit] = process.argv.slice(2);
assert.match(oldCommit, /^[a-f0-9]{7,40}$/);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const baseline = join(output, 'old');
await mkdir(baseline);
for (const name of ['video-blob.mjs','video-cache.mjs']) {
  await writeFile(join(baseline,name), execFileSync('git', ['show', oldCommit+':engine/scripts/'+name]));
}
const variants = {
  before: (await import(pathToFileURL(join(baseline,'video-blob.mjs')))).installVideoBlob,
  after: (await import('../../engine/scripts/video-blob.mjs')).installVideoBlob,
};
const source = await readFile('docs/media/earth-demo.mp4');
const sha = data => createHash('sha256').update(data).digest('hex');
// Make a multi-part MP4 with a non-aligned last chunk. A trailing ISO BMFF
// "free" box extends the transfer without modifying the sample or its timing.
const padding = Buffer.alloc(8 * 1024 * 1024 + 257 - source.length);
padding.writeUInt32BE(padding.length);
padding.write('free', 4);
for(let i=8;i<padding.length;i++) padding[i]=i & 255;
const bytes = Buffer.concat([source,padding]);
const fileSha256 = sha(bytes);
const data = { oldCommit, node:process.version, sourceBytes:source.length, transferBytes:bytes.length,
  frameTime:0.25, samples:{before:[],after:[]}, medians:{} };
let expectedPath = '', requests = 0;
const server = createServer((req,res) => {
  if(req.method !== 'GET' || !expectedPath || req.url !== expectedPath) { res.writeHead(404).end(); return; }
  requests++;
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
  data.edge=version.Browser;
  await page.route('**/*', route => route.request().url() === 'https://fixture.invalid/'
    ? route.fulfill({contentType:'text/html',body:'<!doctype html><title>offline</title>'}) : route.abort());
  await page.goto('https://fixture.invalid/');
  const cdp = await page.context().newCDPSession(page);
  const {targetInfo} = await cdp.send('Target.getTargetInfo');
  await cdp.detach();
  const target = (await metadata('/json/list')).find(t=>t.id === targetInfo.targetId && t.url === page.url());
  assert.ok(target,'Owned fixture page not found');
  bridge = await new CdpSession(target,Number(port)).open();
  const send=bridge.send.bind(bridge);
  bridge.send = (method,params,timeout) => {
    if (params?.functionDeclaration) {
      scriptBytes += Buffer.byteLength(params.functionDeclaration);
      calls++;
    }
    return send(method,params,timeout);
  };
  let scriptBytes, calls;
  data.transfer = {};
  data.heapDelta = {before:[],after:[]};
  data.retainedHeapDelta = {before:[],after:[]};
  data.backingDelta = {before:[],after:[]};
  data.retainedBackingDelta = {before:[],after:[]};
  for (let round = 0; round < 10; round++) {
    for (const id of (round%2 ? ['before','after'] : ['after','before'])) {
      await page.evaluate(() => {
        window.__CODEX_DREAM_SKIN_STATE__ = {installToken:'synthetic-1', attachVideoBlob(url) {
          this.attached = url; return true;
        }};
      });
      requests = 0;
      expectedPath = '/' + randomBytes(32).toString('hex') + '/video.mp4';
      const config = {url:'http://127.0.0.1:'+server.address().port+expectedPath,
        fileSize:bytes.length,fileSha256,persistentCache:false};
      global.gc?.();
      const session = await bridge.pinDocument(() => true);
      scriptBytes = calls = 0;
      await bridge.send('HeapProfiler.collectGarbage');
      const initial = await bridge.send('Runtime.getHeapUsage');
      const start = performance.now();
      await variants[id](session,config);
      const ms = Math.round((performance.now()-start)*10)/10;
      await session.release();
      const final = await bridge.send('Runtime.getHeapUsage');
      // Snapshot both short-lived allocations and what survives a collection
      // while the verified Blob is still attached. Never collect in production.
      await bridge.send('HeapProfiler.collectGarbage');
      const retained = await bridge.send('Runtime.getHeapUsage');
      if(round) {
        data.heapDelta[id].push(final.usedSize-initial.usedSize);
        data.retainedHeapDelta[id].push(retained.usedSize-initial.usedSize);
        if (typeof initial.backingStorageSize === 'number') {
          data.backingDelta[id].push(final.backingStorageSize-initial.backingStorageSize);
          data.retainedBackingDelta[id].push(retained.backingStorageSize-initial.backingStorageSize);
        }
      }
      data.transfer[id] = {scriptBytes,calls};
      assert.equal(requests,1);
      const check = await page.evaluate(async seconds => {
        const s=window.__CODEX_DREAM_SKIN_STATE__;
        if(!s.attached || s.attached !== s.videoBlobUrl || s.videoUpload) throw Error('Incomplete transfer');
        const digest = async input => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input)),
          v=>v.toString(16).padStart(2,'0')).join('');
        const file = await digest(await (await fetch(s.attached)).arrayBuffer());
        const video = document.createElement('video');
        video.muted = true;
        video.preload = 'auto';
        try {
          await new Promise((ok,fail) => {
            const timer = setTimeout(()=>fail(Error('Video frame timeout')),8000);
            video.onloadedmetadata = () => { video.currentTime = seconds; };
            video.onerror = () => { clearTimeout(timer); fail(Error('Video decode error')); };
            video.onseeked = () => { clearTimeout(timer); ok(); };
            video.src = s.attached;
          });
          const canvas = document.createElement('canvas');
          canvas.width=video.videoWidth; canvas.height=video.videoHeight;
          const g = canvas.getContext('2d');
          g.drawImage(video,0,0);
          const rgba=g.getImageData(0,0,canvas.width,canvas.height).data;
          return {file, width:canvas.width, height:canvas.height, frame:await digest(rgba)};
        } finally {
          video.removeAttribute('src'); video.load(); URL.revokeObjectURL(s.attached);
          delete window.__CODEX_DREAM_SKIN_STATE__;
        }
      },data.frameTime);
      assert.equal(check.file,fileSha256);
      assert.ok(check.width && check.height);
      data.reference ??= check;
      assert.deepEqual(check,data.reference);
      if(round) data.samples[id].push(ms);
    }
  }
  for(const [id,times] of Object.entries(data.samples))data.medians[id]=times.toSorted((a,b)=>a-b)[4];
  console.log({medians:data.medians, verifiedTransfers:20, framesEqual:true, bytes:bytes.length});
  await writeFile(join(output,'video-transfer.json'),JSON.stringify(data,null,2)+'\n');
}finally{
  bridge?.close();
  server.close();
  server.closeAllConnections();
  await browser?.close();
}
