import { createWorkStore } from './work-store.mjs';
import { createEditorSession, backgroundLane } from './editor-session.mjs';
import { companionNames, importCompanion, listCompanions } from './companion-library.mjs';
import { createAssetStore } from './asset-store.mjs';
import { decodeWork } from './share-code.mjs';
import { clearCloudKey, cloudShareSize, createCloudClient, downloadWork, isCloudCode, readCloudConfig, rememberCloudShare,
  saveCloudKey, uploadWork } from './cloud-share.mjs';
import { validateWork } from './schema.mjs';
import { cardForWork, installPreset, libraryRows, presetAssetNames, removePresetIndex } from './preset-library.mjs';
import { loadEditorCatalog, readReferences, SOURCE_THEMES } from './theme-catalog.mjs';
import { join } from 'node:path';

// Private stdio channel to the native host. Files and paths do not come from WebView messages.
const [root, selected, fixture] = process.argv.slice(2);
const store = createWorkStore(root);
const assets = createAssetStore(root);
void assets.removeUnfinished();
// Only a standalone full-catalog test imports the raw source archives. Prepare
// those fixtures before the host starts its normal editor.ready round trip.
const fixtureCatalog = fixture === '--fixture-source-themes'
  ? await loadEditorCatalog(root, assets, SOURCE_THEMES) : null;
let appearance = { theme: 'day', reducedMotion: false };
let session;
let libraryItems = [];
const pageSize = 24;
const cancelled = () => {
  throw Object.assign(new Error('已取消选择素材。'), { code: 'cancelled' });
};

const adoptionError = message => Object.assign(new Error(message), { code: 'adoption-error' });

// The author credit is saved with the work whenever a code is made.
async function loadForSharing(command) {
  let { work, revision } = await store.load(command.id);
  if (command.author !== undefined) {
    try { ({ work } = await store.setShareInfo(command.id, revision, { author: command.author })); }
    catch (error) {
      throw adoptionError(error.code === 'conflict' ? '作品刚刚有更新，请重新生成。' : '分享设置无效。');
    }
  }
  return work;
}

// emit sends progress lines ({"progress":…}) ahead of the reply for cloud uploads and downloads.
async function dispatch(command, emit = () => {}) {
  switch (command.kind) {
    case 'list':
    case 'works.library': {
      const refs = await readReferences();
      const rows = await store.list(work => ({
        ...cardForWork(work, refs),
        bytes: work.assets.reduce((sum, asset) => sum + asset.size, 0),
      }));
      return command.kind === 'list' ? rows : libraryRows(rows, refs.entries ?? []);
    }
    case 'theme.install': {
      const { entries = [] } = await readReferences();
      const { id, name } = await installPreset({ root, key: command.key, entries, assets, store, onProgress: emit });
      return { id, name };
    }
    case 'create': return store.create(command.work);
    // Only the native manager supplies these commands. WebView messages continue
    // through the editor session's ID-based library interface.
    case 'duplicate': {
      const { work } = await store.load(command.id);
      const copy = { ...work, meta: { ...work.meta, name: work.meta.name.slice(0, 55) + ' 副本' } };
      const { id } = await store.create(copy);
      return { id };
    }
    case 'create-from-media': {
      if (!['image', 'video'].includes(command.mediaKind) || typeof command.path !== 'string' ||
          !/^[0-9a-f]{64}$/.test(command.sha256)) throw adoptionError('请检查原始媒体文件。');
      const media = await assets.importFile(command.path, [command.mediaKind], command.sha256);
      const { id } = await store.create({
        v: 1, meta: { name: command.name }, theme: {}, assets: [media],
        layers: [{ id: 'bg1', type: 'media', part: 'bg', name: '背景', region: 'full',
          scenes: ['home', 'chat'], props: { asset: media.id, fit: 'cover' } }],
      });
      return { id };
    }
    case 'adopt': {
      let work, todoAdjusted;
      let files = 0;
      if (isCloudCode(command.code)) {
        // Cloud codes bring the pictures and videos along; each file is checked before it is kept.
        const config = await readCloudConfig(root);
        const downloaded = await downloadWork({ client: createCloudClient({ urls: config.urls }), code: command.code,
          store: assets, onProgress: emit });
        const result = validateWork(downloaded.work);
        if (!result.ok) throw adoptionError('这个 CodexPage 码里的作品无效。');
        work = result.work;
        todoAdjusted = result.todoAdjusted;
        files = downloaded.files;
      } else {
        // Long MC1 codes made by earlier versions still import; new codes are always cloud codes.
        const result = decodeWork(command.code);
        if (!result.ok) throw adoptionError('CodexPage 码无效。');
        work = result.work;
        todoAdjusted = result.todoAdjusted;
      }
      // Whoever imports a work may change every part of it.
      work.meta.remixOf = { name: work.meta.name, author: work.meta.author };
      work.meta.license = 'remix';
      for (const layer of work.layers) layer.locked = false;
      const created = await store.create(work);
      return { ...created, files, ...(todoAdjusted && { todoAdjusted }) };
    }
    case 'share-info': {
      const { work } = await store.load(command.id);
      const config = await readCloudConfig(root);
      const size = await cloudShareSize(work, assets);
      return {
        author: work.meta.author ?? '', missingAssets: size.missing,
        cloud: { available: config.available, hasKey: Boolean(config.key), bytes: size.bytes, files: size.count },
      };
    }
    case 'share-cloud': {
      const work = await loadForSharing(command);
      const config = await readCloudConfig(root);
      const typed = typeof command.key === 'string' && command.key.trim() ? command.key.trim() : '';
      const client = createCloudClient({ urls: config.urls, key: typed || config.key });
      const publicNames = await presetAssetNames(root, (await readReferences()).entries ?? [], assets);
      let result;
      try { result = await uploadWork({ client, work, store: assets, publicNames, fileNames: await companionNames(root), onProgress: emit,
        onCreated: entry => rememberCloudShare(root, { ...entry, workId: command.id, name: work.meta.name, at: Date.now() }) }); }
      catch (error) {
        // A saved key that the service refuses is forgotten, so the next share asks for a new one.
        if (error.reason === 'key' && !typed && config.key) await clearCloudKey(root).catch(() => {});
        throw error;
      }
      if (typed) await saveCloudKey(root, typed);
      return { code: result.code, bytes: result.bytes, files: result.files };
    }
    case 'rename': return store.renameWork(command.id, command.revision, command.name);
    case 'launch.load': {
      const { work } = await store.load(command.id);
      return { work, lastDay: await store.lastLaunchDay(command.id) };
    }
    case 'launch.played':
      await store.markLaunchDay(command.id, command.day);
      return null;
    case 'delete':
      await store.deleteWork(command.id, command.revision);
      await removePresetIndex(root, command.id, (await readReferences()).entries ?? []);
      await assets.removeUnused(store).catch(() => {});
      return null;
    case 'archive-damaged':
      await store.archiveDamaged(command.id);
      return null;
    case 'fixture.bump':
      return store.renameWork(selected, command.revision, command.name);
    case 'appearance':
      appearance = { theme: command.theme === 'night' ? 'night' : 'day', reducedMotion: command.reducedMotion === true, palette: command.palette };
      return appearance;
    case 'library.items':
      libraryItems = command.items.filter(item => typeof item.path === 'string' &&
        typeof item.id === 'string' && /^[a-z0-9-]{1,64}$/.test(item.id) &&
        (item.kind === 'image' || item.kind === 'video'));
      return null;
    case 'web':
      if (!session) session = createEditorSession({
        store, workId: selected, managerApplies: command.managerApplies === true, getAppearance: () => appearance,
        library: {
          list(kind, page) {
            const filtered = libraryItems.filter(item => !kind || item.kind === kind);
            const offset = page * pageSize;
            const items = filtered.slice(offset, offset + pageSize).map(({ id, name, kind, size }) => ({ id, name, kind, size }));
            return { items, page, hasMore: offset + pageSize < filtered.length };
          },
          use(id) {
            const item = libraryItems.find(entry => entry.id === id);
            return item ? assets.importFile(item.path, [item.kind]) : cancelled();
          },
        },
        importAsset: (kinds, file) => file ? assets.importFile(file, kinds) : cancelled(),
        resolveAssets: async ids => { await assets.keep(ids); return assets.resolve(ids); },
        importCompanion: path => importCompanion(root, assets, path),
        getCatalog: async () => {
          const [catalog, companions] = await Promise.all([
            fixtureCatalog ?? loadEditorCatalog(root, assets),
            listCompanions(root, assets, store).catch(() => [])
          ]);
          return { ...catalog, companions };
        },
        getPreset: async (key, onProgress) => installPreset({ root, key, assets, store, entries: (await readReferences()).entries ?? [], onProgress }),
        // Standalone and legacy hosts do not handle an activation request.
        applyWork: async id => {
          if (!/^[a-f0-9]{32}$/.test(id)) return;
          const { writeFile, rename, mkdir } = await import('node:fs/promises');
          const directory = join(root, 'minecodex'), file = join(directory, 'active-work.json'), temporary = `${file}.${process.pid}.tmp`;
          await mkdir(directory, { recursive: true });
          await writeFile(temporary, JSON.stringify({ v: 1, id }));
          await rename(temporary, file);
        },
      });
      // Older hosts expect one reply per web command. Only the new host opts
      // into intermediate, request-scoped events. Bound queued writes on fast downloads.
      let lastPercent = -1, lastAt = 0;
      const report = (id, { done, total }) => {
        if (!Number.isFinite(done) || !Number.isFinite(total) || done < 0 || total <= 0) return;
        const percent = Math.min(99, Math.floor(100 * done / total));
        const now = Date.now();
        if (percent <= lastPercent || (percent < 99 && now - lastAt < 80)) return;
        lastPercent = percent;
        lastAt = now;
        emit({ id, percent });
      };
      return session.receive(command.source, command.message, command.selectedFile, command.reportProgress === true ? report : undefined);
    default: return null;
  }
}

async function replyTo(command) {
  let reply;
  try {
    const data = await dispatch(command, progress => process.stdout.write(JSON.stringify({ progress }) + '\n'));
    if (command.kind === 'web' && data) {
      const thumbnail = data.ok && Number.isSafeInteger(data.payload?.top) ? data.payload : undefined;
      reply = { ok: true, post: JSON.stringify(data), closed: data.payload?.closed === true, thumbnail };
      if (reply.closed) reply.applyWorkId = data.payload.applyWorkId;
    } else reply = { ok: true, data };
  } catch (error) {
    // Earlier unfinished imports may be what fills the disk.
    if (command?.kind === 'adopt') await assets.removeUnused(store).catch(() => {});
    // Only these messages were written for the user. The host shows them as they are.
    const userMessage = error.code === 'adoption-error';
    reply = { ok: false, error: userMessage ? error.message : '无法处理编辑器请求。', ...(userMessage && { userMessage }) };
    if (error.code === 'ENOSPC' || error.code === 'EDQUOT' || error.reason === 'disk-full') reply.errorCode = 'disk-full';
    if (command?.kind === 'create-from-media' && error.code === 'too-large') reply.errorCode = 'media-too-large';
  }
  process.stdout.write(JSON.stringify(reply) + '\n');
}

const downloading = new Set();
let line = '';
let discarded = false;
process.stdin.setEncoding('utf8');
// .NET Framework hosts write a UTF-8 BOM to redirected stdin when the console code page is UTF-8.
let streamStart = true;
for await (let chunk of process.stdin) {
  if (streamStart && chunk.length) {
    if (chunk.charCodeAt(0) === 0xfeff) chunk = chunk.slice(1);
    streamStart = false;
  }
  let start = 0;
  for (let end; (end = chunk.indexOf('\n', start)) >= 0; start = end + 1) {
    const length = line.length + end - start;
    if (!discarded && length <= 2 * 1024 * 1024) {
      try {
        const command = JSON.parse(line + chunk.slice(start, end));
        // Only hosts that correlate replies by id may receive them out of order.
        const background = command.kind === 'web' && command.concurrentDownloads === true &&
          backgroundLane(JSON.parse(command.message)?.type) !== undefined;
        const task = replyTo(command);
        if (background) {
          downloading.add(task);
          void task.finally(() => downloading.delete(task));
        } else await task;
      } catch {
        process.stdout.write('{"ok":false,"error":"无法处理编辑器请求。"}\n');
      }
    } else process.stdout.write('{"ok":false,"error":"编辑器请求过大。"}\n');
    line = '';
    discarded = false;
  }
  if (line.length + chunk.length - start > 2 * 1024 * 1024) {
    line = '';
    discarded = true;
  } else if (!discarded) line += chunk.slice(start);
}
await Promise.all(downloading);
