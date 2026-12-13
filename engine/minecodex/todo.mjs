// The to-do list shown by a work's 待办清单 layer. Shared by the Codex page and the host,
// so both sides accept exactly the same shape: { v: 1, items: [{ id, text, done }], collapsed }.
export const MAX_TODO_ITEMS = 50;
export const MAX_TODO_TEXT = 200;
export const MAX_TODO_JSON = 32 * 1024;

const itemId = /^[a-z0-9]{1,16}$/i;
const unsafe = /[\u0000-\u001F\u007F‪-‮⁦-⁩]/g;

export function todoText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(unsafe, ' ').trim().slice(0, MAX_TODO_TEXT).toWellFormed();
}

export function newTodoId(taken = new Set()) {
  let id;
  do id = `t${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 8)}`;
  while (taken.has(id));
  return id;
}

export function normalizeTodo(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const items = [];
  const seen = new Set();
  for (const item of Array.isArray(source.items) ? source.items.slice(0, MAX_TODO_ITEMS) : []) {
    if (!item || typeof item !== 'object') continue;
    const text = todoText(item.text);
    if (!text) continue;
    const id = typeof item.id === 'string' && itemId.test(item.id) && !seen.has(item.id) ? item.id : newTodoId(seen);
    seen.add(id);
    items.push({ id, text, done: item.done === true });
  }
  return { v: 1, items, collapsed: source.collapsed === true };
}
