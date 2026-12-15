// MineCodex companion. Both hosts drive this actor with their existing clock.
// Coordinates inside the drawing are in CSS pixels. Input is routed separately.
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const unit = x => clamp(x, 0, 1);
  const smooth = x => { x = unit(x); return x * x * (3 - 2 * x); };
  const easeOut = x => 1 - (1 - unit(x)) ** 3;
  const bump = x => Math.sin(Math.PI * unit(x));
  const windowed = (p, start, end, fade) => smooth((p - start) / fade) * smooth((end - p) / fade);
  const rand = (a, b) => a + Math.random() * (b - a);

  // Exact critically damped spring. A late frame cannot fling the head past
  // the pointer, even during a switch between 30 Hz playback and a drag.
  class Spring {
    value = 0;
    velocity = 0;
    to(goal, speed, dt) {
      const offset = this.value - goal;
      const u = this.velocity + speed * offset;
      const decay = Math.exp(-speed * dt);
      this.value = goal + (offset + u * dt) * decay;
      this.velocity = (this.velocity - speed * u * dt) * decay;
      return this.value;
    }
    reset() { this.value = this.velocity = 0; }
  }

  // Sticker art comes with a white die-cut border. Light, unsaturated pixels joined to the transparent outside are
  // removed, only within a thin band, so white clothing inside the figure stays.
  function cleanBorder(source) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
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


  // Use a common crop for the whole sheet. Re-fitting every animation cell
  // to its own opaque bounds made walking feet slide and cancelled drawn hops.
  function measure(src, cols, rows) {
    const w = src.width, h = src.height, cw = w / cols, ch = h / rows;
    const pixels = src.getContext('2d').getImageData(0, 0, w, h).data;
    let left = w, top = h, right = 0, bottom = 0;
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) {
      const a = alpha[i] = pixels[i * 4 + 3];
      if (a < 40) continue;
      const x = i % w, y = Math.floor(i / w);
      const u = x - Math.floor(x / cw) * cw, v = y - Math.floor(y / ch) * ch;
      left = Math.min(left, u); right = Math.max(right, u + 1);
      top = Math.min(top, v); bottom = Math.max(bottom, v + 1);
    }
    if (right <= left || bottom <= top) return null;
    const cell = { x: left, y: top, w: Math.min(cw, right) - left, h: Math.min(ch, bottom) - top };
    return { alpha, cell, cw, ch };
  }

  // Each gesture has anticipation, contact and recovery, in seconds.
  const duration = { greet: 1.05, highfive: 1.21, poke: .74, hop: .84, pat: 1.42, wink: 1.07,
    listen: 1.75, watch: 2.7, stretch: 1.93, step: 2.55, wake: .83, land: .62, joy: 1.86 };
  const idle = {
    gentle: ['listen','watch','stretch','wink','step','watch','listen','step'],
    quiet: ['listen','step','watch','stretch','listen','watch','step','stretch'],
    lively: ['watch','hop','wink','step','greet','stretch','hop','step'],
  };
  const blankFace = () => ({ smile: 0, shut: 0, wink: 0, winkSide: 1, concern: 0, surprise: 0, sleep: 0 });

  function jump(pose, t, height) {
    const takeOff = bump(t / .22);
    const air = unit((t - .2) / .57);
    const rise = 4 * air * (1 - air);
    const land = bump((t - .77) / .23);
    pose.lift += height * rise;
    pose.squash += .063 * takeOff + .072 * land - .036 * bump(air * 1.65);
    pose.nod += (takeOff - rise + land) * 3;
    pose.kick += rise * .56;
  }

  class Buddy {
    constructor(canvas, source, opt = {}) {
      this.c = canvas;
      this.x = canvas.getContext('2d');
      this.opt = { cols: 1, rows: 1, frames: 1, fps: 8, rowIdle: 0, rowThinking: 0, rowDone: 0,
        rowError: 0, accent: '#84cbf5', ...opt };
      this.t = 0;
      this.last = null;
      this.idleFor = 0;
      this.napUntil = null;
      this.state = 'idle';
      this.stateAt = 0;
      this.breathPhase = 0;
      this.lastInterest = -10;
      this.reduced = false;
      this.gazeX = new Spring();
      this.gazeY = new Spring();
      this.neck = new Spring();
      this.swing = new Spring();
      this.snooze = new Spring();
      this.pickup = new Spring();
      this.pressure = new Spring();
      this.fx = [];
      this.pieces = [];
      this.nextBlink = rand(1.1, 3.1);
      this.nextIdle = rand(2.9, 5.1);
      this.noticed = -20;
      this.lastRub = -10;
      this.rub = 0;
      this.on = false;
      this.side = -1;
      this.roomLeft = this.roomRight = .2;
      this.headroom = .2;
      this.c.style.pointerEvents = 'none';
      if (this.opt.managed) this.prepare(source);
      else {
        const img = this.loader = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (this.disposed) return;
          try { this.prepare(img); } catch { this.failed('无法读取图片'); }
          this.loader = null;
        };
        img.onerror = () => this.failed('图片加载失败');
        img.src = source;
      }
    }

    failed(reason) {
      if (this.disposed) return;
      this.error = reason;
      this.ready = false;
      this.opt.onError?.(reason);
    }

    prepare(img) {
      const { cols, rows, eyes } = this.opt;
      const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
      if (!width || !height) return this.failed('图片尺寸无效');
      if (width * height > 2048 * 2048) return this.failed('图片过大，请缩小后再试');
      this.rig = root.MineCodexArt?.dango(this.c.ownerDocument, this.opt);
      if (this.rig) {
        const [w,h] = this.rig.model.size;
        this.sheet = { cw: 0, ch: 0, cell: { x: 0, y: 0, w, h } };
        this.tempo = this.rig.model.tempo;
        this.ready = true;
        return;
      }
      // Only remove a known sticker's outline. A user's white fur, clothes
      // and antialiased sprite frames are part of the drawing.
      const single = cols === 1 && rows === 1;
      const model = single && root.MineCodexArt?.identify(width,height,eyes);
      if (single && (this.opt.clean ?? !!model)) this.src = cleanBorder(img);
      else {
        const c = this.src = this.c.ownerDocument.createElement('canvas');
        c.width = width; c.height = height;
        c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
      }
      this.sheet = measure(this.src, cols, rows);
      if (!this.sheet) return this.failed('图片没有可见内容');
      if (model) this.rig = root.MineCodexArt.prepare(this.src, model);
      if (this.rig) {
        // Each moving part now owns its alpha. Don't retain another full
        // source surface and alpha plane for the rest of this scene.
        this.src.width = this.src.height = 0;
        this.src = null;
        this.sheet.alpha = null;
      } else if (eyes && cols === 1 && rows === 1) {
        this.hints = root.MineCodexArt?.hints(this.src,eyes);
      }
      this.tempo = this.rig?.model.tempo || 1;
      this.ready = true;
    }

    interactive(on) { this.on = on; }
    dispose() {
      this.disposed = true;
      this.on = this.ready = false;
      this.controls?.dispose();
      root.clearTimeout(this.relax);
      if (this.loader) this.loader.onload = this.loader.onerror = null;
      this.opt.onError = null;
      for (const part of this.rig?.parts || []) {
        part.canvas.width = part.canvas.height = 0;
      }
      this.rig = this.sheet = this.layout = null;
      this.fx.length = this.pieces.length = 0;
      if (this.src) this.src.width = this.src.height = 0;
      this.c.width = this.c.height = 0;
    }

    // Canvas corners move with the author’s animated layer. Reconstruct the
    // two transformed axes around the rect's centre (translation and transform
    // origins cancel). Only do style reads when a pointer is inside the rect.
    canvasAxes() {
      const canvas = this.c, w = canvas.clientWidth, h = canvas.clientHeight;
      let a = 1, b = 0, c = 0, d = 1;
      for (let n = canvas.parentElement; n; n = n.parentElement) {
        const transform = root.getComputedStyle(n).transform;
        if (transform !== 'none') {
          const m = new DOMMatrixReadOnly(transform);
          [a,b,c,d] = [m.a*a+m.c*b, m.b*a+m.d*b, m.a*c+m.c*d, m.b*c+m.d*d];
        }
        if (n.matches('.ly,[data-minecodex-layer]')) break;
      }
      const det = a*d - b*c;
      if (!det || !w || !h) return null;
      return { a,b,c,d,det,w,h, spanX:Math.abs(a) * w + Math.abs(c) * h, spanY:Math.abs(b) * w + Math.abs(d) * h };
    }
    canvasPoint(px, py, r) {
      const axes = this.canvasAxes();
      if (!axes) return null;
      const { a,b,c,d,det,w,h,spanX,spanY } = axes;
      const u = ((px - r.left) / r.width - .5) * spanX;
      const v = ((py - r.top) / r.height - .5) * spanY;
      return [(.5 + (u*d - v*c) / det / w) * this.c.width, (.5 + (v*a - u*b) / det / h) * this.c.height];
    }

    // Project a moving wrist back through the same layer rotation and scale.
    // Called only when a ball is in reach. Unknown sprite sheets use the
    // outside of the visible frame as a soft contact point.
    handPoint(side) {
      const r = this.c.getBoundingClientRect();
      const axes = this.canvasAxes();
      if (!axes || !r.width || !r.height) return null;
      const { a,b,c,d,w,h,spanX,spanY } = axes;
      const { fw,fh,cx,top } = this.layout;
      const hand = this.grip || { x:cx + side*fw*.36, y:top + fh*.68, side };
      const x = hand.x - w*.5, y = hand.y - h*.5;
      return {
        x:r.left + r.width * (.5 + (a*x + c*y) / spanX),
        y:r.top + r.height * (.5 + (b*x + d*y) / spanY),
        side:hand.side,
      };
    }

    // Invert the actual transform for each painted part. A shadow, spark,
    // transparent corner or gap inside a drawing can never consume a click.
    partAt(px, py, editing = false) {
      if ((!this.on && !editing) || !this.ready || !this.c.isConnected || !this.layout) return null;
      const r = this.c.getBoundingClientRect();
      if (!r.width || !r.height || px < r.left || px >= r.right || py < r.top || py >= r.bottom) return null;
      const point = this.canvasPoint(px,py,r);
      if (!point) return null;
      const [x,y] = point;
      for (let i = this.pieces.length - 1; i >= 0; i--) {
        const { a, b, c, d, e, f, alpha, width, left, top, right, bottom, name } = this.pieces[i];
        const det = a * d - b * c;
        if (!det) continue;
        const u = ((x - e) * d - (y - f) * c) / det;
        const v = ((y - f) * a - (x - e) * b) / det;
        if (u < left || v < top || u >= right || v >= bottom || alpha[Math.floor(v) * width + Math.floor(u)] < 40) continue;
        if (name === 'sprite') {
          const height = (v-top)/(bottom-top);
          return height < .58 ? 'head' : height > .87 ? 'foot' : 'body';
        }
        if (name === 'head' && this.rig?.model.key === 'slime' && v > (bottom-top)*.72) return 'body';
        return name;
      }
      return null;
    }
    hit(x, y) { return !!this.partAt(x, y); }

    point(x, y) {
      if (x == null) { this.pointer = null; this.near = false; return; }
      if (!this.pointer || this.pointer[0] !== x || this.pointer[1] !== y) this.lastInterest = this.t;
      this.pointer = [x, y];
    }
    sense(e, part, covered = false) {
      if (!this.on || !this.layout || this.reduced || this.held || this.choosing) return;
      const { clientX: x, clientY: y } = e, prev = this.pointer;
      this.point(x, y);
      const { fw, fh, cx, foot } = this.layout;
      const r = this.c.getBoundingClientRect();
      const near = Math.hypot(x - r.left - cx, y - r.top - foot + fh * .56) < Math.max(fw, fh) * 1.14;
      if (covered || this.controls?.follow) { this.rub = 0; return; }
      if (near && !this.near && this.asleep && this.napUntil !== null && this.t - this.napAt > 1) {
        this.play('wake',x < r.left + cx ? -1 : 1);
        this.noticed = this.t;
      }
      if (near && !this.asleep) {
        this.idleFor = 0;
        if (!part && !this.near && this.t - this.noticed > 13 && this.state === 'idle' && !this.action) {
          this.noticed = this.t;
          this.play('greet', x < r.left + cx ? -1 : 1);
        }
      }
      this.near = near;
      if (part !== 'head' || !prev) { this.rub = 0; return; }
      if (this.t - this.lastRub > .53) this.rub = 0;
      this.lastRub = this.t;
      this.rub += Math.min(.22, Math.hypot(x - prev[0], (y - prev[1]) * .55) / Math.max(32, fw));
      if (this.rub > .74 && this.action?.kind !== 'pat') {
        this.rub = 0;
        this.play('pat');
      }
    }
    setState(next) {
      if (next === this.state) return;
      this.state = next;
      this.stateAt = this.t;
      this.napUntil = null;
      this.asleep = false;
      this.idleFor = 0;
      this.action = null;
      this.fx.length = 0;
      if (next === 'done' && !this.reduced) this.play('joy');
    }

    play(kind, dir = this.pointer && this.pointer[0] < this.c.getBoundingClientRect().left + this.c.clientWidth / 2 ? -1 : 1) {
      if (!this.ready || this.disposed) return;
      root.clearTimeout(this.relax);
      this.idleFor = 0;
      this.napUntil = null;
      if (kind === 'sleep') {
        this.asleep = true;
        this.action = null;
        this.fx.length = 0;
        return;
      }
      if (this.asleep && kind !== 'joy' && kind !== 'pat') kind = 'wake';
      this.asleep = false;
      if (!Object.hasOwn(duration, kind)) return;
      this.action = { kind, at: this.t, duration: duration[kind] / this.tempo, dir };
      this.nextIdle = this.t + this.action.duration + rand(4.4, 8.5);
      if (this.reduced) {
        this.relax = root.setTimeout(() => {
          this.action = null;
          this.controls?.repaint();
        },850);
        return;
      }
      if (kind === 'pat') this.emit('heart', 3);
      if (kind === 'wink' || kind === 'poke') this.emit('heart', 1);
      if (kind === 'joy') this.emit('motif', 10);
      if (kind === 'hop') this.emit('motif', 4);
      if (kind === 'highfive') this.emit('touch', 3);
      if (kind === 'wake') this.emit('spark', 2);
      if (kind === 'land') this.emit('dust', 6);
    }
    poke(part) {
      this.play(({ head:'wink', foot:'hop', hand:'highfive' })[part] || 'poke');
    }
    hold(active) {
      this.action = null;
      this.held = active;
      this.napUntil = null;
      this.idleFor = 0;
      this.asleep = false;
      this.push = 0;
      if (active) this.heldAt = this.t;
      this.fx.length = 0;
      if (!active && !this.reduced) this.play('land');
    }
    emit(kind, n) {
      // Bounded even during repeated taps, and independent of frame rate.
      const phase = rand(-.22, .22);
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        this.fx.push({ kind, at: this.t + (kind === 'heart' ? i * .18 : i * .02),
          dir: this.action?.dir || this.side, a: phase + TAU * i / n, s: rand(.78,1.19), side, drift: rand(.3,.9) });
      }
      if (this.fx.length > 22) this.fx.splice(0, this.fx.length - 22);
    }
    blink(t) {
      const u = t - this.nextBlink;
      if (u < 0) return 0;
      if (u > .255) {
        this.nextBlink = t + (this.doubleBlink ? .105 : rand(2.35, 5.35));
        this.doubleBlink = !this.doubleBlink && Math.random() < .13;
        return 0;
      }
      return smooth(u / .077) * smooth((.255 - u) / .128);
    }

    tick(now, { state = 'idle', reduced = false } = {}) {
      if (!this.ready) return;
      const dt = this.last === null || reduced || this.reduced ? 0 : clamp((now - this.last) / 1000, 0, .075);
      this.last = now;
      if (this.reduced !== reduced) {
        this.reduced = reduced;
        this.napUntil = null;
        this.controls?.dismiss(false);
        this.action = null;
        this.asleep = false;
        this.fx.length = 0;
        this.idleFor = 0;
        for (const spring of [this.gazeX,this.gazeY,this.neck,this.snooze,this.swing,this.pickup,this.pressure]) spring.reset();
      }
      this.t += dt;
      this.setState(state);
      this.controls?.advance(dt);
      if (reduced) {
        // The editor keeps a common clock even for a still thumbnail.
        // Paint once per change instead of rasterising the same frame.
        const key = [state,this.action?.kind,this.asleep,this.c.clientWidth,this.c.clientHeight,root.devicePixelRatio].join('/');
        if (this.lastStill === key) return;
        this.lastStill = key;
      } else this.lastStill = null;
      const t = this.t;
      if (this.action && t - this.action.at >= this.action.duration) this.action = null;
      const free = state === 'idle' && !this.held && !this.pressing && !this.controls?.follow && !this.choosing && !this.action;
      if (free && !reduced && this.asleep && this.napUntil !== null && t >= this.napUntil) {
        // A brief, self-chosen nap ends with a slow stretch. Explicit sleep
        // stays quiet until a deliberate interaction or work-state change.
        this.asleep = false;
        this.play('stretch',this.side);
      } else if (free && !reduced && !this.asleep) {
        this.idleFor += dt;
        if (this.idleFor > 35) {
          this.play('sleep');
          this.napAt = t;
          this.napUntil = t + rand(25,42) / this.tempo;
        } else if (t > this.nextIdle) {
          const list = this.tempo > 1.07 ? idle.lively : this.tempo < .95 ? idle.quiet : idle.gentle;
          let i = Math.floor(Math.random() * list.length);
          if (list[i] === this.idleKind) i = (i + 1) % list.length;
          this.idleKind = list[i];
          const quiet = this.idleFor;
          const dir = this.roomRight < .2 || this.roomLeft < .2 ? this.side : Math.random() < .5 ? -1 : 1;
          this.play(this.idleKind, dir);
          this.idleFor = quiet;
        }
      }
      const pose = this.pose(dt);
      this.draw(pose);
      this.controls?.follow?.afterDraw?.();
    }

    pose(dt) {
      const t = this.t, state = this.state, since = t - this.stateAt;
      const P = { ...blankFace(), lookX: 0, lookY: 0, tilt: 0, nod: 0, rock: 0, lift: 0,
        squash: 0, step: 0, kick: 0, stride: 0, sway: 0, wave: 0, waveSide: 1 };
      if (this.reduced) {
        if (state === 'done' || this.action) P.smile = P.shut = 1;
        if (state === 'error') P.concern = 1;
        if (this.asleep) P.sleep = P.shut = 1;
        return P;
      }
      const time = t * this.tempo;
      const sleep = P.sleep = this.snooze.to(this.asleep ? 1 : 0, 7.5, dt);
      const picked = this.pickup.to(this.held ? 1 : 0, 21, dt);
      // Integrate frequency. Multiplying the full uptime by a changing
      // frequency would cause rapid tremors when falling asleep hours later.
      this.breathPhase = (this.breathPhase + dt * this.tempo * (2.08 - sleep * .87)) % TAU;
      const breath = Math.sin(this.breathPhase) * .011;
      P.squash = -breath + sleep * .045;
      P.nod = -breath * 165 + sleep * 6;
      P.rock = Math.sin(time * 1.29) * .009;
      P.shut = Math.max(sleep, this.blink(t));
      let tx = Math.sin(time * .61) * .18, ty = .02;
      const target = this.target || (t-this.lastInterest < 4.5 || this.near ? this.pointer : null);
      if (target && !this.asleep) {
        const r = this.c.getBoundingClientRect();
        tx = clamp((target[0] - r.left - r.width / 2) / Math.max(45, r.width * .66), -1, 1);
        ty = clamp((target[1] - r.top - r.height * .59) / Math.max(60, r.height * .75), -1, 1);
      }
      if (state === 'thinking') {
        const glance = smooth(Math.sin(time * 2.45) * 1.6 + .5);
        tx = this.side * (.28 + .42 * glance);
        ty = -.48 + .64 * glance;
        P.nod += 3 * Math.sin(time * 4.2);
        P.tilt += .045 * Math.sin(time * 2.15);
      } else if (state === 'error') {
        P.concern = smooth(since / .32);
        P.rock += Math.sin(since * 29) * .045 * (1 - smooth(since / .64));
        P.nod += P.concern * 5;
        P.squash += P.concern * .034;
        P.tilt -= P.concern * .052;
        ty = .76; tx *= .24;
      } else if (state === 'done') {
        P.smile = .38 * smooth(since / .35);
      }
      const A = this.action;
      if (A) {
        const p = unit((t - A.at) / A.duration), dir = A.dir;
        const env = windowed(p, 0, 1, .21);
        switch (A.kind) {
          case 'poke':
          case 'hop':
          case 'wake':
            jump(P, p, A.kind === 'hop' ? .143 : .092);
            P.rock += dir * .055 * Math.sin(p * TAU) * env;
            if (A.kind === 'wake') P.surprise = env;
            else { P.smile = env; P.shut = Math.max(P.shut, windowed(p,.16,.79,.13)); }
            break;
          case 'joy':
            jump(P, p / .53, .15);
            jump(P, (p - .53) / .34, .068);
            P.tilt += Math.sin(p * TAU) * env * .076;
            P.smile = Math.max(P.smile, env);
            P.shut = Math.max(P.shut, windowed(p, .1, .91, .13));
            break;
          case 'wink':
            P.wink = windowed(p,.04,.79,.17);
            P.winkSide = dir > 0 ? 1 : 0;
            P.tilt += dir * env * .085;
            P.rock += dir * bump(p) * .037;
            P.smile = .85 * env;
            P.squash += .047 * bump(p * 3) - .032 * bump((p - .29) * 2);
            break;
          case 'pat':
            P.smile = env;
            P.shut = Math.max(P.shut, env);
            P.tilt += dir * .073 * Math.sin(p * TAU * 1.1) * env;
            P.nod += 4 * Math.sin(p * TAU * 2.5) * env;
            P.squash += env * (.021 + .036 * Math.sin(p * TAU * 2.5));
            break;
          case 'step':
            P.stride = dir * .198 * bump(p) ** 2;
            P.step = Math.sin(TAU * p * 3) * env;
            P.lift += .036 * Math.abs(P.step);
            P.rock += .05 * P.step;
            tx = dir * Math.cos(p * Math.PI);
            break;
          case 'stretch':
            P.squash -= .042 * bump(p * 1.24) - .04 * bump((p - .7) * 3.33);
            P.nod -= 4 * bump(p);
            P.shut = Math.max(P.shut, windowed(p, .16, .78, .23));
            P.surprise = windowed(p,.22,.77,.24) * .87;
            break;
          case 'watch': {
            // Follow one little motif with the eyes first, then the head.
            const angle = p * TAU * 1.14;
            P.visitor = { dx:dir * (.45 - .22 * Math.sin(angle)), dy:.08 + .105 * Math.cos(angle), alpha:env };
            tx = dir * env * (.77 - .27 * Math.sin(angle));
            ty = -env * (.71 - .17 * Math.cos(angle));
            P.tilt += dir * .038 * env * Math.cos(angle-.55);
            P.smile = .47 * windowed(p,.41,1,.24);
            P.waveSide = dir;
            P.wave = .62 * windowed(p,.45,.91,.17);
            break;
          }
          case 'highfive':
            P.waveSide = dir;
            P.wave = env * (1.3 + .44 * Math.sin(p * TAU * 2.6));
            P.smile = env;
            P.shut = Math.max(P.shut,windowed(p,.23,.67,.14));
            P.tilt += dir * .073 * env;
            P.rock -= dir * .058 * bump(p);
            P.lift += .045 * bump((p-.1)*1.42);
            break;
          case 'greet':
          case 'listen':
            P.waveSide = dir;
            P.tilt += dir * .067 * bump(p);
            P.nod -= 3 * bump(p);
            if (A.kind === 'listen') tx = dir * Math.sin(p * TAU);
            else P.wave = env * (1.34 + .36 * Math.sin(p * TAU * 2));
            break;
          case 'land':
            P.squash += .093 * bump(p * 2.85) - .028 * bump((p - .33) * 2.3);
            P.shut = Math.max(P.shut, windowed(p,0,.49,.12));
            P.smile = .64 * env;
            break;
        }
      }
      const pressure = this.pressure.to(this.pressing && !this.held ? 1 : 0,33,dt);
      P.squash += .048 * pressure;
      P.nod += 4 * pressure;
      if (this.travel) {
        const beat = Math.sin(t * 15);
        P.step = beat * this.travel;
        P.lift += .073 * Math.abs(P.step);
        P.rock += .074 * P.step;
        P.smile = Math.max(P.smile, this.travel * .84);
        if (!this.target) ty = -.7;
      }
      const game = this.controls?.follow;
      if (game?.toy) {
        const grasp = P.grasp = game.grasp;
        P.waveSide = game.dir;
        P.wave = .77 * grasp;
        P.smile = Math.max(P.smile,grasp * .72);
        if (!game.caught) P.shut *= .1;
        else { tx = this.side * .51; ty = .07; }
      }
      if (picked > .001) {
        this.push *= Math.exp(-dt * 7);
        const sway = this.swing.to(this.push, 18, dt);
        P.sway = sway * .25 * picked;
        P.kick = picked * (.7 + Math.sin((t - this.heldAt) * 16) * .43);
        P.step = Math.sin(t * 13) * picked;
        P.surprise = picked * (1 - smooth((t - this.heldAt - .46) / .33));
        P.smile = picked * .61 * smooth((t - this.heldAt - .64) / .25);
        P.tilt -= sway * .078;
        P.lift += .06 * picked;
        P.squash -= .042 * picked;
      }
      P.lookX = this.gazeX.to(tx, 15, dt);
      P.lookY = this.gazeY.to(ty, 14, dt);
      P.tilt += this.neck.to(.045 * P.lookX + .079 * sleep, 7.5, dt);
      P.rock += (.031 * P.lookX + .048 * sleep) * (1 - picked);
      P.nod += P.lookY * 4;
      if (!this.rig) P.rock += P.tilt * .73;
      return P;
    }

    draw(P) {
      const x = this.x, canvas = this.c;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(this.opt.pixel ? 1 : Math.max(1.5, root.devicePixelRatio || 1), 2,
        Math.sqrt(1024 * 1024 / (w * h)));
      const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw; canvas.height = ph;
      }
      x.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      x.clearRect(0, 0, w, h);
      x.imageSmoothingEnabled = !this.opt.pixel;
      x.imageSmoothingQuality = 'medium';
      const o = this.opt, { cell, cw, ch } = this.sheet;
      const row = this.state === 'thinking' ? o.rowThinking : this.state === 'done' ? o.rowDone :
        this.state === 'error' ? o.rowError : o.rowIdle;
      const frame = this.reduced ? 0 : Math.floor(this.t * o.fps) % o.frames;
      const ax = frame * cw + cell.x, ay = row * ch + cell.y;
      const k = Math.min(.637 * w / cell.w, .689 * h / cell.h);
      const fw = cell.w * k, fh = cell.h * k;
      const foot = h * .936;
      const cx = w * .5 + fw * clamp(P.stride, -this.roomLeft, this.roomRight);
      const lift = Math.min(P.lift, this.headroom) * fh;
      const top = foot - lift - fh * (1 - P.squash);
      this.layout = { fw, fh, cx, foot, top };
      this.pieces.length = 0;
      this.grip = null;
      // A soft oval planted at the landing point. A radial gradient avoids
      // applying a blur filter to the whole drawing every frame.
      const air = unit(P.lift * 6);
      x.save();
      x.translate(cx, foot);
      x.scale(fw * (.52 - .16 * air), fh * (.066 - .022 * air));
      const shadow = x.createRadialGradient(0,0,0,0,0,1);
      shadow.addColorStop(0,'#13132282');
      shadow.addColorStop(.56,'#17132746');
      shadow.addColorStop(1,'#18152500');
      x.globalAlpha = .85 - .54 * air;
      x.fillStyle = shadow;
      x.fillRect(-1,-1,2,2);
      x.restore();

      const savePart = (name, alpha, width, left, top, right, bottom) => {
        const { a,b,c,d,e,f } = x.getTransform();
        this.pieces.push({ a,b,c,d,e,f,alpha,width,left,top,right,bottom,name });
      };
      x.save();
      x.translate(cx,foot - lift);
      // Body leans on its feet. When picked up it swings about the collar.
      x.rotate(P.rock);
      x.translate(0,-fh * .58);
      x.rotate(P.sway);
      x.translate(0,fh * .58);
      x.scale(1 + P.squash * .62, 1 - P.squash);
      if (o.face && !this.rig && !this.reduced) {
        if (Math.abs(P.lookX) > .19) this.facingLeft = P.lookX < 0;
        if (this.facingLeft) x.scale(-1,1);
      }
      x.scale(k,k);
      x.translate(-ax - cell.w * .5, -ay - cell.h);
      if (this.rig) {
        root.MineCodexArt.draw(x, this.rig, P, (part, name, side, u, v) => {
          const { canvas, left, top, alpha } = part;
          x.drawImage(canvas,left,top);
          x.save(); x.translate(left,top);
          savePart(name,alpha,canvas.width,0,0,canvas.width,canvas.height);
          if (name === 'hand' && (!this.grip || side === P.waveSide)) {
            const m = this.pieces[this.pieces.length - 1];
            this.grip = {
              x:(m.a*(u-left) + m.c*(v-top) + m.e) * w/pw,
              y:(m.b*(u-left) + m.d*(v-top) + m.f) * h/ph,
              side,
            };
          }
          x.restore();
        });
      } else {
        x.drawImage(this.src,ax,ay,cell.w,cell.h,ax,ay,cell.w,cell.h);
        if (this.hints) root.MineCodexArt.expression(x,this.src,this.hints,P);
        savePart('sprite',this.sheet.alpha,this.src.width,ax,ay,ax+cell.w,ay+cell.h);
      }
      x.restore();
      this.effects(x, cx + fh * (P.rock + P.tilt * .57), top, fw, fh, foot, P.visitor);
    }

    effects(x, hx, hy, fw, fh, foot, visitor) {
      const t = this.t, s = Math.max(6, Math.min(fw,fh) * .127);
      const side = this.side, red = this.reduced, mood = this.state;
      const accent = this.opt.accent;
      const motif = this.rig?.model.motif || 'spark';
      if (!this.held && (mood === 'thinking' || mood === 'error')) {
        x.save();
        const error = mood === 'error';
        x.translate(hx + side * fw * .445, Math.max(s * 1.18,hy + s * .06) + (red ? 0 : Math.sin(t * 3) * s * .09));
        x.scale(s,s);
        x.fillStyle = '#fffffff5';
        x.strokeStyle = '#26223748';
        x.lineWidth = .065;
        x.beginPath();
        x.roundRect(error ? -.91 : -1.41,-.84,error ? 1.82 : 2.82,1.68,.8);
        x.fill(); x.stroke();
        x.fillStyle = '#fffcf7';
        dot(x,-side * .69,1,.19);
        dot(x,-side * 1.08,1.31,.105);
        if (error) {
          x.fillStyle = '#b6443b';
          x.beginPath(); x.roundRect(-.098,-.53,.196,.68,.09); x.fill();
          dot(x,0,.406,.118);
        } else {
          x.fillStyle = '#423d56';
          for (let i=0;i<3;i++) {
            const q = red ? .6 : (Math.sin(t * 6 - i * 1.28) + 1) * .5;
            x.globalAlpha = .45 + q * .55;
            dot(x,(i-1) * .59,.13 - .25 * q,.144 + .034 * q);
          }
        }
        x.restore();
      }
      if (red) return;
      if (this.asleep) {
        x.save();
        x.strokeStyle = '#fff'; x.lineJoin = x.lineCap = 'round';
        x.shadowColor = '#31283c88'; x.shadowBlur = 2;
        for (let i=0;i<2;i++) {
          const p = (t * .46 + i * .5) % 1;
          x.save();
          x.translate(hx + side * (fw * .29 + s * p * 1.63),hy + s * (.43 - p * 1.83));
          x.scale(s * (.53 + p * .52),s * (.53 + p * .52));
          x.rotate(.19 * side);
          x.lineWidth = .21; x.globalAlpha = bump(p);
          x.beginPath(); x.moveTo(-.38,-.4); x.lineTo(.38,-.4);
          x.lineTo(-.38,.4); x.lineTo(.38,.4); x.stroke();
          x.restore();
        }
        x.restore();
      }
      if (visitor) {
        x.save();
        x.globalAlpha = visitor.alpha;
        ornament(x,hx + visitor.dx * fw,hy + visitor.dy * fh,s * .73,motif,accent,t * 5);
        x.restore();
      }
      if (this.travel && !this.controls?.follow?.toy) {
        const tx = hx + this.side * fw * (.48 + .07 * Math.sin(t * 5));
        const ty = hy + fh * (.19 + .1 * Math.sin(t * 4));
        x.save(); x.globalAlpha = Math.min(1, this.travel * 2);
        ornament(x,tx,ty,s * .79,motif,accent,t * 6.5);
        x.restore();
      }
      if (!this.fx.length) return;
      this.fx = this.fx.filter(f => t - f.at < (f.kind === 'dust' ? .49 : 1.07));
      for (const f of this.fx) {
        const p = (t - f.at) / (f.kind === 'dust' ? .49 : 1.07);
        if (p < 0) continue;
        x.save();
        x.globalAlpha = windowed(p,0,1,.18) * (1 - .64 * p);
        if (f.kind === 'dust') {
          x.fillStyle = '#fff5de';
          dot(x,hx + f.side * fw * (.17 + easeOut(p) * .44 * f.drift),foot - s * (.26 + .24 * bump(p)),s * .125 * f.s);
        } else if (f.kind === 'touch') {
          const r = easeOut(p*1.54) * s * 1.21;
          x.globalAlpha *= 1 - smooth((p-.43)/.27);
          const gx = this.grip?.x ?? hx + f.dir * fw * .43;
          const gy = this.grip?.y ?? hy + fh * .656;
          ornament(x,gx + Math.cos(f.a)*r,gy + Math.sin(f.a)*r - p*s,s*.42*f.s,'spark','#ffda65',f.a+p);
        } else if (f.kind === 'heart') {
          ornament(x,hx + f.side * fw * (.24 + .14 * f.drift) + Math.sin(p * 6) * s * .31,
            hy + s * (.57 - easeOut(p) * 1.62),s * .56 * f.s * (.57 + .47 * bump(p * 1.4)),'hearts','#ff6d91',p);
        } else {
          const a = f.a + p * .56;
          const radius = .43 + easeOut(p) * .214;
          const tx = hx + Math.cos(a) * fw * radius;
          const ty = hy + (.39 - p * .1 + Math.sin(a) * radius * .89) * fh;
          // Keep particles outside the face even as the head turns.
          if (Math.abs(tx - hx) < fw * .35 && ty > hy + fh * .3 && ty < hy + fh * .73) {
            x.globalAlpha *= smooth((Math.abs(tx - hx) / fw - .18) / .17);
          }
          ornament(x,tx,ty,s * .37 * f.s,f.kind === 'motif' ? motif : 'spark',accent,t * 5 + f.a);
        }
        x.restore();
      }
    }
  }

  function dot(x,cx,cy,r) {
    x.beginPath(); x.arc(cx,cy,r,0,TAU); x.fill();
  }
  // Individually drawn accents for the existing nine companions. No font
  // glyphs, image sprites, remote resources or per-particle DOM nodes.
  function ornament(x,px,py,r,kind,accent,phase) {
    x.save();
    x.translate(px,py); x.scale(r,r);
    x.rotate(.27 * Math.sin(phase));
    x.strokeStyle = '#fffdf5'; x.fillStyle = accent;
    x.lineWidth = .13; x.lineJoin = x.lineCap = 'round';
    switch (kind) {
      case 'petal':
        x.rotate(phase * .4);
        x.fillStyle = '#fff0e4';
        x.strokeStyle = '#dc6788';
        x.lineWidth = .1;
        for (let i=0; i<5; i++) {
          x.rotate(TAU / 5);
          dot(x,0,-.65,.44); x.stroke();
        }
        x.fillStyle = '#ffbf40'; dot(x,0,0,.45);
        break;
      case 'wings':
        x.scale(.68 + .32 * Math.sin(phase * 2),1);
        for (const dir of [-1,1]) {
          x.save(); x.scale(dir,1);
          x.beginPath(); x.moveTo(0,.15);
          x.bezierCurveTo(.09,-1.23,1.56,-1.52,1.04,-.34);
          x.quadraticCurveTo(.95,-.02,.43,.14);
          x.bezierCurveTo(1.19,.26,.6,1.27,0,.39);
          x.fillStyle = '#c7adff'; x.fill(); x.stroke(); x.restore();
        }
        x.fillStyle = '#fffaf4'; dot(x,0,0,.22);
        break;
      case 'hearts':
        x.beginPath(); x.moveTo(0,.94);
        x.bezierCurveTo(-1.92,-.36,-.68,-1.5,0,-.55);
        x.bezierCurveTo(.68,-1.5,1.92,-.36,0,.94);
        x.fillStyle = '#ff7194'; x.fill(); x.stroke();
        x.fillStyle = '#fff8ec'; dot(x,-.48,-.43,.14);
        break;
      case 'water':
      case 'mist':
      case 'orbit':
        x.fillStyle = kind === 'water' ? '#86c8fbaa' : '#92e7d896';
        dot(x,0,0,.81); x.stroke(); x.fillStyle = '#fff'; dot(x,-.32,-.31,.18);
        if (kind === 'orbit') {
          x.beginPath(); x.ellipse(0,0,1.36,.36,-.57,0,TAU); x.stroke();
        }
        break;
      case 'gust':
        x.rotate(phase);
        x.beginPath(); x.moveTo(-.58,.86); x.quadraticCurveTo(-.9,-.6,.7,-.99);
        x.quadraticCurveTo(.98,.71,-.58,.86); x.fillStyle = '#aee8b8'; x.fill(); x.stroke();
        break;
      case 'embers':
        x.beginPath(); x.moveTo(-.1,-1.35); x.bezierCurveTo(.04,-.2,-1.32,.07,-.4,.74);
        x.bezierCurveTo(.34,1.26,1.51,.16,-.1,-1.35); x.fillStyle = '#ff9941'; x.fill(); x.stroke();
        x.fillStyle = '#fffbc2'; dot(x,0,.39,.34);
        break;
      case 'gems':
      case 'stone':
        x.beginPath(); x.moveTo(0,-1.15); x.lineTo(.84,-.18); x.lineTo(0,1.07);
        x.lineTo(-.84,-.18); x.closePath(); x.fill(); x.stroke();
        x.beginPath(); x.moveTo(-.76,-.18); x.lineTo(.76,-.18); x.stroke();
        break;
      default:
        x.beginPath(); x.moveTo(0,-1.15); x.quadraticCurveTo(.09,-.18,1,0);
        x.quadraticCurveTo(.08,.13,0,1.15); x.quadraticCurveTo(-.09,.17,-1,0);
        x.quadraticCurveTo(-.1,-.19,0,-1.15); x.fill(); x.stroke();
    }
    x.restore();
  }
  root.MineCodexBuddy = { Buddy, cleanBorder };
})(typeof window !== 'undefined' ? window : globalThis);
