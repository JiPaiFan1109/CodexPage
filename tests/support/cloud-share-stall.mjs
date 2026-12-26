// A cloud stand-in that starts well and then stops answering, as a dropped proxy does.
// Any code returns a work with one picture in two parts. The first part arrives, the second
// never does, and uploads get no reply. An upload that names an author arrives completely, only
// its confirmation gets no reply. Prints {"url"} and stops when stdin closes.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { listenOnLoopback } from '../../engine/scripts/video-server.mjs';

const chunk = 64 * 1024;
const picture = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), randomBytes(chunk + 100)]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const parts = [picture.subarray(0, chunk), picture.subarray(chunk)];
const share = {
  chunk,
  work: { v: 1, meta: { name: '停在半路的作品' }, theme: {}, assets: [{ id: 'a1', name: '图片', kind: 'image', size: picture.length }],
    layers: [{ id: 'bg', type: 'media', props: { asset: 'a1' } }] },
  assets: [{ id: 'a1', sha256: sha(picture), size: picture.length, type: 'image/png', parts: parts.map(sha) }],
};
const server = createServer(async (request, response) => {
  const answer = body => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (request.method !== 'GET') {
    const chunks = [];
    for await (const bytes of request) chunks.push(bytes);
    if (request.method === 'PUT') answer({});
    else if (request.url === '/v1/shares') {
      const { work, assets } = JSON.parse(Buffer.concat(chunks));
      if (work.meta.author) answer({ code: 'CP-7K2QX9M4ABCDEF', deleteToken: 'd'.repeat(32), chunk: 2 * 1024 * 1024,
        need: assets.map(asset => ({ sha256: asset.sha256, parts: [...asset.parts.keys()] })) });
    }
  } else if (request.url.startsWith('/v1/shares/')) answer(share);
  else if (request.url.endsWith(share.assets[0].parts[0])) {
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(chunk) });
    response.end(parts[0]);
  }
});
await listenOnLoopback(server);
process.stdout.write(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}` }) + '\n');
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
