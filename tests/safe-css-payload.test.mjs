import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compileSafeCss } from '../engine/assets/safe-css-validator.mjs';
import { loadTheme, loadPayload, refreshWallpaperPayload } from '../engine/scripts/injector.mjs';

test('only the compiled local theme rules reach the renderer and affect the revision', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'test-css-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  await copyFile(new URL('../engine/assets/demo-background.png', import.meta.url), join(dir,'test.png'));
  await writeFile(join(dir, 'theme.json'), JSON.stringify({schemaVersion:1, image:'test.png'}));
  const plain = await loadPayload(dir);
  const css = '[data-ds-part="sidebar"]:hover { color: #123456; }';
  await writeFile(join(dir,'theme.css'), css);
  const styled = await refreshWallpaperPayload(dir, plain);
  assert.notEqual(styled.revision, plain.revision);
  assert.ok(styled.payload.includes(JSON.stringify(compileSafeCss(css)).slice(1,-1)));
  assert.match(styled.payload, /#123456 !important/);
  assert.doesNotMatch(plain.payload, /@layer dreamskin-community/);
  const candidate = { ...await loadTheme(dir), safeCssRuntime:'body { display: none }' };
  assert.equal((await loadPayload(dir, candidate)).revision, styled.revision);
  await writeFile(join(dir,'theme.css'), 'body { color: #ffffff; }');
  await assert.rejects(refreshWallpaperPayload(dir, styled, null, true));
  await rm(join(dir,'theme.css'));
  assert.equal((await refreshWallpaperPayload(dir, styled)).revision, plain.revision);
});

test('theme compilation retains the existing selector, resource and size restrictions', () => {
  for (const input of ['@import "https://example.invalid";', '/*x*/', 'body { color: red; }',
    ...['color:url(x)', 'background-image:url(x)', 'color:expression(x)', 'opacity:0', 'color:red !important',
      'color:\\000072ed', 'color:rgb((1 2 3))'].map(decl => '[data-ds-part="root"] {' + decl + '}'),
    '[data-ds-part="root"] { color:#123456; }'.repeat(129), ' '.repeat(262145)]) {
    assert.throws(() => compileSafeCss(input));
  }
});
