import sendMarks from './send-marks.cjs';
import { isFollowUpButton, userMessage } from './chat-state.mjs';
// These are the existing MineCodex glyphs. The native button owns its action.
const glyphs = {
  arrow: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  ball: '<circle cx="12" cy="12" r="8"/><path d="m12 8 4 3-1.5 4.5h-5L8 11zM12 8V4m4 7 3.7-1m-5.2 5.5 2.5 3m-7.5-3-2.5 3M8 11 4.3 10"/>',
  plane: '<path d="M3 11L21 4l-6 17-3.5-7zM11.5 14L21 4"/>',
  bolt: '<path d="m13 3-8 11h6l-1 7 9-11h-6z"/>',
  drop: '<path d="M12 3.2c3.4 4.3 6 7.6 6 10.8a6 6 0 0 1-12 0c0-3.2 2.6-6.5 6-10.8z"/><path d="M9.2 14.6a2.9 2.9 0 0 0 2.6 2.7"/>',
  flag: '<path d="M5 21V4M5 4h14v10H5"/><path fill="currentColor" stroke="none" d="M5 4h3.5v3.33H5zM12 4h3.5v3.33H12zM8.5 7.33H12v3.34H8.5zM15.5 7.33H19v3.34h-3.5zM5 10.67h3.5V14H5zM12 10.67h3.5V14H12z"/>',
  term: '<path d="M5 7l5 5-5 5M12.5 17.5H19"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
};
const FOOTBALL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><clipPath id="c"><circle cx="12" cy="12" r="9.4"/></clipPath></defs><circle cx="12" cy="12" r="9.4" fill="#fff"/><g clip-path="url(#c)"><path fill="#16202a" d="M12 8.7L15.14 10.98L13.94 14.67L10.06 14.67L8.86 10.98zM12 5.4L8.77 3.05L10 -0.75L14 -0.75L15.23 3.05zM18.28 9.96L19.51 6.16L23.51 6.16L24.74 9.96L21.51 12.31zM15.88 17.34L19.88 17.34L21.11 21.14L17.88 23.49L14.64 21.14zM8.12 17.34L9.36 21.14L6.12 23.49L2.89 21.14L4.12 17.34zM5.72 9.96L2.49 12.31L-0.74 9.96L0.49 6.16L4.49 6.16z"/><path fill="none" stroke="#16202a" d="M12 8.7L12 5.4M15.14 10.98L18.28 9.96M13.94 14.67L15.88 17.34M10.06 14.67L8.12 17.34M8.86 10.98L5.72 9.96"/></g><circle cx="12" cy="12" r="9.4" fill="none" stroke="#16202a" stroke-width="1.1"/></svg>';
const sendLabel = /^(?:(?:composer[-_])?(?:send|submit)(?:[-_]button)?|send message|发送(?:消息)?|傳送(?:訊息)?)$/i;
const stopLabel = /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i;

const labels = ['data-testid', 'aria-label', 'title'];
const matchesLabel = (button, pattern) => labels.some(attribute => pattern.test(button.getAttribute(attribute) ?? ''));

export const sendButtonStyles = `
  [data-minecodex-send-button]:not(:disabled,[aria-disabled="true"]) { background: var(--minecodex-send-fill) !important; border-radius:var(--minecodex-curve,50%) !important;box-shadow: inset 0 1px 0 #ffffff40,inset 0 -1px 1px #0002; }
  [data-minecodex-send-glyph] { background: center / contain no-repeat var(--minecodex-send-image); }
  [data-minecodex-send-glyph] > * { visibility: hidden; }
`;

function imageForButton(doc, props, color, resolveBitmap) {
  if (sendMarks.get(props.icon)) return 'url("data:image/svg+xml,' + encodeURIComponent(sendMarks.svg(props.icon,color)) + '")';
  const bitmap = props.icon === 'image' && resolveBitmap?.(props.asset);
  if (bitmap) {
    try {
      const thumb = doc.createElement('canvas');
      const scale = 64 / Math.max(bitmap.width, bitmap.height);
      thumb.width = Math.max(1, Math.round(bitmap.width * scale));
      thumb.height = Math.max(1, Math.round(bitmap.height * scale));
      thumb.getContext('2d').drawImage(bitmap, 0, 0, thumb.width, thumb.height);
      return `url("${thumb.toDataURL('image/png')}")`;
    } catch { /* The arrow remains available if the bitmap cannot be read. */ }
  }
  if (props.icon === 'ball') return `url("data:image/svg+xml,${encodeURIComponent(FOOTBALL)}")`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${props.icon === 'ball' ? '#f5faff' : 'none'}" stroke="${color}" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${Object.hasOwn(glyphs, props.icon) ? glyphs[props.icon] : glyphs.arrow}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function createSendButtonEffect(doc, props, work, resolveBitmap) {
  const view = doc.defaultView;
  const color = (value, fallback) => {
    const v = typeof value === 'string' && value.startsWith('@')
      ? (value === '@accent' ? work.theme.accent : work.palette?.find(item => item.id === value.slice(1))?.v)
      : value;
    return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
  };
  const glyph = imageForButton(doc, props, color(props.color, '#ffffff'), resolveBitmap);
  const fill = color(props.color2, '#3564dc');
  const spinning = props.icon === 'ball';
  let button, icon, composer, pending, effect;
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const clearEffect = () => {
    if (!effect) return;
    for (const animation of effect.getAnimations({ subtree: true })) animation.cancel();
    effect.remove();
    effect = undefined;
  };
  function playFeedback(rect) {
    const mode = props.feedback;
    if (mode === 'none' || doc.hidden || motion.matches) return;
    clearEffect();
    const size = Math.min(rect.width, rect.height);
    if (size <= 0) return;
    // Keep effects separate from the host's own button, which may already be a stop control.
    const node = doc.createElement('span');
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('data-minecodex-send-feedback', mode);
    if (spinning && (mode === 'flight' || mode === 'kick')) node.setAttribute('data-minecodex-ball-flight', '');
    Object.assign(node.style, {
      position: 'fixed', pointerEvents: 'none', zIndex: '2147483646',
      left: rect.left + 'px', top: rect.top + 'px', width: size + 'px', height: size + 'px',
    });
    doc.body.append(node);
    effect = node;
    const animations = [];
    function animate(style, frames, duration, delay = 0, easing = 'cubic-bezier(.2,.66,.25,1)') {
      const part = doc.createElement('span');
      Object.assign(part.style, { position: 'absolute', inset: '0', pointerEvents: 'none', ...style });
      node.append(part);
      const animation = part.animate(frames, { duration, delay, easing, fill: 'both' });
      animations.push(animation.finished);
    }
    const image = { background: 'center / contain no-repeat ' + glyph };
    const ring = delay => animate({ border: '1.5px solid ' + fill, borderRadius: '50%' }, [
      { transform: 'scale(.85)', opacity: .9 }, { transform: 'scale(3.4)', opacity: 0 },
    ], 720, delay);
    if (mode === 'flight' || mode === 'kick') {
      const kick = mode === 'kick';
      const dx = -Math.min(340, size * 11, rect.left);
      const dy = -Math.min(240, size * 8, rect.top);
      const frames = Array.from({ length: 15 }, (_, i) => {
        const p = i / 14, t = 1 - (1 - p) ** 1.7;
        return {
          transform: `translate(${dx*t}px,${dy*(2*t-t*t)}px) rotate(${(kick ? -900 : -24)*t}deg) scale(${1-(kick ? .55 : .45)*t})`,
          opacity: Math.min(1, (1 - p) / .18), offset: p,
        };
      });
      if (kick) {
        ring(0);
        [.45, .26, .13].forEach((alpha, i) => animate({ ...image, filter: 'blur(1px)' },
          frames.map(f => ({ ...f, opacity: f.opacity * alpha })), 640, 90 + (i + 1) * 40, 'linear'));
      }
      animate(image, frames, kick ? 640 : 620, kick ? 90 : 0, 'linear');
    } else if (mode === 'ripple') {
      [0, 140, 280].forEach(ring);
      animate(image, [{ transform: 'none' }, { transform: 'translateY(-80%) scale(.7)', offset: .5 },
        { transform: 'translateY(-30%) scale(.4)', opacity: 0 }], 420);
    } else if (mode === 'sparks') {
      ring(0);
      for (let i = 0; i < 12; i++) {
        const x = (Math.random() - .5) * size * 2.6, y = -size * (1.3 + Math.random() * 1.8);
        animate({ inset: '45%', borderRadius: '50%', background: i % 3 ? fill : '#fff6d6', boxShadow: '0 0 6px ' + fill },
          [{ transform: 'none', opacity: 1 }, { transform: `translate(${x}px,${y}px)`, opacity: 0 }],
          700 + Math.random() * 300, Math.random() * 90);
      }
    } else if (mode === 'glitch') {
      for (const dir of [-1, 1]) {
        animate({ background: dir < 0 ? '#ff3b6b' : '#3cf0ff', webkitMask: 'center / contain no-repeat ' + glyph }, [
          { transform: `translateX(${dir*3}px)`, opacity: .9 },
          { transform: `translateX(${dir*-4}px) skewX(${dir*14}deg)`, opacity: .8 },
          { transform: `translate(${dir*5}px,-2px)`, opacity: .6 },
          { transform: `translateX(${dir*2}px)`, opacity: 0 },
        ], 340, 0, 'steps(4)');
      }
    } else {
      animate(image, [{ transform: 'scale(.9)', opacity: 1 },
        { transform: 'translateY(-55%) scale(1.22)', opacity: 1, offset: .48 },
        { transform: 'translateY(-74%) scale(1)', opacity: 0 }], 320);
    }
    Promise.allSettled(animations).then(() => {
      node.remove();
      if (effect === node) effect = undefined;
    });
  }

  function observeClick(event) {
    if (button?.contains(event.target) && event.button === 0) expectSend(event);
  }
  // Enter sends as well. Whether it did, or only added a line, shows in the conversation.
  function observeKey(event) {
    if (event.key !== 'Enter' || event.repeat || event.isComposing || event.shiftKey || event.altKey) return;
    if (composer?.contains(event.target.closest?.('textarea, [contenteditable="true"]') ?? null)) expectSend(event);
  }
  function expectSend(event) {
    if (props.feedback === 'none' || !icon || !button || !event.isTrusted ||
        button.matches(':disabled,[aria-disabled="true"]')) return;
    // The button that queues a draft stands in for Stop, which comes back without a new message.
    pending = { rect: icon.getBoundingClientRect(), count: lastCount, stop: lastStop || isFollowUpButton(button),
      until: view.performance.now() + 1600 };
  }

  let lastCount = 0, lastStop = false;
  function restoreIcon() {
    icon?.removeAttribute('data-minecodex-send-glyph');
    icon?.removeAttribute('data-minecodex-ball-icon');
    icon?.style.removeProperty('--minecodex-send-image');
    button?.removeAttribute('data-minecodex-send-button');
    button?.style.removeProperty('--minecodex-send-fill');
    button?.style.removeProperty('--minecodex-curve');
  }
  function refresh(shell, chat, composerSelector, visible) {
    const wrappers = [...shell.querySelectorAll(composerSelector)].filter(visible);
    const controls = new Set(wrappers.flatMap(wrapper => [...wrapper.querySelectorAll('button,[role="button"]')].filter(visible)));
    const candidates = [...controls].filter(control => (matchesLabel(control, sendLabel) || isFollowUpButton(control)) &&
      !matchesLabel(control, stopLabel));
    const next = candidates.length === 1 ? candidates[0] : undefined;
    const nativeGlyphs = next?.querySelectorAll('svg');
    const nextIcon = nativeGlyphs?.length === 1 ? nativeGlyphs[0] : undefined;
    // A host that is being replaced clears the marks of the native button it shared with this one.
    if (icon !== nextIcon || button !== next || (nextIcon && !nextIcon.hasAttribute('data-minecodex-send-glyph'))) {
      restoreIcon();
      if (nextIcon) {
        nextIcon.setAttribute('data-minecodex-send-glyph', props.icon);
        if (spinning) nextIcon.setAttribute('data-minecodex-ball-icon', '');
        nextIcon.style.setProperty('--minecodex-send-image', glyph);
        next.setAttribute('data-minecodex-send-button', '');
        next.style.setProperty('--minecodex-send-fill', fill);
        next.style.setProperty('--minecodex-curve', (sendMarks.get(props.icon)?.radius??50)+'%');
      }
      icon = nextIcon;
    }
    button = next;
    composer = next && wrappers.find(wrapper => wrapper.contains(next));
    lastCount = chat ? [...chat.querySelectorAll(userMessage)].filter(visible).length : 0;
    lastStop = [...controls].some(control => matchesLabel(control, stopLabel) && !control.matches(':disabled,[aria-disabled="true"]'));
    if (pending) {
      if (view.performance.now() > pending.until) pending = undefined;
      else if (lastCount > pending.count || (lastStop && !pending.stop)) {
        const { rect } = pending;
        pending = undefined;
        playFeedback(rect);
      }
    }
  }

  const cancelReducedMotion = () => {
    if (motion.matches || doc.hidden) {
      pending = undefined;
      clearEffect();
    }
  };
  doc.addEventListener('visibilitychange', cancelReducedMotion);
  doc.addEventListener('click', observeClick, { capture: true, passive: true });
  doc.addEventListener('keydown', observeKey, { capture: true, passive: true });
  motion.addEventListener('change', cancelReducedMotion);
  function reset() {
    restoreIcon();
    button = icon = composer = pending = undefined;
    lastCount = 0;
    lastStop = false;
    clearEffect();
  }
  return { refresh, reset, dispose() {
    reset();
    doc.removeEventListener('click', observeClick, true);
    doc.removeEventListener('keydown', observeKey, true);
    motion.removeEventListener('change', cancelReducedMotion);
    doc.removeEventListener('visibilitychange', cancelReducedMotion);
  } };
}
