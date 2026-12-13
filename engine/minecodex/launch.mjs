import { validateWork } from './schema.mjs';
import { mount, planAnimatedLayers } from './static-layers.mjs';

export function launchDay(now) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new TypeError('Expected a valid launch date');
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export function decideLaunch(settings, { now = new Date(), lastDay, reducedMotion = false } = {}) {
  if (settings.when === 'never') return 'disabled';
  if (reducedMotion) return 'reduced-motion';
  if (settings.when === 'daily' && lastDay === launchDay(now)) return 'already-played';
  return 'play';
}

// The entry point supplies a dedicated overlay and owns persistence for its selected work.
export function playLaunch(input, root, { now = new Date(), time = 'day', lastDay, markPlayed, resolveBitmap, resolveVideo, handoff } = {}) {
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  const view = root.ownerDocument.defaultView;
  const work = result.work;
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  let reason = decideLaunch(work.launch, { now, lastDay, reducedMotion: motion.matches });
  const plan = reason === 'play' ? planAnimatedLayers(work, { scene: 'launch', now, time }) : null;
  if (plan && !plan.layers.length) reason = 'empty';
  if (reason !== 'play') {
    handoff?.(reason);
    return Object.freeze({ dispose() {} });
  }

  let mounted;
  let button;
  let finished = false;
  const skip = () => finish('skipped');
  function finish(outcome) {
    if (finished) return;
    finished = true;
    if (button) {
      button.removeEventListener('click', skip);
      button.remove();
    }
    mounted?.unmount();
    try {
      if (work.launch.when === 'daily' && (outcome === 'completed' || outcome === 'skipped')) markPlayed?.(launchDay(now));
    } finally {
      if (outcome !== 'disposed') handoff?.(outcome);
    }
  }
  try {
    mounted = mount(plan, root, { resolveBitmap, resolveVideo, onLaunchEnd: finish });
    if (work.launch.skip) {
      button = root.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = '跳过启动动画';
      Object.assign(button.style, { position: 'absolute', right: '16px', bottom: '16px', pointerEvents: 'auto' });
      button.addEventListener('click', skip, { once: true });
      root.append(button);
    }
  } catch (error) {
    finish('disposed');
    throw error;
  }
  return Object.freeze({ dispose: () => finish('disposed') });
}
