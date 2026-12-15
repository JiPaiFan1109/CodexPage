import { randomUUID } from 'node:crypto';
import { launchDay } from './launch.mjs';
import { attachRendererMediaBinding } from './renderer-media-binding.mjs';

// The caller owns and validates the test browser target before supplying a session.
export async function applyRendererWorkSession(session, { bundle, contract, prepared, playOpening = true, expectedFrame, onExpired, quality }) {
  const worldName = `MineCodex_${randomUUID().replaceAll('-', '')}`;
  const expectedUrl = expectedFrame && expectedFrame.url + (expectedFrame.urlFragment ?? '');
  await session.send('Runtime.enable');
  const { frameTree } = await session.send('Page.getFrameTree');
  const frame = frameTree.frame;
  if (expectedFrame && (frame.id !== expectedFrame.id || frame.loaderId !== expectedFrame.loaderId ||
      frame.url + (frame.urlFragment ?? '') !== expectedUrl)) return null;
  const { executionContextId: contextId } = await session.send('Page.createIsolatedWorld', { frameId: frame.id, worldName });
  const evaluate = async (expression, timeoutMs) => {
    const result = await session.send('Runtime.evaluate', { contextId, expression, awaitPromise: true, returnByValue: true }, timeoutMs);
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
    }
    catch { /* Retry while the context is live. The page still enforces its expiry. */ }
    if (!contextAlive || closing) return;
    if (mounted && renewed === false) {
      onExpired?.();
      return;
    }
    scheduleRenewal();
  }
  function dispose() {
    closing ??= (async () => {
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
        await recording?.catch(() => {});
      }
    })();
    return closing;
  }
  try {
    await evaluate(bundle);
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
        delete globalThis.mineCodexAcceptDocument;
      };
      globalThis.mineCodexAcceptDocument = url => {
        if (location.href !== url) return;
        expectedUrl = url;
        entry.refresh();
      };
      globalThis.mineCodexRenew = () => {
        clearTimeout(timer);
        timer = setTimeout(globalThis.mineCodexRelease, 8000);
        return true;
      };
      globalThis.mineCodexRenew();
      globalThis.mineCodexQuality = pref => entry.setQuality(pref);
      let stale = false;
      const applied = await entry.apply(${JSON.stringify(prepared.work)}, {
        quality: ${JSON.stringify(quality ? await quality.read() : null)},
        openAsset: ${binding.openExpression}, lastDay: ${JSON.stringify(prepared.lastDay ?? null)}, playOpening: ${Boolean(playOpening)},
        markPlayed: day => { void ${binding.markExpression}(day).catch(() => {}); },
        ${prepared.saveTodo ? `todo: ${JSON.stringify(prepared.todo ?? null)},
        loadTodo: () => ${binding.todoLoadExpression}(),
        saveTodo: state => ${binding.todoSaveExpression}(state),` : ''}
        canMount() {
          stale = expectedUrl !== null && location.href !== expectedUrl;
          return !stale;
        },
      });
      return stale ? null : applied;
    })()`, 60000);
    // Keep the renderer lease alive while the apply request is reading media.
    if (contextAlive) scheduleRenewal();
    const applied = await applying;
    if (applied === null) {
      await dispose();
      return null;
    }
    if (!applied) throw new Error('MineCodex work did not apply');
    mounted = true;
    return Object.freeze({
      dispose,
      acceptDocument: url => evaluate(`globalThis.mineCodexAcceptDocument?.(${JSON.stringify(url)})`),
      stats: () => ({ ...binding.stats(), recorded, writeFailed: Boolean(writeFailure) }),
    });
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}

// The owner supplies the document check for its already verified target.
export async function followRendererWorkSession(session, { bundle, contract, prepare, acceptsDocument, onError, quality }) {
  await session.send('Page.enable');
  let active;
  let activeLoader;
  let applied = false;
  let stopped = false;
  let generation = 0;
  let mainFrameId;
  let queue = Promise.resolve();
  let closing;
  function connect(readFrame, sameDocument = false) {
    const next = ++generation;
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
      const previous = active;
      active = undefined;
      await previous?.dispose();
      if (!accepted) return;
      const prepared = await prepare();
      if (stopped || generation !== next) return;
      const current = await applyRendererWorkSession(session, { bundle, contract, prepared, quality, playOpening: !applied,
        expectedFrame: frame,
        onExpired: () => {
          void queue.then(() => {
            if (!stopped && active === current) return connect(readCurrentFrame);
          }).catch(() => {});
        } });
      if (!current) return;
      // The page checked the expected URL at mount time. Let queued
      // navigation revalidate this work before replacing it.
      if (stopped) await current.dispose();
      else {
        active = current;
        activeLoader = frame.loaderId;
        applied = true;
      }
    });
    queue = operation.catch(error => {
      if (stopped || generation !== next) return;
      try { void Promise.resolve(onError?.(error)).catch(() => {}); }
      catch { /* Keep the navigation queue usable if error reporting fails. */ }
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
    session.off('Page.frameNavigated', navigated);
    session.off('Page.navigatedWithinDocument', withinDocument);
    session.off('Disconnected', disconnected);
    return closing ??= queue.then(() => active?.dispose());
  }
  function disconnected() { void dispose().catch(() => {}); }
  session.on('Page.frameNavigated', navigated);
  session.on('Page.navigatedWithinDocument', withinDocument);
  session.on('Disconnected', disconnected);
  try {
    const { frameTree } = await session.send('Page.getFrameTree');
    if (generation === 0) {
      mainFrameId = frameTree.frame.id;
      await connect(() => frameTree.frame);
    }
    else await queue;
    return Object.freeze({ dispose });
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}
