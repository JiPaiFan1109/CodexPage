// Run from current/ with an empty temporary output folder and trusted source snapshots.
// Each time and peak memory observation uses a fresh Node process.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [playwright, executablePath, output, oldCommit] = process.argv.slice(2);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const elapsed = start => Math.round((performance.now()-start)*10) / 10;
async function sample(root, dir, kind) {
  const engine = file => import(pathToFileURL(join(root, 'engine/scripts', file)));
  const { loadPayload } = await engine('injector.mjs');
  const { installVideoBlob } = await engine('video-blob.mjs');
  const size = 32 * 1024 * 1024;
  const video = { url: 'http://127.0.0.1:4567/' + 'b'.repeat(64) + '/video.mp4',
    fileSize: size, fileSha256: 'a'.repeat(64), persistentCache: false };
  if (kind === 'videoRead') {
    const hash = createHash('sha256');
    const chunk = Buffer.alloc(65536, 97);
    for (let i = 0; i < size; i += chunk.length) hash.update(chunk);
    video.fileSha256 = hash.digest('hex');
    globalThis.fetch = async () => {
      let bytes = 0;
      return new Response(new ReadableStream({ pull(controller) {
        if (bytes >= size) return controller.close();
        controller.enqueue(new Uint8Array(chunk));
        bytes += chunk.length;
      }}), { headers: { 'content-length': String(size) } });
    };
    await new Response('warmup').text();
  }
  global.gc();
  const start = performance.now();
  if (kind === 'videoRead') {
    let seen;
    const stop = new Error('stop-after-hash');
    await assert.rejects(installVideoBlob({ async evaluate(code) {
      if (code.includes('return { token:')) return { token: 'fixture', present: false };
      if (code.includes('s.videoUpload = {')) {
        seen = { ms: elapsed(start), peakKiB: process.resourceUsage().maxRSS };
        throw stop;
      }
    }}, video), e => e === stop);
    assert.ok(seen);
    return seen;
  }
  const state = await loadPayload(dir, null, kind === 'video' ? video : null, { verifyOnly: kind === 'verify' });
  return { ms: elapsed(start), peakKiB: process.resourceUsage().maxRSS,
    scriptBytes: Buffer.byteLength(state.payload ?? ''), image: state.theme.artKey };
}
if (playwright === '--sample') {
  console.log(JSON.stringify(await sample(executablePath, output, oldCommit)));
  process.exit(0);
}
assert.match(oldCommit, /^[a-f0-9]{7,40}$/);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const roots = { before: join(output,'baseline'), after: process.cwd() };
for (const file of ['scripts/injector.mjs', 'scripts/image-metadata.mjs', 'scripts/video-blob.mjs',
  'scripts/video-cache.mjs', 'assets/renderer-inject.js', 'assets/earth-background.css',
  'assets/selectors.json', 'assets/safe-css-validator.mjs']) {
  await mkdir(join(roots.before, 'engine', file.split('/')[0]), { recursive: true });
  await writeFile(join(roots.before, 'engine', file), execFileSync('git', ['show', oldCommit + ':engine/' + file]));
}
const dir = join(output, 'sample');
await mkdir(dir);
const browser = await chromium.launch({ executablePath, headless: true });
let art, pixels, edge;
try {
  edge = browser.version();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.route('**/*', route => route.abort());
  art = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600; canvas.height = 900;
    const g = canvas.getContext('2d');
    const pixels = g.createImageData(1600,900);
    let seed = 1024;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      pixels.data[i] = seed >>> 24;
      pixels.data[i+1] = (seed >>> 16) & 255;
      pixels.data[i+2] = (seed >>> 8) & 255;
      pixels.data[i+3] = 255;
    }
    g.putImageData(pixels,0,0);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  await writeFile(join(dir,'wall.png'), art);
  await writeFile(join(dir,'theme.json'), JSON.stringify({schemaVersion:1, image:'wall.png', imageOpacity:.89}));
  pixels = {};
  for (const [id, root] of Object.entries(roots)) {
    const { loadPayload } = await import(pathToFileURL(join(root, 'engine/scripts/injector.mjs')));
    const { payload } = await loadPayload(dir);
    for (const mode of ['light','dark']) {
      await page.setContent('<html class="electron-' + mode + '"><body style="margin:0"><main class="main-surface">同一张壁纸</main></body></html>');
      await page.evaluate(code => (0,eval)(code), payload);
      await page.evaluate(() => document.querySelector('img').decode());
      const hash = digest(await page.screenshot());
      if (id === 'before') pixels[mode] = hash;
      else assert.equal(hash, pixels[mode], mode + ' output changed');
      await page.evaluate(() => window.__CODEX_DREAM_SKIN_STATE__.cleanup());
    }
  }
} finally { await browser.close(); }
const result = { oldCommit, node: process.version, edge, artworkBytes: art.length, pixels, samples: {}, medians: {} };
for (const kind of ['verify','image','video','videoRead']) {
  const samples = result.samples[kind] = { before: [], after: [] };
  for (let round = 0; round < 8; round++) {
    for (const id of round % 2 ? ['before','after'] : ['after','before']) {
      const run = JSON.parse(execFileSync(process.execPath, ['--expose-gc',fileURLToPath(import.meta.url),
        '--sample',roots[id],dir,kind], { encoding:'utf8', windowsHide:true }));
      if (kind !== 'videoRead') assert.equal(run.image,digest(art).slice(0,20));
      if (round) samples[id].push(run);
    }
  }
  result.medians[kind] = {};
  for (const [id, runs] of Object.entries(samples)) {
    const median = key => runs.map(r => r[key]).sort((a,b)=>a-b)[3];
    result.medians[kind][id] = { ms: median('ms'), peakMiB: Math.round(median('peakKiB')/102.4)/10, scriptBytes: runs[0].scriptBytes };
  }
  console.log(kind, result.medians[kind]);
  await writeFile(join(output,'startup-bench.json'),JSON.stringify(result,null,2)+'\n');
}
