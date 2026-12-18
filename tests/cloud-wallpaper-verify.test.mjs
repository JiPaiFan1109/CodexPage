import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createCloudClient } from '../engine/minecodex/cloud-share.mjs';
import { uploadWallpaper, verifyWallpaper } from '../tools/cloud/upload-blobs.mjs';
import worker, { CHUNK } from '../cloud/minecodex-share/src/worker.mjs';
import { createMemoryBucket, uploadKey } from './support/cloud-share-server.mjs';

const bytes = Buffer.concat([Buffer.alloc(CHUNK, 1), Buffer.alloc(CHUNK, 2), Buffer.alloc(10, 3)]);
const hash = createHash('sha256').update(bytes).digest('hex');
test('maintainer upload checks all parts, including those the server already had', async () => {
  const owner = uploadKey('operator');
  const env = { SHARE:createMemoryBucket(), MAINTAINER_KEYS:owner.hash };
  const reads = [];
  let puts = 0;
  const client = createCloudClient({urls:['https://local.invalid'], key:owner.key, fetch:async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (options.method === 'GET') {
      assert.equal(options.headers.authorization, undefined);
      reads.push(Number(url.split('/').pop()));
    }
    if (options.method === 'PUT') puts++;
    return worker.fetch(new Request(url,options), env);
  }});
  const upload = () => uploadWallpaper(client, bytes, 'video/mp4', 'test.mp4', 'fixture');
  assert.equal(await upload(), hash);
  env.SHARE.objects.get('blobs/' + hash + '/1')[0] = 99;
  await assert.rejects(upload(), /parts 1$/);
  assert.deepEqual(reads, [0,1,2,0,1,2]);
  assert.equal(puts, 3);
});

test('read-only audit creates only missing or bad pieces in a new local directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'audit-parts-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  const out = join(root, 'repair');
  const client = { request: async (url, opts) => {
    assert.equal(opts.auth, undefined);
    assert.equal(opts.method, undefined);
    if (url.endsWith('/0')) throw Object.assign(Error(), {reason:'not-found'});
    if (url.endsWith('/1')) return Buffer.alloc(CHUNK, 7);
    return bytes.subarray(2*CHUNK);
  }};
  await assert.rejects(verifyWallpaper(client, bytes, out), /parts 0,1/);
  assert.deepEqual((await readdir(out)).sort(), ['0','1','repair.json']);
  const report = JSON.parse(await readFile(join(out,'repair.json')));
  assert.equal(report.sha256, hash);
  assert.equal(report.parts[0].observed, null);
  assert.ok(report.parts[1].observed);
  for (const part of report.parts) {
    assert.equal(part.object, 'blobs/' + hash + '/' + part.index);
    assert.ok((await readFile(join(out, String(part.index)))).equals(bytes.subarray(part.index*CHUNK,(part.index+1)*CHUNK)));
  }
  const existing = join(root,'existing');
  await mkdir(existing);
  await assert.rejects(verifyWallpaper(client, bytes, existing), {code:'EEXIST'});
  assert.deepEqual(await readdir(existing), []);
});
