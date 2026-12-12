'use strict';

const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { replayChess, reviewedChess } = require('../Backend/functions/verified-chess.cjs');

const root = join(__dirname, '../Games/assets');
const { rules, rng } = reviewedChess([root]);
const challenge = { gameId: 'chess', difficulty: 'easy', seed: 2, maxActions: 60, level: 1, rulesVersion: 1 };
const mate = ['e2e4', 'f1c4', 'd1h5', 'h5f7'];

async function mount(page, verified) {
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>');
  for (const path of ['shared/core.js', 'engines/chess/rules.js', 'engines/chess/engine.js']) {
    await page.addScriptTag({ path: join(root, path) });
  }
  await page.evaluate(v => {
    const nop = () => {};
    window.saves = 0;
    const ctx = {
      root: document.querySelector('main'), verified: v, difficulty: 'hard',
      saved: v && { state: { board: Array(64).fill(null) }, over: true, mode: 'local' },
      setScore: nop, setStatus: nop, setLevel: nop, save: () => window.saves++,
      finish: out => { window.result = out; }, sfx: { click: nop, bad: nop, win: nop }
    };
    window.engine = KiroEngines.get('chess').create(ctx);
    window.engine.start();
  }, verified);
}

const move = async (page, string) => {
  for (const square of [string.slice(0, 2), string.slice(2)]) {
    await page.getByRole('button', { name: new RegExp('^' + square + ', ') }).tap();
  }
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await mount(page, challenge);
    for (const name of ['2 Players', 'vs Computer', 'Clock', 'Undo']) {
      assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0);
    }
    assert.equal(await page.getByText('Verified round · Solo vs Kiro', { exact: true }).count(), 1);
    for (let i = 0; i < mate.length; i++) {
      await move(page, mate[i]);
      if (!i) {
        assert.deepEqual(await page.evaluate(() => {
          engine.pause();
          return [engine.reset(), engine.nextLevel(), engine.serialize()];
        }), [false, false, null]);
        await page.waitForTimeout(300);
        assert.equal(await page.getByRole('button', { name: 'h7, black pawn', exact: true }).count(), 1);
        await page.evaluate(() => engine.resume());
      }
      if (i < mate.length - 1) await page.getByRole('status').getByText(/^Your move/).waitFor();
    }
    await page.waitForFunction(() => window.result !== undefined);
    const result = await page.evaluate(() => window.result);
    assert.deepEqual(result.proof, { actions: mate });
    const server = replayChess(rules, rng, challenge, result.proof.actions);
    assert.equal(server.outcome, 'win');
    assert.equal(server.points, result.score);
    assert.equal(await page.evaluate(() => window.saves), 0);

    const local = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mount(local, null);
    await local.getByRole('button', { name: '2 Players', exact: true }).tap();
    await move(local, 'e2e4');
    await move(local, 'e7e5');
    await local.getByRole('button', { name: 'Undo', exact: true }).tap();
    assert.equal(await local.getByRole('button', { name: 'e7, black pawn', exact: true }).count(), 1);
    assert.equal(await local.evaluate(() => window.engine.serialize().history.length), 1);
    assert.equal(await local.evaluate(() => window.result), undefined);
    console.log('PASS Chess touch: seeded Scholar’s Mate matches server replay; local two-player Undo retained.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
