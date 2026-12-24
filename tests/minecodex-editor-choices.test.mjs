import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../prototypes/minecodex-host/editor.html', import.meta.url), 'utf8');
const part = (from, to) => {
  const start = html.indexOf(from), end = html.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
};

// Enough of a page to build the panels and press their buttons.
function node(tag, attrs = {}, ...kids) {
  const e = { tag, attrs, kids: kids.flat().filter(k => k != null && k !== false), style: { setProperty() {} }, dataset: {}, classList: { add() {} },
    append(...more) { this.kids.push(...more); }, closest: () => null, get children() { return this.kids; }, setAttribute() {} };
  for (const [key, value] of Object.entries(attrs)) if (key.startsWith('data-')) e.dataset[key.slice(5)] = value;
  return e;
}
const text = n => typeof n === 'string' ? n : n.kids?.map(text).join('') ?? '';
const all = n => typeof n === 'string' ? [] : [n, ...(n.kids ?? []).flatMap(all)];
const press = (panel, label) => {
  const button = all(panel).find(n => n.tag === 'button' && text(n) === label);
  assert.ok(button, 'no button ' + label);
  button.attrs.onclick();
};

function editor(layers, scene = 'home') {
  const toasts = [], asked = [];
  const S = { work: { theme: { look: 'plain' }, launch: { duration: 4 }, layers, assets: [{ id: 'aold', kind: 'image' }, { id: 'anew', kind: 'image' }], params: [] }, undo: [], scene, t: 1 };
  const page = vm.createContext({
    S, h: node, $: () => ({ scrollTop: 0, click() {} }), $$: () => [], icon: name => node('svg', { name }), toast: message => toasts.push(message),
    window: { mcOpenLibrary() {} }, setTimeout, clearTimeout, W: () => S.work, clone: structuredClone, FONTS: {}, FONT_OPTS: [], ICON_NAME: {}, F: () => node('div'),
    edit(change) { S.undo.push(JSON.stringify(S.work)); change(); }, draw() {}, prunePresetAssets() {}, isLaunchL: l => l.scenes?.includes('launch'),
    SEND_ICONS: [['arrow', '箭头', 'send'], ['ball', '足球', 'football']], SEND_FEEDBACK: [['none', '无']], sendMarks: { get() {}, marks: [] },
    colOf: () => '#ffffff', sendModuleGlyph: () => node('i'), reduceStageMotion: () => true, lookName: String, isCharacter: () => false,
    setBackground() {}, setLaunchMedia() {}, addLayer(type, o) { page.edit(() => S.work.layers.push({ id: 'added', type, ...o, scenes: [S.scene] })); },
    setScene(v) { S.scene = v; }, showPage() {}, addModule() {},
  });
  vm.runInContext([
    part('function importPending()', 'function renderThemeHead('), part("let sendMode='styles'", 'function followSend()'),
    part('function sendButtonEditor(', '// Start new companions'), part('function sendLayer()', 'function addSendButton()'),
    part('function pickComponent(', 'function addLayer('),
  ].join('\n') + '\nimportPending=()=>false;', page);
  const undo = () => { S.work = JSON.parse(S.undo.pop()); };
  return { page, S, toasts, undo, arrive: (asset = { id: 'anew', kind: 'image' }) => page.assetAdded(asset),
    layer: id => S.work.layers.find(l => l.id === id) };
}
const send = () => ({ id: 'send', type: 'sendButton', part: 'mine', scenes: ['home'], props: { icon: 'arrow', asset: null, color: '#ffffff', color2: '#000000', feedback: 'none' } });
const media = () => ({ id: 'pic', type: 'media', part: 'mine', scenes: ['home'], props: { asset: 'aold' }, opacity: 1 });
const kept = /素材只放进了素材库/;

for (const source of ['导入图片', '壁纸库']) test(`a send picture from ${source} yields to an icon chosen or undone meanwhile`, () => {
  let e = editor([send()]);
  press(e.page.sendButtonEditor(e.layer('send')), source);
  e.arrive();
  assert.deepEqual([e.layer('send').props.icon, e.layer('send').props.asset], ['image', 'anew']);

  e = editor([send()]);
  press(e.page.sendButtonEditor(e.layer('send')), source);
  e.page.edit(() => Object.assign(e.layer('send').props, { icon: 'ball' }));
  e.arrive();
  assert.equal(e.layer('send').props.icon, 'ball');
  assert.match(e.toasts.at(-1), kept);

  // An unrelated change does not cancel the picture, even when undo replaced the work object.
  e = editor([send()]);
  press(e.page.sendButtonEditor(e.layer('send')), source);
  e.page.edit(() => { e.layer('send').props.color2 = '#123456'; });
  e.undo();
  e.arrive();
  assert.equal(e.layer('send').props.asset, 'anew');

  e = editor([send()]);
  press(e.page.sendButtonEditor(e.layer('send')), source);
  e.page.edit(() => { e.S.work.layers = []; });
  const steps = e.S.undo.length;
  e.arrive();
  assert.equal(e.S.undo.length, steps, 'an empty undo step was added');
  assert.match(e.toasts.at(-1), kept);
});

for (const source of ['从电脑选择', '从壁纸库选择']) test(`a module picture (${source}) yields to a newer picture or a removed module`, () => {
  let e = editor([media()]);
  press(e.page.moduleEditor(e.layer('pic')), source);
  e.page.edit(() => { e.layer('pic').opacity = .5; });
  e.arrive();
  assert.equal(e.layer('pic').props.asset, 'anew');

  e = editor([media()]);
  press(e.page.moduleEditor(e.layer('pic')), source);
  e.page.edit(() => { e.layer('pic').props.asset = 'aother'; });
  e.arrive();
  assert.equal(e.layer('pic').props.asset, 'aother');
  assert.match(e.toasts.at(-1), kept);

  e = editor([media()]);
  press(e.page.moduleEditor(e.layer('pic')), source);
  e.page.edit(() => { e.S.work.layers = []; });
  const steps = e.S.undo.length;
  e.arrive();
  assert.equal(e.S.undo.length, steps, 'an empty undo step was added');
  assert.match(e.toasts.at(-1), kept);
});

test('an opening sticker does not land on the page the user went to', () => {
  let e = editor([], 'launch');
  e.page.pickComponent('sticker');
  e.arrive();
  assert.equal(e.S.work.layers.length, 1);
  e = editor([], 'launch');
  e.page.pickComponent('sticker');
  e.S.scene = 'home';
  e.arrive();
  assert.equal(e.S.work.layers.length, 0);
  assert.match(e.toasts.at(-1), kept);
});
