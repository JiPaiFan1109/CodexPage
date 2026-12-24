import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSendButtonEffect } from '../engine/minecodex/football-send.mjs';

const theme = { theme: { accent: '#3564dc' }, palette: [] };

// Just enough of a page for the send button: one composer with one native button and its icon.
function sendPage() {
  const element = (attributes = {}, children = []) => {
    const values = new Map(Object.entries(attributes));
    const styles = new Map();
    const node = {
      children, styles, textContent: '',
      getAttribute: name => values.get(name) ?? null, hasAttribute: name => values.has(name),
      setAttribute(name, value) { values.set(name, String(value)); }, removeAttribute(name) { values.delete(name); },
      style: { setProperty(name, value) { styles.set(name, value); }, removeProperty(name) { styles.delete(name); } },
      matches: () => values.has('disabled') || values.get('aria-disabled') === 'true',
      contains: other => other === node || children.some(child => child.contains(other)),
      getBoundingClientRect: () => ({ left: 300, top: 300, width: 30, height: 30 }),
    };
    return node;
  };
  const icon = element();
  const button = element({ 'aria-label': '发送' }, [icon]);
  button.querySelectorAll = () => [icon];
  const composer = element({}, [button]);
  composer.querySelectorAll = () => [button];
  const chat = element();
  chat.messages = [];
  chat.querySelectorAll = () => chat.messages;
  const view = Object.assign(new EventTarget(), {
    performance: { now: () => view.time }, time: 1000,
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
  });
  const listeners = new Map();
  const feedback = [];
  const doc = { defaultView: view, hidden: false, listeners, feedback,
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
    createElement() {
      return Object.assign(element(), { style: {}, append() {}, remove() {}, getAnimations: () => [],
        animate: () => ({ finished: Promise.resolve() }) });
    },
    body: { append(node) { feedback.push(node.getAttribute('data-minecodex-send-feedback')); } },
  };
  const shell = { querySelectorAll: () => [composer] };
  return { doc, view, icon, button, composer, chat, shell };
}
test('the theme icon stays while a draft can be sent along with a running answer', () => {
  const { doc, icon, button, shell } = sendPage();
  const effect = createSendButtonEffect(doc, { icon: 'bolt', feedback: 'none' }, theme);
  const shown = label => {
    button.setAttribute('aria-label', label);
    effect.refresh(shell, undefined, '.composer', () => true);
    return icon.getAttribute('data-minecodex-send-glyph');
  };
  for (const label of ['发送', '引导', '排队', '傳送', '引導', '加入佇列', 'Send', 'Steer', 'Queue']) assert.equal(shown(label), 'bolt', label);
  assert.equal(shown('停止'), null);
  // A message that waits in the queue keeps its own button.
  button.textContent = '引导';
  assert.equal(shown('引导'), null);
  effect.dispose();
});

test('sending with the Enter key plays the same feedback as a click on the button', () => {
  const { doc, view, button, composer, chat, shell } = sendPage();
  const effect = createSendButtonEffect(doc, { icon: 'bolt', feedback: 'ripple' }, theme);
  const refresh = () => { effect.refresh(shell, chat, '.composer', () => true); return doc.feedback.splice(0).length; };
  const target = editable => { const node = { contains: other => other === node, closest: () => editable ? node : null }; return node; };
  const field = target(true), elsewhere = target(true), picker = target(false);
  composer.children.push(field, picker);
  const press = (event = {}) => doc.listeners.get('keydown')({ isTrusted: true, key: 'Enter', target: field, ...event });
  const send = () => { chat.messages.push({}); return refresh(); };
  assert.equal(refresh(), 0);
  press();
  assert.equal(refresh(), 0, 'Nothing was sent yet');
  assert.equal(send(), 1);
  assert.equal(send(), 0, 'One key press plays once');
  press({ ctrlKey: true });
  assert.equal(send(), 1);
  for (const [name, event] of Object.entries({
    'a new line': { shiftKey: true }, 'an input method': { isComposing: true }, 'a held key': { repeat: true },
    'a script': { isTrusted: false }, 'a letter': { key: 'a' }, 'another field': { target: elsewhere }, 'another button': { target: picker },
  })) {
    press(event);
    assert.equal(send(), 0, name);
  }
  press();
  view.time += 1700;
  assert.equal(send(), 0, 'An old key press has nothing to do with a later message');
  button.setAttribute('disabled', '');
  press();
  assert.equal(send(), 0, 'Nothing can be sent with a disabled button');
  effect.dispose();
  assert.equal(doc.listeners.size, 0);
});

test('a draft that only joins the queue of a running answer plays no feedback', () => {
  const { doc, button, composer, chat, shell } = sendPage();
  const effect = createSendButtonEffect(doc, { icon: 'bolt', feedback: 'ripple' }, theme);
  const show = label => { button.setAttribute('aria-label', label); effect.refresh(shell, chat, '.composer', () => true); return doc.feedback.splice(0).length; };
  const field = { contains: other => other === field, closest: () => field };
  composer.children.push(field);
  const ways = {
    key: () => doc.listeners.get('keydown')({ isTrusted: true, key: 'Enter', target: field }),
    click: () => doc.listeners.get('click')({ isTrusted: true, button: 0, target: button }),
  };
  for (const [name, send] of Object.entries(ways)) {
    show('排队');
    send();
    assert.equal(show('停止'), 0, `${name}: the empty composer shows Stop again`);
    chat.messages.push({});
    assert.equal(show('停止'), 1, `${name}: the message joined the conversation`);
  }
  effect.dispose();
});

test('a send icon that was just changed survives the removal of the previous one', () => {
  const { doc, icon, button, shell } = sendPage();
  const refresh = effect => effect.refresh(shell, undefined, '.composer', () => true);
  const before = createSendButtonEffect(doc, { icon: 'ball', color2: '#101010', feedback: 'none' }, theme);
  refresh(before);
  assert.equal(icon.getAttribute('data-minecodex-send-glyph'), 'ball');
  const after = createSendButtonEffect(doc, { icon: 'bolt', color2: '#fa5010', feedback: 'none' }, theme);
  refresh(after);
  const image = icon.styles.get('--minecodex-send-image');
  // The new host takes over before the old one lets go of the same native button.
  before.dispose();
  refresh(after);
  assert.equal(icon.getAttribute('data-minecodex-send-glyph'), 'bolt');
  assert.equal(icon.hasAttribute('data-minecodex-ball-icon'), false);
  assert.equal(icon.styles.get('--minecodex-send-image'), image);
  assert.equal(button.styles.get('--minecodex-send-fill'), '#fa5010');
  assert.equal(button.hasAttribute('data-minecodex-send-button'), true);
  after.dispose();
  assert.equal(icon.hasAttribute('data-minecodex-send-glyph'), false);
  assert.equal(button.hasAttribute('data-minecodex-send-button'), false);
  assert.equal(icon.styles.size + button.styles.size, 0);
});
