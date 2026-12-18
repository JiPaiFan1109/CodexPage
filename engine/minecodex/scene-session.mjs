import { playLaunch } from './launch.mjs';
import { mount, planAnimatedLayers } from './static-layers.mjs';
import { validateWork } from './schema.mjs';

// The host owns the dedicated root and supplies verified scene and status changes.
export function startSceneSession(input, root, options = {}) {
  const result = validateWork(input);
  if (!result.ok) throw new TypeError(result.errors[0]);
  let work = result.work;
  const { resolveBitmap, resolveVideo, lastDay, markPlayed, onHandoff, now = () => new Date(), todoStore } = options;
  let context = { scene: 'home', time: 'day', hostState: 'idle' };
  // Keep the last requested input separate from the last successfully drawn
  // context. MutationObserver may send the same failing input every frame.
  let failed;
  const same = (a, b) => a && a.scene === b.scene && a.time === b.time && a.hostState === b.hostState;
  let active;
  let launch;
  let disposed = false;
  let starting = true;
  let handedOff = false;

  function render(next, transition) {
    const plan = planAnimatedLayers(work, { ...next, now: now() });
    if (active) active.update(plan, transition);
    else active = mount(plan, root, { resolveBitmap, resolveVideo, readTime: now, todo: todoStore, mountCompanion: options.mountCompanion,
      quality: options.quality });
  }

  function validated(changes) {
    const next = { ...(failed ?? context) };
    for (const key of ['scene', 'time', 'hostState']) {
      if (Object.hasOwn(changes, key)) next[key] = changes[key];
    }
    if (!['home', 'chat'].includes(next.scene) || !['day', 'night'].includes(next.time) ||
        !['idle', 'thinking', 'done', 'error'].includes(next.hostState)) throw new RangeError('Invalid MineCodex host context');
    return next;
  }

  function update(changes, { retry = false } = {}) {
    if (disposed) return;
    const next = validated(changes);
    if (!retry && same(failed, next)) return false;
    failed = undefined;
    if (same(context, next)) return true;
    try {
      if (active || handedOff) render(next, { carry: next.scene === context.scene, restartReaction: next.hostState !== context.hostState });
      context = next;
      return true;
    } catch (error) {
      failed = next;
      throw error;
    }
  }

  function replaceWork(nextWork) {
    if (disposed) return false;
    const previous = work;
    const next = failed ?? context;
    work = nextWork;
    try {
      if (active || handedOff) render(next, { carry: next.scene === context.scene });
      context = next;
      failed = undefined;
      return true;
    } catch (error) {
      work = previous;
      throw error;
    }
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
        handedOff = true;
        try { render(context); }
        catch (error) {
          if (starting) throw error;
          failed = context;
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
  return Object.freeze({ update, replaceWork, dispose });
}
