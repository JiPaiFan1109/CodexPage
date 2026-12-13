// The Works library and editor must agree after an import. This module runs in
// the worker and WebView2. It never reads the user's current tool selection.
(function(root) {
'use strict';
const defaultAppearance=Object.freeze({ink:'dark',accent:'#7fb2ff',panel:'#0e1a2e',panelA:.5,sideA:.35,blur:18,radius:14,font:'sans',bubble:'glass',input:'glow',hideGreeting:false});
const KFP=['x','y','w','h','opacity','rotate','scale','kblur'];
const isLaunchL=l=>l.scenes.includes('launch');
const hasKf=l=>!!l.kf&&Object.values(l.kf).some(a=>a?.length);
const CARRIER_LAYERS=new Set(['伙伴备选','主题封面','背景备选']);
const modules=new Set(['text','clock','sprite','particles','todo']);
const companions=new Set(['小码','颠球小将','运球少年','小忍者','橘猫','阿尼亚','梅西','九柱伙伴']);
function isModule(l){
  return !isLaunchL(l)&&l.part!=='bg'&&!CARRIER_LAYERS.has(l.name)&&
    (modules.has(l.type)||l.type==='media'&&(l.part==='mine'||companions.has(l.name)));
}
function sameTimeline(a,b){
  return a.length===b.length&&a.every((l,i)=>{
    const other=b[i];
    if(l.start!==other.start||l.end!==other.end||l.kfEase!==other.kfEase)return false;
    return KFP.every(k=>{
      const x=l.kf?.[k]||[],y=other.kf?.[k]||[];
      return x.length===y.length&&x.every((point,j)=>point.t===y[j].t&&point.v===y[j].v);
    });
  });
}

function isCustom(w,opening,reference){
  if(!opening.length)return false;
  const key=w.launch.style==='theme'?w.theme.look:w.launch.style;
  if(key==='custom')return true;
  if(key==='video'&&opening.length===1)return hasKf(opening[0]);
  if(Array.isArray(reference?.layers))return w.launch.duration!==reference.duration||!sameTimeline(opening,reference.layers);
  return opening.some(hasKf)||opening.length>1;
}
function describe(w,reference,fortuneTheme){
  const content=w.layers.filter(l=>l.visible&&!CARRIER_LAYERS.has(l.name));
  const scene=content.filter(l=>!isLaunchL(l)),opening=w.launch.when==='never'?[]:content.filter(isLaunchL);
  const modules=scene.filter(isModule).length;
  const reactions=scene.filter(l=>Object.values(l.react||{}).some(r=>r!=='none')||(l.type==='sprite'&&l.props.rows>1&&
    ['rowThinking','rowDone','rowError'].some(k=>l.props[k]!==l.props.rowIdle))).length;
  const features=[];
  if(scene.some(hasKf)||isCustom(w,opening,reference))features.push('时间轴');
  if(scene.some(l=>l.time==='day'||l.time==='night'))features.push('日夜分层');
  if(scene.some(l=>l.scenes.length===1&&l.scenes[0]==='chat'))features.push('对话场景');
  if(scene.some(l=>(l.part==='mine'||!w.theme.look&&l.part!=='bg')&&
    (['shape','effect'].includes(l.type)||l.type==='gradient'&&l.part==='mine'||l.motion?.loop&&l.motion.loop!=='none'||l.motion?.parallax)))features.push('自定义图层');
  const advanced=[];
  if(reactions)advanced.push(reactions+' 项联动');
  if(scene.some(l=>l.type==='sendButton'))advanced.push('发送按钮');
  if(w.palette?.length)advanced.push('调色板');
  const appearance=w.theme.look==='fortune'&&fortuneTheme?fortuneTheme:defaultAppearance;
  if(['ink','panel','panelA','sideA','blur','radius','font','bubble','input','hideGreeting'].some(k=>w.theme[k]!=null&&w.theme[k]!==appearance[k]))advanced.push('界面质感');
  const basic=[];
  if(scene.some(l=>l.part==='bg'||(l.region==='full'&&['media','gradient'].includes(l.type))))basic.push('背景');
  if(opening.length)basic.push('启动动画');
  if(w.theme.accent&&w.theme.accent!==defaultAppearance.accent)basic.push('主题色');
  const level=features.length?5:advanced.length?4:modules?3:basic.length?2:1;
  const reasons=[...features,...advanced,...(modules?[modules+' 个模块']:[]),...basic];
  return {level,reasons,blank:!w.theme.look&&!w.layers.length&&level===1,modules};
}

const api={describe,isCustom,isModule,defaultAppearance};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.minecodexWorkSummary=api;
})(globalThis);
