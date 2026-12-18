import { startSceneSession } from './scene-session.mjs';
import { createChatStateObserver, readActiveChatKey, readChatSignals } from './chat-state.mjs';
import { createSendButtonEffect, sendButtonStyles } from './football-send.mjs';
import { buddyStyles, mountCompanion } from './renderer-buddy.mjs';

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
  const sideSelector = selectors.get('left-panel') || 'aside.app-shell-left-panel';
  const hasBuddy = work.layers.some(layer => layer.visible !== false && layer.type === 'sprite' && layer.props.live);
  // One placement per layer for this work, across theme, state and route remounts.
  const positions = new Map();
  const attachBuddy = (...args) => mountCompanion(...args, positions);
  const detectQuota = hasBuddy || work.theme?.look === 'gallery-messi' ||
    work.layers.some(layer => layer.visible !== false && layer.react?.error && layer.react.error !== 'none');
  const sendModule = work.layers.find(layer => layer.type === 'sendButton' && layer.visible !== false);
  const sendButton = composerSelector && sendModule ? createSendButtonEffect(doc, sendModule.props, work, options.resolveBitmap) : null;
  let sceneWork = sendModule ? { ...work, layers: work.layers.filter(layer => layer.type !== 'sendButton') } : work;
  root.setAttribute('data-minecodex-overlay', '');
  root.style.pointerEvents = 'none';
  // The root owns the lifecycle, while its two planes stack against the native content.
  const overlay = '[data-minecodex-overlay]';
  const background = '[data-minecodex-plane="background"]';
  const withLayers = `:has(> ${overlay} > ${background} > [data-minecodex-region])`;
  const shellWithBackground = `:is(${shellSelector})${withLayers}`;
  const withoutWallpaper = `:root:not([data-dream-skin="active"]) ${shellWithBackground}`;
  // Recent desktop builds paint main and the left rail in independent stacking contexts.
  // A single fixed plane under their common frame keeps one crop across the divider.
  const framed = `:is([data-app-shell-frame], body)${withLayers}`;
  const greeting = ':is([class*="Greeting-"], [class*="_Greeting_"]):has([data-testid="home-icon"])';
  const rail = Math.min(.62, Math.max(0, (work.theme?.sideA ?? .7) * .66));
  const lightArtwork = work.theme?.ink === 'light';
  const styles = doc.createElement('style');
  styles.textContent = `
    ${overlay} { display: contents; }
    @container mcTodo (height < 94px) {
      ${overlay} [data-minecodex-todo] { visibility: hidden; }
    }
    ${overlay}:has(> [data-minecodex-plane="opening"]) {
      display: block; position: fixed; inset: 0; z-index: 2147483647;
      width: auto; height: auto; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
    }
    ${shellWithBackground} { isolation: isolate; }
    ${framed} {
      isolation: isolate;
      --mc-ink-base: 251 252 255;
      --mc-rail-tint: ${lightArtwork ? rail : Math.max(.61, rail + .09)};
    }
    :is(${contract.appearanceSignal.dark}, html[data-theme="dark"], html[data-dream-shell="dark"]) ${framed} {
      --mc-ink-base: 9 12 24;
      --mc-rail-tint: ${lightArtwork ? Math.max(.63, rail) : rail};
    }
    ${framed} :is([data-app-shell-surface-backing], ${shellSelector}, ${homeSelector}, ${chatSelector},
                 [class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background: transparent !important;
    }
    ${framed} :is(${sideSelector}, [data-ds-part="sidebar"]) {
      background: rgb(var(--mc-ink-base) / var(--mc-rail-tint)) !important;
    }
    ${framed} :is([data-app-shell-titlebar], [data-ds-part="header"]) {
      background: rgb(var(--mc-ink-base) / .32) !important;
    }
    ${framed} > [class*="--header-tint"] {
      background: rgb(var(--mc-ink-base) / .55) !important;
    }
    ${framed}:has(> ${overlay}[data-minecodex-scene="chat"]) :is(${shellSelector}) {
      background: rgb(var(--mc-ink-base) / .56) !important;
    }
    ${withoutWallpaper},
    ${withoutWallpaper} :is(${homeSelector}, ${chatSelector}),
    ${shellWithBackground} :is([class*="WorkspaceContent-"], [class*="_WorkspaceContent_"]) {
      background-color: transparent !important;
      background-image: none !important;
    }
  `;
  // Project switching is part of the native greeting on some builds.
  // Hide decorative artwork only, never its interactive equivalents.
  const welcome = `${framed}:has(> ${overlay}[data-minecodex-scene="home"]) ${greeting}`;
  const icon = selectors.get('home-icon') || '[data-testid="home-icon"]';
  if (work.theme?.hideGreeting) {
    // A text-only work or the direct shell mount has no framed background.
    // Scope by live home scene and route rather than the hashed greeting class.
    const parent = `:is([data-app-shell-frame], body, ${shellSelector}):has(> ${overlay}[data-minecodex-scene="home"])`;
    const route = `:is(${parent} ${homeSelector}, ${parent}:is(${homeSelector}))`;
    const action = ':is(button, a, input, select, textarea, summary, [role="button"], [role="link"], [aria-haspopup], [onclick], [contenteditable="true"])';
    const decorative = `${icon}:not(${action}, [tabindex], ${action} *, :has(${action}, [tabindex]))`;
    const controls = `${welcome} div:has(> ${icon} + .heading-xl)`;
    const project = `${controls}:has(> .heading-xl ${action})`;
    styles.textContent += `
      ${route} ${decorative}:not(:is(aside, dialog, [role="dialog"], [role="menu"], ${composerSelector}) *) { display: none !important; }
      ${welcome}:has(${icon} + .heading-xl):not(:has(section:not(:empty))) { padding-bottom: 24px !important; }
      ${welcome}:not(:has(section:not(:empty))) div:has(> ${icon} + .heading-xl) {
        translate: 0 clamp(24px, 5vh, 56px);
      }
      ${project} {
        flex-direction: row; width: fit-content; max-width: min(56vw, 100%); gap: 6px; align-items: center;
        background: rgb(var(--mc-ink-base) / .58); border-radius: 18px; padding: 5px 11px;
        backdrop-filter: blur(12px);
      }
      ${controls} > .heading-xl:not(${action}) { font-size: 0; line-height: 0; min-width: 0; }
      ${controls} > .heading-xl:not(${action}):not(:has(${action})) { display: none; }
      ${controls} > .heading-xl ${action} {
        font-size: 13px !important; line-height: 20px !important; min-height: 24px; max-width: 100%;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
    `;
  } else {
    styles.textContent += `
      ${welcome} :is(${icon}, ${icon} + .heading-xl) {
        color: ${lightArtwork ? '#352d26' : '#f9fbff'};
        text-shadow: 0 1px 5px ${lightArtwork ? '#fff9' : '#000d'};
      }
    `;
  }
  if (sendButton) styles.textContent += sendButtonStyles;
  if (hasBuddy) styles.textContent += buddyStyles;
  root.append(styles);
  let active;
  let chatScope;
  let hostState = 'idle';
  let unsubscribe;
  let started = false;
  let failedStart;
  let frame = null;
  let hiddenRefresh = null;
  let disposed = false;
  let mountedShell;
  let resize;
  let observedComposer;
  let observedTitlebar;

  function measure() {
    if (!mountedShell || !root.isConnected) return;
    const { left, top } = mountedShell.getBoundingClientRect();
    const safeTop = Math.max(0, top, observedTitlebar?.getBoundingClientRect().bottom ?? 0) + 10;
    const input = observedComposer?.getBoundingClientRect();
    const safeBottom = (input?.height ? Math.min(input.top, view.innerHeight) : view.innerHeight) - 8;
    const set = (name, n) => {
      const value = `${Math.round(n * 100) / 100}px`;
      if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    };
    set('--minecodex-sidebar-width', Math.max(0, Math.min(view.innerWidth, left)));
    set('--minecodex-widget-top', safeTop);
    set('--minecodex-widget-bottom', safeBottom);
    root.toggleAttribute('data-compact-widgets', safeBottom - safeTop < 380);
  }

  function observeBounds() {
    const titlebar = root.parentElement.querySelector('[data-app-shell-titlebar], [data-app-shell-header-edge-scroll]');
    const input = composerSelector && findVisible(mountedShell, composerSelector);
    const composer = input?.closest('[class*="ComposerChrome-"], [class*="_ComposerChrome_"]') ?? input;
    if (composer === observedComposer && titlebar === observedTitlebar && root.style.getPropertyValue('--minecodex-widget-top')) return;
    if (observedComposer) resize?.unobserve(observedComposer);
    if (observedTitlebar) resize?.unobserve(observedTitlebar);
    observedComposer = composer;
    observedTitlebar = titlebar;
    if (composer) resize?.observe(composer);
    if (titlebar) resize?.observe(titlebar);
    measure();
  }

  function clear() {
    resize?.disconnect();
    resize = undefined;
    observedComposer = observedTitlebar = undefined;
    for (const name of ['sidebar-width', 'widget-top', 'widget-bottom']) root.style.removeProperty('--minecodex-' + name);
    root.removeAttribute('data-compact-widgets');
    mountedShell = undefined;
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
      failedStart = undefined;
      return;
    }
    const parent = shell.closest('[data-app-shell-frame]') ??
      (doc.querySelector(sideSelector) && !shell.querySelector(sideSelector) ? doc.body : shell);
    if (root.parentNode !== parent || mountedShell !== shell) clear();
    const key = chat && readChatKey(chat);
    const changedScope = chatScope?.node !== chat || !Object.is(chatScope?.key, key);
    if (changedScope) resetChat();
    const context = { scene: home ? 'home' : 'chat', hostState,
      time: doc.documentElement.matches(contract.appearanceSignal.dark) ? 'night' : 'day' };
    let drawn = true;
    if (active) {
      // Continue observing chat signals even after a failed update. A new
      // host state can make a previously over-budget plan admissible.
      drawn = active.update(context);
    } else {
      if (failedStart?.shell === shell && failedStart.scene === context.scene && failedStart.time === context.time) return;
      failedStart = undefined;
      if (options.canMount && !options.canMount()) return;
      parent.append(root);
      mountedShell = shell;
      if (view.ResizeObserver) {
        resize = new view.ResizeObserver(measure);
        resize.observe(shell);
        if (parent !== shell) resize.observe(parent);
      }
      try {
        active = startSceneSession(sceneWork, root, { ...options, context, mountCompanion: attachBuddy, playOpening: !started && options.playOpening !== false });
        started = true;
      } catch (error) {
        failedStart = { shell, ...context };
        clear();
        throw error;
      }
    }
    if (drawn && root.dataset.minecodexScene !== context.scene) root.dataset.minecodexScene = context.scene;
    observeBounds();
    if (changedScope && chat) {
      const scope = { node: chat, key, observe: observeDesktopChat && key && composerSelector ? createChatStateObserver() : null };
      chatScope = scope;
      const update = state => {
        try {
          if (chatScope !== scope || scope.failed || !chat.isConnected || !visible(chat) || !Object.is(readChatKey(chat), scope.key) ||
              findVisible(doc, settingsSelector) ||
              !['idle', 'thinking', 'done', 'error'].includes(state)) return false;
          hostState = state;
          // An explicit scope event may retry a transient failure. Automatic frames cannot.
          return active.update({ hostState: state }, { retry: true });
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
        hostState = state;
        active.update({ hostState: state });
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
  function updateLayers(next) {
    if (disposed) return false;
    const nextScene = sendModule ? { ...next, layers: next.layers.filter(layer => layer.type !== 'sendButton') } : next;
    if (active && !active.replaceWork(nextScene)) return false;
    sceneWork = nextScene;
    failedStart = undefined;
    scheduleRefresh();
    return true;
  }
  return Object.freeze({ refresh: scheduleRefresh, updateLayers, dispose() {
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
