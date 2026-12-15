// Both hosts use the same artwork, behaviour, gestures and hit masks.
import '../../prototypes/minecodex-host/buddy-art.js';
import '../../prototypes/minecodex-host/buddy-play.js';
import '../../prototypes/minecodex-host/buddy-controls.js';
import '../../prototypes/minecodex-host/live-buddy.js';

export function mountCompanion(body, layer, bitmap, scene, budget, positions = new Map()) {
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
  button.setAttribute('aria-description', '按回车或空格逗玩，方向键移动，Home 键回到原位，Shift 加 F10 打开互动菜单。');
  button.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight Home Shift+F10');
  button.dataset.state = scene.state;
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  button.append(canvas);
  body.append(button);
  const actor = new view.MineCodexBuddy.Buddy(canvas, bitmap, {
    ...layer.props, managed: true, builtin: layer.asset.builtin, accent: scene.accent, eyes: layer.asset.eyes,
  });
  if (!actor.ready) {
    actor.dispose();
    button.remove();
    budget.pixels += pixels;
    budget.buddies++;
    return null;
  }
  if (!positions.has(layer.id)) positions.set(layer.id, {});
  const memory = positions.get(layer.id);
  view.MineCodexControls.bind(actor,button,{ memory });
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const paint = seconds => actor.tick(seconds * 1000, { state: scene.state, reduced: motion.matches });
  paint.live = true;
  paint.interacting = () => scene.state !== 'idle' || actor.held || actor.pressing || actor.choosing ||
    actor.controls?.follow || actor.action || actor.fx.length || actor.t - actor.lastInterest < .6;
  budget.events.signal.addEventListener('abort', () => actor.dispose(), { once: true });
  return paint;
}

export const buddyStyles = `
[data-minecodex-buddy] {
  all:initial; display:block; position:relative; width:100%; height:100%;
  pointer-events:none; border-radius:32%; -webkit-app-region:no-drag;
}
[data-minecodex-buddy] canvas {
  display:block; position:absolute; left:-30%; top:-40%; width:160%; height:140%; pointer-events:none;
}
[data-minecodex-buddy]:focus-visible { outline:2px solid #88bfff; outline-offset:2px; box-shadow:0 0 0 4px #16234288; }
[data-minecodex-buddy][data-hover] canvas { filter:drop-shadow(0 1px 3px #fff6); }
[data-minecodex-buddy][data-carry] canvas { filter:drop-shadow(0 4px 6px #14223640); }
@media (prefers-reduced-motion:reduce) {
  [data-minecodex-buddy][data-poked] canvas { filter:drop-shadow(0 0 6px #ffcfdb); }
}
`;
