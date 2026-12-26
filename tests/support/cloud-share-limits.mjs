// The release ships cloud-share.mjs without the Worker. Keep the wire limits in the shipped file
// generated from the same exports used by the in-memory service in the Node tests.
import { readFile, writeFile } from 'node:fs/promises';
import { CHUNK, MAX_ASSETS, MAX_WORK_BYTES, MAX_WORK_JSON } from '../../cloud/minecodex-share/src/worker.mjs';

export const clientLimits = [
  `export const MAX_CLOUD_WORK_BYTES = ${MAX_WORK_BYTES};`,
  `const MAX_ASSETS = ${MAX_ASSETS};`,
  `const SHARE_PART = ${CHUNK};`,
  `const MAX_WORK_JSON = ${MAX_WORK_JSON};`,
].join('\n');

if (process.argv[1] === import.meta.filename) {
  const file = new URL('../../engine/minecodex/cloud-share.mjs', import.meta.url);
  const source = await readFile(file, 'utf8');
  const block = /^export const MAX_CLOUD_WORK_BYTES = [\s\S]*?^const MAX_WORK_JSON = \d+;$/m;
  if (!block.test(source)) throw new Error('Missing generated share limits');
  const updated = source.replace(block, clientLimits.replaceAll('\n', source.includes('\r\n') ? '\r\n' : '\n'));
  if (updated !== source) await writeFile(file, updated);
}
