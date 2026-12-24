import assert from 'node:assert/strict';
// Node <file> <Playwright> <Edge> <fresh evidence dir>. Synthetic host, throwaway store; reproduces data-loss paths.
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createEditorSession } from '../../engine/minecodex/editor-session.mjs';
import { createWorkStore } from '../../engine/minecodex/work-store.mjs';
const [playwright, executablePath, output] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const host = new URL('../../prototypes/minecodex-host/', import.meta.url), engine = new URL('../../engine/minecodex/', import.meta.url);
const origin = 'https://minecodex.test/index.html', html = await readFile(new URL('editor.html', host), 'utf8');
const sources = new Map([['index.html', html], ['skin-manager.ico', await readFile(new URL('../../appearance/skin-manager.ico', import.meta.url))]]);
for (const [, name] of html.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g))
  sources.set(name, await readFile(['work-summary.js','todo-view.js','fortune-cards.js','buddy-sheet.js','icon-progress.js'].includes(name) ? new URL(name.replace('.js','.cjs'), engine) : new URL(name, host), 'utf8'));
const adapter = await readFile(new URL('editor-adapter.js', host), 'utf8');
const browser = await chromium.launch({ executablePath, headless: true });
const text = { type:'text', id:'title', name:'标题', region:'main', x:15, y:28, w:70, h:14, props:{ text:'草稿', color:'#ffffff', size:18 } };
const todo = { type:'todo', id:'todo', name:'待办', region:'main', x:10, y:10, w:30, h:40, props:{} };
async function open(name, layers = [text]) {
  const root = join(output, name); await mkdir(root, { recursive: true });
  const store = createWorkStore(root);
  const { id } = await store.create({ v:1, meta:{ name }, theme:{}, layers });
  const gate = Promise.withResolvers(), log = [], disk = { full:false };
  const delayed = Promise.withResolvers();
  const session = createEditorSession({ store, workId:id, getAppearance:() => ({ theme:'day', reducedMotion:true }),
    importAsset(){ throw Error('none'); }, getCatalog:() => ({ downloads:[{ key:'bit', name:'研习室' }] }),
    async getPreset(key){
      await gate.promise;
      if(name==='full')throw Object.assign(Error('PrivateFolder'),{code:'ENOSPC'});
      const work = (await store.load(id)).work;
      work.theme.look=key;
      work.layers=[];
      return {key,name:'研习室',work};
    }, library:{ list:() => ({ items:[] }), use(){} } });
  const page = await browser.newPage({ viewport:{ width:1350, height:820 } });
  await page.route('**/*', r => { const u = new URL(r.request().url()), b = sources.get(u.pathname.slice(1));
    return u.origin !== 'https://minecodex.test' || !b ? r.abort() : r.fulfill({ body:b, contentType:u.pathname.endsWith('.ico')?'image/x-icon':u.pathname.endsWith('.js')?'text/javascript':'text/html; charset=utf-8' }); });
  await page.exposeFunction('sendToEditor', async m => {
    if (m.type === 'editor.closeResult') { log.push({ at:Date.now(), ...m.payload }); return null; }
    if (name === 'timeout' && m.type === 'editor.close') await delayed.promise;
    if (disk.full && m.type === 'work.save') return { v:1, re:m.id, ok:false, error:{ code:'io-failed', message:'无法读取或保存作品，请重试。' } };
    const reply = await session.receive(origin, JSON.stringify(m));
    if (reply?.payload?.closed) log.push({ at:Date.now(), hostClosesWindow:true });
    return reply;
  });
  await page.addInitScript({ content:`window.chrome ??= {}; window.chrome.webview = new EventTarget();
    chrome.webview.postMessage = async m => { const data = await sendToEditor(m); if (data) chrome.webview.dispatchEvent(new MessageEvent('message', { data })); };
    ${adapter}` });
  await page.goto(origin); await page.waitForFunction(() => window.minecodexHostReady);
  const tell = (type, payload = {}) => page.evaluate(data => chrome.webview.dispatchEvent(new MessageEvent('message', { data })), { v:1, type, payload });
  return { page, store, id, gate, delayed, log, disk, stored: async () => (await store.load(id)).work,
    requestClose: () => tell('host.requestClose', { token:'t' }), stay: () => tell('host.closeCancelled') };
}
const startDownload = async p => { await p.evaluate(() => { S.qopen='theme'; renderQuick(); }); await p.locator('#quick [data-look="bit"]').click(); };
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  {
    const e=await open('full');
    e.gate.resolve();
    await startDownload(e.page);
    const toast=e.page.locator('#toast.show');
    await toast.waitFor({state:'visible',timeout:4000});
    const message=await toast.textContent();
    assert.match(message,/磁盘空间/);
    assert.doesNotMatch(message,/网络|PrivateFolder/);
    assert.equal((await e.stored()).layers[0].props.text,'草稿');
    await e.page.close();
    console.log('PASS disk write error reaches the editor without misleading text or private paths');
  }
  {
    const e=await open('todo',[todo,text]);
    const tools=await e.page.evaluate(()=>{
      select('todo'); placeSelTools();
      const count=document.querySelectorAll('button[title="复制一份"],button[title="复制图层"]').length;
      dupLayer(selL());
      return {count,todos:W().layers.filter(l=>l.type==='todo').length};
    });
    assert.deepEqual(tools,{count:0,todos:1});
    await e.page.evaluate(()=>{select('title');placeSelTools();});
    await e.page.locator('#selTools button[title="复制一份"]').click();
    await e.requestClose();
    for(let i=0;i<100&&!e.log.some(x=>x.saved);i++)await wait(40);
    assert.ok(e.log.some(x=>x.saved));
    assert.deepEqual((await e.stored()).layers.map(l=>l.type),['todo','text','text']);
    console.log('PASS one todo and duplicated text survive close and reload');
    await e.page.close();
  }
  {
    const e=await open('inline-download',[{...text,part:'theme'}]);
    await startDownload(e.page);
    await e.page.evaluate(() => {
      inlineEdit(W().layers[0]);
      document.querySelector('textarea.inl').value='下载结束前正在输入';
    });
    e.gate.resolve();
    await e.page.waitForFunction(()=>installingKey===''&&KEPT_LOOKS.includes('bit'));
    await e.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.notEqual(await e.page.evaluate(()=>W().theme.look),'bit','download replaced a live inline edit');
    assert.ok(await e.page.evaluate(()=>document.activeElement===document.querySelector('textarea.inl')),'lost inline focus');
    await e.requestClose();
    for(let i=0;i<100&&!e.log.some(x=>x.saved);i++)await wait(40);
    assert.equal((await e.stored()).layers[0].props.text,'下载结束前正在输入');
    console.log('PASS completed download leaves inline editing intact');
    await e.page.close();
  }
  {
    const e=await open('drop');
    const result=await e.page.evaluate(async()=>{
      setDepth(5); S.left='assets'; renderLeft();
      const dt=new DataTransfer();
      dt.items.add(new File([new Uint8Array(837*1024)],'大图.png',{type:'image/png'}));
      dt.items.add(new File([new Uint8Array(700000)],'视频.mp4',{type:'video/mp4'}));
      const zone=document.querySelector('.drophint')||document.querySelector('#leftBody');
      const send=type=>!zone.dispatchEvent(new DragEvent(type,{dataTransfer:dt,bubbles:true,cancelable:true}));
      const blocked=send('dragover')&&send('drop');
      return {blocked,hint:zone.textContent,toast:document.querySelector('#toast').textContent};
    });
    assert.ok(result.blocked);
    assert.doesNotMatch(result.hint,/拖到这里/);
    assert.match(result.toast,/导入素材/);
    assert.match(await e.page.locator('#saved').textContent(),/文件未导入/);
    await wait(1300);
    assert.equal(await e.page.evaluate(()=>W().assets.length),0);
    assert.equal((await e.stored()).assets.length,0);
    await e.page.close();
    console.log('PASS host blocks file drops without creating partial assets');
  }
  for (const mode of ['text','rename','escape','ime','ime-late','ime-missing-end','back']) {
    const e = await open('inline-'+mode);
    await e.page.evaluate(mode => {
      let field;
      if (mode === 'rename') {
        setDepth(5); S.left='layers'; renderLeft();
        document.querySelector('.lname').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
        field=document.querySelector('.lrow input.field');
        if (!field) throw Error('layer input not mounted');
      } else {
        inlineEdit(W().layers[0]);
        field=document.querySelector('textarea.inl');
      }
      field.value='未按回车';
      if (mode.startsWith('ime')) {
        field.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
        field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
        field.addEventListener('blur',()=>{
          if (mode === 'ime-missing-end') return;
          const complete = () => {
            field.value='组字完成';
            field.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
            field.dispatchEvent(new InputEvent('input',{bubbles:true}));
          };
          if (mode === 'ime-late') setTimeout(complete,25);
          else complete();
        });
      }
      if (mode === 'escape') field.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    },mode);
    if (mode === 'back') await e.page.evaluate(()=>document.querySelector('#bBack').click());
    else await e.requestClose();
    for(let i=0; i<100 && !e.log.some(x=>x.saved||x.hostClosesWindow); i++) await wait(40);
    assert.ok(e.log.some(x=>x.saved||x.hostClosesWindow),mode);
    const row=(await e.stored()).layers[0];
    assert.equal(mode==='rename'?row.name:row.props.text,
      ['ime','ime-late'].includes(mode)?'组字完成':mode==='escape'?'草稿':'未按回车',mode);
    console.log('PASS inline',mode);
    await e.page.close();
  }
  {
    const e = await open('save');
    await startDownload(e.page);
    await e.page.evaluate(() => { W().layers[0].props.text='下载中的修改'; draw(); save(); });
    const start = Date.now();
    await e.requestClose();
    while (!e.log.some(x=>x.saved) && Date.now()-start<2000) await wait(20);
    assert.ok(e.log.some(x=>x.saved && x.at-start<2000),'no close acknowledgement within native deadline');
    assert.equal((await e.stored()).layers[0].props.text,'下载中的修改');
    e.gate.resolve();
    console.log('PASS download + X',Date.now()-start);
  }
  {
    const e = await open('failed-close');
    e.disk.full = true;
    await e.page.evaluate(() => { W().layers[0].props.text='还没决定要不要的修改'; draw(); save(); });
    await e.requestClose();
    for(let i=0;i<100&&!e.log.length;i++)await wait(40);
    assert.equal(e.log[0].saved,false);
    e.disk.full = false;
    await wait(7000);
    assert.equal((await e.stored()).layers[0].props.text,'草稿','saved while the user was asked whether to give the changes up');
    const answered = Date.now();
    await e.stay();
    while ((await e.stored()).layers[0].props.text==='草稿' && Date.now()-answered<9000) await wait(100);
    assert.equal((await e.stored()).layers[0].props.text,'还没决定要不要的修改','staying did not resume the save');
    console.log('PASS failed save waits for the answer of the user');
    await e.page.close();
  }
  {
    const e = await open('timeout');
    await startDownload(e.page);
    await e.page.locator('#bBack').click();
    await e.page.waitForFunction(()=>document.querySelector('#saved').textContent.includes('超时'),null,{timeout:16000});
    await e.page.evaluate(() => { W().layers[0].props.text='超时后的修改'; draw(); save(); });
    e.delayed.resolve(); e.gate.resolve();
    await e.page.waitForFunction(()=>installingKey===''&&KEPT_LOOKS.includes('bit'));
    await wait(2000);
    assert.notEqual(await e.page.evaluate(()=>W().theme.look),'bit','abandoned close lost subsequent edits');
    assert.ok(!e.log.some(x=>x.hostClosesWindow),'abandoned return closed the host');
    assert.equal((await e.stored()).layers[0].props.text,'超时后的修改');
    console.log('PASS abandoned return + subsequent save');
  }
} finally { await browser.close(); }
