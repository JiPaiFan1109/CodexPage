// Runs the local CodexPage cloud stand-in for PowerShell tests. Prints {"url","key"} and stops when stdin closes.
// With a state root argument it also saves a work with a picture there and prints its id.
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createAssetStore } from '../../engine/minecodex/asset-store.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
import { startCloudServer, uploadKey } from './cloud-share-server.mjs';

const server = await startCloudServer();
const result = { url: server.url, key: uploadKey().key };
const [stateRoot] = process.argv.slice(2);
if (stateRoot) {
  const file = join(stateRoot, 'picture.png');
  await writeFile(file, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), randomBytes(2 * 1024 * 1024)]));
  const asset = await createAssetStore(stateRoot).importFile(file, ['image']);
  const created = await createWorkStore(stateRoot).create({ v: 1, meta: { name: '云端测试作品' }, theme: {},
    assets: [{ id: asset.id, name: '图片', kind: 'image', size: asset.size }], layers: [{ id: 'bg', type: 'media', props: { asset: asset.id } }] });
  result.workId = created.id;
}
process.stdout.write(JSON.stringify(result) + '\n');
process.stdin.resume();
process.stdin.on('end', async () => { await server.close(); process.exit(0); });
