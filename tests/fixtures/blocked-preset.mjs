// Loaded only by the isolated WebView2 close fixture. Never reach the network.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
globalThis.fetch = async () => {
  await writeFile(join(process.argv[2], 'download-started'), 'offline');
  await new Promise(done => setTimeout(done, 30000));
  return new Response('{}', { status: 404 });
};
