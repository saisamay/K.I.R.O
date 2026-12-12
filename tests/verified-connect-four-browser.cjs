'use strict';

const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const rules = require('../Games/assets/engines/connect-four/rules.js');
require('../Games/assets/shared/core.js');
const { createConnectFourReplay } = require('../Backend/functions/verified-connect-four.cjs');

const assets = join(__dirname, '../Games/assets');
const { verify } = createConnectFourReplay({ rules, rng: globalThis.KiroShared.rng });
const challenge = { gameId: 'connect-four', seed: 'a'.repeat(64), difficulty: 'easy', version: 1, maxActions: 21 };
const winning = [3, 6, 6, 4, 3, 6, 4, 1, 2, 5];

async function mount(page, value) {
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>');
  for (const path of ['shared/core.js', 'engines/connect-four/rules.js', 'engines/connect-four/engine.js']) {
    await page.addScriptTag({ path: join(assets, path) });
  }
  await page.evaluate(verified => {
    const nop = () => {};
    window.results = [];
    window.saveCalls = 0;
    const ctx = {
      root: document.querySelector('main'), verified, difficulty: 'hard',
      saved: verified && { board: Array(42).fill(2), turn: 2, mode: 'local', over: true },
      setScore: nop, setStatus: nop, setLevel: nop, save() { window.saveCalls++; },
      finish(result) { window.results.push(result); }, sfx: { click: nop, bad: nop, good: nop, win: nop }
    };
    window.engine = KiroEngines.get('connect-four').create(ctx);
    window.engine.start();
  }, value);
}

const tapColumn = (page, col) => page.getByRole('button', { name: 'Drop in column ' + (col + 1), exact: true }).first().tap();

async function verifiedWin(page) {
  await mount(page, challenge);
  assert.equal(await page.getByText('Verified round · Solo vs Kiro', { exact: true }).count(), 1);
  for (const name of ['2 Players', 'vs Computer', 'Undo', 'New game']) {
    assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0);
  }
  assert.equal(await page.locator('.cf-fill.p2').count(), 0, 'practice save must not enter a verified round');
  for (let i = 0; i < winning.length; i++) {
    await tapColumn(page, winning[i]);
    if (i === 0) {
      assert.deepEqual(await page.evaluate(() => {
        engine.pause();
        return [engine.reset(), engine.nextLevel(), engine.serialize()];
      }), [false, false, null]);
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.cf-fill.p2').count(), 0, 'pause must not consume an AI move');
      await page.evaluate(() => engine.resume());
    }
    if (i < winning.length - 1) await page.getByText('Your move · Red', { exact: true }).waitFor();
  }
  await page.waitForFunction(() => window.results.length === 1);
  const [result] = await page.evaluate(() => window.results);
  assert.deepEqual(result.proof, { actions: winning });
  const server = verify(challenge, { columns: result.proof.actions });
  assert.deepEqual(server, { ok: true, score: 240, outcome: 'win', turns: 10, plies: 19, rewardEligible: true });
  assert.equal(result.score, server.score);
  assert.equal(result.win, true);
  assert.equal(await page.evaluate(() => window.saveCalls), 0);
  await tapColumn(page, 0);
  assert.equal(await page.evaluate(() => window.results.length), 1);
}

async function practice(page) {
  await mount(page, null);
  assert.equal(await page.getByText('Verified round · Solo vs Kiro', { exact: true }).count(), 0);
  await page.getByRole('button', { name: '2 Players', exact: true }).tap();
  await tapColumn(page, 0);
  await page.getByRole('button', { name: 'Undo', exact: true }).tap();
  assert.equal(await page.locator('.cf-fill.p1').count(), 0);
  for (const col of [0, 1, 0, 1, 0, 1, 0]) await tapColumn(page, col);
  await page.waitForFunction(() => window.results.length === 1);
  const [result] = await page.evaluate(() => window.results);
  assert.equal(result.score, 200);
  assert.equal(result.proof, undefined, 'local two-player games are never submitted as proof');
  assert.ok(await page.evaluate(() => window.saveCalls > 0));
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const options = { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true };
    const seeded = await browser.newPage(options);
    const local = await browser.newPage(options);
    await Promise.all([verifiedWin(seeded), practice(local)]);
    console.log('PASS Connect Four touch: seeded browser win matches server replay; local practice unchanged.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
