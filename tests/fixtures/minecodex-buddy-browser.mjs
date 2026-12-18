// Node <file> <Playwright module> <Edge executable> <fresh evidence directory>
// Uses the editor's own stage and work-capture clock. No live library or desktop.
import assert from 'node:assert/strict';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { png } from '../support/minecodex-companion-sheet.mjs';

const [playwright,edge,output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(path.resolve(playwright));
const base = fileURLToPath(new URL('../../',import.meta.url));
const host = path.join(base,'prototypes/minecodex-host');
const engine = path.join(base,'engine/minecodex');
const stageDir = path.join(output,'editor');
const html = await readFile(path.join(host,'editor.html'),'utf8');
await mkdir(output,{recursive:true});
await mkdir(stageDir);
await writeFile(path.join(stageDir,'index.html'),html);
await copyFile(path.join(base,'appearance','skin-manager.ico'),path.join(stageDir,'skin-manager.ico'));
for (const [,name] of html.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g)) {
  const file = ['work-summary.js','todo-view.js','fortune-cards.js','buddy-sheet.js','icon-progress.js'].includes(name) ?
    path.join(engine,name.replace('.js','.cjs')) : path.join(host,name);
  await copyFile(file,path.join(stageDir,name));
}
const names = ['shinobu','rengoku','giyu','mitsuri','muichiro','obanai','tengen','sanemi','gyomei'];
const catalog = [];
for (const name of names) {
  const key = 'gallery-'+name;
  const work = JSON.parse(await readFile(path.join(engine,'themes',key+'.minecodex'),'utf8'));
  work.layers = work.layers.filter(l=>l.type==='sprite'&&!l.scenes.includes('launch'));
  work.assets = work.assets.filter(a=>a.eyes);
  work.launch.when='never';
  catalog.push({key,work,group:'pillars'});
}
const checks = [], errors = [], outside = [];
const ok = text => { checks.push(text); console.log('ok',text); };
const browser = await chromium.launch({executablePath:edge,headless:true});
try {
  const page = await browser.newPage({viewport:{width:1368,height:840},deviceScaleFactor:1.25});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))outside.push(r.url().split('?')[0])});
  await page.goto(pathToFileURL(path.join(stageDir,'index.html')).href);
  await page.evaluate(items=>{
    setLocalThemes(items);
    S.work=structuredClone(items[0].work);
    S.scene='home';S.state='idle';S.tod='night';S.depth=3;S.preview=false;
    S.undo=[];S.redo=[];S.qopen='mods';S.sel=null;
    window.layer=()=>W().layers.find(l=>l.type==='sprite');
    window.actor=()=>stage._dyn.find(n=>n._l?.id===layer()?.id)?._buddy;
    draw({insp:true});select(layer().id);
  },catalog);
  const ready = key => page.waitForFunction(key=>{
    const a=actor();
    return a?.ready && a.layout && (!key||a.rig?.model.key===key);
  },key);
  const frames = ()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const pos = () => page.evaluate(()=>[layer().x,layer().y,S.undo.length,S.redo.length]);
  const center = async () => {
    const r=await page.locator('#stage .ly:has(.buddy)').first().boundingBox();
    return [r.x+r.width*.5,r.y+r.height*.42];
  };
  async function drag(cancel=false) {
    const [x,y]=await center();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-153,y-51,{steps:6});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
    await frames();
  }
  await ready(names[0]);
  const legacy=await page.evaluate(()=>{
    const src=document.createElement('canvas');src.width=366;src.height=440;
    const x=src.getContext('2d');x.fillStyle='#fff';x.fillRect(2,2,362,436);
    // Same dimensions and first eye as a built-in. A different second eye
    // belongs to an older user asset whose white outline should survive.
    const b=new MineCodexBuddy.Buddy(document.createElement('canvas'),src,{
      managed:true,eyes:'.42,.58,.07,.06;.72,.5,.051,.06;#fffefe;.53,.71,.04',
    });
    const result=[b.ready,!!b.rig,!!b.hints,b.sheet?.alpha?.[366*2+2]];
    b.dispose();return result;
  });
  assert.deepEqual(legacy,[true,false,true,255]);
  ok('partially matching eye metadata stays on the original white art and uses only generic face hints');
  const initial=await pos();
  const picker=page.locator('#quick [data-companion]');
  assert.equal(await picker.count(),15);
  await picker.nth(4).hover();
  assert.deepEqual(await pos(),initial);
  await page.mouse.move(2,2);
  for (const [index,name] of names.entries()) {
    await picker.nth(index).click();
    await ready(name);
    const report=await page.evaluate(()=>{
      const a=actor();
      // Render the real pieces with a deliberately large nod and tilt.
      // The small central strip passes through the throat on all nine rigs.
      const {rig}=a;
      const [nx,ny]=rig.model.neck;
      const sample=document.createElement('canvas');
      sample.width=64; sample.height=36;
      const ctx=sample.getContext('2d',{willReadFrequently:true});
      ctx.translate(32-nx,18-ny);
      let opacity=255, hanging=0;
      for (const side of [-1,1]) for (const nod of [-6,8]) {
        ctx.clearRect(nx-32,ny-18,64,36);
        const pose={...a.pose(0),tilt:side*.09,nod,waveSide:side,wave:1.5,step:side};
        let pivot;
        MineCodexArt.draw(ctx,rig,pose,(part,kind)=>{
          ctx.drawImage(part.canvas,part.left,part.top);
          if (kind==='head') pivot=ctx.getTransform();
          if (kind!=='bead') return;
          const anchor={x:part.left+15,y:245};
          const h=pivot.transformPoint(anchor), b=ctx.getTransform().transformPoint(anchor);
          if (Math.hypot(h.x-b.x,h.y-b.y)<.01 && rig.parts.includes(part)) hanging++;
        });
        const rgba=ctx.getImageData(0,0,64,36).data;
        for (let i=3;i<rgba.length;i+=4) opacity=Math.min(opacity,rgba[i]);
      }
      return [a.rig.model.key,a.rig.arms.length,a.rig.feet.length,
        document.querySelectorAll('#quick [data-companion][aria-pressed=true]').length,opacity,hanging];
    });
    assert.ok(report[0]===name && report[1]>0 && report[2]===2 && report[3]===1,JSON.stringify(report));
    assert.ok(report[4]>=250, name+' has a translucent neck seam: '+report[4]);
    assert.equal(report[5],name==='tengen'?8:0,name+' pendant attachments');
  }
  ok('all nine source-specific rigs, sleeves and feet, non-editing hover and single selection');
  ok('36 poses with opaque necks and two attached pendants over four poses');
  const prior=await pos();
  for (const action of ['pat','hop','sleep']) await page.locator('[data-buddy-action="'+action+'"]').click();
  const nap=page.locator('[data-buddy-action="sleep"]');
  await page.waitForFunction(()=>document.querySelector('[data-buddy-action="sleep"]')?.textContent==='叫醒它');
  await nap.click();
  await page.waitForFunction(()=>!actor().asleep&&document.querySelector('[data-buddy-action="sleep"]')?.textContent==='打个盹');
  assert.deepEqual(await pos(),prior);
  await drag(true);
  assert.deepEqual(await pos(),prior);
  await drag();
  const placed=await pos();
  assert.ok(placed[0]<prior[0]-5 && placed[2]===prior[2]+1,JSON.stringify({placed,prior}));
  await page.keyboard.press('Control+z');
  assert.deepEqual((await pos()).slice(0,3),prior.slice(0,3));
  await drag(true);
  await page.keyboard.press('Control+y');
  assert.deepEqual(await pos(),placed);
  ok('try-outs and cancellation leave edits untouched, direct placement is one undo and preserves redo');

  await page.evaluate(()=>setPreview(true));
  await page.waitForTimeout(650);
  const button=page.locator('#stage .buddy-touch').first();
  await button.focus();
  for(const key of ['ArrowLeft','ArrowLeft','ArrowUp']) {
    await page.keyboard.press(key);
    assert.ok(await button.evaluate(n=>n===document.activeElement));
  }
  const nudged=await pos();
  assert.ok(nudged[0]<placed[0] && nudged[1]<placed[1]);
  await page.keyboard.press('Home');
  assert.deepEqual((await pos()).slice(0,2),placed.slice(0,2));
  await drag(true);
  assert.equal(await page.evaluate(()=>S.preview),true);
  const original=await pos();
  await page.waitForTimeout(750);
  await page.evaluate(()=>document.documentElement.setAttribute('data-work-capture',''));
  await page.mouse.click(...await center(),{button:'right'});
  await page.locator('[data-pet-action=fetch]').click();
  // Freeze only the clock, so a busy machine cannot move the target
  // between the centre measurement and the real mouse down.
  await page.evaluate(()=>{
    const a=actor();
    for(let i=0;i<25;i++)a.tick((a.last||0)+32);
  });
  assert.equal(await page.locator('[data-minecodex-ball]').count(),1);
  await drag();
  assert.equal(await page.locator('[data-minecodex-ball],[data-catching],[data-carry]').count(),0);
  assert.equal((await pos())[2],original[2]+1);
  await page.evaluate(()=>document.documentElement.removeAttribute('data-work-capture'));
  await page.keyboard.press('Control+z');
  assert.deepEqual((await pos()).slice(0,3),original.slice(0,3));
  // Exercise a complete throw through the real preview. Use the current
  // frame's wrist, not a fixed offset above the floor, as the reference.
  await page.waitForTimeout(450);
  const fetchCheck=await page.evaluate(()=>{
    document.documentElement.setAttribute('data-work-capture','');
    try {
      const a=actor(),ctl=a.controls;
      ctl.respond('fetch');
      const start=ctl.current.x;
      let carried=0,maxGap=0,bounce=false;
      for(let f=1;f<=150;f++){
        a.tick(a.last+1000/30);
        const orb=document.querySelector('[data-minecodex-ball] canvas');
        if(f===126)bounce=!!orb;
        if(f<56||f>109||!orb)continue;
        const r=orb.getBoundingClientRect(),h=a.handPoint(ctl.follow.dir);
        maxGap=Math.max(maxGap,Math.hypot(r.left+r.width/2-h.x,r.top+r.height/2-h.y)/parseFloat(orb.style.width));
        carried++;
      }
      return {carried,maxGap,bounce,diff:Math.abs(ctl.current.x-start),finished:!ctl.follow&&!document.querySelector('[data-minecodex-ball]')};
    }finally{document.documentElement.removeAttribute('data-work-capture')}
  });
  assert.ok(fetchCheck.carried===54&&fetchCheck.maxGap<.3&&fetchCheck.bounce&&fetchCheck.diff<1&&fetchCheck.finished,JSON.stringify(fetchCheck));
  assert.deepEqual((await pos()).slice(0,3),original.slice(0,3));
  ok('carried ball follows the moving hand for the return, bounces at home and leaves no edit');
  await page.keyboard.press('Escape');
  ok('repeated preview keyboard input, restore, Escape and interrupting fetch during flight');

  await page.evaluate(()=>{
    S.work=baseWork('多玩偶');S.sel=null;S.undo=[];S.redo=[];S.scene='home';
    for(let i=0;i<5;i++)addModule('sprite');
  });
  await ready('slime');
  await page.waitForFunction(()=>stage._dyn.filter(n=>n._buddy?.ready).length===4);
  const count=await page.evaluate(()=>({
    live:stage.querySelectorAll('canvas.buddy').length,
    sheet:stage.querySelectorAll('.spr').length,
    spots:new Set(W().layers.filter(l=>l.type==='sprite').map(l=>[l.x,l.y].join('/'))).size,
  }));
  assert.deepEqual(count,{live:4,sheet:1,spots:5});
  await page.evaluate(()=>{
    W().layers=W().layers.slice(0,2);
    const [bottom,top]=W().layers;
    top.x=bottom.x;top.y=bottom.y;
    setPreview(true);
  });
  await page.waitForTimeout(950);
  await page.evaluate(()=>{
    document.documentElement.setAttribute('data-work-capture','');
    for(const n of stage._dyn)n._buddy.action=null;
  });
  await page.mouse.click(...await center());
  assert.deepEqual(await page.evaluate(()=>stage._dyn.map(n=>!!n._buddy.action)),[false,true]);
  await page.evaluate(()=>{
    document.documentElement.removeAttribute('data-work-capture');
    setPreview(false);
    W().layers=W().layers.slice(0,1);
    layer().locked=true;
    setPreview(true);
  });
  await page.waitForTimeout(550);
  const fixed=await pos();
  await drag();
  assert.deepEqual(await pos(),fixed);
  await page.mouse.click(...await center(),{button:'right'});
  assert.equal(await page.locator('[data-pet-action=fetch],[data-pet-action=follow],[data-pet-action=home]').count(),0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    setPreview(false);layer().locked=false;layer().props.pixel=true;
    draw({insp:true});
  });
  await ready();
  assert.equal(await page.evaluate(()=>!!actor().rig),false);
  await page.evaluate(()=>{layer().props.pixel=false;layer().props.rowThinking=3;draw({insp:true})});
  await ready();
  assert.equal(await page.evaluate(()=>!!actor().rig),false);
  await page.evaluate(()=>{layer().props.rowThinking=7;layer().props.live=false;draw({insp:true})});
  assert.equal(await page.locator('#stage .spr').count(),1);
  ok('new slot placement, topmost hit, lock, four-live budget, pixel mode, custom rows, original playback');

  // 4.0.1 created a regular sprite with live=false. Merely opening its
  // details must preserve that choice. Turning it on is a single undo.
  await page.evaluate(()=>{
    S.qopen='mods';S.undo=[];S.redo=[];S.sel=layer().id;
    draw({insp:true}); select(layer().id);
  });
  const panel=page.locator('#quick .qedit');
  const mode=name=>panel.getByRole('button',{name,exact:true});
  const cleanPanel=async()=>assert.doesNotMatch(await panel.innerText(),/\b(?:null|undefined)\b/);
  await cleanPanel();
  const beforeMode=await page.evaluate(()=>JSON.stringify(layer()));
  assert.equal(await mode('播放原图').getAttribute('aria-pressed'),'true');
  await mode('互动玩偶').click();
  await ready('slime');
  await cleanPanel();
  assert.equal(await panel.locator('[data-buddy-action]').count(),3);
  await page.keyboard.press('Control+z');
  assert.equal(await page.evaluate(()=>JSON.stringify(layer())),beforeMode);
  assert.equal(await mode('播放原图').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Control+y');
  await ready('slime');
  await cleanPanel();
  ok('4.0.1 regular sheet opts in to live play with one undo; original settings survive');

  await page.evaluate(()=>{
    const cv=document.createElement('canvas');cv.width=200;cv.height=200;
    const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(20,20,160,160);ctx.clearRect(50,50,100,100);
    const a={id:'awhitering',name:'自定义白色透明方环',kind:'image',anim:false,w:200,h:200,data:cv.toDataURL()};
    W().assets.push(a);
    const l=layer();
    edit(()=>{l.props=singleBuddy(a.id)},null,{insp:true});
  });
  await ready();
  await cleanPanel();
  assert.equal(await panel.locator('[data-buddy-action]').count(),3);
  await mode('播放原图').click();
  await cleanPanel();
  assert.equal(await panel.locator('[data-buddy-action]').count(),0);
  await page.keyboard.press('Control+z');
  await ready();
  await cleanPanel();
  await page.keyboard.press('Control+z');
  await ready('slime');
  ok('single-image and original playback panels contain only intentional help text');
  await page.evaluate(()=>{
    const a=W().assets.find(a=>a.id==='awhitering');
    const l=layer();l.name='九柱伙伴';l.x=40;l.y=30;l.w=20;l.h=32;l.rotate=31;l.scale=.91;
    setCharacter(l.id,a);
    setPreview(true);
  });
  await ready();
  await page.waitForTimeout(750);
  const hitTest=await page.evaluate(()=>{
    document.documentElement.setAttribute('data-work-capture','');
    const a=actor();
    a.tick(a.last,{state:'idle',reduced:true});
    const r=a.c.getBoundingClientRect(),piece=a.pieces[0],angle=31*Math.PI/180;
    function hit(u,v){
      const x=((piece.a*u+piece.c*v+piece.e)/a.c.width-.5)*a.c.clientWidth*.91;
      const y=((piece.b*u+piece.d*v+piece.f)/a.c.height-.5)*a.c.clientHeight*.91;
      return a.hit(r.left+r.width/2+x*Math.cos(angle)-y*Math.sin(angle),
        r.top+r.height/2+x*Math.sin(angle)+y*Math.cos(angle));
    }
    const result=[[100,100],[35,102],[103,165],[165,32],[199,146]].map(([x,y])=>hit(x,y));
    document.documentElement.removeAttribute('data-work-capture');
    return result;
  });
  assert.deepEqual(hitTest,[false,true,true,true,false]);
  ok('1.25 DPR, rotated and scaled white imported still, exterior and interior transparent pixels');
  await page.evaluate(()=>{
    setPreview(false);
    const s=document.createElement('canvas');
    const a={id:'aempty',name:'透明',kind:'image',anim:false,w:s.width,h:s.height,data:s.toDataURL()};
    W().assets.push(a);setCharacter(layer().id,a);
  });
  await page.waitForFunction(()=>stage.querySelector('.ct.miss')?.textContent.includes('可见内容'));
  await page.evaluate(()=>{
    const a={id:'atestgif',name:'动图',kind:'image',anim:true,w:20,h:20,data:W().assets.find(i=>i.id==='awhitering').data};
    W().assets.push(a);setCharacter(layer().id,a);
  });
  assert.equal(await page.evaluate(()=>W().layers[0].type),'media');
  await page.evaluate(()=>{
    const a={id:'alarge',name:'大图',kind:'image',anim:false,w:4000,h:3000,data:W().assets.find(i=>i.id==='awhitering').data};
    W().assets.push(a);setCharacter(W().layers[0].id,a);
  });
  assert.equal(await page.evaluate(()=>W().layers[0].type),'media');
  ok('transparent import diagnostic and animated or oversized image routing');

  // Start as a fresh installation. Only locally available companions belong
  // in this picker. Adding a downloaded theme should not change the work.
  await page.reload();
  await page.evaluate(()=>{
    S.work=baseWork('列表测试');S.sel=null;S.depth=3;S.scene='home';S.qopen='mods';
    S.undo=[];S.redo=[];S.preview=false;S.inspect=false;applyFeatures(false);addModule('sprite');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copy=text}}});
  });
  const flat=()=>page.evaluate(()=>({
    keys:$$('#quick [data-companion]').map(b=>b.dataset.companion),
    marked:$$('#quick [data-companion][aria-pressed=true]').map(b=>b.dataset.companion),
    current:selL()?.props.asset,edits:S.undo.length,assets:W().assets.length,total:Number($('.cast-count')?.textContent),
    caption:$('#pu-hint')?.textContent,groups:$$('#quick [role=tablist]').length,
    buttons:$$('#quick button').filter(b=>b.textContent.includes('导入精灵图')).length
  }));
  const emptyInstall=await flat();
  assert.deepEqual(emptyInstall.keys,['aslime','acat','agirl','aninja','afootballer','aballer']);
  assert.deepEqual(emptyInstall.marked,['aslime']);
  assert.equal(emptyInstall.buttons,1);
  assert.equal(emptyInstall.groups,0);
  await page.evaluate(items=>setLocalThemes([items[0],items[0]]),catalog);
  assert.equal((await flat()).keys.length,7);
  await page.evaluate(items=>setLocalThemes(items),catalog);
  const all=await flat();
  assert.equal(all.keys.length,15);
  assert.equal(all.total,15);
  assert.equal(new Set(all.keys).size,15);
  assert.equal(all.edits,emptyInstall.edits);
  assert.equal(all.assets,emptyInstall.assets);
  await page.locator('.cast-now').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.companion),all.keys[1]);
  assert.equal((await flat()).current,'aslime');
  await page.keyboard.press('Enter');
  assert.deepEqual((await flat()).marked,[all.keys[1]]);
  await page.evaluate(()=>undo());
  assert.equal((await flat()).current,'aslime');
  ok('fresh install, incremental theme downloads, duplicates, one list, arrow navigation and undo');

  await page.locator('#pu-copy').click();
  const guide=await page.evaluate(()=>window.copy);
  assert.match(guide,/1536 × 1872/);
  assert.match(guide,/54/);
  assert.match(guide,/CodexPage-8x9\.png/);
  await page.evaluate(()=>{
    navigator.clipboard.writeText=async()=>{throw Error('denied')};
    document.execCommand=()=>false;
  });
  await page.locator('#pu-copy').click();
  assert.equal(await page.locator('#pu-prompt').inputValue(),guide);
  assert.ok(await page.locator('#pu-manual').isVisible());
  await page.locator('#pu-manual-close').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'pu-copy');
  ok('full copy prompt, denied clipboard fallback, manual selection and focus restoration');

  const fileInput=page.locator('#pu-file');
  const upload=async(buffer,name='小桃子.png')=>{
    await fileInput.setInputFiles({name,mimeType:'image/png',buffer});
    await page.waitForFunction(()=>document.querySelector('#quick .pu-area')?.getAttribute('aria-busy')==='false');
  };
  const old=await flat();
  await upload(png({mode:'missing'}));
  const issue=await flat();
  assert.match(issue.caption,/第 3 行.*缺帧/);
  assert.equal(issue.edits,old.edits);
  assert.equal(issue.current,old.current);
  assert.deepEqual(issue.keys,old.keys);
  await upload(png({width:420,height:640}));
  assert.match((await flat()).caption,/420 × 640/);
  await upload(png({rows:[6,8,8,4,5,8,6,6,6]}));
  assert.match((await flat()).caption,/挥手动作/);
  const file=png();
  await upload(file);
  const fresh=await flat();
  assert.match(fresh.caption,/检查通过/);
  assert.equal(fresh.keys.length,16);
  assert.equal(fresh.edits,old.edits+1);
  assert.deepEqual(fresh.marked,[fresh.current]);
  assert.equal(fresh.assets,1);
  await page.locator('#pu-result .pu-revert').click();
  const undone=await flat();
  assert.equal(undone.current,old.current);
  assert.equal(undone.edits,old.edits);
  assert.equal(undone.keys.length,16);
  await upload(file);
  await upload(file);
  assert.equal((await flat()).edits,old.edits+1);
  assert.equal((await flat()).keys.length,16);
  await page.evaluate(()=>{const l=selL();l.props=singleBuddy(l.props.asset);renderQuick()});
  await upload(file);
  assert.deepEqual(await page.evaluate(()=>{const p=selL().props;return [p.cols,p.rows,p.frames,p.rowIdle,p.rowThinking,p.rowDone,p.rowError]}),[8,9,6,0,7,3,5]);
  ok('single file picker, diagnostics, 54-frame auto import, non-destructive undo and legacy remapping');

  await page.evaluate(()=>{
    const layer=selL(),asset=W().assets.find(a=>a.id===layer.props.asset);
    const {asset:id,live,...props}=layer.props;
    buddyLibrary.managed.clear();
    buddyLibrary.setOwned([{asset,props,registered:true}]);
    const other={...asset,id:'aunrelated',name:'保留的普通图片'};
    W().assets.push(other);
    renderQuick();
  });
  await page.locator('#quick [data-companion="acat"]').click();
  assert.deepEqual(await page.evaluate(()=>W().assets.map(a=>a.id)),['aunrelated','acat']);
  await page.evaluate(()=>undo());
  await page.evaluate(()=>{W().assets=W().assets.filter(a=>a.id!=='aunrelated')});
  ok('switching after reopen detaches only unused library references, with originals kept for undo');

  await page.setViewportSize({width:1040,height:640});
  await page.emulateMedia({reducedMotion:'reduce'});
  await upload(png({color:39}),'非常长的角色名'.repeat(10)+'.png');
  const populated=await flat();
  assert.equal(populated.keys.length,17);
  assert.equal(populated.total,17);
  assert.deepEqual(populated.marked,[populated.current]);
  assert.equal(populated.assets,1);
  await page.locator('.cast-now').click();
  await page.keyboard.press('End');
  const fit=await page.evaluate(()=>{
    const btn=document.activeElement, grid=$('#quick .qpets'), g=grid.getBoundingClientRect(),b=btn.getBoundingClientRect();
    return [btn.dataset.companion,b.top>=g.top-1&&b.bottom<=g.bottom+1,grid.scrollWidth<=grid.clientWidth,$('#quick .pu-area').scrollWidth<=$('#quick').clientWidth];
  });
  assert.deepEqual(fit,['aballer',true,true,true]);
  await page.keyboard.press('Enter');
  await page.locator('#quick [data-companion]').first().hover();
  assert.equal(await page.locator('.cast-hover canvas').count(),0);
  assert.equal((await flat()).assets,1);
  ok('large roster, long names, keyboard scrolling, reduced motion and pruning of unused selections');

  // Simulate a picker response after the user has switched to another layer.
  await page.evaluate(()=>{
    window.mcImportCompanion=()=>new Promise(resolve=>{window.finishImport=resolve});
    renderQuick();
  });
  await page.locator('#pu-import').click();
  const changing=await flat();
  await page.evaluate(()=>addModule('sprite'));
  const replacement=await flat();
  await page.evaluate(()=>{
    window.finishImport({ok:false,error:{code:'validation-failed',report:{decode:'不要显示在另一个玩偶上'}}});
  });
  await page.waitForFunction(()=>!document.querySelector('#pu-import')?.disabled);
  const again=await flat();
  assert.equal(again.edits,changing.edits+1);
  assert.deepEqual(again,replacement);
  assert.ok(!again.caption.includes('不要显示'));
  ok('late picker error does not affect another selected companion');
  assert.deepEqual(errors,[]);
  assert.deepEqual(outside,[]);
} finally {
  await writeFile(path.join(output,'checks.json'),JSON.stringify({checks,errors,outside},null,2));
  await browser.close();
}
