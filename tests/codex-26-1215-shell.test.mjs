// Codex 26.1215 changed parts of its window that the wallpaper and the themes rely on.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { makeFixture, fixture } from './support/renderer-fixture.mjs';
import { mediaFilter } from '../engine/minecodex/static-layers.mjs';
import { opaqueImage } from '../engine/minecodex/runtime-work-store.mjs';

const read = name => fs.readFile(new URL(`../engine/assets/${name}`, import.meta.url), 'utf8');
fixture.template = await read('renderer-inject.js');
const contract = JSON.parse(await read('selectors.json'));
const css = await read('earth-background.css');

test('the appearance is read from data-theme when the old classes are gone', () => {
  for (const [named, system, expected] of [['dark', 'light', 'dark'], ['light', 'dark', 'light'], [null, 'dark', 'dark'], ['unknown', 'light', 'light']]) {
    const f = makeFixture({ nativeAppearance: system });
    f.rootClasses.values.clear();
    if (named) f.attrs.set('data-theme', named);
    vm.runInNewContext(f.payloadFor(), f.context);
    assert.equal(f.attrs.get('data-dream-shell'), expected, `data-theme=${named}`);
    const attribute = f.observers.find(x => x.options?.attributeFilter);
    assert.ok(attribute.options.attributeFilter.includes('data-theme'), 'Switching the appearance must be noticed');
  }
  const f = makeFixture({ nativeAppearance: 'light' });
  f.attrs.set('data-theme', 'dark');
  vm.runInNewContext(f.payloadFor(), f.context);
  assert.equal(f.attrs.get('data-dream-shell'), 'light', 'Older versions keep their class');
  for (const mode of ['dark', 'light']) {
    assert.match(contract.appearanceSignal[mode], new RegExp(`\\.electron-${mode}\\b`));
    assert.match(contract.appearanceSignal[mode], new RegExp(`\\[data-theme="${mode}"\\]`), 'Themes need the same signal for day and night');
  }
});

test('the start page is known in both modes of the app, and a conversation is not one', () => {
  const view = (prepare) => {
    const f = makeFixture({ generic: true, genericHome: true });
    prepare?.(f);
    vm.runInNewContext(f.payloadFor(), f.context);
    return f.attrs.get('data-dream-view');
  };
  const without = (f, ...hidden) => {
    const all = f.document.querySelectorAll, one = f.document.querySelector;
    const gone = selector => hidden.some(x => x === selector || (x === 'home-icon' && selector.includes(x)));
    f.document.querySelectorAll = selector => gone(selector) ? [] : all(selector);
    f.document.querySelector = selector => gone(selector) ? null : one(selector);
  };
  assert.equal(view(), 'home', 'Codex');
  assert.equal(view(f => without(f, 'home-icon')), 'home', 'ChatGPT has the element without the icon');
  assert.equal(view(f => without(f, 'home-icon', '[role="main"]')), 'page', 'Plug-ins and other pages');
  const thread = makeFixture();
  vm.runInNewContext(thread.payloadFor(), thread.context);
  assert.equal(thread.attrs.get('data-dream-view'), 'thread');
  // The page that was left stays in the document without a box.
  const behind = (f, ...selectors) => {
    const all = f.document.querySelectorAll;
    const kept = { nodeType: 1, getClientRects: () => [], getBoundingClientRect: () => ({ width: 0, height: 0 }), matches: () => false,
      closest: () => null, contains: () => false, getAttribute: () => null, setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [] };
    f.document.querySelectorAll = selector => selectors.includes(selector) ? [kept] : all(selector);
  };
  assert.equal(view(f => behind(f, '.thread-scroll-container')), 'home', 'The last conversation is only kept behind the start page');
  assert.equal(view(f => { without(f, 'home-icon'); behind(f, '.thread-scroll-container', '[role="main"]'); }), 'page', 'Both are kept behind a plug-in page');
  const f = makeFixture({ settingsPanel: true });
  vm.runInNewContext(f.payloadFor(), f.context);
  assert.equal(f.attrs.get('data-dream-view'), 'page');
  f.window.__CODEX_DREAM_SKIN_STATE__.cleanup();
  assert.ok(![...f.attrs.keys()].some(name => name.startsWith('data-dream-')), 'Nothing may stay behind');
});

test('native surfaces of the new window no longer cover the wallpaper', () => {
  for (const part of ['[data-app-shell-fade]', '[class*="shiftWithTranscript"]::before', '[class*="shiftWithTranscript"]::after',
    'aside[data-app-shell-focus-area="right-panel"]', '[class*="h-(--app-shell-application-menu-height)"]', '[data-composer-body]', '[data-composer-utility-rail]']) {
    assert.ok(css.includes(part), `Missing rule for ${part}`);
  }
  assert.ok(!css.includes(':has('), 'The wallpaper style is evaluated for every typed character');
});

test('a filter that changes nothing is left out, any other keeps its order', () => {
  assert.equal(mediaFilter({ bright: 1, sat: 1, hue: 0, blur: 0 }), 'none');
  assert.equal(mediaFilter({ bright: .81, sat: 1, hue: 0, blur: 0 }), 'brightness(0.81)');
  assert.equal(mediaFilter({ bright: .8, sat: 1.2, hue: 10, blur: 4 }), 'brightness(0.8) saturate(1.2) hue-rotate(10deg) blur(4px)');
});

test('only pictures that say so themselves count as covering what is behind them', () => {
  const webp = (kind, at20 = 0, at24 = 0) => { const b = Buffer.alloc(40); b.write('RIFF', 0, 'latin1'); b.write('WEBP', 8, 'latin1'); b.write(kind, 12, 'latin1'); b[20] = at20; b[24] = at24; return b; };
  const png = (color, ...chunks) => Buffer.concat([Buffer.alloc(25), Buffer.from([color]), Buffer.alloc(7), ...chunks.map(([name, size]) => { const b = Buffer.alloc(12 + size); b.writeUInt32BE(size, 0); b.write(name, 4, 'latin1'); return b; })]);
  const cases = [
    ['image/jpeg', Buffer.alloc(0), true], ['image/webp', webp('VP8 '), true], ['image/webp', webp('VP8L', 0x2f), true], ['image/webp', webp('VP8L', 0x2f, 0x10), false],
    ['image/webp', webp('VP8X'), true], ['image/webp', webp('VP8X', 0x10), false], ['image/webp', webp('????'), false], ['image/webp', Buffer.alloc(4), false],
    ['image/png', png(2, ['IDAT', 4]), true], ['image/png', png(3, ['PLTE', 3], ['tRNS', 1], ['IDAT', 4]), false], ['image/png', png(3, ['PLTE', 3], ['IDAT', 4]), true],
    ['image/png', png(6, ['IDAT', 4]), false], ['image/png', png(4, ['IDAT', 4]), false], ['image/png', png(2), false], ['image/gif', Buffer.alloc(64), false],
  ];
  for (const [type, bytes, expected] of cases) assert.equal(opaqueImage(type, bytes), expected, `${type} ${bytes.toString('latin1', 12, 16)}`);
});
