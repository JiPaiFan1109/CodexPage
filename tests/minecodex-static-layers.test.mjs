import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { planLayers } from '../engine/minecodex/static-layers.mjs';

const [night, sakura, terminal] = JSON.parse(readFileSync(new URL('./fixtures/minecodex-templates.json', import.meta.url), 'utf8'));

test('selects the static layers for the scene and time with preview region order', () => {
  const result = planLayers(night, { scene: 'home', time: 'night', now: new Date(2026, 10, 13, 21, 7) });
  assert.deepEqual(result.layers.map(layer => layer.name), ['夜空', '港口灯晕', '远山', '海面', '暗角', '欢迎语', '时钟', '月牙', '胶片颗粒']);
  assert.equal(result.layers.find(layer => layer.name === '港口灯晕').props.color, night.theme.accent);
  assert.equal(result.layers.find(layer => layer.name === '欢迎语').props.text, '晚上好，你\n今晚想造点什么');
  assert.equal(result.layers.find(layer => layer.type === 'clock').props.clock, '21:07');
  assert.equal(Object.hasOwn(result.layers[0], 'motion'), false);
  assert.equal(Object.hasOwn(result.layers[1], 'kf'), false);
  const chat = planLayers(night, { scene: 'chat', time: 'day' });
  assert.ok(chat.layers.some(layer => layer.name === '晨雾'));
  assert.ok(chat.layers.every(layer => !['夜空', '欢迎语', '启动底色', '细雨'].includes(layer.name)));
  assert.throws(() => planLayers(night, { scene: 'launch' }), /scene/i);
});

test('projects palette and asset descriptors without exposing inline sources or changing input', () => {
  const work = structuredClone(sakura);
  work.assets[0].data = 'javascript:invalid';
  work.layers.find(layer => layer.name === '樱枝').opacity = 999;
  const before = structuredClone(work);
  const result = planLayers(work);
  const branch = result.layers.find(layer => layer.name === '樱枝');
  assert.equal(branch.opacity, 1);
  assert.equal(branch.props.color2, '#f59bbb');
  const sprite = result.layers.find(layer => layer.type === 'sprite');
  assert.deepEqual(sprite.asset, { id: 'aslime', kind: 'image', builtin: 'slime' });
  assert.deepEqual(work, before);
  assert.throws(() => { branch.props.color = 'url(example)'; }, TypeError);
  assert.ok(planLayers(terminal).layers.some(layer => layer.name === '地平线网格'));
});

test('does not re-expand replacement text and omits invalid and hidden layers', () => {
  const work = { v: 1, meta: { name: '示例', nick: '你' }, theme: {}, layers: [
    { id: 'l1', type: 'text', props: { text: '{称呼} {作品名} {时间}' } },
    { id: 'l2', type: 'particles' }, { id: 'l3', type: 'shape', visible: false },
    { id: 'l4', type: 'effect', region: 'launch' },
  ] };
  const plan = planLayers(work, { now: new Date(2026, 10, 13, 8, 20), nickname: '{作品名}' });
  assert.equal(plan.layers.length, 1);
  assert.equal(plan.layers[0].props.text, '{作品名} 示例 08:20');
});
