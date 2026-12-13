import {readFile} from 'node:fs/promises';
export async function paddock({embedded,track,todo,send,HOME_CHAT}){
 const shade=await embedded('ashade','赛道渐暗','paddock/shade.webp');
 const photo=await embedded('apitwall','维修区 · LG전자 · CC BY 2.0','paddock/pit-wall.webp');
 const race=await readFile(new URL('theme-art/paddock/race.mp4',import.meta.url));
 const clip={id:'aturkishgp',name:'土耳其大奖赛 · SAİT71 · 混剪 · CC BY-SA 4.0',w:1920,h:1080,kind:'video',data:'data:video/mp4;base64,'+race.toString('base64')};
 const duration=5.35;
 const letters=(id,text,x,y,w,h,size,color,extra={})=>({id,name:text,type:'text',region:'main',scenes:['home'],x,y,w,h,props:{text,size,color,font:'sans',weight:700,spacing:0,...extra},motion:{enter:'none'}});
 const opening=[
   {id:'flyby',name:'伊斯坦布尔 · 四号弯到五号弯',type:'media',region:'launch',scenes:['launch'],start:0,end:duration,props:{asset:clip.id,fit:'cover'},motion:{enter:'none'},kf:{opacity:track([0,1],[5.08,1],[5.34,0])}},
   {...letters('circuit','ISTANBUL PARK',5.2,7,63,5,18,'#ffffff',{font:'mono',spacing:2}),region:'launch',scenes:['launch'],start:.04,end:2.36,kf:{opacity:track([0,0],[.23,1],[1.9,1],[2.35,0])}},
   {...letters('corner','04   /   05',5.2,11.6,54,5,13,'#ffffff',{font:'mono',spacing:2}),region:'launch',scenes:['launch'],start:.08,end:2.36,kf:{opacity:track([0,0],[.43,1],[1.9,1],[2.35,0])}}
 ];
 return {
  meta:{name:'F1 赛道维修区',desc:'土耳其大奖赛的雨战过弯，切入新加坡夜赛的红牛车队指挥席。',tags:['赛车','维修区','伊斯坦布尔']},
  theme:{ink:'dark',accent:'#fb3449',panel:'#070d19',font:'sans',panelA:.24,sideA:.81,blur:12,radius:13,bubble:'glass',input:'card',hideGreeting:true},
  palette:[{id:'paper',name:'车身白',v:'#f5f8ff'},{id:'signal',name:'赛道红',v:'#ff3147'}],
  assets:[photo,clip,shade],
  layers:[
    {id:'garage',name:'主题背景',type:'media',region:'full',scenes:HOME_CHAT,props:{asset:photo.id,fit:'cover',bright:.81},motion:{enter:'none'}},
    {id:'smoke',name:'上沿渐暗',type:'media',region:'full',scenes:['home'],props:{asset:shade.id,fit:'fill'},motion:{enter:'none'}},
    {id:'quiet',name:'对话衬底',type:'gradient',region:'main',scenes:['chat'],props:{kind:'linear',angle:180,c1:'#070c18',c2:'#060d1b',c3:'#0a1123'},opacity:.68,motion:{enter:'none'}},
    letters('tag','PIT  /  WALL',6,9,55,6,16,'#ffffff',{font:'mono',spacing:3}),
    letters('title','赛道维修区',5.8,15,59,10,33,'@paper',{weight:750,spacing:3}),
    letters('tagline','SINGAPORE    /    NIGHT RACE',6,26,62,4.5,12,'#e5edff',{font:'mono',spacing:1}),
    {id:'stripe',name:'车道线',region:'main',scenes:['home'],type:'gradient',props:{kind:'linear',c1:'#ff263e',c2:'#ff263e',c3:'#fe5c33',angle:90},x:6,y:7,w:5,h:.66,motion:{enter:'none'},react:{done:'glow'}},
    {id:'clock',name:'维修区时钟',type:'clock',region:'main',scenes:['home'],x:77,y:3,w:18,h:7,props:{font:'mono',size:21,color:'@paper',date:false}},
    {...todo('进站清单','@paper','@signal',{size:13,glass:.86}),x:66,y:11,w:30,h:35},
    {...letters('credit','LG전자 · CC BY 2.0',2.5,89,26,5,11,'#ebeff7',{weight:500}),region:'side',w:93,x:7,scenes:HOME_CHAT},
    send('flag','#ffffff','@signal','flight')
  ],launch:{duration,layers:opening}};
}
