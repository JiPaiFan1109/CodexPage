// One short, interruptible game and its contextual actions. Shared with
// WebView2. Everything is local and owned by the current companion.
(function (root) {
  'use strict';
  const clamp = (v, a=0, b=1) => Math.max(a, Math.min(Math.max(a,b),v));
  const mix = (a,b,t) => a + (b-a) * t;
  function smooth(t) {
    t = clamp(t);
    return t*t*(3-2*t);
  }

  // Original line icons, drawn for this toolbar in 24 px coordinates.
  const actions = {
    fetch: ['抛小球','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM4 15Q14 15 14 3M10 21Q10 12 20 9'],
    follow: ['跟我走','M5 3l15 10-7 1-4 7L5 3Zm10 13 4 4M14 3l1 2M18 7l3-1'],
    pat: ['摸摸头','M12 20 4 12C-2 4 8 1 12 7c4-6 14-3 8 5Z'],
    wink: ['眨眨眼','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 10v1m5 0q2-3 4 0M9 15q3 3 6 0'],
    sleep: ['打个盹','M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11ZM17 3v5m-2.5-2.5h5'],
    wake: ['叫醒它','M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
    home: ['回原位','M3 10 12 3l9 7m-2-1v11H5V9m5 11v-6h4v6'],
  };

  function position(ctl, bar) {
    const b = ctl.box, p = ctl.current;
    const r = bar.getBoundingClientRect(), host = bar.parentElement.getBoundingClientRect();
    const gap = 9, cx = p.x + (b.width-r.width)*.5, cy = p.y + (b.height-r.height)*.5;
    const places = [[cx,p.y-r.height-gap],[cx,p.y+b.height+gap],
      [p.x-r.width-gap,cy],[p.x+b.width+gap,cy]];
    let best, score = Infinity;
    const overlap = (x,y,left,top,width,height) =>
      Math.max(0,Math.min(x+r.width,left+width)-Math.max(x,left)) *
      Math.max(0,Math.min(y+r.height,top+height)-Math.max(y,top));
    for (const [u,v] of places) {
      const x = clamp(u,b.left,b.right+b.width-r.width);
      const y = clamp(v,b.top+4,b.bottom+b.height-r.height-4);
      const cover = overlap(x,y,p.x,p.y,b.width,b.height) * 2 +
        b.areas.reduce((sum,r)=>sum+overlap(x,y,r.left,r.top,r.width,r.height),0);
      if (cover < score) { best = { x,y }; score = cover; }
    }
    bar.style.left = (best.x-host.left) / b.sx + 'px';
    bar.style.top = (best.y-host.top) / b.sy + 'px';
  }

  function open(ctl, keyboard) {
    const anchor = ctl.anchor, doc = anchor.ownerDocument;
    const actor = ctl.buddy;
    const bar = doc.createElement('div');
    bar.setAttribute('data-minecodex-pet-tools','');
    bar.setAttribute('role','menu');
    bar.setAttribute('aria-label','和小玩偶玩');
    bar.setAttribute('aria-orientation','horizontal');
    const canRun = !actor.reduced && !ctl.fixed;
    const items = [...(canRun ? ['fetch','follow'] : ['pat','wink']),
      actor.asleep ? 'wake' : 'sleep', ...(!ctl.fixed ? ['home'] : [])];
    const dark = doc.documentElement.matches('[data-host-night],[data-theme="dark"],.electron-dark');
    const style = doc.createElement('style');
    style.textContent = `
      [data-minecodex-pet-tools] {
        all:initial; box-sizing:border-box; position:absolute; z-index:2147483647;
        display:flex; align-items:center; padding:5px; gap:1px; pointer-events:auto;
        border:1px solid ${dark ? '#ffffff24' : '#162f5620'}; border-radius:16px;
        background:${dark ? '#172133' : '#fcfdff'};
        color:${dark ? '#edf2fe' : '#18253c'};
        box-shadow:0 5px 20px #06132c24,0 1px 4px #06132c1a;
        font:500 12px/1.4 "Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;
        user-select:none; -webkit-app-region:no-drag;
      }
      [data-minecodex-pet-tools] button {
        all:unset; cursor:pointer; display:grid; justify-items:center; gap:4px;
        padding:7px 8px; font:inherit; color:inherit; white-space:nowrap; border-radius:11px;
      }
      [data-minecodex-pet-tools] svg {
        display:block; width:19px; height:19px; stroke:currentColor; fill:none;
        stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round;
      }
      [data-minecodex-pet-tools] button:hover, [data-minecodex-pet-tools] button:focus-visible {
        background:${dark ? '#304365' : '#e6efff'}; color:${dark ? '#b6d2ff' : '#2157c9'};
      }
      [data-minecodex-pet-tools] button:focus-visible {outline:2px solid currentColor;outline-offset:-2px}
      [data-minecodex-pet-tools] button:active { background:${dark ? '#435577' : '#cedeff'} }
      @media (forced-colors: active) { [data-minecodex-pet-tools] button {outline:1px solid ButtonText} }
    `;
    bar.append(style);
    const buttons = items.map(kind => {
      const [name,path] = actions[kind];
      const b = doc.createElement('button');
      b.type = 'button'; b.tabIndex = -1;
      b.setAttribute('role','menuitem');
      b.dataset.petAction = kind;
      const svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('aria-hidden','true');
      const icon = doc.createElementNS(svg.namespaceURI,'path');
      icon.setAttribute('d',path);
      svg.append(icon); b.append(svg,name);
      b.addEventListener('click', e => {
        e.stopPropagation();
        ctl.dismiss(e.detail === 0);
        if (kind === 'home') ctl.resetHome();
        else ctl.respond(kind);
      });
      bar.append(b);
      return b;
    });
    function focus(i) {
      for (const b of buttons) b.tabIndex = -1;
      const button = buttons[(i+buttons.length)%buttons.length];
      button.tabIndex = 0;
      button.focus({preventScroll:true});
    }
    bar.addEventListener('keydown',e => {
      const current = buttons.indexOf(doc.activeElement);
      if (e.key === 'Tab') { ctl.dismiss(true); return; }
      const next = { ArrowLeft:current-1, ArrowRight:current+1, ArrowUp:current-1, ArrowDown:current+1,
        Home:0, End:buttons.length-1 }[e.key];
      if (typeof next === 'number') {
        e.preventDefault(); e.stopPropagation();
        focus(next);
      }
    });
    const parent = anchor.closest('.stage,[data-minecodex-plane]') || ctl.layer.parentElement;
    parent.append(bar);
    if (bar.offsetWidth > ctl.box.region.w-16) {
      bar.style.display = 'grid';
      bar.style.gridTemplateColumns = 'repeat(2,1fr)';
    }
    position(ctl,bar);
    buttons[0].tabIndex = 0;
    if (keyboard) focus(0);
    return bar;
  }

  // The toy is small and local to the same clipping region as the actor.
  // Only the transform changes each frame. Neither it nor its shadow can
  // become the target of a pointer event.
  function ball(ctl, diameter) {
    const doc = ctl.anchor.ownerDocument, box = ctl.box;
    const wrap = doc.createElement('div'), orb = doc.createElement('canvas'), shadow = doc.createElement('div');
    wrap.setAttribute('data-minecodex-ball',''); wrap.setAttribute('aria-hidden','true');
    wrap.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;overflow:hidden';
    orb.width = orb.height = 120;
    const x = orb.getContext('2d');
    x.translate(60,60);
    const fill = x.createRadialGradient(-18,-25,2,0,0,53);
    for (const [t,c] of [[0,'#ffe6af'],[.32,'#ffac67'],[.68,'#ff6f62'],[.92,'#c94164'],[1,'#d55570']]) fill.addColorStop(t,c);
    x.fillStyle = fill; x.beginPath(); x.arc(0,0,51,0,Math.PI*2); x.fill();
    x.strokeStyle = '#fff6dc'; x.lineWidth = 6; x.stroke();
    x.clip(); x.rotate(-.4);
    x.fillStyle = '#ffe692';
    x.fill(new Path2D('M-62 3Q0 34 62 3V17Q0 47 -62 17Z'));
    x.fillStyle = '#fffbd8';
    x.fill(new Path2D('M1 -28L8 -13L26 -11L12 1L15 18L0 9L-17 18L-13 0L-26 -12L-8 -13Z'));
    x.fillStyle = '#ffffffed'; x.beginPath(); x.ellipse(-23,-31,12,6,-.38,0,Math.PI*2); x.fill();
    const size = diameter / box.sx;
    orb.style.cssText = 'position:absolute;top:0;left:0;width:'+size+'px;height:'+size+'px;pointer-events:none';
    shadow.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;width:'+size+
      'px;height:'+size*.25+'px;background:radial-gradient(ellipse,#24203882,transparent 70%)';
    wrap.append(shadow,orb);
    ctl.layer.parentElement.append(wrap);
    return {
      show(u,v,floor,angle,scale) {
        const left = (u - box.originX - diameter/2) / box.sx;
        const top = (v - box.originY - diameter/2) / box.sy;
        orb.style.transform = 'translate('+left+'px,'+top+'px) rotate('+angle+'rad) scale('+scale+')';
        shadow.style.transform = 'translate('+left+'px,'+((floor-box.originY)/box.sy-size*.125)+'px) scale('+scale+')';
        shadow.style.opacity = clamp(1.12 - (floor-v)/box.height,.14,.96);
      },
      remove() { wrap.remove(); },
    };
  }

  // Choose the shallowest clear arc, sampling only when the game starts.
  // On a very short screen prefer the route with the least text covered.
  function routeHeight(b,from,to) {
    if (!b.areas.length) return 0;
    let best = 0, score = Infinity;
    for (const h of [0,-.36,.36,-.7,.7,-1,1,-1.45,-1.9]) {
      let cost = 0;
      for (let i=1;i<16;i++) {
        const u = i/16;
        const x = mix(from.x,to.x,u);
        const y = clamp(mix(from.y,to.y,u) + b.height*h*4*u*(1-u),b.top,b.bottom);
        for (const r of b.areas) {
          cost += Math.max(0,Math.min(x+b.width,r.right+4)-Math.max(x,r.left-4)) *
            Math.max(0,Math.min(y+b.height,r.bottom+4)-Math.max(y,r.top-4));
        }
      }
      if (cost < score) { score=cost; best=h*b.height; }
      if (!score) break;
    }
    return best;
  }

  function start(ctl) {
    const b = ctl.box, a = ctl.buddy, from = ctl.current;
    const dir = a.side;
    const distance = Math.max(b.width*2.8, b.region.w*.37);
    const to = ctl.constrain(from.x + dir*distance,from.y,true);
    const diameter = clamp(Math.min(b.width,b.height)*.238,18,44);
    if (Math.abs(to.x-from.x) < diameter*1.1) return false;
    const toy = ball(ctl,diameter);
    const home = ctl.home();
    const height = routeHeight(b,from,to);
    const w = Math.min(b.width,a.layout?.fw || b.width);
    const h = Math.min(b.height,a.layout?.fh || b.height);
    const sx = from.x + b.width*.5 + dir*w*.435;
    const side = a.rig?.arms?.length === 1 ? a.rig.arms[0].spec.side : dir;
    const tx = to.x + b.width*.5 + side*w*.35;
    const floor = Math.min(from.y,to.y) + b.height*.91;
    const sy = from.y + b.height*.91 - h*.42;
    const ty = to.y + b.height*.91 - h*.44;
    const room = Math.max(0,Math.min(sy,ty) - b.top - diameter*.55);
    const arc = Math.min(b.height*.87,room+.14*h);
    const ground = floor - diameter*.45;
    const start = a.t, catchAt = 1.79, releaseAt = 3.72, finish = 4.69;
    let jumped = false, release;
    const game = { toy, start, dir, grasp:0, caught:false, advance, afterDraw };
    const landing = home.y + b.height*.91;
    const radius = diameter * .5;
    const rollX = clamp(home.x + b.width*.5 + dir*(w*.49 + radius), b.left + radius, b.right + b.width - radius);
    function advance() {
      const t = a.t - start;
      if (t >= finish) {
        ctl.stopFollowing(true);
        return;
      }
      const out = smooth((t-.47)/1.31), back = smooth((t-2.18)/1.56);
      const progress = out-back;
      const y = mix(mix(from.y,to.y,out),home.y,back) + height*4*progress*(1-progress);
      ctl.place(mix(mix(from.x,to.x,out),home.x,back),y,false);
      a.side = back > 0 ? -dir : dir;
      a.travel = Math.max(Math.sin(Math.PI*out),Math.sin(Math.PI*back));
      game.grasp = smooth((t-catchAt+.44)/.35) * smooth((releaseAt+.22-t)/.22);
      if (!jumped && t >= catchAt - .41 / a.tempo) {
        jumped = true;
        a.play('hop',dir);
      }
      if (!game.caught && t >= catchAt) {
        game.caught = true;
        a.target = null;
        a.emit('touch',3);
        a.emit('heart',2);
      }
      if (game.caught) return;
      // Two parabolic legs. The rebound is lower. In the last quarter
      // second the ball meets the actual animated hand, even on a tilted layer.
      const p = clamp((t-.09)/(catchAt-.09));
      const u = clamp((t-.09)/.95), v = clamp((t-1.04)/.75);
      game.x = mix(sx,tx,p*(1.46-.46*p));
      game.y = Math.max(b.top + diameter*.52,t<1.04 ?
        mix(sy,ground,u) - 4*arc*u*(1-u) :
        mix(ground,ty,v) - 4*arc*.45*v*(1-v));
      a.target = [game.x,game.y];
    }
    // Use this frame's wrist, not the one from the previous step. Release
    // into one little bounce at home, then let the ball come to rest.
    function afterDraw() {
      const t = a.t - start, contact = smooth((t-catchAt+.26)/.26);
      let x = game.x, y = game.y, level = floor;
      let angle = dir*Math.PI*2*clamp((t-.09)/(catchAt-.09));
      if (contact) {
        if (!release) {
          const hand = a.handPoint(dir);
          const px = hand ? hand.x + hand.side * diameter*.22 : ctl.current.x + b.width*.5;
          const py = hand ? hand.y - diameter*.09 : ctl.current.y + b.height*.61;
          x = mix(x,px,contact);
          y = mix(y,py,contact);
          level = mix(floor,ctl.current.y + b.height*.91,contact);
          angle += .13*Math.sin((t-catchAt)*9) * contact;
          if (t >= releaseAt) {
            release = { x,y,angle };
            a.play('land',dir);
          }
        }
        if (release) {
          const u = clamp((t-releaseAt)/.36), v = clamp((t-releaseAt-.36)/.29);
          x = mix(release.x,rollX,smooth((t-releaseAt)/.7));
          level = landing;
          y = mix(release.y,landing - diameter*.45,u*u) -
            diameter*(.27*u*(1-u) + 1.68*v*(1-v));
          angle = release.angle + dir*1.86*smooth((t-releaseAt)/.72);
        }
      }
      const scale = smooth(t/.14) * smooth((finish-t)/.24);
      toy.show(x,y,level,angle,scale);
    }
    ctl.follow = game;
    advance();
    afterDraw();
    return true;
  }

  root.MineCodexPlay = { open, start };
})(typeof window !== 'undefined' ? window : globalThis);
