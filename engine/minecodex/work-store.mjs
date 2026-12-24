import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readdir, rename, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { MAX_WORK_JSON_BYTES, validateWork } from './schema.mjs';
import { withoutThemeParticles } from './theme-particles.mjs';

const idPattern = /^[a-f0-9]{32}$/;
const dayPattern = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const validDay = value => typeof value === 'string' && dayPattern.test(value) &&
  new Date(value).toJSON()?.slice(0, 10) === value;
const decoder = new TextDecoder('utf-8', { fatal: true });

class WorkError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function normalize(input) {
  const result = validateWork(input);
  if (!result.ok) throw new WorkError('validation-failed', result.errors[0]);
  return withoutThemeParticles(result.work);
}

function fileFor(root, id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new WorkError('invalid', '作品编号无效。');
  return join(root, `${id}.json`);
}

async function readRecord(path) {
  if (!(await lstat(path)).isFile()) throw new WorkError('validation-failed', '作品文件类型无效。');
  const handle = await open(path, constants.O_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_WORK_JSON_BYTES + 1024) {
      throw new WorkError('too-large', '作品文件超出大小限制。');
    }
    const bytes = Buffer.alloc(info.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new WorkError('io-failed', '无法完整读取作品。');
      offset += bytesRead;
    }
    let record;
    try { record = JSON.parse(decoder.decode(bytes)); }
    catch { throw new WorkError('validation-failed', '作品文件格式无效。'); }
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 1 ||
        !Number.isSafeInteger(record.createdAt) || record.createdAt < 0) {
      throw new WorkError('validation-failed', '作品记录无效。');
    }
    const work = normalize(record.work);
    // Imported works are fully editable (2026-11-16). Works once imported as "parameters only" open unlocked.
    if (record.restricted === true) {
      work.meta.license = 'remix';
      for (const layer of work.layers) layer.locked = false;
    }
    return { revision: record.revision, createdAt: record.createdAt, work };
  } finally {
    await handle.close();
  }
}

async function publish(path, record, creating = false) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(JSON.stringify(record), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (creating) await link(temporary, path);
    else {
      for (let attempt = 0; ; attempt++) {
        try { await rename(temporary, path); break; }
        catch (error) {
          if (attempt === 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
          await delay(50 * 2 ** attempt);
        }
      }
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

// The native host opens one editing worker at a time for its workspace.
export function createWorkStore(stateRoot) {
  if (typeof stateRoot !== 'string' || !isAbsolute(stateRoot)) throw new TypeError('Expected an absolute state directory');
  const root = join(stateRoot, 'minecodex', 'works');
  async function prepare() {
    for (const directory of [stateRoot, join(stateRoot, 'minecodex'), root]) {
      await mkdir(directory).catch(error => { if (error.code !== 'EEXIST') throw error; });
      if (!(await lstat(directory)).isDirectory()) throw new WorkError('io-failed', '作品目录无效。');
    }
  }
  let pending = Promise.resolve();
  const enqueue = operation => {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  };
  function update(id, revision, change) {
    return enqueue(async () => {
      if (!Number.isSafeInteger(revision) || revision < 1) throw new WorkError('invalid', '作品版本无效。');
      const path = fileFor(root, id);
      await prepare();
      const current = await readRecord(path);
      if (current.revision !== revision) throw new WorkError('conflict', '作品已更新，请重新打开。');
      const next = change(current.work);
      if (next === null) {
        await rm(path);
        await rm(`${path}.launch`, { force: true }).catch(() => {});
        await rm(join(root, `${id}.png`), { force: true }).catch(() => {});
        return;
      }
      const record = { ...current, revision: revision + 1, work: normalize(next) };
      await publish(path, record);
      return record;
    });
  }
  return {
    async list(describe) {
      return enqueue(async () => {
        await prepare();
        const results = [];
        for (const file of await readdir(root, { withFileTypes: true })) {
          const id = file.name.slice(0, -5);
          if (!file.isFile() || !file.name.endsWith('.json') || !idPattern.test(id)) continue;
          try {
            const entry = await readRecord(fileFor(root, id));
            const summary = describe ? describe(entry.work) : {};
            results.push({ id, revision: entry.revision, createdAt: entry.createdAt, name: entry.work.meta.name, ...summary });
          } catch (error) {
            const invalid = error instanceof WorkError && ['validation-failed', 'too-large'].includes(error.code);
            results.push({ id, error: invalid ? 'validation-failed' : 'io-failed' });
          }
        }
        return results.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.id.localeCompare(b.id));
      });
    },
    // Check only when opening the editor. A timed-out capture must never
    // displace a usable older image or leave an imported work blank forever.
    needsThumbnail(id) {
      return enqueue(async () => {
        const work = fileFor(root, id);
        await prepare();
        try {
          const [entry, cover] = await Promise.all([lstat(work), lstat(join(root, id + '.png'))]);
          return !cover.isFile() || !cover.size || cover.mtimeMs < entry.mtimeMs;
        } catch { return true; }
      });
    },
    async load(id) {
      return enqueue(async () => {
        const path = fileFor(root, id);
        await prepare();
        return readRecord(path);
      });
    },
    async create(input, presetId = undefined) {
      return enqueue(async () => {
        const work = normalize(input);
        await prepare();
        const id = presetId ?? randomUUID().replaceAll('-', '');
        const record = { revision: 1, createdAt: Date.now(), work };
        await publish(fileFor(root, id), record, true);
        return { id, ...record };
      });
    },
    save(id, revision, input) {
      if (input === null) return Promise.reject(new WorkError('validation-failed', '作品内容无效。'));
      return update(id, revision, () => input);
    },
    renameWork(id, revision, name) {
      if (typeof name !== 'string' || !name.trim()) return Promise.reject(new WorkError('invalid', '请输入作品名称。'));
      return update(id, revision, work => ({ ...work, meta: { ...work.meta, name: name.trim() } }));
    },
    // Author credit is chosen when a CodexPage code is made. Whoever imports a work may change all of it.
    setShareInfo(id, revision, { author } = {}) {
      if (typeof author !== 'string') return Promise.reject(new WorkError('invalid', '分享设置无效。'));
      return update(id, revision, work => ({
        ...work, meta: { ...work.meta, author: author.trim().slice(0, 40), license: 'remix' },
      }));
    },
    deleteWork(id, revision) {
      return update(id, revision, () => null);
    },
    // A work this version cannot read may still be good: a newer version can have written it.
    // Take it off the list, but keep the file. Read it again first, so that a work that is
    // readable by now, or only locked for a moment, stays where it is.
    archiveDamaged(id) {
      return enqueue(async () => {
        const path = fileFor(root, id);
        await prepare();
        try { await readRecord(path); }
        catch (error) {
          if (!(error instanceof WorkError) || !['validation-failed', 'too-large'].includes(error.code)) throw error;
          const ending = `.damaged-${Date.now()}-${randomUUID()}`;
          await rename(path, path + ending);
          const cover = join(root, `${id}.png`);
          await rename(cover, cover + ending).catch(() => {});
          return;
        }
        throw new WorkError('conflict', '作品已更新，请重新打开。');
      });
    },
    lastLaunchDay(id) {
      return enqueue(async () => {
        const path = `${fileFor(root, id)}.launch`;
        await prepare();
        try {
          if (!(await lstat(path)).isFile()) return null;
          const handle = await open(path, 'r');
          try {
            if ((await handle.stat()).size !== Buffer.byteLength('{"day":"0000-00-00"}')) return null;
            const entry = JSON.parse(await handle.readFile('utf8'));
            return validDay(entry?.day) ? entry.day : null;
          } finally { await handle.close(); }
        } catch (error) {
          if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
          throw error;
        }
      });
    },
    markLaunchDay(id, day) {
      return enqueue(async () => {
        if (!validDay(day)) throw new WorkError('invalid', '启动日期无效。');
        const path = fileFor(root, id);
        await prepare();
        if (!(await lstat(path)).isFile()) throw new WorkError('invalid', '作品文件无效。');
        await publish(`${path}.launch`, { day });
      });
    },
  };
}
