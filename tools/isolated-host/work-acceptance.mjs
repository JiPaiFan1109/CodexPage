import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { connectCodexTargets, probeSession } from '../../engine/scripts/injector.mjs';
import { followRendererWorkSession } from '../../engine/minecodex/renderer-work-session.mjs';
import { acceptsCodexDocument } from '../../engine/minecodex/active-work.mjs';
import { prepareRuntimeWork } from '../../engine/minecodex/runtime-work-store.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
import { createAssetStore } from '../../engine/minecodex/asset-store.mjs';
import { importWorkFile } from '../../engine/minecodex/work-file.mjs';

export async function withTemporaryAcceptanceWork({ scratchParent, workFile, expectedSha256 }, useWork) {
  if (typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(expectedSha256)) {
    throw new TypeError('A verified work SHA-256 is required.');
  }
  const stateRoot = await mkdtemp(join(scratchParent, 'acceptance-work-'));
  try {
    const store = createWorkStore(stateRoot);
    const imported = await importWorkFile(workFile, store, createAssetStore(stateRoot), { expectedSha256 });
    return await useWork({ stateRoot, store, imported });
  } finally {
    await rm(stateRoot, { recursive: true, force: true });
  }
}

export async function connectVerifiedWorkTarget({ port, browserId, timeoutMs = 6000 }, discover = connectCodexTargets) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      typeof browserId !== 'string' || !/^[A-Za-z0-9._-]{1,200}$/.test(browserId)) {
    throw new Error('A verified browser identity and loopback port are required.');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 120000) {
    throw new RangeError('Work target timeout must be between 250 and 120000 ms.');
  }
  const deadline = performance.now() + timeoutMs;
  let remaining = timeoutMs;
  while (remaining > 0) {
    const targets = await discover(port, remaining, browserId, true);
    const inTime = performance.now() < deadline;
    if (inTime && targets.length === 1 && ['home', 'chat'].includes(targets[0].probe?.scene)) return targets[0];
    for (const { session } of targets) session.close();
    if (!inTime) break;
    if (targets.length !== 1) throw new Error('Expected exactly one verified Codex home or chat page.');
    const wait = Math.min(150, deadline - performance.now());
    if (wait <= 0) break;
    await delay(wait);
    remaining = Math.floor(deadline - performance.now());
  }
  throw new Error('The verified Codex page did not reach home or chat within the probe timeout.');
}

export async function runWorkAcceptance({ session, target }, { bundle, contract, stateRoot, workId, acceptsDocument, onError }) {
  if (typeof acceptsDocument !== 'function') throw new TypeError('A work document policy is required.');
  // The caller owns the session and closes it after disposing the work.
  // Custom Electron app URLs have an opaque URL.origin; compare protocol and host separately.
  const initial = new URL(target.url);
  return followRendererWorkSession(session, {
    bundle, contract, onError,
    prepare: () => prepareRuntimeWork(stateRoot, workId),
    acceptsDocument(url) {
      const page = new URL(url);
      return page.protocol === initial.protocol && page.host === initial.host && acceptsDocument(page);
    },
  });
}

export async function sampleIsolatedChatStructure(session, { durationMs, intervalMs = 150, signal, report }) {
  if (!Number.isInteger(durationMs) || durationMs < 100 || durationMs > 600000 ||
      !Number.isInteger(intervalMs) || intervalMs < 20 || typeof report !== 'function') {
    throw new TypeError('Valid chat observation duration, interval and reporter are required.');
  }
  const started = performance.now();
  let previous;
  let sampleCount = 0;
  let transitionCount = 0;
  do {
    if (session.closed || signal?.aborted) break;
    let probe;
    try { probe = await probeSession(session, true); }
    catch (error) {
      if (session.closed) break;
      // A renderer can replace its execution context during navigation.
      if (!/Execution context was destroyed|Cannot find context with specified id/i.test(error.message)) throw error;
    }
    if (signal?.aborted) break;
    const structure = probe?.structure;
    const actions = structure?.composerActions ?? [];
    const state = {
      scene: probe?.scene === 'home' || probe?.scene === 'chat' ? probe.scene : null,
      enabledStop: actions.some(action => action.kind === 'stop' && !action.disabled),
      enabledSend: actions.some(action => action.kind === 'send' && !action.disabled),
      finalAssistantMarkerCount: structure?.finalAssistantMarkerCount ?? 0,
    };
    const fingerprint = JSON.stringify(state);
    sampleCount++;
    if (fingerprint !== previous) {
      previous = fingerprint;
      transitionCount++;
      report({ phase: 'sample', elapsedMs: Math.round(performance.now() - started), ...state });
    }
    const remaining = durationMs - (performance.now() - started);
    if (remaining > 0 && !session.closed) await delay(Math.min(intervalMs, remaining), undefined, { signal }).catch(error => {
      if (error.name !== 'AbortError') throw error;
    });
  } while (performance.now() - started < durationMs);
  report({ phase: 'finished', outcome: session.closed ? 'disconnected' : signal?.reason ?? 'elapsed', sampleCount, transitionCount });
}

export { acceptsCodexDocument } from '../../engine/minecodex/active-work.mjs';

export async function observeTemporaryWork(selected, options, { bundle, contract, observe, onError, acceptsDocument = acceptsCodexDocument }) {
  return withTemporaryAcceptanceWork(options, async ({ stateRoot, store, imported }) => {
    if (!acceptsDocument(new URL(selected.target.url))) throw new Error('Unexpected Codex application document.');
    const active = await runWorkAcceptance(selected, {
      bundle, contract, stateRoot, workId: imported.id, acceptsDocument, onError,
    });
    try { await observe({ store, imported }); }
    finally { await active.dispose(); }
  });
}

async function applyFromIsolatedReceipt([port, browserId, scratchParent, workFile, expectedSha256, duration, sampling]) {
  if (sampling !== undefined && sampling !== '--sample-chat') throw new Error('Unknown work observation option.');
  const seconds = Number(duration);
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) throw new Error('Invalid observation duration.');
  if (!/^[a-f0-9-]{36}$/i.test(browserId)) throw new Error('Invalid isolated browser identity.');
  const [bundle, selectors] = await Promise.all([
    readFile(new URL('../../engine/minecodex/renderer-bundle.js', import.meta.url), 'utf8'),
    readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'),
  ]);
  const contract = JSON.parse(selectors);
  const selected = await connectVerifiedWorkTarget({ port: Number(port), browserId });
  const { session } = selected;
  const interrupt = new AbortController();
  const onInterrupt = () => interrupt.abort();
  process.on('SIGINT', onInterrupt);
  try {
    await observeIsolatedWork(selected, { scratchParent, workFile, expectedSha256 }, {
      bundle, contract, seconds, signal: interrupt.signal, sampleChat: sampling === '--sample-chat',
      report(event) { console.log(JSON.stringify(event)); },
    });
  } finally {
    process.off('SIGINT', onInterrupt);
    session.close();
  }
}

export async function observeIsolatedWork(selected, options, { bundle, contract, seconds, signal, report, acceptsDocument, sampleChat }) {
  const { session } = selected;
  const finish = new AbortController();
  const onDisconnect = () => finish.abort('disconnected');
  const onInterrupt = () => finish.abort('interrupted');
  const observeOverlay = () => session.evaluate("Boolean(document.querySelector('[data-minecodex-overlay]'))");
  let navigationError;
  session.on('Disconnected', onDisconnect);
  signal?.addEventListener('abort', onInterrupt, { once: true });
  try {
    if (session.closed) onDisconnect();
    if (signal?.aborted) onInterrupt();
    if (finish.signal.aborted) throw new Error(`Observation stopped before applying: ${finish.signal.reason}.`);
    if (await observeOverlay()) throw new Error('The isolated page already has a MineCodex overlay.');
    await observeTemporaryWork(selected, options, {
      bundle, contract, acceptsDocument,
      onError(error) { navigationError = error; finish.abort('navigation-error'); },
      async observe() {
        if (finish.signal.aborted) return;
        if (!await observeOverlay()) throw new Error('The temporary work did not mount on the isolated page.');
        report({ phase: 'observing', scene: selected.probe.scene, seconds });
        if (sampleChat) await sampleIsolatedChatStructure(session, { durationMs: seconds * 1000, signal: finish.signal, report });
        else await delay(seconds * 1000, undefined, { signal: finish.signal }).catch(error => {
          if (error.name !== 'AbortError') throw error;
        });
      },
    });
    if (navigationError) throw navigationError;
    let overlayRemovalVerified = false;
    if (!session.closed) {
      try {
        if (await observeOverlay()) throw new Error('The temporary work overlay remained after disposal.');
        overlayRemovalVerified = true;
      } catch (error) {
        if (!session.closed) throw error;
      }
    }
    report({ phase: 'disposed', outcome: finish.signal.reason ?? 'elapsed',
      rendererConnected: !session.closed, overlayRemovalVerified });
  } finally {
    signal?.removeEventListener('abort', onInterrupt);
    session.off('Disconnected', onDisconnect);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [first, ...rest] = process.argv.slice(2);
  if (first === '--apply') await applyFromIsolatedReceipt(rest);
  else if (first === '--sample-chat') {
    const [port, browserId, timeoutMs, durationMs] = rest;
    const { session } = await connectVerifiedWorkTarget({ port: Number(port), browserId, timeoutMs: Number(timeoutMs) });
    try { await sampleIsolatedChatStructure(session, { durationMs: Number(durationMs), report: event => console.log(JSON.stringify(event)) }); }
    finally { session.close(); }
  }
  else {
    const [browserId, timeoutMs] = rest;
    const { session, target, probe } = await connectVerifiedWorkTarget({
      port: Number(first), browserId, timeoutMs: timeoutMs === undefined ? undefined : Number(timeoutMs),
    });
    try { console.log(JSON.stringify({ targetId: target.id, scene: probe.scene })); }
    finally { session.close(); }
  }
}
