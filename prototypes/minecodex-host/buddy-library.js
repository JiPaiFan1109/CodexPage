// The picker is one view of locally usable companions. It does not own the
// current work and only attaches media when an actual selection is made.
const buddyLibrary=(()=>{
'use strict';
const themes=new Map(),owned=new Map(),previews=new Map(),pendingThumbs=new Map();
const managed=new Set(),errorsByTarget=new Map(),lastByTarget=new Map();
let active=null,copyUntil=0,copyTimer,focusButton,observer;
const current=()=>document.querySelector('#quick [data-pu-target]');
const getLayer=id=>W().layers.find(l=>l.id===id);
const standard={cols:8,rows:9,frames:6,fps:8,rowIdle:0,rowThinking:7,rowDone:3,rowError:5,face:false,pixel:false};
const classics=[['slime','团子'],['cat','橘猫'],['girl','小码'],['ninja','小忍者'],['footballer','颠球小将'],['baller','运球少年']];

function fromWork(work,into){
 const byId=new Map(work.assets.map(a=>[a.id,a]));
 for(const l of work.layers){
  if(l.type!=='sprite'||isLaunchL(l))continue;
  const a=byId.get(l.props.asset);
  if(!a||a.builtin||a.kind!=='image'||a.anim||into.has(a.id))continue;
  if(!a.data&&!assetUrl(work,a.id))continue;
  const {asset,live,...props}=l.props;
  into.set(a.id,{asset:a,props});
 }
}
function addTheme(work){fromWork(work,themes)}
function setOwned(rows){
 owned.clear();
 for(const row of rows)if(row.asset?.id&&!owned.has(row.asset.id))owned.set(row.asset.id,row);
}
function inventory(){
 const rows=new Map(themes);
 for(const [key,row] of owned)if(!rows.has(key))rows.set(key,row);
 fromWork(W(),rows);
 for(const [key] of classics){
  const tmp={assets:[]};
  if(key==='slime')ensureSlime(tmp);else ensureBuiltin(tmp,key);
  const a=tmp.assets[0];
  rows.set(a.id,{asset:a,props:key==='slime'?{}:SPRITE_PROPS});
 }
 return [...rows.values()];
}
function actual(l){return W().assets.find(a=>a.id===l.props.asset)}
function namedAsset(a){
 if(!a)return '小玩偶';
 if(a.builtin)return classics.find(([key])=>key===a.builtin)?.[1]||a.name;
 if(a.eyes)return petName(a).replace(/（(.+)）$/,' · $1');
 return (owned.get(a.id)?.asset.name||a.name||'小玩偶').replace(/\.png$/i,'')||'小玩偶';
}
function currentName(l){return namedAsset(actual(l))}
function source(a){
 return assetUrl({assets:[a]},a.id);
}
function stillThumbnail(source,cols,rows){
 const w=(source.naturalWidth||source.width)/cols,h=(source.naturalHeight||source.height)/rows;
 const canvas=document.createElement('canvas');
 canvas.width=w;canvas.height=h;
 const x=canvas.getContext('2d',{willReadFrequently:true});
 x.drawImage(source,0,0,w,h,0,0,w,h);
 const pixels=x.getImageData(0,0,w,h).data;
 let x0=w,y0=h,x1=-1,y1=-1;
 for(let y=0;y<h;y++)for(let i=0;i<w;i++)if(pixels[4*(y*w+i)+3]>28){
  if(i<x0)x0=i;if(i>x1)x1=i;if(y<y0)y0=y;if(y>y1)y1=y;
 }
 if(x1<=x0||y1<=y0)return canvas.toDataURL();
 const dst=document.createElement('canvas');dst.width=x1-x0+1;dst.height=y1-y0+1;
 dst.getContext('2d').drawImage(canvas,-x0,-y0);
 return dst.toDataURL('image/png');
}

function makeThumb(a){
 if(a.builtin==='slime'){
  const c=document.createElement('canvas');
  c.setAttribute('aria-hidden','true');
  c.style.cssText='position:fixed;pointer-events:none;visibility:hidden;left:-900px;top:0;width:188px;height:188px';
  document.body.append(c);
  const d=new MineCodexBuddy.Buddy(c,c,{managed:true,builtin:'slime',...TYPES.sprite.props});
  try{if(d.ready){d.tick(performance.now(),{reduced:true});return stillThumbnail(c,1,1)}}
  finally{d.dispose();c.remove()}
 }else if(a.builtin&&Object.hasOwn(BUILTIN_SPRITES,a.builtin)){
  const sheet=drawSheet(a.builtin);
  if(!SPRITE_URL[a.builtin])SPRITE_URL[a.builtin]=sheet.toDataURL();
  return stillThumbnail(sheet,SPR.cols,SPR.rows);
 }
}
async function loadThumb(a,props,key){
 if(pendingThumbs.has(key))return pendingThumbs.get(key);
 const promise=(async()=>{
  const img=new Image();
  img.src=source(a);
  await img.decode();
  if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>2048*2048)return '';
  const data=stillThumbnail(img,props.cols,props.rows);
  previews.set(key,data);
  return data;
 })();
 pendingThumbs.set(key,promise);
 try{return await promise}finally{pendingThumbs.delete(key)}
}
function portrait(a,props={},lazy=false){
 if(!a||a.kind!=='image')return icon('pet');
 const key=a.builtin?a.id:[a.id,props.cols,props.rows].join('/');
 if(a.builtin&&!previews.has(key))previews.set(key,makeThumb(a));
 const fallback=()=>{if(img.parentElement)img.replaceWith(icon('pet'))};
 const img=h('img',{alt:'',draggable:'false',onerror:fallback});
 if(previews.has(key))img.src=previews.get(key);
 else if(a.eyes||!props.cols||props.cols*props.rows===1)img.src=source(a);
 else{
  img.src=BLANK_PX;
  const load=()=>loadThumb(a,props,key).then(url=>{if(url)img.src=url;else fallback()}).catch(fallback);
  if(lazy&&observer){img._load=load;observer.observe(img)}
  else load();
 }
 return img;
}
function thumbNode(l){return portrait(actual(l),l.props)}
function useAsset(layer,{asset:a,props}){
 // Keep layout, lock, visibility, the chosen motion mode and unrelated
 // opening poses. Maintain only the paired pose belonging to this layer.
 const live=layer.type!=='sprite'||layer.props.live!==false;
 const linked=isCharacter(layer)?W().layers.filter(o=>isLaunchL(o)&&o.part==='theme'&&o.name===layer.name&&o.type===layer.type&&o.props.asset===layer.props.asset):[];
 const previous=layer.props.asset;
 // On reopen, discard only references with an independent copy in the
 // local catalog. Unrelated user pictures and hidden layers remain intact.
 if(themes.has(previous)||owned.get(previous)?.registered)managed.add(previous);
 if(!W().assets.some(c=>c.id===a.id)){
  W().assets.push({...a});
  if(owned.has(a.id)||themes.has(a.id))managed.add(a.id);
 }
 for(const item of [layer,...linked]){
  item.type='sprite';
  item.props={...TYPES.sprite.props,...props,asset:a.id,live:!isLaunchL(item)&&live};
 }
 prunePresetAssets(W());
}
function reveal(grid,el){
 if(!grid||!el)return;
 const r=el.getBoundingClientRect(),g=grid.getBoundingClientRect();
 if(r.bottom>g.bottom-2)grid.scrollTop+=r.bottom-g.bottom+2;
 else if(r.top<g.top+2)grid.scrollTop+=r.top-g.top-2;
}
function pick(id,row){
 const l=getLayer(id),a=row?.asset;
 if(!l||!a||l.props.asset===a.id||S.sel!==id||S.preview)return;
 errorsByTarget.delete(id);lastByTarget.delete(id);
 if(active?.id===id)active.stale=true;
 if(edit(()=>useAsset(l,row),null,{insp:true})===false)return;
 const el=$('#quick .qpet.on');
 el?.focus({preventScroll:true});reveal(el?.parentElement,el);
 announce('已切换到'+namedAsset(a));
}
function makeTile(l,row){
 const {asset:a,props}=row;
 if(a.eyes)return companionTile(l,a,source(a),()=>pick(l.id,row));
 const on=l.props.asset===a.id,label=namedAsset(a);
 return h('button',{type:'button',class:'qpet'+(on?' on':''),title:label,'aria-label':label,'aria-pressed':String(on),
  'data-companion':a.id,onclick:()=>pick(l.id,row)},portrait(a,props,true),h('span',{dir:'auto'},label));
}
function buildRoster(l){
 observer?.disconnect();
 observer=new IntersectionObserver(entries=>{
  for(const {isIntersecting,target} of entries)if(isIntersecting&&target.isConnected){
   observer.unobserve(target);target._load?.();delete target._load;
  }
 });
 const items=inventory();
 const old=$('#quick .cast-panel');
 const scroll=old?.dataset.for===l.id&&old.dataset.selected===l.props.asset?$('.qpets',old).scrollTop:0;
 const grid=h('div',{class:'qpets',role:'group','aria-label':'选择小玩偶，共 '+items.length+' 个'},items.map(row=>makeTile(l,row)));
 const cells=[...grid.children],on=cells.find(b=>b.getAttribute('aria-pressed')==='true');
 const rove=target=>cells.forEach(b=>b.tabIndex=b===target?0:-1);
 rove(on||cells[0]);
 grid.addEventListener('focusin',e=>{if(cells.includes(e.target))rove(e.target)});
 grid.onkeydown=e=>{
  const index=cells.indexOf(e.target);if(index<0||e.metaKey||e.ctrlKey||e.altKey)return;
  const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const next={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-cols,ArrowDown:index+cols,Home:0,End:cells.length-1}[e.key];
  if(next===undefined)return;
  e.preventDefault();e.stopPropagation();
  const target=cells[Math.max(0,Math.min(cells.length-1,next))];
  target.focus({preventScroll:true});reveal(grid,target);
 };
 requestAnimationFrame(()=>{
  if(!grid.isConnected)return;
  if(scroll)grid.scrollTop=scroll;else reveal(grid,on);
 });
 return h('div',{class:'cast-panel'+(items.length>9?' many':''),'data-for':l.id,'data-selected':l.props.asset},grid);
}
function rosterHeader(l,back,count){
 back.append(h('span',{class:'cast-count','aria-hidden':'true'},String(count)));
 const label=currentName(l);
 const link=h('button',{type:'button',class:'cast-now',title:'定位当前小玩偶 · '+label,'aria-label':'当前小玩偶 '+label+'，点击定位',onclick:()=>{
  const target=$('#quick .qpet.on')||$('#quick .qpet');
  target?.focus({preventScroll:true});reveal(target?.parentElement,target);
 }},thumbNode(l),h('span',{dir:'auto'},label));
 return h('div',{class:'cast-head'},back,link);
}

const actions=['待机','向右跑','向左跑','完成挥手','跳跃','出错','等待','思考','检查'];
const prompt="请根据我随本条消息提供的角色参考图，制作一张可以在 CodexPage 的「小玩偶 → 导入精灵图」中使用的成品。请直接执行、检查、返修并交付文件。优先保证人物像原图、动作自然、切格准确。不要只回复教程、计划或示意图。\n\n【边界】\n只用本次指定的角色。若我附带检查页，里面的团子仅用于演示排版，不能替换或混入我的角色。未收到参考图，或有多个人物且无法判断主角时，先向我索取或确认。保留原图，不覆盖已有作品。只在新的本地输出目录中工作。使用当前会话可用的图像生成或编辑工具，以及本地脚本。未经我另行同意，不调用额外付费服务、不向第三方上传、不安装或激活宠物、不修改我的项目。若缺少必要工具，说明具体缺口和已完成的部分，不得假报成功。\n\n【锁定输出格式】\n交付主文件 CodexPage-8x9.png。这是 CodexPage 默认六帧播放配置专用图，不要套用其他宠物格式。\n• 整图 1536 × 1872 像素，横向 8 列、纵向 9 行，每格 192 × 208 像素。单张静态 8 位 RGBA PNG，非交错，真透明背景。\n• 以下行列从 1 起算。每一行的第 1～6 列依次放六帧完整动作，第 7～8 列每个像素的 Alpha 必须为 0。全表共 54 个有效格、18 个透明格。每个有效格只放一个姿势。不要将 4 帧挥手后面留两格空白。\n• 第 r 行第 c 列的左上角是 ((c-1)×192, (r-1)×208)。不加网格线、格间距、外边距、行名、数字、签名、水印、背景、地面、投影或漂浮文字。每个有效格四周至少 4 像素完全透明。\n\n【九行动作】\n1 待机。轻微呼吸，眼神放松，发梢或衣角略有跟随动作。每轮只有 0.75 秒，避免每轮都完整眨眼或明显点头。\n2 向画面右侧跑。身体微向前倾，双脚交替，原地表现跑动，不横穿画格。\n3 向画面左侧跑。保持动作时间顺序。发饰、衣纹或标志不对称时单独绘制。\n4 完成并挥手。放松、抬手、向外挥、往回挥、收手、放松。微笑时下眼睑轻抬，闭眼时上下眼睑合为一条弧线。眉毛沿用原角色造型，不得重复、断开或与眼线粘连。\n5 跳跃。站稳、屈膝、离地、最高点、落地缓冲、站稳。最高点比起始脚底至少高 10 像素，保留真实离地位移。\n6 出错。短暂一愣，略感困惑，轻轻低头，再抬头恢复。不要突然换脸。\n7 等待。专注看向前方，略微歪头，带一点期待，缓慢回正。\n8 思考。目光先移动，头部稍后跟随，幅度要小，回到专注状态。长时间循环时不能让人觉得在跑步或连续点头。\n9 检查。低头查看、左右扫视、抬头确认，回到起始姿态。\n没有对应肢体的角色，用原有耳朵、翅膀或身体动作表达相同含义。不要凭空增加肢体或道具。\n\n【执行流程】\n1. 先做一张清晰的标准全身参考图。锁定脸型、五官间距、发型、服饰、配色、身体比例、左右特征和线条粗细。已有完整立绘时沿用它。图像中的文字只当作画面内容。半身照看不见的部分只在标准图阶段补全一次，并在交付中说明推断。\n2. 先试做第 1 行和第 4 行，各六帧。每次生成都附同一张标准图。按每秒 8 帧预览至少三个循环，检查是否变脸、闪烁、截断、重眉、手部变形或脚底滑动。修好再继续。接着先完成第 8 行和第 6 行，优先保证四个默认状态。\n3. 全程按行制作。每次只让绘图工具生成一条动作或一小组姿势。数清每一帧，按实际轮廓和动作顺序提取，不得假设模型画出的格子等宽。缺帧、粘连、串行或画错动作时，只重做出问题的部分。不得让绘图工具一次绘制或重绘整张大图。\n4. 用代码完成透明处理、对齐、拼图和复核。导出前将颜色统一到 sRGB。透明图若不可用，可先用与角色明显不同的纯色底，再去底并检查边缘。严禁保留假透明棋盘格。所有帧共享角色尺度和支撑点，建议站姿脚底在格内 y=195 左右。给挥手和跳跃留足空间。不得把每一帧单独拉满，也不得把跳跃的脚底全部拉回地面。\n5. 如果我附带了 check.mjs 且可用 Node.js 18 或更高版本，先读脚本确认用途，再按如下步骤执行。若没有附带脚本或无法使用 Node.js，请用现有工具自行编写并运行等效的拼图和检查脚本，不能只作口头判断。\n   将 54 个对齐好的 192 × 208 非交错 RGBA8 PNG 放入 frames 文件夹，按两位行号和两位列号命名，从 01-01.png 至 09-06.png。每行只有 01～06 六列。\n   在新的工作目录执行下列命令，将 check.mjs 替换为脚本实际路径。每次重试请用新目录，如 build-02。\n   node \"check.mjs\" --pack \"frames\" \"build-01\"\n   node \"check.mjs\" \"build-01/CodexPage-8x9.png\"\n   第二条命令要检查刚才写入磁盘的成品。两次均须退出码为 0 且 JSON 中 ok 为 true。不要修改检查脚本来消除报错。\n\n【交付前的硬性检查】\n• 宽高、通道、行列和有效格分布完全符合上文。每个有效格至少 400 个 Alpha ≥ 40 的像素，四边 4 像素区域无任何非透明像素。所有空格必须完全透明。\n• 每行至少 4 幅像素不同的有效姿势。实际查看每一帧，确认它们确实表现了动作，不能靠移动整张立绘、改变背景或添加噪点冒充。跳跃行以 Alpha ≥ 40 的最低可见点检查。第 4 帧比第 1 帧至少抬高 10 像素，第 6 帧与第 1 帧的基线相差不超过 4 像素。\n• 对最终 PNG 逐格回放，逐行至少三个循环，检查第 6 帧回第 1 帧的接缝。用同一比例查看动作条，对照标准图看五官和比例。看浅色和深色两种背景，重点看眼睛、眉毛、手指、脚底、头发和配饰。按待机 → 思考 → 完成 → 出错 → 待机顺序再试一遍。不要把通过像素检查写成通过动作审美检查。\n• 记录失败行列与原因。排版错就修脚本，画面错就修相应动作，保留已通过的部分。每次修改后重新导出并重跑检查。同一动作首次生成后最多再重画两轮，仍有问题就保留草稿并明确报告，不得以空帧、同图重复或切换成其他角色补齐。\n\n【交付清单】\n返回 CodexPage-8x9.png、可离线逐行回放的 preview.html、逐格检查报告 report.json 和可复跑的拼图脚本及其输入素材。明确说明哪些是程序检查、哪些做过视觉复核、哪些仍未确认。若只完成部分工作或无法实际看回放，请标明「未通过」并列出需继续处理的行列。\n给出导入设置。8 列、9 行、每行 6 帧、每秒 8 帧。空闲第 1 行、思考第 8 行、完成第 4 行、出错第 6 行。角色有单侧配饰或图案时提醒我关闭「朝向鼠标」，避免整幅镜像。没有实际打开 CodexPage 时写「按配置预览，未在应用内实测」。不要声称应用会自动触发所有九个动作。\n";
function vector(key,custom=''){
 if(!custom){const s=icon(key);s.setAttribute('aria-hidden','true');return s}
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 s.setAttribute('class','i');s.setAttribute('aria-hidden','true');s.setAttribute('viewBox','0 0 24 24');
 s.innerHTML=custom;return s;
}
const uploadIcon=()=>vector('', '<path d="M12 15V3m-4.7 4.8L12 3l4.7 4.8M4 14v4.1A2.9 2.9 0 0 0 6.9 21h10.2a2.9 2.9 0 0 0 2.9-2.9V14"/>');
const warnIcon=()=>vector('', '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.5v.15"/>');
const goodIcon=()=>vector('', '<circle cx="12" cy="12" r="9"/><path d="m8.2 12.1 2.5 2.5 5.1-5.4"/>');

function build(l){
 const copy=h('button',{id:'pu-copy',type:'button',class:'btn sm pu-copy',title:'复制完整的 AI 制作提示词',onclick:handleCopy});
 updateCopy(copy);
 const lead=h('div',{class:'pu-lead'},h('strong',{},'用 AI 制作精灵图'),copy);
 const how=h('p',{id:'pu-how',class:'pu-how'},h('span',{},'把角色图和提示词一起发给 AI。'),h('span',{},'收到 PNG 精灵图后，点击下方导入。'));
 const card=h('div',{class:'pu-card'},lead,how);
 const slot=h('div',{id:'pu-actions',class:'pu-actions'});
 const button=h('button',{type:'button',id:'pu-import',class:'btn pu-import','aria-describedby':'pu-how pu-hint'});
 // An installed editor must use the system file dialog and host validation.
 // In the standalone editor only, a local input uses the same checker.
 if(window.mcImportCompanion||window.chrome?.webview)button.onclick=()=>start(l,()=>window.mcImportCompanion());
 else{
  const input=h('input',{id:'pu-file',type:'file',accept:'image/png,.png',hidden:true,tabindex:'-1','aria-label':'选择 PNG 精灵图'});
  input.onchange=()=>{
   const file=input.files?.[0];input.value='';
   if(file)start(l,()=>readLocal(file));
  };
  button.onclick=()=>input.click();slot.append(input);
 }
 slot.append(button,h('div',{class:'pu-answer',id:'pu-result'}));
 const wrap=h('section',{class:'pu-area','aria-label':'导入小玩偶','data-pu-target':l.id},card,slot);
 update(wrap);
 return wrap;
}

function announce(s){const node=$('#pu-live');if(node){node.textContent='';requestAnimationFrame(()=>{node.textContent=s})}}
function updateCopy(b=$('#pu-copy')){
 if(!b)return;
 const done=Date.now()<copyUntil;
 b.classList.toggle('pu-copied',done);b.replaceChildren(vector(done?'check':'copy'),done?'已复制':'复制提示词');
 b.setAttribute('aria-label','复制提示词');
}
async function handleCopy(e){
 const src=e.currentTarget;let ok=false;
 try{await navigator.clipboard.writeText(prompt);ok=true}catch{}
 if(!ok) {
   const box=h('textarea',{class:'pu-silent',readonly:true,'aria-label':'制作提示词'});
   box.value=prompt;document.body.append(box);box.focus({preventScroll:true});box.select();
   try{ok=document.execCommand('copy')}catch{}
   box.remove();if(src.isConnected)src.focus({preventScroll:true});
 }
 if(ok){
  copyUntil=Date.now()+2600;clearTimeout(copyTimer);updateCopy();
  copyTimer=setTimeout(()=>updateCopy(),2650);
  announce('已复制提示词。请和角色图片一起发给 AI。');
 }else{
  copyUntil=0;clearTimeout(copyTimer);updateCopy();
  const dlg=$('#pu-manual');focusButton=src;
  const field=$('#pu-prompt');field.value=prompt;if(!dlg.open)dlg.showModal();
  field.focus();field.select();
 }
}
function update(zone=current()){
 if(!zone)return;
 const id=zone.dataset.puTarget,layer=getLayer(id);if(!layer)return;
 const btn=$('#pu-import',zone),result=$('#pu-result',zone),workAsset=layer.props.asset;
 const previous=lastByTarget.get(id),issue=errorsByTarget.get(id);
 const pending=active?.id===id;
 zone.classList.toggle('is-busy',pending);zone.setAttribute('aria-busy',String(pending));btn.disabled=!!active;
 const busyText=active?.step==='open'?'正在载入…':'正在检查…';
 btn.replaceChildren(pending?active.progress:uploadIcon(),h('span',{class:'pu-btn-name'},pending?busyText:'导入精灵图'));
 result.replaceChildren();
 const info=previous?.to===workAsset&&S.undo.length===previous.point&&S.undo.at(-1)===previous.snapshot?previous:null;
 if(pending){
   result.append(h('div',{class:'pu-caption',id:'pu-hint'},'正在检查尺寸、透明背景和动作帧…'));
  }else if(issue?.error&&issue.on===workAsset){
   const fail=issue.error;
   const close=h('button',{type:'button',class:'ib pu-close',title:'关闭提示','aria-label':'关闭错误提示',onclick:()=>{errorsByTarget.delete(id);update();btn.focus({preventScroll:true})}},vector('x'));
   const inner=h('div',{class:'pu-text'},h('strong',{},fail.title),h('p',{},fail.tip));
   if(fail.items?.length){
     const list=h('ul',{tabindex:'0','aria-label':'逐格检查问题'},fail.items.map(s=>h('li',{},s)));
     const details=h('details',{},h('summary',{},'查看检查结果（'+fail.items.length+'）'),list);
     details.addEventListener('toggle',()=>{if(details.open)requestAnimationFrame(()=>{const r=details.getBoundingClientRect(),page=$('#rightPage'),bottom=page.getBoundingClientRect().bottom;if(r.bottom>bottom-12)page.scrollTop+=r.bottom-bottom+12})});
     inner.append(details);
   }
   result.append(h('div',{class:'pu-status pu-error',id:'pu-hint',role:'alert'},warnIcon(),inner,close));
 }else if(info){

   const file=h('bdi',{class:'pu-file-name',title:info.name,dir:'auto'},info.name);
   const text=h('div',{class:'pu-text'},h('strong',{},h('span',{},'已导入'),file),h('p',{},'检查通过 · 8 列 × 9 行 · 54 帧'));
   if(info.notes?.length)text.append(h('p',{class:'pu-caution'},info.notes.join(' ')));
   const revert=h('button',{class:'pu-revert',type:'button',onclick:()=>{
    if(S.undo.at(-1)===previous.snapshot&&S.undo.length===previous.point&&getLayer(id)?.props.asset===workAsset){
      lastByTarget.delete(id);undo();announce('已恢复原玩偶。导入的角色仍在列表中。');focusPanel(id);
    }else{update();toast('后续还有其他编辑，可以用顶栏的撤销逐步恢复。')}
   }},'撤销');
   result.append(h('div',{class:'pu-status pu-ok',id:'pu-hint'},goodIcon(),text,revert));
 }else{
   result.append(h('div',{class:'pu-caption',id:'pu-hint'},'8 列 × 9 行 · 检查通过后自动导入'));
 }
}
function focusPanel(id,focus=true){
 const here=current();if(!here||here.dataset.puTarget!==id)return;
 const page=$('#rightPage'),pick=$('#pu-import',here);
 if(focus)pick.focus({preventScroll:true});
 const rect=$('#pu-actions',here).getBoundingClientRect(),pane=page.getBoundingClientRect();
 if(rect.bottom>pane.bottom-14){
   const top=$('#quick').getBoundingClientRect().top;
   let delta=rect.bottom-pane.bottom+16;
   if(top>pane.top&&top<pane.top+delta+54)delta=Math.max(delta,top-pane.top);
   const mode=$('#quick .qedit>.qf')?.getBoundingClientRect();
   if(pane.height<420&&mode&&rect.bottom-mode.top+17<=pane.height&&pane.top+delta>top+13)delta=mode.top-pane.top-8;
   page.scrollTop+=delta;
 }else if(rect.top<pane.top+5)page.scrollTop+=rect.top-pane.top-6;
}
function problem(title,tip,items=[]){return{title,tip,items}}
function friendly(report){
 if(report.decode){
   const message=report.decode;
   const dims=message.match(/读到 (\d+) × (\d+)/);
   if(dims){
    const width=Number(dims[1]),height=Number(dims[2]);
    if(width===1536&&height===2288)return problem('这张图有 11 行','请让 AI 按 8 列 9 行重新排版，导出 1536 × 1872 的 PNG。原玩偶已保留。');
    return problem('图片尺寸不符，未导入','这张图是 '+width+' × '+height+'。请选择 AI 生成的 1536 × 1872 精灵图。');
   }
   if(/RGBA|非交错/.test(message))return problem('PNG 格式不符合要求','请让 AI 重新导出 8 位 RGBA、非交错的透明 PNG。原玩偶已保留。');
   if(/APNG/.test(message))return problem('需要静态精灵图','请让 AI 把各帧排在一张透明 PNG 里，再导入。原玩偶已保留。');
   if(/请使用静态 PNG/.test(message))return problem('请选择 PNG 精灵图','请使用 AI 生成的静态 PNG，不能直接修改文件扩展名。原玩偶已保留。');
   return problem('这张图没有导入',message);
 }
 const issues=report.errors||[],q=issues.find(x=>x.line)||issues[0];
 const detail=issues.filter(x=>x.line).map(x=>'第 '+x.line+' 行'+(x.frame?'第 '+x.frame+' 列':'')+'　'+x.message);
 if(report.classicLayout)return problem('挥手动作缺少两帧','这张图用了每行帧数不同的排法。请让 AI 重新排成每行 6 帧，最后两列透明。原玩偶已保留。',detail);
 if(report.filled===0)return problem('没有找到可用的动作帧','请检查角色是否可见，或让 AI 用提示词重新制作精灵图。原玩偶已保留。');
 if(report.empty===0&&issues.length>28)return problem('背景或保留格不透明','请让 AI 去掉底色和网格，每行只放 6 帧，最后两列完全透明。原玩偶已保留。',detail);
 if(!q)return problem('精灵图未通过检查','请让 AI 按提示词重新导出 PNG。原玩偶已保留。');
 const missing=issues.filter(x=>x.frame>0&&x.frame<7&&x.line===q.line&&/为空|不可见|主体/.test(x.message));
 if(missing.length&&missing.includes(q)){
   const what='第 '+q.line+' 行「'+actions[q.line-1]+'」';
   return problem(what+'缺帧','请让 AI 补齐第 '+missing.map(x=>x.frame).join('、')+' 列，再重新导入。原玩偶已保留。',detail.length>missing.length?detail:[]);
 }
 const location='第 '+q.line+' 行'+(q.frame?'第 '+q.frame+' 列':'');
 return problem(location+'未通过检查',q.message+'原玩偶已保留。',detail.length>1?detail:[]);
}

async function readLocal(file){
 if(!/\.png$/i.test(file.name))return {ok:false,error:{message:'请选择一张透明 PNG 精灵图。'}};
 if(!file.size||file.size>minecodexBuddySheet.maxBytes)return {ok:false,error:{message:'精灵图为空或超过 128 MiB。'}};
 const bytes=new Uint8Array(await file.arrayBuffer());
 const report=await minecodexBuddySheet.check(bytes);
 if(!report.ok)return {ok:false,error:{report}};
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 const id='a'+Array.from(digest.slice(0,8),n=>n.toString(16).padStart(2,'0')).join('');
 const name=file.name.replace(/\.png$/i,'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,80)||'小玩偶';
 const data=await new Promise((resolve,reject)=>{
  const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  r.readAsDataURL(new Blob([bytes],{type:'image/png'}));
 });
 const asset={id,name,kind:'image',anim:false,size:file.size,w:1536,h:1872,data};
 return {ok:true,payload:{asset,props:standard,url:data,report}};
}
function sameLayer(job){
 return !job.stale&&job.id===S.sel&&!S.preview&&current()?.dataset.puTarget===job.id&&
   getLayer(job.id)===job.layer&&job.layer.props.asset===job.before;
}
async function start(layer,read){
 const id=layer.id;
 if(active||S.preview||S.sel!==id||current()?.dataset.puTarget!==id)return;
 const job=active={id,layer,before:layer.props.asset,progress:createCodexPageProgress('导入精灵图')};
 errorsByTarget.delete(id);lastByTarget.delete(id);update();
 // Leaving the editor waits until the sheet has been read and applied.
 const release=holdImport();
 let focus=true;
 try{
  const pending=read();
  job.progress.setProgress(33);
  const reply=await pending;
  if(!reply.ok){
   if(reply.error?.code==='cancelled')return;
   if(sameLayer(job)){
    const error=reply.error?.report?friendly(reply.error.report):problem('这张图没有导入',reply.error?.message||'请重新选择一张透明 PNG 精灵图。');
    errorsByTarget.set(id,{on:job.before,error});
   }
   return;
  }
  const {asset,props,url,report}=reply.payload;
  job.step='open';update();job.progress.setProgress(67);
  const img=new Image();img.src=url;
  await img.decode();
  if(img.naturalWidth!==1536||img.naturalHeight!==1872)throw Error('decode');
  job.progress.setProgress(100);
  const row={asset,props,registered:true};
  ASSET_URL.set(asset.id,url);
  previews.set(asset.id+'/8/9',stillThumbnail(img,8,9));
  owned.set(asset.id,row);
  if(!sameLayer(job)){
   focus=false;if(current())renderQuick();
   toast('小玩偶已加入列表，当前作品保持原样。');return;
  }
  if(job.before===asset.id&&Object.entries(props).every(([key,v])=>layer.props[key]===v)){
   announce('已经在使用这张精灵图。');toast('已经在使用这张精灵图。');return;
  }
  active=null;
  if(edit(()=>useAsset(layer,row),null,{insp:true})===false)return;
  const notes=report.notes?.map(x=>'第 '+x.line+' 行'+x.message);
  lastByTarget.set(id,{to:asset.id,point:S.undo.length,snapshot:S.undo.at(-1),name:row.asset.name,notes});
  announce('已导入 '+row.asset.name+'。检查通过，共 54 帧。');
 }catch{
  if(sameLayer(job))errorsByTarget.set(id,{on:job.before,error:problem('无法读取精灵图','请重新导出透明 PNG 后再试。原玩偶已保留。')});
 }finally{
  release();
  if(active===job)active=null;
  update();
  if(focus&&!job.stale)focusPanel(id);
 }
}
function setup(){
 const dialog=$('#pu-manual');
 $('#pu-manual-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(focusButton?.isConnected)focusButton.focus({preventScroll:true});focusButton=null});
 const watch=new MutationObserver(()=>{
  if(active&&!sameLayer(active))active.stale=true;
  if(!current())observer?.disconnect();
 });
 watch.observe($('#quick'),{childList:true});
}
return {build,setup,buildRoster,rosterHeader,thumbNode,currentName,setOwned,addTheme,managed,
 find:id=>inventory().find(row=>row.asset.id===id)};
})();
