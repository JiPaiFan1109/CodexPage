export const RUNTIME_MEDIA_CHUNK = 256 * 1024;
export const MAX_RUNTIME_MEDIA = 128 * 1024 * 1024;

// The host keeps one verified snapshot per requested asset until the reader closes.
export async function openRuntimeMedia(loadAsset, id) {
  let media = await loadAsset(id);
  if (!media) return null;
  let { bytes } = media;
  const { type } = media;
  media = null;
  let offset = 0;
  return Object.freeze({
    type,
    size: bytes.length,
    next() {
      if (!bytes || offset >= bytes.length) return null;
      const chunk = bytes.subarray(offset, offset + RUNTIME_MEDIA_CHUNK);
      offset += chunk.length;
      return chunk.toString('base64');
    },
    close() { bytes = null; },
  });
}

// Browser side: read one bounded response at a time and release the host reader on every exit.
export async function loadRuntimeMedia(view, reader, signal) {
  if (!reader) return null;
  const { size, type } = reader;
  let cancel;
  const aborted = signal && new Promise((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_RUNTIME_MEDIA ||
        !/^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/(?:mp4|webm))$/.test(type)) {
      throw new TypeError('Invalid runtime media metadata');
    }
    const chunks = [];
    for (let offset = 0; offset < size; offset += RUNTIME_MEDIA_CHUNK) {
      signal?.throwIfAborted();
      const response = Promise.resolve().then(() => reader.next());
      const encoded = await (aborted ? Promise.race([response, aborted]) : response);
      signal?.throwIfAborted();
      const length = Math.min(RUNTIME_MEDIA_CHUNK, size - offset);
      if (typeof encoded !== 'string' || encoded.length !== Math.ceil(length / 3) * 4) {
        throw new TypeError('Invalid runtime media chunk');
      }
      const bytes = typeof view.Uint8Array?.fromBase64 === 'function'
        ? view.Uint8Array.fromBase64(encoded)
        : Uint8Array.from(view.atob(encoded), character => character.charCodeAt(0));
      if (bytes.length !== length) throw new TypeError('Incomplete runtime media chunk');
      chunks.push(bytes);
    }
    return new view.Blob(chunks, { type });
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    await reader.close();
  }
}
