import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAX_TODO_ITEMS, MAX_TODO_TEXT, normalizeTodo } from '../engine/minecodex/todo.mjs';
import { readTodo, todoPath, writeTodo } from '../engine/minecodex/todo-store.mjs';
import { createTodoStore, restoreRemoved } from '../engine/minecodex/todo-card.mjs';
import { attachRendererMediaBinding } from '../engine/minecodex/renderer-media-binding.mjs';
import { validateWork } from '../engine/minecodex/schema.mjs';
import { planLayers } from '../engine/minecodex/static-layers.mjs';
import { createWorkStore } from '../engine/minecodex/work-store.mjs';
import { prepareRuntimeWork } from '../engine/minecodex/runtime-work-store.mjs';

const todoWork = (extra = {}) => ({ v: 1, meta: { name: '待办' }, theme: { panel: '#fff2f8', blur: 12, radius: 20 },
  layers: [{ id: 'todo1', type: 'todo', region: 'main', scenes: ['home'], props: { title: '今天', color: '#1f2a3c', color2: '@accent', ...extra } }] });

test('task lists keep only clean, bounded tasks', () => {
  const long = 'x'.repeat(MAX_TODO_TEXT + 40);
  const state = normalizeTodo({ collapsed: true, items: [
    { id: 'a1', text: '  写周报\u0007  ', done: true },
    { id: 'a1', text: '重复的编号', done: 'yes' },
    { id: 'bad id!', text: '回邮件' },
    { text: '   ' },
    null,
    { id: 'z', text: long },
    ...Array.from({ length: MAX_TODO_ITEMS + 5 }, (_, index) => ({ id: `n${index}`, text: `任务 ${index}` })),
  ] });
  assert.equal(state.v, 1);
  assert.equal(state.collapsed, true);
  assert.deepEqual(state.items[0], { id: 'a1', text: '写周报', done: true });
  assert.notEqual(state.items[1].id, 'a1');
  assert.equal(state.items[1].done, false);
  assert.match(state.items[2].id, /^[a-z0-9]{1,16}$/i);
  assert.equal(state.items[3].text.length, MAX_TODO_TEXT);
  assert.ok(state.items.length <= MAX_TODO_ITEMS);
  assert.deepEqual(normalizeTodo('nonsense'), { v: 1, items: [], collapsed: false });
});

test('tasks are stored in the state folder and a damaged file reads as empty', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-todo-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await readTodo(root), { v: 1, items: [], collapsed: false });
  // Writes are serialized; the last one wins and no temporary file is left behind.
  await Promise.all([1, 2, 3].map(n => writeTodo(root, { items: [{ id: `t${n}`, text: `第 ${n} 条` }] })));
  assert.deepEqual((await readTodo(root)).items, [{ id: 't3', text: '第 3 条', done: false }]);
  const { readdir } = await import('node:fs/promises');
  assert.deepEqual(await readdir(join(root, 'minecodex')), ['todo.json']);
  await writeFile(todoPath(root), '{broken');
  assert.deepEqual((await readTodo(root)).items, []);
  // The damaged file is kept aside, not left for the next save to overwrite.
  const names = await readdir(join(root, 'minecodex'));
  assert.ok(names.some(name => name.startsWith('todo.json.bad-')), 'damaged to-do file was not kept');
  assert.ok(!names.includes('todo.json'));
  await writeFile(todoPath(root), '﻿' + JSON.stringify({ items: [{ id: 'b', text: '带 BOM' }] }));
  assert.equal((await readTodo(root)).items[0].text, '带 BOM');
});

test('the page store saves every change and keeps local edits over a slower reload', async () => {
  const saved = [];
  let release;
  const store = createTodoStore({
    state: { items: [{ id: 'a', text: '旧任务' }] },
    save: async state => { saved.push(state); },
    load: () => new Promise(resolve => { release = resolve; }),
  });
  const seen = [];
  const stop = store.subscribe(state => seen.push(state.items.length));
  store.update(state => { state.items.push({ id: 'b', text: '新任务', done: false }); });
  store.update(state => { state.items[0].done = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(saved.map(state => state.items.map(item => [item.id, item.done])), [[['a', false], ['b', false]], [['a', true], ['b', false]]]);
  // A reload that started before a local change does not overwrite it.
  const pending = store.refresh();
  await new Promise(resolve => setTimeout(resolve, 0));
  store.update(state => { state.items.pop(); });
  release({ items: [{ id: 'x', text: '别的窗口' }] });
  await pending;
  assert.deepEqual(store.state.items.map(item => item.id), ['a']);
  const later = store.refresh();
  await new Promise(resolve => setTimeout(resolve, 0));
  release({ items: [{ id: 'x', text: '别的窗口' }] });
  await later;
  assert.deepEqual(store.state.items.map(item => item.text), ['别的窗口']);
  stop();
  assert.deepEqual(seen, [2, 2, 1, 1]);
  assert.equal(createTodoStore({}).canSave, false);
});

test('undo restores original places and preserves edits, new tasks and the item limit', () => {
  const first = { id: 'first', text: '原任务', done: true };
  const second = { id: 'second', text: '改过的内容', done: true };
  const third = { id: 'third', text: '稍后', done: true };
  const added = { id: 'new', text: '刚加的', done: false };
  const removed = [{ item: first, index: 0 }, { item: third, index: 2 }];
  const current = [second, added];
  assert.deepEqual(restoreRemoved(current, removed), [first, second, third, added]);
  assert.deepEqual(current, [second, added]);
  assert.deepEqual(restoreRemoved([second, first], removed), [second, first, third]);
  const full = Array.from({ length: MAX_TODO_ITEMS }, (_, i) => ({ id: 'id' + i, text: 'task ' + i }));
  assert.deepEqual(restoreRemoved(full, removed), full);
});

test('a failed save is visible, keeps local changes on focus and can be retried', async () => {
  let writes = 0, reads = 0;
  let disk = normalizeTodo({});
  const store = createTodoStore({
    state: disk,
    async save(value) {
      if (++writes <= 2) throw new Error('disk temporarily unavailable');
      disk = value;
    },
    async load() { reads++; return disk; },
  });
  const failures = [];
  store.subscribe(() => failures.push(store.saveFailed));
  store.update(state => { state.items.push({ id: 'new', text: '稍后保存' }); });
  await store.refresh();
  assert.equal(writes, 2);
  assert.equal(reads, 0);
  assert.equal(store.saveFailed, true);
  assert.equal(store.state.items[0].text, '稍后保存');
  await store.retry();
  assert.equal(store.saveFailed, false);
  assert.equal(writes, 3);
  await store.refresh();
  assert.equal(reads, 1);
  assert.equal(disk.items[0].text, '稍后保存');
  assert.deepEqual(failures, [false, true, false, false]);
});

test('the work keeps only the look of a to-do layer and the runtime adds the panel look', () => {
  const result = validateWork(todoWork({ title: '{作品名}<b>', size: 99, glass: 7, color2: '@nope', items: [{ text: '不进作品' }] }));
  assert.equal(result.ok, true);
  const props = result.work.layers[0].props;
  assert.deepEqual(Object.keys(props).sort(), ['color', 'color2', 'font', 'glass', 'size', 'title']);
  assert.equal(props.title, '今日待办');
  assert.equal(props.size, 22);
  assert.equal(props.glass, 1);
  assert.equal(props.color2, '#ff5fa2');
  const plan = planLayers(todoWork(), { scene: 'home' });
  const layer = plan.layers.find(entry => entry.type === 'todo');
  assert.equal(layer.props.panel, '#fff2f8');
  assert.equal(layer.props.radius, 20);
  assert.equal(layer.props.color2, '#7fb2ff');
  assert.equal(planLayers(todoWork(), { scene: 'chat' }).layers.length, 0);
});

test('new decorations and theme keys survive validation', () => {
  const work = validateWork({ v: 1, meta: {}, theme: { look: 'macho' }, layers: ['bolt', 'dumbbell', 'dots', 'burst', 'neon']
    .map((kind, index) => ({ id: `s${index}`, type: 'shape', props: { kind } })) }).work;
  assert.deepEqual(work.layers.map(layer => layer.props.kind), ['bolt', 'dumbbell', 'dots', 'burst', 'blob']);
  assert.equal(work.theme.look, 'macho');
  assert.equal(validateWork({ v: 1, meta: {}, theme: { look: 'bit' }, layers: [] }).work.theme.look, 'bit');
});

test('runtime preparation reads tasks only for works with a to-do layer', async t => {
  const root = await mkdtemp(join(tmpdir(), 'minecodex-todo-run-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeTodo(root, { items: [{ id: 'a', text: '买菜' }] });
  const store = createWorkStore(root);
  const withList = await store.create(todoWork());
  const without = await store.create({ v: 1, meta: { name: '空' }, theme: {}, layers: [] });
  const prepared = await prepareRuntimeWork(root, withList.id);
  assert.deepEqual(prepared.todo.items, [{ id: 'a', text: '买菜', done: false }]);
  await prepared.saveTodo({ items: [{ id: 'b', text: '洗碗', done: true }] });
  assert.deepEqual((await prepared.loadTodo()).items, [{ id: 'b', text: '洗碗', done: true }]);
  assert.equal((await prepareRuntimeWork(root, without.id)).todo, null);
});

function fakeSession() {
  const handlers = new Map();
  const evaluated = [];
  return {
    evaluated,
    on(name, fn) { handlers.set(name, [...(handlers.get(name) ?? []), fn]); },
    off(name, fn) { handlers.set(name, (handlers.get(name) ?? []).filter(entry => entry !== fn)); },
    emit(name, event) { for (const fn of handlers.get(name) ?? []) fn(event); },
    async send(method, params) {
      if (method === 'Runtime.evaluate') evaluated.push(params.expression);
      return {};
    },
  };
}

test('the renderer binding saves and loads tasks through the host', async () => {
  const session = fakeSession();
  const writes = [];
  let stored = { items: [{ id: 'a', text: '原来的' }] };
  const binding = await attachRendererMediaBinding(session, { contextId: 7, worldName: 'w', openAsset: async () => null,
    loadTodo: async () => stored, saveTodo: async state => { writes.push(state); stored = state; return state; } });
  const name = session.evaluated[0].match(/\(globalThis\.(minecodexAsset_[a-f0-9]+)\)/)[1];
  const call = payload => session.emit('Runtime.bindingCalled', { name, executionContextId: 7, payload: JSON.stringify(payload) });
  const replies = () => session.evaluated.filter(expression => expression.includes('.reply('));
  call({ ticket: 1, op: 'todoSave', id: '', data: { items: [{ id: 'b', text: ' 新的 ' }, { text: '' }] } });
  call({ ticket: 2, op: 'todoLoad', id: '' });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(writes, [{ v: 1, items: [{ id: 'b', text: '新的', done: false }], collapsed: false }]);
  const [saveReply, loadReply] = replies();
  assert.match(saveReply, /reply\(\.\.\.\[1,true,/);
  assert.match(loadReply, /reply\(\.\.\.\[2,true,\{"v":1,"items":\[\{"id":"b","text":"新的"/);
  // Oversized saves are refused without touching the file.
  call({ ticket: 3, op: 'todoSave', id: '', data: { items: [{ text: 'x'.repeat(40000) }] } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(writes.length, 1);
  assert.ok(binding.todoLoadExpression.endsWith('.loadTodo'));
  await binding.dispose();
});

test('a reply that never arrives does not close the way to the task file', async () => {
  const session = fakeSession();
  const send = session.send;
  let lost = 0;
  session.send = (method, params) => {
    if (lost && params?.expression?.includes('.reply(')) {
      lost--;
      return Promise.reject(new Error('CDP command timed out: Runtime.evaluate'));
    }
    return send(method, params);
  };
  const writes = [];
  let closed = 0;
  const media = { type: 'image/png', size: 3, next: () => 'AAAA', close() { closed++; } };
  const binding = await attachRendererMediaBinding(session, { contextId: 7, worldName: 'w', openAsset: async () => media,
    markPlayed() {}, loadTodo: async () => null, saveTodo: async state => { writes.push(state.items[0].text); return state; } });
  const name = session.evaluated[0].match(/\(globalThis\.(minecodexAsset_[a-f0-9]+)\)/)[1];
  const call = async payload => {
    session.emit('Runtime.bindingCalled', { name, executionContextId: 7, payload: JSON.stringify(payload) });
    await new Promise(resolve => setTimeout(resolve, 20));
  };
  let ticket = 0;
  const save = text => call({ ticket: ++ticket, op: 'todoSave', id: '', data: { items: [{ id: 'a', text }] } });
  const answered = () => session.evaluated.some(expression => expression.includes(`.reply(...[${ticket},true,`));

  lost = 1;
  await save('一');
  assert.equal(answered(), false);
  await save('二');
  assert.deepEqual(writes, ['一', '二']);
  assert.ok(answered());

  // A lost answer about a picture frees that picture, and the next one can still be read.
  lost = 1;
  await call({ ticket: ++ticket, op: 'open', id: 'apic' });
  assert.equal(closed, 1);
  assert.equal(binding.stats().open, false);
  await call({ ticket: ++ticket, op: 'open', id: 'apic' });
  assert.ok(answered());
  lost = 1;
  await call({ ticket: ++ticket, op: 'played', id: '2026-12-23' });
  assert.equal(binding.stats().open, true, 'a lost launch receipt closed an unrelated picture');
  await save('三');
  assert.deepEqual(writes, ['一', '二', '三']);
  assert.ok(answered());

  await binding.dispose();
  assert.equal(closed, 2);
  await save('四');
  assert.equal(writes.length, 3);
});
