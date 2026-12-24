// Shared by the isolated renderer and the full editor preview. Leave the
// canvas transparent to native input; only painted pixels claim a gesture.
(function (root) {
  'use strict';
  const routes = new WeakMap();
  const clamp = (v, a, b) => Math.max(a, Math.min(Math.max(a,b), v));
  const interactive = [
    'button','a','input','select','textarea','summary','[contenteditable]','[role="button"]','[draggable="true"]',
    '[role="menu"]','[role="menuitem"]','[role="dialog"]','[role="link"]','[role="listbox"]',
    '[role="textbox"]','[role="checkbox"]','[role="slider"]','[role="option"]','[data-minecodex-todo]','.tdc',
    '[data-app-shell-titlebar]','[data-app-shell-header-edge-scroll]','[data-composer-surface-variant]',
    '.composer-surface-chrome','[class*="_ComposerLayoutRoot_"]','.stage .comp',
  ].join(',');
  const modified = e => e.altKey || e.ctrlKey || e.shiftKey || e.metaKey;
  function claim(e) { e.preventDefault(); e.stopImmediatePropagation(); }

  // One arbiter per document: overlapping characters cannot both respond,
  // and no event listener is left on Codex when the last one is removed.
  function route(doc) {
    const view = doc.defaultView;
    const abort = new view.AbortController();
    const { signal } = abort;
    const actors = new Set();
    let press, hover, cancelled, pendingClick, doubleClick, oldCursor, cursor;
    function setCursor(value) {
      if (cursor === value) return;
      const style = doc.documentElement.style;
      if (value && !cursor) oldCursor = style.cursor;
      if (value || style.cursor === cursor) style.cursor = value || oldCursor || '';
      cursor = value;
    }
    function pick(e) {
      if (doc.hidden || modified(e) || e.defaultPrevented || e.target?.closest?.(interactive)) return;
      let front;
      for (const ctl of actors) {
        const part = ctl.buddy.partAt(e.clientX, e.clientY);
        if (!part || ctl.anchor.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) continue;
        if (!front || front.ctl.anchor.compareDocumentPosition(ctl.anchor) & 4) front = { ctl, part };
      }
      return front;
    }
    function over(ctl) {
      if (hover === ctl) return;
      hover?.anchor.removeAttribute('data-hover');
      hover = ctl;
      hover?.anchor.setAttribute('data-hover', '');
      setCursor(ctl ? (ctl.fixed ? 'pointer' : 'grab') : '');
    }
    function clearHover() {
      over(null);
      for (const ctl of actors) ctl.buddy.point(null);
    }
    function dismissOutside(e) {
      for (const ctl of actors) if (ctl.menu && !ctl.menu.contains(e.target)) ctl.dismiss(false);
    }
    // The page under this transparent overlay may scroll. Only reserve
    // a single-finger pan that started on an opaque, draggable character.
    // Off the art there is no blocking touch listener on the page.
    function touchPan(e) {
      if (press?.touch && e.touches.length === 1 && e.cancelable) e.preventDefault();
    }
    function down(e) {
      dismissOutside(e);
      if (!press && e.isPrimary) cancelled = null;
      if (press || e.button !== 0 || !e.isPrimary || doc.getSelection()?.isCollapsed === false) return;
      pendingClick = null;
      const hit = pick(e);
      if (!hit || !hit.ctl.measure()) return;
      const { ctl, part } = hit;
      claim(e);
      over(ctl);
      press = { ctl, part, id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX,
        lastTime: e.timeStamp, origin: ctl.current, following: !!ctl.follow, dragged: false, hugged: false };
      if (e.pointerType === 'touch' && !ctl.fixed) {
        press.touch = e.target;
        press.touch.addEventListener('touchmove',touchPan,{ capture:true, passive:false, signal });
      }
      ctl.stopFollowing(false);
      ctl.buddy.point(e.clientX,e.clientY);
      ctl.buddy.pressing = true;
      // Pointer capture also works when pointer-events is none. The document
      // listeners still handle cancellation on a window blur or detached node.
      try { ctl.anchor.setPointerCapture(e.pointerId); } catch {}
      press.timer = view.setTimeout(() => {
        if (press?.ctl !== ctl || press.dragged) return;
        press.hugged = true;
        ctl.tap = null;
        ctl.respond('pat');
      }, 480);
    }
    function drag(e) {
      const p = press, ctl = p.ctl;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (ctl.fixed || (!p.dragged && Math.hypot(dx,dy) < 5)) return;
      if (!p.dragged) {
        view.clearTimeout(p.timer);
        p.dragged = true;
        ctl.anchor.setAttribute('data-carry', '');
        setCursor('grabbing');
        ctl.buddy.hold(true);
      }
      const elapsed = Math.max(8,e.timeStamp - p.lastTime);
      const speed = (e.clientX - p.lastX) / elapsed;
      if (e.clientX !== p.lastX) ctl.buddy.push = clamp(speed / 1.4, -1, 1);
      p.lastTime = e.timeStamp; p.lastX = e.clientX;
      ctl.place(p.origin.x + dx, p.origin.y + dy, false);
    }
    function move(e) {
      if (!e.isPrimary || doc.hidden) return;
      if (press) {
        if (e.pointerId !== press.id) return;
        if (!e.buttons && e.pointerType === 'mouse') { end(null); return; }
        claim(e);
        drag(e);
        return;
      }
      if (e.buttons) { clearHover(); return; }
      const hit = pick(e);
      over(hit?.ctl);
      for (const ctl of actors) {
        // Other eyes may look at the pointer, but a greeting from behind
        // the selected actor must not look like a second pet was clicked.
        ctl.buddy.sense(e,hit?.part,!!hit && ctl !== hit.ctl);
      }
    }
    function end(e) {
      const p = press;
      // Escape or lost capture happens before the physical release. Consume
      // the matching release and its click, even if the pointer has since
      // crossed another control. A fresh pointerdown always clears this.
      if (!p && e?.type === 'pointerup' && e.pointerId === cancelled) {
        claim(e);
        pendingClick = { id:cancelled, x:e.clientX, y:e.clientY, at:e.timeStamp };
        cancelled = null;
        return;
      }
      if (!p || (e && e.pointerId !== p.id)) return;
      const { ctl, id } = p;
      const commit = e?.type === 'pointerup';
      if (commit) {
        claim(e);
        drag(e);
        pendingClick = { id, x: e.clientX, y: e.clientY, at: e.timeStamp };
      }
      if (!commit && e?.type !== 'pointercancel') cancelled = id;
      p.touch?.removeEventListener('touchmove',touchPan,true);
      press = null;
      view.clearTimeout(p.timer);
      ctl.buddy.pressing = false;
      ctl.anchor.removeAttribute('data-carry');
      if (ctl.anchor.hasPointerCapture?.(id)) ctl.anchor.releasePointerCapture(id);
      over(null);
      setCursor('');
      if (p.dragged) ctl.buddy.hold(false);
      if (!commit) {
        ctl.tap = null;
        ctl.restore();
        return;
      }
      if (!p.dragged && p.following) ctl.restore();
      if (p.dragged) {
        ctl.tap = null;
        ctl.settle();
      } else if (!p.hugged) {
        const prev = ctl.tap;
        if (prev && e.timeStamp - prev.time < 380 && Math.hypot(p.x - prev.x, p.y - prev.y) < 28) {
          ctl.tap = null;
          ctl.respond('follow');
        } else {
          ctl.tap = { time: e.timeStamp, x: p.x, y: p.y };
          ctl.respond('poke', p.part);
        }
      }
    }
    function click(e) {
      // Consume exactly the compatibility click generated by our pointerup.
      // Keyboard clicks, unrelated buttons and the next real tap stay native.
      const p = e.type === 'dblclick' ? doubleClick : pendingClick;
      pendingClick = doubleClick = null;
      if (p && e.detail && e.timeStamp - p.at < 650 && (e.pointerId == null || e.pointerId === p.id) &&
          Math.hypot(e.clientX - p.x,e.clientY - p.y) < 3) {
        if (e.type === 'click' && e.detail === 2) doubleClick = p;
        claim(e);
      }
    }
    function reset() {
      end(null);
      clearHover();
      pendingClick = null;
      for (const ctl of actors) { ctl.tap = null; ctl.dismiss(false); ctl.stopFollowing(true); }
    }
    const capture = { capture: true, signal };
    doc.addEventListener('focusin', dismissOutside, capture);
    doc.addEventListener('contextmenu', e => {
      if (press?.touch) { claim(e); return; }
      if (press || doc.getSelection()?.isCollapsed === false) return;
      const ctl = pick(e)?.ctl;
      if (!ctl || !ctl.measure()) return;
      claim(e); over(null);
      ctl.showMenu(false);
    }, capture);
    doc.addEventListener('pointerdown', down, capture);
    doc.addEventListener('pointermove', move, capture);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) doc.addEventListener(type,end,capture);
    doc.addEventListener('click', click, capture);
    doc.addEventListener('dblclick', click, capture);
    doc.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      for (const ctl of actors) if (ctl.menu) {
        claim(e); ctl.dismiss(ctl.menu.contains(doc.activeElement)); return;
      }
      if (press) { claim(e); end(null); }
      else if (doc.activeElement?.matches?.('[data-minecodex-buddy],.buddy-touch')) {
        for (const ctl of actors) if (ctl.follow) { claim(e); ctl.stopFollowing(true); }
      }
    }, capture);
    doc.documentElement.addEventListener('pointerleave', () => { if (!press) clearHover(); }, { signal });
    doc.addEventListener('visibilitychange', reset, { signal });
    view.addEventListener('blur', reset, { signal });
    const router = {
      add(ctl) { actors.add(ctl); },
      dismissAll() { for (const ctl of actors) ctl.dismiss(false); },
      remove(ctl) {
        if (press?.ctl === ctl) end(null);
        if (hover === ctl) over(null);
        actors.delete(ctl);
        if (actors.size) return;
        const release = () => {
          if (actors.size || routes.get(doc) !== router) return;
          abort.abort();
          routes.delete(doc);
        };
        // A synchronous preview commit can replace the button before click.
        if (pendingClick) view.setTimeout(release,0);
        else release();
      },
    };
    routes.set(doc,router);
    return router;
  }

  // Measure text extents rather than the full-width flex containers. Never
  // take a layout read per frame to steer around a greeting or task list.
  function clearAreas(host, list) {
    const areas = [];
    const add = rect => { if (rect?.width && rect.height) areas.push(rect); };
    add(list?.getBoundingClientRect());
    if (host?.matches('.stage')) {
      const range = host.ownerDocument.createRange();
      if (!host.classList.contains('hidegreet')) {
        for (const label of host.querySelectorAll('.greet h1,.greet p')) {
          range.selectNodeContents(label);
          add(range.getBoundingClientRect());
        }
      }
      const chips = host.querySelector('.chips');
      if (chips) { range.selectNodeContents(chips); add(range.getBoundingClientRect()); }
    } else if (host?.dataset.minecodexScene === 'home') {
      const heading = host.parentElement?.querySelector(
        ':is([class*="Greeting-"],[class*="_Greeting_"]) [data-testid="home-icon"] + .heading-xl');
      if (heading) {
        const range = host.ownerDocument.createRange();
        range.selectNodeContents(heading);
        add(range.getBoundingClientRect());
        add(heading.previousElementSibling?.getBoundingClientRect());
      }
    }
    return areas;
  }

  // Keep the movement on the existing layer. An individual CSS translate
  // leaves the author's keyframes, scale, parallax and rotation untouched.
  class Controls {
    constructor(buddy, anchor, { memory, commit, reset, fixed = false } = {}) {
      this.buddy = buddy;
      this.anchor = anchor;
      this.fixed = fixed;
      this.memory = memory || {};
      this.commit = commit;
      this.reset = reset;
      this.dx = this.dy = 0;
      const doc = anchor.ownerDocument;
      const view = this.view = doc.defaultView;
      this.abort = new view.AbortController();
      const { signal } = this.abort;
      this.router = routes.get(doc) || route(doc);
      this.router.add(this);
      this.resize = new view.ResizeObserver(() => this.reflow());
      this.resize.observe(anchor);
      this.styles = new view.MutationObserver(() => this.reflow());
      anchor.setAttribute('aria-haspopup','menu');
      anchor.setAttribute('aria-expanded','false');
      anchor.addEventListener('click', e => {
        if (!e.detail) { e.stopPropagation(); this.respond('poke'); }
      }, { signal });
      anchor.addEventListener('keydown', e => {
        if (e.isComposing || e.defaultPrevented || buddy.pressing) return;
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          claim(e); this.showMenu(true); return;
        }
        if (modified(e) || this.fixed) return;
        const step = { ArrowLeft:[-12,0], ArrowRight:[12,0], ArrowUp:[0,-12], ArrowDown:[0,12] }[e.key];
        if (!step && e.key !== 'Home') return;
        if (!this.measure()) return;
        claim(e);
        this.stopFollowing(true);
        if (step) {
          this.place(this.current.x + step[0], this.current.y + step[1]);
          this.settle();
        } else this.resetHome();
        // Preview commits rebuild the stage; keep repeated key presses on
        // the same companion without stealing focus from another control.
        if (!anchor.isConnected && doc.activeElement === doc.body) {
          buddy.controls?.anchor.focus({ preventScroll: true });
        }
      }, { signal });
      buddy.controls = this;
      buddy.interactive(true);
    }

    measure() {
      const { anchor } = this;
      if (!anchor.isConnected) return false;
      const layer = anchor.closest('[data-minecodex-layer], .ly');
      if (!layer) return false;
      const region = layer.parentElement;
      const bounds = region.getBoundingClientRect(), r = layer.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !r.width || !r.height) return false;
      const host = layer.closest('[data-minecodex-overlay], .stage');
      const list = host?.querySelector('[data-minecodex-todo],.tdc');
      const input = host?.querySelector('.comp');
      if (this.layer !== layer) {
        this.layer = layer;
        this.resize.observe(region);
        if (list) this.resize.observe(list);
        if (input) this.resize.observe(input);
        if (host) this.styles.observe(host,{ attributes:true, attributeFilter:['style'] });
      }
      const sx = bounds.width / (region.offsetWidth || bounds.width);
      const sy = bounds.height / (region.offsetHeight || bounds.height);
      // The host writes these lengths inside its zoomed frame, the bounds are window pixels.
      const value = name => parseFloat(host?.style.getPropertyValue('--minecodex-widget-' + name)) * sy;
      const top = Math.max(bounds.top, value('top') || 0);
      const bottom = Math.min(bounds.bottom, value('bottom') || input?.getBoundingClientRect().top || bounds.bottom);
      const mx = Math.min(10, r.width * .06);
      this.box = {
        left: bounds.left + mx, top, right: bounds.right - mx - r.width, bottom: bottom - r.height,
        width: r.width, height: r.height, region: { w:bounds.width, h:bounds.height },
        originX: bounds.left, originY: bounds.top,
        homeX: r.left - this.dx * sx, homeY: r.top - this.dy * sy, sx, sy,
        areas: clearAreas(host,list),
      };
      this.current = { x:r.left, y:r.top };
      this.buddy.side = r.left + r.width / 2 > bounds.left + bounds.width / 2 ? -1 : 1;
      return true;
    }

    reflow() {
      const old = this.box;
      if (this.disposed || !this.measure()) return;
      if (old && (old.region.w !== this.box.region.w || old.region.h !== this.box.region.h ||
          old.top !== this.box.top || old.bottom !== this.box.bottom)) {
        this.dismiss(false);
        this.stopFollowing(true);
      }
      if (!this.buddy.pressing && !this.follow) this.restore();
      if (this.buddy.reduced || !this.buddy.layout) this.repaint();
    }

    // Try nearby free edges, including a corner shared by two obstacles.
    // Only settle on release. Crossing a task card mid-drag is uninterrupted.
    constrain(x, y, avoid) {
      const b = this.box;
      x = clamp(x,b.left,b.right);
      y = clamp(y,b.top,b.bottom);
      const blocked = (u,v) => b.areas.some(r =>
        u < r.right + 5 && u + b.width > r.left - 5 &&
        v < r.bottom + 5 && v + b.height > r.top - 5);
      if (!avoid || !b.areas.length || !blocked(x,y)) return { x,y };
      const xs = [x], ys = [y];
      for (const r of b.areas) {
        xs.push(r.left - b.width - 6,r.right + 6);
        ys.push(r.top - b.height - 6,r.bottom + 6);
      }
      let dist = Infinity, best = { x,y };
      for (const u of xs) for (const v of ys) {
        if (u < b.left || u > b.right || v < b.top || v > b.bottom || blocked(u,v)) continue;
        const d = Math.hypot(u-x,v-y);
        if (d < dist) { best = { x:u,y:v }; dist = d; }
      }
      return best;
    }
    place(x, y, avoid = true, authored = false) {
      const b = this.box;
      if (!b) return;
      if (!authored) ({ x,y } = this.constrain(x,y,avoid));
      const dx = (x - b.homeX) / b.sx, dy = (y - b.homeY) / b.sy;
      if (Math.abs(this.dx - dx) > .01 || Math.abs(this.dy - dy) > .01) {
        this.dx = dx; this.dy = dy;
        this.layer.style.translate = dx.toFixed(2) + 'px ' + dy.toFixed(2) + 'px';
      }
      this.current = { x, y };
      const buddy = this.buddy;
      buddy.headroom = Math.max(0, (y-b.top) / b.height + .035);
      buddy.roomLeft = Math.max(0, (x - b.left) / b.width);
      buddy.roomRight = Math.max(0, (b.right - x) / b.width);
      buddy.side = buddy.roomLeft > buddy.roomRight ? -1 : 1;
    }

    home() {
      const b = this.box, saved = this.memory.place;
      return saved ? { x:b.left + saved.x * (b.right - b.left), y:b.top + saved.y * (b.bottom - b.top) } :
        { x:b.homeX, y:b.homeY };
    }
    restore() {
      if (!this.box) return;
      const { x,y } = this.home();
      this.place(x,y,true,!!this.commit);
    }
    settle() {
      const b = this.box;
      this.place(this.current.x, this.current.y);
      const { x,y } = this.current;
      if (this.commit) {
        this.commit(x-b.homeX, y-b.homeY, b.region);
      } else {
        // Fractions of available space, scoped to this applied work. Never
        // write a moved desktop position into the work, a share or storage.
        this.memory.place = { x:(x-b.left) / Math.max(1,b.right-b.left), y:(y-b.top) / Math.max(1,b.bottom-b.top) };
      }
    }

    resetHome() {
      this.stopFollowing(false);
      this.memory.place = null;
      if (this.reset) this.reset(); else this.restore();
      if (!this.buddy.reduced && !this.buddy.asleep) this.buddy.play('greet');
    }
    showMenu(keyboard) {
      if (!this.measure()) return;
      this.router.dismissAll();
      this.tap = null;
      this.stopFollowing(true);
      this.buddy.action = null;
      this.buddy.choosing = true;
      this.anchor.setAttribute('aria-expanded','true');
      this.menu = root.MineCodexPlay.open(this,keyboard);
    }
    dismiss(focus) {
      if (!this.menu) return;
      this.menu.remove();
      this.menu = null;
      this.buddy.choosing = false;
      this.anchor.setAttribute('aria-expanded','false');
      if (focus && this.anchor.isConnected) this.anchor.focus({preventScroll:true});
    }
    respond(kind, part) {
      const buddy = this.buddy;
      this.anchor.setAttribute('data-poked','');
      this.view.clearTimeout(this.feedback);
      if ((kind === 'follow' || kind === 'fetch') && !buddy.reduced && !this.fixed && this.measure()) {
        this.stopFollowing(true);
        buddy.asleep = false;
        buddy.action = null;
        buddy.idleFor = 0;
        if (kind === 'fetch') {
          if (root.MineCodexPlay.start(this)) this.anchor.setAttribute('data-catching','');
          else buddy.play('hop');
        } else {
          this.follow = { start: buddy.t, pointer: buddy.pointer, dir: buddy.side };
          buddy.emit('motif',4);
          this.anchor.setAttribute('data-following','');
        }
      } else if (kind === 'poke') buddy.poke(part);
      else buddy.play(kind === 'follow' || kind === 'fetch' ? 'joy' : kind);
      this.feedback = this.view.setTimeout(() => {
        this.anchor.removeAttribute('data-poked');
        if (buddy.reduced) this.repaint();
      }, 850);
      if (buddy.reduced) this.repaint();
    }
    repaint() {
      const b = this.buddy;
      b.tick(b.last ?? 0,{ state:b.state, reduced:b.reduced });
    }

    // Double tap: a short game of tag. Stay to one side of the pointer so
    // the next click still reaches its target, then go back to the last drop.
    advance(dt) {
      if (!this.follow) return;
      const b = this.buddy, a = this.follow, box = this.box;
      const t = b.t - a.start;
      if (t >= 6.2 || b.reduced) { this.stopFollowing(true); return; }
      if (a.advance) { a.advance(); return; }
      const home = this.home();
      let tx = home.x, ty = home.y;
      if (t < 4.7) {
        if (b.pointer && b.pointer !== a.pointer) {
          const [px,py] = b.pointer;
          if (px < box.left + box.width) a.dir = -1;
          if (px > box.right) a.dir = 1;
          tx = px - box.width * (.5 + .77 * a.dir);
          ty = py - box.height * .37;
        } else {
          tx += a.dir * box.width * (.55 + .52 * Math.sin(t * 3.1));
          ty -= box.height * (.16 + .12 * Math.sin(t * 4.2));
        }
      }
      // Aim beside the list instead of parking on top of its text. Crossing
      // the card is allowed in flight, so changing sides never teleports.
      const goal = this.constrain(tx,ty,true);
      const dx = goal.x - this.current.x, dy = goal.y - this.current.y;
      const dist = Math.max(1, Math.hypot(dx,dy));
      const speed = t < 4.7 ? box.width * 4.1 : Math.max(box.region.w,box.region.h) * 1.35;
      const factor = Math.min(1 - Math.exp(-7 * dt), dt * speed / dist);
      b.travel = Math.min(1,t * 5,(6.2-t) * 3);
      this.place(this.current.x + dx * factor, this.current.y + dy * factor, false);
      b.side = t < 4.7 ? a.dir : (dx < 0 ? -1 : 1);
    }
    stopFollowing(restore) {
      if (!this.follow) return;
      this.follow.toy?.remove();
      this.follow = null;
      this.buddy.target = null;
      this.buddy.travel = 0;
      this.anchor.removeAttribute('data-catching');
      this.anchor.removeAttribute('data-following');
      if (restore) this.restore();
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.dismiss(false);
      this.resize.disconnect();
      this.styles.disconnect();
      this.router.remove(this);
      this.abort.abort();
      this.view.clearTimeout(this.feedback);
      this.stopFollowing(false);
      this.anchor.removeAttribute('data-poked');
      this.anchor.removeAttribute('data-carry');
      this.buddy.interactive(false);
      this.buddy.controls = null;
    }
  }

  root.MineCodexControls = { bind(buddy, anchor, options) {
    buddy.controls?.dispose();
    return new Controls(buddy, anchor, options);
  } };
})(typeof window !== 'undefined' ? window : globalThis);
