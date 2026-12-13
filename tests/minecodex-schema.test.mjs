import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { SCHEMA_VERSION, migrateWork, validateWork } from '../engine/minecodex/schema.mjs';

const previewPath = new URL('../../previews/minecodex-20261113/index.html', import.meta.url);
const templates = JSON.parse(readFileSync(new URL('./fixtures/minecodex-templates.json', import.meta.url), 'utf8'));
// Works saved before 4.0.0 gain the quick-settings fields with their defaults.
const current = work => ({ ...work, theme: { ...work.theme, look: '' }, launch: { ...work.launch, style: 'theme' },
  layers: work.layers.map(layer => ({ ...layer, part: 'theme',
    // The theme-suite schema (2026-11-18) adds the 灵动伙伴 switch to companion layers.
    ...(layer.type === 'sprite' ? { props: { ...layer.props, live: false } } : {}) })) });
const freshWork = () => ({ v: SCHEMA_VERSION, meta: { name: '测试作品' }, theme: {}, layers: [] });

for (const template of templates) {
  test(`preserves ${template.meta.name}`, () => {
    assert.deepEqual(validateWork(template), { ok: true, work: current(template), errors: [] });
    assert.deepEqual(validateWork(current(template)).work, current(template));
  });
}

test('template fixtures match the source preview', { skip: !existsSync(previewPath) && 'Preview is outside the release checkout' }, () => {
  const preview = readFileSync(previewPath, 'utf8');
  const start = preview.indexOf('const TYPES=');
  const end = preview.indexOf('/* path helpers:', start);
  assert.ok(start >= 0 && end > start);
  const original = JSON.parse(runInNewContext(`
    const clone = o => JSON.parse(JSON.stringify(o));
    let id = 0;
    const uid = () => (++id).toString(36);
    ${preview.slice(start, end)}
    JSON.stringify(TEMPLATES.map(([, make]) => make()));
  `, {}, { timeout: 1000 }));
  assert.equal(original.length, 3);
  assert.deepEqual(templates, original);
});

test('drops unknown fields, inherited properties, accessors and unsafe text', () => {
  const input = freshWork();
  input.meta = JSON.parse('{"__proto__":{"polluted":true},"author":"<script>alert(1)</script>","name":"作品","desc":"url(https://invalid.example)"}');
  input.layers = [{ id: 'text1', type: 'text', props: { text: '{问候} {unknown} {时间}', font: 'url(x)', css: 'body{}' } }];
  Object.defineProperty(input.layers[0], 'name', { get() { throw new Error('getter must not run'); } });
  let deep = {};
  for (let n = 0; n < 10000; n++) deep = { deep };
  input.deep = deep;
  const { ok, work } = validateWork(input);
  assert.equal(ok, true);
  assert.equal(work.meta.author, '');
  assert.equal(work.meta.desc, '');
  assert.equal(work.layers[0].props.text, '{问候}  {时间}');
  assert.equal(work.layers[0].props.font, 'sans');
  assert.equal(Object.hasOwn(work.meta, '__proto__'), false);
  assert.equal(Object.hasOwn(work.layers[0].props, 'css'), false);
  assert.equal(Object.hasOwn(work, 'deep'), false);
  assert.equal({}.polluted, undefined);
  const inherited = Object.create(input);
  assert.equal(validateWork(inherited).ok, false);
});

test('clamps numbers and limits each potentially costly collection', () => {
  const input = freshWork();
  input.meta.desc = '长'.repeat(10000);
  input.layers = [{ id: 'p1', type: 'particles', x: Infinity, opacity: -5, props: { count: 5000, speed: NaN },
    kf: { x: Array.from({ length: 101 }, (_, i) => ({ t: i / 2, v: i === 0 ? Infinity : -10000 })), width: [{ t: 1, v: 2 }] } }];
  const { work } = validateWork(input);
  assert.equal(work.meta.desc.length, 140);
  const [layer] = work.layers;
  assert.equal(layer.x, 0);
  assert.equal(layer.opacity, 0);
  assert.equal(layer.props.count, 300);
  assert.equal(layer.props.speed, 0);
  assert.equal(layer.kf.x.length, 100);
  assert.deepEqual(layer.kf.x.slice(0, 2), [{ t: 0, v: 0 }, { t: 0.5, v: -1000 }]);
  assert.deepEqual(Object.keys(layer.kf), ['x']);
  input.layers = Array(301).fill(layer);
  assert.equal(validateWork(input).ok, false);
});

test('normalizes overflow in ordinary fields and tracks before range clamping', () => {
  const input = freshWork();
  input.layers = [{ id: 'p1', type: 'particles', opacity: Infinity, scale: '1e999',
    props: { count: JSON.parse('1e999') }, kf: { x: [{ t: 2, v: '1e999' }, { t: 1, v: 4 }, { t: 1, v: 7 }] } }];
  const [layer] = validateWork(input).work.layers;
  assert.equal(layer.opacity, 0);
  assert.equal(layer.scale, .1);
  assert.equal(layer.props.count, 0);
  assert.deepEqual(layer.kf.x, [{ t: 1, v: 7 }, { t: 2, v: 0 }]);
});

test('keeps only supported embedded media and declared resource references', () => {
  const input = freshWork();
  input.assets = [
    { id: 'apng', kind: 'image', data: 'data:image/png;base64,iVBORw0KGgo=' },
    { id: 'abad', kind: 'image', data: 'data:image/svg+xml;base64,PHN2Zz4=', path: 'C:\\sensitive.png' },
    { id: 'ahuge', kind: 'image', data: `data:image/png;base64,iVBORw0KGgoA${'A'.repeat(6 * 1024 * 1024)}` },
    { id: 'aurl', kind: 'video', data: 'javascript:alert(1)' },
    { id: 'afake', kind: 'image', data: 'data:image/png;base64,PHN2Zz4=' },
    { id: 'awrong', kind: 'video', data: 'data:image/png;base64,iVBORw0KGgo=' },
  ];
  input.layers = [{ id: 'img', type: 'media', props: { asset: 'apng', fit: 'url(https://invalid.example)' } },
    { id: 'pet', type: 'sprite', props: { asset: 'aurl', cols: 2, frames: 8 } },
    ...input.assets.slice(1).map((asset, index) => ({ id: `media${index}`, type: 'media', props: { asset: asset.id } }))];
  const { work } = validateWork(input);
  assert.equal(work.assets[0].size, 8);
  assert.equal(work.assets[0].data, input.assets[0].data);
  for (const asset of work.assets.slice(1)) assert.equal(Object.hasOwn(asset, 'data'), false);
  assert.equal(Object.hasOwn(work.assets[1], 'path'), false);
  assert.equal(work.layers[0].props.asset, 'apng');
  assert.equal(work.layers[0].props.fit, 'cover');
  assert.equal(work.layers[1].props.asset, null);
  assert.equal(work.layers[1].props.frames, 2);
});

test('prioritizes referenced embeds under the 16 MiB aggregate limit', () => {
  const input = freshWork();
  const bytes = Buffer.alloc(4 * 1024 * 1024);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(bytes);
  const data = `data:image/png;base64,${bytes.toString('base64')}`;
  input.assets = Array.from({ length: 6 }, (_, index) => ({ id: `a${index}`, kind: 'image', data }));
  input.layers = [1, 2, 3, 4, 5].map(index => ({ id: `l${index}`, type: 'media', props: { asset: `a${index}` } }));
  const { work } = validateWork(input);
  assert.deepEqual(work.assets.filter(asset => asset.data).map(asset => asset.id), ['a1', 'a2', 'a3', 'a4']);
  assert.deepEqual(work.assets.map(asset => asset.id), input.assets.map(asset => asset.id));
});

test('restricts color references, preserves safe attribution and accepts supported parameter paths', () => {
  const input = freshWork();
  input.meta.origin = { name: '原作', author: '作者', url: 'https://invalid.example' };
  input.palette = [{ id: 'accent', v: '#eee' }, { id: 'pk', v: '#eee' }];
  input.layers = [{ id: 'l1', type: 'gradient', scenes: ['chat', 'chat', 'bad'], start: 9, end: 2,
    props: { c1: '@accent', c2: '@pk', c3: '@missing' } }, { id: 'l2', type: 'sprite', props: { rows: 1 } }];
  input.params = ['layers.#l1.x', 'palette.#pk.v', 'layers.#l1.motion.enter', 'layers.#l1.react.done',
    'palette.#accent.v', `theme.${'a'.repeat(80)}`].map(key => ({ key }));
  const { work } = validateWork(input);
  assert.deepEqual(work.meta.origin, { name: '原作', author: '作者' });
  assert.deepEqual(work.layers[0].props, { kind: 'linear', c1: '@accent', c2: '@pk', c3: '#3a2d5c', angle: 160, flow: 0 });
  assert.deepEqual(work.layers[0].scenes, ['chat']);
  assert.equal(work.layers[0].end, 9);
  assert.equal(work.layers[1].props.rowThinking, 0);
  assert.deepEqual(work.params.map(p => p.key), input.params.slice(0, 4).map(p => p.key));
});

test('deduplicates IDs, restricts open parameter paths and drops local license state', () => {
  const input = freshWork();
  input.meta.lockedByLicense = true;
  input.layers = [{ id: 'p1', type: 'particles' }, { id: 'p1', type: 'particles' }];
  input.params = ['layers.#p1.props.count', 'meta.nick', 'meta.license', 'layers.#p1.props.asset',
    'layers.#p1.constructor', 'layers.#missing.props.count', 'theme.accent', 'theme.accent'].map(key => ({ key }));
  const { work } = validateWork(input);
  assert.deepEqual(work.params.map(p => p.key), ['layers.#p1.props.count', 'meta.nick', 'theme.accent']);
  assert.equal(work.layers.length, 1);
  assert.equal(Object.hasOwn(work.meta, 'lockedByLicense'), false);
});

test('migration is deterministic, non-mutating and idempotent for v1', () => {
  const input = freshWork();
  const before = structuredClone(input);
  const result = migrateWork(input);
  assert.equal(result.v, SCHEMA_VERSION);
  assert.deepEqual(migrateWork(result), result);
  assert.deepEqual(input, before);
  assert.throws(() => migrateWork({ ...input, v: 2 }), /version/i);
  assert.equal(validateWork({ ...input, v: 2 }).ok, false);
});

test('clocks keep the horizontal, stacked and analog styles and reject others', () => {
  const work = freshWork();
  work.layers = ['digital', 'stack', 'analog', 'sundial'].map((style, n) => ({ id: `clock${n}`, type: 'clock', props: { style } }));
  assert.deepEqual(validateWork(work).work.layers.map(layer => layer.props.style), ['digital', 'stack', 'analog', 'digital']);
});

test('quick-settings fields keep known values and fall back to their defaults', () => {
  const work = freshWork();
  work.theme = { look: 'sakura' };
  work.launch = { style: 'boot' };
  work.layers = [{ id: 'a1', type: 'text', part: 'mine' }, { id: 'a2', type: 'text', part: 'bg' }, { id: 'a3', type: 'text', part: 'other' }];
  const result = validateWork(work).work;
  assert.equal(result.theme.look, 'sakura');
  assert.equal(result.launch.style, 'boot');
  assert.deepEqual(result.layers.map(layer => layer.part), ['mine', 'bg', 'theme']);
  work.theme = { look: 'neon' };
  work.launch = { style: 'fireworks' };
  const fallback = validateWork(work).work;
  assert.equal(fallback.theme.look, '');
  assert.equal(fallback.launch.style, 'theme');
});
