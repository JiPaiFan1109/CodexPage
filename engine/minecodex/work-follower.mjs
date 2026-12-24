// Keeps the selected MineCodex work mounted on every live Codex page session of a watcher
// (TASK-112). Failures here are logged and never interrupt wallpaper maintenance.
import { readFile } from 'node:fs/promises';
import { acceptsCodexDocument, readActiveWork, readActiveWorkStamp } from './active-work.mjs';
import { prepareRuntimeWork } from './runtime-work-store.mjs';
import { followRendererWorkSession } from './renderer-work-session.mjs';
import { createQualityChannel } from './quality-state.mjs';

const RETRY_MS = 30000;
const EARLY_RETRY_MS = 3000;
const LOG_INTERVAL_MS = 30000;
const DISPOSE_TIMEOUT_MS = 5000;
// Another program has the file open. It says nothing about what the file contains.
const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE']);

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise(resolve => { timer = setTimeout(resolve, ms); }),
  ]);
}

export function createWorkFollowerController({
  stateRoot, bundlePath, contractPath,
  follow = followRendererWorkSession, prepare = prepareRuntimeWork,
  readSelection = readActiveWork, readStamp = readActiveWorkStamp,
  log = message => console.error(`[dream-skin] ${message}`), now = Date.now,
}) {
  const followers = new Map(); // targetId -> { session, key, cancel, handle?, starting?, failedAt? }
  const opened = new Set();    // windows that showed the opening of the selected work
  let selected = null;         // work id
  let key = null;              // id + stamp; same-work saves can reuse a live renderer
  let stampSeen;
  let busyStamp;               // selection that could not be opened yet, logged once
  let assets;                  // { bundle, contract } | null when unavailable
  let assetsFailedAt;
  const lastLog = new Map();
  const note = (topic, message) => {
    const at = now();
    if (at - (lastLog.get(topic) ?? -Infinity) < LOG_INTERVAL_MS) return;
    lastLog.set(topic, at);
    try { log(message); } catch { /* logging must not break the watcher */ }
  };

  async function loadAssets() {
    if (assets !== undefined) return assets;
    try {
      const [bundle, contract] = await Promise.all([readFile(bundlePath, 'utf8'), readFile(contractPath, 'utf8')]);
      assets = { bundle, contract: JSON.parse(contract) };
    } catch (error) {
      assets = null;
      assetsFailedAt = now();
      note('assets', `MineCodex works disabled: renderer unavailable (${error.code ?? error.message})`);
    }
    return assets;
  }

  async function release(targetId) {
    const entry = followers.get(targetId);
    followers.delete(targetId);
    if (!entry) return;
    // A work that is still loading stops here instead of being shown and taken away.
    entry.cancel.abort();
    const handle = entry.handle ?? await entry.starting?.catch(() => undefined);
    if (handle) await withTimeout(handle.dispose().catch(() => {}), DISPOSE_TIMEOUT_MS);
  }

  async function refreshSelection(paused) {
    let stamp;
    try { stamp = await readStamp(stateRoot, selected); }
    catch (error) { stamp = `error:${error.code ?? error.message}`; }
    if (stamp !== stampSeen) {
      let busy = false;
      try { selected = (await readSelection(stateRoot))?.id ?? null; }
      catch (error) {
        busy = BUSY.has(error.code);
        if (!busy) selected = null;
        if (!busy || busyStamp !== stamp) {
          note('selection', `MineCodex active work ${busy ? 'is in use, trying again' : 'ignored'}: ${error.message}`);
        }
      }
      // Keep showing the last work and leave the old stamp, so the next loop reads the file again.
      busyStamp = busy ? stamp : undefined;
      if (!busy) {
        stampSeen = stamp;
        // Re-stamp with the selected work so later saves of that work are noticed.
        try { stampSeen = await readStamp(stateRoot, selected); } catch { /* keep the previous stamp */ }
      }
    }
    const next = paused || !selected ? null : `${selected}|${stampSeen}`;
    if (!next || !key?.startsWith(`${selected}|`)) opened.clear();
    if (next === key) return false;
    key = next;
    return true;
  }

  function start(targetId, session, early) {
    const entry = { session, key, workId: selected, cancel: new AbortController(), retryMs: early ? EARLY_RETRY_MS : RETRY_MS };
    const workId = selected;
    entry.starting = (async () => {
      const loaded = await loadAssets();
      if (!loaded || entry.cancel.signal.aborted) return undefined;
      return follow(session, {
        bundle: loaded.bundle, contract: loaded.contract,
        quality: createQualityChannel(stateRoot), signal: entry.cancel.signal,
        prepare: () => prepare(stateRoot, workId),
        acceptsDocument: url => { try { return acceptsCodexDocument(url); } catch { return false; } },
        onError: error => note(`work:${targetId}`, `MineCodex work deferred for ${targetId}: ${error.message}`),
        onIncomplete: problems => note(`parts:${targetId}`, `MineCodex work is shown without some parts on ${targetId}: ${problems}`),
        playOpening: !opened.has(targetId),
        onStarted: () => { if (followers.get(targetId) === entry) opened.add(targetId); },
      });
    })().then(handle => {
      entry.starting = undefined;
      if (followers.get(targetId) !== entry) { void handle?.dispose().catch(() => {}); return undefined; }
      entry.handle = handle;
      if (!handle) entry.failedAt = now();
      return handle;
    }, error => {
      entry.starting = undefined;
      if (entry.cancel.signal.aborted) return undefined;
      entry.failedAt = now();
      note(`work:${targetId}`, `MineCodex work unavailable for ${targetId}: ${error.message}`);
      return undefined;
    });
    followers.set(targetId, entry);
  }

  return Object.freeze({
    // Call once per watcher loop with the live session map. Waiting: pages of a Codex that
    // is still starting. Loading a work takes seconds, so it is ready when their interface is.
    async sync(sessions, paused, waiting = new Map()) {
      await refreshSelection(paused);
      const pages = new Map([...waiting, ...sessions]);
      for (const [targetId, entry] of [...followers]) {
        const live = pages.get(targetId);
        if (!key || live !== entry.session || live.closed || entry.workId !== selected) {
          await release(targetId);
        } else if (entry.key !== key && entry.handle?.updateWork) {
          // Do not block the watcher (and pause/restore) on an edit. Coalesce
          // saves that arrive while the last change is still being applied.
          if (entry.updating || (entry.failedKey === key && now() - entry.failedAt < RETRY_MS)) continue;
          const requested = key;
          entry.updating = entry.handle.updateWork().then(() => {
            entry.key = requested;
            entry.failedAt = entry.failedKey = undefined;
          }, error => {
            entry.failedAt = now();
            entry.failedKey = requested;
            note(`work:${targetId}`, `MineCodex edit deferred for ${targetId}: ${error.message}`);
          }).finally(() => { entry.updating = undefined; });
        } else if (!entry.starting && (entry.key !== key ||
            (entry.failedAt !== undefined && now() - entry.failedAt >= entry.retryMs))) {
          await release(targetId);
        }
      }
      if (assets === null && now() - assetsFailedAt >= RETRY_MS) assets = undefined;
      if (!key || assets === null) return;
      for (const [targetId, session] of pages) {
        if (!followers.has(targetId) && !session.closed) start(targetId, session, waiting.has(targetId));
      }
    },
    async disposeAll() {
      key = null;
      await Promise.all([...followers.keys()].map(release));
    },
    get selectedWorkId() { return selected; },
    get followerCount() { return followers.size; },
  });
}
