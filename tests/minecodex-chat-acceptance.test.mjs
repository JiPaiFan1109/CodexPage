import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { ACCEPTANCE_PROMPT, describeComposer, sendAcceptancePrompt, submitAndSample } from '../tools/isolated-host/chat-acceptance.mjs';

test('the fixed prompt is submitted only by the enabled Send control in the isolated project', async () => {
  for (const mode of ['ready', 'existing-draft', 'unexpected-draft', 'disabled', 'different-project', 'full-access', 'quota-exhausted', 'quota-exhausted-after-input']) {
    let clicks = 0;
    let typed = 0;
    const visible = { getClientRects: () => [{}], closest: () => null };
    const button = (label, innerText = '') => ({ ...visible, innerText,
      getAttribute: name => name === 'aria-label' ? label : null });
    const send = { ...button('发送'), matches: () => mode === 'disabled', click() { clicks++; } };
    const editor = { ...visible, innerText: '', focus() { document.activeElement = editor; } };
    if (mode === 'existing-draft') editor.innerText = ACCEPTANCE_PROMPT;
    if (mode === 'unexpected-draft') editor.innerText = 'Unrelated draft';
    const quotaText = mode === 'quota-exhausted-after-input' ? 'You’re out of Codex and Work usage' : 'Codex 和工作使用额度已用完';
    const document = { body: { innerText: mode === 'quota-exhausted' ? quotaText : '' }, querySelectorAll(selector) {
      if (selector === 'button') return [button(mode === 'different-project' ? '切换项目：other' : '切换项目：acceptance-work'),
        button('更改权限', mode === 'full-access' ? '完全访问' : '请求批准'), send];
      return [editor];
    } };
    const session = { evaluate: source => runInNewContext(source, { document }), async send(method, { text }) {
      assert.equal(method, 'Input.insertText');
      assert.equal(text, ACCEPTANCE_PROMPT);
      editor.innerText = text;
      if (mode === 'quota-exhausted-after-input') document.body.innerText = quotaText;
      typed++;
    } };
    assert.equal((await describeComposer(session)).quotaExhausted, mode === 'quota-exhausted');
    if (['ready', 'existing-draft'].includes(mode)) await sendAcceptancePrompt(session);
    else await assert.rejects(sendAcceptancePrompt(session));
    assert.equal(clicks, ['ready', 'existing-draft'].includes(mode) ? 1 : 0);
    assert.equal(typed, ['ready', 'disabled', 'quota-exhausted-after-input'].includes(mode) ? 1 : 0);
  }
});

test('submission waits for a read-only baseline and tears down sampling if Send is refused', async () => {
  for (const ready of [true, false]) {
    const events = [];
    let finish;
    const execution = submitAndSample({}, { durationMs: 5000, report: event => events.push(event.phase),
      async submit() {
        events.push('submit');
        if (!ready) throw new Error('Send refused');
        setImmediate(finish);
      },
      async sample(_session, { signal, report }) {
        await new Promise(resolve => setImmediate(resolve));
        report({ phase: 'sample' });
        await new Promise(resolve => {
          finish = resolve;
          signal.addEventListener('abort', resolve, { once: true });
        });
        report({ phase: 'finished' });
      },
    });
    if (ready) await execution;
    else await assert.rejects(execution, /Send refused/);
    assert.deepEqual(events, ready ? ['sample', 'submit', 'clicked-send', 'finished'] : ['sample', 'submit', 'finished']);
  }
});

test('a failed initial probe aborts the run before entering the prompt', async () => {
  await assert.rejects(submitAndSample({}, {
    durationMs: 5000,
    report: () => assert.fail('No evidence was acquired'),
    submit: () => assert.fail('No baseline was acquired'),
    async sample() { throw new Error('Renderer disconnected before sampling'); },
  }), /Renderer disconnected before sampling/);
});
