// Run under Node with Playwright, Edge and a new temporary output folder.
// The badge is a placeholder. Only the DOM roles and rendering behavior matter.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [playwright, executablePath, output] = process.argv.slice(2);
const bundle = await readFile(new URL('../../engine/minecodex/renderer-bundle.js', import.meta.url), 'utf8');
const contract = JSON.parse(await readFile(new URL('../../engine/assets/selectors.json', import.meta.url), 'utf8'));
const browser = await createRequire(import.meta.url)(resolve(playwright)).chromium.launch({ executablePath, headless:true });
const errors = [], checks = [];
try {
  for (const mode of ['frame','direct','standalone']) {
    const page = await browser.newPage({viewport:{width:864,height:490},deviceScaleFactor: mode==='direct'?1.5:1});
    page.setDefaultTimeout(3500);
    page.on('pageerror', error=>errors.push(error.message));
    await page.route('**/*', route => route.abort());
    await page.setContent(`<!doctype html><html class="electron-dark" lang="zh"><head><style>
      body { margin:0;background:#191919;color:#cbcbd2;font:16px "Microsoft YaHei UI",sans-serif }
      main { width:100vw;height:100vh;display:grid;place-content:center;gap:20px }
      [role=main] { min-width:340px;min-height:154px;display:grid;place-items:center }
      [data-testid=home-icon] { width:80px;height:80px;box-sizing:border-box;border-radius:50%;border:3px solid #74747c;display:grid;place-items:center;color:#74747c;font:600 0.6em monospace }
      #rail, #action { width:30px;height:30px;border:none }
      #switcher { display:flex;flex-direction:column;align-items:center }
      #project {font:inherit;color:inherit;background:transparent;border:0;cursor:pointer }
      aside { position:fixed;left:0;top:0;bottom:0;width:72px;padding:18px }
      .composer-surface-chrome{display:flex;align-items:center;padding:8px 14px;background:#303033;border-radius:20px}
      textarea { height:60px; width:420px;padding:10px;color:#ddd;border:none;background:transparent;font:inherit;resize:none }
      [hidden] { display:none!important }
    </style></head><body>
      <div id="frame"${mode==='direct'?'':' data-app-shell-frame'}>
      ${mode==='direct'?'':'<aside class="app-shell-left-panel"><button id="rail" data-testid="home-icon">侧</button></aside>'}
      <main class="main-surface">
        <section id="home" role="main"><div class="${mode==='direct'?'_Greeting_abc':'Greeting-version'}">
          <div id="switcher"><div id="art" data-testid="home-icon">&gt;_</div><div class="heading-xl">你好 <button id="project">切换项目</button></div></div>
        </div></section>
        <section class="thread-scroll-container" hidden><div data-testid="home-icon" id="same">会话</div></section>
        <div class="composer-surface-chrome"><textarea placeholder="输入消息"></textarea><button id="action" data-testid="home-icon">发</button></div>
      </main></div></body></html>`);
    await page.addScriptTag({content:bundle});
    const tick=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const shown=sel=>page.locator(sel).isVisible();
    assert.ok(await shown('#art'));
    await page.evaluate(async ({contract,mode})=>{
      window.hit=0;
      document.querySelector('#project').onclick=()=>hit++;
      window.entry=MineCodexRenderer.createRendererEntry(document,contract);
      window.draft={v:1,meta:{},theme:{hideGreeting:true},layers:[mode==='standalone'?
        {type:'text',id:'note',props:{text:'作品'}}:
        {id:'gradient',type:'gradient',region:'full',x:0,y:0,w:100,h:100,opacity:1,scenes:['home','chat']}]};
      if (!await entry.apply(draft,{playOpening:false})) throw Error('Renderer not mounted');
    },{contract,mode});
    await tick();
    const state=await page.locator('#art').evaluate(el=>({width:el.getBoundingClientRect().width,opacity:getComputedStyle(el).opacity,display:getComputedStyle(el).display}));
    if(mode==='frame')await page.screenshot({path:join(output,'home.png')});
    assert.equal(await shown('#art'),false,JSON.stringify({mode,state}));
    assert.ok(await shown('#action'));
    if(mode!=='direct')assert.ok(await shown('#rail'));
    const project = await page.locator('#project').evaluate(el=>{
      const style=getComputedStyle(el);
      const r=el.getBoundingClientRect(), text=document.createRange();
      text.selectNodeContents(el);
      const label=text.getBoundingClientRect();
      return {font:parseFloat(style.fontSize),width:r.width,height:r.height,
        visible:label.width>=40 && label.height>8 && label.left>=r.left-1 && label.right<=r.right+1};
    });
    assert.ok(project.visible && project.font>=12 && project.width>=48 && project.height>=20,JSON.stringify({mode,project}));
    await page.click('#project');
    assert.equal(await page.evaluate(()=>hit),1);
    await page.fill('textarea','test');
    assert.equal(await page.inputValue('textarea'),'test');
    await page.evaluate(()=>{
      document.querySelector('#home').hidden=true;
      document.querySelector('.thread-scroll-container').hidden=false;
      entry.refresh();
    });
    await tick();
    assert.ok(await shown('#same'));
    await page.evaluate(()=>{
      document.querySelector('.thread-scroll-container').hidden=true;
      document.querySelector('#home').hidden=false;
      document.documentElement.className='electron-light';
      const art=document.querySelector('#art');
      art.parentElement.parentElement.className='NewLayout';
      art.replaceWith(art.cloneNode(true));
      entry.refresh();
    });
    await tick();
    assert.equal(await shown('#art'),false);
    await page.evaluate(()=>{
      const el=document.querySelector('#art');
      const button=document.createElement('button');
      button.onclick=()=>hit++;
      el.before(button); button.append(el);
    });
    await page.click('#art');
    assert.equal(await page.evaluate(()=>hit),2);
    await page.evaluate(()=>{
      const el=document.querySelector('#art');
      el.parentElement.replaceWith(el);
      el.setAttribute('role','button');
    });
    assert.ok(await shown('#art'));
    await page.evaluate(()=>{
      document.querySelector('#art').removeAttribute('role');
      document.querySelector('#project').remove();
      document.querySelector('#switcher').parentElement.className='Greeting-version';
    });
    await tick();
    assert.equal(await shown('#art'),false);
    assert.equal(await page.locator('#switcher').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    for (const hide of [false,true,false,true]) {
      assert.ok(await page.evaluate(hide=>entry.update({...draft,theme:{hideGreeting:hide}}),hide));
      await tick();
      assert.equal(await shown('#art'),!hide);
      assert.equal(await page.locator('[data-minecodex-overlay]').count(),1);
    }
    await page.evaluate(()=>entry.dispose());
    assert.ok(await shown('#art'));
    assert.equal(await page.locator('[data-minecodex-overlay]').count(),0);
    checks.push({mode,state,project,input:true,route:true,interactive:true,restored:true});
    await page.close();
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(output,'home-checks.json'),JSON.stringify({checks,errors},null,2)+'\n');
  console.log('PASS home icon, interactive controls, remounts and restore in',checks.length,'layouts');
}finally{await browser.close()}
