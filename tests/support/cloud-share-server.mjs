// A local stand-in for the CodexPage cloud: the real Worker code over an in-memory R2 bucket.
import { createServer } from 'node:http';
import worker from '../../cloud/minecodex-share/src/worker.mjs';
import { createHash } from 'node:crypto';

export function createMemoryBucket() {
  const objects = new Map();
  const view = value => {
    const bytes = Buffer.from(value);
    return { size: bytes.length, body: bytes, text: async () => bytes.toString('utf8'), arrayBuffer: async () => bytes };
  };
  return {
    objects,
    async get(key) { return objects.has(key) ? view(objects.get(key)) : null; },
    async head(key) { return objects.has(key) ? { size: objects.get(key).length } : null; },
    async put(key, value) {
      objects.set(key, typeof value === 'string' ? Buffer.from(value, 'utf8') : Buffer.from(new Uint8Array(value)));
    },
    async delete(key) { objects.delete(key); },
  };
}

export function uploadKey(seed = 'test') {
  const key = `key_${seed}_0123456789abcdefghij`;
  return { key, hash: createHash('sha256').update(key).digest('hex') };
}

export async function startCloudServer({ keys = [uploadKey().hash], maxTotal } = {}) {
  const bucket = createMemoryBucket();
  const env = { SHARE: bucket, UPLOAD_KEYS: keys.join(','), ...(maxTotal ? { MAX_TOTAL_BYTES: String(maxTotal) } : {}) };
  let requests = 0;
  const server = createServer(async (incoming, outgoing) => {
    requests++;
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks);
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === 'string') headers.set(name, value);
    const request = new Request(`http://127.0.0.1${incoming.url}`, { method: incoming.method, headers, body });
    const response = await worker.fetch(request, env);
    const bytes = Buffer.from(await response.arrayBuffer());
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(bytes);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, bucket, env, get requests() { return requests; }, close: () => new Promise(resolve => server.close(resolve)) };
}
