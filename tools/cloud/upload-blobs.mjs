// Maintainer-only wallpaper uploads. --verify uses public GETs and needs no key.
// Optional recovery output contains local replacement parts, never credentials.
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createCloudClient, MAX_CLOUD_WORK_BYTES, normalizeCloudCode, partTimeout } from '../../engine/minecodex/cloud-share.mjs';

const CHUNK = 2 * 1024 * 1024;
const TYPES = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const piece = (bytes, index) => bytes.subarray(index * CHUNK, (index + 1) * CHUNK);
const log = message => console.log(new Date().toISOString() + ' ' + message);

async function retry(client, route, options) {
  for (let attempt = 0; ; attempt++) {
    try { return await client.request(route, options); }
    catch (error) {
      if (attempt >= 5 || !['network', 'timeout', 'server', 'contention'].includes(error.reason)) throw error;
      await sleep(2000 * (attempt + 1));
    }
  }
}

export async function verifyWallpaper(client, bytes, recoveryDir) {
  const digest = sha(bytes);
  const whole = createHash('sha256');
  const broken = [];
  for (let i = 0; i < Math.ceil(bytes.length / CHUNK); i++) {
    const wanted = piece(bytes, i);
    let got;
    try {
      got = await retry(client, '/v1/parts/' + digest + '/' + i, {
        expect: 'bytes', timeout: partTimeout(wanted.length), headers: { 'cache-control': 'no-cache' },
      });
    } catch (error) {
      if (error.reason !== 'not-found') throw error;
    }
    if (got) whole.update(got);
    if (!got || !wanted.equals(got)) {
      broken.push({ index: i, object: 'blobs/' + digest + '/' + i, size: wanted.length,
        sha256: sha(wanted), observed: got ? sha(got) : null });
    }
  }
  if (!broken.length && whole.digest('hex') === digest) return digest;
  if (recoveryDir && broken.length) {
    // New folder only. Verify the source against the signed catalog before
    // using its files in a separately approved R2 maintenance operation.
    await mkdir(recoveryDir, { mode: 0o700 });
    for (const part of broken) {
      await writeFile(path.join(recoveryDir, String(part.index)), piece(bytes, part.index), {flag:'wx', mode:0o600});
    }
    await writeFile(path.join(recoveryDir, 'repair.json'), JSON.stringify({
      sha256: digest, bytes: bytes.length, parts: broken,
    }, null, 2), {flag:'wx', mode:0o600});
  }
  throw new Error('read-back failed for ' + digest + ', parts ' + broken.map(p => p.index).join(','));
}

export async function uploadWallpaper(client, bytes, type, name, label) {
  const digest = sha(bytes);
  const created = await client.request('/v1/shares', {method:'POST', auth:true,
    body: JSON.stringify({work:{kind:'codexpage-cloud-wallpaper', label, file:name},
      assets:[{id:'a1', sha256:digest, size:bytes.length, type}]}),
    headers:{'content-type':'application/json'},
  });
  if (!created.code || normalizeCloudCode(created.code) !== created.code || created.chunk !== CHUNK ||
      !Array.isArray(created.need) || created.need.length > 1 ||
      created.need.some(entry => entry.sha256 !== digest || !Array.isArray(entry.parts))) {
    throw new Error('Invalid share response');
  }
  const need = created.need[0]?.parts ?? [];
  if (new Set(need).size !== need.length ||
      need.some(i => !Number.isSafeInteger(i) || i < 0 || i >= Math.ceil(bytes.length / CHUNK))) {
    throw new Error('Invalid required parts');
  }
  const route = '/v1/shares/' + created.code;
  for (const index of need) {
    const part = piece(bytes, index);
    await retry(client, route + '/parts/' + digest + '/' + index, {
      method:'PUT', auth:true, body:part, timeout:partTimeout(part.length),
      headers:{'content-type':'application/octet-stream', 'x-part-sha256':sha(part)},
    });
    log(digest + ' part ' + index + ' ok');
  }
  const finished = await retry(client, route + '/finish', { method:'POST', auth:true });
  if (finished.code !== created.code) throw new Error('Invalid finish response');
  return verifyWallpaper(client, bytes);
}

async function main(args) {
  const verify = args[0] === '--verify';
  if (verify) args.shift();
  const base = new URL(args.shift());
  if (base.protocol !== 'https:' || base.href !== base.origin + '/') throw new Error('Expected HTTPS origin');
  let key = '', label;
  if (!verify) {
    const keyFile = args.shift();
    label = args.shift();
    if (!keyFile || !label || !args.length) throw new Error('usage: upload-blobs.mjs <baseUrl> <keyFile> <label> <file>...');
    const text = await readFile(keyFile, 'utf8');
    try { key = keyFile.endsWith('.json') ? JSON.parse(text).key : text.trim(); }
    catch { throw new Error('Invalid local credentials file'); }
  } else if (!args.length || args.length > 2) {
    throw new Error('usage: upload-blobs.mjs --verify <baseUrl> <file> [new-recovery-folder]');
  }
  const client = createCloudClient({ urls:[base.origin], key });
  if (!verify && !client.hasKey) throw new Error('Invalid local credentials');
  for (const file of verify ? [args[0]] : args) {
    const info = await stat(file);
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type || !info.isFile() || !info.size || info.size > MAX_CLOUD_WORK_BYTES) throw new Error('Invalid wallpaper file');
    const bytes = await readFile(file);
    if (bytes.length !== info.size) throw new Error('Wallpaper changed during read');
    const name = path.basename(path.dirname(file)) + '/' + path.basename(file);
    const digest = verify ? await verifyWallpaper(client, bytes, args[1]) : await uploadWallpaper(client, bytes, type, name, label);
    log('VERIFIED ' + digest);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (error) {
    // Do not echo request headers, responses or source/key file paths.
    console.error(error.message?.startsWith('read-back failed for ') ? error.message : 'Cloud wallpaper operation failed.');
    process.exitCode = 1;
  }
}
