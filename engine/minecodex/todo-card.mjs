import { MAX_TODO_ITEMS, MAX_TODO_TEXT, newTodoId, normalizeTodo, todoText } from './todo.mjs';
import todoView from './todo-view.cjs';
import sendMarks from './send-marks.cjs';

// The list is local to this computer. The editor and share codes receive only the style.
export function createTodoStore({ state, save, load } = {}) {
  let current = normalizeTodo(state);
  let revision = 0;
  let saving = Promise.resolve();
  let unsaved = false;
  let failed = false;
  const listeners = new Set();
  function emit() {
    for (const listener of [...listeners]) {
      try { listener(current); } catch { /* one card must not break another */ }
    }
  }
  function enqueue(value) {
    unsaved = true;
    saving = saving.then(async () => {
      try { await save(value); }
      catch {
        await new Promise(resolve => setTimeout(resolve, 600));
        if (current !== value) return;
        await save(value);
      }
      if (current !== value) return;
      unsaved = false;
      if (failed) { failed = false; emit(); }
    }).catch(() => {
      if (current === value) { failed = true; emit(); }
    });
    return saving;
  }
  return Object.freeze({
    get state() { return current; },
    get canSave() { return typeof save === 'function'; },
    get saveFailed() { return failed; },
    retry() { if (save && failed) return enqueue(current); },
    update(change) {
      const draft = { ...current, items: current.items.map(item => ({ ...item })) };
      current = normalizeTodo(change(draft) ?? draft);
      revision++;
      if (save) enqueue(current);
      emit();
    },
    // A stale disk read must not replace newer edits or a failed write.
    async refresh() {
      if (!load) return;
      await saving;
      if (unsaved) return;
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

// Put back just the removed rows in their original places. Never discard or
// rewrite an item created, ticked or renamed during the undo window.
export function restoreRemoved(items, removed) {
  const restored = items.slice();
  for (const {item, index} of removed) {
    if (restored.length >= MAX_TODO_ITEMS) break;
    if (!restored.some(row => row.id === item.id)) restored.splice(index, 0, item);
  }
  return restored;
}

export function createTodoCard(doc, props, store, { fonts = {} } = {}) {
  const view = doc.defaultView;
  const interactive = Boolean(store?.canSave);
  const ui = todoView.create(doc, props, { fonts, marks: sendMarks.marks, maxText: MAX_TODO_TEXT });
  const {card, body, fold, more, list, input, submit, add, clear, clearAll, undo, feedback, el} = ui;
  const retry = el('button', {type:'button', class:'mct-retry'}, '待办未保存，点击重试');
  body.append(retry);
  if (!interactive) { card.inert = true; card.style.pointerEvents = 'none'; }
  let editing, drag, armedTimer, undoTimer;
  let removed = [];
  let menu = false;
  const rows = new Map();
  const update = change => { if (interactive) store.update(change); };
  const state = () => store?.state ?? normalizeTodo(null);
  const composing = e => e.isComposing || e.keyCode === 229;
  const resetArm = () => { view.clearTimeout(armedTimer); armedTimer = undefined; };
  function showMenu(open) {
    resetArm();
    menu = open;
    ui.sync(state(), menu, false);
  }
  function forgetUndo() {
    view.clearTimeout(undoTimer);
    removed = [];
    feedback.hidden = true;
  }
  function removeItems(matches) {
    forgetUndo();
    state().items.forEach((item, index) => { if (matches(item)) removed.push({item,index}); });
    if (!removed.length) return;
    showMenu(false);
    ui.removed.textContent = '已移除 ' + removed.length + ' 项';
    feedback.hidden = false;
    undoTimer = view.setTimeout(forgetUndo, 5000);
    update(value => { value.items = value.items.filter(item => !matches(item)); });
  }
  function syncInput() {
    const full = state().items.length >= MAX_TODO_ITEMS;
    input.placeholder = full ? '待办已满' : '添加一项待办';
    input.title = full ? '最多 ' + MAX_TODO_ITEMS + ' 项，请先移除一些待办' : '按回车添加任务';
    submit.disabled = !interactive || full || !todoText(input.value);
  }
  function finishEdit(save) {
    if (!editing) return;
    const {id, field, label} = editing;
    editing = null;
    const text = todoText(field.value);
    field.replaceWith(label);
    if (!save || !text || label.textContent === text) { render(); return; }
    update(value => {
      const item = value.items.find(row => row.id === id);
      if (item) item.text = text;
    });
  }
  function startEdit(item, label) {
    if (!interactive || editing) return;
    const field = el('input', {class:'mct-edit', type:'text', maxlength:String(MAX_TODO_TEXT), 'aria-label':'修改任务'});
    field.value = item.text;
    editing = {id:item.id, field, label};
    label.replaceWith(field);
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    field.addEventListener('keydown', event => {
      if (composing(event)) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        finishEdit(event.key === 'Enter');
        const target = list.querySelector('[data-id="' + item.id + '"] .mct-text');
        target?.focus({preventScroll:true});
      }
    });
    field.addEventListener('blur', () => finishEdit(true));
  }
  function row(item) {
    const {node, check, label, del, grip} = ui.row(item);
    check.addEventListener('click', () => {
      const restoreFocus = doc.activeElement === check && check.matches(':focus-visible');
      update(value => {
        const target = value.items.find(entry => entry.id === item.id);
        if (target) target.done = !target.done;
      });
      if (restoreFocus) list.querySelector('[data-id="' + item.id + '"] .mct-check')?.focus({preventScroll:true});
    });
    check.addEventListener('keydown', event => {
      if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      update(value => {
        const from = value.items.findIndex(entry => entry.id === item.id);
        const to = from + (event.key === 'ArrowUp' ? -1 : 1);
        if (from >= 0 && to >= 0 && to < value.items.length) value.items.splice(to, 0, ...value.items.splice(from, 1));
      });
      list.querySelector('[data-id="' + item.id + '"] .mct-check')?.focus();
    });
    label.addEventListener('click', () => startEdit(item, label));
    label.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); startEdit(item, label); }
    });
    del.addEventListener('click', () => removeItems(entry => entry.id === item.id));
    grip.addEventListener('pointerdown', event => reorder(event, node));
    return {node, check, label, del};
  }

  function reorder(event, node) {
    if (!interactive || event.button !== 0 || drag) return;
    event.preventDefault();
    finishEdit(true);
    const pointer = event.pointerId;
    const controller = new view.AbortController();
    drag = controller;
    const options = {capture:true,signal:controller.signal};
    node.classList.add('mct-drag');
    doc.addEventListener('pointermove', move => {
      if (move.pointerId !== pointer) return;
      const area = list.getBoundingClientRect();
      if (move.clientY < area.top + 12) list.scrollTop -= 12;
      if (move.clientY > area.bottom - 12) list.scrollTop += 12;
      const after = [...list.children].find(child => {
        const box = child.getBoundingClientRect();
        return child !== node && move.clientY < box.top + box.height / 2;
      });
      list.insertBefore(node, after ?? null);
    }, options);
    function end(e) {
      if (e.type !== 'blur' && e.pointerId !== pointer) return;
      controller.abort();
      drag = undefined;
      node.classList.remove('mct-drag');
      if (e.type !== 'pointerup') { render(); return; }
      const order = [...list.children].map(child => child.dataset.id);
      update(value => {
        const byId = new Map(value.items.map(item => [item.id, item]));
        value.items = [...order.map(id => byId.get(id)).filter(Boolean), ...value.items.filter(item => !order.includes(item.id))];
      });
    }
    doc.addEventListener('pointerup', end, options);
    doc.addEventListener('pointercancel', end, options);
    view.addEventListener('blur', end, options);
  }

  function render() {
    retry.hidden = !store?.saveFailed;
    if (editing || drag) return;
    const value = state();
    if (!value.items.length || value.collapsed || armedTimer !== undefined) { menu = false; resetArm(); }
    ui.sync(value, menu, armedTimer !== undefined);
    // Blur fires between pointerdown and click. Replacing every row here
    // used to swallow the first check/delete click after editing a task.
    const ids = new Set(value.items.map(item => item.id));
    for (const [id, entry] of rows) {
      if (ids.has(id)) continue;
      entry.node.remove();
      rows.delete(id);
    }
    value.items.forEach((item, index) => {
      if (!rows.has(item.id)) rows.set(item.id, row(item));
      const {node, label, check, del} = rows.get(item.id);
      if (label.textContent !== item.text) label.textContent = item.text;
      node.toggleAttribute('data-done', item.done);
      check.setAttribute('aria-checked', String(item.done));
      check.setAttribute('aria-label', '完成 ' + item.text);
      del.setAttribute('aria-label', '删除 ' + item.text);
      if (node !== list.children[index]) list.insertBefore(node, list.children[index] ?? null);
    });
    syncInput();
  }
  function addTask() {
    const text = todoText(input.value);
    if (!interactive || !text || state().items.length >= MAX_TODO_ITEMS) return;
    showMenu(false);
    input.value = '';
    update(value => { value.items.push({ id:newTodoId(new Set(value.items.map(item => item.id))), text, done:false }); });
    list.scrollTop = list.scrollHeight;
    input.focus({preventScroll:true});
  }
  add.addEventListener('submit', event => { event.preventDefault(); event.stopPropagation(); addTask(); });
  add.addEventListener('click', event => { if (!event.target.closest('button')) input.focus(); });
  input.addEventListener('input', syncInput);
  input.addEventListener('keydown', event => {
    if (composing(event)) return;
    if (event.key === 'Escape') { input.value = ''; syncInput(); }
    if (event.key === 'Enter') { event.preventDefault(); addTask(); }
  });
  more.addEventListener('click', () => showMenu(!menu));
  clear.addEventListener('click', () => removeItems(item => item.done));
  clearAll.addEventListener('click', () => {
    if (!interactive) return;
    if (armedTimer !== undefined) removeItems(() => true);
    else {
      armedTimer = view.setTimeout(() => showMenu(false), 3000);
      ui.sync(state(), true, true);
    }
  });
  undo.addEventListener('click', () => {
    const previous = removed;
    forgetUndo();
    update(value => { value.items = restoreRemoved(value.items, previous); });
  });
  retry.addEventListener('click', () => store.retry());
  fold.addEventListener('click', () => update(value => { value.collapsed = !value.collapsed; }));
  const keep = event => {
    if (event.type === 'keydown' && event.key === 'Escape' && menu) showMenu(false);
    event.stopPropagation();
  };
  const kept = ['keydown','keyup','keypress','beforeinput','input','paste','copy','cut','wheel','pointerdown','click','dblclick'];
  for (const type of kept) card.addEventListener(type, keep);
  const unsubscribe = store?.subscribe(render) ?? (() => {});
  const refresh = () => { if (!doc.hidden) void store?.refresh(); };
  const closeMenu = event => { if (menu && !card.contains(event.target)) showMenu(false); };
  if (interactive) {
    doc.addEventListener('pointerdown', closeMenu, true);
    doc.addEventListener('visibilitychange', refresh);
    view.addEventListener('focus', refresh);
  }
  render();
  return Object.freeze({
    node:card,
    dispose() {
      unsubscribe();
      editing = null;
      rows.clear();
      resetArm();
      forgetUndo();
      drag?.abort();
      doc.removeEventListener('pointerdown', closeMenu, true);
      doc.removeEventListener('visibilitychange', refresh);
      view.removeEventListener('focus', refresh);
      for (const type of kept) card.removeEventListener(type, keep);
    },
  });
}
