import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Run against a dedicated headless Edge profile. No runtime browser dependency is needed.
// node build-community-launch-assets.mjs <CDP port> <downloaded upstream asset directory>
const [port, inputDirectory] = process.argv.slice(2);
if (!/^\d{1,5}$/.test(port ?? '') || !inputDirectory) throw new Error('Pass an isolated browser port and the upstream asset directory.');
const load = (name) => readFile(resolve(inputDirectory, name), 'utf8');
const set = JSON.parse(await load('line-md.json'));
const originals = {
  daybreak: ['sun-rising-filled-loop', '#f1823b', 1.25],
  'soft-rain': ['cloud-alt-twotone-loop', '#91d5ff', 1.55],
  nightfall: ['moon-rising-twotone-loop', '#e8cbfc', 1.40],
  signal: ['cloud-alt-braces-loop', '#92e2cf', 1.75],
  'switch-on': ['switch-twotone', '#327096', 1.1],
  'mail-in': ['email-opened-alt-twotone', '#b65d3f', 1.3],
  'sync-in': ['tail-spin.svg', '#aeb9ff', 1.55],
  'check-in': ['check-list-3-twotone', '#38745e', 1.35],
  'route-in': ['map-marker-radius', '#ffbd77', 1.30],
  'spark-in': ['star-pulsating-twotone-loop', '#d79df1', 1.55],
};
const width = 144;
const frames = 12;
const previews = Object.entries(originals);
const stageWidth = width * frames;
const stageHeight = width * previews.length;
const segments = [];
for (const [row, [key, [name, color, length]]] of previews.entries()) {
  const svg = name.endsWith('.svg') ? await load(name) : null;
  let body = svg ? svg.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/)?.[1].replaceAll('#fff', 'currentColor') : set.icons[name]?.body;
  if (key === 'switch-on') body = body.replace('</circle>', '<animate fill="freeze" attributeName="cx" begin=".6s" dur=".25s" values="7;17"/></circle>');
  const box = svg?.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 24 24';
  if (!body || !/<animate/i.test(body) || /<(?:script|image|foreignObject|iframe)\b|\son\w+\s*=/i.test(body)) {
    throw new Error(`Invalid animated source: ${name}`);
  }
  for (let frame = 0; frame < frames; frame++) {
    const seconds = .035 + frame * length / (frames - 1);
    const uniqueBody = [...body.matchAll(/\bid="([^"]+)"/g)].reduce((out, [, id]) => {
      const unique = `${key}-${frame}-${id}`;
      return out.replaceAll(`id="${id}"`, `id="${unique}"`)
        .replaceAll(`#${id})`, `#${unique})`)
        .replaceAll(`#${id}"`, `#${unique}"`)
        .replaceAll(`"${id}.`, `"${unique}.`)
        .replaceAll(`;${id}.`, `;${unique}.`);
    }, body);
    segments.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="${box}" data-t="${seconds}" style="position:absolute;left:${frame * width}px;top:${row * width}px;color:${color}">${uniqueBody}</svg>`);
  }
}
const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(reply => reply.json());
const page = targets.find(target => target.type === 'page' && target.url === 'about:blank');
if (!page) throw new Error('The isolated browser has no blank page.');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolveOpen, reject) => {
  socket.addEventListener('open', resolveOpen, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
let callId = 0;
function send(method, params = {}) {
  const id = ++callId;
  return new Promise((resolveCall, reject) => {
    function receive(event) {
      const reply = JSON.parse(event.data);
      if (reply.id !== id) return;
      socket.removeEventListener('message', receive);
      if (reply.error) reject(new Error(reply.error.message));
      else resolveCall(reply.result);
    }
    socket.addEventListener('message', receive);
    socket.send(JSON.stringify({ id, method, params }));
  });
}
try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: stageWidth, height: stageHeight, mobile: false, deviceScaleFactor: 1 });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: {r: 0, g: 0, b: 0, a: 0} });
  const drawings = JSON.stringify(segments.join(''));
  await send('Runtime.evaluate', { expression: `document.body.style.margin='0';document.body.innerHTML=${drawings};
    for(const svg of document.querySelectorAll('svg[data-t]')){svg.pauseAnimations();svg.setCurrentTime(+svg.dataset.t)}` });
  const png = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const outputs = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{
    const bitmap=new Image();bitmap.src='data:image/png;base64,${png.data}';await bitmap.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=${stageWidth};canvas.height=${width};
    const sheets=[];
    for(let row=0;row<${previews.length};row++){
      ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,row*${width},canvas.width,canvas.height,0,0,canvas.width,canvas.height);
      const unique=new Set();
      for(let frame=0;frame<${frames};frame++){const pixels=ctx.getImageData(frame*${width},0,${width},${width}).data;let hash=0,visible=0;
        for(let i=3;i<pixels.length;i+=4){hash=(hash*131+pixels[i])|0;if(pixels[i])visible++}
        if(visible)unique.add(hash)}
      sheets.push({unique:unique.size,data:canvas.toDataURL('image/webp',.9)});
    }
    return sheets})()` });
  if (outputs.exceptionDetails || !outputs.result.value) throw new Error('Could not read the rendered sprites.');
  const assets = Object.fromEntries(outputs.result.value.map(({ unique, data }, index) => {
    const [key, [name]] = previews[index];
    if (unique < 3 || !data.startsWith('data:image/webp;base64,')) throw new Error(`Animation did not render: ${name} (${unique} frames)`);
    console.log(`${key}: ${unique} distinct rendered frames; ${data.length} data-URL bytes`);
    return [key, { width: stageWidth, height: width, frames, data }];
  }));
  await writeFile(new URL('community-launch-assets.js', import.meta.url),
    '// Generated from Material Line Icons and SVG Loaders. See 启动动画候选与来源.md.\n' +
    `globalThis.minecodexCommunityLaunchAssets = ${JSON.stringify(assets)};\n`);
} finally {
  socket.close();
}
