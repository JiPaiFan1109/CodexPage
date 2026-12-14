// Test exactly what the Windows share dialog will see on a fresh installation.
// Use only the staged runtime and a disposable workspace. Never contact the service.
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = resolve(process.argv[2]);
const modulePath = name => join(app, 'engine', 'minecodex', name);
const { readCloudConfig } = await import(pathToFileURL(modulePath('cloud-share.mjs')));
const { createWorkStore } = await import(pathToFileURL(modulePath('work-store.mjs')));

const state = await mkdtemp(join(tmpdir(), 'codexpage-share-check-'));
try {
  const config = await readCloudConfig(state);
  if (!config.available || !config.key || config.urls.length !== 1 ||
      config.urls[0] !== 'https://codexpage-share.jipaifanyyds.workers.dev') {
    throw new Error('The official installer needs the public MineCodex upload configuration.');
  }
  const { id } = await createWorkStore(state).create({
    v: 1, meta: { name: 'Share check' }, theme: {}, assets: [],
    layers: [{ id: 'greeting', type: 'text', props: { text: 'Hello' } }],
  });
  const worker = spawnSync(process.execPath, [modulePath('editor-worker.mjs'), state], {
    encoding: 'utf8', windowsHide: true, timeout: 30000,
    input: JSON.stringify({ kind: 'share-info', id }) + '\n',
  });
  const reply = worker.status === 0 && JSON.parse(worker.stdout.trim());
  if (!reply?.ok || !reply.data?.cloud?.available || !reply.data.cloud.hasKey) {
    throw new Error('A fresh installation would prompt for an upload key.');
  }
  console.log('PASS packaged MineCodex can share without manual configuration');
} finally {
  await rm(state, { recursive: true, force: true });
}
