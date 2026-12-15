// Shared by the local editor worker and the standalone editor. File bytes never
// travel over the WebView message channel. Pixel checks cannot judge the acting.
(function(root) {
'use strict';
const W=1536, H=1872, CW=192, CH=208, STRIDE=W*4, RAW=(STRIDE+1)*H;
const names=['待机','向右跑','向左跑','完成挥手','跳跃','出错','等待','思考','检查'];
const codexV1=[6,8,8,4,5,8,6,6,6];
const format='CodexPage 8×9 / 每行 6 帧';
const maxBytes=128*1024*1024;
const crcLUT=Uint32Array.from({length:256},(_,i)=>{
  let c=i;
  for(let j=0;j<8;j++) c=c&1 ? (0xedb88320^(c>>>1)) : c>>>1;
  return c>>>0;
});
function crc(bytes,p,end){
  let c=0xffffffff;
  for(let i=p;i<end;i++) c=crcLUT[(c^bytes[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function parsePng(bytes,wantedW=W,wantedH=H){
  const expect=(ok,msg)=>{if(!ok) throw new Error(msg)};
  expect(bytes.length<=maxBytes,'文件超过 128 MiB。请去掉多余元数据，重新导出 PNG。');
  expect([137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x),'请使用静态 PNG。请在绘图工具里导出，不要只改扩展名。');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let firstData=-1;
  let p=8, chunks=0, header=false, done=false,afterData=false,size=0;
  while(p+12<=bytes.length){
    expect(++chunks<=65536,'PNG 的分块数量异常，请重新导出。');
    const len=v.getUint32(p), k=p+8, end=k+len;
    const type=String.fromCharCode(bytes[p+4],bytes[p+5],bytes[p+6],bytes[p+7]);
    expect(end+4<=bytes.length,'PNG 的数据不完整。请重新导出或传输。');
    expect(crc(bytes,p+4,end)===v.getUint32(end),'PNG 校验和不符。请重新导出或传输。');
    if(!header){
      expect(type==='IHDR'&&len===13,'缺少有效的 PNG 文件头。');
      const w=v.getUint32(k),h=v.getUint32(k+4);
      expect(w===wantedW&&h===wantedH,'读到 '+w+' × '+h+'。'+(wantedW===CW?'单帧需为 192 × 208，请先统一比例和位置。':(w===1536&&h===2288?'这是 8 × 11 的画布尺寸。':'')+'请逐格排成 1536 × 1872，不能直接拉伸整张图。'));
      expect(bytes[k+8]===8&&bytes[k+9]===6,'请导出带真实透明通道的 8 位 RGBA PNG。当前颜色类型或位深不符合任务书。');
      expect(bytes[k+10]===0&&bytes[k+11]===0&&bytes[k+12]===0,'请导出标准非交错 PNG。');
      header=true;
    }else if(type==='IDAT'){
      expect(!afterData,'PNG 图像数据块不连续。');
      if(firstData<0)firstData=p;size+=len;
    }else if(type==='IEND'){
      expect(len===0&&end+4===bytes.length,'PNG 尾部有无效数据。');
      done=true;break;
    }else{
      if(firstData>=0) afterData=true;
      expect(!['acTL','fcTL','fdAT'].includes(type),'检测到 APNG 动画。这里需要单张静态 PNG 精灵图。');
      expect(type!=='tRNS' && (type==='PLTE'||(bytes[p+4]&32)!==0),'文件含有不支持的 PNG 数据块。');
    }
    p=end+4;
  }
  expect(header&&done&&size,'PNG 缺少像素数据或文件尾。');
  const z=new Uint8Array(size);let at=0;
  for(let i=firstData;at<size;){
    const n=v.getUint32(i);z.set(bytes.subarray(i+8,i+8+n),at);at+=n;i+=12+n;
  }
  return z;
}
function unfilter(raw,w=W,h=H){
  const stride=w*4;
  if(raw.length!==(stride+1)*h)throw new Error('PNG 解压后的像素数不完整。');
  const a=new Uint8Array(stride*h);let s=0;
  for(let y=0;y<h;y++){
    const type=raw[s++];
    if(type>4) throw new Error('PNG 扫描行格式无效。');
    for(let x=0,i=y*stride;x<stride;x++,i++,s++){
      const l=x<4?0:a[i-4], t=y?a[i-stride]:0, c=x<4||!y?0:a[i-stride-4];
      let d=0;
      if(type===1)d=l;
      else if(type===2)d=t;
      else if(type===3)d=(l+t)>>>1;
      else if(type===4){
        const p=l+t-c, dl=Math.abs(p-l), dt=Math.abs(p-t), dc=Math.abs(p-c);
        d=dl<=dt&&dl<=dc?l:dt<=dc?t:c;
      }
      a[i]=raw[s]+d;
    }
  }
  return a;
}
const issue=(line,frame,message)=>({line,frame,message});
function inspect(a){
  if(a.length!==W*H*4) throw new Error('像素缓冲区长度错误。');
  const errors=[],notes=[],rows=[];let filled=0,empty=0;
  for(let r=0;r<9;r++){
    const cells=[];
    for(let f=0;f<8;f++){
      let count=0,area=0,nearEdge=0,left=CW,right=-1,top=CH,bottom=-1,hash=2166136261,local=2166136261,origin=-1;
      for(let y=0;y<CH;y++)for(let x=0,i=((r*CH+y)*W+f*CW)*4;x<CW;x++,i+=4){
        const alpha=a[i+3];
        if(!alpha) continue;
        count++;
        if(x<4||x>=CW-4||y<4||y>=CH-4) nearEdge++;
        if(alpha<40) continue;
        area++;
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
        hash=Math.imul(hash^(x+y*CW),16777619);
        const color=a[i]|a[i+1]<<8|a[i+2]<<16|alpha<<24;
        hash=Math.imul(hash^color,16777619);
        const pos=x+y*CW;
        if(origin<0)origin=pos;
        local=Math.imul(Math.imul(local^(pos-origin),16777619)^color,16777619);
      }
      const reserved=f>=6,mark=msg=>errors.push(issue(r+1,f+1,msg));
      if(reserved) {
        if(count)mark('保留格有 '+count+' 个非透明像素，须全部清空。');else empty++;
      }else{
        if(area<400)mark(area===0?'动作帧为空或完全不可见。':'清晰可见面积仅 '+area+' 像素，检查是否漏掉主体。');
        else filled++;
        if(nearEdge)mark('四边 4 像素内有内容，检查裁切、背景和串格。');
      }
      cells.push({column:f+1,area,opaqueOrPartial:count,marginPixels:nearEdge,bbox:area?[left,top,right,bottom]:null,fingerprint:(hash>>>0).toString(16),localFingerprint:(local>>>0).toString(16)});
    }
    const active=cells.slice(0,6),ok=active.every(c=>c.area>=400);
    const different=new Set(active.filter(c=>c.area>=400).map(c=>c.fingerprint)).size;
    if(ok){
      if(different<4)errors.push(issue(r+1,0,'仅 '+different+' 幅不同的可见画面，至少需要 4 幅。'));
      if(different>=4&&new Set(active.map(c=>c.localFingerprint)).size===1)errors.push(issue(r+1,0,'所有帧对齐后完全相同，只有平移。请绘制真实的姿势变化。'));
      const foot=active.map(c=>c.bbox[3]),delta=Math.max(...foot)-Math.min(...foot);
      if(r===4){
        if(foot[0]-foot[3]<10)errors.push(issue(5,4,'第 4 帧的最低可见点没有比第 1 帧上移至少 10 像素。'));
        if(Math.abs(foot[5]-foot[0])>4)errors.push(issue(5,6,'落地位置与起始基线相差超过 4 像素。'));
      }else if(delta>(r===1||r===2?10:4)){
        notes.push(issue(r+1,0,'最低可见点相差 '+delta+' 像素，请看回放，区分主动动作和脚底漂移。'));
      }
      const heights=active.map(c=>c.bbox[3]-c.bbox[1]+1);
      if(Math.max(...heights)>Math.min(...heights)*1.30)notes.push(issue(r+1,0,'可见高度变化超过 30%，请检查比例和动作幅度。'));
    }
    rows.push({line:r+1,name:names[r],different,cells});
  }
  const classicLayout=rows.every((row,r)=>row.cells.every((c,i)=>i<codexV1[r]?c.area>0:c.opaqueOrPartial===0));
  if(classicLayout)errors.unshift(issue(0,0,'检测到与经典 57 帧一致的占格方式。默认播放器会在第 4 行读到两个空格。请按每行六帧重新编排。'));
  return {format,ok:errors.length===0,visualReview:'未自动评定人物一致性、动作含义和流畅度',width:W,height:H,filled,empty,classicLayout,errors,notes,rows};
}
async function inflateBrowser(z){
  if(typeof DecompressionStream!=='function')throw Error('此浏览器不支持离线解压。请用新版 Edge 或 Chrome 打开，或使用检查脚本。');
  const reader=new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const raw=new Uint8Array(RAW);let pos=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(pos+value.length>raw.length){await reader.cancel();throw Error('length')}
      raw.set(value,pos);pos+=value.length;
    }
  }catch{throw Error('PNG 图像数据无法解压，或数据长度超出规格。')}
  if(pos!==RAW)throw Error('PNG 解压后的像素数不完整。');
  return raw;
}


async function check(bytes, inflate=inflateBrowser) {
  try {
    const data=parsePng(bytes);
    const raw=await inflate(data, RAW);
    const {ok,errors,notes,classicLayout,filled,empty}=inspect(unfilter(raw));
    return { ok, errors, notes, classicLayout, filled, empty };
  } catch (e) {
    return {ok:false, decode:e?.message || '请重新导出静态 PNG。'};
  }
}
const checker=Object.freeze({check,maxBytes,width:W,height:H});
if(typeof module==='object'&&module.exports)module.exports=checker;
else root.minecodexBuddySheet=checker;
})(globalThis);
