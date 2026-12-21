// Run from current/ with the pinned Node, WebView2 SDK nupkg and a new empty directory.
// Actual --watch and --verify children share only this fixture's loopback WebView2.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { CdpSession } from '../../engine/scripts/injector.mjs';
import { largeVideoSource } from './large-video-source.mjs';

const [sdk, output] = process.argv.slice(2);
assert.ok(sdk && output && process.platform === 'win32');
assert.deepEqual(await readdir(output), []);
const nonce = randomBytes(16).toString('hex');
const uri = 'app://fixture.invalid/' + nonce;
const sha = content => createHash('sha256').update(content).digest('hex');

function start(program, args, timeout) {
  const proc = spawn(program, args, { windowsHide: true, timeout, stdio: ['ignore', 'pipe', 'pipe'] });
  const job = { proc, out: '', err: '', exit: once(proc, 'close') };
  proc.stdout.on('data', data => { job.out += data; });
  proc.stderr.on('data', data => { job.err += data; });
  return job;
}

async function until(check, timeout, label) {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    if (host.proc.exitCode !== null) throw Error('WebView2 host stopped: ' + host.err);
    if (watcher && watcher.proc.exitCode !== null) throw Error('Watcher stopped: ' + watcher.err);
    if (await check()) return;
    await wait(40);
  }
  throw Error('Timeout waiting for ' + label + ' ' + (watcher?.err ?? ''));
}

const host = start(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
  ['-NoProfile', '-STA', '-ExecutionPolicy', 'RemoteSigned', '-File', 'tests/fixtures/webview-app.ps1',
    '-SdkPackage', resolve(sdk), '-StateRoot', resolve(output), '-Nonce', nonce], 520_000);
let server, bridge, watcher, keepAlive;
try {
  const readyFile = join(output,'ready');
  await until(() => existsSync(readyFile), 140_000, 'private app');
  assert.equal(await readFile(readyFile, 'utf8'), uri);
  const [portText, browserPath] = (await readFile(join(output,'profile/EBWebView/DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);
  assert.match(browserPath, /^\/devtools\/browser\/[A-Za-z0-9._-]{1,200}$/);
  const port = Number(portText);
  assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
  const endpoint = 'http://127.0.0.1:' + port;
  const metadata = async route => (await fetch(endpoint + route, { redirect:'error', signal:AbortSignal.timeout(5000) })).json();
  assert.equal((await metadata('/json/version')).webSocketDebuggerUrl, 'ws://127.0.0.1:' + port + browserPath);
  const pages = (await metadata('/json/list')).filter(item => item.type === 'page');
  assert.deepEqual(pages.map(item=>item.url), [uri]);
  bridge = await new CdpSession(pages[0],port).open();
  const args = ['engine/scripts/injector.mjs','--port',portText,'--browser-id',browserPath.split('/').at(-1),
    '--silent-ui','--theme-dir',resolve('engine/assets')];
  const runCheck = async (mode, expected, ms, extra=[]) => {
    const job = start(process.execPath, [...args,mode,'--timeout-ms',String(ms),...extra], ms + 45_000);
    const [exit] = await job.exit;
    assert.equal(exit,expected,mode + ': ' + job.err.slice(-600) + ' ' + job.out.slice(-900));
    const report = JSON.parse(job.out);
    assert.equal(report.targets.length, 1);
    assert.equal(report.targets[0].targetId, pages[0].id);
    return report.targets[0].result;
  };
  const original = await runCheck('--once', 0, 15000);
  assert.equal(original.pass, true);
  console.log('PASS isolated app:// original wallpaper and native verification');
  const previous = await bridge.evaluate('window.__CODEX_DREAM_SKIN_STATE__.installToken');
  const { bytes } = await largeVideoSource();
  const token = randomBytes(32).toString('hex');
  const route = '/' + token + '/video.mp4';
  let requests=0, response, sent=0;
  server = createServer((req,res) => {
    if (req.method !== 'GET' || req.url !== route) { res.writeHead(404).end(); return; }
    if (++requests !== 1) { res.writeHead(409).end(); return; }
    response = res;
    res.writeHead(200,{'Content-Length':bytes.length,'Content-Type':'video/mp4','Cache-Control':'no-store'});
    // Keep the read alive until the first verifier has reported the old revision.
    const send = () => { res.write(bytes.subarray(sent, sent+512*1024)); sent+=512*1024; };
    send();
    keepAlive = setInterval(send,2000);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const httpPort = server.address().port;
  const state = join(output,'video-ready.json');
  await writeFile(state, JSON.stringify({schema:'codex-dream-skin-video-ready/1', host:'127.0.0.1',
    port:httpPort, url:'http://127.0.0.1:'+httpPort+route, token, tokenSha256:sha(token), fileSize:bytes.length,
    fileSha256:sha(bytes), pid:process.pid, startedAt:new Date().toISOString()}), { flag:'wx' });
  const video = ['--video-state',state];
  const began = performance.now();
  watcher = start(process.execPath, [...args,'--watch','--pause-file',join(output,'paused'),...video], 310_000);
  await until(()=>response,60000,'watcher media request');
  const early = await runCheck('--verify',2,1200,video);
  assert.equal(early.revision,original.revision);
  assert.notEqual(early.expectedRevision,early.revision);
  assert.ok(early.failedChecks.includes('payloadPass'));
  const snapshot = () => bridge.evaluate('(() => {const s=window.__CODEX_DREAM_SKIN_STATE__;return {token:s.installToken, visible:s.imageLayer?.isConnected, staged:s.pendingVideo?.installToken, received:s.pendingVideo?.videoUpload?.size};})()');
  const old = await snapshot();
  assert.equal(old.token,previous);
  assert.ok(old.visible && old.staged);
  console.log('PASS early verifier reports old revision without invalidating the staged upload');
  clearInterval(keepAlive);
  response.end(bytes.subarray(sent));
  await until(()=>watcher.out.includes(':upload:45'),180_000,'mid-transfer progress');
  const mid = await snapshot();
  assert.equal(mid.token,previous);
  assert.equal(mid.staged,old.staged);
  assert.ok(mid.visible && mid.received>0 && mid.received<bytes.length,JSON.stringify(mid));
  const result = await runCheck('--verify',0,120000,video);
  assert.ok(result.pass && result.video.playing);
  assert.equal(result.revision,early.expectedRevision);
  await until(()=>watcher.out.includes(':attached:100'),5000,'one attach');
  assert.equal(requests,1);
  assert.doesNotMatch(watcher.err,/cancelled|failed|runtime changed/i);
  for(const phase of ['read','upload','attached']){
    assert.equal(watcher.out.split('@video:'+watcher.proc.pid+':'+phase+':100').length-1,1);
  }
  const sha256=await bridge.evaluate('(async()=>{const bytes=await (await fetch(window.__CODEX_DREAM_SKIN_STATE__.videoBlobUrl)).arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("")})()');
  assert.equal(sha256,sha(bytes));
  console.log(JSON.stringify({bytes:bytes.length,requests,uploads:1,attached:1,received:mid.received,oldLayerConnected:mid.visible,
    earlyExit:2,finalExit:0,playing:result.video.playing,verified:result.pass,sha256,elapsedMs:Math.round(performance.now()-began)}));
} finally {
  clearInterval(keepAlive);
  if (watcher) {watcher.proc.kill();await watcher.exit;}
  bridge?.close();
  server?.close();
  server?.closeAllConnections();
  await writeFile(join(output,'stop'),'done');
  const timer=setTimeout(()=>host.proc.kill(),15000);
  try { await host.exit; } finally { clearTimeout(timer); }
}
