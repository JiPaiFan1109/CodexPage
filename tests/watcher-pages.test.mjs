import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { listenOnLoopback } from '../engine/scripts/video-server.mjs';

// As much of the debugging port of Codex as the watcher needs. Every page accepts the
// wallpaper, except the one named starting: its interface never appears.
function codex({ reports = true, names = ['first'], answersAfter = 0 }) {
  const pages = new Set(names), sockets = new Map(), requests = { list: 0, failing: false };
  const send = (socket, value) => {
    const data = Buffer.from(JSON.stringify(value));
    socket.write(Buffer.concat([data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]), data]));
  };
  const info = id => ({ targetId: id, type: 'page', title: '', url: 'app://-/index.html', attached: false });
  const report = (method, params) => send(sockets.get('fixture-browser'), { method, params });
  const open = name => { pages.add(name); report('Target.targetCreated', { targetInfo: info(name) }); };
  const answer = (socket, name, { id, method, params }) => {
    if (method === 'Target.setDiscoverTargets') {
      if (!reports) return send(socket, { id, error: { code: -32601, message: 'method not found' } });
      for (const page of pages) send(socket, { method: 'Target.targetCreated', params: { targetInfo: info(page) } });
      return send(socket, { id, result: {} });
    }
    const value = { codex: name !== 'starting', appDocument: true, pass: true, installed: true };
    send(socket, { id, result: method === 'Runtime.evaluate' && params.expression === 'document' ? { result: { objectId: 'document' } }
      : method === 'Page.addScriptToEvaluateOnNewDocument' ? { identifier: '1' } : { result: { value } } });
  };
  const server = http.createServer((req, res) => {
    const base = `ws://127.0.0.1:${server.address().port}/devtools`;
    if (req.url === '/json/version') return res.end(JSON.stringify({ webSocketDebuggerUrl: base + '/browser/fixture-browser' }));
    requests.list++;
    if (requests.failing) return res.writeHead(500).end();
    const list = JSON.stringify([...pages].map(id => ({ id, type: 'page', url: info(id).url, webSocketDebuggerUrl: `${base}/page/${id}` })));
    setTimeout(() => res.end(list), answersAfter);
  });
  server.on('upgrade', (req, socket) => {
    const name = req.url.split('/').at(-1);
    socket.on('error', () => {});
    if (name !== 'fixture-browser' && !pages.has(name)) return socket.destroy();
    sockets.set(name, socket);
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
      createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    let rest = Buffer.alloc(0);
    socket.on('data', data => {
      rest = Buffer.concat([rest, data]);
      while (rest.length >= 6) {
        const short = rest[1] & 127, head = short === 126 ? 4 : short === 127 ? 10 : 2;
        if (rest.length < head + 4) return;
        const size = short === 126 ? rest.readUInt16BE(2) : short === 127 ? Number(rest.readBigUInt64BE(2)) : short;
        if (rest.length < head + 4 + size) return;
        const mask = rest.subarray(head, head + 4), body = Buffer.from(rest.subarray(head + 4, head + 4 + size));
        const text = (rest[0] & 15) === 1;
        rest = rest.subarray(head + 4 + size);
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
        if (text) answer(socket, name, JSON.parse(body));
      }
    });
  });
  return { pages, requests, server, sockets, info, report, open };
}

async function watching(options, run) {
  const app = codex(options);
  await listenOnLoopback(app.server);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../engine/scripts/injector.mjs', import.meta.url)),
    '--watch', '--port', String(app.server.address().port), '--browser-id', 'fixture-browser', '--timeout-ms', '5000'],
  { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; });
  const until = async (check, within, what) => {
    for (const end = Date.now() + within; !check(); await wait(50)) if (Date.now() > end || child.exitCode !== null) throw Error(`${what}: ${output}`);
  };
  const injected = (name, within) => until(() => output.includes('injected target ' + name), within, 'No wallpaper in time on the page ' + name);
  // How often it asks for the pages meanwhile.
  const asked = async ms => { const before = app.requests.list; await wait(ms); return app.requests.list - before; };
  try {
    for (const name of app.pages) await injected(name, 15000);
    await wait(1500);
    await run({ ...app, injected, asked, until, output: () => output });
  } finally {
    if (child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    for (const socket of app.sockets.values()) socket.destroy();
    app.server.closeAllConnections();
    await new Promise(resolve => app.server.close(resolve));
  }
}

describe('the pages of Codex', { concurrency: true }, () => {
  test('are asked for after a change only', () => watching({}, async codex => {
    assert.ok(await codex.asked(5000) <= 1, 'It keeps asking although nothing changes');
    codex.open('second');
    await codex.injected('second', 4000);
    await wait(1500);
    // Less than five seconds after the last request, so that only the report can bring the next one.
    // It fails, and the change must not be forgotten.
    codex.requests.failing = true;
    codex.report('Target.targetDestroyed', { targetId: 'second' });
    await codex.until(() => codex.output().includes('HTTP 500'), 3000, 'A change is not looked at');
    codex.requests.failing = false;
    assert.ok(await codex.asked(4000) >= 1, 'After a failure it must ask again');
    const helpers = setInterval(() => codex.report('Target.targetInfoChanged', { targetInfo: { ...codex.info('helper'), type: 'worker' } }), 500);
    const count = await codex.asked(4000);
    clearInterval(helpers);
    assert.ok(count <= 1, 'Only pages matter');
    // Right after a request the next one is five seconds away, unless a page crashes.
    const { list } = codex.requests;
    await codex.until(() => codex.requests.list > list, 6000, 'It does not ask again');
    codex.report('Target.targetCrashed', { targetId: 'first', status: 'crashed', errorCode: 5 });
    await codex.until(() => codex.requests.list > list + 1, 3000, 'A crash is not looked at');
  }));

  test('are asked for when a connection ends without a word', () => watching({ names: ['first', 'second'] }, async codex => {
    codex.pages.delete('first');
    codex.sockets.get('first').destroy();
    codex.sockets.get('second').destroy();
    await codex.until(() => codex.output().split('injected target second').length === 3, 5000, 'The page did not get its wallpaper back');
    assert.doesNotMatch(codex.output(), /inject failed/);
  }));

  test('are looked at when a slow answer comes at last', () => watching({ answersAfter: 300 }, async codex => {
    // While a window still waits for its interface, the watcher does not stand still for the answer.
    codex.open('starting');
    await codex.until(() => codex.sockets.has('starting'), 4000, 'The starting page is not looked at');
    await wait(1500);
    codex.open('second');
    await codex.injected('second', 5000);
  }));

  test('are asked for every five seconds to be sure, and not later', () => watching({}, async codex => {
    const { list } = codex.requests;
    await codex.until(() => codex.requests.list > list, 6000, 'It does not ask again');
    await wait(200);
    codex.pages.add('silent');
    await codex.injected('silent', 5500);
  }));

  test('are asked for all the time when Codex reports none', () => watching({ reports: false }, async codex => {
    assert.ok(await codex.asked(5000) >= 3, 'A new window would wait for its wallpaper');
  }));
});
