// Renderer observations are scoped to the selected conversation and never read message text.
export function readActiveChatKey(document) {
  const rows = document.querySelectorAll('aside [data-app-action-sidebar-thread-id][aria-current="page"]');
  const keys = new Set([...rows].map(row => row.getAttribute('data-app-action-sidebar-thread-id')).filter(Boolean));
  return keys.size === 1 ? keys.values().next().value : undefined;
}

const quotaNoticeText = /^(?:error:\s*)?(?:you(?:['’]ve| have) (?:hit|reached) your usage limit\b|(?:你|您)?(?:已)?(?:达到|用完)(?:了)?(?:本次|当前|你的|您的)?(?:Codex\s*|Token\s*)?(?:使用)?(?:额度|上限)|(?:Codex\s*|Token\s*)?(?:使用)?额度(?:已耗尽|已用完))/iu;
const messageBody = '[data-local-conversation-user-anchor],[data-local-conversation-final-assistant],[data-message-author-role="user"],[data-message-author-role="assistant"]';

export function readChatSignals(shell, chat, composerSelector, visible, detectQuota = false) {
  const composers = [...shell.querySelectorAll(composerSelector)].filter(visible);
  if (composers.length !== 1) return null;
  const [composer] = composers;
  const stop = [...composer.querySelectorAll('button, [role="button"]')].some(button =>
    visible(button) && !button.matches(':disabled,[aria-disabled="true"]') &&
    ['data-testid', 'aria-label', 'title'].some(attribute =>
      /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i
        .test(button.getAttribute(attribute) ?? '')));
  const finalMarkers = [...chat.querySelectorAll('[data-local-conversation-final-assistant]')].filter(visible);
  const quotaNotice = detectQuota
    ? [...shell.querySelectorAll('[role="alert"]')].find(alert => visible(alert) &&
      (chat.contains(alert) || composer.contains(alert)) && !alert.closest(messageBody) &&
      quotaNoticeText.test(alert.textContent.trim())) ?? null
    : null;
  return { composer, stop, finalCount: finalMarkers.length, finalMarker: finalMarkers.at(-1) ?? null, quotaNotice };
}

export function createChatStateObserver() {
  let generation;
  let previous;
  let state = 'idle';
  return signals => {
    if (!signals || previous?.composer !== signals.composer) {
      generation = undefined;
      previous = signals;
      state = 'idle';
      return state;
    }
    if (signals.stop) {
      if (previous && !previous.stop) generation = previous;
      if (generation) state = 'thinking';
    } else if (signals.quotaNotice &&
        (signals.quotaNotice !== (generation ?? previous).quotaNotice || state === 'error')) {
      state = 'error';
      generation = undefined;
    } else if (generation) {
      state = signals.finalCount > generation.finalCount && signals.finalMarker !== generation.finalMarker ? 'done' : 'idle';
      generation = undefined;
    } else if (state === 'error') {
      state = 'idle';
    }
    previous = signals;
    return state;
  };
}
