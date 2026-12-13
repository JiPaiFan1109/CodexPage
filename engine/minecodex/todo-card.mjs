// The 待办清单 card drawn on the Codex home page. Add, edit, tick, reorder and delete tasks in place.
// The card lives in the page's light DOM (so the page sees a focused input while typing) with styles
// scoped to [data-minecodex-todo]. Keyboard and wheel events stop at the card so Codex shortcuts do not fire.
import { MAX_TODO_ITEMS, MAX_TODO_TEXT, newTodoId, normalizeTodo, todoText } from './todo.mjs';

export function createTodoStore({ state, save, load } = {}) {
  let current = normalizeTodo(state);
  let revision = 0;
  let saving = Promise.resolve();
  const listeners = new Set();
  const emit = () => {
    for (const listener of [...listeners]) {
      try { listener(current); } catch { /* one card must not break another */ }
    }
  };
  return Object.freeze({
    get state() { return current; },
    get canSave() { return typeof save === 'function'; },
    update(change) {
      const draft = { ...current, items: current.items.map(item => ({ ...item })) };
      current = normalizeTodo(change(draft) ?? draft);
      revision++;
      emit();
      if (save) {
        const value = current;
        // One retry covers a file that was busy for a moment; a later edit saves the whole list again anyway.
        saving = saving.then(() => save(value)).catch(() => new Promise(resolve => setTimeout(resolve, 600))
          .then(() => { if (current === value) return save(value); })).catch(() => {});
      }
    },
    // Another Codex window may have changed the list; local edits made meanwhile win.
    async refresh() {
      if (!load) return;
      await saving;
      const seen = revision;
      try {
        const next = await load();
        if (seen !== revision || !next) return;
        current = normalizeTodo(next);
        emit();
      } catch { /* keep the list already shown */ }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
}

const css = `
[data-minecodex-todo]{all:initial;box-sizing:border-box;display:flex;flex-direction:column;width:100%;max-height:100%;
  font-family:var(--mct-font);font-size:var(--mct-size);line-height:1.42;color:var(--mct-fg);
  background:var(--mct-panel);-webkit-backdrop-filter:blur(var(--mct-blur)) saturate(1.2);backdrop-filter:blur(var(--mct-blur)) saturate(1.2);
  border:1px solid color-mix(in srgb,var(--mct-fg) 14%,transparent);border-radius:var(--mct-radius);
  box-shadow:0 12px 32px rgba(0,0,0,.16);padding:.8em .85em .65em;pointer-events:auto;-webkit-app-region:no-drag;
  user-select:none;overflow:hidden;cursor:default}
[data-minecodex-todo] *{box-sizing:border-box;font:inherit;color:inherit;margin:0;padding:0;letter-spacing:normal}
[data-minecodex-todo] button{background:none;border:0;cursor:pointer;display:grid;place-items:center;border-radius:.4em}
[data-minecodex-todo] :focus-visible{outline:2px solid var(--mct-accent);outline-offset:1px}
[data-minecodex-todo] svg{width:1em;height:1em;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
[data-minecodex-todo] .mct-head{display:flex;align-items:center;gap:.5em;margin-bottom:.4em}
[data-minecodex-todo] .mct-title{flex:1;min-width:0;font-weight:700;font-size:1.08em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
[data-minecodex-todo] .mct-count{font-size:.8em;opacity:.68;white-space:nowrap}
[data-minecodex-todo] .mct-fold{width:1.7em;height:1.7em;opacity:.7;flex:none}
[data-minecodex-todo] .mct-fold:hover{opacity:1;background:color-mix(in srgb,var(--mct-fg) 10%,transparent)}
[data-minecodex-todo] .mct-fold svg{transition:transform .2s}
[data-minecodex-todo][data-collapsed] .mct-fold svg{transform:rotate(-90deg)}
[data-minecodex-todo][data-collapsed] .mct-body{display:none}
[data-minecodex-todo][data-collapsed] .mct-head{margin:0}
[data-minecodex-todo] .mct-body{display:flex;flex-direction:column;min-height:0;flex:1 1 auto}
[data-minecodex-todo] .mct-list{list-style:none;overflow:auto;min-height:0;flex:0 1 auto;margin:0 -.3em;padding:0 .3em;scrollbar-width:thin}
[data-minecodex-todo] .mct-item{display:flex;align-items:flex-start;gap:.45em;padding:.3em .25em;border-radius:.45em}
[data-minecodex-todo] .mct-item:hover{background:color-mix(in srgb,var(--mct-fg) 7%,transparent)}
[data-minecodex-todo] .mct-item.mct-drag{background:color-mix(in srgb,var(--mct-accent) 18%,transparent)}
[data-minecodex-todo] .mct-grip{flex:none;width:.6em;align-self:stretch;opacity:0;cursor:grab;touch-action:none;
  background:radial-gradient(circle,currentColor 1.2px,transparent 1.6px) 0 .35em/.3em .3em}
[data-minecodex-todo] .mct-item:hover .mct-grip{opacity:.4}
[data-minecodex-todo] .mct-check{flex:none;width:1.15em;height:1.15em;margin-top:.14em;border-radius:.3em;
  border:1.6px solid color-mix(in srgb,var(--mct-fg) 55%,transparent);transition:background .15s,border-color .15s}
[data-minecodex-todo] .mct-check svg{width:.78em;height:.78em;stroke:var(--mct-on);stroke-width:3.2;opacity:0;transition:opacity .15s}
[data-minecodex-todo] .mct-item[data-done] .mct-check{background:var(--mct-accent);border-color:var(--mct-accent)}
[data-minecodex-todo] .mct-item[data-done] .mct-check svg{opacity:1}
[data-minecodex-todo] .mct-text{flex:1;min-width:0;overflow-wrap:anywhere;cursor:text;user-select:text}
[data-minecodex-todo] .mct-text span{background:linear-gradient(var(--mct-accent),var(--mct-accent)) 0 58%/0 1.6px no-repeat;transition:background-size .25s,opacity .25s}
[data-minecodex-todo] .mct-item[data-done] .mct-text{opacity:.55}
[data-minecodex-todo] .mct-item[data-done] .mct-text span{background-size:100% 1.6px}
[data-minecodex-todo] input{flex:1;min-width:0;border:0;outline:none;background:transparent;user-select:text;cursor:text}
[data-minecodex-todo] input::placeholder{color:inherit;opacity:.5}
[data-minecodex-todo] .mct-edit{border-bottom:1.5px solid var(--mct-accent)}
[data-minecodex-todo] .mct-del{flex:none;width:1.45em;height:1.45em;opacity:0}
[data-minecodex-todo] .mct-item:hover .mct-del,[data-minecodex-todo] .mct-del:focus-visible{opacity:.55}
[data-minecodex-todo] .mct-del:hover{opacity:1;background:color-mix(in srgb,var(--mct-fg) 12%,transparent)}
[data-minecodex-todo] .mct-empty{opacity:.6;font-size:.9em;padding:.3em .25em}
[data-minecodex-todo] .mct-add{display:flex;align-items:center;gap:.45em;margin-top:.45em;padding:.42em .6em;border-radius:.6em;
  background:color-mix(in srgb,var(--mct-fg) 8%,transparent)}
[data-minecodex-todo] .mct-add:focus-within{box-shadow:0 0 0 1.5px var(--mct-accent)}
[data-minecodex-todo] .mct-add svg{color:var(--mct-accent);flex:none}
[data-minecodex-todo] .mct-foot{display:flex;justify-content:flex-end;gap:.6em;margin-top:.35em}
[data-minecodex-todo] .mct-foot[hidden]{display:none}
[data-minecodex-todo] .mct-clear{font-size:.8em;opacity:.65;padding:.1em .3em}
[data-minecodex-todo] .mct-clear:hover{opacity:1;text-decoration:underline}
[data-minecodex-todo] .mct-clear[hidden]{display:none}
[data-minecodex-todo] .mct-clear[data-armed]{opacity:1;color:#ff8a8a;font-weight:600}
@media (prefers-reduced-motion:reduce){[data-minecodex-todo] *{transition:none!important}}
`;

const icons = { check: 'M5 12.5l4.5 4.5L19 7', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', fold: 'M6 9l6 6 6-6' };
const svgNamespace = 'http://www.w3.org/2000/svg';

function hexToRgb(value) {
  let hex = String(value || '').replace('#', '');
  if (hex.length === 3 || hex.length === 4) hex = [...hex.slice(0, 3)].map(c => c + c).join('');
  const n = parseInt(hex.slice(0, 6), 16);
  return Number.isFinite(n) ? [n >> 16 & 255, n >> 8 & 255, n & 255] : [14, 26, 46];
}
// Dark ink on light accents, white on dark ones.
function onAccent(value) {
  const [r, g, b] = hexToRgb(value);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165 ? '#1b1b1f' : '#ffffff';
}

// props: title, font (css family), size, color, color2 (accent), glass, panel, blur, radius.
export function createTodoCard(doc, props, store, { fonts = {} } = {}) {
  const view = doc.defaultView;
  const interactive = Boolean(store?.canSave);
  const el = (tag, attributes = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (value === false || value == null) continue;
      if (key === 'class') node.className = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children);
    return node;
  };
  // Built node by node: the page may enforce Trusted Types for HTML strings.
  const svg = name => {
    const icon = doc.createElementNS(svgNamespace, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', icons[name]);
    icon.append(path);
    return icon;
  };
  const [r, g, b] = hexToRgb(props.panel);
  const card = el('section', { 'data-minecodex-todo': '', role: 'region', 'aria-label': props.title });
  for (const [key, value] of Object.entries({
    '--mct-font': fonts[props.font] ?? fonts.sans ?? 'system-ui, sans-serif', '--mct-size': `${props.size}px`,
    '--mct-fg': props.color, '--mct-accent': props.color2, '--mct-on': onAccent(props.color2),
    '--mct-panel': `rgba(${r}, ${g}, ${b}, ${props.glass})`, '--mct-blur': `${props.blur ?? 18}px`, '--mct-radius': `${props.radius ?? 14}px`,
  })) card.style.setProperty(key, value);
  if (!interactive) card.style.pointerEvents = 'none';
  const sheet = el('style');
  sheet.textContent = css;
  const title = el('span', { class: 'mct-title' }, props.title);
  const count = el('span', { class: 'mct-count', 'aria-live': 'polite' });
  const fold = el('button', { class: 'mct-fold', type: 'button' }, svg('fold'));
  const list = el('ul', { class: 'mct-list' });
  const empty = el('p', { class: 'mct-empty' }, '还没有任务，在下面写一条吧');
  const input = el('input', { class: 'mct-input', type: 'text', maxlength: String(MAX_TODO_TEXT),
    placeholder: '回车添加任务', 'aria-label': '添加任务', disabled: !interactive });
  const add = el('form', { class: 'mct-add' }, svg('plus'), input);
  const clear = el('button', { class: 'mct-clear', type: 'button' }, '清除已完成');
  // 2026-11-18: start a clean page. The first click asks, a second one within 3 s clears, and 5 s of undo follow.
  const clearAll = el('button', { class: 'mct-clear', type: 'button', 'data-clear-all': '' }, '清空全部');
  const foot = el('div', { class: 'mct-foot' }, clear, clearAll);
  let clearStep = null; // { kind: 'armed' | 'undo', timer, items? }
  const resetClear = () => { if (clearStep) clearTimeout(clearStep.timer); clearStep = null; render(); };
  card.append(sheet, el('header', { class: 'mct-head' }, title, count, fold), el('div', { class: 'mct-body' }, list, empty, add, foot));

  let editing = null; // { id, field }
  let stale = false;
  const update = change => { if (interactive) store.update(change); };

  function commitEdit(save) {
    if (!editing) return;
    const { id, field } = editing;
    editing = null;
    const text = todoText(field.value);
    if (save) update(state => {
      const index = state.items.findIndex(item => item.id === id);
      if (index < 0) return;
      if (text) state.items[index].text = text;
      else state.items.splice(index, 1);
    });
    if (stale || !save) render();
  }

  function startEdit(item, row, textNode) {
    if (!interactive || editing) return;
    const field = el('input', { class: 'mct-edit', type: 'text', maxlength: String(MAX_TODO_TEXT), 'aria-label': '修改任务' });
    field.value = item.text;
    editing = { id: item.id, field };
    textNode.replaceWith(field);
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); commitEdit(true); }
      else if (event.key === 'Escape') { event.preventDefault(); commitEdit(false); }
    });
    field.addEventListener('blur', () => commitEdit(true));
  }

  function row(item) {
    const check = el('button', { class: 'mct-check', type: 'button', role: 'checkbox', 'aria-checked': String(item.done),
      'aria-label': `完成：${item.text}`, disabled: !interactive }, svg('check'));
    const text = el('div', { class: 'mct-text', title: interactive ? '点一下修改' : null }, el('span', {}, item.text));
    const del = el('button', { class: 'mct-del', type: 'button', 'aria-label': `删除：${item.text}`, title: '删除', disabled: !interactive }, svg('x'));
    const grip = el('span', { class: 'mct-grip', title: '拖动调整顺序', 'aria-hidden': 'true' });
    const node = el('li', { class: 'mct-item', 'data-id': item.id, 'data-done': item.done }, grip, check, text, del);
    check.addEventListener('click', () => update(state => {
      const target = state.items.find(entry => entry.id === item.id);
      if (target) target.done = !target.done;
    }));
    text.addEventListener('click', () => startEdit(item, node, text));
    del.addEventListener('click', () => update(state => { state.items = state.items.filter(entry => entry.id !== item.id); }));
    grip.addEventListener('pointerdown', event => reorder(event, node));
    return node;
  }

  // Drag a task by its grip; the order is saved when the pointer is released.
  function reorder(event, node) {
    if (!interactive || event.button !== 0) return;
    event.preventDefault();
    // Listen on the document: moving the row in the DOM would drop a pointer capture on the grip.
    const pointer = event.pointerId;
    node.classList.add('mct-drag');
    const move = moveEvent => {
      if (moveEvent.pointerId !== pointer) return;
      const siblings = [...list.children].filter(child => child !== node);
      const after = siblings.find(child => {
        const box = child.getBoundingClientRect();
        return moveEvent.clientY < box.top + box.height / 2;
      });
      if (after) list.insertBefore(node, after);
      else list.append(node);
    };
    const done = upEvent => {
      if (upEvent.pointerId !== pointer) return;
      doc.removeEventListener('pointermove', move, true);
      doc.removeEventListener('pointerup', done, true);
      doc.removeEventListener('pointercancel', done, true);
      node.classList.remove('mct-drag');
      const order = [...list.children].map(child => child.dataset.id);
      update(state => {
        const byId = new Map(state.items.map(item => [item.id, item]));
        state.items = [...order.map(id => byId.get(id)).filter(Boolean), ...state.items.filter(item => !order.includes(item.id))];
      });
    };
    doc.addEventListener('pointermove', move, true);
    doc.addEventListener('pointerup', done, true);
    doc.addEventListener('pointercancel', done, true);
  }

  function render() {
    // Never rebuild under a task that is being edited; catch up when the edit ends.
    if (editing) { stale = true; return; }
    stale = false;
    const state = store?.state ?? normalizeTodo(null);
    const left = state.items.filter(item => !item.done).length;
    const finished = state.items.length - left;
    count.textContent = !state.items.length ? '' : left ? `还剩 ${left} 项` : '全部完成';
    list.replaceChildren(...state.items.map(row));
    list.hidden = !state.items.length;
    empty.hidden = Boolean(state.items.length);
    foot.hidden = !state.items.length && clearStep?.kind !== 'undo';
    clear.hidden = !finished;
    clear.textContent = `清除已完成（${finished}）`;
    if (clearStep?.kind === 'armed') { clearAll.textContent = `确认清空全部 ${state.items.length} 项？`; clearAll.setAttribute('data-armed', ''); }
    else { clearAll.textContent = clearStep?.kind === 'undo' ? '已清空 · 撤销' : '清空全部'; clearAll.removeAttribute('data-armed'); }
    const full = state.items.length >= MAX_TODO_ITEMS;
    input.placeholder = full ? '待办已满' : '回车添加任务';
    input.title = full ? `已达 ${MAX_TODO_ITEMS} 条，请先移除不需要的任务` : '输入任务，按回车保存';
    if (state.collapsed) card.setAttribute('data-collapsed', '');
    else card.removeAttribute('data-collapsed');
    fold.setAttribute('aria-expanded', String(!state.collapsed));
    fold.setAttribute('aria-label', state.collapsed ? '展开待办' : '收起待办');
  }

  add.addEventListener('submit', event => {
    event.preventDefault();
    const text = todoText(input.value);
    if (!text || (store?.state.items.length ?? 0) >= MAX_TODO_ITEMS) return;
    input.value = '';
    update(state => {
      state.items.push({ id: newTodoId(new Set(state.items.map(item => item.id))), text, done: false });
    });
    list.scrollTop = list.scrollHeight;
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') input.value = '';
  });
  clear.addEventListener('click', () => update(state => { state.items = state.items.filter(item => !item.done); }));
  clearAll.addEventListener('click', () => {
    if (!interactive) return;
    if (clearStep?.kind === 'undo') {
      const items = clearStep.items; resetClear();
      update(state => { state.items = items.slice(0, MAX_TODO_ITEMS); });
      return;
    }
    if (clearStep?.kind !== 'armed') {
      if (clearStep) clearTimeout(clearStep.timer);
      clearStep = { kind: 'armed', timer: setTimeout(resetClear, 3000) }; render(); return;
    }
    const items = (store?.state.items ?? []).map(item => ({ ...item }));
    clearTimeout(clearStep.timer);
    clearStep = { kind: 'undo', items, timer: setTimeout(resetClear, 5000) };
    update(state => { state.items = []; });
    render();
  });
  fold.addEventListener('click', () => update(state => { state.collapsed = !state.collapsed; }));
  const keep = event => event.stopPropagation();
  const kept = ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut', 'wheel'];
  for (const type of kept) card.addEventListener(type, keep);

  const unsubscribe = store?.subscribe(render) ?? (() => {});
  const refresh = () => { if (!doc.hidden) void store?.refresh(); };
  if (interactive) {
    doc.addEventListener('visibilitychange', refresh);
    view?.addEventListener('focus', refresh);
  }
  render();
  return Object.freeze({
    node: card,
    dispose() {
      unsubscribe();
      if (clearStep) clearTimeout(clearStep.timer);
      doc.removeEventListener('visibilitychange', refresh);
      view?.removeEventListener('focus', refresh);
      for (const type of kept) card.removeEventListener(type, keep);
    },
  });
}
