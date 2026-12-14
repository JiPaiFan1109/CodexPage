// Host side of the 待办清单 layer: the tasks live in <StateRoot>\minecodex\todo.json on this computer.
// They are never part of a work, a share code or a theme.
import { readStateFile, updateStateFile } from './state-file.mjs';
import path from 'node:path';
import { MAX_TODO_JSON, normalizeTodo } from './todo.mjs';

export function todoPath(stateRoot) {
  return path.join(stateRoot, 'minecodex', 'todo.json');
}

export async function readTodo(stateRoot) {
  const value = await readStateFile(todoPath(stateRoot), MAX_TODO_JSON, { archive: 'bad' });
  return normalizeTodo(value);
}

export function writeTodo(stateRoot, state) {
  const value = normalizeTodo(state);
  return updateStateFile(todoPath(stateRoot), () => value);
}
