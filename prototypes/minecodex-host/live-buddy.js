// MineCodex 灵动伙伴 (2026-11-18). One transparent picture (or one cell of a sprite sheet) becomes a companion that
// breathes, sways, leans towards the pointer, hops, turns, dangles when dragged and acts out Codex's state.
// It warps the picture on a mesh, the way Live2D-style desktop pets move a single drawing, and adds a behaviour loop
// in the spirit of Shimeji and VPet: idle variations, a state reaction, falling asleep, a reaction when poked.
// No dependencies; plain canvas 2D. The editor preview and the Codex renderer can both load it.
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const bump = x => Math.sin(Math.PI * clamp(x, 0, 1)); // 0 → 1 → 0

  // Sticker art comes with a white die-cut border. Light, unsaturated pixels joined to the transparent outside are
  // removed, only within a thin band, so white clothing inside the figure stays.
  function cleanBorder(source) {
    const w = source.width, h = source.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(source, 0, 0);
    let data;
    try { data = x.getImageData(0, 0, w, h); } catch { return c; }
    const d = data.data, n = w * h, band = Math.max(3, Math.round(Math.min(w, h) * .045));
    const dist = new Int16Array(n).fill(-1), queue = new Int32Array(n);
    let head = 0, tail = 0;
    const light = i => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return mx > 196 && (mx - mn) < 46; };
    for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 24) { dist[i] = 0; queue[tail++] = i; }
    let removed = 0;
    while (head < tail) {
      const i = queue[head++], px = i % w, py = (i / w) | 0, nd = dist[i] + 1;
      if (nd > band) continue;
      for (const j of [px > 0 ? i - 1 : -1, px < w - 1 ? i + 1 : -1, py > 0 ? i - w : -1, py < h - 1 ? i + w : -1]) {
        if (j < 0 || dist[j] >= 0) continue;
        if (d[j * 4 + 3] >= 24 && light(j)) { dist[j] = nd; d[j * 4 + 3] = 0; removed++; queue[tail++] = j; }
      }
    }
    if (removed) {
      // Soften the new edge by one pixel.
      const a = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3];
      for (let i = 0; i < n; i++) {
        if (!a[i]) continue;
        const px = i % w, py = (i / w) | 0;
        let open = 0;
        if (px > 0 && !a[i - 1]) open++; if (px < w - 1 && !a[i + 1]) open++;
        if (py > 0 && !a[i - w]) open++; if (py < h - 1 && !a[i + w]) open++;
        if (open) d[i * 4 + 3] = Math.round(a[i] * (open > 1 ? .45 : .7));
      }
      x.putImageData(data, 0, 0);
    }
    return c;
  }

  // The opaque bounds of each sheet cell, so the figure stands on the bottom of its box whatever the margins.
  function cellBounds(img, cols, rows) {
    const w = img.width, h = img.height, cw = w / cols, ch = h / rows;
    const x = img.getContext('2d', { willReadFrequently: true });
    let d; try { d = x.getImageData(0, 0, w, h).data; } catch { return null; }
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let x0 = cw, y0 = ch, x1 = 0, y1 = 0;
      const ox = Math.floor(c * cw), oy = Math.floor(r * ch);
      for (let yy = 0; yy < ch; yy += 2) for (let xx = 0; xx < cw; xx += 2) {
        if (d[((oy + yy) * w + ox + xx) * 4 + 3] > 40) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      }
      out.push(x1 > x0 ? { x: ox + x0, y: oy + y0, w: x1 - x0 + 2, h: y1 - y0 + 2 } : { x: ox, y: oy, w: cw, h: ch });
    }
    return out;
  }

  // Draws the source triangle (s0,s1,s2) onto the destination triangle (d0,d1,d2).
  function tri(x, img, s0, s1, s2, d0, d1, d2) {
    const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
    if (!den) return;
    const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
    const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
    const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
    const dd = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
    const e = d0[0] - a * s0[0] - c * s0[1], f = d0[1] - b * s0[0] - dd * s0[1];
    // Grow the clip a hair so neighbouring triangles leave no seams.
    const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3, g = p => [p[0] + Math.sign(p[0] - cx) * .6, p[1] + Math.sign(p[1] - cy) * .6];
    const [p0, p1, p2] = [g(d0), g(d1), g(d2)];
    x.save(); x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.lineTo(p2[0], p2[1]); x.closePath(); x.clip();
    x.setTransform(x._dpr * a, x._dpr * b, x._dpr * c, x._dpr * dd, x._dpr * e, x._dpr * f);
    x.drawImage(img, 0, 0); x.restore();
  }

  const GX = 6, GY = 10;
  const LIVE = new Set();
  let listening = false, cursorSet = false;
  function setCursor(c) { document.documentElement.style.cursor = c; cursorSet = !!c; }
  function listen() {
    if (listening) return; listening = true;
    const find = e => { for (const b of LIVE) { if (!b.c.isConnected && !b.carry) { LIVE.delete(b); continue; } if (b.hit(e.clientX, e.clientY)) return b; } return null; };
    addEventListener('pointerdown', e => { if (e.button !== 0) return; const b = find(e); if (b) b.down(e); }, true);
    addEventListener('pointermove', e => {
      if ([...LIVE].some(b => b.press)) return;
      const over = find(e); if (over) setCursor('grab'); else if (cursorSet) setCursor('');
      for (const b of LIVE) b.sense(e, over === b);
    }, { capture: true, passive: true });
  }
  const IDLE_ACTIONS = [['walk', 3], ['hop', 2], ['look', 2], ['stretch', 1], ['tilt', 1], ['wiggle', 1], ['turn', 1]];
  const pickIdle = () => { let r = Math.random() * IDLE_ACTIONS.reduce((n, [, w]) => n + w, 0); for (const [k, w] of IDLE_ACTIONS) { if ((r -= w) < 0) return k; } return 'hop'; };

  class Buddy {
    constructor(canvas, url, opt = {}) {
      this.c = canvas; this.x = canvas.getContext('2d');
      this.opt = { cols: 1, rows: 1, frames: 1, fps: 8, rowIdle: 0, rowThinking: 0, rowDone: 0, rowError: 0, accent: '#9ddff1', clean: true, ...opt };
      this.ready = false; this.t = 0; this.last = 0; this.state = 'idle'; this.stateAt = 0;
      this.lean = 0; this.leanV = 0; this.look = 0; this.lookV = 0;
      this.action = null; this.nextAction = 2 + Math.random() * 3; this.idleFor = 0; this.asleep = false;
      this.press = null; this.carry = null; this.layout = null; this.home = null;
      // opt.eyes: "cx,cy,rx,ry;cx,cy,rx,ry;#skin[;mx,my,mw]" in fractions of the picture (see schema.mjs); the
      // optional last part is the mouth's centre and half width, so a happy companion can smile.
      this.eyes = (() => { const m = /^([^;]+);([^;]+);(#[0-9a-f]{6})(?:;([^;]+))?$/i.exec(this.opt.eyes || ''); if (!m) return null;
        const one = t => { const [cx, cy, rx, ry] = t.split(',').map(Number); return { cx, cy, rx, ry }; };
        const mouth = m[4] ? (([cx, cy, w]) => ({ cx, cy, w }))(m[4].split(',').map(Number)) : null;
        return { list: [one(m[1]), one(m[2])], skin: m[3], mouth }; })();
      this.wx = 0; this.rubbed = 0; this.rubAt = 0; this.near = false; this.noticedAt = -99;
      this.fx = []; this.pointer = null;
      const prepare = img => {
        this.src = this.opt.clean ? cleanBorder(img) : img;
        if (!this.src.getContext) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); this.src = c; }
        this.bounds = cellBounds(this.src, this.opt.cols, this.opt.rows);
        this.ready = true;
      };
      canvas.style.pointerEvents = 'none';
      this.on = false;
      // The desktop renderer already decoded and budgeted this bitmap. It owns
      // pointer routing, focus and disposal, independently of the editor stage.
      if (opt.managed) { prepare(url); return; }
      const img = new Image(); img.decoding = 'async';
      img.onload = () => prepare(img);
      img.src = url;
      // The page above the companion (Codex's chat, the composer) would catch the pointer, so the canvas never takes
      // pointer events; a window-level listener asks each companion whether the press landed on its drawing.
      LIVE.add(this); listen();
    }
    // Rubbing the head pets the companion; a pointer arriving from afar gets noticed.
    sense(e, over) {
      if (!this.on || !this.layout || this.carry || !this.ready) return;
      const r = this.c.getBoundingClientRect(), L = this.layout;
      const dx = e.clientX - (r.left + L.cx), dy = e.clientY - (r.top + L.foot - L.fh * .5), d = Math.hypot(dx, dy);
      const near = d < Math.max(L.fw, L.fh) * 1.3;
      if (near && !this.near && this.t - this.noticedAt > 10 && this.state === 'idle' && !this.asleep && !this.action) {
        this.noticedAt = this.t; this.action = { kind: 'hop', at: this.t, dur: .5 }; this.emote('!');
      }
      this.near = near;
      const head = over && e.clientY - r.top < L.foot - L.fh * .55;
      if (!head) return;
      if (this.t - this.rubAt > 1.2) this.rubbed = 0;
      this.rubbed += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0); this.rubAt = this.t;
      if (this.rubbed > 180 && this.action?.kind !== 'pat') {
        this.rubbed = 0; if (this.asleep) this.wake();
        this.action = { kind: 'pat', at: this.t, dur: 1.2 }; this.emote('♪');
        for (let i = 0; i < 3; i++) this.fx.push({ kind: 'heart', at: this.t + i * .18, x: (Math.random() - .5) * .5 });
      }
    }
    // Paints over each eye with the skin colour and draws the lid line, following the warped figure.
    closeEyes(x, pts, cell, flip, fh) {
      const at = (u, v) => {
        if (flip) u = 1 - u;
        const fx = clamp(u, 0, 1) * GX, fy = clamp(v, 0, 1) * GY, i = Math.min(GX - 1, Math.floor(fx)), j = Math.min(GY - 1, Math.floor(fy)), a = fx - i, b = fy - j;
        const p00 = pts[j * (GX + 1) + i], p10 = pts[j * (GX + 1) + i + 1], p01 = pts[(j + 1) * (GX + 1) + i], p11 = pts[(j + 1) * (GX + 1) + i + 1];
        return [(p00[0] * (1 - a) + p10[0] * a) * (1 - b) + (p01[0] * (1 - a) + p11[0] * a) * b, (p00[1] * (1 - a) + p10[1] * a) * (1 - b) + (p01[1] * (1 - a) + p11[1] * a) * b];
      };
      const SW = this.src.width, SH = this.src.height, lw = Math.max(1.6, fh * .016);
      x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
      for (const e of this.eyes.list) {
        const u = (e.cx * SW - cell.x) / cell.w, v = (e.cy * SH - cell.y) / cell.h;
        const c = at(u, v), px = at(u + e.rx * SW / cell.w, v), py = at(u, v + e.ry * SH / cell.h);
        const ax = [px[0] - c[0], px[1] - c[1]], ay = [py[0] - c[0], py[1] - c[1]];
        const map = (a, b) => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b];
        x.fillStyle = this.eyes.skin; x.shadowColor = this.eyes.skin; x.shadowBlur = lw * 1.2;
        x.beginPath();
        for (let k = 0; k <= 28; k++) { const t = k / 28 * TAU, q = map(Math.cos(t) * 1.2, .14 + Math.sin(t) * 1.36); k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }
        x.fill(); x.shadowBlur = 0;
        x.strokeStyle = '#231c1c'; x.lineWidth = lw; x.beginPath();
        const [l, m, r] = this.mood === 'sleep' ? [map(-.85, .05), map(0, .62), map(.85, .05)] : [map(-.8, .3), map(0, -.5), map(.8, .3)];
        x.moveTo(l[0], l[1]); x.quadraticCurveTo(m[0], m[1], r[0], r[1]); x.stroke();
      }
      // A happy face also opens into a smile: cover the drawn mouth, then draw an open “D” with a tongue.
      const M = this.eyes.mouth;
      if (M && this.mood === 'happy') {
        const u = (M.cx * SW - cell.x) / cell.w, v = (M.cy * SH - cell.y) / cell.h, len = M.w * SW;
        const c = at(u, v), px = at(u + len / cell.w, v), py = at(u, v + len / cell.h);
        const ax = [px[0] - c[0], px[1] - c[1]], ay = [py[0] - c[0], py[1] - c[1]];
        const map = (a, b) => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b];
        const ring = (rx, ry, oy) => { x.beginPath(); for (let k = 0; k <= 24; k++) { const t = k / 24 * TAU, q = map(Math.cos(t) * rx, oy + Math.sin(t) * ry); k ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); } };
        x.fillStyle = this.eyes.skin; x.shadowColor = this.eyes.skin; x.shadowBlur = lw * 1.2;
        ring(1.2, .55, .05); x.fill(); x.shadowBlur = 0;
        const lip = () => { const a = map(-1, -.12), b = map(1, -.12), t = map(0, .12), d1 = map(-.95, 1.25), d2 = map(.95, 1.25);
          x.beginPath(); x.moveTo(a[0], a[1]); x.quadraticCurveTo(t[0], t[1], b[0], b[1]); x.bezierCurveTo(d2[0], d2[1], d1[0], d1[1], a[0], a[1]); x.closePath(); };
        lip(); x.fillStyle = '#7c2a33'; x.fill();
        x.save(); lip(); x.clip(); ring(.62, .34, .78); x.fillStyle = '#ef7f86'; x.fill(); x.restore();
        lip(); x.strokeStyle = '#3a1a1c'; x.lineWidth = lw * .85; x.stroke();
      }
      x.restore();
    }
    emote(text) { this.fx.push({ kind: 'emote', at: this.t, text }); }
    // True when (x, y) in window pixels is on an opaque part of the figure as it stands.
    hit(x, y) {
      if (!this.on || !this.ready || !this.layout || this.carry || !this.c.isConnected) return false;
      const r = this.c.getBoundingClientRect(), L = this.layout, lx = x - r.left, ly = y - r.top;
      if (!r.width || !r.height || lx < 0 || ly < 0 || lx >= r.width || ly >= r.height) return false;
      let u = (lx - (L.cx - L.fw / 2)) / L.fw, v = (ly - (L.foot - L.fh)) / L.fh;
      if (L.pose) {
        const { a, b, c, d, ox, oy } = L.pose, det = a * d - b * c;
        if (Math.abs(det) < .01) return false;
        const dx = lx * this.c.clientWidth / r.width - ox, dy = ly * this.c.clientHeight / r.height - oy;
        u = (dx * d - dy * c) / det; v = (a * dy - b * dx) / det;
      }
      if (u < 0 || u > 1 || v < 0 || v > 1) return false;
      try {
        const c = L.cell, px = Math.floor(c.x + u * c.w), py = Math.floor(c.y + v * c.h);
        return this.src.getContext('2d', { willReadFrequently: true }).getImageData(px, py, 1, 1).data[3] > 40;
      } catch { return true; }
    }
    setState(s) { if (s === this.state) return; this.state = s; this.stateAt = this.t; this.action = null; if (this.asleep) this.wake(); if (s === 'done') { this.burst(16); this.emote('♪'); } }
    wake() { this.asleep = false; this.idleFor = 0; this.action = { kind: 'startle', at: this.t, dur: .55 }; this.emote('!'); }
    point(px, py) { if (this.pointer && Math.hypot(px - this.pointer[0], py - this.pointer[1]) > 2) { this.idleFor = 0; if (this.asleep) this.wake(); } this.pointer = [px, py]; }
    interactive(on) { this.on = on; }
    poke() {
      this.idleFor = 0;
      if (this.asleep) this.wake();
      this.action = { kind: 'poke', at: this.t, dur: .7 };
      this.fx.push({ kind: 'heart', at: this.t, x: (Math.random() - .5) * .3 });
    }
    // A press without moving is a poke. Moving picks the companion up by the back of its collar: the canvas moves to a
    // window-wide layer so it can be carried anywhere, the body swings under the collar and the legs kick. Letting go
    // drops it a short way; where it lands becomes its new place (opt.onMove receives the move in pixels).
    down(e) {
      if (!this.on || this.carry || !this.layout) return;
      e.preventDefault(); e.stopPropagation();
      this.press = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      setCursor('grabbing');
      const move = ev => {
        const p = this.press; if (!p) return;
        p.x = ev.clientX; p.y = ev.clientY;
        if (!this.carry && Math.hypot(p.x - p.x0, p.y - p.y0) > 5) this.pickUp();
      };
      const up = () => {
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
        setCursor('');
        // The click that follows belongs to the companion, not to the page under it.
        const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
        addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true), 0);
        const carried = this.carry; this.press = null;
        if (carried) { carried.phase = 'falling'; carried.vy = Math.min(carried.vy * .55, 0); carried.vx = clamp(carried.vx * .7, -900, 900); }
        else this.poke();
        this.idleFor = 0; if (this.asleep) this.wake();
      };
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    }
    pickUp() {
      const r = this.c.getBoundingClientRect(), L = this.layout, collar = this.opt.collar ?? .5;
      const region = this.c.closest('.R')?.getBoundingClientRect() ?? r;
      const px = r.left + L.cx, py = r.top + L.foot - (1 - collar) * L.fh;
      this.carry = { phase: 'held', px, py, vx: 0, vy: 0, ang: 0, angV: 0, collar, fw: L.fw, fh: L.fh, held: 0,
        origin: { x: r.left + L.cx - this.wx, y: r.top + L.foot }, region: { w: region.width, h: region.height } };
      this.action = null; this.asleep = false;
      // Carry the canvas in a fixed layer over the whole window.
      this.restoreStyle = this.c.style.cssText;
      document.body.append(this.c);
      Object.assign(this.c.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '2147483000', pointerEvents: 'none', cursor: 'grabbing' });
    }
    land() {
      const k = this.carry; this.carry = null;
      const feetX = k.px, feetY = k.ground;
      this.c.style.cssText = this.restoreStyle || '';
      if (this.home?.isConnected) this.home.append(this.c);
      // The walk offset is folded into the new place.
      this.wx = 0;
      this.action = { kind: 'poke', at: this.t, dur: .45 };
      for (let i = 0; i < 7; i++) this.fx.push({ kind: 'dust', at: this.t, dir: i < 3.5 ? -1 : 1, v: .5 + Math.random() * .6, s: .6 + Math.random() * .6 });
      this.opt.onMove?.(feetX - k.origin.x, feetY - k.origin.y, k.region);
    }
    burst(n) { for (let i = 0; i < n; i++) this.fx.push({ kind: 'spark', at: this.t, a: Math.random() * TAU, v: .5 + Math.random() * .7, s: .6 + Math.random() * .8 }); }

    // One step of the behaviour loop and one frame of drawing.
    tick(now, opts = {}) {
      if (!this.ready) return;
      const reduced = !!opts.reduced;
      const dt = this.last ? clamp((now - this.last) / 1000, 0, .05) : 0; this.last = now;
      if (!reduced) this.t += dt;
      if (opts.state) this.setState(opts.state);
      const t = this.t, st = this.state, since = t - this.stateAt;
      this.idleFor += dt;
      if (!reduced && st === 'idle' && !this.asleep && this.idleFor > 28 && !this.carry) { this.asleep = true; this.action = null; }

      // Pointer: lean and look towards it, softly, with a spring.
      const r = this.c.getBoundingClientRect();
      let target = 0, lookTarget = 0;
      if (this.pointer && r.width) {
        const cx = r.left + r.width / 2, cy = r.top + r.height * .55;
        const dx = (this.pointer[0] - cx) / Math.max(200, r.width * 3), dy = (this.pointer[1] - cy) / 600;
        target = clamp(dx, -1, 1) * .07; lookTarget = clamp(dx * 1.6, -1, 1);
      }
      if (this.asleep || st === 'error') { target = 0; lookTarget = 0; }
      const spring = (v, vel, goal, k = 38, damp = 9) => { const a = (goal - v) * k - vel * damp; vel += a * dt; return [v + vel * dt, vel]; };
      [this.lean, this.leanV] = spring(this.lean, this.leanV, target);
      [this.look, this.lookV] = spring(this.look, this.lookV, lookTarget, 30, 8);

      // Pose: every value starts neutral and actions add to it.
      const P = { sx: 1, sy: 1, jump: 0, shake: 0, tilt: 0, head: this.look * .06, bend: this.lean, turn: 1, droop: 0, rot: 0 };
      const breathRate = this.asleep ? .45 : st === 'thinking' ? .9 : .32;
      const breath = Math.sin(t * TAU * breathRate);
      P.sy += .018 * breath * (this.asleep ? 1.6 : 1); P.sx -= .008 * breath;

      // Idle variations, one at a time.
      if (st === 'idle' && !this.asleep && !this.carry && !this.action && t > this.nextAction) {
        const kind = pickIdle();
        // A walk is a few hopping side-steps; after wandering off it tends to come back towards its place.
        const reach = (this.layout?.fw ?? 80) * .55, dir = Math.abs(this.wx) > reach * .4 ? -Math.sign(this.wx) : (Math.random() < .5 ? -1 : 1);
        this.action = { kind, at: t, dur: { walk: 1.6, hop: .55, look: 1.8, stretch: 1.1, tilt: 1.4, wiggle: .9, turn: 1.1 }[kind], dir,
          from: this.wx, to: clamp(this.wx + dir * reach * (.5 + Math.random() * .5), -reach * 1.2, reach * 1.2) };
      }
      const A = this.action;
      if (A) {
        const p = (t - A.at) / A.dur;
        if (p >= 1) { this.action = null; this.nextAction = t + 2.5 + Math.random() * 4.5; }
        else switch (A.kind) {
          case 'hop': case 'startle': {
            const pre = .22, h = A.kind === 'startle' ? .16 : .11;
            if (p < pre) { const q = p / pre; P.sy *= 1 - .1 * bump(q); P.sx *= 1 + .07 * bump(q); }
            else { const q = (p - pre) / (1 - pre); P.jump += h * bump(q); P.sy *= 1 + .06 * bump(q * 2); P.sx *= 1 - .04 * bump(q * 2);
              if (q > .85) { const l = (q - .85) / .15; P.sy *= 1 - .06 * bump(l); P.sx *= 1 + .05 * bump(l); } }
            break; }
          case 'look': P.head += A.dir * .09 * Math.sin(p * TAU) * smooth(p * 4) * smooth((1 - p) * 4); P.bend += A.dir * .025 * Math.sin(p * TAU); break;
          case 'stretch': P.sy *= 1 + .07 * bump(p * 1.4) - .05 * bump((p - .65) * 3); P.sx *= 1 - .035 * bump(p * 1.4); break;
          case 'tilt': P.tilt += A.dir * .16 * bump(p); break;
          case 'wiggle': P.bend += .05 * Math.sin(p * TAU * 2) * bump(p); break;
          case 'walk': {
            const steps = 4, q = (p * steps) % 1;
            this.wx = A.from + (A.to - A.from) * smooth(p);
            P.jump += .035 * bump(q); P.sy *= 1 - .04 * bump((q - .8) * 5); P.bend += A.dir * .06 * bump(p);
            break; }
          case 'pat': { P.sy *= 1 - .05 * bump((p * 3) % 1); P.sx *= 1 + .03 * bump((p * 3) % 1); P.tilt += .1 * Math.sin(p * TAU * 1.5) * bump(p); break; }
          case 'turn': P.turn = 1 - 2 * smooth(clamp((p - .15) / .2, 0, 1)) * (1 - smooth(clamp((p - .65) / .2, 0, 1))); break;
          case 'poke': { const q = p; P.sy *= 1 - .14 * bump(q * 3); P.sx *= 1 + .1 * bump(q * 3); if (q > .3) P.jump += .09 * bump((q - .3) / .7); P.tilt += .08 * Math.sin(q * TAU * 2) * (1 - q); break; }
        }
      }
      // State reactions.
      if (st === 'thinking') {
        const beat = (t * 1.1) % 1;
        P.jump += .035 * bump(beat * 1.6); P.sy *= 1 - .03 * bump((beat - .55) * 4);
        P.tilt += .07 * Math.sin(t * 2.2); P.head += .03 * Math.sin(t * 1.3);
      } else if (st === 'done') {
        if (since < 1) { const p = since; P.jump += .26 * bump(p / .8); P.turn = Math.cos(TAU * smooth(p / .8)); if (p < .12) { P.sy *= .88; P.sx *= 1.08; } }
        else { const q = ((since - 1) * 1.6) % 1; P.jump += .06 * bump(q) * (since < 3.5 ? 1 : .3); P.tilt += .05 * Math.sin(since * 4); if (Math.random() < dt * 1.5) this.burst(2); }
      } else if (st === 'error') {
        if (since < .7) P.shake = Math.sin(since * 70) * .045 * (1 - since / .7);
        P.droop = smooth(since / .6) * .05; P.tilt -= smooth(since / .6) * .1; P.sy *= 1 - .04 * smooth(since / .6);
      }
      if (this.asleep) { P.tilt += .18; P.droop += .04; P.bend *= .2; }

      // Carried by the collar: the collar follows the pointer on a spring and the body swings like a pendulum.
      const k = this.carry;
      if (k) {
        const step = Math.max(dt, 1 / 120);
        if (k.phase === 'held' && this.press) {
          const ax = ((this.press.x - k.px) * 260 - k.vx * 26), ay = ((this.press.y - k.py) * 260 - k.vy * 26);
          k.vx += ax * step; k.vy += ay * step; k.px += k.vx * step; k.py += k.vy * step; k.held += step;
          const arm = k.fh * .4, g = 2400;
          k.angV += (-(g / arm) * Math.sin(k.ang) - k.angV * 4 - ax / arm * .45) * step;
          k.ang = clamp(k.ang + k.angV * step, -.32, .32); // about 18 degrees at most (2026-11-18)
          k.ground = k.py + (1 - k.collar) * k.fh + k.fh * .16;
        } else {
          k.vy += 2600 * step; k.py += k.vy * step; k.px += k.vx * step; k.vx *= Math.pow(.05, step);
          k.angV += (-k.ang * 90 - k.angV * 9) * step; k.ang += k.angV * step;
          if (k.py + (1 - k.collar) * k.fh >= k.ground) { k.py = k.ground - (1 - k.collar) * k.fh; this.land(); }
        }
        P.tilt = (this.carry ? -k.ang * .35 : 0); P.bend = 0; P.head = 0; P.jump = 0; P.sy = 1; P.sx = 1;
      }
      if (reduced) Object.assign(P, { sx: 1, sy: 1, jump: 0, shake: 0, tilt: 0, head: 0, bend: 0, turn: 1, droop: 0 });
      // Eyes close while asleep, and smile shut when petted or celebrating.
      this.mood = this.asleep ? 'sleep' : (A?.kind === 'pat' || (st === 'done' && since < 3.5)) ? 'happy' : null;
      this.draw(P, reduced);
    }

    draw(P, reduced) {
      const c = this.c, x = this.x;
      const W = c.clientWidth, H = c.clientHeight; if (!W || !H) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2, this.opt.managed ? Math.sqrt(1024 * 1024 / (W * H)) : 2);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      x._dpr = dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      const o = this.opt, st = this.state;
      const row = st === 'thinking' ? o.rowThinking : st === 'done' ? o.rowDone : st === 'error' ? o.rowError : o.rowIdle;
      const frame = reduced ? 0 : Math.floor(this.t * o.fps) % Math.max(1, o.frames);
      const cell = this.bounds?.[row * o.cols + frame] || { x: 0, y: 0, w: this.src.width, h: this.src.height };
      // The figure stands in the lower part of the canvas; the room above is for jumps, bubbles and sparks.
      const K = this.carry;
      let fw, fh, foot, fx0, fy0;
      if (K) { fw = K.fw; fh = K.fh; fx0 = K.px - fw / 2; fy0 = K.py - K.collar * fh; foot = K.ground; }
      else {
        const boxW = W * .72, boxH = H * .74, k = Math.min(boxW / cell.w, boxH / cell.h);
        const room = W * .2; this.wx = clamp(this.wx, -room, room);
        fw = cell.w * k; fh = cell.h * k; foot = H * .94; fx0 = W / 2 + this.wx - fw / 2; fy0 = foot - fh;
        this.layout = { cx: W / 2 + this.wx, foot, fw, fh, cell };
      }
      const lift = P.jump * H;
      // Shadow: on the ground under a carried companion it shrinks and fades with the height.
      const height = K ? clamp((K.ground - (K.py + (1 - K.collar) * fh)) / (fh * .8), 0, 1) : 0;
      const air = clamp(P.jump * 4 + height, 0, 1), sx0 = K ? K.px : W / 2 + this.wx;
      x.save(); x.globalAlpha = .28 * (1 - air * .6); x.fillStyle = '#000';
      x.beginPath(); x.ellipse(sx0, foot, fw * .36 * (1 - air * .35), fh * .035 * (1 - air * .35), 0, 0, TAU); x.filter = 'blur(3px)'; x.fill(); x.restore();
      // Mesh.
      const neck = .4, pts = [];
      const ox = K ? K.px : W / 2 + this.wx, oy = foot;
      const struggle = K && K.phase === 'held' ? smooth((K.held - .25) / .3) * (1 - clamp(Math.abs(K.angV) / 4, 0, 1)) : 0;
      for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
        const u = i / GX, v = j / GY;
        let px = fx0 + u * fw, py = fy0 + v * fh;
        if (K) {
          // Held by the collar: the body hangs a little longer, the legs trail and kick, everything turns about the collar.
          let dx = px - K.px, dy = py - K.py;
          // Only the feet kick; head and body stay one rigid piece.
          if (v > .78) { const w = (v - .78) / .22; dx += Math.sin(this.t * 13 + u * 2.4) * .035 * fw * w * struggle; }
          const a = K.ang;
          pts.push([K.px + dx * Math.cos(a) - dy * Math.sin(a), K.py + dx * Math.sin(a) + dy * Math.cos(a)]);
          continue;
        }
        // Squash and stretch about the feet.
        px = ox + (px - ox) * P.sx * P.turn; py = oy - (oy - py) * P.sy;
        // The figure moves as one piece: leaning, tilting and looking around rock the whole body on its feet, a few
        // degrees at most. Bending the head separately made the hair slide about (user feedback 2026-11-18).
        const rock = clamp(P.bend * .6 + P.tilt * .3 + P.head * .5, -.06, .06);
        if (rock) { const dx0 = px - ox, dy0 = py - oy; px = ox + dx0 * Math.cos(rock) - dy0 * Math.sin(rock); py = oy + dx0 * Math.sin(rock) + dy0 * Math.cos(rock); }
        py += P.droop * fh * .4 * (1 - v);
        // Whole body: lift and shake.
        px += P.shake * fw; py -= lift;
        pts.push([px, py]);
      }
      const src = (i, j) => [cell.x + i / GX * cell.w, cell.y + j / GY * cell.h];
      const flip = P.turn < 0;
      x.save();
      // All free-standing poses are affine. A single draw avoids 120 clipped
      // full-image draws per frame and gives the pointer the exact painted pose.
      if (!K && this.opt.managed) {
        const [ox, oy] = pts[0], right = pts[GX], bottom = pts[GY * (GX + 1)];
        const a = right[0] - ox, b = right[1] - oy, c0 = bottom[0] - ox, d = bottom[1] - oy;
        this.layout.pose = { a, b, c: c0, d, ox, oy };
        x.imageSmoothingEnabled = !this.opt.pixel;
        x.transform(a, b, c0, d, ox, oy);
        x.drawImage(this.src, cell.x, cell.y, cell.w, cell.h, 0, 0, 1, 1);
      } else for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        const a = pts[j * (GX + 1) + i], b = pts[j * (GX + 1) + i + 1], cc = pts[(j + 1) * (GX + 1) + i], d = pts[(j + 1) * (GX + 1) + i + 1];
        const si = flip ? GX - i : i, si1 = flip ? GX - i - 1 : i + 1;
        tri(x, this.src, src(si, j), src(si1, j), src(si, j + 1), a, b, cc);
        tri(x, this.src, src(si1, j), src(si1, j + 1), src(si, j + 1), b, d, cc);
      }
      x.restore(); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.eyes && this.mood) this.closeEyes(x, pts, cell, !this.opt.managed && flip, fh);
      // Overlays above the head.
      const headX = K ? K.px : W / 2 + this.wx, headY = K ? fy0 : fy0 - lift;
      this.overlays(x, headX, headY, fw, fh, reduced);
    }

    overlays(x, hx, hy, fw, fh, reduced) {
      // Companions usually sit in the right-hand corner, so bubbles open towards the middle of the window.
      const t = this.t, st = this.state, acc = this.opt.accent, s = Math.max(10, fw * .13), side = this.opt.side ?? -1;
      x.save(); x.textAlign = 'center'; x.textBaseline = 'middle';
      if (st === 'thinking' && !this.asleep) {
        const bx = hx + side * fw * .48, by = hy + fh * .02;
        x.fillStyle = 'rgba(255,255,255,.94)'; x.strokeStyle = 'rgba(20,30,45,.18)'; x.lineWidth = 1;
        x.beginPath(); x.ellipse(bx, by, s * 1.55, s * .95, 0, 0, TAU); x.fill(); x.stroke();
        x.beginPath(); x.arc(bx - side * s * 1.1, by + s * 1.05, s * .22, 0, TAU); x.fill();
        x.beginPath(); x.arc(bx - side * s * 1.45, by + s * 1.45, s * .13, 0, TAU); x.fill();
        for (let i = 0; i < 3; i++) { const p = reduced ? 1 : .35 + .65 * bump(((t * 1.4) - i * .18) % 1);
          x.fillStyle = `rgba(40,55,75,${p})`; x.beginPath(); x.arc(bx + (i - 1) * s * .55, by - (reduced ? 0 : bump(((t * 1.4) - i * .18) % 1) * s * .12), s * .16, 0, TAU); x.fill(); }
      }
      if (st === 'error') {
        const p = reduced ? .4 : ((t * .8) % 1);
        x.globalAlpha = 1 - p * .7; x.fillStyle = '#8fd3ff';
        const dx = hx - side * fw * .3, dy = hy + fh * .1 + p * s * 1.4;
        x.beginPath(); x.moveTo(dx, dy - s * .5); x.quadraticCurveTo(dx + s * .38, dy + s * .05, dx, dy + s * .3); x.quadraticCurveTo(dx - s * .38, dy + s * .05, dx, dy - s * .5); x.fill();
        x.globalAlpha = 1; x.fillStyle = '#ffffff'; x.strokeStyle = 'rgba(20,30,45,.55)'; x.lineWidth = Math.max(2, s * .14);
        x.font = `900 ${Math.round(s * 1.5)}px "Microsoft YaHei UI",sans-serif`;
        const qy = hy - s * .3 + (reduced ? 0 : Math.sin(t * 3) * s * .12);
        x.strokeText('?', hx + side * fw * .36, qy); x.fillText('?', hx + side * fw * .36, qy);
      }
      if (this.asleep) {
        x.fillStyle = 'rgba(255,255,255,.9)'; x.strokeStyle = 'rgba(20,30,45,.4)'; x.lineWidth = 2;
        for (let i = 0; i < 3; i++) { const p = ((t * .45) + i / 3) % 1;
          x.globalAlpha = bump(p); x.font = `800 ${Math.round(s * (.7 + p * .6))}px "Microsoft YaHei UI",sans-serif`;
          const zx = hx + side * (fw * .3 + p * s * 1.2) + Math.sin(p * 6) * s * .2, zy = hy - p * s * 2.2;
          x.strokeText('Z', zx, zy); x.fillText('Z', zx, zy); }
        x.globalAlpha = 1;
      }
      // Sparks and hearts.
      this.fx = this.fx.filter(f => t - f.at < 1.1);
      const feetY = this.layout ? this.layout.foot : hy + fh;
      for (const f of this.fx) {
        const p = (t - f.at) / 1.1; if (p < 0) continue;
        if (f.kind === 'spark') {
          const d = easeOut(p) * fw * .75 * f.v, sx = hx + Math.cos(f.a) * d, sy = hy + fh * .35 + Math.sin(f.a) * d * .8 - p * s;
          x.globalAlpha = 1 - p; x.fillStyle = Math.round(f.a * 10) % 3 ? acc : '#fff6c8';
          const rr = s * .28 * f.s * (1 - p * .5);
          x.beginPath(); x.moveTo(sx, sy - rr); x.quadraticCurveTo(sx, sy, sx + rr, sy); x.quadraticCurveTo(sx, sy, sx, sy + rr); x.quadraticCurveTo(sx, sy, sx - rr, sy); x.quadraticCurveTo(sx, sy, sx, sy - rr); x.fill();
        } else if (f.kind === 'emote') {
          // A pop-up mark above the head: grows in quickly, floats a little, then fades.
          const pop = p < .15 ? easeOut(p / .15) * 1.15 : 1 + .15 * (1 - smooth((p - .15) / .2));
          x.globalAlpha = p < .75 ? 1 : 1 - (p - .75) / .25;
          x.font = `900 ${Math.round(s * 1.35 * pop)}px "Microsoft YaHei UI","Segoe UI Symbol",sans-serif`;
          x.lineWidth = Math.max(2, s * .16); x.strokeStyle = 'rgba(20,30,45,.6)'; x.fillStyle = f.text === '!' ? '#ffd463' : '#ffffff';
          const ex = hx + (this.opt.side ?? -1) * fw * .32, ey = hy - s * .4 - easeOut(p) * s * .5;
          x.strokeText(f.text, ex, ey); x.fillText(f.text, ex, ey);
        } else if (f.kind === 'dust') {
          const d = easeOut(p) * fw * .45 * f.v, r2 = s * .32 * f.s * (.6 + p);
          x.globalAlpha = .45 * (1 - p); x.fillStyle = '#e8e2d6';
          x.beginPath(); x.arc(hx + f.dir * d, feetY - easeOut(p) * s * .5, r2, 0, TAU); x.fill();
        } else if (f.kind === 'heart') {
          const hx2 = hx + f.x * fw, hy2 = hy - easeOut(p) * s * 1.6, r2 = s * .38 * (1 + bump(p * 2) * .3);
          x.globalAlpha = 1 - p; x.fillStyle = '#ff6b8f';
          x.beginPath(); x.moveTo(hx2, hy2 + r2 * .9);
          x.bezierCurveTo(hx2 - r2 * 1.6, hy2 - r2 * .2, hx2 - r2 * .6, hy2 - r2 * 1.3, hx2, hy2 - r2 * .45);
          x.bezierCurveTo(hx2 + r2 * .6, hy2 - r2 * 1.3, hx2 + r2 * 1.6, hy2 - r2 * .2, hx2, hy2 + r2 * .9); x.fill();
        }
      }
      x.restore();
    }
  }

  root.MineCodexBuddy = { Buddy, cleanBorder };
})(typeof window !== 'undefined' ? window : globalThis);
