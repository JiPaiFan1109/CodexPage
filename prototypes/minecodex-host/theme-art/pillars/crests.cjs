// Original brass & enamel title crests, independent of still backgrounds.
const sharp=require.main===module?require('sharp'):null,fs=require('node:fs'),path=require('node:path')
const entries=[
 ['giyu','#78dbff','#416fc9','#910a3f','#081526','水纹','雪落无声','snow','drop','ripple'],
 ['shinobu','#e3bbff','#8669db','#4ce3c0','#161323','藤蝶','花间微光','firefly','spark','pulse'],
 ['rengoku','#ffca62','#f04014','#fff19e','#230c10','焰心','心火不息','ember','bolt','sparks'],
 ['mitsuri','#ffacc8','#db5a92','#baf583','#341427','结樱','樱花结','petal','spark','flight'],
 ['muichiro','#9ff0da','#2c9eb2','#d9fff8','#081f2a','云隙','穿云纸鸢','steam','plane','flight'],
 ['obanai','#e5efd7','#93b19f','#fbc849','#101919','双瞳','月下白蛇','firefly','drop','ripple'],
 ['sanemi','#b3f5ba','#38a48c','#dee6fc','#0c2022','风切','一阵青岚','petal','plane','flight'],
 ['tengen','#ffb5ce','#e9386f','#00f0fc','#131026','花火','华丽开场','confetti','bolt','sparks'],
 ['gyomei','#f5ce83','#b48038','#ed7052','#161612','山印','远山钟声','star','spark','pulse']
]
const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const g=(angle,content)=>'<g transform="rotate('+angle+')">'+content+'</g>'
const pathD=(d,fill='none',stroke='url(#brass)',width=2)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'"/>'
const dot=(x,y,r,color)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>'
const circle=(r,c,w=1,extra='')=>'<circle r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" '+extra+'/>'
const cream='#fff3d9',gold='url(#brass)',silk='url(#silk)'
function symbol(key,c,deep,bright,night){
 switch(key){
  case 'giyu':
   return pathD('M0-145Q-21-91-68-28A84 84 0 1 0 68-28Q21-91 0-145Z',silk,cream,3)
   +pathD('M-82 41Q-42-12 9 19C57 48 81 2 52-18C39-27 13-9 33 2Q17-24 49-29Q92-28 82 45Q61 105 0 105Q-67 102-82 41Z',night,cream,3)
   +seq(5,i=>pathD('M'+(-64+9*i)+' '+(48+i*8)+' q22 -22 55 -6t59 -6','none',c,1.4))
   +seq(3,i=>'<ellipse cx="0" cy="105" rx="'+(149-i*21)+'" ry="'+(26-i*4)+'" fill="none" stroke="'+c+'" stroke-width="2"/>')
   +dot(-83,-78,6,cream)+dot(81,-45,11,c)+dot(95,-71,4,cream)
  case 'shinobu':
   return [1,-1].map(k=>'<g transform="scale('+k+' 1)">'+pathD('M0 16C20-60 165-162 151-107C145-22 124 19 56 17C134 18 104 99 62 99L68 133L49 119Q5 95 0 16Z',silk,cream,3)
     +pathD('M0 16Q74-12 129-96Q91 1 56 17L109-15M29 5L81-63M11 20L70 40L83 76M38 33L49 80M0-12Q5-51 33-57','none',night,5)
     +seq(6,i=>dot(137-i*i*1.55,-87+17*i,4.5,cream))+seq(4,i=>dot(76-i*10,84-i*.8,3.5,cream))+dot(33,-57,4,bright)+'</g>').join('')+pathD('M0-21L8 18L0 65L-8 18Z',cream)
  case 'rengoku':
   return pathD('M-38 140C-132 104-128 23-105-34Q-97 2-71 1C-103-45 19-81-21-163Q59-133 49-33Q89-46 79-95C176 33 84 151 7 144Q72 99 48 48Q32 79 3 61Q26 17 8-25C-10 24-89 50-38 140Z',silk,cream,3)
   +pathD('M-24 126Q-60 81-10 30Q-11 83 28 83Q51 100 3 141Z',bright)+pathD('M97 77Q147 36 124-28M-76 111Q-148 68-137-11M51-63Q74-128 22-155','none',c,5)
  case 'mitsuri':
   return pathD('M0 126C-63 64-135 8-135-52C-135-140-26-146 0-63C26-146 135-140 135-52C135 8 63 64 0 126Z',silk,cream,4)
    +pathD('M0 87C-152-33-75-117-18-57C61 28-79 55-76-5Q-71-28 0 24Q73 68 76-5Q71-28 0 24M0 87C152-33 75-117 18-57C-61 28 79 55 76-5','none',night,8)
    +seq(5,i=>g(72*i,pathD('M0 0Q-38-33-9-51L0-44L9-51Q38-33 0 0Z',cream,'#e589a4',2)))+dot(0,0,10,'#f3af58')
    +pathD('M-18 128Q-75 75-107 98Q-82 148-18 128M18 128Q75 75 107 98Q82 148 18 128',bright)
  case 'muichiro':
   return seq(7,i=>pathD('M'+(-145+20*(i%3))+' '+(35+i*13)+'q40 14 130 -2t'+(152-18*(i%3))+' -7','none',i%3?c:cream,i%3?2:6))
    +pathD('M-151-34L145-122L16 23L-28-3L-75 22L-73-24Z',silk,cream,3)
    +pathD('M145-122L-73-24L-75 22L-40-16Z',night,cream,2)+pathD('M-40-16L16 23L145-122',bright,cream,2)
    +pathD('M-143-83L-47-83M-110-101L-73-101M97 5L129 5','none',cream,3)
  case 'obanai':
   return seq(6,i=>pathD('M'+(-96+29*i)+' -102l-31 204','none',i%2?deep:'#232730',12))
    +pathD('M-124 136C-51 85 146 129 80 24C58-14-119 25-79-73C-61-119 54-144 101-89L118-53L83-65Q42-112-15-80C-72-41 56-35 90-11C203 131-57 123-124 136Z',cream,'#b7c9b9',3)
    +dot(94,-81,5,night)+pathD('M115-53l19 18l15 2M134-35l1 13','none','#d97878',3)
    +dot(41,-59,15,bright)+dot(4,53,15,'#5cf5bd')+pathD('M41-69v20M4 43v20','none',night,5)
  case 'sanemi':
   return seq(4,i=>g(i*90,pathD('M-15 9Q-160-23-58-144Q-74-103-38-77Q-78-148 32-148C-55-103 38-76-15 9Z',silk,cream,2)
     +pathD('M-33-20C-97-76-11-112-14-120M-117-18Q-156-64-112-116M-132-6Q-158-36-151-79','none',cream,3)))
    +circle(28,night,11)+pathD('M-20 12L36-19M-11 23L25 1M-13-24L9 23','none',cream,5)
  case 'tengen':
   return seq(12,i=>g(i*30,pathD('M0-143L12-93L0-74L-12-93Z',i%3?c:bright,cream,2)+pathD('M-21-141L-15-113','none',cream,3)+dot(0,-157,4,cream)))
    +pathD('M-91-22L-52-62H52L91-22L0 75Z',silk,cream,4)
    +pathD('M-90-22H90M-52-62L-38-22L0 75L38-22L52-62M-38-22L0-62L38-22','none',cream,3)
  case 'gyomei':
   return seq(20,i=>g(i*18,dot(0,-151,18,i===10?bright:gold)+dot(-5,-155,6,cream)))
    +dot(26,-51,54,'#e18b51')+pathD('M-120 54L-74-16L-55 1L-20-83L26 0L51-32L120 54Z',silk,cream,2)
    +pathD('M-20-83L-17-14L-37 0L-12 0L-42 53H-96L-55 1L-43-4M52-31L42 15L75 54H14Z',night,cream,2)
    +pathD('M-84 72H84M-58 88H58M-24 105H24','none',c,3)
 }
}
async function render([key,c,deep,bright,night]){
 const svg=content=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="-240 -240 480 480"><defs><linearGradient id="silk" x1="0%" y1="0%" x2="45%" y2="100%"><stop stop-color="'+bright+'"/><stop offset=".35" stop-color="'+c+'"/><stop offset="1" stop-color="'+deep+'"/></linearGradient><linearGradient id="brass" x1="0%" y1="0%" x2="70%" y2="95%"><stop stop-color="#fffad6"/><stop offset=".4" stop-color="#e3c880"/><stop offset=".6" stop-color="#fff8d3"/><stop offset="1" stop-color="#ba914c"/></linearGradient></defs><g stroke-linecap="round" stroke-linejoin="round">'+content+'</g></svg>')
 const orbit=circle(206,gold,1)+circle(184,c,1.7,'stroke-dasharray="90 6"')+circle(194,gold,6,'stroke-dasharray="1 7.47"')+seq(8,i=>g(45*i,pathD('M0-225L7-206L0-187L-7-206Z',i%2?night:gold,gold)))+seq(8,i=>g(22.5+45*i,dot(0,-206,3,cream)))
 const body=symbol(key,c,deep,bright,night)
 for(const [filename,data] of [['seal',body],['halo',orbit]])await sharp(svg(data)).webp({quality:95,alphaQuality:100}).toFile(path.join(__dirname,key+'-'+filename+'.webp'))
}
if(require.main===module)(async()=>{for(let row of entries)await render(row)})()
module.exports=entries
