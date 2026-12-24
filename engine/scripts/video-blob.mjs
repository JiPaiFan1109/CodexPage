import { createHash, randomUUID } from 'node:crypto';
import { attachVideoFile, dropVideoCache, restoreVideoCache, persistVideoCache } from './video-cache.mjs';

const MAX_BYTES = 128 * 1024 * 1024;
const CHUNK_BYTES = 256 * 1024;
const VERIFIED_BYTES_IDLE_MS = 5000;
const READ_IDLE_MS = 30_000;
const READ_LIMIT_MS = 120_000;
// These steps also wait for the first picture, up to 8 s, on a page that may be busy.
const ATTACH_MS = 30_000;
// Whether a page may be playing the stored copy, or has just written it.
let copyUsed = false;
let cached = null;
let cachedExpiry = null;
const pendingReads = new Map();

function retainVerifiedBytes(key, bytes) {
  clearTimeout(cachedExpiry);
  cached = { key, bytes };
  cachedExpiry = setTimeout(() => {
    cached = null;
    cachedExpiry = null;
  }, VERIFIED_BYTES_IDLE_MS);
  cachedExpiry.unref();
}

function validate(config) {
  if (!config || typeof config.url !== 'string') throw Error('Video URL is required');
  const url = new URL(config.url);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      !Number.isInteger(Number(url.port)) || Number(url.port) < 1024 || Number(url.port) > 65535 ||
      url.username || url.password || url.search || url.hash ||
      !/^\/[a-f0-9]{64}\/video\.mp4$/.test(url.pathname) || url.href !== config.url) {
    throw Error('Video URL must be a strict tokenized IPv4 loopback endpoint');
  }
  if (!Number.isSafeInteger(config.fileSize) || config.fileSize <= 0 || config.fileSize > MAX_BYTES) {
    throw Error('Video size exceeds the 128 MiB limit or is invalid');
  }
  if (typeof config.fileSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(config.fileSha256)) {
    throw Error('Video SHA256 is invalid');
  }
  return `${config.url}:${config.fileSize}:${config.fileSha256}`;
}

async function readVerified(config, key, report) {
  if (cached?.key === key) {
    retainVerifiedBytes(key, cached.bytes);
    return cached.bytes;
  }
  clearTimeout(cachedExpiry);
  cachedExpiry = null;
  cached = null;
  if (pendingReads.has(key)) return pendingReads.get(key);
  const pending = downloadVerified(config, key, report);
  pendingReads.set(key, pending);
  try {
    return await pending;
  } finally {
    pendingReads.delete(key);
  }
}

async function downloadVerified(config, key, report) {
  // A large local file can take over 30 seconds on a busy machine. Renew the
  // idle timer only on actual bytes, retaining a hard limit for trickle reads.
  const controller = new AbortController();
  // Recheck elapsed time when the timer fires instead of allocating a timer per chunk.
  let lastRead = performance.now();
  const checkIdle = () => {
    const remaining = READ_IDLE_MS - (performance.now() - lastRead);
    if (remaining > 0) idle = setTimeout(checkIdle, Math.ceil(remaining));
    else controller.abort(Error('Video read stalled'));
  };
  let idle = setTimeout(checkIdle, READ_IDLE_MS);
  const limit = setTimeout(() => controller.abort(Error('Video read timed out')), READ_LIMIT_MS);
  let reader;
  let length = 0;
  try {
    const response = await fetch(config.url, { redirect: 'error', signal: controller.signal });
    if (!response.ok || !response.body) throw Error(`Video download failed: HTTP ${response.status}`);
    reader = response.body.getReader();
    const declared = response.headers.get('content-length');
    if (declared !== null && Number(declared) !== config.fileSize) throw Error('Video content length differs from expected size');
    // validate() bounded fileSize before the request. Fill one buffer directly
    // so a 128 MiB video never needs another 128 MiB concatenation copy.
    const bytes = Buffer.alloc(config.fileSize);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes.length - length) throw Error('Video stream exceeds expected size');
      bytes.set(value, length);
      length += value.byteLength;
      if (value.byteLength) {
        lastRead = performance.now();
        report?.('read', length, bytes.length);
      }
    }
    if (length !== config.fileSize) throw Error('Video stream size differs from expected size');
    if (createHash('sha256').update(bytes).digest('hex') !== config.fileSha256) throw Error('Video SHA256 mismatch');
    retainVerifiedBytes(key, bytes);
    return bytes;
  } catch (error) {
    await reader?.cancel().catch(() => {});
    throw error;
  } finally {
    clearTimeout(idle);
    clearTimeout(limit);
    reader?.releaseLock();
  }
}

export async function installVideoBlob(session, videoConfig, report, stageToken = null) {
  const key = validate(videoConfig);
  const stateRef = stageToken ? 'window.__CODEX_DREAM_SKIN_STATE__?.pendingVideo' : 'window.__CODEX_DREAM_SKIN_STATE__';
  const initial = await session.evaluate(`(() => {
    const s = ${stateRef};
    if (window.__CODEX_DREAM_SKIN_DISABLED__ || !s || typeof s.attachVideoBlob !== 'function' ||
        !['string', 'number'].includes(typeof s.installToken)) throw Error('Video runtime is inactive');
    return { token: s.installToken, present: s.videoBlobKey === ${JSON.stringify(key)} && Boolean(s.videoBlobUrl) };
  })()`);
  if (stageToken && stageToken !== initial.token) throw Error('Video replacement superseded');
  if (initial.present) return;
  if (videoConfig.filePath && session.withFile) {
    // The page opens the checked file itself: ready within a fraction of a second
    // and without a copy in memory. A refusal of any kind falls back to the upload.
    try {
      if (await session.withFile(videoConfig.filePath, attachVideoFile, videoConfig.fileSize, key, initial.token, Boolean(stageToken))) return;
    } catch { /* The upload below reports real problems. */ }
  }
  const cacheConfig = { fileSize: videoConfig.fileSize, fileSha256: videoConfig.fileSha256 };
  if (videoConfig.persistentCache !== false) {
    copyUsed = true;
    const restored = await session.evaluate(`(${restoreVideoCache.toString()})(${JSON.stringify(cacheConfig)}, ${JSON.stringify(key)}, ${JSON.stringify(initial.token)}, 2000, ${Boolean(stageToken)})`, ATTACH_MS)
      .catch(error => {
        // The copy only saves time. Without an answer about it, read the video itself.
        if (!error.message.startsWith('CDP command timed out')) throw error;
        return false;
      });
    if (restored) return;
  }
  const bytes = await readVerified(videoConfig, key, report);
  const generation = randomUUID();
  const tokenLiteral = JSON.stringify(initial.token);
  const generationLiteral = JSON.stringify(generation);
  const activeCheck = `!window.__CODEX_DREAM_SKIN_DISABLED__ && s && s.installToken === ${tokenLiteral}`;
  const uploadCheck = `${activeCheck} && s.videoUpload?.generation === ${generationLiteral}`;
  try {
    const begun = await session.evaluate(`(() => {
      const s = ${stateRef};
      if (!(${activeCheck}) || typeof s.attachVideoBlob !== 'function') return false;
      s.videoUpload = { generation: ${generationLiteral}, chunks: [], size: 0 };
      return true;
    })()`);
    if (!begun) throw Error('Video upload cancelled: runtime changed');
    // Keep the same 512 KiB in-flight byte budget. Index each half so even
    // out-of-order CDP replies cannot reorder the final Blob. The next pair
    // waits for both replies and always uses the original pinned document.
    const appendChunk = async offset => {
      const base64 = bytes.toString('base64', offset, offset + CHUNK_BYTES);
      const uploaded = await session.evaluate(`(() => {
        const s = ${stateRef};
        if (!(${uploadCheck})) return false;
        const encoded = ${JSON.stringify(base64)};
        let chunk;
        if (typeof Uint8Array.fromBase64 === 'function') {
          chunk = Uint8Array.fromBase64(encoded);
        } else {
          const text = atob(encoded);
          chunk = new Uint8Array(text.length);
          for (let i = 0; i < text.length; i++) chunk[i] = text.charCodeAt(i);
        }
        s.videoUpload.chunks[${offset / CHUNK_BYTES}] = chunk;
        s.videoUpload.size += chunk.length;
        return true;
      })()`);
      if (!uploaded) throw Error('Video upload cancelled: runtime changed');
    };
    for (let offset = 0; offset < bytes.length; offset += 2 * CHUNK_BYTES) {
      const next = offset + CHUNK_BYTES;
      await Promise.all([appendChunk(offset), next < bytes.length ? appendChunk(next) : undefined]);
      report?.('upload', Math.min(next + CHUNK_BYTES, bytes.length), bytes.length);
    }
    const committed = await session.evaluate(`(async () => {
      const s = ${stateRef};
      if (!(${uploadCheck}) || s.videoUpload.size !== ${bytes.length}) return false;
      const previousUrl = s.videoBlobUrl;
      const previousKey = s.videoBlobKey;
      const blob = new Blob(s.videoUpload.chunks, { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      s.videoUpload.chunks = [];
      s.videoBlobUrl = url;
      s.videoBlobKey = ${JSON.stringify(key)};
      try {
        if (await s.attachVideoBlob(url) === false) throw Error('Video attachment refused: upload cancelled');
        if (${stateRef} !== s || !(${uploadCheck})) {
          throw Error('Video upload cancelled: runtime changed during attachment');
        }
        delete s.videoUpload;
        if (previousUrl && previousUrl !== url) URL.revokeObjectURL(previousUrl);
        if (${videoConfig.persistentCache !== false}) void (${persistVideoCache.toString()})(blob, ${JSON.stringify(cacheConfig)});
        return true;
      } catch (error) {
        URL.revokeObjectURL(url);
        if (s.videoBlobUrl === url) {
          if (previousUrl) s.videoBlobUrl = previousUrl; else delete s.videoBlobUrl;
          if (previousKey) s.videoBlobKey = previousKey; else delete s.videoBlobKey;
        }
        if (s.videoUpload?.generation === ${generationLiteral}) delete s.videoUpload;
        throw error;
      }
    })()`, ATTACH_MS);
    if (!committed) throw Error('Video upload cancelled: runtime changed');
  } catch (error) {
    await session.evaluate(`(() => {
      const s = ${stateRef};
      if (s?.installToken === ${tokenLiteral} && s.videoUpload?.generation === ${generationLiteral}) {
        delete s.videoUpload;
      }
    })()`).catch(() => {});
    throw error;
  }
}

// For the watcher, which has given every page its wallpaper itself: a stored copy that
// none of them needed is left over from an earlier version or another wallpaper.
export async function dropUnusedVideoCopy(session) {
  return !copyUsed && await session.evaluate(`(${dropVideoCache.toString()})()`, ATTACH_MS) === true;
}
