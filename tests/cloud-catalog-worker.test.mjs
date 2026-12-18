import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCloudServer } from './support/cloud-share-server.mjs';

test('the catalog route returns the signed index and nothing can be written through it', async (t) => {
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  let response = await fetch(`${cloud.url}/v1/catalog`);
  assert.equal(response.status, 404);
  const index = JSON.stringify({ schema: 'codexpage-catalog/1', items: [] });
  await cloud.bucket.put('catalog/index.json', index);
  await cloud.bucket.put('catalog/index.sig', 'c2lnbmF0dXJl\n');
  response = await fetch(`${cloud.url}/v1/catalog`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /max-age=300/);
  const body = await response.json();
  assert.equal(body.index, index, 'index bytes must reach the client unchanged so the signature still verifies');
  assert.equal(body.signature, 'c2lnbmF0dXJl');
  assert.equal(body.chunk, 2 * 1024 * 1024);
  for (const method of ["POST", "DELETE"]) {
    response = await fetch(`${cloud.url}/v1/catalog`, { method });
    assert.equal(response.status, 404, method);
  }
});

test('a catalog is published only with a valid update-key signature and existing parts', async (t) => {
  const { verifyCatalogSignature } = await import('../cloud/minecodex-share/src/worker.mjs');
  const cloud = await startCloudServer();
  t.after(() => cloud.close());
  const index = JSON.stringify({ schema: 'codexpage-catalog/1', generatedAt: '2026-11-21T00:00:00Z', items: [] });
  // A random signature of the right shape must be refused; the real key is not available to tests.
  const forged = Buffer.alloc(384, 7).toString('base64');
  assert.equal(await verifyCatalogSignature(index, forged), false);
  let response = await fetch(`${cloud.url}/v1/catalog`, { method: 'PUT', body: JSON.stringify({ index, signature: forged }) });
  assert.equal(response.status, 403);
  assert.equal(cloud.bucket.objects.has('catalog/index.json'), false);
  response = await fetch(`${cloud.url}/v1/catalog`, { method: 'PUT', body: 'not json' });
  assert.equal(response.status, 400);
});

test('catalog signatures are RSA SHA-256 over the exact index text, with the shipped update key', async () => {
  const { verifyCatalogSignature, CATALOG_KEY } = await import('../cloud/minecodex-share/src/worker.mjs');
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { readFileSync } = await import('node:fs');
  const xml = readFileSync(new URL('../scripts/update-public-key.xml', import.meta.url), 'utf8');
  const modulus = /<Modulus>([^<]+)<\/Modulus>/.exec(xml)[1];
  assert.equal(CATALOG_KEY.n, Buffer.from(modulus, 'base64').toString('base64url'), 'Worker key must be the shipped update key');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), alg: 'RS256', ext: true };
  const text = JSON.stringify({ schema: 'codexpage-catalog/1', name: '默认1' });
  const signature = sign('sha256', Buffer.from(text, 'utf8'), privateKey).toString('base64');
  assert.equal(await verifyCatalogSignature(text, signature, jwk), true);
  assert.equal(await verifyCatalogSignature(text + ' ', signature, jwk), false);
  assert.equal(await verifyCatalogSignature(text, signature), false, 'a different key must not verify');
});

test('signed sequence, not time, orders catalogs and competing writers cannot roll back the winner', async () => {
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { createMemoryBucket } = await import('./support/cloud-share-server.mjs');
  // Only this test module instance trusts the disposable key. No production
  // variable or API allows replacing the verification key.
  const { default: isolated, CATALOG_KEY } = await import('../cloud/minecodex-share/src/worker.mjs?catalog-test');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {modulusLength:2048});
  Object.assign(CATALOG_KEY, publicKey.export({format:'jwk'}));
  const bucket = createMemoryBucket();
  const route = init => isolated.fetch(new Request('https://share.test/v1/catalog',init), {SHARE:bucket});
  const publish = (sequence, generatedAt='2026-12-17T12:00:00Z') => {
    const index = JSON.stringify({schema:'codexpage-catalog/1',sequence,generatedAt,items:[]});
    const signature = sign('sha256',Buffer.from(index),privateKey).toString('base64');
    return route({method:'PUT',body:JSON.stringify({index,signature})});
  };
  for (const sequence of [0,-1,1.5,'1',undefined,Number.MAX_SAFE_INTEGER+1]) {
    assert.equal((await publish(sequence)).status,400);
  }
  assert.equal((await publish(2)).status,200);
  assert.equal((await publish(2)).status,409);
  assert.equal((await publish(1,'2030-01-01T00:00:00Z')).status,409);
  const put = bucket.put;
  let release, arrived;
  const blocked = new Promise(resolve => { release = resolve; });
  const firstWrite = new Promise(resolve => { arrived = resolve; });
  bucket.put = async (key, data, options) => {
    if (key === 'catalog/signed.json' && JSON.parse(data).sequence === 3) {
      arrived();
      await blocked;
    }
    return put(key,data,options);
  };
  const slower = publish(3);
  await firstWrite;
  try { assert.equal((await publish(4,'2024-01-01T00:00:00Z')).status,200); }
  finally { release(); }
  assert.equal((await slower).status,409);
  assert.equal(JSON.parse((await (await route()).json()).index).sequence,4);
});
