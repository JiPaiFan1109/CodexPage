import { startSceneSession } from './scene-session.mjs';
import { createChatStateObserver, readActiveChatKey, readChatSignals } from './chat-state.mjs';
import { createSendButtonEffect, sendButtonStyles } from './football-send.mjs';

// The caller provides a dedicated, unattached overlay and the shared selector contract.
// getChatKey can identify a conversation when the host reuses the same route element.
// onChatScope can replay the current state synchronously before subscribing to changes.
export function connectRendererHost(work, root, contract, options = {}) {
  if (root?.nodeType !== 1 || root.parentNode || !root.ownerDocument.defaultView) {
    throw new TypeError('Expected a detached browser overlay');
  }
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const selectors = new Map(contract.selectors.map(({ key, selector }) => [key, selector]));
  const shellSelector = selectors.get('shell-main');
  const homeSelector = selectors.get('home-route');
  const chatSelector = selectors.get('thread-surface');
  const settingsSelector = selectors.get('settings-panel');
  const readChatKey = options.getChatKey ?? (() => readActiveChatKey(doc));
  const observeDesktopChat = !options.onChatScope && !options.getChatKey;
  const composerSelector = selectors.get('composer-chrome');
  const detectQuota = work.theme?.look === 'gallery-messi';
  const sendModule = work.layers.find(layer => layer.type === 'sendButton' && layer.visible !== false);
  const sendButton = composerSelector && sendModule ? createSendButtonEffect(doc, sendModule.props, work, options.resolveBitmap) : null;
  const sceneWork = sendModule ? { ...work, layers: work.layers.filter(layer => layer.type !== 'sendButton') } : work;
  root.setAttribute('data-minecodex-overlay', '');
  root.style.pointerEvents = 'none';
  // The root owns the lifecycle, while its two planes stack against the native content.
  const overlay = '[data-minecodex-overlay]';
  const background = '[data-minecodex-plane="background"]';
  const shellWithBackground = `:is(${shellSelector}):has(> ${overlay} > ${background} > [data-minecodex-region])`;
  const withoutWallpaper = `:root:not([data-dream-skin="active"]) ${shellWithBackground}`;
  const styles = doc.createElement('style');
  styles.textContent = `
    ${overlay} { display: contents; }
    ${overlay}:has(> [data-minecodex-plane="opening"]) {
      display: block; position: fixed; inset: 0; z-index: 2147483647;
      width: auto; height: auto; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
    }
    ${shellWithBackground} { isolation: isolate; }
    ${withoutWallpaper},
    ${withoutWallpaper} :is(${homeSelector}, ${chatSelector}),
    ${shellWithBackground} :is([class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background-color: transparent !important;
      background-image: none !important;
    }
  `;
  if (sendButton) styles.textContent += sendButtonStyles;
  root.append(styles);
  let active;
  let chatScope;
  let hostState = 'idle';
  let unsubscribe;
  let started = false;
  let frame = null;
  let hiddenRefresh = null;
  let disposed = false;

  function clear() {
    sendButton?.reset();
    try { resetChat(); }
    finally {
      try { active?.dispose(); }
      finally {
        active = undefined;
        root.remove();
      }
    }
  }

  const visible = node => !node.closest('[hidden]') &&
    (typeof node.checkVisibility !== 'function' || node.checkVisibility({ checkVisibilityCSS: true }));
  const findVisible = (parent, selector) => [...parent.querySelectorAll(selector)].find(visible);

  function resetChat() {
    chatScope = undefined;
    hostState = 'idle';
    const release = unsubscribe;
    unsubscribe = undefined;
    try { release?.(); }
    catch (error) { options.onError?.(error); }
  }

  function refresh() {
    const shell = findVisible(doc, shellSelector);
    const route = selector => shell?.matches(selector) ? shell : shell && findVisible(shell, selector);
    const home = Boolean(route(homeSelector));
    const chat = route(chatSelector);
    if (!shell || home === Boolean(chat) || findVisible(doc, settingsSelector)) {
      clear();
      return;
    }
    if (root.parentNode !== shell) clear();
    const key = chat && readChatKey(chat);
    const changedScope = chatScope?.node !== chat || !Object.is(chatScope?.key, key);
    if (changedScope) resetChat();
    const context = { scene: home ? 'home' : 'chat', hostState,
      time: doc.documentElement.matches(contract.appearanceSignal.dark) ? 'night' : 'day' };
    if (active) active.update(context);
    else {
      if (options.canMount && !options.canMount()) return;
      shell.append(root);
      try {
        active = startSceneSession(sceneWork, root, { ...options, context, playOpening: !started && options.playOpening !== false });
        started = true;
      } catch (error) {
        clear();
        throw error;
      }
    }
    if (changedScope && chat) {
      const scope = { node: chat, key, observe: observeDesktopChat && key && composerSelector ? createChatStateObserver() : null };
      chatScope = scope;
      const update = state => {
        try {
          if (chatScope !== scope || scope.failed || !chat.isConnected || !visible(chat) || !Object.is(readChatKey(chat), scope.key) ||
              findVisible(doc, settingsSelector) ||
              !['idle', 'thinking', 'done', 'error'].includes(state)) return false;
          active.update({ hostState: state });
          hostState = state;
          return true;
        } catch (error) {
          options.onError?.(error);
          return false;
        }
      };
      try {
        const release = options.onChatScope?.(update, chat);
        if (typeof release === 'function') {
          if (chatScope === scope) unsubscribe = release;
          else release();
        }
      } catch (error) {
        scope.failed = true;
        options.onError?.(error);
      }
    }
    if (chatScope?.observe) {
      const state = chatScope.observe(readChatSignals(shell, chat, composerSelector, visible, detectQuota));
      if (state !== hostState) {
        active.update({ hostState: state });
        hostState = state;
      }
    }
    if (sendButton) {
      if (sendModule.time && sendModule.time !== 'all' && sendModule.time !== context.time) sendButton.reset();
      else sendButton.refresh(shell, chat, composerSelector, visible);
    }
  }

  function flushRefresh() {
    frame = hiddenRefresh = null;
    if (disposed) return;
    try { refresh(); }
    catch (error) { options.onError?.(error); }
  }
  function cancelRefresh() {
    if (frame !== null) view.cancelAnimationFrame(frame);
    if (hiddenRefresh !== null) view.clearTimeout(hiddenRefresh);
    frame = hiddenRefresh = null;
  }
  function scheduleRefresh() {
    if (frame !== null || hiddenRefresh !== null || disposed) return;
    // A hidden Electron window can suspend animation frames while its shell initializes.
    if (doc.hidden) hiddenRefresh = view.setTimeout(flushRefresh, 0);
    else frame = view.requestAnimationFrame(flushRefresh);
  }
  function onVisibility() {
    if (frame === null && hiddenRefresh === null) return;
    cancelRefresh();
    scheduleRefresh();
  }
  const observer = new view.MutationObserver(records => {
    if (records.some(({ type, target }) => !root.contains(target) &&
      (type !== 'characterData' || target.parentElement?.closest('[role="alert"]')))) scheduleRefresh();
  });
  try {
    refresh();
    observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: detectQuota,
      attributeFilter: ['class', 'role', 'hidden', 'aria-hidden', 'aria-current', 'aria-label', 'aria-disabled', 'disabled', 'title',
        'data-testid', 'data-settings-panel-slug', 'data-app-action-sidebar-thread-id', 'data-local-conversation-final-assistant',
        'data-local-conversation-user-anchor', 'data-message-author-role'] });
    view.addEventListener('popstate', scheduleRefresh);
    doc.addEventListener('visibilitychange', onVisibility);
  } catch (error) {
    sendButton?.dispose();
    clear();
    throw error;
  }
  return Object.freeze({ refresh: scheduleRefresh, dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    view.removeEventListener('popstate', scheduleRefresh);
    doc.removeEventListener('visibilitychange', onVisibility);
    sendButton?.dispose();
    cancelRefresh();
    clear();
  } });
}
