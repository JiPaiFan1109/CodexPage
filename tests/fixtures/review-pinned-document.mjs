// Headless Edge only. No existing app, browser profile, external site or media.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { CdpSession, probeSession, reapplyToSession, loadPayload } from '../../engine/scripts/injector.mjs';

const [playwright, executablePath] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(resolve(playwright));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const tab = await browser.newPage();
  const cdp = await tab.context().newCDPSession(tab);
  const session = Object.assign(Object.create(CdpSession.prototype), { send: cdp.send.bind(cdp) });
  const old = await session.pinDocument(() => true);
  assert.equal((await probeSession(old)).codex, false);
  assert.equal(await reapplyToSession(session, 'window.leak = true'), false);
  assert.equal(await tab.evaluate(() => window.leak), undefined);
  // Confirm multiline renderer expressions can be evaluated on a pinned
  // throwaway document. Production execution also requires the Codex probe.
  const { payload } = await loadPayload(resolve('engine/assets'));
  assert.equal(await old.evaluate('2+3'), 5);
  assert.equal(await old.evaluate('false ? (\n' + payload + '\n) : true'), true);
  await tab.goto('data:text/html,<main>example</main>');
  await assert.rejects(old.evaluate('window.leak = true'));
  assert.equal(await tab.evaluate(() => window.leak), undefined);
  await old.release();
  console.log('PASS Edge cross-navigation and multiline CDP binding');
} finally {
  await browser.close();
}
