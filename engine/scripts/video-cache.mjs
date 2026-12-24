// Self-contained, runs in the renderer with a file input as its receiver.
export async function attachVideoFile(size, key, token, staged) {
  const file = this.files?.[0];
  const current = () => staged ? window.__CODEX_DREAM_SKIN_STATE__?.pendingVideo : window.__CODEX_DREAM_SKIN_STATE__;
  const s = current();
  const active = () => !window.__CODEX_DREAM_SKIN_DISABLED__ && s &&
    current() === s && s.installToken === token && typeof s.attachVideoBlob === 'function';
  if (!file || file.size !== size || !active()) return false;
  const previousUrl = s.videoBlobUrl, previousKey = s.videoBlobKey;
  const url = URL.createObjectURL(file.slice(0, size, 'video/mp4'));
  s.videoBlobUrl = url; s.videoBlobKey = key;
  try {
    if (await s.attachVideoBlob(url) === false || !active()) throw Error('Local video attachment cancelled');
    const frame = staged ? null : s.videoFrame;
    if (frame && frame.readyState < 2 && !frame.error) {
      // Antivirus software or a removed file shows up as a media error, not here.
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 4000);
        for (const name of ['loadeddata', 'error']) frame.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
    if (frame?.error || !active()) throw Error('Local video is not readable');
    if (previousUrl && previousUrl !== url) URL.revokeObjectURL(previousUrl);
    return true;
  } catch {
    URL.revokeObjectURL(url);
    if (s.videoBlobUrl === url) {
      if (previousUrl) s.videoBlobUrl = previousUrl; else delete s.videoBlobUrl;
      if (previousKey) s.videoBlobKey = previousKey; else delete s.videoBlobKey;
    }
    return false;
  }
}

// These self-contained functions execute in the renderer. Cache API keys are
// identifiers only: no request is sent to this reserved .invalid domain.
export async function restoreVideoCache(config, key, token, timeoutMs = 2000, staged = false) {
  if (typeof caches === 'undefined' || typeof crypto === 'undefined' || !crypto.subtle) return false;
  const current = () => staged ? window.__CODEX_DREAM_SKIN_STATE__?.pendingVideo : window.__CODEX_DREAM_SKIN_STATE__;
  const s = current();
  const active = () => !window.__CODEX_DREAM_SKIN_DISABLED__ && s &&
    current() === s && s.installToken === token && typeof s.attachVideoBlob === 'function';
  if (!active()) return false;
  let timer;
  let abandoned = false;
  const available = () => !abandoned && active();
  try {
    const lookup = (async () => {
      const cache = await caches.open('codex-dream-skin-video-v1');
      if (!available()) return null;
      const cacheKey = 'https://codex-dream-skin.invalid/current-video';
      const response = await cache.match(cacheKey);
      if (!available() || !response || response.headers.get('x-video-sha256') !== config.fileSha256 ||
          response.headers.get('content-length') !== String(config.fileSize)) return null;
      const blob = await response.blob();
      if (!available()) return null;
      if (blob.size !== config.fileSize) { await cache.delete(cacheKey); return null; }
      const bytes = await blob.arrayBuffer();
      if (!available()) return null;
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (!available()) return null;
      const hex = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
      if (hex !== config.fileSha256) { await cache.delete(cacheKey); return null; }
      return blob;
    })().catch(() => null);
    // A blocked/quota-limited storage service must never hold up normal loading.
    // Late lookup results have no attachment side effects.
    const blob = await Promise.race([lookup, new Promise(resolve => {
      timer = setTimeout(() => {
        abandoned = true;
        resolve(null);
      }, timeoutMs);
    })]);
    if (!blob || !active()) return false;
    const previousUrl = s.videoBlobUrl, previousKey = s.videoBlobKey;
    const url = URL.createObjectURL(blob);
    s.videoBlobUrl = url; s.videoBlobKey = key;
    try {
      if (await s.attachVideoBlob(url) === false || !active()) throw Error('Cached video attachment cancelled');
      if (previousUrl && previousUrl !== url) URL.revokeObjectURL(previousUrl);
      return true;
    } catch {
      URL.revokeObjectURL(url);
      if (s.videoBlobUrl === url) {
        if (previousUrl) s.videoBlobUrl = previousUrl; else delete s.videoBlobUrl;
        if (previousKey) s.videoBlobKey = previousKey; else delete s.videoBlobKey;
      }
      return false;
    }
  } catch { return false; }
  finally { clearTimeout(timer); }
}

// Removes the copy below once it only takes up space. Anything else than exactly
// that one entry was not written here and stays.
export async function dropVideoCache() {
  if (typeof caches === 'undefined' || !await caches.has('codex-dream-skin-video-v1')) return false;
  const cache = await caches.open('codex-dream-skin-video-v1');
  const entries = await cache.keys();
  if (entries.length !== 1 || entries[0].url !== 'https://codex-dream-skin.invalid/current-video') return false;
  const kept = await cache.match(entries[0]);
  if (!/^[a-f0-9]{64}$/.test(kept?.headers.get('x-video-sha256') ?? '')) return false;
  return caches.delete('codex-dream-skin-video-v1');
}

export async function persistVideoCache(blob, config) {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open('codex-dream-skin-video-v1');
    // One fixed entry bounds storage to one video (at most the validated 128 MiB).
    await cache.put('https://codex-dream-skin.invalid/current-video', new Response(blob, {
      headers: { 'content-type':'video/mp4', 'content-length':String(config.fileSize), 'x-video-sha256':config.fileSha256 },
    }));
  } catch { /* Playback must work when storage is denied or full. */ }
}
