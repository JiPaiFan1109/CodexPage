// Coordinates refer to the existing, user-supplied 4.0 companion WebPs. Keep
// these independent of asset IDs (the work importer remaps those). No external
// skeletons, fonts or images are fetched. Other art keeps its own features.
(function (root) {
  'use strict';

  // The seam runs along the chin and the loose ends of the hair. Feet have
  // individual hinges. Eye masks stop at bangs, markings and the upper brow.
  const models = [
    {
      key: 'shinobu', size: [366, 440], anchor: '.420,.580,.070,.060;.690,.580,.065,.060', skin: '#fff8e9',
      seam: 'M0 336L99 333L120 328L134 321L115 299C156 325 238 323 288 282L306 326H366',
      join: 'M111 304L117 290L162 292L245 290L289 267L300 312L277 316L220 320L158 320L132 325Z',
      neck: [201, 309, 47, '#373242'], feet: [140, 189, 236, 394],
      eyes: [[154,255,26,27], [252,251,23,27]],
      mask: 'M106 245L113 241L155 217L185 217L186 255Q183 300 134 282L123 261L110 256Z M225 220L253 210L274 218L284 233L295 235L293 243L281 257L274 278Q234 292 225 267Z',
      iris: ['#282242','#67528f','#c6a4df'], ink: '#271c35', lash: 2,
      mouth: [208,291,13,12], blush: [[145,283],[263,280]],
      tempo: 1.03, motif: 'wings',
      jaw: 'M115 299C156 325 238 323 288 282',
    },
    {
      key: 'rengoku', size: [436, 440], anchor: '.415,.540,.060,.055;.670,.540,.055,.055', skin: '#f7eee2',
      seam: 'M0 373L90 370L104 340L120 317L148 317L139 303L163 297L142 278C186 312 282 315 326 276L304 295L334 316L348 330L361 368L436 382',
      join: 'M104 336L127 280L153 260L300 257L323 280L340 315L306 304L263 311L188 309L130 322Z',
      neck: [239,300,77,'#462e2b'], feet: [150,227,300,401],
      eyes: [[185,237,26,29],[294,234,25,29]],
      mask: 'M125 196L192 195L217 209Q227 282 173 268L157 259L164 256L142 229L128 219Z M258 207L323 192L349 200L344 214L331 231Q323 273 291 266L263 256Z',
      brows: 'M131 191L158 150Q199 156 218 203L208 206L163 199Z M259 201L308 150L342 165L343 193L282 204Z',
      iris: ['#673126','#c14f29','#ffe191'], ink: '#211216', rings: true,
      mouth: [245,285,17,14], dot: true, blush: [[176,271],[307,268]],
      tempo: 1.14, motif: 'embers',
      jaw: 'M142 278C186 312 282 315 326 276',
    },
    {
      key: 'giyu', size: [440,437], anchor: '.400,.550,.065,.052;.660,.550,.065,.052', skin: '#fbf6eb',
      seam: 'M0 388L108 371L129 352L163 323L182 301L149 288C192 322 278 318 332 283L265 307L305 332L368 370H440',
      join: 'M123 353Q123 309 168 287L292 283L303 315L296 328L260 318L183 319L150 341Q138 350 123 353Z',
      neck: [222,306,73,'#27303c'], feet: [157,224,295,397],
      eyes: [[177,243,29,29],[290,243,28,29]],
      mask: 'M132 219L151 204L189 209L209 211L221 241L206 275L160 276L149 262L144 252Z M258 223L277 215L311 209L328 215L340 222L329 252L309 277L267 277Z',
      iris: ['#172044','#334f92','#84aeef'], ink: '#171621', calm: true,
      mouth: [236,285,14,13], dot: true, blush: [[175,276],[299,276]],
      tempo: .86, motif: 'water',
      jaw: 'M150 288C192 322 278 318 332 283',
    },
    {
      key: 'mitsuri', size: [411,440], anchor: '.485,.452,.066,.060;.735,.452,.064,.060', skin: '#fff7e9',
      seam: 'M0 379L65 377L84 366L116 341L128 339Q151 311 198 274L149 250C194 284 275 292 335 243L354 240L359 258L349 276L340 281L343 340L360 365L366 386H411',
      join: 'M122 341Q121 302 185 251L210 249L327 221Q367 210 363 250L359 296L350 332L330 317L313 277L193 287L146 328Q130 341 122 341Z',
      neck: [250,274,68,'#50302f'], feet: [175,240,297,378],
      eyes: [[198,205,24,26],[295,204,21,25]],
      mask: 'M157 187L163 173L176 174L181 158L219 153L222 175L233 184L224 229L179 237L163 216Z M271 181L283 154L308 153L319 163L320 175L329 181L331 196L321 225L282 235L270 214Z',
      iris: ['#577333','#a0bf72','#f2fbc2'], ink: '#281820', lash: 2,
      mouth: [251,248,16,18], grin: 'M231 237L273 238L269 256Q255 278 236 270Q228 256 231 237Z',
      blush: [[188,233],[310,229]], tempo: 1.08, motif: 'hearts',
      jaw: 'M151 250C194 284 275 292 335 243',
    },
    {
      key: 'muichiro', size: [403,440], anchor: '.430,.485,.070,.060;.695,.485,.060,.060', skin: '#fff9eb',
      seam: 'M0 404L104 390L112 378L106 360Q103 346 122 347L143 338L151 344Q166 318 156 306L177 295L148 279Q226 323 315 269L278 290L300 311L306 349L300 382L403 402',
      join: 'M104 367L103 322L143 284L294 258L310 299L314 326L281 315L184 311L164 346L134 361Z',
      neck: [222,296,70,'#342c32'], feet: [151,216,278,392],
      eyes: [[174,223,28,28],[281,224,25,28]],
      mask: 'M126 203L136 202L152 183L183 180L204 187L210 207L198 248L171 256L142 243L132 223L127 224Z M252 195L268 187L288 183L303 191L326 211L317 228L301 251L272 256L252 236Z',
      iris: ['#284553','#68a5b7','#baf3ea'], ink: '#2a1a19',
      mouth: [236,273,13,11], dot: true, blush: [[164,255],[291,255]],
      tempo: .78, motif: 'mist',
      jaw: 'M149 279Q226 323 315 269',
    },
    {
      key: 'obanai', size: [395,440], anchor: '.400,.522,.068,.062;.670,.522,.064,.062', skin: '#fffdf2',
      seam: 'M0 354L119 349L135 339L131 322L129 305L137 297L118 287Q206 345 298 286L279 298L284 320L272 340L305 355H395',
      join: 'M116 340L124 285L290 276L297 342L275 356L139 356Z',
      neck: [213,313,88,'#f9f7f5'], feet: [148,206,270,398],
      eyes: [[161,240,23,22],[263,240,23,22]],
      mask: 'M123 207L156 198L181 202L190 214L191 258L141 269L128 243Z M242 210L269 200L296 204L298 243L282 268L245 261L235 240Z',
      iris: ['#08433e','#109c95','#76eee2'], other: ['#99532a','#e8a839','#fff09e'], ink: '#1b1920', calm: true,
      blush: [[151,256],[274,256]], tempo: .93, motif: 'orbit',
      jaw: 'M133 295Q206 334 285 294',
    },
    {
      key: 'tengen', size: [323,440], anchor: '.330,.460,.068,.049;.650,.460,.070,.049', skin: '#ffeedd',
      seam: 'M0 248H51L62 245C102 283 218 280 253 243L268 249H323',
      join: 'M113 267Q158 234 202 267C201 281 114 281 113 267Z',
      neck: [158,266,85,'#202434'], feet: [88,160,230,390],
      eyes: [[111,208,22,21],[207,208,22,21]],
      mask: 'M69 182L89 176L111 179L123 190L137 203L130 230L97 233L78 216Z M179 204L190 187L210 180L239 177L242 189L227 217L214 229L188 227Z',
      iris: ['#592542','#9d366c','#ff95b5'], ink: '#321425', collar: '#272735',
      mouth: [158,246,14,12], grin: 'M140 237L176 236Q173 267 151 260Q141 254 140 237Z',
      blush: [[96,229],[218,228]], tempo: 1.12, motif: 'gems',
      jaw: 'M66 245C102 283 218 280 251 243',
    },
    {
      key: 'sanemi', size: [382,440], anchor: '.300,.520,.072,.062;.580,.520,.078,.062', skin: '#f8eee3',
      seam: 'M0 308L98 298L118 293Q187 321 244 284L261 303L275 309H382',
      join: 'M128 306L140 276L236 266L255 284L253 301L232 301L210 306L174 312L135 309Z',
      neck: [195,294,45,'#bd8372'], feet: [122,188,249,399],
      eyes: [[127,238,22,22],[220,238,23,22]],
      mask: 'M87 215L108 211L133 213L152 228L148 245L135 265L105 260L94 250Z M185 228L200 214L244 207L263 213L256 235L241 261L205 267L184 247Z',
      iris: ['#392f48','#786594','#ccb5ec'], ink: '#201822', stern: true,
      fineBrows: 'M95 194Q120 192 149 211L146 220Q121 203 95 199Z M188 214Q219 194 251 190L253 196Q225 201 190 220Z',
      mouth: [167,285,12,9], dot: true, blush: [[130,256],[225,258]],
      tempo: 1.02, motif: 'gust',
      jaw: 'M118 293Q187 321 244 284',
    },
    {
      key: 'gyomei', size: [330,440], anchor: '.305,.465,.075,.042;.640,.465,.080,.042', skin: '#ffe5d1',
      seam: 'M0 262L62 258L76 242C98 276 234 282 258 244L265 257L330 264',
      join: 'M69 255Q76 219 168 222Q246 222 263 254C216 278 122 283 69 255Z',
      neck: [165,267,88,'#74383c'], feet: [91,165,238,396],
      eyes: [[111,209,29,18],[217,209,29,18]],
      mask: 'M72 190L108 181L155 203L153 239L131 230L120 254L107 257L101 230L85 217Z M180 215L207 186L253 180L262 193L249 216L229 231L225 257L211 257L206 232L182 225Z',
      brows: 'M70 170L84 151L108 150L159 155L160 193L104 186L81 181Z M171 155L219 149L249 151L264 177L220 185L174 193Z',
      ink: '#291d1a', collar: '#542830', stern: true, mouth: [166,246,13,11], dot: true, blush: [[108,229],[223,229]],
      tempo: .79, motif: 'stone',
      jaw: 'M76 242C98 276 234 282 258 244',
    },
  ];

  // Contours measured on the same originals, after the head split. The
  // small backing patches are cloth behind a moving sleeve, not extra skin.
  // The two folded hands move together, with the beads attached.
  const sleeves = {
    shinobu: [{
      box:[213,287,312,416], joint:[225,322],grip:[280,310], side:1, arc:.158,
      mask:'M215 314L247 306L267 291L298 288L310 323L305 376L282 414L239 412L230 396L229 359Z',
      back:'M209 315L225 314Q237 367 234 394L220 401L207 373Z',
    }],
    rengoku: [{
      box:[94,283,204,397],joint:[190,307],grip:[131,362],side:-1,arc:.125,
      mask:'M171 291L196 295Q189 340 163 395Q136 390 124 380L102 377L94 362L106 332L119 317L149 321L149 307Z',
      back:'M125 323L178 295L203 295L178 387L153 397L101 378L100 357Z', lining:'#87423c',
    },{
      box:[272,289,353,395],joint:[282,309],grip:[330,361],side:1,arc:-.14,
      mask:'M272 297L304 295L320 305L349 329L353 359L341 371L316 380L302 394L287 356Z',
      back:'M266 296L309 298L347 343L337 372L295 398L284 372Z', lining:'#87423c',
    }],
    giyu: [{
      box:[106,299,201,413],joint:[192,322],grip:[133,376],side:-1,arc:.114,
      mask:'M189 303L199 309L194 406L131 412L112 391L108 355L145 320L176 305Z',
      back:'M155 329L202 302L207 387L200 404L155 402L151 378Z',
    },{
      box:[248,302,339,413],joint:[259,324],grip:[309,373],side:1,arc:-.12,
      mask:'M250 310L268 303L309 319L336 354L324 390L298 412L265 405Z',
      back:'M245 309L281 316Q291 364 291 403L258 404Z',
    }],
    mitsuri: [{
      box:[268,249,355,354],joint:[279,283],grip:[326,310],side:1,arc:-.095,
      mask:'M270 278L316 257L332 252L353 266L353 349L311 352L294 339L288 300Z',
      back:'M266 282L311 263L338 306L316 341L294 353L276 333Z',
    }],
    muichiro: [{
      box:[237,287,310,387],joint:[246,341],grip:[271,311],side:1,arc:.195,
      mask:'M239 302L258 291L278 293L293 303L306 330L305 378L293 384L272 375L255 357Z',
      back:'M235 298L295 303L312 345L309 375Q297 389 277 382L241 360Z', lining:'#26393f',
    }],
    obanai: [{
      box:[91,325,166,401],joint:[156,326],grip:[119,373],side:-1,arc:.2,
      mask:'M137 327L163 334L150 399L108 397L92 379L101 340Z',
      back:'M136 326L169 332L156 389Q138 392 128 384Z',
    },{
      box:[240,326,316,401],joint:[250,329],grip:[287,374],side:1,arc:-.2,
      mask:'M242 337L271 327L307 338L315 374L297 396L258 399Z',
      back:'M236 334L271 327L282 384Q271 393 251 391Z',
    }],
    tengen: [{
      box:[42,270,132,370],joint:[118,283],grip:[69,345],side:-1,arc:.135,
      mask:'M118 271L130 271L106 345L87 369L54 360L44 335L50 316L73 299L87 281Z',
      back:'M81 295L128 275L114 350L80 377L75 374L65 338Z', lining:'#e4dfe5',
    },{
      box:[187,269,274,372],joint:[195,283],grip:[245,344],side:1,arc:-.135,
      mask:'M187 271L202 271L229 279L253 299L271 334L251 362L231 371L205 347Z',
      back:'M189 275L236 289L248 345L244 372L205 348Z', lining:'#e4dfe5',
    }],
    sanemi: [{
      box:[91,296,164,380],joint:[149,337],grip:[119,325],side:-1,arc:-.19,
      mask:'M99 314L109 301L134 297L162 301L141 360L126 374L98 376L93 348Z',
      back:'M114 311L162 306L146 363L122 384L109 380Z',
    }],
    gyomei: [{
      box:[111,271,222,345],joint:[166,304],grip:[166,311],side:0,arc:0,
      mask:'M115 294L138 286L151 273L180 273L190 285L222 296L220 330L204 344L178 336L154 336L124 344L112 329Z',
      back:'M109 290L155 268L187 268L225 289L221 346L112 346Z',
    }],
  };

  const mix = (a, b, t) => a + (b - a) * t;
  const PI = Math.PI;
  function disc(x, u, v, rx, ry, fill) {
    x.fillStyle = fill;
    x.beginPath();
    x.ellipse(u, v, rx, ry, 0, 0, 2 * PI);
    x.fill();
  }
  function gradient(x, top, bottom, colors) {
    const g = x.createLinearGradient(0, top, 0, bottom);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }

  // Build the parts once. Save cropped alpha planes for inverse hit testing,
  // including the space between feet. No pixel readback during animation.
  function cut(doc, left, top, right, bottom, draw) {
    const canvas = doc.createElement('canvas');
    canvas.width = right - left;
    canvas.height = bottom - top;
    const x = canvas.getContext('2d', { willReadFrequently: true });
    x.translate(-left, -top);
    draw(x);
    const data = x.getImageData(0, 0, canvas.width, canvas.height).data;
    const alpha = new Uint8Array(data.length / 4);
    for (let k = 0; k < alpha.length; k++) alpha[k] = data[k * 4 + 3];
    return { canvas, left, top, alpha };
  }

  // Two beads hang below each ear. Store their painted shapes separately
  // so that the attachment follows the cheek while the tips trail a turn.
  function beadStrand(doc, u) {
    return cut(doc, u - 15, 240, u + 15, 294, x => {
      for (const v of [257, 279]) {
        disc(x, u, v, 13.0, 13.6, '#0e0d10');
        disc(x, u, v, 9.4, 9.6, '#cde2ed');
        x.beginPath();
        x.ellipse(u - 3, v - 4, 6.2, 3.8, -.83, 0, 2 * PI);
        x.fillStyle = '#fffffff2';
        x.fill();
      }
    });
  }

  function lineBehindBeads(x) {
    // Restore the tiny pieces of fabric previously covered by each bead.
    x.globalCompositeOperation = 'destination-out';
    for (const u of [63, 251]) {
      for (const v of [257, 279]) disc(x, u, v, 14.3, 14.6, '#000');
    }
    x.globalCompositeOperation = 'destination-over';
    for (const [path, fill, outline] of [
      ['M27 274L48 251L85 288L59 308Z M230 288L266 252L286 275L254 315Z','#953948',true],
      ['M45 253L128 255L80 295Z M270 253L190 255L235 295Z','#f8f7f7',false],
    ]) {
      const patch = new Path2D(path);
      x.fillStyle = fill;
      x.fill(patch);
      x.strokeStyle = '#14131b';
      x.lineWidth = 6;
      x.lineJoin = 'round';
      if (outline) x.stroke(patch);
    }
  }

  function identify(width, height, eyes) {
    if (typeof eyes !== 'string') return null;
    // Dimensions and both authored eye regions identify an existing sticker.
    // In particular, a third-party white outline with just a similar first
    // eye position must not trigger an outline removal or one of these rigs.
    const points = eyes.split(';').slice(0,2).map(pair=>pair.split(',').map(Number));
    if (points.length !== 2 || points.some(p=>p.length !== 4 || p.some(v=>!(v>0 && v<1)))) return null;
    const anchor = points.map(p=>p.map(v=>v.toFixed(3).slice(1)).join(',')).join(';');
    return models.find(m => m.size[0] === width && m.size[1] === height && m.anchor === anchor);
  }
  function prepare(src, model) {
    if (!model) return null;
    const [w, h] = model.size;
    const [nx, ny, width, color] = model.neck;
    const [a, b, c, y] = model.feet;
    const seam = new Path2D(model.seam + 'V0H0Z');
    function piece(left, top, right, bottom, decorate) {
      return cut(src.ownerDocument, left, top, right, bottom, x => {
        x.drawImage(src, 0, 0);
        decorate?.(x);
      });
    }
    const head = piece(0, 0, w, h, x => {
      x.globalCompositeOperation = 'destination-in';
      x.fill(seam);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = model.skin;
      x.shadowBlur = 4;
      x.shadowColor = model.skin;
      x.fill(new Path2D(model.mask));
      if (model.brows) x.fill(new Path2D(model.brows));
      if (model.grin) x.fill(new Path2D(model.grin));
      if (model.fineBrows) x.fill(new Path2D(model.fineBrows));
      x.shadowBlur = 0;
      for (const [cx,cy] of model.blush) {
        const tint = x.createRadialGradient(cx,cy,4,cx,cy,33);
        tint.addColorStop(0,'#ffab9460');
        tint.addColorStop(1,'#ffb69d00');
        disc(x,cx,cy,33,33,tint);
      }
      x.strokeStyle = model.key === 'rengoku' ? '#6e4234' : '#19161d';
      x.lineCap = 'round';
      x.lineWidth = 9;
      x.stroke(new Path2D(model.jaw));
      if (model.mouth && !model.grin) {
        const [x0, y0, r] = model.mouth;
        disc(x, x0, y0, r + 2, 7, model.skin);
      }
    });
    const beads = model.key === 'tengen' ? [63, 251].map(u => beadStrand(src.ownerDocument, u)) : [];
    const arms = [];
    const body = piece(0, ny - 44, w, h, x => {
      x.globalCompositeOperation = 'destination-out';
      x.fill(seam);
      // The original outline belongs to the pivoting head alone.
      // Clear the remaining half-stroke before lining the shoulder.
      x.lineCap = 'round';
      x.lineWidth = beads.length ? 12 : 6;
      x.stroke(new Path2D(model.jaw));
      x.clearRect(a, y + 5, c - a, h - y);
      if (beads.length) lineBehindBeads(x);
      x.globalCompositeOperation = 'destination-over';
      const bridge = new Path2D(model.join);
      x.fillStyle = model.collar || model.ink;
      x.fill(bridge);
      disc(x, nx, ny + 2, width * .5, 18, color);
      x.lineWidth = 5;
      x.strokeStyle = '#201b24';
      x.stroke();
      for (const spec of sleeves[model.key] || []) {
        const path = new Path2D(spec.mask);
        const part = cut(src.ownerDocument,...spec.box,ctx => {
          ctx.clip(path); ctx.drawImage(x.canvas,0,ny - 44);
        });
        arms.push({ spec, part });
        x.globalCompositeOperation = 'destination-out'; x.fill(path);
        x.globalCompositeOperation = 'destination-over';
        const lining = new Path2D(spec.back);
        x.fillStyle = spec.lining || '#2d2935';
        x.fill(lining);
        x.strokeStyle = '#19151e';
        x.lineWidth = 5;
        x.lineJoin = 'round';
        x.stroke(lining);
      }
      // Span the shoulder cut even after a sleeve lifts away.
      x.fillStyle = model.collar || model.ink;
      x.fill(bridge);
    });
    const feet = [piece(a, y - 1, b, h), piece(b, y - 1, c, h)];
    return { model, head, body, feet, arms, beads, parts: [head, body, ...feet, ...beads, ...arms.map(a => a.part)] };
  }

  // The iris moves behind stationary lashes. The upper and lower lids meet
  // along the same tapered curve, including intermediate frames of a blink.
  function eye(x, m, index, f) {
    const [cx, cy, rx, ry] = m.eyes[index];
    const side = index ? 1 : -1;
    const smile = f.smile, sleep = f.sleep;
    // A broad smile lifts the pale lower lids into a single warm arc.
    // Keep the other eye open during a deliberate wink.
    const lift = m.stern && f.wink < .01 ? Math.min(1,Math.max(0,(smile-.4)/.32)) : 0;
    const close = Math.max(f.shut, index === f.winkSide ? f.wink : 0,lift*lift*(3-2*lift));
    const open = 1 - close;
    const color = m.ink || '#231d27';
    x.save();
    x.translate(cx, cy);
    x.scale(side * rx, ry);
    const inner = mix((m.stern ? -.24 : -.68) + f.concern * .18, .28, close);
    const outer = mix(-.8 - f.surprise * .13, .21, close);
    const high = mix((m.calm ? -1.02 : -1.36) - f.surprise * .15, .68 - Math.max(smile, index === f.winkSide ? f.wink : 0) * (m.stern ? 1.61 : 1.35) + sleep * .07, close);
    const w = mix(1.15, .99, close);
    // The reverse cubic coincides exactly with the upper quadratic at
    // full closure. Interpolate its controls, including both end tangents.
    const dx = mix(w,w/3,close);
    const bottomIn = mix(1.56,(inner + 2*high)/3,close);
    const bottomOut = mix(1.56,(outer + 2*high)/3,close);
    const lid = () => {
      x.beginPath(); x.moveTo(-w, inner);
      x.quadraticCurveTo(0, high, w, outer);
    };
    if (open > .01) {
      x.save();
      lid();
      x.bezierCurveTo(dx, bottomOut, -dx, bottomIn, -w, inner);
      x.clip();
      x.fillStyle = '#fffdfa';
      x.fillRect(-1.5, -1.7, 3, 3.2);
      if (m.iris) {
        const ink = index && m.other || m.iris;
        const ix = side * f.lookX * .18, iy = f.lookY * .105;
        x.save();
        x.translate(ix, iy);
        if (m.rings) {
          disc(x,0,0,1,1,ink[0]);
          disc(x,0,0,.8,.78,ink[2]);
          disc(x,0,0,.55,.54,ink[1]);
          disc(x,0,0,.33,.32,ink[2]);
          disc(x,0,0,.22,.22,ink[1]);
        } else {
          disc(x,0,0,1,1,ink[0]);
          disc(x,0,.025,.93,.92,gradient(x,-.7,1,ink));
          disc(x,0,-.17,.65,.7,ink[0]+'9c');
          disc(x,0,.53,.65,.31,ink[2]+'bb');
        }
        disc(x,-.21*side,-.35,m.rings ? .16 : .34,m.rings ? .18 : .36,'#fffefd');
        disc(x,.46*side,.38,.115,.12,'#fffdf1d9');
        x.restore();
      } else {
        x.fillStyle = gradient(x,-1,.6,['#b7b3c3','#fffdf7']);
        x.fillRect(-1.5,-1.5,3,3);
      }
      x.restore();
    }
    const weight = mix(.36, .25, close);
    lid();
    x.lineTo(w + (m.lash ? .38 : .16), outer - .19);
    x.quadraticCurveTo(w + .12, outer + .13, w - .06, outer + weight * .53);
    x.quadraticCurveTo(.02, high + weight * 1.54, -w + .09, inner + weight * .52);
    x.quadraticCurveTo(-w - .08, inner + weight * .32, -w, inner);
    x.fillStyle = color; x.fill();
    if (m.lash) {
      const y = .04 * inner + .32 * high + .64 * outer;
      x.beginPath(); x.moveTo(w * .44, y + .07);
      x.quadraticCurveTo(w * .7, y, w * .9, y - .28);
      x.quadraticCurveTo(w * .88, y + .02, w * .75, y + .17);
      x.fill();
    }
    x.restore();
  }

  function face(x, m, f) {
    const happy = f.smile, surprise = f.surprise;
    if (happy + f.wink + surprise > .01) {
      for (const [cx, cy] of m.blush) {
        x.save();
        x.translate(cx, cy);
        x.scale(1, .54);
        x.globalAlpha = Math.min(.6, happy * .52 + f.wink * .24 + surprise * .2);
        const g = x.createRadialGradient(0,0,0,0,0,31);
        g.addColorStop(0,'#fa7374'); g.addColorStop(1,'#ff887700');
        disc(x,0,0,31,31,g);
        x.restore();
      }
    }
    if (m.fineBrows) {
      const soften = Math.max(f.smile,f.sleep) + f.concern * .5;
      x.fillStyle = m.ink;
      for (const side of [-1,1]) {
        x.save();
        x.translate(side < 0 ? 146 : 191,215 - 7 * soften);
        x.scale(side < 0 ? -1 : 1.15,1);
        x.rotate(.19 * soften);
        x.beginPath(); x.moveTo(0,0);
        x.quadraticCurveTo(20,-15,51,-20);
        x.quadraticCurveTo(24,-13,3,4); x.quadraticCurveTo(-1,5,0,0);
        x.fill();
        x.restore();
      }
    }
    if (m.brows) {
      for (const s of [-1, 1]) {
        const strong = m.key === 'rengoku';
        x.save();
        x.translate(...(strong ? [243,182] : [166,167]));
        x.scale(s, 1);
        x.translate(20,12 - 7 * (happy + surprise));
        x.rotate((strong ? -.1 : 0) + .22 * happy + .32 * f.concern);
        x.beginPath();
        x.moveTo(0,0); x.quadraticCurveTo(27,-26,48,-27);
        if (strong) {
          x.lineTo(60,-36); x.lineTo(59,-24);
          x.quadraticCurveTo(72,-21,76,-14);
          x.quadraticCurveTo(48,-20,0,6);
        } else {
          x.quadraticCurveTo(68,-24,74,-7); x.lineTo(49,-14);
          x.lineTo(14,6); x.quadraticCurveTo(6,9,0,0);
        }
        x.fillStyle = m.ink; x.fill();
        x.restore();
      }
    }
    eye(x, m, 0, f);
    eye(x, m, 1, f);
    if (m.key === 'gyomei') {
      // Keep the two pearl tears from the supplied drawing, fading into
      // the lower lid instead of sticking out of a closed, smiling eye.
      x.save();
      x.globalAlpha = (1 - Math.max(happy, f.shut, f.wink)) * .9;
      for (const cx of [114,218]) {
        x.save();
        x.translate(cx,224 + f.concern * 2);
        x.scale(1,.88 + f.concern * .22);
        x.beginPath(); x.moveTo(-9,0);
        x.bezierCurveTo(-10,7,-2,7,-5,17); x.bezierCurveTo(-14,38,14,38,5,17);
        x.bezierCurveTo(0,7,10,8,9,0);
        x.fillStyle = gradient(x,0,30,['#fdfefb','#c8e1f5','#faffff']);
        x.fill(); x.lineWidth = 1.65; x.strokeStyle = '#8ba4b783'; x.stroke();
        disc(x,-2,21,2,4,'#fff');
        x.restore();
      }
      x.restore();
    }
    if (!m.mouth) return;
    const [u,v,w,h] = m.mouth;
    const smile = Math.max(0, happy - .38 * f.concern);
    const surpriseWeight = surprise * (1 - smile);
    const base = m.grin ? .56 * (1 - f.sleep) * (1 - f.concern) : 0;
    const amount = mix(base + (1 - base) * smile, .94, surpriseWeight);
    const resting = m.dot ? 1.25 : .78 * w;
    const width = mix(mix(resting, 1.09 * w, Math.sqrt(amount)), w * .42, surpriseWeight);
    const opening = h * amount;
    const curve = mix(m.dot ? 0 : 6, 2, amount) - f.concern * 7 - surpriseWeight * h;
    const lift = smile * 4 + 2 * surpriseWeight;
    x.save();
    x.translate(u, v - lift);
    x.lineWidth = m.dot ? mix(4.5,3.3,amount) : 3.3;
    x.strokeStyle = '#773e3b';
    x.lineJoin = x.lineCap = 'round';
    x.beginPath();
    x.moveTo(-width,0);
    x.quadraticCurveTo(0,curve,width,0);
    if (opening > .1) {
      const height = curve * .67 + opening * 1.4;
      x.bezierCurveTo(width * .85, height, -width * .84, height, -width, 0);
      x.closePath();
      x.fillStyle = '#8d3a46'; x.fill();
      x.stroke();
      x.save(); x.clip();
      disc(x,0,opening * 1.08 + curve * .53,width * .79,opening * .58,'#ff9a8e');
      if (m.grin) disc(x,0,curve * .3,width * .93,opening * .31,'#fffaf2');
      x.restore();
    } else x.stroke();
    x.restore();
  }

  // Original vector version of the editor's pink rice dumpling. The sheet
  // stays editable. Only its standard live configuration uses these parts.
  function dango(doc, o) {
    if (o.builtin !== 'slime' || o.pixel || o.cols !== 8 || o.rows !== 9 || o.frames !== 6 ||
        o.rowIdle !== 0 || o.rowThinking !== 7 || o.rowDone !== 3 || o.rowError !== 5) return null;
    const model = { key: 'slime', tempo: 1.1, motif: 'petal', size: [360, 354] };
    const rim = '#893c58';
    function shape(x, path, fill, stroke = rim, width = 6) {
      const p = new Path2D(path);
      x.fillStyle = fill; x.fill(p);
      if (stroke) {
        x.lineWidth = width; x.strokeStyle = stroke;
        x.lineJoin = x.lineCap = 'round'; x.stroke(p);
      }
    }
    const head = cut(doc, 20, 70, 340, 338, x => {
      const outline = 'M180 78 C247 78 302 116 323 196 C346 283 313 328 181 329 C48 330 13 286 37 198 C58 118 112 78 180 78Z';
      const tint = x.createRadialGradient(132,111,12,174,173,170);
      for (const [p,c] of [[0,'#fffdf6'],[.34,'#ffe9ec'],[.68,'#ffc4d8'],[.9,'#fa91b0'],[1,'#e7749a']]) tint.addColorStop(p,c);
      shape(x,outline,tint);
      shape(x,'M39 226Q164 149 321 228Q332 326 181 325Q24 327 39 226Z',
        gradient(x,256,326,['#ffceac00','#ffc09c5e','#fff5dbdb']),null);
      shape(x,'M53 190C62 141 121 83 179 87C126 92 75 138 53 190Z','#fffdf3ba',null);
      shape(x,'M84 155C72 151 91 120 113 119C135 118 101 160 84 155Z','#fffef7e8',null);
      disc(x,73,171,7,8,'#fffef8c0');
      disc(x,266,144,6,5,'#ffffefc4');
      for (const [u,v,r] of [[66,259,4],[83,267,3],[265,265,4],[277,256,3],[295,250,4]]) {
        disc(x,u,v,r,r*.93,'#fff0e8a0');
      }
    });
    const sprout = cut(doc,92,0,287,110,x => {
      x.lineCap = 'round';
      for (const [c,w] of [['#46604b',15],['#a4d872',7]]) {
        x.beginPath(); x.moveTo(180,84); x.quadraticCurveTo(181,58,196,36);
        x.lineWidth = w; x.strokeStyle = c; x.stroke();
      }
      shape(x,'M185 61C155 78 123 68 99 26C140 12 179 20 185 61Z',
        gradient(x,20,68,['#edffa6','#97d574','#54bb82']),'#396153',5.6);
      shape(x,'M181 61Q157 38 123 34Q149 40 172 64Z','#539260',null);
      shape(x,'M185 53Q197 -10 275 11Q264 67 185 53Z',
        gradient(x,8,54,['#dfffa2','#94de86','#53c39b']),'#396153',5.6);
      shape(x,'M188 53Q208 28 251 22Q221 30 201 54Z','#4b9b70',null);
      disc(x,233,17,9,3.5,'#ffffd9d7');
      disc(x,139,28,6,3,'#fffde9e0');
      disc(x,248,40,10,10,'#4baa96');
      disc(x,248,39,8.2,8.2,gradient(x,32,48,['#6db9bb','#b8fff4']));
      disc(x,245,35,3.7,3.7,'#fff');
    });
    const flower = cut(doc,234,72,314,154,x => {
      x.translate(275,112);
      for (const stroke of [true,false]) {
        for (let i=0;i<5;i++) {
          x.rotate(2*PI/5);
          disc(x,0,-17,13.6,17,gradient(x,-34,-4,['#fffef9','#fff0cc']));
          if (stroke) { x.lineWidth=8; x.strokeStyle='#91524b'; x.stroke(); }
        }
      }
      disc(x,0,0,12,12,'#f39a33');
      disc(x,0,-2,10,9,'#ffda5e');
      disc(x,-3,-5,4,3,'#fff6ba');
    });
    // One paw and one foot are mirrored at their respective joints.
    const paw = cut(doc,2,205,80,283,x => {
      shape(x,'M70 218C44 208 8 226 11 253C14 280 49 271 68 249',
        gradient(x,216,271,['#fff5ec','#ffcbd8','#f08bad']));
      shape(x,'M70 220Q47 212 35 222L61 251Q73 248 73 245Z','#ffd0d566',null);
      disc(x,27,237,5,4,'#fffef7c7');
    });
    const foot = cut(doc,52,282,156,355,x => {
      shape(x,'M142 311C145 343 85 365 63 336C46 310 90 277 125 294Z',
        gradient(x,298,349,['#ca6289','#ff9dae','#ffd6d6']));
      disc(x,83,335,8,4,'#ffe6d8a6');
    });
    return { model, head, sprout, flower, paw, foot, parts: [head, sprout, flower, paw, foot] };
  }

  function dumplingEyes(x, side, f) {
    const wink = (f.winkSide ? 1 : -1) === side ? f.wink : 0;
    const shut = Math.max(f.shut, wink), open = 1 - shut;
    const joy = Math.max(f.smile,wink);
    const iris = '#4a2338';
    x.save();
    x.translate(side * 61 + f.lookX * 5, f.lookY * 3.2);
    x.save();
    x.translate(side * 25,29 - joy * 3);
    x.scale(1,.62);
    const g = x.createRadialGradient(0,0,0,0,0,35);
    g.addColorStop(0,'#fa4f70'); g.addColorStop(.55,'#fb6887'); g.addColorStop(1,'#ff688200');
    x.globalAlpha = .42 + joy * .41;
    disc(x,0,0,35,35,g);
    x.lineWidth = 3.8;
    x.strokeStyle = '#dc506a';
    x.lineCap = 'round';
    for (let i=-1;i<=1;i++) {
      x.beginPath(); x.moveTo(i*10+2,-7); x.lineTo(i*10-3,5); x.stroke();
    }
    x.restore();
    // A single curved lash replaces the open ellipse as the lids meet.
    // Match their curvature through every intermediate frame.
    const y = shut * (3 + f.sleep * 3);
    const arch = shut * (13 - joy * 33);
    const r = 18 + 2 * f.surprise;
    const h = (24 + 3 * f.surprise - 4 * f.concern) * open;
    x.lineWidth = 6 + 1.2 * shut;
    x.lineCap = x.lineJoin = 'round'; x.strokeStyle = iris; x.fillStyle = iris;
    const span = r * (1 - .63 * shut);
    x.beginPath();
    x.moveTo(-r,y);
    x.bezierCurveTo(-span,y + arch - h * 1.3, span, y + arch - h * 1.3, r, y);
    x.bezierCurveTo(span,y + arch + h * 1.3, -span, y + arch + h * 1.3, -r, y);
    x.stroke(); x.fill(); x.clip();
    if (open > .08) {
      x.translate(f.lookX * 6 + side * -.78, y + f.lookY * 4);
      x.scale(1,open);
      disc(x,0,3,16,20,gradient(x,-10,24,['#341d36','#793952','#f78780']));
      disc(x,0,-1,10.4,12,'#3b2136');
      disc(x,-6,-9,7.2,7.6,'#fffdf5');
      disc(x,8,7,3.6,3.7,'#fff1de');
      disc(x,-4,14,4,2.4,'#ffb295');
    }
    x.restore();
  }

  function dumplingFace(x,f) {
    dumplingEyes(x,-1,f);
    dumplingEyes(x,1,f);
    const happy = f.smile, o = f.surprise, worried = f.concern, open = Math.max(happy,o);
    x.save();
    x.translate(0,15 - happy * 3);
    const r = 17 + 4 * happy - 7 * o, curve = 18 - happy * 14 - 32 * o - 32 * worried;
    x.beginPath();
    x.moveTo(-r,0); x.quadraticCurveTo(0,curve,r,0);
    x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = '#58293d'; x.lineWidth = 6;
    if (open > .025) {
      const h = 31 * happy + 19 * o;
      x.bezierCurveTo(r * .86, h + curve * .62, -r * .86, h + curve * .62,-r,0);
      x.fillStyle = '#89364d'; x.fill(); x.stroke(); x.clip();
      disc(x,0, h * .83 + curve * .5, r * .86, h * .49, '#ff888c');
    } else x.stroke();
    x.restore();
  }

  function drawDango(x, rig, f, paint) {
    const { head, paw, sprout, foot, flower } = rig;
    for (const side of [-1,1]) {
      x.save();
      x.translate(180, -Math.max(0,side*f.step) * 24 - f.kick * 5);
      x.scale(-side,1);
      x.translate(-68,306); x.rotate(f.kick * .34 + side * f.step * .24);
      x.translate(-112,-306); paint(foot,'foot');
      x.restore();
    }
    x.save();
    x.translate(180,273 + f.nod * .49);
    x.rotate(f.tilt * .75);
    x.translate(-180,-273);
    paint(head,'head');
    x.save();
    x.translate(180,81);
    x.rotate(-f.tilt * 1.4 - f.rock * .67 + f.sway * .86 + f.nod * .029 + f.step * .13);
    x.translate(-180,-81); paint(sprout,'head');
    x.restore();
    x.save();
    x.translate(275,112 + f.nod * .34);
    x.rotate(.35 * f.smile + f.step * .09);
    x.translate(-275,-112); paint(flower,'head');
    x.restore();
    x.save();
    x.translate(180 + f.lookX * 12, 202 + f.lookY * 6 + f.nod);
    x.rotate(f.tilt * .6); dumplingFace(x,f);
    x.restore();
    x.restore();
    for (const side of [-1,1]) {
      x.save();
      x.translate(180,0); x.scale(-side,1);
      x.translate(-117,232 + f.nod * .82);
      const swing = .83 * f.smile + f.surprise * 1.13 + f.kick * .6 + side * f.step * .52 - f.sleep * .62;
      // Hold the paw steady under the ball, with a little give on each footfall.
      x.rotate(side === f.waveSide ? mix(swing + f.wave,.51 + side * f.step * .09,f.grasp || 0) : swing);
      x.translate(-63,-232);
      paint(paw,'hand',side,26,246);
      x.restore();
    }
  }

  function draw(x, rig, pose, paint) {
    if (rig.model.key === 'slime') return drawDango(x,rig,pose,paint);
    const { model: m, head, body, feet } = rig;
    const [nx, ny] = m.neck;
    const [left, split, right, y] = m.feet;
    feet.forEach((part, i) => {
      const pivot = (i ? right + split : left + split) / 2, side = i ? 1 : -1;
      x.save();
      x.translate(pivot, y - Math.max(0, side * pose.step) * 8);
      x.rotate(pose.step * .12 - pose.kick * side * .19);
      x.translate(-pivot, -y);
      paint(part, 'foot');
      x.restore();
    });
    paint(body, 'body');
    for (const { part,spec } of rig.arms) {
      const [u,v] = spec.joint;
      const wave = pose.wave * (rig.arms.length === 1 || pose.waveSide === spec.side ? 1 : .12);
      const move = Math.min(1.6, wave * .87 + pose.kick * .71 + pose.smile * .32 + spec.side * pose.step * .57);
      const dy = spec.side === 0 ? -Math.min(8,move * 5) + pose.nod * .45 : -Math.min(4,wave * 1.8);
      x.save();
      x.translate(u,v+dy);
      x.rotate(spec.arc * move);
      x.translate(-u,-v);
      paint(part,'hand',spec.side,spec.grip[0],spec.grip[1]);
      x.restore();
    }
    x.save();
    x.translate(nx, ny + pose.nod);
    const limit = ['giyu', 'mitsuri', 'rengoku', 'muichiro', 'tengen', 'sanemi'].includes(m.key) ? .062 : .087;
    const tilt = Math.max(-limit, Math.min(limit, pose.tilt));
    x.rotate(tilt);
    x.translate(-nx, -ny);
    paint(head, 'head');
    face(x, m, pose);
    for (const part of rig.beads) {
      const u = part.left + 15;
      x.save();
      x.translate(u, 245);
      x.rotate(-tilt * 1.46 - pose.rock * .75 + pose.sway * .64 + pose.step * .081);
      x.translate(-u, -245);
      paint(part, 'bead');
      x.restore();
    }
    x.restore();
  }

  // Older, hand-tagged stills may only carry the editor's fractional eye
  // and mouth hints. Keep their original face open and compress each marked
  // region in place for a blink. Untagged user art is never painted over.
  function hints(src, specification) {
    if (typeof specification !== 'string') return null;
    const fields = specification.split(';');
    if (fields.length < 3 || !/^#[0-9a-f]{6}$/i.test(fields[2])) return null;
    const parse = value => value?.split(',').map(Number);
    const eyes = fields.slice(0,2).map(parse), mouth = parse(fields[3]);
    const valid = (a,n) => a.length === n && a.every(v => v > 0 && v < 1);
    if (eyes.some(values => !valid(values,4)) || (mouth && !valid(mouth,3))) return null;
    const w = src.width,h = src.height;
    return { eyes:eyes.map(([u,v,a,b])=>[u*w,v*h,a*w,b*h]), skin:fields[2],
      mouth:mouth && [mouth[0]*w,mouth[1]*h,mouth[2]*w] };
  }
  function expression(x,src,hints,f) {
    hints.eyes.forEach(([u,v,w,h],i) => {
      const close = Math.max(f.shut,f.winkSide === i ? f.wink : 0);
      if (close < .015) return;
      x.save(); x.translate(u,v);
      disc(x,0,0,w*1.06,h*1.08,hints.skin);
      x.clip();
      const height = h * (1-close);
      if (height>.01) x.drawImage(src,u-w,v-h,2*w,2*h,-w,-height,2*w,2*height);
      x.globalAlpha = close;
      x.beginPath(); x.moveTo(-w*.73,0);
      x.quadraticCurveTo(0,(.51-Math.max(f.smile,f.wink)*1.48)*h,w*.73,0);
      x.lineWidth = Math.max(1,Math.min(w,h)*.22);x.strokeStyle='#352336';x.lineCap='round';x.stroke();
      x.restore();
    });
    if (!hints.mouth || f.smile < .02) return;
    const [u,v,w] = hints.mouth;
    x.save();
    x.globalAlpha = f.smile;
    disc(x,u,v,w*1.25,w*.82,hints.skin);
    x.beginPath(); x.moveTo(u-w*.75,v-w*.17);
    x.quadraticCurveTo(u,v+w*.91,u+w*.75,v-w*.17);
    x.lineCap='round'; x.strokeStyle='#743c42'; x.lineWidth=Math.max(1,w*.22); x.stroke();
    x.restore();
  }

  root.MineCodexArt = { identify, prepare, dango, draw, hints, expression };
})(typeof window !== 'undefined' ? window : globalThis);
