'use strict';
// Verified Multiplication Master must be reachable from the shared player and
// submit server-checked answers. This runs the real client flow with mocked
// Firebase transport, so the reward rules themselves stay server-authoritative.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { server } = require('../server.cjs');

require('../Games/assets/catalog-v2.js');
const games = globalThis.ARC_GAMES_V2.map(game => ({
  ...game,
  source: 'builtin',
  runtimeEntry: 'bundled-v2:' + game.id,
  ownerUid: 'official',
  creatorUsername: 'kiro',
  publishedAt: Date.parse('2026-01-01'),
  playCount: 0,
  activeVersionId: '1'
}));
const profile = { name: 'Math Pilot', username: 'math_pilot', coins: 0 };
const questions = Array.from({ length: 10 }, (_, i) => [2 + (i % 3), 3 + (i % 4)]);
const answers = questions.map(([a, b]) => a * b);
const claims = [];

const mockAuth = `
export const cloudAuth = {
  ready: async () => (${JSON.stringify({ uid: 'pilot', name: 'Math Pilot', email: 'pilot@example.test', verified: true, totp: true })}),
  open: async () => (${JSON.stringify({ uid: 'pilot', name: 'Math Pilot', verified: true })}),
  close: async () => {}, cancelReads: () => {}, reset: async () => {},
  resolveTotp: async () => (${JSON.stringify({ uid: 'pilot', verified: true })}),
  beginTotp: async () => ({}), finishTotp: async () => ({}), cancelTotp: async () => {},
  checkVerification: async () => ({ verified: true }), resendVerification: async () => ({}),
  api: async (apiPath, body) => {
    const response = await fetch('/fixture/' + apiPath, { method: 'POST', body: JSON.stringify(body || {}) });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), {status: response.status});
    return data;
  }
};`;

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/backend-mode.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.KiroHosted=true;' }));
    await page.route('**/scroll-firebase.js', route => route.fulfill({ contentType: 'application/javascript', body: mockAuth }));
    await page.route('**/fixture/*', route => {
      const key = route.request().url().split('/').at(-1);
      const body = JSON.parse(route.request().postData() || '{}');
      const result = {
        'session-bootstrap': () => ({ uid: 'pilot', complete: true, profile, catalog: { games, nextCursor: null } }),
        'home-data': () => ({ uid: 'pilot', profile, saved: { items: [], nextCursor: null }, published: [], creator: null }),
        'catalog-page': () => ({ games, nextCursor: null }),
        'catalog-detail': () => ({ game: games.find(game => game.id === 'multiplication-master') }),
        'my-games': () => ({ games: [] }),
        'wallet-summary': () => ({ coins: 0 }),
        'call-current': () => ({ enabled: false, call: null }),
        'call-history': () => ({ calls: [] }),
        'dm-inbox': () => ({ items: [], nextCursor: null }),
        'math-start': () => ({ sessionId: 'session-fixture', questions, expiresInMs: 180000, waitMs: 0, mode: body.difficulty }),
        'math-claim': () => {
          claims.push(body);
          return { correct: 10, reward: body.answers.every((value, i) => value === answers[i]) ? 1 : 0, coins: 1 };
        }
      }[key];
      if (!result) return route.fulfill({ status: 404, json: { error: 'Unhandled fixture: ' + key } });
      const data = result();
      if (key === 'math-claim' && claims.length === 1) return route.fulfill({status: 503, json: {error:'Temporary connection error'}});
      return route.fulfill({ json: data });
    });

    await page.goto(origin);
    await page.getByRole('heading', { name: 'Play something' }).waitFor();
    await page.locator('#tabs').getByRole('button', { name: 'Game Scroll' }).click();
    const reel = page.locator('.reel[data-game="multiplication-master"]');
    await reel.scrollIntoViewIfNeeded();
    await page.route('**/engines/multiplication-master/engine.js', route => route.abort(), {times: 1});
    await reel.getByRole('button', { name: 'Play game' }).click();
    await page.getByRole('button', { name: 'Retry game' }).waitFor();

    const layout = await page.evaluate(() => ({
      viewport: innerHeight,
      dialog: Math.round(document.querySelector('#game-dialog').getBoundingClientRect().height),
      stage: Math.round(document.querySelector('#stage').getBoundingClientRect().height)
    }));
    assert.ok(layout.dialog >= layout.viewport - 2 && layout.stage > 200, 'player collapsed: ' + JSON.stringify(layout));

    await page.getByRole('button', { name: 'Verified coin challenge' }).click();
    await page.getByRole('button', { name: 'Easy · 1 coins' }).click();
    for (let i = 0; i < 10; i++) {
      await page.getByLabel('Answer').fill(String(answers[i]));
      await page.getByRole('button', { name: 'Next' }).click();
      if (i < 9) await page.getByText('Question ' + (i + 2) + ' of 10').waitFor();
      if (i === 2) {
        await page.getByRole('button', {name: 'Close game'}).click();
        await reel.getByRole('button', {name: 'Play game'}).click();
        await page.getByRole('button', { name: 'Verified coin challenge' }).click();
        await page.getByText('Question 4 of 10').waitFor();
      }
    }
    await page.getByRole('button', {name: 'Retry verification'}).click();
    await page.getByText('Verified · 10/10 correct · +1 coins').waitFor({ timeout: 15000 });
    assert.deepEqual(claims, [
      {sessionId:'session-fixture',answers},
      {sessionId:'session-fixture',answers}
    ]);
    assert.deepEqual(errors, []);
    console.log('BROWSER (not WebView), mock API: verified challenge survives failed practice load, reentry and same-claim retry.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
