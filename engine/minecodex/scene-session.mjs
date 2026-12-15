import { playLaunch } from './launch.mjs';
import { mount, planAnimatedLayers } from './static-layers.mjs';
import { validateWork } from './schema.mjs';

// The host owns the dedicated root and supplies verified scene and status changes.
export function startSceneSession(input, root, options = {}) {
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  const work = result.work;
  const { resolveBitmap, resolveVideo, lastDay, markPlayed, onHandoff, now = () => new Date(), todoStore } = options;
  let context = { scene: 'home', time: 'day', hostState: 'idle' };
  let active;
  let launch;
  let disposed = false;
  let starting = true;

  function render(next, transition) {
    const plan = planAnimatedLayers(work, { ...next, now: now() });
    if (active) active.update(plan, transition);
    else active = mount(plan, root, { resolveBitmap, resolveVideo, readTime: now, todo: todoStore, mountCompanion: options.mountCompanion,
      quality: options.quality });
  }

  function validated(changes) {
    const next = { ...context };
    for (const key of ['scene', 'time', 'hostState']) {
      if (Object.hasOwn(changes, key)) next[key] = changes[key];
    }
    if (!['home', 'chat'].includes(next.scene) || !['day', 'night'].includes(next.time) ||
        !['idle', 'thinking', 'done', 'error'].includes(next.hostState)) throw new RangeError('Invalid MineCodex host context');
    return next;
  }

  function update(changes) {
    if (disposed) return;
    const next = validated(changes);
    if (next.scene === context.scene && next.time === context.time && next.hostState === context.hostState) return;
    if (active) render(next, { carry: next.scene === context.scene, restartReaction: next.hostState !== context.hostState });
    context = next;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    launch?.dispose();
    active?.unmount();
    // Leaving the shell mid-opening also consumes the host's one opening.
    if (!starting && !active) options.releaseOpening?.();
  }

  try {
    context = validated(options.context ?? {});
    // The page may have been away (settings, another window); show the latest saved tasks.
    void todoStore?.refresh();
    if (options.playOpening === false) {
      render(context);
    } else launch = playLaunch(work, root, {
      now: now(), time: context.time, lastDay, markPlayed, resolveBitmap, resolveVideo,
      handoff(outcome) {
        if (disposed) return;
        try { render(context); }
        catch (error) {
          if (starting) throw error;
          options.onError?.(error);
        }
        options.releaseOpening?.();
        onHandoff?.(outcome);
      },
    });
  } catch (error) {
    dispose();
    throw error;
  }
  starting = false;
  return Object.freeze({ update, dispose });
}
