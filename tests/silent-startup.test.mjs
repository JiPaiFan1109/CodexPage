import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { CdpSession, parseArgs, probeSession, shouldShowOperationUi } from '../engine/scripts/injector.mjs';

test('automatic one-shot retries can run without an in-app status window',()=>{
  const options=parseArgs(['--once','--silent-ui','--browser-id','test-browser']);
  assert.equal(options.silentUi,true);
  assert.equal(shouldShowOperationUi(options),false);
});

test('explicit one-shot operations retain progress feedback',()=>{
  const options=parseArgs(['--once','--browser-id','test-browser']);
  assert.equal(shouldShowOperationUi(options),true);
});

test('read-only verification rejects flags that reload and apply the renderer',()=>{
  assert.throws(()=>parseArgs(['--verify','--reload','--browser-id','test-browser']),/--reload cannot be used with --verify/);
});

test('shell discovery requires an explicit browser identity and rejects conflicting modes and capture', () => {
  const identity = ['--port', '9335', '--browser-id', 'test-browser'];
  assert.equal(parseArgs(['--probe-shell', ...identity]).mode, 'probe-shell');
  for (const args of [[], ['--reload', ...identity], ['--once', ...identity], ['--screenshot', 'test.png', ...identity]]) {
    assert.throws(() => parseArgs(['--probe-shell', ...args]), /--probe-shell requires/);
  }
});

test('CDP sessions release event subscriptions and notify disconnect once', () => {
  const session = Object.create(CdpSession.prototype);
  let socketCloses = 0;
  Object.assign(session, { ws: { close() { socketCloses++; } }, pending: new Map(), listeners: new Map(), closed: false });
  let messages = 0;
  const listener = () => { messages++; };
  const event = { data: '{"method":"Page.frameNavigated","params":{}}' };
  session.on('Page.frameNavigated', listener);
  session.onMessage(event);
  session.off('Page.frameNavigated', listener);
  session.onMessage(event);
  assert.equal(messages, 1);
  let disconnected = 0;
  session.on('Disconnected', () => { disconnected++; });
  session.close();
  session.close();
  assert.equal(disconnected, 1);
  assert.equal(socketCloses, 1);
  assert.equal(session.listeners.size, 0);
});

test('shell probe reports the visible work scene independently of app identity', async () => {
  const probe = async ({ home, chat, settings, search = '' }) => {
    const node = visible => ({ closest: () => visible ? null : {}, checkVisibility: () => visible });
    const shell = { ...node(true), matches: () => false,
      querySelectorAll: selector => selector.includes('home-icon') ? [node(home)] : [node(chat)] };
    const document = {
      querySelector: () => shell,
      querySelectorAll: selector => selector.includes('settings-panel') ? [node(settings)] : [shell],
    };
    const location = { protocol: 'app:', pathname: '/index.html', search };
    return probeSession({ evaluate: expression => runInNewContext(expression, { document, location, URLSearchParams }) });
  };
  for (const [markers, scene] of [
    [{ home: true }, 'home'], [{ chat: true }, 'chat'], [{ home: true, chat: true }, null],
    [{ home: true, settings: true }, null], [{}, null],
    [{ home: true, search: '?initialRoute=/avatar-overlay' }, null],
  ]) {
    const result = await probe(markers);
    assert.equal(result.scene, scene);
    assert.equal(result.codex, !markers.search);
  }
  for (const [route, small] of [['/detached-window', true], ['/spotlight', true], ['/global-dictation', true], ['/global-dictation/setup', true],
    ['/thread/1', false], ['/space/abc?window=page', false], ['/spotlight-ideas', false]]) {
    const result = await probe({ home: true, search: '?initialRoute=' + encodeURIComponent(route) });
    assert.deepEqual([route, result.excludedPetSurface, result.codex, result.appDocument], [route, small, !small, !small]);
  }
});

test('read-only chat probe reports control structure without returning conversation content', async () => {
  const visible = { closest: () => null, checkVisibility: () => true };
  const button = (name, { hidden = false, disabled = false, type = 'button' } = {}) => ({
    ...visible,
    type,
    closest: () => hidden ? {} : null,
    getAttribute: key => key === 'aria-label' ? name : key === 'aria-disabled' && disabled ? 'true' : null,
    hasAttribute: key => key === 'aria-label',
    matches: () => false,
  });
  let controls = [button('Stop generating', { type: 'submit' }), button('Send message', { hidden: true })];
  const composer = { ...visible, querySelectorAll: () => controls };
  const backgroundComposer = { ...visible, querySelectorAll: () => [button('Send message')] };
  let scopedComposers = [composer];
  let finalMarkers = [];
  const sidebar = { querySelectorAll: () => [{}, {}] };
  const shell = { ...visible, matches: () => false,
    querySelectorAll: selector => {
      if (selector === '.thread-scroll-container') return [visible];
      if (selector.includes('data-local-conversation-final-assistant')) return finalMarkers;
      if (selector.includes('composer-surface-chrome')) return scopedComposers;
      return [];
    } };
  const document = {
    querySelector: selector => selector.includes('home-icon') ? null : sidebar,
    querySelectorAll: selector => {
      if (selector.includes('settings-panel')) return [];
      if (selector.includes('composer-surface-chrome')) return [backgroundComposer, ...scopedComposers];
      return [shell];
    },
  };
  const location = { protocol: 'app:', host: '-', pathname: '/thread/fixture-private-id', search: '' };
  const session = { evaluate: expression => runInNewContext(expression, { document, location, URLSearchParams }) };
  const result = await probeSession(session, true);
  assert.equal(result.scene, 'chat');
  assert.deepEqual(JSON.parse(JSON.stringify(result.structure)), {
    applicationHost: '-',
    indexDocument: false,
    routeSource: 'path',
    sidebarPresent: true,
    sidebarThreadLinkCount: 2,
    composerControlCount: 1,
    finalAssistantMarkerCount: 0,
    composerActions: [{ kind: 'stop', disabled: false, hasAccessibleLabel: true }],
  });
  assert.doesNotMatch(JSON.stringify(result), /fixture-private-id|Stop generating/);
  location.host = 'fixture-private-host';
  location.pathname = '/index.html';
  assert.equal((await probeSession(session, true)).structure.applicationHost, 'unrecognized');
  assert.equal((await probeSession(session, true)).structure.indexDocument, true);
  controls = [button('Send message', { disabled: true })];
  finalMarkers = [visible, { ...visible, closest: () => ({}) }];
  const after = await probeSession(session, true);
  assert.deepEqual(JSON.parse(JSON.stringify(after.structure.composerActions)),
    [{ kind: 'send', disabled: true, hasAccessibleLabel: true }]);
  assert.equal(after.structure.finalAssistantMarkerCount, 1);
  scopedComposers = [composer, backgroundComposer];
  assert.equal((await probeSession(session, true)).structure.composerActions.length, 0);
  assert.equal((await probeSession(session)).structure, undefined);
});
