import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

test('native light and dark text stays readable over the opposite wallpaper extremes', {
  skip: process.platform !== 'win32',
}, async () => {
  const edge = path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
  await fs.access(edge);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'skin-contrast-'));
  try {
    const css = await fs.readFile(new URL('../engine/assets/earth-background.css', import.meta.url), 'utf8');
    const file = path.join(directory, 'contrast.html');
    // The backing is painted twice: on itself until Codex 26.1215, by a pseudo-element since 26.1218.
    await fs.writeFile(file, `<!doctype html><html data-dream-skin="active"><head><style>
        .backing-test::before { content:""; position:absolute; inset:0; z-index:-1; background:#181818; }
        ${css}</style></head>
      <body><div id="codex-dream-skin-image"></div><div id="codex-dream-skin-video-frame"></div><div id="codex-dream-skin-video-overlay"></div>
      <div data-app-shell-frame style="background-image:linear-gradient(#18181880,#18181880)">
        <div data-app-shell-surface-backing class="backing-test" aria-hidden="true" style="background-color:#181818"></div>
        <main class="main-surface">Native text
          <div data-ds-part="message" data-message-author-role="assistant"></div>
          <div data-ds-part="message" data-local-conversation-final-assistant></div>
          <div data-ds-part="message" data-message-author-role="user"></div>
          <div data-ds-part="message"></div>
          <div data-ds-part="composer" class="HomeComposer-test"><fieldset><div><div data-composer-body style="background:#363636"></div></div></fieldset></div>
        </main>
      </div><pre id="result"></pre><script>
      const results = [];
      const rgb = value => value.match(/[\\d.]+/g).map(Number);
      const luminance = channels => channels.slice(0, 3).map(v => {
        const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
      }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
      for (const [mode, foreground, artwork, view, video] of [['light', 0, 0], ['dark', 255, 255],
        ['light', 0, 0, 'home'], ['light', 0, 0, 'thread', 'playing'], ['dark', 255, 255, 'thread', 'playing'], ['dark', 255, 0, 'home', 'playing']]) {
        document.documentElement.setAttribute('data-dream-shell', mode);
        document.documentElement.setAttribute('data-dream-view', view || '');
        document.documentElement.setAttribute('data-dream-video-state', video || '');
        document.body.style.color = 'rgb(' + [foreground, foreground, foreground].join(',') + ')';
        const image = document.getElementById(video ? 'codex-dream-skin-video-frame' : 'codex-dream-skin-image');
        document.getElementById('codex-dream-skin-video-overlay').style.transition = 'none';
        image.style.background = 'rgb(' + [artwork, artwork, artwork].join(',') + ')';
        const filter = getComputedStyle(image).filter;
        const brightness = filter.match(/brightness\\(([\\d.]+)\\)/)?.[1] ?? 1;
        const overlay = rgb(getComputedStyle(document.getElementById('codex-dream-skin-video-overlay')).backgroundColor);
        const alpha = overlay[3] ?? 1;
        const background = overlay.slice(0, 3).map(v => v * alpha + artwork * brightness * (1 - alpha));
        const text = rgb(getComputedStyle(document.querySelector('main')).color);
        const a = luminance(text), b = luminance(background);
        const frame = getComputedStyle(document.querySelector('[data-app-shell-frame]'));
        const [backing, backingLayer] = ['', '::before'].map(part => getComputedStyle(document.querySelector('[data-app-shell-surface-backing]'), part));
        const surfaces = Array.from(document.querySelectorAll('[data-ds-part="message"]'), x => getComputedStyle(x).backgroundColor);
        const composer = document.querySelector('[data-ds-part="composer"]');
        const composers = [composer, composer.querySelector('[data-composer-body]')].map(x => getComputedStyle(x).backgroundColor);
        // Native secondary text: the ink at 65 % over whatever is behind it.
        const soft = luminance(background.map((v, i) => (mode === 'light' ? [26, 28, 31] : [255, 255, 255])[i] * .65 + v * .35));
        const ink = luminance(mode === 'light' ? [26, 28, 31] : [255, 255, 255]);
        results.push({mode, view, video, filter, background, strength: brightness * (1 - alpha),
          secondary: (Math.max(soft, b) + .05) / (Math.min(soft, b) + .05), nativeInk: (Math.max(ink, b) + .05) / (Math.min(ink, b) + .05), foreground, surfaces, composers, frameImage: frame.backgroundImage, backingColor: backing.backgroundColor, backingLayer: backingLayer.content + backingLayer.backgroundColor,
          nativeText: text, contrast: (Math.max(a,b) + .05) / (Math.min(a,b) + .05)});
      }
      document.getElementById('result').textContent = JSON.stringify(results);
      </script></body></html>`);
    const run = spawnSync(edge, ['--headless', '--disable-gpu', '--no-first-run',
      '--disable-background-networking', '--user-data-dir=' + path.join(directory, 'profile'),
      '--dump-dom', pathToFileURL(file).href], {
      encoding: 'utf8', timeout: 45000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    const match = run.stdout.match(/<pre id="result">([^<]+)<\/pre>/);
    assert.ok(match, 'Headless browser did not execute the contrast fixture');
    const results = JSON.parse(match[1]);
    assert.equal(results.length, 6);
    const of = (mode, view, video) => results.find(x => x.mode === mode && x.view === view && x.video === video);
    // A light window used to show a fifth of the wallpaper. Keep it visible, and its text readable even on black.
    assert.ok(of('light').strength >= .4 && of('light').nativeInk >= 4.5, 'conversation: ' + JSON.stringify(of('light')));
    assert.ok(of('light', 'home').strength >= .55 && of('light', 'home').nativeInk >= 2.95, 'start page: ' + JSON.stringify(of('light', 'home')));
    assert.ok(of('light').secondary >= 3, 'secondary text: ' + JSON.stringify(of('light')));
    assert.deepEqual(of('light', 'thread', 'playing').background, of('light').background, 'A video and a picture look the same');
    // A playing dark video has no filter, so that the graphics driver can show it directly. The result must not change.
    assert.equal(of('dark', 'thread', 'playing').filter, 'none');
    of('dark', 'thread', 'playing').background.forEach((value, i) => assert.ok(Math.abs(value - of('dark').background[i]) < .6, 'Dark video over white'));
    [3 * .58, 8 * .58, 18 * .58].forEach((value, i) => assert.ok(Math.abs(value - of('dark', 'home', 'playing').background[i]) < .6, 'Dark video over black'));
    for (const result of results) {
      const clear = 'rgba(0, 0, 0, 0)';
      const white = 'rgba(255, 255, 255, 0.34)';
      const dark = 'rgba(8, 15, 26, 0.34)';
      assert.deepEqual(result.surfaces, result.mode === 'light' ? [clear, clear, white, white] : Array(4).fill(dark));
      assert.equal(result.backingColor, 'rgba(0, 0, 0, 0)', 'Opaque workspace backing covers the wallpaper');
      assert.equal(result.backingLayer, '""rgba(0, 0, 0, 0)', 'The opaque layer of the workspace backing covers the wallpaper');
      assert.equal(result.frameImage, 'none', 'Native window gradient dims the wallpaper twice');
      assert.match(result.composers[0], result.view === 'thread' ? /, 0\.93\)$/ : /, 0\.[78]\d*\)$/, 'The composer lost its own ground');
      assert.equal(result.composers[1], clear, 'The native ground of the composer hides the wallpaper');
      assert.deepEqual(result.nativeText.slice(0,3), Array(3).fill(result.foreground), 'Native text color changed');
      assert.ok(result.contrast >= (result.view === 'home' ? 3 : 4.5), result.mode + ' wallpaper contrast was ' + result.contrast.toFixed(2));
    }
  } finally {
    // Only remove the temporary directory created by this test.
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith('skin-contrast-'));
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
