// Original 24-unit silhouettes. All paths are local constants. Use the same artwork in the work, controls and host.
(function(root){
 const list=[
 ['gallery-giyu','tide','潮汐','#06426c','#93e8ff','ripple',50,'M1.5 14.6C5 14.2 6.4 8 10.2 5.6c3.7-2.4 9.4-1.6 11.9 3.3-2.7-1.7-6.8-1-7.1 2.3-.2 2.4 3.8 3.6 5.1.8.5 4.9-5.2 7-9.2 4C8 14 6 15.6 1.5 14.6ZM2 17c5.7 1.1 5.3-1.4 10 1.4 3.2 1.6 6.3.6 8.8-.8C16.3 24 7.8 21 2 17Z'],
 ['gallery-paddock','apex','冲线','#ffffff','#ed263e','flight',30,'M1.7 18.5 10 5.4h4.9L6.6 18.5Zm7.4 0L17.4 5.4l4.9 0L14 18.5ZM18 16h2.5v2.5H18zm2.5-2.5H23V16h-2.5z'],
 ['gallery-shinobu','moth','蝶羽','#492673','#e1caff','pulse',50,'M11.2 13C5.1 13.2 2 10.5 1.4 3c5.8 1 9.1 3.8 9.8 10Zm1.6 0C13.5 6.8 16.8 4 22.6 3c-.6 7.5-3.7 10.2-9.8 10Zm-1.6 1.6c-1.3 6.8-5.6 8.2-7.1 4.3-1-3.7 2.1-5.3 7.1-4.3Zm1.6 0c5-1 8.1.6 7.1 4.3-1.5 3.9-5.8 2.5-7.1-4.3Z'],
 ['bit','orbit','星轨','#ffebac','#056449','sparks',50,'M12 1.5 14 9l6 2-6 2-2 7.5L10 13l-6-2 6-2zM6.7 7.6C-5 19.2 6.9 23.6 19.9 10.3c6.6-7.1-.1-8-5.1-4.6 9.6-3.3 2.3 6.8-6.2 10.1C.6 19.1 3.6 11.6 6.7 7.6ZM19 15l.8 2.1L22 18l-2.2.9L19 21l-.8-2.1L16 18l2.2-.9z'],
 ['gallery-rengoku','blaze','焰心','#8d2613','#ffca53','sparks',50,'M10 22c-7.4-1.8-9.2-8.2-5-14.5.3 2.1 1 3.6 2.6 4.4C7 7.1 11.4 4.4 10.3.8c5.3 2 7 6.5 6.2 10.7 1.8-1 2.4-2.2 2.9-4.2C23 15 19 20.6 14 22c2.3-3.3 1.5-6.2-2.1-9.7C12.8 16 7.4 18.3 10 22Z'],
 ['fortune','seal','一签','#fff4dc','#b34532','none',24,'M11 2h2v2h7v2h-7v2.4h5.6v2H5.4v-2H11V6H4V4h7ZM5 12.5h14V22H5ZM7.5 15v4.5h9V15Z'],
 ['gallery-mitsuri','knot','心结','#8d2243','#ffbdd6','pulse',50,'M12 21C5.8 16.8 1.2 12.3 1.8 7.8c.5-4.5 6.1-6.1 9.1-2.7L12 6.4l1-1.3c3.1-3.4 8.7-1.8 9.2 2.7.6 4.5-4 9-10.2 13.2Zm0-13c.2 3.7-1.1 4.8-4.5 5.3 3.1.4 4.1 1.2 4.5 4.4.4-3.2 1.4-4 4.5-4.4C13.1 12.8 12 11.7 12 8Z'],
 ['term','prompt','回车','#002923','#5bf5bd','glitch',28,'M2.5 5.5 5 3 13.8 12 5 21l-2.5-2.5L9 12Zm10.2 11.4h9.2v3.2h-9.2z'],
 ['gallery-muichiro','mist','流云','#0c525b','#b1f6eb','flight',50,'M1 9.8h6.3C7.5 2 18.2 1 20 8.2c5.6 1 4.2 8.1-1.3 8.1h-6.5l3.2-3h3.2c2.1 0 2.1-2.5-.3-2.5h-1.2c.7-6.4-8-5.3-6.4 1.7H3.2ZM.8 15h10.6l-3 2.8H3.1zm5.3 4.5h12l-2 2H8.2z'],
 ['gallery-obanai','coil','银环','#152a32','#dbe6f0','ripple',50,'M19 2.1c-3 .4-5.6 2-5.9 4.1-.4 2.8 2.9 3.5 4.3 5.6 3.6 5.6-6.1 10.8-10.4 5.2-3-4.2.2-9.1 4.1-9.7L11 4c-8.2.6-12 11.3-5.6 16.3 7.1 5.6 17.8-.2 16.2-8.6-.5-2.3-2.3-3.8-3.9-4.7 1.5-.1 3.7-1.7 4.7-3.4L19 2.1Zm-.9 2a.8.8 0 1 1 0 1.6.8.8 0 1 1 0-1.6ZM10 11c5-2 7.4 4.9 2.2 6.1 2-2.7.7-4.9-2.2-6.1Z'],
 ['gallery-sanemi','gust','疾风','#103f36','#aceda8','flight',50,'M3 15.8C5.5 6 11.5 4 22 4c-6.3 3-11.4 8-14 15L3 15.8ZM8 22c3.9-4.3 6.5-11 14.5-13-1 4.4-6.8 11-14.5 13ZM1.2 12C1.4 6.7 6.5 2 13 2 7.1 3.4 5.2 8.5 1.2 12Z'],
 ['gallery-tengen','beat','音律','#612044','#ffb3d8','sparks',34,'M1 10h3v4H1zm4.7-5h3v14h-3zm4.8-3h3v20h-3zm4.8 4h3v12h-3zm4.7 4h3v4h-3z'],
 ['gallery-gyomei','summit','山岳','#412916','#ecd19e','pulse',33,'M.8 19 9 6l4.1 6.6 2.4-3.3L23 19ZM6 16.5h6L9 11ZM15 6a2.8 2.8 0 1 1 5.6 0A2.8 2.8 0 0 1 15 6Z']
 ];
 const marks=list.map(([theme,icon,name,color,color2,feedback,radius,d])=>({theme,icon,name,color,color2,feedback,radius,d}));
 const get=key=>marks.find(m=>m.icon===key);
 const svg=(key,ink)=>'<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" fill="'+ink+'" d="'+get(key).d+'"/></svg>';
 const api={marks,get,svg};
 if(typeof module!=='undefined')module.exports=api;else root.sendMarks=api;
})(globalThis);
