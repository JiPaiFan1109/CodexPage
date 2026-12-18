// Local JSON state shared by the MineCodex host processes. No renderer dependency.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const queues = new Map();
const busy = new Set(['EBUSY', 'EPERM', 'EACCES']);

// Windows can briefly block access after a file is scanned or replaced.
async function retry(operation) {
  for (let attempt = 1; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= 6 || !busy.has(error?.code)) throw error;
      await wait(40 * attempt);
    }
  }
}

// Only a missing file or a successfully archived, invalid document reads as empty.
// A sharing violation must never turn an existing list into an empty one.
export async function readStateFile(file, maxBytes, { valid, archive } = {}) {
  let text;
  try {
    const info = await retry(() => fs.lstat(file));
    if (!info.isFile()) throw new Error('Expected a local state file');
    if (info.size <= maxBytes) text = await retry(() => fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  if (text !== undefined) {
    try {
      const value = JSON.parse(text.replace(/^\uFEFF/, ''));
      if (!valid || valid(value)) return value;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  if (archive) {
    const backup = `${file}.${archive}-${Date.now()}-${randomUUID()}`;
    await retry(() => fs.rename(file, backup));
  }
  return null;
}

async function replace(file, value) {
  const content = JSON.stringify(value);
  await retry(() => fs.mkdir(path.dirname(file), { recursive: true }));
  const temporary = `${file}.${randomUUID()}.tmp`;
  const handle = await retry(() => fs.open(temporary, 'wx', 0o600));
  try {
    try {
      await handle.writeFile(content, 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    await retry(() => fs.rename(temporary, file));
  } catch (error) {
    await retry(() => fs.unlink(temporary)).catch(() => {});
    throw error;
  }
}

// Serialize the entire read-modify-write operation for each file in this process.
export function updateStateFile(file, change) {
  const resolved = path.resolve(file);
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    const value = await change();
    await replace(resolved, value);
    return value;
  });
  queues.set(key, next);
  const release = () => { if (queues.get(key) === next) queues.delete(key); };
  next.then(release, release);
  return next;
}
