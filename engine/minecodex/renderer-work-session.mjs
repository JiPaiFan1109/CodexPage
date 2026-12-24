import { createHash, randomUUID } from 'node:crypto';
import { launchDay } from './launch.mjs';
import { attachRendererMediaBinding } from './renderer-media-binding.mjs';

const RETRY_MS = 3000;
const MAX_RETRY_MS = 30000;
const newWorld = () => 'MineCodex_' + randomUUID().replaceAll('-', '');

// Local IDs are content-addressed. Inline data must also match, but is never
// sent again for a parameter update. Opening-only media may have been released.
function mediaKeys(work) {
  const visible = new Set(work.layers.filter(l => l.visible !== false && l.region !== 'launch').map(l => l.props?.asset));
  return new Set(work.assets.filter(a => visible.has(a.id)).map(a => JSON.stringify([
    a.id, a.kind, a.builtin, a.data && createHash('sha256').update(a.data).digest('hex'),
  ])));
}

// The caller owns and validates the test browser target before supplying a session.
export async function applyRendererWorkSession(session, { bundle, contract, prepared, playOpening = true, expectedFrame, onExpired, onStarted, onIncomplete, quality, signal, worldName = newWorld() }) {
  const loadedMedia = mediaKeys(prepared.work);
  const expectedUrl = expectedFrame && expectedFrame.url + (expectedFrame.urlFragment ?? '');
  await session.send('Runtime.enable');
  const { frameTree } = await session.send('Page.getFrameTree');
  const frame = frameTree.frame;
  if (expectedFrame && (frame.id !== expectedFrame.id || frame.loaderId !== expectedFrame.loaderId ||
      frame.url + (frame.urlFragment ?? '') !== expectedUrl)) return null;
  const { executionContextId: contextId } = await session.send('Page.createIsolatedWorld', { frameId: frame.id, worldName });
  const evaluate = async (expression, timeoutMs) => {
    const result = await session.send('Runtime.evaluate', { contextId, expression, objectGroup: worldName, awaitPromise: true, returnByValue: true }, timeoutMs);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  if (expectedFrame && await evaluate('location.href') !== expectedUrl) return null;
  let recorded = false;
  let writeFailure;
  let recording;
  let applyDay;
  const binding = await attachRendererMediaBinding(session, {
    contextId, worldName, openAsset: prepared.openAsset,
    loadTodo: prepared.loadTodo, saveTodo: prepared.saveTodo,
    markPlayed(day) {
      // Render preparation and playback can straddle midnight.
      if (prepared.work.launch.when !== 'daily' || !applyDay ||
          (day !== applyDay && day !== launchDay(new Date()))) throw new Error('Unexpected launch date');
      recording ??= (async () => {
        try {
          await prepared.markPlayed(day);
          recorded = true;
        } catch (error) { writeFailure = error; throw error; }
      })();
      return recording;
    },
  });
  let contextAlive = true;
  let heartbeat;
  let mounted = false;
  let started = false;
  function contextLost() {
    contextAlive = false;
    clearTimeout(heartbeat);
  }
  function contextDestroyed(event) {
    if (event.executionContextId === contextId) contextLost();
  }
  session.on('Runtime.executionContextDestroyed', contextDestroyed);
  session.on('Runtime.executionContextsCleared', contextLost);
  session.on('Disconnected', contextLost);
  let closing;
  function scheduleRenewal() {
    heartbeat = setTimeout(renew, 2000);
    heartbeat.unref();
  }
  async function renew() {
    let renewed;
    try {
      // Use the existing lease check so that changing quality never remounts a work.
      const pref = mounted && quality ? await quality.read() : null;
      if (!contextAlive || closing) return;
      renewed = await evaluate(pref
        ? `globalThis.mineCodexRenew?.() ? (globalThis.mineCodexQuality?.(${JSON.stringify(pref)}) ?? true) : false`
        : 'globalThis.mineCodexRenew?.() ?? false');
      if (pref && renewed && !closing) void quality.report(renewed).catch(() => {});
      // Prepared before Codex had an interface: find out when it was drawn.
      if (mounted && renewed && !started) {
        started = await evaluate('globalThis.mineCodexStarted?.() ?? false');
        if (started) onStarted?.();
      }
    }
    catch { /* Retry while the context is live. The page still enforces its expiry. */ }
    if (!contextAlive || closing) return;
    if (mounted && renewed === false) {
      onExpired?.();
      return;
    }
    scheduleRenewal();
  }
  function cancel() { void dispose().catch(() => {}); }
  function dispose() {
    closing ??= (async () => {
      signal?.removeEventListener('abort', cancel);
      clearTimeout(heartbeat);
      try {
        if (contextAlive) await evaluate('globalThis.mineCodexRelease?.()');
      } catch (error) {
        if (contextAlive) throw error;
      } finally {
        session.off('Runtime.executionContextDestroyed', contextDestroyed);
        session.off('Runtime.executionContextsCleared', contextLost);
        session.off('Disconnected', contextLost);
        await binding.dispose();
        await session.send('Runtime.releaseObjectGroup', { objectGroup: worldName }).catch(() => {});
        await recording?.catch(() => {});
      }
    })();
    return closing;
  }
  try {
    signal?.addEventListener('abort', cancel, { once: true });
    await evaluate(bundle);
    const preference = quality ? await quality.read() : null;
    // From here on the page itself can give up: the request below is sent without another wait.
    signal?.throwIfAborted();
    applyDay = launchDay(new Date());
    // Applying a work includes every asset's open, transfer and decode. Allow
    // extra time only for this operation. Individual reads and renewals keep
    // their short deadlines and the renderer still expires on disconnect.
    const applying = evaluate(`(async () => {
      let expectedUrl = ${JSON.stringify(expectedUrl ?? null)};
      if (expectedUrl !== null && location.href !== expectedUrl) return null;
      const entry = MineCodexRenderer.createRendererEntry(document, ${JSON.stringify(contract)});
      let timer;
      globalThis.mineCodexRelease = () => {
        clearTimeout(timer);
        entry.dispose();
        delete globalThis.mineCodexRelease;
        delete globalThis.mineCodexRenew;
        delete globalThis.mineCodexQuality;
        delete globalThis.mineCodexStarted;
        delete globalThis.mineCodexAcceptDocument;
        delete globalThis.mineCodexUpdate;
        globalThis.MineCodexRenderer = undefined;
      };
      globalThis.mineCodexAcceptDocument = url => {
        if (location.href !== url) return;
        expectedUrl = url;
        entry.refresh();
      };
      globalThis.mineCodexUpdate = work => {
        if (expectedUrl !== null && location.href !== expectedUrl) return false;
        return entry.update(work);
      };
      globalThis.mineCodexRenew = () => {
        clearTimeout(timer);
        // In two halves: after a sleep both sides are late, and the watcher gets its turn first.
        timer = setTimeout(() => { timer = setTimeout(globalThis.mineCodexRelease, 4000); }, 4000);
        return true;
      };
      globalThis.mineCodexRenew();
      globalThis.mineCodexQuality = pref => entry.setQuality(pref);
      globalThis.mineCodexStarted = () => entry.started;
      let stale = false;
      const problems = new Map();
      const applied = await entry.apply(${JSON.stringify(prepared.work)}, {
        quality: ${JSON.stringify(preference)},
        openAsset: ${binding.openExpression}, lastDay: ${JSON.stringify(prepared.lastDay ?? null)}, playOpening: ${Boolean(playOpening)},
        onError: error => {
          const problem = String(error?.message ?? error).slice(0, 200);
          if (problems.size < 5 || problems.has(problem)) problems.set(problem, (problems.get(problem) ?? 0) + 1);
        },
        markPlayed: day => { void ${binding.markExpression}(day).catch(() => {}); },
        ${prepared.saveTodo ? `todo: ${JSON.stringify(prepared.todo ?? null)},
        loadTodo: () => ${binding.todoLoadExpression}(),
        saveTodo: state => ${binding.todoSaveExpression}(state),` : ''}
        canMount() {
          stale = expectedUrl !== null && location.href !== expectedUrl;
          return !stale;
        },
      });
      return stale ? null : { applied, started: entry.started, problems: [...problems] };
    })()`, 60000);
    // Keep the renderer lease alive while the apply request is reading media.
    if (contextAlive) scheduleRenewal();
    const outcome = await applying;
    if (outcome === null) {
      await dispose();
      return null;
    }
    if (!outcome.applied) throw new Error('MineCodex work did not apply');
    mounted = true;
    started = outcome.started;
    if (started) onStarted?.();
    if (outcome.problems?.length) onIncomplete?.(outcome.problems.map(([problem, count]) => `${count} x ${problem}`).join('; '));
    return Object.freeze({
      dispose,
      async updateWork(next) {
        if (closing || !contextAlive || next.id !== prepared.id) return false;
        for (const key of mediaKeys(next.work)) if (!loadedMedia.has(key)) return false;
        const work = { ...next.work, assets: next.work.assets.map(({ data, ...rest }) => rest) };
        return evaluate(`globalThis.mineCodexUpdate?.(${JSON.stringify(work)}) ?? false`);
      },
      acceptDocument: url => evaluate(`globalThis.mineCodexAcceptDocument?.(${JSON.stringify(url)})`),
      stats: () => ({ ...binding.stats(), recorded, writeFailed: Boolean(writeFailure) }),
    });
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}

// The owner supplies the document check for its already verified target. The opening
// plays once: a later document or a repaired connection shows the work without it.
export async function followRendererWorkSession(session, { bundle, contract, prepare, acceptsDocument, onError, onIncomplete, quality, playOpening = true, onStarted, signal }) {
  // Chromium reuses a named world in this document. The frame navigation
  // queue disposes the previous bindings before the name is used again.
  const worldName = newWorld();
  await session.send('Page.enable');
  let active;
  let activeLoader;
  let opened = !playOpening;
  let stopped = false;
  let generation = 0;
  let mainFrameId;
  let queue = Promise.resolve();
  let closing;
  let retry;
  let retryMs = RETRY_MS;
  function connect(readFrame, sameDocument = false, saved = false) {
    const next = ++generation;
    clearTimeout(retry);
    const operation = queue.then(async () => {
      if (stopped || generation !== next) return;
      const frame = await readFrame();
      if (stopped || generation !== next) return;
      const url = frame.url + (frame.urlFragment ?? '');
      const accepted = acceptsDocument(url);
      if (sameDocument && active && accepted && activeLoader === frame.loaderId) {
        await active.acceptDocument(url);
        return;
      }
      let prepared;
      if (saved && active && accepted && activeLoader === frame.loaderId) {
        prepared = await prepare();
        if (stopped || generation !== next) return;
        if (await active.updateWork(prepared)) return;
      }
      const previous = active;
      active = undefined;
      await previous?.dispose();
      if (!accepted) return;
      prepared ??= await prepare();
      if (stopped || generation !== next) return;
      const current = await applyRendererWorkSession(session, { bundle, contract, prepared, quality, signal, onIncomplete, playOpening: !opened,
        expectedFrame: frame, worldName,
        onStarted: () => { opened = true; onStarted?.(); },
        onExpired: () => {
          void queue.then(() => {
            if (stopped || active !== current) return;
            // The page has released this work. Without its document it no longer counts as mounted.
            activeLoader = undefined;
            return connect(readCurrentFrame);
          }).catch(() => {});
        } });
      if (!current) return;
      // The page checked the expected URL at mount time. Let queued
      // navigation revalidate this work before replacing it.
      if (stopped) await current.dispose();
      else {
        active = current;
        activeLoader = frame.loaderId;
        retryMs = RETRY_MS;
      }
    });
    queue = operation.catch(error => {
      if (stopped || generation !== next) return;
      try { void Promise.resolve(onError?.(error)).catch(() => {}); }
      catch { /* Keep the navigation queue usable if error reporting fails. */ }
      if (active && activeLoader) return;
      // Nothing else would bring the work back to a page that stays as it is.
      retry = setTimeout(() => { void connect(readCurrentFrame).catch(() => {}); }, retryMs);
      retry.unref();
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
    });
    return operation;
  }
  function navigated({ frame }) {
    if (frame.parentId) return;
    mainFrameId = frame.id;
    void connect(() => frame).catch(() => {});
  }
  function withinDocument({ frameId }) {
    if (frameId !== mainFrameId) return;
    void connect(readCurrentFrame, true).catch(() => {});
  }
  async function readCurrentFrame() { return (await session.send('Page.getFrameTree')).frameTree.frame; }
  function dispose() {
    stopped = true;
    clearTimeout(retry);
    session.off('Page.frameNavigated', navigated);
    session.off('Page.navigatedWithinDocument', withinDocument);
    session.off('Disconnected', disconnected);
    return closing ??= queue.then(() => active?.dispose());
  }
  function disconnected() { void dispose().catch(() => {}); }
  session.on('Page.frameNavigated', navigated);
  session.on('Page.navigatedWithinDocument', withinDocument);
  session.on('Disconnected', disconnected);
  signal?.addEventListener('abort', disconnected, { once: true });
  try {
    signal?.throwIfAborted();
    const { frameTree } = await session.send('Page.getFrameTree');
    if (generation === 0) {
      mainFrameId = frameTree.frame.id;
      await connect(() => frameTree.frame);
    }
    else await queue;
    return Object.freeze({ dispose, updateWork: () => connect(readCurrentFrame, false, true) });
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}
