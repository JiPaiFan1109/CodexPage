import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { decodeWork, encodeWork, MAX_SHARE_CHARS, MAX_SHARE_JSON_BYTES } from '../engine/minecodex/share-code.mjs';

const templates = JSON.parse(readFileSync(new URL('./fixtures/minecodex-templates.json', import.meta.url), 'utf8'));
// Works saved before 4.0.0 gain the quick-settings fields with their defaults.
const current = work => ({ ...work, theme: { ...work.theme, look: '' }, launch: { ...work.launch, style: 'theme' },
  layers: work.layers.map(layer => ({ ...layer, part: 'theme',
    // The theme-suite schema (2026-11-18) adds the 灵动伙伴 switch to companion layers.
    ...(layer.type === 'sprite' ? { props: { ...layer.props, live: false } } : {}) })) });
const wrap = (prefix, bytes) => `${prefix}.${Buffer.from(bytes).toString('base64url')}`;

test('round-trips the three preview templates and reads the preview MC0 format', () => {
  for (const work of templates) {
    const code = encodeWork(work);
    assert.match(code, /^MC1\.[\w-]+$/);
    assert.deepEqual(decodeWork(code), { ok: true, work: current(work), errors: [] });
    assert.deepEqual(decodeWork(wrap('MC0', JSON.stringify(work))).work, current(work));
  }
});

test('decodes a share code from the same CompressionStream API used by the preview', async () => {
  const work = templates[1];
  const stream = new Blob([JSON.stringify(work)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = await new Response(stream).arrayBuffer();
  assert.deepEqual(decodeWork(wrap('MC1', bytes)).work, current(work));
});

test('drops local fields and embedded media in both sharing directions', () => {
  const work = { v: 1, meta: { name: '作品', lockedByLicense: true }, theme: {},
    layers: [{ id: 'l1', type: 'media', props: { asset: 'apng' } }],
    assets: [{ id: 'apng', kind: 'image', data: 'data:image/png;base64,iVBORw0KGgo=', path: 'C:\\private.png' }] };
  const original = structuredClone(work);
  const encoded = encodeWork(work);
  const raw = JSON.parse(inflateRawSync(Buffer.from(encoded.slice(4), 'base64url')).toString('utf8'));
  assert.equal(Object.hasOwn(raw.assets[0], 'data'), false);
  assert.equal(Object.hasOwn(raw.assets[0], 'path'), false);
  assert.equal(Object.hasOwn(raw.meta, 'lockedByLicense'), false);
  assert.deepEqual(work, original);
  for (const code of [encoded, wrap('MC0', JSON.stringify(work))]) {
    const { ok, work: decoded } = decodeWork(code);
    assert.equal(ok, true);
    assert.equal(decoded.layers[0].props.asset, 'apng');
    assert.equal(Object.hasOwn(decoded.assets[0], 'data'), false);
    assert.equal(Object.hasOwn(decoded.assets[0], 'path'), false);
    assert.equal(Object.hasOwn(decoded.meta, 'lockedByLicense'), false);
  }
});

test('rejects invalid envelopes, trailing bytes, UTF-8, JSON and unbounded output', () => {
  const raw = Buffer.from(JSON.stringify(templates[0]));
  const compressed = deflateRawSync(raw);
  const invalid = [null, 'MC2.AA', 'MC1.=', 'MC0.A', 'MC0.AB', 'MC0.AA==', `M ${wrap('MC0', raw).slice(1)}`,
    `MC1.${'A'.repeat(MAX_SHARE_CHARS)}`, wrap('MC1', compressed.subarray(0, -1)),
    wrap('MC1', Buffer.concat([compressed, Buffer.from([0])])),
    wrap('MC0', Buffer.from([0xff])), wrap('MC0', '{'), wrap('MC0', JSON.stringify({ v: 2 })),
    wrap('MC1', deflateRawSync(Buffer.alloc(MAX_SHARE_JSON_BYTES + 1, 0x20)))];
  for (const code of invalid) {
    const result = decodeWork(code);
    assert.equal(result.ok, false);
    assert.equal(result.work, null);
    assert.equal(result.errors.length, 1);
  }
  assert.throws(() => encodeWork({ v: 2 }), /version/i);
});

test('accepts the exact share text and decompressed JSON limits', () => {
  const work = templates[0];
  const json = Buffer.from(JSON.stringify(work));
  const full = Buffer.alloc(MAX_SHARE_JSON_BYTES, 0x20);
  json.copy(full);
  const code = wrap('MC1', deflateRawSync(full));
  assert.deepEqual(decodeWork(code.padEnd(MAX_SHARE_CHARS)).work, current(work));
  assert.match(decodeWork(code.padEnd(MAX_SHARE_CHARS + 1)).errors[0], /input limit/);
  assert.match(decodeWork(wrap('MC1', deflateRawSync(Buffer.concat([full, Buffer.from(' ')])))).errors[0], /JSON limit/);
});
