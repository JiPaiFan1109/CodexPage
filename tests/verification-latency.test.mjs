import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { parseArgs, verifySession, oneShotSucceeded } from '../engine/scripts/injector.mjs';

// Run the production polling loop with deterministic CDP results and a virtual clock.
const source = await fs.readFile(new URL('../engine/scripts/injector.mjs', import.meta.url), 'utf8');
const loop = source.slice(source.indexOf('async function waitForVerifiedSession('), source.indexOf('\nasync function capture('));

const fixtureSource = await fs.readFile(new URL('./visible-shell.test.mjs', import.meta.url), 'utf8');
const createFixture = vm.runInNewContext(
  fixtureSource.slice(fixtureSource.indexOf('function fixture('), fixtureSource.indexOf('\ntest(')) + '\nfixture',
  {vm, version:(await fs.readFile(new URL('../engine/VERSION', import.meta.url), 'utf8')).trim()},
);
const classifierSource = () => {
  const start = source.indexOf('function classifyVerifyError(');
  return start < 0 ? '' : source.slice(start, source.indexOf('\nasync function waitForVerifiedSession('));
};
const classify = error => vm.runInNewContext(classifierSource() + '\nclassifyVerifyError')(error);

async function poll(verify, timeoutMs, pollIntervalMs, session = {}) {
  let elapsed = 0;
  const sampledMs = [];
  const context = vm.createContext({
    Date:{now:()=>elapsed},
    setTimeout:(resolve,ms)=>{elapsed+=ms;resolve();},
    verifySession:(...args)=>{sampledMs.push(elapsed);return verify(elapsed,...args);},
  });
  vm.runInContext(classifierSource() + '\n' + loop, context);
  const result = await context.waitForVerifiedSession(session,'test-target',timeoutMs,'custom','new',true,true,pollIntervalMs);
  return {result,sampledMs};
}

const hidden = {pass:false, installed:true, stylePresent:true, version:'1', expectedVersion:'1',
  themeId:'custom', expectedThemeId:'custom', revision:'new', expectedRevision:'new',
  documentHidden:true, documentVisibility:'hidden', businessClassPollution:0,
  readiness:{structurePass:true,viewportPass:true}};
async function run(results, returnOnHidden) {
  let elapsed=0, calls=0;
  const context=vm.createContext({Date:{now:()=>elapsed},setTimeout:(fn,ms)=>{elapsed+=ms;fn();},
    verifySession:async()=>structuredClone(results[Math.min(calls++,results.length-1)])});
  vm.runInContext(loop,context);
  const result=await context.waitForVerifiedSession({},'target',30000,'custom','new',true,returnOnHidden);
  return {result,elapsed,calls};
}
test('confirmed native minimization does not consume the next visible window’s timeout',async()=>{
  const minimized={...hidden,documentHidden:false,documentVisibility:'visible',failedChecks:['windowPass'],
    nativeWindow:{bound:true,state:'minimized',reason:'window-not-visible'}};
  const outcome=await run([minimized],true);
  assert.equal(outcome.calls,1);
  assert.equal(outcome.result.pass,false);
  assert.equal((await run([{...minimized,failedChecks:['windowPass','imageReady']},{pass:true}],true)).calls,2);
});
test('hidden verified payload returns promptly to startup for activation, without claiming success',async()=>{
  const {result,elapsed,calls}=await run([hidden],true);
  assert.equal(result.pass,false);
  assert.equal(elapsed,0,'must not burn the 30-second verification budget on a hidden window');
  assert.equal(calls,1);
  assert.equal(result.verifySamples,1);
  assert.equal(result.verifyElapsedMs,0);
});
test('visible slow media and wrong hidden revision still receive the retry budget',async()=>{
  for(const first of [{...hidden,documentHidden:false,documentVisibility:'visible'},{...hidden,revision:'old'}]){
    const {result,calls}=await run([first,{pass:true}],true);
    assert.equal(result.pass,true);assert.equal(calls,2);
  }
});
test('one-shot apply still waits for visible rendering',async()=>{
  const {result,calls}=await run([hidden,{pass:true}],false);
  assert.equal(result.pass,true);assert.equal(calls,2);
});
test('hidden incomplete or mismatched payloads are not classified as ready for activation',async()=>{
  for(const change of [{installed:false},{stylePresent:false},{version:'old'},{themeId:'wrong'},
    {businessClassPollution:1},{readiness:{structurePass:false,viewportPass:true}},
    {readiness:{structurePass:true,viewportPass:false}}]){
    const {result,calls}=await run([{...hidden,...change},{pass:true}],true);
    assert.equal(result.pass,true);assert.equal(calls,2);
  }
});
test('an already-ready one-shot apply verifies immediately without a fixed sleep',async()=>{
  let slept=0, verified=0, applied=0;
  const body=source.slice(source.indexOf('async function runOneShot(options)'),source.indexOf('\nexport async function externalSourceUnavailable('));
  const session={close(){}};
  const context=vm.createContext({
    oneShotSucceeded,setTimeout:fn=>{slept++;fn();},console:{log(){}},process:{exitCode:0},
    connectCodexTargets:async()=>[{target:{id:'fixture'},session,probe:{markers:{}}}],
    shouldShowOperationUi:()=>false,loadPayload:async()=>({payload:'fixture',theme:{id:'custom'},revision:'new'}),
    applyToSession:async()=>{applied++;},waitForVerifiedSession:async()=>{verified++;return {pass:true};},
  });
  vm.runInContext(body,context);
  await context.runOneShot({mode:'once',timeoutMs:3000});
  assert.equal(applied,1);assert.equal(verified,1);
  assert.equal(slept,0,'readiness verification already handles media decoding; do not delay a ready image');
});

test('renderer discovery leaves an excluded Pet surface untouched during verification', async () => {
  const body = source.slice(source.indexOf('async function connectCodexTargets('), source.indexOf('\nexport async function applyToSession('));
  const pet = { closed: false, close() { this.closed = true; } };
  const chat = { close() {} };
  let cleanupCount = 0;
  const context = vm.createContext({
    listAppTargets: async () => [{ id: 'pet' }, { id: 'chat' }],
    connectTarget: async target => target.id === 'pet' ? pet : chat,
    probeSession: async session => session === pet ? { excludedPetSurface: true } : { codex: true },
    cleanupExcludedSurface: async () => { cleanupCount++; return true; },
  });
  vm.runInContext(body, context);
  const results = await context.connectCodexTargets(12345, 500, 'fixture', true);
  assert.equal(results.length, 1);
  assert.equal(results[0].target.id, 'chat');
  assert.equal(pet.closed, true);
  assert.equal(cleanupCount, 0);
  await context.connectCodexTargets(12345, 500, 'fixture');
  assert.equal(cleanupCount, 1);
});

test('default polling retains 500 ms spacing and samples at the deadline', async () => {
  const {result, sampledMs} = await poll(async () => ({pass:false}), 1050);
  assert.deepEqual(sampledMs, [0, 500, 1000, 1050]);
  assert.equal(result.verifySamples, 4);
  assert.equal(result.verifyElapsedMs, 1050);
  const recovered = await poll(async time => ({pass:time >= 750}), 1000);
  assert.deepEqual(recovered.sampledMs, [0, 500, 1000]);
  assert.equal(recovered.result.pass, true);
});

for (const [playingAfter, expectedLastSample] of [[300,300],[750,750],[1300,1350],[2000,2100],[3000,2500]]) {
  test('visible video starts at ' + playingAfter + ' ms', async () => {
    // TASK-001 scenario 9: visible home shell, ready video, deferred playback.
    const session = createFixture(true, true, 'home', ({document,window}) => {
      const runtime = window.__CODEX_DREAM_SKIN_STATE__;
      Object.assign(runtime, {themeId:'custom',revision:'new'});
      const playing = () => currentTime >= playingAfter;
      const video = {isConnected:true,readyState:4,videoWidth:1280,videoHeight:720,currentTime:1.25,
        get paused() { return !playing(); }};
      runtime.videoFrame = video;
      const byId = document.getElementById;
      document.getElementById = id => id === 'codex-dream-skin-video-frame' ? video : byId(id);
      document.documentElement.getAttribute = name => name === 'data-dream-video-state'
        ? (playing() ? 'playing' : 'paused') : 'active';
    });
    let currentTime = 0;
    const {result, sampledMs} = await poll((time,...args) => {
      currentTime = time;
      return verifySession(...args);
    }, 2500, 150, session);
    assert.equal(result.pass, playingAfter < 2500);
    assert.deepEqual(Array.from(result.failedChecks), playingAfter < 2500 ? [] : ['videoPass']);
    assert.equal(sampledMs.at(-1), expectedLastSample);
    assert.equal(result.verifyElapsedMs, expectedLastSample);
    assert.equal(result.verifySamples, sampledMs.length);
  });
}

for (const [state, covered] of [['paused', true], ['loading', true], ['paused', false], ['loading', false]]) {
  test(`a ${state} wallpaper video ${covered ? 'behind the video of a work is ready' : 'in sight is not ready'}`, async () => {
    const session = createFixture(true, true, 'home', ({document,window}) => {
      const runtime = window.__CODEX_DREAM_SKIN_STATE__;
      Object.assign(runtime, {themeId:'custom',revision:'new',videoBlobUrl:'blob:wallpaper'});
      const video = {isConnected:true,readyState:4,videoWidth:1280,videoHeight:720,currentTime:0,paused:true,src:'blob:wallpaper'};
      runtime.videoFrame = video;
      const byId = document.getElementById, first = document.querySelector;
      document.getElementById = id => id === 'codex-dream-skin-video-frame' ? video : byId(id);
      document.querySelector = selector => selector === 'video[data-minecodex-wall]' ? (covered ? {} : null) : first(selector);
      document.documentElement.getAttribute = name => name === 'data-dream-video-state' ? state : 'active';
    });
    const result = await verifySession(session, 'test-target', 'custom', 'new', true);
    assert.equal(result.pass, covered);
    assert.deepEqual(Array.from(result.failedChecks), covered ? [] : ['videoPass']);
  });
}

test('a final sample error retains the latest result and reports only its kind', async () => {
  const {result} = await poll(async time => {
    if (time >= 500) throw Error('CDP session is closed');
    return {pass:false,failedChecks:['videoPass']};
  }, 500);
  assert.equal(result.lastSampleErrorKind, 'target-closed');
  assert.equal(result.verifySamples, 2);
  assert.equal(result.verifyElapsedMs, 500);
  assert.deepEqual(result.failedChecks, ['videoPass']);
});

test('all sample failures still surface the last error', async () => {
  await assert.rejects(poll(async time => { throw Error('sample at ' + time); }, 550), /sample at 550/);
});

test('verify poll option accepts only whole milliseconds within 50–1000', () => {
  for (const value of ['50','150','1000']) {
    assert.equal(parseArgs(['--verify','--browser-id','fixture','--poll-ms',value]).pollIntervalMs, Number(value));
  }
  for (const args of [[],['49'],['1001'],['50.5'],['no']]) {
    assert.throws(() => parseArgs(['--verify','--browser-id','fixture','--poll-ms',...args]), /Invalid poll interval/);
  }
});

test('verification classifies errors emitted by CDP and treats unknown errors as other', () => {
  for (const [error, expected] of [
    [Error('CDP command timed out: Runtime.evaluate'),'timeout'],
    [Error('CDP WebSocket open timed out'),'timeout'],
    [new DOMException('The operation was aborted.','AbortError'),'timeout'],
    [Error('CDP socket closed'),'target-closed'],
    [Error('CDP session closed'),'target-closed'],
    [Error('CDP session is closed'),'target-closed'],
    [Error('Renderer evaluation failed: Error: CDP session closed'),'evaluate-failed'],
    [Error('CDP WebSocket open failed'),'other'],
    [Error('arbitrary private error'),'other'],
  ]) assert.equal(classify(error),expected);
});

test('one-shot target failures retain the error and add a classification, with custom polling limited to verify', async () => {
  for (const mode of ['verify','once']) {
    let printed, args;
    const body=source.slice(source.indexOf('async function runOneShot(options)'),source.indexOf('\nexport async function externalSourceUnavailable('));
    const context=vm.createContext({
      oneShotSucceeded,console:{log:line=>{printed=JSON.parse(line);}},process:{exitCode:0},
      connectCodexTargets:async()=>[{target:{id:'fixture'},session:{close(){}},probe:{markers:{}}}],
      shouldShowOperationUi:()=>false,loadPayload:async()=>({payload:'fixture',theme:{id:'custom'},revision:'new'}),
      applyToSession:async()=>{},classifyVerifyError:classify,
      waitForVerifiedSession:async(...received)=>{args=received;throw Error('Renderer evaluation failed: fixture');},
    });
    vm.runInContext(body,context);
    await context.runOneShot({mode,timeoutMs:2500,pollIntervalMs:150});
    assert.equal(args[7], mode==='verify' ? 150 : undefined);
    assert.equal(printed.targets[0].error, 'Renderer evaluation failed: fixture');
    assert.equal(printed.targets[0].errorKind, 'evaluate-failed');
    assert.equal(context.process.exitCode, 2);
  }
});

test('the report is plain ASCII, because PowerShell reads it in the code page of the computer', async () => {
  const body = source.slice(source.indexOf('async function runOneShot(options)'), source.indexOf('\nexport async function externalSourceUnavailable('));
  const text = '审查代码并提出修改建议 \u{1f600}', lines = [];
  const context = vm.createContext({
    oneShotSucceeded,console:{log:line=>lines.push(line)}, process:{exitCode:0},
    connectCodexTargets:async()=>[{target:{id:'fixture'},session:{close(){}},probe:{markers:{}}}],
    shouldShowOperationUi:()=>false, loadPayload:async()=>({theme:{id:'custom'},revision:'new'}),
    waitForVerifiedSession:async()=>({...hidden,suggestionLabels:[{text}]}),
  });
  vm.runInContext(body,context);
  await context.runOneShot({mode:'verify',timeoutMs:2500});
  assert.equal(lines.length,1);
  assert.match(lines[0],/^[\n -~]+$/);
  assert.equal(JSON.parse(lines[0]).targets[0].result.suggestionLabels[0].text,text);
});

test('only standalone verify can skip script construction, reload still installs a verified payload', async () => {
  const body = source.slice(source.indexOf('async function runOneShot(options)'), source.indexOf('\nexport async function externalSourceUnavailable('));
  const modes = [], applied = [];
  const context = vm.createContext({
    oneShotSucceeded,console:{log(){}}, process:{exitCode:0},
    connectCodexTargets:async()=>[{target:{id:'fixture'},session:{close(){}},probe:{markers:{}}}],
    shouldShowOperationUi:()=>false,
    loadPayload:async (_dir, _candidate, _video, opts) => {
      modes.push(opts.verifyOnly);
      return { payload:opts.verifyOnly ? undefined : 'renderer', theme:{id:'custom'}, revision:'new' };
    },
    reloadAndWaitForPage:async()=>{}, waitForCodexProbe:async()=>({codex:true}),
    applyToSession:async(_session, payload)=>applied.push(payload),
    waitForVerifiedSession:async()=>({pass:true}),
  });
  vm.runInContext(body,context);
  for (const options of [{mode:'verify'}, {mode:'verify',reload:true}, {mode:'once'}]) {
    await context.runOneShot({...options,timeoutMs:3000});
  }
  assert.deepEqual(modes,[true,false,false]);
  assert.deepEqual(applied,['renderer','renderer']);
});
