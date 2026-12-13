// Original transparent layers for the BIT suite. Run this optional illustration
// tool with sharp 0.35.6 to redraw them. Building the suite uses the stored
// WebP files directly and needs only Node. No campus marks are processed here.
// Visual reference for star magnitudes and grids: github.com/ofrohn/d3-celestial
// (BSD-3-Clause). This decorative sky uses no code, data or maps from that project.
const sharp = require('sharp');
const path = require('node:path');

const tau = 2 * Math.PI;
let seed = 0x1940;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const n = x => +x.toFixed(2);
const xy = (angle, r) => `${n(r * Math.cos(angle))} ${n(r * Math.sin(angle))}`;
const circle = (x, y, r, color, a = 1) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}" opacity="${n(a)}"/>`;
const line = (d, stroke, width, a = 1, extra = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" opacity="${n(a)}" ${extra}/>`;
const ring = (r, stroke, width, a, extra = '') =>
  `<circle r="${r}" stroke="${stroke}" fill="none" stroke-width="${width}" opacity="${a}" ${extra}/>`;
const gold = '#f4d995', brass = 'url(#brass)', aqua = '#aee8cc', ivory = '#fff7cb';
const defs = `
  <linearGradient id="brass" x1="0" y1="0" x2="1" y2=".8">
    <stop stop-color="#9b6940"/><stop offset=".16" stop-color="#eeb55d"/>
    <stop offset=".28" stop-color="#ffefac"/><stop offset=".48" stop-color="#b88c47"/>
    <stop offset=".6" stop-color="#d9ac5d"/><stop offset=".79" stop-color="#fff1ac"/>
    <stop offset=".94" stop-color="#e5bd69"/><stop offset="1" stop-color="#bd8d4e"/>
  </linearGradient>
  <radialGradient id="fire">
    <stop stop-color="#fff4c9"/><stop offset=".12" stop-color="#ffda74" stop-opacity=".85"/>
    <stop offset=".36" stop-color="#ffb23a" stop-opacity=".28"/>
    <stop offset="1" stop-color="#f59013" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="haze"><stop stop-color="#fac679" stop-opacity=".85"/><stop offset="1" stop-color="#ffc256" stop-opacity="0"/></radialGradient>
  <radialGradient id="jade"><stop stop-color="#72ffcc" stop-opacity=".78"/><stop offset="1" stop-color="#089081" stop-opacity="0"/></radialGradient>`;
const star = (x, y, r, a = 1) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(r)})" opacity="${n(a)}">
  <circle fill="url(#fire)" r="3"/><path fill="#fffed6" d="M0-1.5 Q.07-.07 1.1 0 Q.07.07 0 1.5 Q-.07.07-1.1 0 Q-.07-.07 0-1.5Z"/>
  <circle r=".22" fill="#fffce7"/></g>`;

async function draw(file, width, height, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>${defs}</defs>${body}</svg>`;
  await sharp(Buffer.from(svg)).webp({ lossless: true, effort: 5 }).toFile(path.join(__dirname, file + '.webp'));
}

// A gold armillary with two fine engraved limbs and a separately driven star.
function dial() {
  let s = circle(0, 0, 499, 'url(#haze)', .26) + circle(0, 0, 440, 'url(#jade)', .36);
  s += circle(0, 0, 302, '#051e1c', .78) + ring(387, gold, 2.5, .7) +
    ring(394, gold, 1, .45) + ring(348, gold, 2, .65) + ring(321, brass, 6, 1) +
    ring(283, brass, 4, 1) + ring(274, gold, 1.5, .85) + ring(245, '#f2b559', 2, .85);
  for (let i = 0; i < 120; i++) {
    const t = i * tau / 120, long = i % 10 === 0, medium = i % 5 === 0;
    s += line(`M${xy(t, 381)}L${xy(t, long ? 329 : medium ? 343 : 365)}`,
      long ? ivory : gold, long ? 5 : medium ? 4 : 2.7, long ? 1 : .86);
  }
  for (let i = 0; i < 24; i++) {
    const t = i * tau / 24;
    s += circle(302 * Math.cos(t), 302 * Math.sin(t), 4, ivory);
  }
  for (let i = 0; i < 4; i++) {
    s += `<g transform="rotate(${90 * i})">
      <path fill="#072a22" stroke="${gold}" stroke-width="3" d="M0 -479 L19 -389 L0 -351 L-19 -389Z"/>
      <path fill="${brass}" d="M0 -478L0 -351L-19 -389Z"/>
      <circle cy="-389" r="9" fill="${ivory}"/>
    </g>`;
  }
  s += `<g transform="rotate(-23)">
    <path d="M-288 -89C-643 -63 -400 122 0 126C400 130 643 -63 288 -89" fill="none" stroke="${brass}" stroke-width="4"/>
    <ellipse rx="480" ry="136" stroke="${gold}" fill="none" stroke-width="1.5" opacity=".6"/>
  </g>`;
  return '<g transform="translate(512 512)">' + s + '</g>';
}
function rotor() {
  let s = ring(427, ivory, 3, .8, 'stroke-dasharray="3 17"');
  for (let i = 0; i < 3; i++) {
    const angle = i * tau / 3 - .75, end = angle + 1.25;
    s += line(`M${xy(angle, 427)} A427 427 0 0 1 ${xy(end, 427)}`, gold, 3.5);
    s += circle(427 * Math.cos(angle), 427 * Math.sin(angle), 9, gold);
    s += star(427 * Math.cos(end), 427 * Math.sin(end), i === 1 ? 29 : 20);
  }
  return '<g transform="translate(512 512)">' + s + '</g>';
}

// Long, shallow arcs wrap beyond the viewport so the foreground instrument
// always has clean space. Broken tracks keep the grid out of the text block.
function atlas() {
  let s = `<defs>
   <linearGradient id="orbital"><stop stop-color="#63a697" stop-opacity=".05"/>
   <stop offset=".3" stop-color="#fae7a2" stop-opacity=".9"/>
   <stop offset=".54" stop-color="#b29242" stop-opacity=".12"/>
   <stop offset=".8" stop-color="#ffcf80" stop-opacity=".9"/>
   <stop offset="1" stop-color="#9aeac6" stop-opacity=".32"/></linearGradient>
   <radialGradient id="paper" cx=".50" cy=".76" r=".30">
     <stop offset=".62" stop-color="#000"/><stop offset="1" stop-color="#fff"/>
   </radialGradient>
   <linearGradient id="margins">
     <stop offset=".17" stop-color="#777"/><stop offset=".26" stop-color="#fff"/>
     <stop offset=".72" stop-color="#fff"/><stop offset=".80" stop-color="#363636"/>
     <stop offset=".96" stop-color="#333"/><stop offset="1" stop-color="#888"/>
   </linearGradient>
   <mask id="caption" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="900">
     <rect width="1920" height="900" fill="url(#paper)"/>
   </mask>
   <mask id="panel" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="900">
     <rect width="1920" height="900" fill="url(#margins)"/>
   </mask>
   </defs>`;
  s += '<ellipse cx="1164" cy="366" rx="940" ry="470" fill="url(#jade)" opacity=".25"/>';
  s += '<ellipse cx="580" cy="506" rx="620" ry="300" fill="url(#haze)" opacity=".10"/>';
  s += '<g mask="url(#caption)"><g mask="url(#panel)">';
  for (let i = 0; i < 1560; i++) {
    const x = random() * 1920, y = random() * 848, r = .38 + random() ** 8 * 1.78;
    const alpha = (.22 + random() * .76) * Math.min(1, (848 - y) / 205);
    s += circle(x, y, r, i % 3 ? aqua : ivory, alpha);
  }
  for (let i = 0; i < 36; i++) {
    const x = 20 + 1880 * random(), y = 25 + 625 * random();
    s += star(x, y, 2 + 5 * random(), .74);
  }
  for (let i = 0; i < 3; i++) {
    s += `<g transform="translate(1060 337) rotate(${[-14, 22, -26][i]})">
      <ellipse rx="${[1005, 1320, 870][i]}" ry="${[260, 348, 390][i]}" stroke="url(#orbital)" stroke-width="${i === 0 ? 1.6 : 1.1}"
        fill="none" opacity="${[.9, .59, .75][i]}" ${i === 2 ? 'stroke-dasharray="4 8"' : ''}/>
      </g>`;
  }
  for (const [angle, size] of [[-.40, 15], [2.27, 10], [3.80, 12], [1.07, 9], [5.04, 13], [5.36, 6], [.77, 8]]) {
    const dx = 1005 * Math.cos(angle), dy = 260 * Math.sin(angle);
    const x = 1060 + dx * .9703 + dy * .2419, y = 337 - dx * .2419 + dy * .9703;
    s += star(x, y, size);
    s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size * 1.2)}" fill="none" stroke="${gold}" stroke-width="1" opacity=".6"/>`;
  }
  for (const points of [
    [[129, 371], [171, 382], [228, 332], [291, 342], [340, 400], [287, 438], [228, 332]],
    [[1296, 250], [1358, 211], [1397, 243], [1426, 181], [1493, 215]],
    [[442, 235], [498, 252], [537, 299], [580, 304], [611, 356], [548, 390], [537, 299]],
    [[1540, 505], [1611, 467], [1659, 495], [1706, 447], [1744, 485], [1701, 543], [1659, 495]],
  ]) {
    s += line('M' + points.map(p => p.join(' ')).join('L'), aqua, 1.2, .67);
    for (const [x, y] of points) {
      s += circle(x, y, 8, 'url(#fire)', .75) + circle(x, y, 2.8, ivory);
    }
  }
  return s + '</g></g>';
}

// The arch bridge echoes the silhouette at the foot of the university seal.
// Its own layer lets the river rise into the opening behind the school name.
function river() {
  let s = `<defs>
    <linearGradient id="water" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#1a4237" stop-opacity=".15"/><stop offset=".14" stop-color="#0c392f" stop-opacity=".88"/>
      <stop offset=".68" stop-color="#031d19"/><stop offset="1" stop-color="#020f0f"/>
    </linearGradient>
    <linearGradient id="bridge" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#906437"/><stop offset=".12" stop-color="#4d4b31"/>
      <stop offset=".38" stop-color="#203729"/><stop offset="1" stop-color="#041f1c"/>
    </linearGradient>
    <linearGradient id="ink" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#0b2924" stop-opacity=".62"/><stop offset="1" stop-color="#031513" stop-opacity=".98"/>
    </linearGradient>
    <linearGradient id="shore" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#4f4927"/><stop offset=".18" stop-color="#183425"/>
      <stop offset=".55" stop-color="#082921"/><stop offset="1" stop-color="#031a17"/>
    </linearGradient></defs>
    <rect y="176" width="1920" height="305" fill="url(#water)"/>
    <ellipse cx="1378" cy="188" rx="584" ry="94" fill="url(#haze)" opacity=".38"/>`;
  // Warm windows, linear ripples and the broken lamps reflected in the river.
  for (let i = 0; i < 600; i++) {
    const x = random() * 1920, y = 202 + 274 * random();
    s += line(`M${n(x)} ${n(y)}h${n(5 + 58 * random())}`, i % 4 ? aqua : gold,
      n(.4 + 1.1 * random()), (.04 + random() * .18) * (490 - y) / 290);
  }
  for (const [x0, y0] of [[673,155], [716,148], [810,162], [905,178], [985,164], [1067,155], [1129,142], [1852,167]]) {
    const total = 5 + Math.floor(10 * random());
    s += `<ellipse cx="${x0}" cy="${y0}" rx="55" ry="12" fill="url(#haze)" opacity=".42"/>`;
    for (let i = 0; i < total; i++) {
      const x = x0 - 27 + 54 * random(), y = y0 + 7 * random();
      s += circle(x,y,1.6,ivory,.62 + random() * .38);
    }
  }
  const top = x => n(142 - 23 * Math.sin(Math.PI * (x - 1120) / 724));
  let body = 'M1120 142 Q1477 97 1844 142 L1844 211 H1120 Z';
  let ribs = '', lanterns = '';
  for (let i = 0; i < 7; i++) {
    const cx = 1190 + 97 * i, bottom = 211, r = 42, h = Math.round(197 - top(cx));
    const edge = `M${cx-r} ${bottom}a${r} ${h} 0 0 1 ${2*r} 0`;
    body += edge + 'Z';
    ribs += line(edge, '#170f09', 9, .55) + line(edge, gold, 2.4, .82);
    ribs += line(`M${cx-r-4} ${bottom}a${r+4} ${h+5} 0 0 1 ${2*r+8} 0`, '#e7b160', 1.5, .75);
    for (let j = 0; j < 17; j++) {
      const a = tau * j / 32;
      const x = n(cx + Math.cos(a) * r), y = n(bottom - Math.sin(a) * h);
      ribs += line(`M${x} ${y}l${n(Math.cos(a)*4)} ${n(-Math.sin(a)*5)}`, '#c89853', 1);
    }
    ribs += `<ellipse cx="${cx}" cy="208" rx="54" ry="43" fill="url(#haze)" opacity=".68"/>`;
    for (let j = 0; j < 53; j++) {
      const y = random(), x = cx - 42 + (j % 2) * 84 + (random() - .5) * (12 + 48 * y);
      const taper = i < 3 ? .23 + .77 * Math.max(0, 1 - y * 4) : 1;
      s += line(`M${n(x)} ${n(209 + 110 * y)}h${n(1 + 22*random())}`, j % 3 ? gold : ivory,
        n(1 + 2 * random()), (1-y) * .66 * taper);
    }
  }
  for (let i = 0; i < 57; i++) {
    const x = n(1141.5 + i * 97 / 8), y = top(x);
    lanterns += line(`M${x} ${y}v-8`, '#a48246', 2.1);
    if (i % 8) continue;
    lanterns += line(`M${x} ${y}v-29`, '#231e11', 3.2) + line(`M${x-1} ${y}v-29`, gold, 1.1);
    lanterns += `<path d="M${x-6} ${y-31}l6 -5 6 5Z" fill="#172d22"/>`;
    lanterns += star(x,y-26,7.5) + circle(x,y-26,3.9,ivory);
  }
  s += `<path fill="url(#bridge)" fill-rule="evenodd" d="${body}"/>${ribs}${lanterns}`;
  for (const [y, w, color] of [[-8, 1.4, gold], [0, 4, brass], [5, 1.5, ivory]]) {
    s += line(`M1120 ${142+y} Q1477 ${97+y} 1844 ${142+y}`, color, w);
  }
  // Continue the first span into an approach road with a low stone bank,
  // scattered trees and smaller lights trailing back toward the foothills.
  s += '<path fill="url(#shore)" d="M788 221 Q934 170 1125 141L1148 211 1184 214 1069 219 962 232Z"/>';
  s += line('M831 208 Q962 158 1123 141', gold, 1.7, .66);
  s += line('M981 166 Q1053 145 1122 134', gold, 1.2, .73);
  for (const [x, y, d] of [[966,170,3], [1018,154,3.4], [1071,141,4.2]]) {
    s += line(`M${x} ${y + d * 2}v${-d * 3}`, '#2e321e', 1.8) + star(x, y - d, d);
  }
  let trees = 'M737 235';
  for (let x = 737; x <= 1109; x += 2) {
    const slope = Math.max(0, 1 - (x - 737) / 56);
    const y = 194 + 15 * Math.sin(x * .017) + 5 * Math.sin(x * .127) - 10 * random() -
      16 * Math.sin(x * .037) + slope * 58;
    trees += 'L' + x + ' ' + n(y);
  }
  s += `<path fill="#06251e" d="${trees}L1158 218 1073 222 1127 225 985 246 740 237Z"/>`;
  // Irregular layered banks frame the river and leave the composer quiet.
  for (const [side, width, height] of [[0,1147,195], [1,244,153], [0,939,98], [1,208,109]]) {
    const pts = [];
    for (let i = 0; i <= width; i += 2) {
      const x = side ? 1920 - i : i;
      const y = n(height + (242 - height) * i / width + 11 * Math.sin(i * .023) + 2 * Math.sin(i * .09) - 7 * random());
      pts.push(x + ' ' + y);
    }
    s += `<path fill="url(#ink)" d="M${pts.join('L')}Q${side?1880:495} 312 ${side?1750:749} 440L${side?1726:821} 492H${side?1920:0}Z"/>`;
  }
  return s;
}

(async () => {
  await draw('dial', 1024, 1024, dial());
  await draw('rotor', 1024, 1024, rotor());
  await draw('stars', 1920, 900, atlas());
  await draw('river', 1920, 480, river());
})().catch(error => { console.error(error); process.exitCode = 1; });
