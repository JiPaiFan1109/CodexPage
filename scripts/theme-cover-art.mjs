// Original landscape cover illustrations. These are independent of the downloaded
// art. No input images, fonts, external tools, network or project artwork needed.
import { crc32, deflateSync } from 'node:zlib';

const scenes = new Map([
  // Midnight, horizon, highlight, distant ridge, foreground, reflection, subject, motif.
  ['bit',              ['031525','0d756d','ffd78b','206365','031e2c','13757c', .69,'bridge']],
  ['gallery-giyu',     ['061838','2571a9','bbf9ff','154e76','051c3e','1bb6bf', .66,'tide']],
  ['gallery-shinobu',  ['170e47','8b60cf','f7c9f5','593b8e','1e1645','974b9f', .74,'petals']],
  ['gallery-rengoku',  ['451435','fe5922','fff2a3','d13016','300f24','df3924', .60,'embers']],
  ['gallery-mitsuri',  ['834783','ffb4a6','fff1bf','c36387','4c244e','f39289', .71,'orchard']],
  ['gallery-muichiro', ['26546e','8dd8ca','fffcdb','4d9d9e','112c45','4db0bc', .58,'fog']],
  ['gallery-obanai',   ['171b3d','645794','f3fbd6','41426f','0d1f30','7db7aa', .70,'river']],
  ['gallery-sanemi',   ['094442','55a986','ffe494','4c9472','062d34','84b459', .62,'wind']],
  ['gallery-tengen',   ['11132c','82446a','ffca97','4e3468','171834','874077', .68,'fireworks']],
  ['gallery-gyomei',   ['30262a','bf724d','ffe388','96553b','241f2c','ab7e51', .67,'peaks']],
]);

export function usesIllustration(key) { return scenes.has(key); }

const width = 672, height = 394, tau = 2 * Math.PI;
const rgb = hex => hex.match(/../g).map(v => parseInt(v, 16));
const clamp = x => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * clamp(t);

function pack(type, bytes) {
  const chunk = Buffer.alloc(bytes.length + 12);
  chunk.writeUInt32BE(bytes.length, 0);
  chunk.write(type, 4);
  bytes.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), bytes.length + 8);
  return chunk;
}

function png(pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2; // RGB
  const stride = width * 3;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const j = y * (stride + 1);
    rows[j] = 1; // Sub filter improves compression on skies and water.
    for (let x = 0, i = y * stride; x < stride; x++, i++)
      rows[j + x + 1] = pixels[i] - (x < 3 ? 0 : pixels[i - 3]);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), pack('IHDR',header),
    pack('IDAT',deflateSync(rows,{ level: 7 })),pack('IEND',Buffer.alloc(0))]);
}

export function renderCover(key) {
  const spec = scenes.get(key);
  if (!spec) throw new Error('No illustrated cover for this theme');
  const [sky, haze, gold, ridge, dark, water] = spec.slice(0, 6).map(rgb);
  const [focus, motif] = spec.slice(6);
  let seed = crc32(Buffer.from(key));
  const rnd = () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296);
  const data = new Uint8ClampedArray(width * height * 3);
  const sx = width * focus;
  // Keep the orbit inside the centered 1146 x 248 crop used by the library.
  const sy = motif === 'fireworks' ? 96 : motif === 'bridge' ? 173 : 133 + rnd() * 57;
  const size = motif === 'fireworks' ? 0 : motif === 'bridge' ? 25 : 29 + rnd() * 39;
  const shore = motif === 'tide' ? 206 : 263;
  for (let y = 0; y < height; y++) {
    const depth = (y-shore)/(height-shore);
    const ripples = depth > 0 ? 1 + rnd() * depth * 70 : 0;
    const run = 1 + rnd() * 1.2, glint = .22 + .76*rnd();
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - sx, y - sy);
      const near = Math.exp(-d / 89);
      const light = clamp(size + .5 - d);
      const wave = Math.sin(x * .052 + 2 * Math.sin(y) + y * .16) * .09;
      const twinkle = Math.cos(x*.24/run + y*5.74);
      const streak = Math.max(0, 1-Math.abs(x-sx+ripples*Math.sin(y*7))/(18+depth*132));
      const w = (streak*glint*(.18+Math.max(0,twinkle+wave)*.48)+.04*Math.max(0,twinkle))*(1-depth*.72);
      for (let k = 0; k < 3; k++) {
        const tint = mix(sky[k], haze[k], Math.pow(y / shore, 1.18));
        const glow = mix(tint,gold[k], near * .52 + y / shore * .12);
        const c = mix(glow, gold[k], light);
        data[(y*width+x)*3+k] = depth < 0 ? c : mix(mix(water[k],dark[k],depth+.28+wave),gold[k],w);
      }
    }
  }

  function dot(x,y,r,color,alpha=1) {
    for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(height-1,y+r+1);j++)
      for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(width-1,x+r+1);i++){
        const a = alpha*clamp(r+.5-Math.hypot(i-x,j-y));
        const p = (j*width+i)*3;
        for(let k=0;k<3;k++)data[p+k]=mix(data[p+k],color[k],a);
      }
  }
  function stroke(x,y,dx,dy,r,color,alpha) {
    const n=Math.ceil(Math.hypot(dx,dy));
    for(let j=0;j<=n;j++)dot(x+dx*j/(n||1),y+dy*j/(n||1),r,color,alpha);
  }
  for(let j=0;j<285;j++){
    const x=rnd()*width,y=rnd()*205;
    if(Math.hypot(x-sx,y-sy)>size)dot(x,y,.18+rnd()**5*1.3,gold,.15+rnd()*.68);
  }
  if(motif==='fireworks'){
    for(const [x,y,r,c] of [[475,145,120,gold],[309,163,66,rgb('eca4f7')],[585,87,51,rgb('9ce4ff')]]){
      for(let a=0;a<tau;a+=.075){
        const length=r*(.4+rnd()*.62);
        for(let j=2;j<length;j+=1+rnd()*2){
          const f=j/length;
          dot(x+Math.cos(a)*j,y+Math.sin(a)*j+.15*length*f**3,.35+f*.66,c,.12+f*.82);
        }
      }
    }
  }
  const rise = {peaks:95,river:77,embers:62,fog:46,wind:64,bridge:23,tide:18}[motif] ?? 41;
  for(let n=0;n<5;n++){
    const phase=rnd()*8;
    const base=shore-(4-n)*rise*.29;
    const color=ridge.map((v,i)=>mix(v,dark[i],n*.24));
    let jitter=0;
    for(let x=0;x<width;x++){
      const a=x/56 + phase;
      jitter=jitter*.9+(rnd()-.5)*(motif==='fog' ? .5 : 2);
      let h=Math.sin(a)*.28+Math.sin(x/135+phase*4)*.46+Math.cos(2.7*a)*.09+Math.sin(5.8*a)*.035;
      if(motif==='peaks')h+=.23*Math.sin(x*.019+phase*4)+.12*Math.sin(x*.048+phase)+.04*Math.cos(x*.16);
      if(motif==='fog')h+=.12*Math.sin(x/13+n);
      if(motif==='embers'&&n===2)h+=1.37*Math.max(0,1-Math.abs(x-427)/129);
      const z=1-clamp(1-Math.abs(x-sx)/260)*.68;
      const top=base-rise*z*(.58+h)+jitter;
      const edge=clamp((Math.abs(x-sx)-36)*.006);
      const bottom=shore+Math.max(0,n-2)*(.07+edge)*(17+7*Math.sin(x*.031+n)+3*Math.sin(x*.09))+jitter*.5;
      for(let y=Math.max(0,Math.floor(top));y<bottom;y++){
        const opacity=clamp(y-top+1);
        const mist=(motif==='fog'?.77:.31)*clamp((y-top)/(bottom-top));
        let p=(y*width+x)*3;
        for(let k=0;k<3;k++,p++)data[p]=mix(data[p],mix(color[k],haze[k],mist),opacity);
      }
    }
  }
  if(motif==='bridge'){
    for(let x=278;x<width;x++){
      const y=238+.00038*(x-473)**2;
      const arch=Math.sqrt(1-((x-278)%58/29-1)**2);
      stroke(x,y,0,5+26*(1-arch),.66,dark,1);
      dot(x,y-1,.68,gold,.86);
      if(x%29===0){stroke(x,y-1,0,-7,.72,dark,1);dot(x,y-9,5,gold,.22);dot(x,y-9,1.7,gold)}
    }
    for(let i=0;i<2;i++)for(let a=0;a<tau;a+=.012)
      dot(sx+Math.cos(a)*(48+80*i),sy+Math.sin(a)*(48-20*i)-Math.cos(a)*i*32,.5,gold,.52);
  }
  if(motif==='river'){
    for(let y=269;y<height;y++){
      const v=(y-269)/125,x=sx+Math.sin(v*8)*92*v;
      stroke(0,y,x-21-v*68,0,.6,dark,1);
      stroke(x+23+v*60,y,width-x,0,.6,dark,1);
    }
  }
  if(['river','peaks','fog','embers'].includes(motif)){
    for(let i=0;i<130;i++){
      const x=rnd()*width, d=Math.abs(x-sx);
      if(d<110)continue;
      const y=height+10+rnd()*50;
      const h=(d*.33+65)*(.38+.64*rnd())*(motif==='fog'?.55:1);
      const shade=dark.map(v=>v*(.69+rnd()*.18));
      for(let j=0;j<h;j++){
        const r=(1-j/h)*h*(.04+rnd()*.15);
        stroke(x-r,y-j,r*2,0,.63,shade,1);
      }
    }
  }
  if(motif==='fog'){
    for(let t=0;t<1;t+=.004)if(Math.cos(t*120)>.08)
      dot(163+302*t,203-t*115+Math.sin(6*t)*32,.9,gold,.72);
    for(let i=0;i<=52;i++){
      const x=496-i, y=62+i*.4;
      stroke(x,y,0,.44*i,.62,i>0?gold:haze,.96);
      if(i>20)stroke(x,y+.2*i,-.14*i,.38*i,.55,dark,.74);
      dot(x,y+.22*i,.38,dark,.71);
    }
  }
  if(motif==='tide'||motif==='wind'){
    for(let i=0;i<70;i++){
      const phase=i/70;
      for(let x=0;x<width;x++){
        const y=291+Math.sin(x/89+phase*3)*32+Math.sin(x/48+phase*2)*14+99*phase;
        dot(x,y,.6,i%7===0?gold:water,.18+rnd()*.48);
      }
    }
  }
  if(motif==='wind'){
    const crest=x=>273-22*Math.sin((x-310)/79);
    for(let x=0;x<width;x++)for(let j=0;j<25;j++)
      dot(x,crest(x)+j,.65,ridge,1-j/25);
    for(const [x,r] of [[270,28],[364,45],[521,64]]){
      const y=crest(x)-1.6*r;
      const a=rnd()*tau;
      stroke(x,y,0,1.6*r,r*.032,gold,.98);
      for(let i=0;i<3;i++){
        const angle=a+i*tau/3;
        for(let j=1;j<r;j++)dot(x+Math.cos(angle)*j,y+Math.sin(angle)*j,Math.sin(Math.PI*j/r)**.7*r*.036+.45,gold,1);
      }
      dot(x,y,3.6,gold);
    }
  }
  if(motif==='orchard'||motif==='petals'){
    function branch(x,y,a,length,level){
      const dx=Math.cos(a)*length,dy=Math.sin(a)*length;
      stroke(x,y,dx,dy,Math.max(.5,length*.044),dark,.92);
      if(level>0){
        branch(x+dx,y+dy,a+(rnd()-.58)*.93,length*.73,level-1);
        branch(x+dx*.7,y+dy*.7,a+(rnd()-.45)*2,length*.57,level-1);
      }else for(let i=0;i<16;i++)dot(x+rnd()*31-14,y+rnd()*32-14,1+rnd()*4,rnd()<.7?haze:gold,.3+rnd()*.54);
    }
    branch(690,19,2.7,100,6);
    branch(41,-6,.69,87,5);
  }
  if(['embers','orchard','petals','wind'].includes(motif)){
    for(let i=0;i<145;i++){
      const x=rnd()*width, y=50+rnd()*height;
      const l=rnd()**4*(motif==='wind'?20:7);
      stroke(x,y,l,-l*rnd()*1.3,.45+rnd(),gold,.25+rnd()*.58);
    }
  }
  return png(data);
}
