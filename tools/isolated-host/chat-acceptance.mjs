// Drives the composer of a receipt-verified isolated Codex page for acceptance.
// Only sends the fixed acceptance prompt; output carries structure, never chat text.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectVerifiedWorkTarget, sampleIsolatedChatStructure } from './work-acceptance.mjs';

export const ACCEPTANCE_PROMPT = '只回复 OK';

const COMPOSER = `(() => {
  const editors = [...document.querySelectorAll('[contenteditable="true"], textarea')]
    .filter(node => node.getClientRects().length && !node.closest('[aria-hidden="true"]'));
  return editors;
})()`;
const ACCEPTANCE_SCOPE = `(() => {
  const visibleButtons = [...document.querySelectorAll('button')].filter(button =>
    button.getClientRects().length && !button.closest('[aria-hidden="true"]'));
  const matches = pattern => visibleButtons.filter(button => pattern.test(button.getAttribute('aria-label') || ''));
  const project = matches(/^(?:切换项目：|Switch project: )acceptance-work$/i);
  const permission = matches(/^(?:更改权限|Change permissions)$/i);
  const send = matches(/^(?:发送|Send message)$/i);
  return {
    project: project.length === 1,
    permission: permission.length === 1 && /^(?:请求批准|Ask for approval)$/i.test(permission[0].innerText.trim()),
    send: send.length === 1 ? send[0] : null,
  };
})()`;

const QUOTA_EXHAUSTED = `/(?:you[’']re out of Codex and Work usage|Codex 和 Work 的用量已用完|Codex 和工作使用额度已用完)/i.test(document.body.innerText)`;

export async function describeComposer(session) {
  return session.evaluate(`(() => {
    const editors = ${COMPOSER};
    const scope = ${ACCEPTANCE_SCOPE};
    return { editorCount: editors.length, empty: editors.length === 1 && !(editors[0].innerText || editors[0].value || '').trim(),
      acceptanceProjectSelected: scope.project, requestsApproval: scope.permission, quotaExhausted: ${QUOTA_EXHAUSTED},
      sendEnabled: Boolean(scope.send && !scope.send.matches(':disabled,[aria-disabled="true"]')) };
  })()`);
}

export async function sendAcceptancePrompt(session) {
  const focused = await session.evaluate(`(() => {
    if (${QUOTA_EXHAUSTED}) return { ok: false, reason: 'quota-exhausted' };
    const scope = ${ACCEPTANCE_SCOPE};
    if (!scope.project || !scope.permission) return { ok: false, reason: 'scope' };
    const editors = ${COMPOSER};
    if (editors.length !== 1) return { ok: false, count: editors.length };
    const draft = (editors[0].innerText || editors[0].value || '').trim();
    if (draft && draft !== ${JSON.stringify(ACCEPTANCE_PROMPT)}) return { ok: false, reason: 'unexpected-draft' };
    editors[0].focus();
    return { ok: document.activeElement === editors[0] || editors[0].contains(document.activeElement), existingDraft: Boolean(draft) };
  })()`);
  if (!focused?.ok) throw new Error('Composer is not uniquely focusable: ' + JSON.stringify(focused));
  if (!focused.existingDraft) await session.send('Input.insertText', { text: ACCEPTANCE_PROMPT });
  const submitted = await session.evaluate(`(() => {
    if (${QUOTA_EXHAUSTED}) return 'quota-exhausted';
    const scope = ${ACCEPTANCE_SCOPE};
    const editors = ${COMPOSER};
    if (!scope.project || !scope.permission || !scope.send || scope.send.matches(':disabled') ||
        scope.send.getAttribute('aria-disabled') === 'true' || editors.length !== 1) return false;
    const editor = editors[0];
    if ((editor.innerText || editor.value || '').trim() !== ${JSON.stringify(ACCEPTANCE_PROMPT)}) return false;
    scope.send.click();
    return true;
  })()`);
  if (submitted === 'quota-exhausted') throw new Error('The account reached its usage limit before Send was clicked.');
  if (!submitted) throw new Error('The fixed draft was not submitted. Check the isolated project, approval mode and Send control.');
}

export async function startNewChat(session) {
  return session.evaluate(`(() => {
    const candidates = [...document.querySelectorAll('button')].filter(n => n.getClientRects().length &&
      /^(?:在 acceptance-work 中开始新聊天|Start a new chat in acceptance-work)$/i.test(n.getAttribute('aria-label') || ''));
    if (candidates.length === 1 && !candidates[0].matches(':disabled,[aria-disabled="true"]')) {
      candidates[0].click(); return 'clicked';
    }
    return 'missing';
  })()`);
}

export async function submitAndSample(session, { durationMs, report, submit = sendAcceptancePrompt, sample = sampleIsolatedChatStructure }) {
  const stop = new AbortController();
  let start;
  const firstSample = new Promise(resolve => { start = resolve; });
  const sampling = sample(session, { durationMs, signal: stop.signal, report(event) {
    report(event);
    if (event.phase === 'sample') start();
  } });
  try {
    await Promise.race([firstSample, sampling.then(() => { throw new Error('The observer ended before acquiring a baseline.'); })]);
    await submit(session);
    report({ phase: 'clicked-send', at: new Date().toISOString() });
    await sampling;
  } finally {
    stop.abort('submission-ended');
    await sampling.catch(() => {});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, port, browserId, duration] = process.argv.slice(2);
  const { session } = await connectVerifiedWorkTarget({ port: Number(port), browserId, timeoutMs: 20000 });
  try {
    if (mode === '--describe') console.log(JSON.stringify(await describeComposer(session)));
    else if (mode === '--send') { await sendAcceptancePrompt(session); console.log(JSON.stringify({ phase: 'clicked-send', at: new Date().toISOString() })); }
    else if (mode === '--send-and-sample') await submitAndSample(session, { durationMs: Number(duration), report: event => console.log(JSON.stringify(event)) });
    else if (mode === '--new-chat') console.log(JSON.stringify({ phase: 'new-chat', result: await startNewChat(session) }));
    else throw new Error('Unknown mode.');
  } finally { session.close(); }
}
