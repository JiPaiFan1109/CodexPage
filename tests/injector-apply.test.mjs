import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { applyToSession, reloadAndWaitForPage } from '../engine/scripts/injector.mjs';
test('applying visual styles does not disable the app content security policy',async()=>{
  const context=vm.createContext({});
  const session={send(){throw new Error('Security policy must remain enforced');},evaluate:async expression=>vm.runInContext(expression,context)};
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
