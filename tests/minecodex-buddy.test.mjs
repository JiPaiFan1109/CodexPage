import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../prototypes/minecodex-host/live-buddy.js',import.meta.url),'utf8');

// Exercise the actual shared actor clock independently of compositor speed.
// Canvas rendering, hit testing, motion preferences and native input are
// exercised with Edge in fixtures/minecodex-device-browser.mjs.
function clock(tempo = 1) {
  let timer;
  const global = {
    clearTimeout() { timer = null; },
    setTimeout(fn) { timer = fn; return 1; },
  };
  runInNewContext(source,global);
  const canvas = { style:{}, getContext() { return {}; }, clientWidth:200, clientHeight:250,
    getBoundingClientRect() { return { left:0, top:0, width:200, height:250 }; } };
  const a = new global.MineCodexBuddy.Buddy(canvas,{width:0,height:0},{managed:true});
  let pose, paints = 0, time = 0;
  Object.assign(a,{ ready:true,tempo, nextBlink:100, nextIdle:100,
    draw(value) { pose=value; paints++; } });
  function advance(ms,settings,hz=50) {
    const end = time + ms;
    do {
      time = Math.min(end,time+1000/hz);
      a.tick(time,settings);
    } while (time < end);
    return pose;
  }
  advance(0);
  return { a, advance, timer:() => timer?.(), paints:() => paints };
}

test('blink has distinct closing, closed and reopening phases, and gaze converges at different display rates', () => {
  const { a } = clock();
  a.nextBlink=1;
  assert.equal(a.blink(.85),0);
  assert.ok(a.blink(1.04)>.1 && a.blink(1.04)<.96);
  assert.equal(a.blink(1.09),1);
  assert.ok(a.blink(1.19)>0 && a.blink(1.19)<1);
  assert.equal(a.blink(1.26),0);
  const runs = [24,60,120].map(hz => {
    const { a,advance } = clock();
    a.point(380,360);
    return advance(230,{},hz);
  });
  assert.ok(runs.every(p => p.lookX>.8 && p.lookX<=1 && p.lookY>.8 && p.lookY<=1));
  assert.ok(Math.abs(runs[0].lookX-runs[2].lookX)<1e-6);
});

test('part-specific actions have anticipation and recovery, plus bounded rapid-tap particles', () => {
  const { a,advance } = clock();
  a.poke('head');
  assert.equal(a.action.kind,'wink');
  let p=advance(345);
  assert.ok(p.wink>.9 && p.shut===0 && p.smile>.6);
  a.poke('foot');
  const prepare=advance(80), apex=advance(330), land=advance(330);
  assert.ok(prepare.squash>.035 && prepare.lift===0);
  assert.ok(apex.lift>.13 && apex.kick>.48);
  assert.ok(land.lift<.01 && land.squash>.035);
  a.poke('body');
  assert.equal(a.action.kind,'poke');
  for(let i=0;i<50;i++) a.play('joy');
  assert.ok(a.fx.length>0 && a.fx.length<=22);
  p=advance(2200);
  assert.equal(a.action,null);
  assert.equal(p.lift,0);
  assert.ok(Math.abs(p.squash)<.013);
});

test('rubbing triggers a pat, picking up suspends it, release settles and quiet time ends in a nap', () => {
  const { a,advance }=clock();
  a.interactive(true);
  a.layout={fw:120,fh:136,cx:100,foot:215};
  for(let i=0;i<8;i++) a.sense({clientX:i%2?125:75,clientY:120},'head');
  assert.equal(a.action.kind,'pat');
  const happy=advance(440);
  assert.equal(happy.smile,1);
  assert.equal(happy.shut,1);
  a.hold(true);
  a.push=1;
  const held=advance(150);
  assert.ok(held.lift>0 && held.sway>0 && held.surprise>.6);
  a.hold(false);
  assert.equal(a.action.kind,'land');
  advance(1250);
  a.nextIdle=100;
  a.idleFor=34.99;
  assert.ok(advance(1000).sleep>.98);
  a.poke('head');
  assert.equal(a.action.kind,'wake');
  assert.ok(advance(1000).sleep<.02);
});

test('natural naps can be interrupted by a visitor or end in a stretch, explicit rest waits for a tap', () => {
  const { a,advance }=clock();
  const arrive=()=>a.sense({clientX:100,clientY:140},null);
  a.interactive(true);
  a.layout={fw:120,fh:136,cx:100,foot:215};
  a.idleFor=34.99;
  advance(1500);
  assert.equal(a.asleep,true);
  assert.ok(a.napUntil>a.t+20);
  arrive();
  assert.equal(a.action.kind,'wake');
  assert.equal(a.napUntil,null);
  advance(900);
  a.idleFor=34.99;
  advance(50);
  const left=a.napUntil-a.t;
  assert.ok(left>=24&&left<=42);
  advance(left*1000+40);
  assert.equal(a.action.kind,'stretch');
  assert.equal(a.asleep,false);
  a.play('sleep');
  a.point(null);
  advance(56000);
  arrive();
  assert.equal(a.asleep,true);
  assert.equal(a.napUntil,null);
  a.poke('hand');
  assert.equal(a.action.kind,'wake');
});

test('reduced motion paints static feedback once and never replays stale actions', () => {
  const { a,advance,paints,timer }=clock(.86);
  const still={reduced:true};
  a.play('hop');
  advance(400);
  const p=advance(200,still), n=paints();
  assert.equal(p.lift,0);
  assert.equal(a.fx.length,0);
  advance(600,still);
  assert.equal(paints(),n);
  a.poke('head');
  const response=advance(200,still);
  assert.equal(response.smile,1);
  assert.equal(response.lift,0);
  timer();
  assert.equal(advance(100,still).smile,0);
  a.hold(true); a.hold(false);
  assert.equal(a.action,null);
  assert.equal(advance(200,{}).smile,0);
  a.dispose();
  advance(200,{state:'done'});
  assert.equal(a.ready,false);
  assert.equal(a.fx.length,0);
});

test('state changes wake the actor and only a new completion starts a celebration', () => {
  const { a,advance }=clock();
  a.play('sleep');
  advance(850);
  const thinking=advance(450,{state:'thinking'});
  assert.equal(a.asleep,false);
  assert.ok(thinking.sleep<.21);
  advance(100,{state:'done'});
  assert.equal(a.action.kind,'joy');
  advance(2100,{state:'done'});
  assert.equal(a.action,null);
  assert.ok(advance(500,{state:'error'}).concern>.95);
  const p=advance(100,{state:'idle'});
  assert.equal(p.concern,0);
});

test('high five raises the contacted hand, listening responds at a stable phase after long uptime', () => {
  const { a, advance } = clock();
  a.point(30,100);
  a.poke('hand');
  const tap = advance(340);
  assert.equal(a.action.kind,'highfive');
  assert.equal(tap.waveSide,-1);
  assert.ok(tap.wave>.6);
  a.action=null;
  a.t=9*60*60;
  a.nextBlink=a.nextIdle=a.t+100;
  a.play('sleep');
  let previous=advance(0);
  for (let i=0; i<50; i++) {
    const next=advance(16);
    assert.ok(Math.abs(next.squash-previous.squash)<.004);
    previous=next;
  }
  assert.ok(previous.sleep>.975);
});

test('only the front actor responds to a pointer that is inside two overlapping masks', () => {
  const { a }=clock();
  a.interactive(true);
  a.layout={fw:155,fh:185,cx:100,foot:238};
  a.sense({clientX:90,clientY:128},null,true);
  assert.equal(a.action,undefined);
  a.sense({clientX:83,clientY:134},null);
  assert.equal(a.action.kind,'greet');
});
