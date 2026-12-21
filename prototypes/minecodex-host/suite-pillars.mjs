import {readFile} from 'node:fs/promises';
import entries from './theme-art/pillars/crests.cjs';
// User supplied stills. Normalised anchors describe the existing buddy sprite.
const eyes = {"giyu":"0.400,0.550,0.065,0.052;0.660,0.550,0.065,0.052;#f8f0e4;0.536,0.655,0.032","shinobu":"0.420,0.580,0.070,0.060;0.690,0.580,0.065,0.060;#fcf4e4;0.568,0.664,0.036","rengoku":"0.415,0.540,0.060,0.055;0.670,0.540,0.055,0.055;#f4f0e4;0.562,0.650,0.032","mitsuri":"0.485,0.452,0.066,0.060;0.735,0.452,0.064,0.060;#fcf4e8","muichiro":"0.430,0.485,0.070,0.060;0.695,0.485,0.060,0.060;#fcf4e4;0.586,0.625,0.030","obanai":"0.400,0.522,0.068,0.062;0.670,0.522,0.064,0.062;#fdfcf0","sanemi":"0.300,0.520,0.072,0.062;0.580,0.520,0.078,0.062;#f8ece0;0.439,0.660,0.030","tengen":"0.330,0.460,0.068,0.049;0.650,0.460,0.070,0.049;#fcecdc","gyomei":"0.305,0.465,0.075,0.042;0.640,0.465,0.080,0.042;#fce0cc;0.504,0.556,0.030"};

export async function pillar(key, entry, { embedded, track, launch, todo, send, HOME_CHAT }) {
  const [,accent,,,ink,mark,opening,,icon,feedback]=entries.find(row=>row[0]===key);
  const [role,name]=entry.name.split('·');
  const [wall,doll,seal]=await Promise.all([
    embedded('awall'+key,name+' · 社区壁纸','pillars/'+key+'-wall.webp'),
    embedded('apillar'+key,'伙伴 · '+name+'（'+role+'）','pillars/'+key+'.webp'),
    embedded('aseal'+key,mark+'纹章','pillars/'+key+'-seal.webp')
  ]);
  const shared=JSON.parse(await readFile(new URL('./theme-art/opening.json',import.meta.url)));
  const clip=await readFile(new URL('./theme-art/giyu-opening.mp4',import.meta.url));
  shared.asset.data='data:video/mp4;base64,'+clip.toString('base64');
  doll.eyes=eyes[key];
  const title={
    giyu:'今日修行',
    shinobu:'蝶屋手记',
    rengoku:'今日精进',
    mitsuri:'心愿清单',
    muichiro:'云间小事',
    obanai:'巡夜手记',
    sanemi:'疾风清单',
    tengen:'今日乐谱',
    gyomei:'静修手记',
  }[key];
  const left=key==='muichiro';
  const media=(id,name,asset,fit='contain')=>({id,type:'media',name,props:{asset:asset.id,fit}});
  return {
    meta:{name:entry.name,desc:'九柱合辑开场 · '+mark+'与'+name+'。',tags:['鬼灭之刃',role,opening],license:'params'},
    theme:{ink:'dark',accent,panel:ink,panelA:.17,sideA:.77,blur:0,font:'serif',radius:12,bubble:'glass',input:'card'},
    palette:[{id:'glow',name:mark,v:accent},{id:'night',name:'夜色',v:ink}],
    assets:[wall,doll,seal,shared.asset],
    layers:[
      {...media('wall','主题背景',wall,'cover'),scenes:HOME_CHAT},
      {id:'shade',name:'边缘明暗',type:'effect',scenes:HOME_CHAT,props:{kind:'vignette',amount:.38,color:ink}},
      {id:'chatink',type:'gradient',name:'对话衬底',scenes:HOME_CHAT,region:'main',opacity:.05,props:{kind:'linear',c1:ink,c2:ink,c3:ink,angle:175},react:{error:'dim'}},
      {...media('badge',mark+'暗纹',seal),scenes:HOME_CHAT,region:'side',x:14,y:66,w:72,h:28,opacity:.31,react:{done:'glow'}},
      {...todo(title,'#fffaf4','@glow',{font:'serif',glass:.8}),x:left?3:70,y:9,w:27},
      send(icon,ink,'@accent',feedback),
      {id:'companion',type:'sprite',name:'九柱伙伴',region:'main',scenes:HOME_CHAT,x:left?7:82,y:52,w:15,h:27,props:{
        asset:doll.id,cols:1,rows:1,frames:1,fps:1,rowIdle:0,rowThinking:0,rowDone:0,rowError:0,face:false,pixel:false,live:true}},
    ],
    launch:{duration:shared.duration,layers:shared.layers}
  };
}
