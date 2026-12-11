'use strict';
// Deployment-shaped player check: serves the fingerprinted public tree that
// Vercel publishes (version-shell output), not the source asset folders.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const repo = path.join(__dirname, '..');
const root = path.resolve(process.env.KIRO_DEPLOYED_ROOT || path.join(repo, 'Backend', 'public'));

if (!process.env.KIRO_DEPLOYED_ROOT) {
  execFileSync('bash', [path.join(repo, 'Backend', 'prepare-web.sh')], {
    cwd: repo,
    env: { ...process.env, KIRO_EMULATOR: '1' },
    stdio: 'ignore'
  });
}

require('../Games/assets/catalog-v2.js');
const games = globalThis.ARC_GAMES_V2.map(game => ({
  ...game,
  source: 'builtin',
  runtimeEntry: 'bundled-v2:' + game.id,
  ownerUid: 'official',
  creatorUsername: 'kiro',
  publishedAt: 1,
  playCount: 0,
  activeVersionId: '1'
}));
const profile = { name: 'Deployed Pilot', username: 'deployed_pilot', coins: 0 };

const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const name = url.pathname === '/' ? 'scroll.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(root, name);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
});

const mockAuth = `
export const cloudAuth = {
  ready: async () => (${JSON.stringify({ uid: 'pilot', name: 'Deployed Pilot', email: 'pilot@example.test', verified: true, totp: true })}),
  open: async () => (${JSON.stringify({ uid: 'pilot', name: 'Deployed Pilot', verified: true })}),
  close: async () => {}, cancelReads: () => {}, reset: async () => {},
  resolveTotp: async () => (${JSON.stringify({ uid: 'pilot', verified: true })}),
  beginTotp: async () => ({}), finishTotp: async () => ({}), cancelTotp: async () => {},
  checkVerification: async () => ({ verified: true }), resendVerification: async () => ({}),
  api: async (apiPath) => {
    const fixtures = {
      'session-bootstrap': { uid: 'pilot', complete: true, profile: ${JSON.stringify(profile)}, catalog: { games: ${JSON.stringify(games)}, nextCursor: null } },
      'home-data': { uid: 'pilot', profile: ${JSON.stringify(profile)}, saved: { items: [], nextCursor: null }, published: [], creator: null },
      'catalog-page': { games: ${JSON.stringify(games)}, nextCursor: null },
      'catalog-detail': { game: ${JSON.stringify(games[0])} },
      'catalog-by-ids': { games: [] },
      'my-games': { games: [] },
      'wallet-summary': { coins: 0 },
      'call-current': { enabled: false, call: null },
      'call-history': { calls: [] },
      'dm-inbox': { items: [], nextCursor: null }
    };
    if (!(apiPath in fixtures)) throw new Error('Unhandled fixture: ' + apiPath);
    return fixtures[apiPath];
  }
};`;

const state = page => page.evaluate(() => window.PreviewGameSDK.loadState()?.state);
const button = (board, name) => board.getByRole('button', { name, exact: true });
const tap = async (board, ...names) => {
  for (const name of names) await button(board, name).tap();
};
const matchRules = require('../Games/assets/engines/match-three/rules.js');
const waterRules = require('../Games/assets/engines/water-sort/rules.js');
const tileRules = require('../Games/assets/engines/2048/rules.js');
const diff = (before, after) => after.filter((value, i) => value !== before[i]).length;

// Setup, real input and expected change are specified per title. Every row also
// checks shell lock, pause/resume, Back, detached controls and stale writes.
const scenarios = {
  sudoku: {
    input: async (board, before) => {
      const index = before.values.indexOf(0);
      await board.locator('[data-index="' + index + '"]').tap();
      await board.locator('[data-number="' + before.puzzle.solution[index] + '"]').tap();
      return index;
    },
    expect: (next, before, i) => next.values[i] === before.puzzle.solution[i] && diff(before.values, next.values) === 1
  },
  'tic-tac-toe': {
    setup: board => tap(board, '2 Players'),
    input: board => tap(board, 'Square 1'),
    expect: next => Boolean(next.board[0]) && next.board.filter(Boolean).length === 1
  },
  chess: {
    setup: board => tap(board, '2 Players'),
    input: async board => {
      await board.getByRole('button', { name: /^e2, white / }).tap();
      await tap(board, 'e4, empty');
    },
    expect: next => next.history.length === 1 && next.lastMove.from !== next.lastMove.to
  },
  'hidden-objects': {
    input: async (board, before, page) => {
      const target = await page.evaluate(seed => {
        const zones = [[110, 300], [300, 260], [520, 350], [180, 520], [420, 560], [560, 640], [250, 690], [470, 740], [80, 640], [350, 410], [600, 440], [150, 760]];
        const rng = window.KiroShared.rng(seed);
        const [x,y] = window.KiroShared.shuffle(zones, rng)[0];
        return [(x + rng() * 34 - 17) / 640, (y + rng() * 30 - 15) / 800];
      }, before.seed);
      const canvas = board.locator('canvas');
      await canvas.scrollIntoViewIfNeeded();
      const box = await canvas.boundingBox();
      await page.touchscreen.tap(box.x + box.width * target[0], box.y + box.height * target[1]);
    },
    expect: (next, before) => next.found.length === 1 && next.wrong === before.wrong
  },
  'multiplication-master': {
    input: (board, before) => tap(board, 'Answer ' + before.current.answer),
    expect: (next, before) => next.correct === before.correct + 1 && next.score > before.score
  },
  'tower-stack': {
    input: board => tap(board, 'Drop block'),
    expect: (next, before) => next.blocks.length === before.blocks.length + 1 && next.score > before.score
  },
  '2048': {
    input: async (board, before, page) => {
      const direction = ['left', 'up', 'right', 'down'].find(dir => tileRules.move(before.board, dir, () => 0).moved);
      await page.keyboard.press('Arrow' + direction[0].toUpperCase() + direction.slice(1));
      return direction;
    },
    expect: (next, before, dir) => next.score === before.score + tileRules.move(before.board, dir, () => 0).score &&
      [2,4].includes(next.board.reduce((a,b)=>a+b) - before.board.reduce((a,b)=>a+b)) && diff(before.board, next.board) > 0
  },
  'block-puzzle': {
    input: async board => {
      await board.locator('[data-tray="0"]').tap();
      await board.locator('[data-index="0"]').tap();
    },
    expect: (next, before) => next.board.some(Boolean) && next.score > before.score
  },
  'water-sort': {
    input: async (board, before) => {
      const move = waterRules.legalMoves(before.tubes, 4)[0];
      for (const i of move) await board.getByRole('button', { name: new RegExp('^Tube ' + (i+1) + ',') }).tap();
      return move;
    },
    expect: (next, before, move) => next.moves === before.moves + 1 &&
      JSON.stringify(next.tubes) === JSON.stringify(waterRules.pour(before.tubes, move[0], move[1], 4).tubes)
  },
  'word-connect': {
    input: board => tap(board, 'Letter O', 'Letter N', 'Letter E', 'Submit'),
    expect: next => next.found.includes('one')
  },
  'match-three': {
    input: async (board, before) => {
      const pairs = before.board.flatMap((_, i) => [i % 8 < 7 && [i,i+1], i < 56 && [i,i+8]]).filter(Boolean);
      const pair = pairs.find(([a,b]) => matchRules.matches(matchRules.swap(before.board,a,b).board).size > 0);
      for (const i of pair) await board.locator('[data-index="' + i + '"]').tap();
    },
    expect: (next, before) => next.score > before.score && next.moves === before.moves - 1
  },
  snake: {
    input: async (board, before, page) => {
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(250);
    },
    expect: (next, before) => next.direction.y === -1 && next.snake[0].y < before.snake[0].y
  },
  'bubble-shooter': {
    input: async board => {
      await board.locator('canvas').tap();
      await board.getByText('Ceiling in 7 shots').waitFor();
    },
    expect: (next, before) => next.shots === before.shots + 1
  },
  'connect-four': {
    setup: board => tap(board, '2 Players'),
    input: board => button(board, 'Drop in column 1').first().tap(),
    expect: next => Boolean(next.board[35]) && next.board.filter(Boolean).length === 1
  },
  'color-flow': {
    input: async (board, before) => {
      const path = before.puzzle.solution[0];
      for (const i of path) await tap(board, 'Cell ' + (i + 1));
      return path;
    },
    expect: (next, before, path) => [path.join(','), path.slice().reverse().join(',')].includes(next.paths[0].join(','))
  }
};

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(3500);
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    await page.route('**/scroll-firebase.js', route => route.fulfill({ contentType: 'application/javascript', body: mockAuth }));
    await page.addInitScript(() => {
      localStorage.setItem('kiro:debug:player', '1');
      window.diagnosticPackets = [];
      window.gameHost = { postMessage(raw) {
        const message = JSON.parse(raw);
        if (message.type === 'player:diagnostic') window.diagnosticPackets.push(message.line);
      }};
    });

    await page.goto(origin + '/scroll.html');
    await page.getByRole('heading', { name: 'Play something' }).waitFor();
    const prefix = await page.locator('meta[name="kiro-static"]').getAttribute('content');
    assert.match(prefix, /^shell\/[a-f0-9]{24}\/$/);
    await page.route('**/console/console.js', route => route.abort(), { times: 1 });
    await page.getByRole('button', { name: /^Play / }).first().tap();
    const player = page.locator('#game-dialog');
    await tap(player, 'Retry game');
    await player.getByText('Unverified preview results · no online coins').waitFor();
    const layout = await player.evaluate(node => ({
      viewport: innerHeight,
      player: node.clientHeight,
      board: node.querySelector('#stage').clientHeight,
      tag: node.tagName
    }));
    assert.ok(layout.player >= layout.viewport - 2 && layout.board > 200, JSON.stringify(layout));
    assert.equal(layout.tag, 'SECTION');
    await tap(player, 'Close game');
    await page.locator('#tabs').getByRole('button', { name: 'Game Scroll' }).tap();

    assert.deepEqual(Object.keys(scenarios).sort(), games.map(game => game.id).sort());
    const failure = [];
    for (const {id} of games) {
      if (process.env.KIRO_GAME && id !== process.env.KIRO_GAME) continue;
      const row = scenarios[id];
      const progress = { launches: 'UNVERIFIED', input: 'UNVERIFIED', state: 'UNVERIFIED', cleanup: 'UNVERIFIED' };
      try {
        const trigger = page.locator('.reel[data-game="' + id + '"]').getByRole('button', { name: 'Play game' });
        await trigger.scrollIntoViewIfNeeded();
        await trigger.tap();
        const board = player.locator('.kc-stage');
        await player.locator('.kc-controls .kc-primary').tap();
        const pause = player.getByRole('button', { name: 'Pause', exact: true });
        await pause.waitFor();
        await pause.tap();
        assert.equal(await page.locator('#shell').evaluate(node => node.inert), true);
        assert.ok(requests.includes('/' + prefix + 'engines/' + id + '/engine.js'), 'engine requested outside build fingerprint');
        const before = await state(page);
        assert.ok(before, 'engine did not serialize');
        progress.launches = 'PASS';
        await tap(player, 'Resume');
        await row.setup?.(board);
        const details = await row.input(board, before, page);
        progress.input = 'PASS';
        await pause.tap();
        const after = await state(page);
        assert.ok(row.expect(after, before, details), 'unexpected state after input');
        progress.state = 'PASS';
        await tap(player, 'Resume');
        await page.evaluate(() => window.KiroBack());
        await player.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#stage').locator(':scope > *').count(), 0);
        assert.equal(await page.locator('#shell').evaluate(node => node.inert), false);
        const closed = await state(page);
        await page.waitForTimeout(250);
        assert.deepEqual(await state(page), closed, 'detached engine wrote progress');
        progress.cleanup = 'PASS';
      } catch (error) {
        failure.push(id + ': ' + error.message.split('\n').slice(0, 4).join(' '));
        if (await player.isVisible()) await tap(player, 'Close game');
      }
      console.log('BROWSER (not WebView) ' + id + ' ' + JSON.stringify(progress));
    }
    assert.ok(requests.includes('/' + prefix + 'console/console.js'));
    const lines = await page.evaluate(() => window.diagnosticPackets);
    assert.ok(lines.some(line => /first-frame ok/.test(line)), 'first-frame diagnostic missing');
    assert.ok(lines.some(line => /game-assets failed/.test(line)), 'resource failure diagnostic missing');
    assert.ok(lines.every(line => /^[a-z0-9-]+ [a-z-]+ (ok|failed) \d+ms \d+x\d+ \d+x\d+ [A-Za-z]+(?: Phase failed)?$/.test(line)));
    assert.deepEqual(errors, []);
    assert.deepEqual(failure, []);
  } finally {
    await browser?.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
