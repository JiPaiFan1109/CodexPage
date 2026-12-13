// Host side of the 待办清单 layer: the tasks live in <StateRoot>\minecodex\todo.json on this computer.
// They are never part of a work, a share code or a theme.
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MAX_TODO_JSON, normalizeTodo } from './todo.mjs';

export function todoPath(stateRoot) {
  return path.join(stateRoot, 'minecodex', 'todo.json');
}

// Windows reports a file that another process is replacing or scanning as busy or denied for a moment.
const TRANSIENT = new Set(['EBUSY', 'EPERM', 'EACCES']);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function retrying(action, attempts = 6) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (!TRANSIENT.has(error?.code) || attempt >= attempts) throw error;
      await pause(40 * attempt);
    }
  }
}

// A missing file reads as an empty list. A damaged or oversized file is moved aside as todo.json.bad-<time>
// before it reads as empty, so the next save cannot destroy tasks that might still be recovered by hand.
// Other errors (the file stays locked) are thrown: the card keeps the list it already shows.
export async function readTodo(stateRoot) {
  const file = todoPath(stateRoot);
  let info;
  try {
    info = await retrying(() => lstat(file));
  } catch (error) {
    if (error?.code === 'ENOENT') return normalizeTodo(null);
    throw error;
  }
  let parsed;
  try {
    if (!info.isFile() || info.size > MAX_TODO_JSON) throw new RangeError('Unusable to-do file');
    const text = await retrying(() => readFile(file, 'utf8'));
    parsed = JSON.parse(text.replace(/^﻿/, ''));
  } catch (error) {
    if (TRANSIENT.has(error?.code)) throw error;
    if (error?.code === 'ENOENT') return normalizeTodo(null);
    await retrying(() => rename(file, `${file}.bad-${Date.now()}`)).catch(() => {});
    return normalizeTodo(null);
  }
  return normalizeTodo(parsed);
}

const queues = new Map();

// Writes are serialized per state root and replace the file in one rename.
export function writeTodo(stateRoot, state) {
  const value = normalizeTodo(state);
  const file = todoPath(stateRoot);
  const previous = queues.get(file) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(value), 'utf8');
      await retrying(() => rename(temporary, file));
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw error;
    }
    return value;
  });
  queues.set(file, next);
  next.finally(() => { if (queues.get(file) === next) queues.delete(file); }).catch(() => {});
  return next;
}
