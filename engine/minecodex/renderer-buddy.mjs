// One drawing implementation for the editor and the isolated desktop renderer.
import '../../prototypes/minecodex-host/live-buddy.js';

const nativeControls = [
  'button', 'a', 'input', 'select', 'textarea', '[contenteditable]', '[role="button"]', '[role="menu"]',
  '[role="dialog"]', '[role="link"]', '[role="listbox"]', '[data-minecodex-todo]', '[data-app-shell-titlebar]',
  '[data-composer-surface-variant]', '.composer-surface-chrome', '[class*="_ComposerLayoutRoot_"]',
].join(',');

export function mountCompanion(body, layer, bitmap, scene, budget) {
  const doc = body.ownerDocument;
  const view = doc.defaultView;
  const pixels = bitmap?.width * bitmap?.height;
  // Large sheets still get the regular sprite renderer. Bound both the alpha
  // masks and per-frame work for imported themes with many duplicate layers.
  if (!pixels || pixels > 2048 * 2048 || pixels > budget.pixels || !budget.buddies) return null;
  budget.pixels -= pixels;
  budget.buddies--;
  const button = doc.createElement('button');
  button.type = 'button';
  button.setAttribute('data-minecodex-buddy', '');
  button.setAttribute('aria-label', '和小玩偶互动');
  button.dataset.state = scene.state;
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  button.append(canvas);
  body.append(button);
  const actor = new view.MineCodexBuddy.Buddy(canvas, bitmap, {
    ...layer.props, managed: true, accent: scene.accent, eyes: layer.asset.eyes,
  });
  actor.interactive(true);
  budget.canvases.push(canvas, actor.src);
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const { signal } = budget.events;
  let timer;
  const paint = seconds => actor.tick(seconds * 1000, { state: scene.state, reduced: motion.matches });
  paint.live = true;
  // Nothing rectangular sits between the user and Codex. Hit test the alpha
  // of the moving pose, and always leave native controls and selections alone.
  function hit(event) {
    if (!button.isConnected || event.target?.closest?.(nativeControls) ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        !actor.hit(event.clientX, event.clientY)) return false;
    return !button.checkVisibility || button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  function poke() {
    view.clearTimeout(timer);
    button.setAttribute('data-poked', '');
    if (!motion.matches) actor.poke();
    timer = view.setTimeout(() => button.removeAttribute('data-poked'), 850);
  }
  button.addEventListener('click', poke, { signal });
  doc.addEventListener('click', event => {
    if (event.defaultPrevented || !event.detail || event.button || !hit(event) || !doc.getSelection()?.isCollapsed) return;
    event.preventDefault();
    event.stopPropagation();
    poke();
  }, { capture: true, signal });
  doc.addEventListener('pointermove', event => {
    if (doc.hidden || event.buttons || !event.isPrimary) return;
    const over = hit(event);
    button.toggleAttribute('data-hover', over);
    if (motion.matches) return;
    actor.point(event.clientX, event.clientY);
    actor.sense(event, over);
  }, { passive: true, signal });
  const leave = () => button.removeAttribute('data-hover');
  doc.documentElement.addEventListener('pointerleave', leave, { signal });
  // The first scene paint happens before the canvas is attached. Establish
  // its pixel bounds on layout even if the next animation frame is delayed.
  // In reduced motion there is no running loop to handle subsequent resizes.
  const resize = new view.ResizeObserver(() => {
    if (!doc.hidden && (motion.matches || !actor.layout)) paint(0);
  });
  resize.observe(button);
  signal.addEventListener('abort', () => {
    resize.disconnect();
    view.clearTimeout(timer);
    actor.interactive(false);
  }, { once: true });
  return paint;
}

export const buddyStyles = `
[data-minecodex-buddy] {
  all: initial; display:block; position:relative; width:100%; height:100%;
  pointer-events:none; border-radius:30%; -webkit-app-region:no-drag;
}
[data-minecodex-buddy] canvas {
  display:block; position:absolute; left:-30%; top:-40%; width:160%; height:140%; pointer-events:none;
}
[data-minecodex-buddy]:focus-visible { outline:2px solid #88bfff; outline-offset:2px; }
[data-minecodex-buddy][data-hover] canvas { filter:drop-shadow(0 0 5px #ffffff80); }
[data-minecodex-buddy][data-poked] canvas { filter:drop-shadow(0 0 9px #fff9); }
`;
