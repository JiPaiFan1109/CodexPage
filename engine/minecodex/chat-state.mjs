// Renderer observations are scoped to the selected conversation and never read message text.
export function readActiveChatKey(document) {
  const rows = document.querySelectorAll('aside [data-app-action-sidebar-thread-id][aria-current="page"]');
  const keys = new Set([...rows].map(row => row.getAttribute('data-app-action-sidebar-thread-id')).filter(Boolean));
  return keys.size === 1 ? keys.values().next().value : undefined;
}

const quotaNoticeText = /^(?:error:\s*)?(?:you(?:['’]ve| have) (?:hit|reached) your usage limit\b|(?:你|您)?(?:已)?(?:达到|用完)(?:了)?(?:本次|当前|你的|您的)?(?:Codex\s*|Token\s*)?(?:使用)?(?:额度|上限)|(?:Codex\s*|Token\s*)?(?:使用)?额度(?:已耗尽|已用完))/iu;
export const userMessage = '[data-local-conversation-user-anchor], [data-message-author-role="user"]';
const messageBody = '[data-local-conversation-user-anchor],[data-local-conversation-final-assistant],[data-message-author-role="user"],[data-message-author-role="assistant"]';

// While an answer is written and the composer holds a draft, Codex offers to send that
// draft along in place of Stop. A message in its queue has a button of the same name,
// but with visible text.
const followUpLabel = /^(?:queue|steer|排队|引导|加入佇列|引導)$/i;
export const isFollowUpButton = button => followUpLabel.test(button.getAttribute('aria-label') ?? '') && !button.textContent.trim();

export function readChatSignals(shell, chat, composerSelector, visible, detectQuota = false) {
  const composers = [...shell.querySelectorAll(composerSelector)].filter(visible);
  if (composers.length !== 1) return null;
  const [composer] = composers;
  const buttons = [...composer.querySelectorAll('button, [role="button"]')].filter(visible);
  const stop = buttons.some(button => !button.matches(':disabled,[aria-disabled="true"]') &&
    ['data-testid', 'aria-label', 'title'].some(attribute =>
      /^(?:(?:composer[-_])?stop(?:[-_]button)?|stop (?:generating|response|generation)|停止(?:生成|响应)?)$/i
        .test(button.getAttribute(attribute) ?? '')));
  const finalMarkers = [...chat.querySelectorAll('[data-local-conversation-final-assistant]')].filter(visible);
  const quotaNotice = detectQuota
    ? [...shell.querySelectorAll('[role="alert"]')].find(alert => visible(alert) &&
      (chat.contains(alert) || composer.contains(alert)) && !alert.closest(messageBody) &&
      quotaNoticeText.test(alert.textContent.trim())) ?? null
    : null;
  return { composer, stop, followUp: !stop && buttons.some(isFollowUpButton),
    userCount: [...chat.querySelectorAll(userMessage)].filter(visible).length,
    finalCount: finalMarkers.length, finalMarker: finalMarkers.at(-1) ?? null, quotaNotice };
}

export function createChatStateObserver() {
  let generation; // what was there before the answer, unknown when it had already begun
  let previous;
  let state = 'idle';
  return signals => {
    if (!signals || previous?.composer !== signals.composer) {
      generation = previous = undefined;
      state = 'idle';
      if (!signals) return state;
    }
    // Codex shows the end of an old conversation first and adds the earlier turns at any time.
    if (generation?.first && signals.userCount > 1) generation = undefined;
    if (signals.stop) {
      if (!generation) {
        if (previous && !previous.stop && !previous.followUp) generation = previous;
        // Stop below the only message of a conversation belongs to its first answer.
        else if (signals.userCount === 1 && !signals.finalCount) generation = { ...signals, first: true };
      }
      state = 'thinking';
    } else if (signals.followUp && state === 'thinking') {
      // The answer goes on below the draft.
    } else if (previous && signals.quotaNotice &&
        (signals.quotaNotice !== (generation ?? previous).quotaNotice || state === 'error')) {
      state = 'error';
      generation = undefined;
    } else if (generation) {
      // Below a single message there is one answer. Several are an old conversation that is still being added.
      state = signals.finalCount > generation.finalCount && signals.finalMarker !== generation.finalMarker &&
        !(generation.first && signals.finalCount > 1) ? 'done' : 'idle';
      generation = undefined;
    } else if (state !== 'done') {
      state = 'idle';
    }
    previous = signals;
    return state;
  };
}
