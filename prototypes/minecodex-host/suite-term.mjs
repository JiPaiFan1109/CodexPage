// The skyline, sky and rising sun are separate, editable images. They are also
// used in the intro, in the same positions at the handover.
export async function term({ embedded, launch, track, todo, send, HOME_CHAT }) {
  const texture = (id,name)=>embedded('ajh'+id,name,'term/'+id+'.webp');
  const [sky,sun,city,cover]=await Promise.all([
    texture('sky','轨道星图'),texture('sun','荧光落日'),texture('city','像素海港'),texture('cover','嘉豪黑客开场截图')
  ]);
  const media=(id,name,a,box={},fit='fill')=>({
    id,type:'media',name,scenes:HOME_CHAT,...box,props:{asset:a.id,fit},motion:{enter:'none'}
  });
  const prompt=(id,name,text,x,y,w,h,size,color,extra={})=>({
    id,name,type:'text',x,y,w,h,props:{text,size,color,font:'mono',weight:500,...extra}
  });
  const orb={x:50.1,y:27.16,w:20.83,h:33.33};
  const duration=3.9;
  const home={region:'main',scenes:['home']};
  return {
    meta:{name:'嘉豪黑客',desc:'教室里投影一黑，嘉豪就知道，轮到他上场了。',tags:['像素','终端','夜城']},
    theme:{ink:'dark',accent:'#52f3b5',panel:'#03151c',panelA:.19,sideA:.75,blur:0,radius:7,font:'mono',bubble:'line',input:'line'},
    palette:[{id:'mint',name:'薄荷荧光',v:'#91ffd0'},{id:'aqua',name:'海港青',v:'#63d9ca'}],
    assets:[sky,sun,city,cover],
    layers:[
      media('night','夜空',sky),
      {...media('sun','荧光落日',sun,orb,'contain'),kf:{y:track([0,27.16],[4,25.9],[8,27.16])},react:{thinking:'pulse',error:'tint'}},
      {...media('city','像素海港',city),react:{done:'glow',error:'dim'}},
      {id:'stream',type:'particles',name:'数据流',scenes:HOME_CHAT,y:0,h:66,opacity:.74,
        props:{kind:'star',color:'@mint',count:32,speed:.49,size:.64,wind:.03},react:{thinking:'speed',done:'glow'}},
      {id:'chat',type:'gradient',name:'对话衬底',region:'main',scenes:['chat'],opacity:.7,
        props:{kind:'linear',c1:'#021116',c2:'#021116',c3:'#03222b',angle:105}},
      {...prompt('shell','终端标识','JH  /  CLASSROOM  03',6.5,10,44,4,14,'@aqua',{spacing:3}),...home},
      {...prompt('ready','提示符','> 让我来。',6.5,16,52,8,32,'@mint',{weight:700,glow:.24,typing:true}),...home},
      {...prompt('greeting','欢迎语','今天机房我值日。',6.5,25.5,38,6,20,'#e2fff7',{font:'sans',spacing:1}),...home},
      {id:'clock',type:'clock',name:'本地时钟',...home,x:73,y:3,w:24,h:8,props:{style:'digital',font:'mono',date:true,color:'@mint',size:18}},
      {...todo('机房值日表','#d4fff1','@accent',{font:'mono',glass:.87}),y:13},
      send('term','#01171a','@accent','glitch'),
      {id:'lines',type:'effect',name:'扫描线',region:'full',scenes:HOME_CHAT,props:{kind:'scan',amount:.13}},
      {...media('cover','主题封面',cover),visible:false}
    ],
    launch:{duration,layers:launch(duration,[
      {...media('boot','夜空',sky),kf:{opacity:track([0,.14],[1.6,1])}},
      {...media('rise','日出',sun,orb,'contain'),kf:{y:track([0,59],[.64,55],[2.5,27.16])}},
      {...media('reveal','海港',city),kf:{opacity:track([0,.15],[1.35,1])}},
      {...prompt('machine','片名','JH / SYSTEM',9,16,78,14,50,'#b9ffe0',{weight:700,spacing:3,glow:.28,typing:true}),start:.08},
      {...prompt('session','工作区','> 正在接管全班屏幕…',9,32,74,7,21,'#80f9c3',{typing:true}),start:.47,end:1.92,kf:{opacity:track([1.58,1],[1.91,0])}},
      {...prompt('go','就绪','老师，投影调好了。',9,32,79,8,26,'#e9fff4',{font:'sans',weight:600}),start:1.95,motion:{enter:'fade',ed:.18}},
      {...prompt('keycap','操作记录','[ Win + P ]   /   复制',9,43,63,6,16,'#64ffca',{spacing:1}),start:2.23,motion:{enter:'fade',ed:.25}},
      {id:'sweep',type:'gradient',name:'扫描光带',x:0,w:100,y:0,h:1,blend:'screen',opacity:.52,end:1.8,
        props:{kind:'linear',angle:180,c1:'#03151c',c2:'#5cfeae',c3:'#01151b'},kf:{y:track([0,-1],[1.76,101])}},
      {id:'crt',type:'effect',name:'扫描线',props:{kind:'scan',amount:.23}}
    ].map(l=>({...l,scenes:['launch']})))}
  };
}
