import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import { verifySession, oneShotSucceeded } from '../engine/scripts/injector.mjs';
const version=(await fs.readFile(new URL('../engine/VERSION',import.meta.url),'utf8')).trim();
function fixture(hasVisibleShell,imageReady=true,baseState='thread',mutate=()=>{}){
  const node=(width,height)=>({isConnected:true,getBoundingClientRect:()=>({x:0,y:0,width,height,right:width,bottom:height}),querySelectorAll:()=>[]});
  const hidden=node(0,0),visible=node(800,600),sidebar=node(250,600),composer=node(700,90),sheet={};
  const image={isConnected:true,complete:imageReady,naturalWidth:imageReady?1280:0};
  const select=selector=>{
    if(selector.startsWith('main:is')||selector==='[data-ds-part="main"], [data-ds-part="home"]')return hasVisibleShell?[hidden,visible]:[hidden];
    if(selector.startsWith('aside.app-shell'))return[sidebar];
    if(selector.startsWith(':is(.composer-surface')||selector==='[data-ds-part="composer"]')return[composer];
    return[];
  };
  const context=vm.createContext({
    innerWidth:1163,innerHeight:698,
    getComputedStyle:()=>({display:'flex',visibility:'visible',contentVisibility:'visible',opacity:'1',color:'white'}),
    document:{querySelector:s=>select(s)[0]??null,querySelectorAll:select,getElementById:id=>id==='codex-dream-skin-image'?image:null,adoptedStyleSheets:[sheet],visibilityState:'visible',hidden:false,documentElement:{getAttribute:()=> 'active',scrollWidth:1163,clientWidth:1163,scrollHeight:698,clientHeight:698}},
    window:{__CODEX_DREAM_SKIN_STATE__:{version,imageLayer:image,styleMode:'adopted',styleSheet:sheet,scope:{level:'L1',baseState,missingL1:[]}}}
  });
  mutate(context);
  return {send:async()=>{throw Object.assign(Error('not supported'),{cdpCode:-32601});},evaluate:async expression=>vm.runInContext(expression,context)};
}
test('visible app shell verifies even when a retained hidden shell comes first',async()=>{
  const result=await verifySession(fixture(true),'test-target');
  assert.equal(result.readiness.structurePass,true);
  assert.equal(result.pass,true);
});
test('only-hidden shell still fails verification',async()=>{
  const result=await verifySession(fixture(false),'test-target');
  assert.equal(result.readiness.structurePass,false);
  assert.equal(result.pass,false);
});
test('a static image that has not decoded must not be reported as applied',async()=>{
  const result=await verifySession(fixture(true,false),'test-target');
  assert.equal(result.pass,false);
});
test('new Codex home verifies from visible shell and composer when the retired home route is absent',async()=>{
  const result=await verifySession(fixture(true,true,'home'),'test-target');
  assert.equal(result.homePresent,false);
  assert.equal(result.readiness.structurePass,true);
  assert.equal(result.pass,true);
});

test('the start page of the ChatGPT mode verifies whatever colours its suggestions have',async()=>{
  const result=await verifySession(fixture(true,true,'thread',context=>{
    const box=(width,height,more={})=>({isConnected:true,getBoundingClientRect:()=>({x:0,y:0,width,height,right:width,bottom:height}),querySelectorAll:()=>[],childNodes:[],children:[],...more});
    const label=box(200,20,{color:'grey',textContent:'x',childNodes:[{nodeType:3,textContent:'x'}]});
    const button=box(300,40,{querySelectorAll:()=>[label]});
    const suggestions=box(700,200,{querySelectorAll:s=>s==='button'?[button]:[]});
    const home=box(800,600,{querySelector:s=>s.includes('home-suggestions')?suggestions:null});
    suggestions.closest=s=>s==='[role="main"]'?home:null;
    const select=context.document.querySelectorAll,style=context.getComputedStyle;
    context.document.querySelectorAll=s=>s.includes('home-suggestions')?[suggestions]:select(s);
    context.getComputedStyle=node=>({...style(),color:node.color??'white'});
  }),'test-target');
  assert.equal(result.homePresent,true);
  assert.equal(result.suggestionLabelColorsMatch,false);
  assert.equal(result.pass,true);
});

const checkCases = {
  installed: ({document}) => { document.documentElement.getAttribute = () => null; },
  version: ({window}) => { window.__CODEX_DREAM_SKIN_STATE__.version = 'old'; },
  stylePresent: ({document}) => { document.adoptedStyleSheets = []; },
  pollution: ({document}) => {
    const select = document.querySelectorAll;
    document.querySelectorAll = selector => selector === '[class*="dream-"]' ? [{classList:['dream-test']}] : select(selector);
  },
  overflowX: ({document}) => { document.documentElement.scrollWidth++; },
  documentPass: ({document}) => { document.visibilityState = 'hidden'; document.hidden = true; },
  viewportPass: context => { context.innerWidth = 319; },
  structurePass: ({window}) => { window.__CODEX_DREAM_SKIN_STATE__.scope.missingL1 = ['header-tint']; },
  payloadPass: ({window}) => { window.__CODEX_DREAM_SKIN_STATE__.themeId = 'wrong'; },
  homePass: ({window, document}) => {
    window.__CODEX_DREAM_SKIN_STATE__.scope.baseState = 'home';
    const select = document.querySelectorAll;
    document.querySelectorAll = selector => selector.startsWith(':is(.composer-surface') ||
      selector === '[data-ds-part="composer"]' ? [] : select(selector);
  },
  videoPass: () => {},
  imageReady: ({window}) => { window.__CODEX_DREAM_SKIN_STATE__.imageLayer.complete = false; },
};

test('verification reports an empty list when every check passes', async () => {
  const result = await verifySession(fixture(true), 'test-target');
  assert.equal(result.pass, true);
  assert.equal(Array.isArray(result.failedChecks), true);
  assert.deepEqual([...result.failedChecks], []);
});

for (const [check, mutate] of Object.entries({ ...checkCases, windowPass: () => {} })) {
  test(`verification identifies the single failing check: ${check}`, async () => {
    const result = await verifySession(
      fixture(true, true, 'thread', mutate),
      check === 'windowPass' ? 'invalid target' : 'test-target',
      check === 'payloadPass' ? 'expected' : null,
      null,
      check === 'videoPass',
    );
    assert.equal(result.pass, false);
    assert.deepEqual(Array.from(result.failedChecks), [check]);
  });
}

test('verification reports simultaneous failures', async () => {
  const result = await verifySession(fixture(true, true, 'thread', context => {
    checkCases.documentPass(context);
    checkCases.viewportPass(context);
  }), 'test-target', null, null, true);
  assert.equal(result.pass, false);
  assert.deepEqual(Array.from(result.failedChecks), ['documentPass', 'viewportPass', 'videoPass']);
});

test('a verified visible window tolerates only a matching, hidden, decoded sibling', async () => {
  const passed=oneShotSucceeded;
  const check = async (hidden,mutate=()=>{}) => ({ result:await verifySession(
    fixture(true,true,'thread',c=>{
      Object.assign(c.window.__CODEX_DREAM_SKIN_STATE__,{themeId:'custom',revision:'abc'});
      if(hidden)checkCases.documentPass(c);
      mutate(c);
    }), 'test-target','custom','abc') });
  const visible=await check(false), hidden=await check(true);
  assert.ok(visible.result.pass && !hidden.result.pass);
  assert.ok(passed([visible,hidden]));
  assert.ok(passed([hidden,visible],'once'));
  assert.ok(!passed([hidden,hidden]));
  assert.ok(!passed([visible,{error:'target closed'}]));
  for(const [name,mutate] of Object.entries(checkCases)){
    if(name==='documentPass'||name==='videoPass')continue;
    assert.ok(!passed([visible,await check(true,mutate)]),name);
  }
  const sibling=(overrides)=>passed([visible,{result:{...hidden.result,...overrides}}]);
  assert.ok(!sibling({revision:'wrong'}));
  assert.ok(!sibling({lastSampleErrorKind:'timeout'}));
  const minimized={failedChecks:['windowPass','documentPass'],nativeWindow:{state:'minimized',bound:true,reason:'window-not-visible'}};
  assert.ok(sibling(minimized));
  // Headless Edge keeps the document visible when its CDP window is minimized.
  const nativeOnly={...minimized,failedChecks:['windowPass'],documentHidden:false,documentVisibility:'visible'};
  assert.ok(sibling(nativeOnly),'a confirmed native minimization should not require a matching visibility event');
  assert.ok(!sibling({...nativeOnly,failedChecks:['windowPass','imageReady']}));
  assert.ok(!sibling({...nativeOnly,nativeWindow:{...nativeOnly.nativeWindow,bound:false}}));
  assert.ok(!sibling({...nativeOnly,failedChecks:['windowPass','videoPass'],video:{expected:true,present:true,ready:true}}));
  assert.ok(!sibling({...nativeOnly,revision:'old'}));
  assert.ok(!passed([{result:{...hidden.result,...nativeOnly}}]));
  assert.ok(!sibling({...minimized,nativeWindow:{reason:'window-bounds-too-small'}}));
  const paused={...minimized,failedChecks:[...minimized.failedChecks,'videoPass'],video:{expected:true,present:true,ready:true,playing:false}};
  assert.ok(sibling(paused));
  assert.ok(!sibling({...paused,video:{...paused.video,ready:false}}));
  assert.ok(!sibling({failedChecks:['documentPass','unknown']}));
  assert.ok(passed([{result:true}],'remove'));
  assert.ok(!passed([visible,hidden],'remove'));
});
