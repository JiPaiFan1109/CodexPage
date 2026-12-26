import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const adapter = await readFile(new URL('../../prototypes/minecodex-host/editor-adapter.js', import.meta.url), 'utf8');
export const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

// The shipped adapter with a hand-driven clock. answer() decides what the host replies to each save, at once or later.
export async function openAdapter(answer = () => ({ ok: true }), { probe = async () => null, imported, page: more = {} } = {}) {
  let now = 1e6, timers = [], next = 0;
  const saves = [], status = [], closeResults = [], listeners = {}, webview = new EventTarget();
  const reply = (re, data) => webview.dispatchEvent(Object.assign(new Event('message'), { data: { v: 1, re, ...data } }));
  webview.postMessageWithAdditionalObjects = message => webview.postMessage(message);
  const tell = (type, payload) => webview.dispatchEvent(Object.assign(new Event('message'), { data: { v: 1, type, payload } }));
  webview.postMessage = async message => {
    if (message.type === 'editor.closeResult') { closeResults.push({ ...message.payload }); return; }
    let data = { ok: true, payload: {} };
    if (message.type === 'editor.ready') data.payload = { workId: 'w', revision: 1, work: { layers: [], assets: [] }, assetUrls: {} };
    if (message.type === 'asset.import') data.payload = { asset: typeof imported === 'function' ? imported() : imported };
    if (message.type === 'work.save') {
      saves.push(now);
      data = await answer(saves.length);
      if (data.ok) data.payload = { revision: saves.length + 1 };
    }
    queueMicrotask(() => reply(message.id, data));
  };
  const nodes = {};
  const element = () => ({ style: { setProperty() {} }, append() {}, before() {}, after() {}, setAttribute() {}, toggleAttribute() {}, removeAttribute() {}, textContent: '', hidden: false, remove() {}, showModal() {},
    addEventListener(_, fn) { this.closed = fn; }, close(value) { this.returnValue = value; this.closed?.(); } });
  const window = { chrome: { webview } }, toasts = [], added = [];
  const S = { undo: [], redo: [] };
  const page = vm.createContext({
    window, S, ASSET_URL: new Map(), W: () => S.work, structuredClone, queueMicrotask, performance: { now: () => now },
    Date: { now: () => now },
    setTimeout(fn, ms = 0) { timers.push({ id: ++next, at: now + ms, fn }); return next; },
    clearTimeout(id) { timers = timers.filter(t => t.id !== id); },
    requestAnimationFrame: fn => fn(),
    addEventListener(type, fn) { listeners[type] = fn; },
    document: { documentElement: element(), head: element(), body: element(), createElement: element, querySelector: () => null },
    $: key => nodes[key] ??= element(), h: (tag, attrs, ...kids) => { const n = { ...element(), tag, ...attrs, textContent: kids.join('') }; nodes[attrs?.id ? '#' + attrs.id : n.textContent] = n; return n; },
    setEditorStatus: text => status.push(text), setLocalThemes() {}, setDownloadThemes() {}, buddyLibrary: { setOwned() {} },
    followWorkDepth() {}, renderTL() {}, stopPlay() {}, syncReducedMotion() {}, importPending: () => false, toast: text => toasts.push(text), probe,
    createCodexPageProgress: () => ({ setProgress() {} }), edit: change => { change(); }, assetAdded: asset => added.push(asset), commitInlineEditor: async () => {}, ...more,
  });
  vm.runInContext('var save;' + adapter, page);
  const ready = listeners.DOMContentLoaded();
  await settle();
  await ready;
  assert.equal(window.minecodexHostReady, true);
  const run = async ms => {
    for (const end = now + ms; ;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > end) { now = end; break; }
      const { at, fn } = timers.shift();
      now = Math.max(now, at);
      fn();
      await settle();
    }
  };
  return { saves, status, closeResults, toasts, added, run, nodes, S, edit: () => page.save(),
    async drop(...names) {
      const event = { type: 'drop', preventDefault() {}, stopImmediatePropagation() {}, dataTransfer: { types: ['Files'], files: names.map(name => ({ name })) } };
      listeners.drop(event);
      for (const _ of names) await settle();
    },
    async askToClose() { tell('host.requestClose', { token: 't' }); await settle(); },
    async see(visible) { tell('host.visibility', { visible }); await settle(); },
    // The user answered the question of the window with “no”.
    async stay() { tell('host.closeCancelled', {}); await settle(); } };
}
