// Original paper, ginkgo woodcut and 安 seal. Optional rebuild with sharp 0.35 (Apache-2.0).
// No font files, stock images or runtime dependency. Run this file from any directory.
const sharp = require('sharp');
const { join } = require('node:path');
const width = 2000, height = 1250;
let seed = 20261213;
const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
const round = n => n.toFixed(2);

function leaf(x, y, angle, scale, alpha, tint, edge) {
  // Each bifurcated fan has a fluted rim and branching veins cut from its base.
  const phase = random() * 6;
  const tip = t => {
    const notch = 1 - .38 * Math.exp(-Math.abs(t - .01) * 54);
    const r = (155 + 13 * Math.cos(3 * t) + 6 * Math.sin(8 * t + phase)
      + 3.2 * Math.sin(26 * t + phase) + 1.9 * Math.sin(62 * t) + 2 * random()) * notch;
    return [Math.sin(t * 1.24) * r, -Math.cos(t * 1.24) * r];
  };
  const rim = Array.from({length: 301}, (_, i) => tip(i / 150 - 1).map(round).join(' '));
  const outline = 'M0 0 Q-28 -20 ' + rim.join(' L') + ' Q25 -16 0 0Z';
  let veins = '';
  for (let i = 0; i < 38; i++) {
    const t = (i + .45) / 19 - 1;
    const [a, b] = tip(t);
    const dx = a * .32, dy = b * .42;
    const line = `M0 0 Q${a * .1} ${b * .16} ${dx} ${dy}`;
    for (const side of [-1, 1]) {
      const [u, v] = tip(t + side / 74);
      veins += `${line} Q${a * .63} ${b * .72} ${u * .97} ${v * .97}`;
    }
  }
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})" opacity="${alpha}">
    <path d="${outline}" fill="${tint}" stroke="${edge}" stroke-width=".95"/>
    <path d="${veins}" fill="none" stroke="${edge}" opacity=".66" stroke-width=".62"/>
    <path d="${veins}" transform="translate(1 0)" fill="none" stroke="#fffef7" opacity=".77" stroke-width=".85"/>
  </g>`;
}

const seal = `<g transform="translate(1838 926) rotate(-4)" stroke-linecap="round" stroke-linejoin="round">
  <path d="M4 0L51 1Q57 2 56 8L55 54L3 55Q-1 51 0 45L0 5Z" fill="#b8422a"/>
  <g fill="none" stroke="#fff5db" stroke-width="3.2">
    <path d="M27 8L29 12M10 22L10 16L46 15L45 22M8 29L48 28"/>
    <path d="M27 21L17 37Q35 39 43 46M39 24Q34 45 12 46"/>
  </g>
  ${Array.from({length: 125}, () => `<circle cx="${random()*56}" cy="${random()*55}" r="${random()*1.3}" fill="#fff7dd" opacity=".63"/>`).join('')}
</g>`;

async function draw() {
  const vector = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <radialGradient id="paper" cx=".54" cy=".46" r=".73">
        <stop stop-color="#fffdf8"/><stop offset=".58" stop-color="#faf7ef"/><stop offset="1" stop-color="#f0e9d9"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#paper)"/>
    <g stroke="#aa8853" fill="none" stroke-linecap="round" opacity=".48">
      <path d="M2050 36 Q1890 117 1720 127 Q1628 136 1512 210" stroke-width="3"/>
      <path d="M1858 101 Q1757 126 1712 218 M1781 117 Q1695 118 1610 67 M1940 78 Q1907 125 1908 188" stroke-width="2"/>
      <path d="M356 1139 Q439 1086 469 1009" stroke-width="1.65"/>
    </g>
    ${leaf(1610,67,-69,.85,.48,'#f3e5bb','#bfa375')}
    ${leaf(1512,210,-126,.89,.51,'#ead3a0','#b2915e')}
    ${leaf(1712,218,-170,1.08,.46,'#edd399','#af8953')}
    ${leaf(1908,188,152,1.41,.54,'#e5cf93','#b2915e')}
    ${leaf(469,1009,36,.83,.41,'#f2d996','#b08a54')}
    ${seal}
  </svg>`;
  const pixels = await sharp(Buffer.from(vector)).removeAlpha().raw().toBuffer();
  for (let i = 0; i < 15800; i++) {
    const x = random()*width, y = random()*height;
    const a = random()*Math.PI, length = random()*14+2;
    const value = (i%2 ? -1 : 1) * (4+random()*9);
    for (let j = 0; j < length; j++) {
      const xx = Math.round(x + j * Math.cos(a)), yy = Math.round(y + j * Math.sin(a));
      if (xx < 0 || xx >= width || yy >= height) continue;
      const offset = (yy * width + xx) * 3;
      for (let k = 0; k < 3; k++) pixels[offset+k] = Math.max(0, Math.min(255, pixels[offset+k]+value));
    }
  }
  for (let i = 0; i < pixels.length; i += 3) {
    const grain = Math.round((random() + random() - 1) * 10);
    for (let c = i; c < i + 3; c++) pixels[c] = Math.max(0, Math.min(255, pixels[c] + grain));
  }
  await sharp(pixels, {raw: {width, height, channels: 3}}).webp({quality: 86, effort: 5}).toFile(join(__dirname, 'paper.webp'));
}
draw().catch(error => { console.error(error); process.exitCode = 1; });
