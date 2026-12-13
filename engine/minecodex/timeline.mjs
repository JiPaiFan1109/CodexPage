const easing = {
  linear: progress => progress,
  smooth: progress => progress * progress * (3 - 2 * progress),
  back: progress => 1 + 2.70158 * (progress - 1) ** 3 + 1.70158 * (progress - 1) ** 2,
  step: () => 0,
};

// Consumes the sorted, deduplicated tracks produced by the v1 schema.
export function sampleTrack(track, seconds, curve = 'smooth') {
  if (!track?.length) return undefined;
  const time = Number.isFinite(seconds) ? seconds : 0;
  if (time <= track[0].t) return track[0].v;
  let lo = 0;
  let hi = track.length - 1;
  if (time >= track[hi].t) return track[hi].v;
  while (hi - lo > 1) {
    const middle = Math.floor((lo + hi) / 2);
    if (time < track[middle].t) hi = middle;
    else lo = middle;
  }
  const start = track[lo];
  const end = track[hi];
  const interpolate = Object.hasOwn(easing, curve) ? easing[curve] : easing.smooth;
  return start.v + (end.v - start.v) * interpolate((time - start.t) / (end.t - start.t));
}

export function sampleMotion(motion, elapsed, speedMultiplier = 1) {
  const sinceEnter = Math.max(0, elapsed - motion.delay);
  const progress = motion.enter === 'none' ? 1 : elapsed < motion.delay ? 0 :
    motion.ed === 0 ? 1 : easing.smooth(Math.min(1, sinceEnter / motion.ed));
  const remaining = 1 - progress;
  const loopTime = elapsed * motion.speed * speedMultiplier / 6;
  const wave = motion.speed ? .5 - .5 * Math.cos(loopTime * Math.PI) : .5;
  let x = 0, y = 0, scale = 1, opacity = progress, rotation = 0, blur = 0;
  if (motion.enter === 'rise') y = 8 * remaining;
  else if (motion.enter === 'drop') y = -8 * remaining;
  else if (motion.enter === 'left') x = -10 * remaining;
  else if (motion.enter === 'right') x = 10 * remaining;
  else if (motion.enter === 'zoom') scale -= .18 * remaining;
  else if (motion.enter === 'grow') scale += .18 * remaining;
  else if (motion.enter === 'blur') { blur = 12 * remaining; scale += .04 * remaining; }
  if (motion.speed) {
    if (motion.loop === 'float') y += 6 * wave - 3;
    else if (motion.loop === 'drift') x += 6 * wave - 3;
    else if (motion.loop === 'sway') rotation = 8 * wave - 4;
    else if (motion.loop === 'spin') rotation = 360 * (loopTime % 1);
    else if (motion.loop === 'pulse') opacity *= .45 + .55 * wave;
    else if (motion.loop === 'breathe') { opacity *= .8 + .2 * wave; scale *= .96 + .09 * wave; }
  }
  return { x, y, scale, opacity, rotation, blur, flow: motion.loop === 'flow' && motion.speed > 0 ? wave : null };
}
