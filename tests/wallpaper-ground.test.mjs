// Codex paints the ground of its main area on an empty box and has changed twice how it does that.
// Each time the wallpaper was gone everywhere but in the side bar. A new name must not matter again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { makeFixture, fixture } from './support/renderer-fixture.mjs';

const read = name => fs.readFile(new URL(`../engine/assets/${name}`, import.meta.url), 'utf8');

test('the ground of the main area never covers the wallpaper, whatever Codex calls it', { skip: process.platform !== 'win32' }, async () => {
  const edge = path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
  await fs.access(edge);
  fixture.template = await read('renderer-inject.js');
  const payload = makeFixture().payloadFor({}, await read('earth-background.css'));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'skin-ground-'));
  try {
    const file = path.join(directory, 'ground.html');
    await fs.writeFile(file, `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><style>
        body { margin:0; }
        #frame { position:relative; height:600px; width:1000px; }
        main { position:absolute; inset:36px 0 0 260px; }
        .ground { position:absolute; inset:0 0 0 260px; pointer-events:none; }
        .own { background:#181818; }
        .before::before, .after::after { content:""; position:absolute; inset:0; z-index:-1; background:#181818; }
        .panel { position:absolute; inset:36px 0 0 700px; background:#181818; }
        .line { position:absolute; inset:36px 0 auto 260px; height:1px; background:#404040; }
        .settings { position:absolute; inset:36px 0 0 260px; background:#181818; }
        .cover { position:absolute; inset:0; pointer-events:none; background:#00000080; }
        .raised { z-index:50; }
      </style></head><body><div id="root"></div><pre id="result"></pre><script>
      const shell = ([ground, main = '']) => '<div id="frame" data-app-shell-frame>' + ground + '<div class="panel" data-keep></div><div class="line" data-keep></div>'
        + '<div class="settings" data-keep><p>Settings</p></div><div class="cover raised" data-keep></div>'
        + '<div><main class="main-surface" style="' + main + '">Native text</main></div><div class="cover" data-keep></div></div>';
      const cases = {
        'Codex 26.1215': ['<div data-app-shell-surface-backing class="ground own" data-ground></div>'],
        'Codex 26.1218': ['<div data-app-shell-surface-backing class="ground before" data-ground></div>'],
        'another name': ['<div class="ground own" data-ground></div>'],
        'another name and layer': ['<div class="ground before after" data-ground></div>'],
        'numbered layers': ['<div class="ground own" style="z-index:1" data-ground></div>', 'z-index:2'],
      };
      const colors = node => [null, '::before', '::after'].map(part => getComputedStyle(node, part).backgroundColor);
      const results = {};
      document.getElementById('root').innerHTML = shell(cases['another name']);
      ${payload.replaceAll('</script', '<\\/script')};
      (async () => {
        for (const [name, ground] of Object.entries(cases)) {
          document.getElementById('root').innerHTML = shell(ground);
          await new Promise(resolve => setTimeout(resolve, 600));
          results[name] = { ground: colors(document.querySelector('[data-ground]')),
            kept: Array.from(document.querySelectorAll('[data-keep]'), node => colors(node)[0]), text: document.querySelector('main').textContent };
        }
        document.getElementById('result').textContent = JSON.stringify(results);
      })();
      </script></body></html>`);
    const run = spawnSync(edge, ['--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--window-size=1000,700',
      '--virtual-time-budget=8000', '--user-data-dir=' + path.join(directory, 'profile'), '--dump-dom', pathToFileURL(file).href], {
      encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    const match = run.stdout.match(/<pre id="result">([^<]+)<\/pre>/);
    assert.ok(match, 'Headless browser did not finish the fixture');
    const results = JSON.parse(match[1]);
    assert.equal(Object.keys(results).length, 5);
    for (const [name, result] of Object.entries(results)) {
      assert.deepEqual(result.ground, Array(3).fill('rgba(0, 0, 0, 0)'), name);
      assert.deepEqual(result.kept, ['rgb(24, 24, 24)', 'rgb(64, 64, 64)', 'rgb(24, 24, 24)', 'rgba(0, 0, 0, 0.5)', 'rgba(0, 0, 0, 0.5)'],
        `${name}: a side panel, a line, the settings and the shade behind a dialog, wherever it stands, keep their colour`);
    }
  } finally {
    // Only remove the temporary directory created by this test.
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith('skin-ground-'));
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
