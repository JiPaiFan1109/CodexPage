// Offline artwork generator. Run with sharp available in NODE_PATH.
// All drawing coordinates are pixels on a 960 × 600 design grid.
const sharp = require('sharp');
const path = require('node:path');
let seed = 41625;
function rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
const pick = a => a[Math.floor(rnd() * a.length)];
const span = (a,b) => Math.floor(a + rnd() * (b-a));
const box = (x,y,w,h,c,a=1) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" opacity="'+a+'"/>';
const pathD = (d, c, a=1, w=1) => '<path fill="none" stroke="'+c+'" opacity="'+a+'" stroke-width="'+w+'" d="'+d+'"/>';
function svg(w,h,s) {
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w*2+'" height="'+h*2+'">'+s+'</svg>');
}
function paint(name, buf) {
  return sharp(buf).webp({quality:96,alphaQuality:98}).toFile(path.join(__dirname,name+'.webp'));
}
function world() {
  let s = '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#020b12"/><stop offset=".42" stop-color="#022028"/><stop offset=".66" stop-color="#00675f"/><stop offset=".68" stop-color="#043938"/><stop offset="1" stop-color="#010812"/></linearGradient><radialGradient id="air"><stop stop-color="#00d6aa" stop-opacity=".61"/><stop offset="1" stop-color="#008784" stop-opacity="0"/></radialGradient></defs>';
  s+=box(0,0,960,600,'url(#sky)')+box(240,105,690,463,'url(#air)');
  for(let i=0;i<480;i++){
    const x=span(0,960),y=span(0,380),a=rnd()*.65;
    s+=box(x,y,1,1,'#9bffda',a);
    if(i%38===0)s+=box(x-2,y,5,1,'#5effde',a)+box(x,y-2,1,5,'#93ffe4',a);
  }
  for(let i=0;i<59;i++){
    const x=span(0,950),y=span(182,348);
    s+=box(x,y,span(25,185),span(1,4),'#0bddbc',rnd()*.073);
  }
  // Thin orbital chart with reticle stops, alongside the towers.
  for(const r of [117,136,207])s+='<circle cx="581" cy="263" r="'+r+'" fill="none" stroke="#5efec9" stroke-width=".5" opacity=".19"/>';
  for(let i=0;i<180;i++){
    const t=Math.PI*i/90,u=Math.cos(t),v=Math.sin(t),r=i%5?133:129;
    s+=pathD('M'+(581+u*r)+' '+(263+v*r)+'L'+(581+u*136)+' '+(263+v*136),'#52e8b2',.36,.7);
  }
  return s;
}
function sun() {
  let s='<defs><linearGradient id="sun" x2="0" y2="1"><stop stop-color="#e4ffad"/><stop offset=".48" stop-color="#3ef9b2"/><stop offset="1" stop-color="#02ae9b"/></linearGradient><clipPath id="stripes">'+box(0,0,200,86,'white');
  for(let y=87;y<200;y+=11)s+=box(0,y,200,Math.max(1,10-(y-87)/13),'white');
  return s+'</clipPath></defs><circle cx="100" cy="100" r="99" fill="url(#sun)" clip-path="url(#stripes)"/>';
}
function skyline() {
  let s='';
  function block(x,base,w,h,level,spire=false){
    const y=base-h,edge=pick(['#10ffba','#66f2ea','#fff1a1','#28c8c1']),dark=['#076562','#064047','#031e2c','#02101c'][level];
    s+=box(x,y,w,h,dark);
    s+=box(x+w-1,y,1,h,edge,.23)+box(x,y,w,1,edge,.33);
    s+=box(x+2,y-4,Math.round(w*.44),4,dark);
    if(spire||rnd()>.73){
      const dx=Math.floor(x+w*.6),len=spire?55:span(6,24);
      s+=box(dx-1,y-len,2,len,dark)+box(dx-1,y-len-1,2,2,'#f3ae72');
      if(spire)s+=box(dx-4,y-18,8,18,dark)+box(dx-5,y-21,10,3,'#35ffbf',.8);
    }
    if(level===0)return;
    const windowColor=pick(['#7dfde1','#35e5b7','#12c7d6','#fab369','#45ffb0']);
    for(let j=4;j<h-2;j+=5){
      const a=.28+rnd()*.68;
      for(let k=2;k<w-2;k+=4)if(rnd()<.36)s+=box(x+k,y+j,2,2,windowColor,a);
    }
    if(w>16&&h>65){
      s+=box(x+2,y+4,1.5,h*.64,edge,.65);
      if(rnd()>.35)for(let i=0;i<4;i++)s+=box(x+4,y+5+i*4,w-8,2,edge,.84);
      s+=box(x+w-5,y+h*.22,3,h*.35,edge,.52);
    }
  }
  for(let level=0;level<4;level++){
    for(let x=-8;x<960;){
      const w=span(8+level*2,20+level*5),d=Math.min(1,Math.abs(x-580)/155);
      const h=span(23,65)+Math.floor((20+d*85)*rnd())+Math.round(26*d)-level*12;
      block(x,377+level*10,w,h,level);
      x+=w+span(-3,2);
    }
    if(level===1){
      for(const [x,y,w,h] of [[435,397,34,158],[466,398,13,129],[671,397,21,123],[694,398,37,179],[742,398,16,155],[318,397,28,102]])block(x,y,w,h,2,true);
    }
  }
  s+=box(0,403,960,7,'#020a12');
  for(let i=0;i<135;i++)s+=box(span(0,956),span(402,408),span(1,7),1,pick(['#51ffff','#2bfcca','#ffbb73']),rnd()*.8);
  // Reflections across the harbour, broken up by ripples.
  for(let i=0;i<2090;i++){
    const x=span(0,960),t=rnd(),y=410+Math.floor(t*t*180);
    const light=Math.abs(x-580)<span(20,92);
    s+=box(x,y,span(1,15),1,pick(light?['#2dffbf','#9effb2']:['#30ffbe','#34dce4','#fec26d']),(1-t)*rnd()*(light?.88:.43));
  }
  for(let i=-19;i<20;i++)s+=pathD('M'+(580+i*31)+' 410L'+(580+i*129)+' 600','#35ffbe',.19,.7);
  for(let i=1;i<15;i++)s+=box(0,410+i*i,960,1,'#3affc4',.17);
  return s;
}
async function run() {
  const sky=world(),city=skyline(),disk=sun();
  await paint('sky',svg(960,600,sky));
  await paint('city',svg(960,600,city));
  await paint('sun',svg(200,200,disk));
  await paint('cover',svg(960,600,sky+'<g transform="translate(481 163)">'+disk+'</g>'+city));
}
run().catch(e=>{console.error(e);process.exitCode=1});
