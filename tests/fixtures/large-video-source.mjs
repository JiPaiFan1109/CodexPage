import { readFile } from 'node:fs/promises';

export async function largeVideoSource() {
  const source = await readFile('docs/media/earth-demo.mp4');
  // Make a multi-part MP4 with a non-aligned last chunk. A trailing ISO BMFF
  // "free" box extends the transfer without modifying the sample or its timing.
  const bytes = Buffer.alloc(128 * 1024 * 1024 - 257);
  source.copy(bytes);
  const padding = bytes.subarray(source.length);
  padding.writeUInt32BE(padding.length);
  padding.write('free', 4);
  for (let i = 8; i < padding.length; i++) padding[i] = i & 255;
  return { source, bytes };
}
