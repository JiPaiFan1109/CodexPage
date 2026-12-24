// Production selection of the MineCodex work shown in the user's Codex (TASK-112).
// The manager writes <StateRoot>\minecodex\active-work.json; the watcher only reads it.
import { lstat, open } from 'node:fs/promises';
import path from 'node:path';

const MAX_STATE_BYTES = 256;
const ID = /^[0-9a-f]{32}$/;

// Works are enabled only for the standard production layout <StateRoot>\active-theme.
export function stateRootForThemeDir(themeDir) {
  if (typeof themeDir !== 'string' || !themeDir) return null;
  const resolved = path.resolve(themeDir);
  return path.basename(resolved).toLowerCase() === 'active-theme' ? path.dirname(resolved) : null;
}

export function activeWorkPath(stateRoot) {
  return path.join(stateRoot, 'minecodex', 'active-work.json');
}

async function fileStamp(file) {
  try {
    const info = await lstat(file);
    return info.isFile() ? `${info.size}:${info.mtimeMs}` : 'not-file';
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'missing';
    throw error;
  }
}

// Cheap change detector: the selection file plus the selected work's record.
export async function readActiveWorkStamp(stateRoot, id = null) {
  const selection = await fileStamp(activeWorkPath(stateRoot));
  if (!id) return selection;
  return `${selection}|${await fileStamp(path.join(stateRoot, 'minecodex', 'works', `${id}.json`))}`;
}

// Returns { id } for a valid selection, null when nothing is selected. Malformed state throws.
export async function readActiveWork(stateRoot) {
  const file = activeWorkPath(stateRoot);
  let info;
  try { info = await lstat(file); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
  if (!info.isFile() || info.size > MAX_STATE_BYTES) throw new Error('Active work state is not a small regular file.');
  const handle = await open(file, 'r');
  let text;
  try { text = await handle.readFile('utf8'); } finally { await handle.close(); }
  const value = JSON.parse(text.replace(/^﻿/, ''));
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.v !== 1 ||
      Object.keys(value).some(key => key !== 'v' && key !== 'id') || typeof value.id !== 'string' || !ID.test(value.id)) {
    throw new Error('Active work state is invalid.');
  }
  return { id: value.id };
}

// Codex application documents only. The pet, the detached window that Codex prepares out of
// sight, the quick entry and dictation never show the main screen, like in injector.mjs.
const SMALL_WINDOW_ROUTE = /^\/(?:avatar-overlay|detached-window|spotlight|global-dictation)(?:[/?]|$)/;
export function acceptsCodexDocument(url) {
  const page = url instanceof URL ? url : new URL(url);
  const initialRoute = page.searchParams.get('initialRoute') || '';
  return page.protocol === 'app:' && (page.host === 'codex' || page.host === '-') &&
    !page.username && !page.password &&
    !page.pathname.endsWith('/avatar-overlay-composition-surface.html') &&
    !SMALL_WINDOW_ROUTE.test(initialRoute);
}
