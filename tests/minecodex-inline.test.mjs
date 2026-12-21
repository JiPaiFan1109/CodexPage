import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const host = new URL('../prototypes/minecodex-host/', import.meta.url);
const html = await readFile(new URL('editor.html', host), 'utf8');
const adapter = await readFile(new URL('editor-adapter.js', host), 'utf8');
const inline = html.slice(html.indexOf('function bindInlineEditor('), html.indexOf('function inlineEdit('));

function edit() {
  const state = {}, values = [];
  const field = Object.assign(new EventTarget(), {
    value: '新内容', focus() {}, select() {},
    blur() { this.dispatchEvent(new Event('blur')); },
  });
  const app = vm.createContext({ S: state, setTimeout, clearTimeout });
  vm.runInContext(inline, app);
  app.bindInlineEditor(field, keep => values.push(keep ? field.value : null));
  return { field, values, commit: app.commitInlineEditor };
}

test('leaving submits an unfinished inline edit exactly once, except after Escape', async () => {
  const text = edit();
  await Promise.all([text.commit(), text.commit()]);
  assert.deepEqual(text.values, ['新内容']);
  const name = edit();
  name.field.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  await name.commit();
  assert.deepEqual(name.values, [null]);
});

test('IME Enter does not commit a partial value and finish waits for final input', async () => {
  const { field, values, commit } = edit();
  field.dispatchEvent(new Event('compositionstart'));
  field.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter', isComposing: true }));
  const done = commit();
  assert.deepEqual(values, []);
  field.dispatchEvent(new Event('compositionend'));
  field.value = '组字结束';
  field.dispatchEvent(new Event('input'));
  await done;
  assert.deepEqual(values, ['组字结束']);
});

test('native drops cannot fall through to preview imports or intercept internal drags', () => {
  const messages = [], status = [], listeners = {};
  const window = { chrome: { webview: new EventTarget() }, minecodexHostReady: true };
  vm.runInNewContext(adapter, { window, toast: text => messages.push(text), setEditorStatus: text => status.push(text),
    addEventListener(type, callback, capture) { listeners[type] = { callback, capture }; } });
  for (const type of ['dragover', 'drop']) {
    const { callback, capture } = listeners[type];
    assert.equal(capture, true);
    for (const external of [false, true]) {
      let blocked = false, stopped = false;
      callback({ type, dataTransfer: { types: [external ? 'Files' : 'text/plain'], files: [] },
        preventDefault() { blocked = true; }, stopImmediatePropagation() { stopped = true; } });
      assert.equal(blocked, external);
      assert.equal(stopped, external);
    }
  }
  assert.equal(messages.length, 1);
  assert.match(messages[0], /导入素材/);
  assert.match(status[0], /文件未导入/);
});

test('copying a layer cannot create an unsavable second todo or send button', () => {
  const layers = [{ type:'todo', id:'one' }, { type:'sendButton', id:'send' }, { type:'text', id:'text', name:'标题', x:1, y:1 }];
  const notices = [];
  const scope = vm.createContext({ W: () => ({layers}), S: {}, clone: structuredClone, uid: () => 'copy',
    edit: f => f(), toast: message => notices.push(message) });
  const from = html.indexOf('function dupLayer(');
  vm.runInContext(html.slice(from,html.indexOf('/* assets */',from)),scope);
  scope.dupLayer(layers[0]);
  assert.equal(layers.length,3);
  assert.match(notices.at(-1),/待办/);
  scope.dupLayer(layers[1]);
  assert.equal(layers.length,3);
  scope.dupLayer(layers[2]);
  assert.equal(layers.length,4);
  assert.equal(layers[3].id,'copy');
});
