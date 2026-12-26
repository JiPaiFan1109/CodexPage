import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { probeSession } from '../engine/scripts/injector.mjs';

const source = (await readFile(new URL('../engine/scripts/injector.mjs', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

const look = ({ marks = [], buttons = [true], ready = 'complete', starting = false, path = '/index.html', search = '?restoreLastRoute=1', protocol = 'app:', hidden = false } = {}) => {
  const node = visible => ({ closest: () => visible ? null : {}, checkVisibility: () => visible, matches: () => false, querySelectorAll: () => [] });
  const found = selector => marks.some(mark => selector.includes(mark));
  const document = {
    readyState: ready, visibilityState: hidden ? 'hidden' : 'visible',
    body: { hasAttribute: name => starting && name === 'data-desktop-starting' },
    querySelector: selector => found(selector) ? node(true) : null,
    querySelectorAll: selector => selector.startsWith('button')
      ? buttons.filter(button => (button !== 'disabled' || !selector.includes(':not(:disabled)')) &&
        (button !== 'aria-disabled' || !selector.includes(':not([aria-disabled="true"])'))).map(node) : found(selector) ? [node(true)] : [],
  };
  const location = { protocol, pathname: path, search };
  return probeSession({ evaluate: expression => vm.runInNewContext(expression, { document, location, URLSearchParams }) });
};

test('the page on which somebody signs in is told apart from everything else', async () => {
  const page = await look();
  assert.deepEqual([page.signIn, page.codex, page.appDocument, page.documentHidden], [true, false, true, false]);
  assert.equal((await look({ hidden: true })).documentHidden, true);
  assert.equal((await look({ marks: ['main, [role="main"]'] })).signIn, true, 'The welcome page after that has a main part');
  for (const [name, value] of Object.entries({
    'still starting': { starting: true }, 'still loading': { ready: 'interactive' }, 'nothing to click': { buttons: [] },
    'only hidden buttons': { buttons: [false] }, 'only buttons that wait': { buttons: ['disabled'] }, 'main screen without its sidebar': { marks: ['_MainContentSurface_'] },
    'main screen of a Codex with other marks': { marks: ['textarea'] }, 'settings': { marks: ['general-settings'] },
    'unavailable actions': { buttons: ['aria-disabled'] },
    'a different app document': { path: '/error.html' }, 'thread without the shell': { marks: ['thread-scroll-container'] },
    'shell header without content': { marks: ['app-shell-header-context-menu-surface'] },
    'textbox without the old composer': { marks: ['[role="textbox"]'] }, 'plain editor': { marks: ['[contenteditable="plaintext-only"]'] },
    'busy page with a cancel button': { marks: ['[role="progressbar"]'] },
    'small window': { search: '?initialRoute=%2Fspotlight' }, 'another window': { search: '?initialRoute=%2Fthread%2F1' },
    'web page': { protocol: 'https:' }, 'pet': { path: '/avatar-overlay-composition-surface.html', search: '' },
  })) assert.equal((await look(value)).signIn, false, name);
});

test('browser sign-in can show progress while cancellation is available', async () => {
  const buttons = ['disabled', true];
  const marks = ['[role="progressbar"]'];
  assert.equal((await look({ marks, buttons })).signIn, false);
  marks.push('[data-desktop-login-surface]');
  assert.equal((await look({ marks, buttons })).signIn, true);
  assert.equal((await look({ marks, buttons, starting: true })).signIn, false);
  assert.equal((await look({ marks, buttons: ['disabled'] })).signIn, false);
});

// Looks for the pages of Codex with a clock of its own. look(id, time) says what a page shows.
const connect = async (look, { ids = ['main'], timeout = 30000, offline = () => false } = {}) => {
  const body = source.slice(source.indexOf('async function connectCodexTargets('), source.indexOf('\nexport async function applyToSession('));
  let time = 0;
  const open = new Set();
  const context = vm.createContext({
    Date: { now: () => time }, setTimeout: (fn, delay) => { time += delay; fn(); }, CdpIdentityMismatchError: class extends Error {},
    listAppTargets: async () => {
      if (offline(time)) throw Error('No page list');
      return ids.map(id => ({ id }));
    }, cleanupExcludedSurface: async () => true,
    connectTarget: async ({ id }) => { const session = { id, close: () => open.delete(session) }; open.add(session); return session; },
    probeSession: async session => { time += 100; return look(session.id, time); },
  });
  vm.runInContext(body, context);
  try { return { connected: Array.from(await context.connectCodexTargets(1, timeout, 'browser', true), x => x.target.id), time }; }
  catch (error) { return { message: error.message, signIn: error.signIn && JSON.parse(JSON.stringify(error.signIn)), time, open: open.size }; }
};
const starting = { appDocument: true, codex: false }, asking = { ...starting, signIn: true, documentHidden: false };

test('a check does not wait for its whole time when somebody has to sign in', async () => {
  const waiting = await connect((_, time) => time < 8000 ? starting : asking);
  assert.deepEqual(waiting.signIn, [{ targetId: 'main', result: { documentHidden: false } }]);
  assert.ok(waiting.time > 13000 && waiting.time < 14500, String(waiting.time));
  assert.equal(waiting.open, 0);
  const hidden = await connect(() => ({ ...asking, documentHidden: true }));
  assert.equal(hidden.signIn[0].result.documentHidden, true, 'A window that is out of sight has to be brought forward');
  const short = await connect(() => asking, { timeout: 2500 });
  assert.ok(short.signIn && short.time < 2000, 'The manager looks for 2.5 seconds only');
  const beside = await connect(id => id === 'pet' ? { excludedPetSurface: true } : asking, { ids: ['pet', 'main'] });
  assert.deepEqual(beside.signIn.map(x => x.targetId), ['main']);
});

test('a page that only looks like it for a moment is waited for', async () => {
  const main = await connect((_, time) => time < 3000 ? starting : time < 6000 ? asking : { codex: true });
  assert.deepEqual(main.connected, ['main']);
  const flicker = await connect((_, time) => time % 4000 < 2500 ? asking : starting);
  assert.equal(flicker.signIn, undefined);
  assert.match(flicker.message, /No page matched the expected Codex shell markers/);
  const late = await connect((_, time) => time < 29000 ? starting : asking);
  assert.equal(late.signIn, undefined, 'The next check finds out');
  const signedIn = await connect(id => id === 'main' ? { codex: true } : asking, { ids: ['other', 'main'] });
  assert.deepEqual(signedIn.connected, ['main']);
});

test('different pages cannot add up their brief appearances into a sign-in wait', async () => {
  const result = await connect((id, time) => {
    if (time > 7000 && id === 'main') return { codex: true };
    return (time < 3400) === (id === 'splash') ? asking : starting;
  }, { ids: ['splash', 'main'] });
  assert.deepEqual(result.connected, ['main']);
  const interrupted = await connect((_, time) => time > 7000 ? { codex: true } : asking, {
    offline: time => time >= 3000 && time < 5500,
  });
  assert.deepEqual(interrupted.connected, ['main']);
});

test('a check reports it as such, and only a removal is an error', async () => {
  const body = source.slice(source.indexOf('async function runOneShot(options)'), source.indexOf('\nexport async function externalSourceUnavailable('));
  for (const [mode, fault] of [['verify', false], ['once', false], ['remove', false], ['verify', true]]) {
    const printed = [];
    const signIn = [{ targetId: 'main', result: { documentHidden: true } }];
    const context = vm.createContext({
      console: { log: line => printed.push(line) }, process: { exitCode: 0 },
      connectCodexTargets: async () => { throw Object.assign(Error('no page'), fault ? {} : { signIn }); },
    });
    vm.runInContext(body, context);
    const run = context.runOneShot({ mode, port: 9335, timeoutMs: 3000 });
    if (mode === 'remove' || fault) { await assert.rejects(run, /no page/); assert.equal(printed.length, 0); continue; }
    await run;
    assert.equal(printed.length, 1);
    assert.deepEqual(JSON.parse(printed[0]), { mode, port: 9335, signIn: true, targets: signIn });
    assert.equal(context.process.exitCode, 2);
  }
});
