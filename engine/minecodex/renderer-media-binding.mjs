import { randomUUID } from 'node:crypto';
import { MAX_TODO_JSON, normalizeTodo } from './todo.mjs';

// Serialized into the dedicated world. The binding only accepts string messages.
function createBrowserMediaReader(send) {
  let sequence = 0;
  const pending = new Map();
  function request(op, id, data) {
    const ticket = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(ticket);
        reject(new Error('Runtime media request timed out'));
      }, 15000);
      pending.set(ticket, (ok, value) => {
        clearTimeout(timer);
        if (ok) resolve(value);
        else reject(new Error('Runtime media request failed'));
      });
      send(JSON.stringify(data === undefined ? { ticket, op, id } : { ticket, op, id, data }));
    });
  }
  return {
    reply(ticket, ok, value) {
      const callback = pending.get(ticket);
      pending.delete(ticket);
      callback?.(ok, value);
    },
    dispose() {
      for (const callback of pending.values()) callback(false, null);
      pending.clear();
    },
    async open(id) {
      const metadata = await request('open', id);
      return metadata && { ...metadata, next: () => request('next', id), close: () => request('close', id) };
    },
    markPlayed(day) { return request('played', day); },
    loadTodo() { return request('todoLoad', ''); },
    saveTodo(state) { return request('todoSave', '', state); },
  };
}

// loadTodo/saveTodo serve the 待办清单 card; the host keeps the tasks in a file of its own.
export async function attachRendererMediaBinding(session, { contextId, worldName, openAsset, markPlayed, loadTodo, saveTodo }) {
  const suffix = randomUUID().replaceAll('-', '');
  const name = `minecodexAsset_${suffix}`;
  const client = `minecodexMedia_${suffix}`;
  let reader;
  let disposed = false;
  let busy = false;
  let recording = false;
  let todoQueue = Promise.resolve();
  let chunks = 0;
  let closed = 0;
  function closeReader() {
    if (!reader) return;
    reader.value.close();
    reader = undefined;
    closed++;
  }
  async function reply(ticket, ok, value) {
    if (disposed) return;
    const args = JSON.stringify([ticket, ok, value]);
    const response = await session.send('Runtime.evaluate', { contextId, expression: `globalThis.${client}?.reply(...${args})` });
    if (response.exceptionDetails) throw new Error('Renderer media reply failed');
  }
  async function called(event) {
    if (disposed || event.name !== name || event.executionContextId !== contextId || event.payload.length > MAX_TODO_JSON + 128) return;
    let message;
    try { message = JSON.parse(event.payload); } catch { return; }
    if (!Number.isSafeInteger(message?.ticket) || typeof message.id !== 'string') return;
    if (message.op === 'todoLoad' || message.op === 'todoSave') {
      const save = message.op === 'todoSave';
      const handler = save ? saveTodo : loadTodo;
      // Saves and loads run in order, so a load never returns a list older than an earlier save.
      const run = todoQueue.then(async () => {
        if (!handler || (save && JSON.stringify(message.data ?? null).length > MAX_TODO_JSON)) return [false, null];
        try {
          const value = await handler(save ? normalizeTodo(message.data) : undefined);
          return [true, normalizeTodo(value)];
        } catch { return [false, null]; }
      });
      todoQueue = run.catch(() => {});
      const [ok, value] = await run;
      await reply(message.ticket, ok, value);
      return;
    }
    if (event.payload.length > 256) return;
    const isPlayed = message.op === 'played';
    if (isPlayed ? !/^\d{4}-\d{2}-\d{2}$/.test(message.id) :
      !/^a[A-Za-z0-9]{1,16}$/.test(message.id) || !['open', 'next', 'close'].includes(message.op)) return;
    if (isPlayed) {
      if (!markPlayed || recording) { await reply(message.ticket, false, null); return; }
      recording = true;
      let ok = false;
      try {
        await markPlayed(message.id);
        ok = true;
      } catch { /* Send a generic failure without exposing host paths. */ }
      finally { recording = false; }
      await reply(message.ticket, ok, null);
      return;
    }
    if (busy) { await reply(message.ticket, false, null); return; }
    busy = true;
    let value = null;
    let ok = false;
    try {
      if (message.op === 'open') {
        if (reader) throw new Error('A media reader is already open');
        const opened = await openAsset(message.id);
        if (disposed) { opened?.close(); return; }
        if (opened) {
          reader = { id: message.id, value: opened };
          value = { type: opened.type, size: opened.size };
        }
      } else if (reader?.id !== message.id) throw new Error('Unknown media reader');
      else if (message.op === 'close') closeReader();
      else {
        value = reader.value.next();
        chunks++;
      }
      ok = true;
    } catch { /* Send a generic failure without exposing host paths. */ }
    finally { busy = false; }
    try { await reply(message.ticket, ok, value); }
    catch { closeReader(); }
  }
  // A page that was stuck for a while can miss one answer. It gives up on that request
  // by itself, and the way to the task file must stay open for the next one.
  const onCall = event => { void called(event).catch(() => {}); };
  const onDestroyed = event => { if (event.executionContextId === contextId) detach(); };
  function detach() {
    if (disposed) return;
    disposed = true;
    closeReader();
    session.off('Runtime.bindingCalled', onCall);
    session.off('Runtime.executionContextDestroyed', onDestroyed);
    session.off('Runtime.executionContextsCleared', detach);
    session.off('Disconnected', detach);
  }
  async function dispose() {
    detach();
    await Promise.allSettled([
      session.send('Runtime.removeBinding', { name }),
      session.send('Runtime.evaluate', { contextId,
        expression: `globalThis.${client}?.dispose(); delete globalThis.${client}; delete globalThis.${name}` }),
    ]);
  }
  session.on('Runtime.bindingCalled', onCall);
  session.on('Runtime.executionContextDestroyed', onDestroyed);
  session.on('Runtime.executionContextsCleared', detach);
  session.on('Disconnected', detach);
  try {
    await session.send('Runtime.addBinding', { name, executionContextName: worldName });
    const setup = await session.send('Runtime.evaluate', { contextId,
      expression: `globalThis.${client}=(${createBrowserMediaReader})(globalThis.${name})` });
    if (setup.exceptionDetails || disposed) throw new Error('Could not initialize the renderer media binding');
    return Object.freeze({ openExpression: `globalThis.${client}.open`, dispose,
      markExpression: `globalThis.${client}.markPlayed`,
      todoLoadExpression: `globalThis.${client}.loadTodo`, todoSaveExpression: `globalThis.${client}.saveTodo`,
      stats: () => ({ chunks, closed, open: Boolean(reader) }) });
  } catch (error) {
    await dispose();
    throw error;
  }
}
