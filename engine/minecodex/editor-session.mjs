import { MAX_ASSETS } from './schema.mjs';

const MAX_MESSAGE = 1024 * 1024;
const MAX_REQUESTS = 50;
const WINDOW_MS = 1000;
const requestId = /^[a-z0-9-]{1,48}$/;
const knownCodes = new Set(['invalid', 'too-large', 'validation-failed', 'io-failed', 'conflict', 'cancelled', 'busy', 'timeout']);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function textAdjustments(input, saved) {
  if (!Array.isArray(input.layers) || !saved?.layers) return {};
  const texts = new Map(input.layers.filter(l => l?.type === 'text' && typeof l.props?.text === 'string')
    .map(l => [l.id, l.props.text]));
  const textChanges = saved.layers.filter(l => l.type === 'text' && texts.has(l.id) && texts.get(l.id) !== l.props.text)
    .map(l => ({ id: l.id, text: l.props.text }));
  return textChanges.length ? { textChanges } : {};
}

// Requests that never touch the open work, by the queue they share.
export const backgroundLane = type => ({ 'theme.install': 'download', 'asset.import': 'import', 'library.use': 'import' })[type];

export function createEditorSession({ store, workId, library, importAsset, resolveAssets = () => ({}), getAppearance, now = Date.now,
  getCatalog = async () => ({}), getPreset = null, importCompanion = null, applyWork = null, managerApplies = false }) {
  let pending = Promise.resolve();
  let downloads = Promise.resolve();
  let imports = Promise.resolve();
  let opened = false;
  let closed = false;
  let dirty = false;
  let queued = 0;
  let requests = [];
  let activeWorkId = workId;
  const success = (re, payload = {}) => ({ v: 1, re, ok: true, payload });
  const fail = (re, code, message) => ({ v: 1, re, ok: false, error: { code, message } });
  const invalid = id => fail(id, 'invalid', '请求参数无效。');

  async function handle({ id, type, payload }, selectedFile, onProgress) {
    if (closed) return fail(id, 'cancelled', '编辑器已关闭。');
    try {
      if (type === 'editor.ready') {
        if (opened) return fail(id, 'conflict', '编辑器已就绪。');
        const { work, revision } = await store.load(activeWorkId);
        const { themes = [], openingTimings = {}, downloads = [], companions = [] } = await Promise.resolve().then(getCatalog).catch(() => ({}));
        const assetUrls = await resolveAssets([...(work.assets ?? []), ...themes.flatMap(theme => theme.work.assets), ...companions.map(row => row.asset)].map(({ id }) => id));
        const needsThumbnail = await store.needsThumbnail?.(activeWorkId);
        opened = true;
        return success(id, { workId: activeWorkId, work, revision, assetUrls, themes, openingTimings,
          ...(companions.length && { companions }), ...(needsThumbnail && { needsThumbnail: true }), ...(downloads.length && { downloads }),
          ...getAppearance(), limits: { messageBytes: MAX_MESSAGE, assets: MAX_ASSETS } });
      }
      if (!opened && !(type === 'editor.close' && payload.discard === true)) return fail(id, 'invalid', '编辑器尚未就绪。');
      switch (type) {
        case 'work.save': {
          if (payload.workId !== activeWorkId || !Number.isSafeInteger(payload.revision) || !record(payload.work)) return invalid(id);
          const { revision, work } = await store.save(activeWorkId, payload.revision, payload.work);
          dirty = false;
          return success(id, { revision, ...textAdjustments(payload.work, work) });
        }
        case 'work.saveAsCopy': {
          if (!record(payload.work)) return invalid(id);
          const copy = await store.create(payload.work);
          activeWorkId = copy.id;
          dirty = false;
          return success(id, { workId: copy.id, revision: copy.revision, ...textAdjustments(payload.work, copy.work) });
        }
        case 'editor.dirty':
          if (typeof payload.dirty !== 'boolean') return invalid(id);
          dirty = payload.dirty;
          return success(id);
        case 'editor.close':
          if (dirty && payload.discard !== true) return fail(id, 'conflict', '作品还有未保存的更改。');
          // A timed-out preparation must have no side effects. Legacy hosts
          // still send one final close without the prepare flag.
          if (payload.prepare === true) return success(id, { prepared: true });
          if (managerApplies && payload.apply === true && payload.discard !== true) {
            // Only the owning manager can resume a paused connection or roll back a cancelled restart.
            closed = true;
            return success(id, { closed, applied: false, applyWorkId: activeWorkId });
          }
          if (!managerApplies && payload.apply === true && typeof applyWork === 'function') await applyWork(activeWorkId);
          closed = true;
          return success(id, { closed, applied: !managerApplies && payload.apply === true });
        case 'theme.install': {
          if (typeof getPreset !== 'function' || typeof payload.key !== 'string' ||
              !/^(?:gallery-)?[a-z]{3,15}$/.test(payload.key)) return invalid(id);
          try {
            const theme = await getPreset(payload.key, onProgress && (update => onProgress(id, update)));
            const assetUrls = await resolveAssets(theme.work.assets.map(a => a.id));
            if (closed) return fail(id, 'cancelled', '编辑器已关闭。');
            return success(id, { theme, assetUrls });
          } catch (error) {
            if (error.code === 'ENOSPC' || error.code === 'EDQUOT') throw error;
            return fail(id, 'io-failed', error.code === 'adoption-error' ? error.message : '主题下载未完成，请稍后重试。');
          }
        }
        case 'asset.import':
          if (!Array.isArray(payload.kinds) || !payload.kinds.length ||
              payload.kinds.some(kind => kind !== 'image' && kind !== 'video')) return invalid(id);
          if (payload.purpose !== undefined) {
            if (payload.purpose !== 'companion' || typeof importCompanion !== 'function' ||
                payload.kinds.length !== 1 || payload.kinds[0] !== 'image') return invalid(id);
            const result = await importCompanion(selectedFile);
            if (!result.report.ok) {
              const reply = fail(id, 'validation-failed', '精灵图检查未通过。');
              reply.error.report = result.report;
              return reply;
            }
            return success(id, result);
          }
          return success(id, { asset: await importAsset(payload.kinds, selectedFile) });
        case 'work.thumbnail': {
          if (payload.workId !== activeWorkId || !Number.isSafeInteger(payload.revision) ||
              !Number.isSafeInteger(payload.top) || payload.top < 1 || payload.top > 16384 || dirty) return invalid(id);
          const entry = await store.load(activeWorkId);
          if (entry.revision !== payload.revision) return fail(id, 'conflict', '作品已更新。');
          return success(id, { workId: activeWorkId, top: payload.top });
        }
        case 'library.list':
          if (!Number.isSafeInteger(payload.page) || payload.page < 0 ||
              (payload.kind !== undefined && payload.kind !== 'image' && payload.kind !== 'video')) return invalid(id);
          return success(id, await library.list(payload.kind, payload.page));
        case 'library.use':
          if (typeof payload.libraryId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(payload.libraryId)) return invalid(id);
          return success(id, { asset: await library.use(payload.libraryId) });
        default:
          return fail(id, 'unsupported', '编辑器请求暂不受支持。');
      }
    } catch (error) {
      if (error.code === 'ENOSPC' || error.code === 'EDQUOT') return fail(id, 'io-failed', '磁盘空间不足，请释放空间后重试。');
      if (knownCodes.has(error.code)) return fail(id, error.code, error.message);
      return fail(id, 'io-failed', '无法读取或保存作品，请重试。');
    }
  }

  function receive(source, text, selectedFile, onProgress) {
    if (source !== 'https://minecodex.test/index.html' || typeof text !== 'string' ||
        text.length > 2 * MAX_MESSAGE) return Promise.resolve(null);
    let message;
    try { message = JSON.parse(text); } catch { return Promise.resolve(null); }
    if (!record(message) || message.v !== 1 || typeof message.id !== 'string' || !requestId.test(message.id) ||
        typeof message.type !== 'string' || !record(message.payload)) return Promise.resolve(null);
    if (Buffer.byteLength(text) > MAX_MESSAGE) return Promise.resolve(fail(message.id, 'too-large', '请求超过 1 MiB。'));
    const time = now();
    requests = requests.filter(at => at > time - WINDOW_MS);
    if (requests.length >= MAX_REQUESTS || queued >= MAX_REQUESTS) return Promise.resolve(fail(message.id, 'busy', '编辑器正在处理请求。'));
    requests.push(time);
    queued++;
    // Downloads and copied media only create library entries and files. Each kind
    // waits for its own predecessor, so neither a slow network nor a large video
    // delays a save. Active-work mutations and revision checks stay in FIFO.
    const lane = opened ? backgroundLane(message.type) : undefined;
    const before = lane === 'download' ? downloads : lane === 'import' ? imports : pending;
    const result = before.then(() => handle(message, selectedFile, onProgress)).finally(() => queued--);
    const done = result.then(() => {}, () => {});
    if (lane === 'download') downloads = done;
    else if (lane === 'import') imports = done;
    else pending = done;
    return result;
  }

  return Object.freeze({ receive, isDirty: () => dirty, isClosed: () => closed });
}
