import test from 'node:test';
import assert from 'node:assert/strict';
import * as injector from '../engine/scripts/injector.mjs';

test('only the initial operation UI sends artwork and subsequent updates keep the measured value', async () => {
  const expressions = [];
  const session = { async evaluate(expression) {
    expressions.push(expression);
    return { visible: expressions.length > 1 };
  } };
  await injector.presentOperationUi(session, 'fixture', 'loading', '下载中', 100, 37);
  await injector.presentOperationUi(session, 'fixture', 'success', '已完成');
  assert.match(expressions[1], /createCodexPageProgress/);
  assert.match(expressions[1], /data:image\/x-icon;base64,/);
  assert.match(expressions[1], /"percent":37/);
  assert.match(expressions[2], /"percent":100/);
  assert.doesNotMatch(expressions[2], /base64,/);
  assert.doesNotMatch(expressions.join(''), /dream-skin-operation-spin/);
});

test('explicit operation status repairs a missing host without failing the skin action',async()=>{
  assert.equal(typeof injector.presentOperationUi,'function','Operation UI callers need their status helper');
  const calls=[];
  const session={closed:false,async evaluate(expression){calls.push(expression);return {visible:!expression.includes('"action":"update"')};}};
  assert.equal(await injector.presentOperationUi(session,'1:1700000000000:1','success','Done'),true);
  assert.equal(calls.length,2,'Missing host should be recreated');
  assert.match(calls[1],/"action":"show"/);
});

test('status display failure cannot turn a completed skin action into a failure',async()=>{
  assert.equal(typeof injector.presentOperationUi,'function');
  assert.equal(await injector.presentOperationUi({closed:false,async evaluate(){throw Error('renderer closed');}},'1:1700000000000:1','success','Done'),false);
});

test('operation UI passes its time budget through to both CDP commands', async () => {
  const session = Object.create(injector.CdpSession.prototype);
  const calls = [];
  session.send = async (method, params, timeout) => {
    assert.equal(method, 'Runtime.evaluate');
    calls.push(timeout);
    return { result:{value:{visible:calls.length > 1}} };
  };
  assert.equal(await injector.presentOperationUi(session, 'fixture', 'success', 'Done', 245), true);
  await session.evaluate('void 0');
  assert.deepEqual(calls, [245, 245, 10000]);
});
