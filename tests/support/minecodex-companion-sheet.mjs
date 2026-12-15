import { crc32, deflateSync } from 'node:zlib';

export function chunk(kind, data = Buffer.alloc(0)) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(kind, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), data.length + 8);
  return bytes;
}

// Deterministic RGBA masks. No downloaded characters or image libraries.
export function png({ width = 1536, height = 1872, mode = '', color = 0x60, extra, rows } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = mode === 'rgb' ? 2 : 6;
  header[12] = Number(mode === 'interlaced');
  const stride = 1536 * 4 + 1;
  const raw = Buffer.alloc(1872 * stride + (mode === 'overflow' ? 1 : 0));
  function pixel(x, y) { return y * stride + x * 4 + 1; }
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < (rows?.[row] ?? 6); col++) {
      if (mode === 'missing' && row === 2 && col === 1) continue;
      const jump = row === 4 && mode !== 'flat' ? [0, 3, 9, 19, 8, 0][col] : 0;
      const x = 192 * col + 64 + (mode === 'slide' ? col : 0);
      const y = 208 * row + 90 - jump;
      const w = 40 + (mode === 'repeat' || mode === 'slide' ? 0 : col);
      for (let i = 0; i < 36; i++) {
        raw.fill(Buffer.from([color, row, 0x33, 255]), pixel(x, y + i), pixel(x + w, y + i));
      }
    }
  }
  if (mode === 'margin') raw[pixel(3, 30) + 3] = 1;
  if (mode === 'reserve') raw[pixel(7 * 192, 220) + 3] = 1;
  if (mode === 'filter') raw[0] = 5;
  if (mode === 'matte') for (let i = 0; i < 1872; i++) raw.fill(255, i * stride + 1, (i + 1) * stride);
  const image = deflateSync(raw, { level: 1 });
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    ...(extra ? [extra] : []), chunk('IDAT', image.subarray(0, 45)), chunk('IDAT', image.subarray(45)), chunk('IEND')]);
}
