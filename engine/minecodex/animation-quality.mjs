// Runs on the scene's existing animation clock. No extra frames or device identifiers.
const levels = ['eco', 'balanced', 'fine'];
const windowMs = 5000;

export function createAnimationQuality(view, work, preference) {
  const background = work.layers.some(l => l.visible && l.region !== 'launch' && l.type === 'particles' && l.props.speed > 0);
  const companion = work.layers.some(l => l.visible && l.region !== 'launch' && l.type === 'sprite' && l.props.live);
  // Balanced and fine are identical for a companion-only scene.
  const choices = background ? levels : companion ? ['eco', 'fine'] : ['fine'];
  let mode, revision, level, reason, display, settleUntil;
  let previous, elapsed, missed, total, slow, fast, cooldown, trial;
  let period = 1000 / 60;
  // Delay only the direction that proved unhelpful. Even after a failed
  // promotion we must still be able to shed load. Units are sampled windows.
  const backoff = { up: 0, down: 0 };
  const attempts = { up: 0, down: 0 };
  const intervals = [];
  function clearSamples() {
    elapsed = missed = total = 0;
    intervals.length = 0;
  }
  function interrupt() {
    previous = undefined;
    slow = fast = 0;
    clearSamples();
  }
  function restart() {
    level = mode === 'auto' ? 'fine' : mode;
    reason = mode !== 'auto' ? 'manual' : choices.length === 1 ? 'static' : 'sampling';
    trial = null;
    cooldown = 0;
    backoff.up = backoff.down = attempts.up = attempts.down = 0;
    period = 1000 / 60;
    interrupt();
  }
  function configure(next) {
    const value = next?.mode === 'auto' || levels.includes(next?.mode) ? next.mode : 'fine';
    if (value === mode && revision === next?.revision) return;
    mode = value;
    revision = next?.revision;
    restart();
  }
  function evaluate(loss, highLoad) {
    const threshold = highLoad ? .16 : .2;
    if (trial) {
      trial.samples.push(loss);
      if (trial.samples.length < 2) return;
      const after = (trial.samples[0] + loss) / 2;
      const improved = trial.down ? after < trial.before - .04 : after < threshold / 2;
      const direction = trial.down ? 'down' : 'up';
      if (!improved) {
        level = trial.original;
        backoff[direction] = [60, 180, 360][Math.min(2, attempts[direction]++)];
      } else {
        attempts[direction] = backoff[direction] = 0;
      }
      reason = improved ? (trial.down ? 'relief' : 'stable') : 'retained';
      trial = null;
      cooldown = improved ? 3 : 12;
      return;
    }
    if (backoff.up > 0) backoff.up--;
    if (backoff.down > 0) backoff.down--;
    if (cooldown > 0) { cooldown--; return; }
    slow = loss > threshold ? slow + 1 : 0;
    fast = loss < .025 ? fast + 1 : 0;
    const down = slow >= 3;
    const index = choices.indexOf(level);
    if ((down && !backoff.down && index > 0) || (!backoff.up && fast >= 6 && index < choices.length - 1)) {
      trial = { original: level, down, before: loss, samples: [] };
      level = choices[index + (down ? -1 : 1)];
      reason = down ? 'testing' : 'recovering';
      slow = fast = 0;
    } else if (loss <= threshold && level === 'fine') reason = 'stable';
  }
  function sample(now) {
    if (mode !== 'auto' || choices.length === 1) return;
    const w = view.innerWidth, h = view.innerHeight, scale = view.devicePixelRatio || 1;
    if (!display || w !== display.w || h !== display.h || scale !== display.scale) {
      // Layout jitter and ordinary resizes interrupt sampling without
      // discarding a proven level. A DPI change warrants a fresh assessment.
      if (!display || display.scale !== scale) restart();
      else {
        if (trial) { level = trial.original; trial = null; reason = 'retained'; }
        interrupt();
      }
      display = { w, h, scale };
      settleUntil = now + 1200;
    }
    if (now < settleUntil) return;
    const dt = now - previous;
    previous = now;
    if (!(dt > 0) || dt > 250) {
      interrupt();
      previous = now;
      return;
    }
    // Estimate the native interval from fast frames, not the 30 fps paint cap.
    if (intervals.length < 120) intervals.push(dt);
    elapsed += dt;
    const slots = Math.max(1, Math.round(dt / period));
    missed += slots - 1;
    total += slots;
    if (elapsed < windowMs) return;
    intervals.sort((a, b) => a - b);
    const estimate = Math.max(1000 / 240, Math.min(1000 / 60, intervals[Math.floor(intervals.length / 10)]));
    if (Math.abs(period - estimate) > 1.5) {
      period = estimate;
      interrupt();
      return;
    }
    evaluate(missed / total, w * h * scale * scale >= 4000000 && background && companion);
    clearSamples();
  }
  configure(preference);
  return {
    get level() { return level; }, configure, sample, interrupt,
    status() {
      return { mode, revision, level, reason: view.document.hidden ? 'hidden' :
        view.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : reason };
    },
  };
}
