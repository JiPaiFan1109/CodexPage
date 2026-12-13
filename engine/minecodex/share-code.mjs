import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { validateWork } from './schema.mjs';

export const MAX_SHARE_CHARS = 64 * 1024;
export const MAX_SHARE_JSON_BYTES = 512 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function withoutEmbeddedMedia(work) {
  return { ...work, assets: work.assets.map(({ data, ...asset }) => asset) };
}

export function encodeWork(input) {
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  const work = withoutEmbeddedMedia(result.work);
  const json = Buffer.from(JSON.stringify(work), 'utf8');
  if (json.length > MAX_SHARE_JSON_BYTES) throw new RangeError('Work exceeds the share JSON limit');
  const code = `MC1.${deflateRawSync(json).toString('base64url')}`;
  if (code.length > MAX_SHARE_CHARS) throw new RangeError('Work exceeds the share code limit');
  return code;
}

function decodePayload(input) {
  if (typeof input !== 'string') throw new TypeError('Share code must be text');
  if (input.length > MAX_SHARE_CHARS) throw new RangeError('Share code exceeds the input limit');
  const code = input.trim();
  const prefix = code.slice(0, 4);
  if (prefix !== 'MC1.' && prefix !== 'MC0.') throw new TypeError('Unsupported share code version');
  const payload = code.slice(4);
  if (!/^[A-Za-z0-9_-]+$/.test(payload)) throw new TypeError('Share code must use unpadded Base64URL');
  const bytes = Buffer.from(payload, 'base64url');
  if (bytes.toString('base64url') !== payload) throw new TypeError('Share code contains noncanonical Base64URL');
  if (prefix === 'MC0.') return bytes;

  let result;
  try {
    result = inflateRawSync(bytes, { maxOutputLength: MAX_SHARE_JSON_BYTES, info: true });
  } catch (error) {
    if (error.code === 'ERR_BUFFER_TOO_LARGE') throw new RangeError('Decompressed work exceeds the share JSON limit');
    throw new TypeError('Share code contains invalid compressed data');
  }
  if (result.engine.bytesWritten !== bytes.length) throw new TypeError('Share code contains trailing compressed data');
  return result.buffer;
}

export function decodeWork(input) {
  try {
    const raw = decodePayload(input);
    const parsed = JSON.parse(utf8.decode(raw));
    const result = validateWork(parsed);
    return { ...result, work: result.ok ? withoutEmbeddedMedia(result.work) : null };
  } catch (error) {
    return { ok: false, work: null, errors: [error.message] };
  }
}
