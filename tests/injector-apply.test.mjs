import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { applyToSession, CdpSession, reapplyToSession, reloadAndWaitForPage } from '../engine/scripts/injector.mjs';
test('applying visual styles does not disable the app content security policy',async()=>{
  const context=vm.createContext({});
  const session={send(){throw new Error('Security policy must remain enforced');},evaluate:async expression=>expression.includes('excludedPetSurface') ? {codex:true} : vm.runInContext(expression,context)};
  assert.equal(await applyToSession(session,'2 + 3'),5);
});
test('reload observes early page-load signals and removes the listener on every exit', async () => {
  let listener;
  const session = {
    on(event, callback) {
      assert.equal(event, 'Page.loadEventFired');
      listener = callback;
      return () => { listener = undefined; };
    },
    async send(command, options) {
      assert.equal(command, 'Page.reload');
      assert.deepEqual(options, { ignoreCache: true });
      assert.equal(typeof listener, 'function');
      listener();
    },
  };
  assert.equal(await reloadAndWaitForPage(session, 25), 'event');
  assert.equal(listener, undefined);
  session.send = async () => {};
  assert.equal(await reloadAndWaitForPage(session, 5), 'timeout');
  assert.equal(listener, undefined);
  session.send = async () => { throw Error('reload failed'); };
  await assert.rejects(reloadAndWaitForPage(session, 25), /reload failed/);
  assert.equal(listener, undefined);
});

test('reload skips login, error and pet pages and cancels a pause racing the probe', async () => {
  for (const [protocol, path, search, main] of [
    ['https:', '/login', '', true], ['app:', '/error', '', false], ['app:', '/index.html', '?initialRoute=/avatar-overlay', true],
  ]) {
    let sent = 0;
    const session = { evaluate(expression) {
      if (expression === 'sensitive') sent++;
      return vm.runInNewContext(expression, {
        location: { protocol, pathname:path, search }, URLSearchParams,
        document: { querySelector: () => main ? {} : null, querySelectorAll: () => [] },
      });
    }};
    assert.equal(await reapplyToSession(session, 'sensitive', {url:'must never reach the page'}), false);
    assert.equal(sent, 0);
  }
  let current = true;
  const session = { evaluate(expression) {
    assert.match(expression, /excludedPetSurface/);
    current = false;
    return {codex:true};
  }};
  assert.equal(await reapplyToSession(session, 'sensitive', null, () => current), false);
});

test('the checked document handle cannot deliver a payload into a replacement page', async () => {
  const messages = [];
  const session = Object.create(CdpSession.prototype);
  session.send = async (method, params) => {
    messages.push(method);
    if (method === 'Runtime.evaluate') {
      assert.equal(params.expression, 'document');
      return { result: { objectId:'old-document' } };
    }
    assert.equal(params.objectId, 'old-document');
    if (method === 'Runtime.releaseObject') return {};
    assert.equal(method, 'Runtime.callFunctionOn');
    if (params.functionDeclaration.includes('excludedPetSurface')) return { result:{value:{codex:true}} };
    throw Error('Cannot find execution context');
  };
  await assert.rejects(reapplyToSession(session, 'sensitive'), /execution context/);
  assert.deepEqual(messages, ['Runtime.evaluate','Runtime.callFunctionOn','Runtime.callFunctionOn','Runtime.releaseObject']);
});
