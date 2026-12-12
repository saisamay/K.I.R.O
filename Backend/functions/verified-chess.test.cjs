'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { replayChess, reviewedChess, createChessRewardVerifier, MAX_ACTIONS } = require('./verified-chess.cjs');

const { rules, rng } = reviewedChess([resolve(__dirname, '../../Games/assets')]);
const challenge = { gameId: 'chess', rulesVersion: 1, maxActions: MAX_ACTIONS, seed: 2, difficulty: 'easy' };
const mate = ['e2e4', 'f1c4', 'd1h5', 'h5f7'];
const replay = (actions, more) => replayChess(rules, rng, { ...challenge, ...more }, actions);

test('real initial board, v1 seed and legal turns derive a White checkmate and 200 points', () => {
  const win = { ok: true, outcome: 'win', reason: 'checkmate', score: 200, points: 200, plies: 7 };
  assert.deepEqual(replay(mate), win);
  assert.deepEqual(replay(mate), win);
  assert.notDeepEqual(replay(mate, { seed: 23 }), win);
  assert.deepEqual(replay([...mate, 'a2a3']), { ok: false, reason: 'extra_action_after_finish' });
  assert.deepEqual(replay(mate.slice(0, -1)), { ok: false, reason: 'unfinished_round' });
});

test('rejects malformed moves, out-of-turn Black moves, illegal geometry, omitted/forged promotion and live hard search', () => {
  for (const input of [[], Array(61).fill('e2e4'), [1], ['z8a1'], ['e2e4k'], ['e2e4q'], ['e2e5'], ['e7e5'], ['e1e8'], [, 'e2e4']]) {
    assert.equal(replay(input).ok, false);
  }
  for (const params of [{ difficulty: 'hard' }, { rulesVersion: 2 }, { seed: '2' }, { maxActions: 400 }]) {
    assert.deepEqual(replay(mate, params), { ok: false, reason: 'invalid_challenge' });
  }
});

test('recognizes castling, en passant and exact underpromotion through shipped rules', () => {
  // Use server-owned position fixtures only to exercise special transitions;
  // the production adapter always calls the reviewed initial board.
  const at = fen => ({ ...rules, initial: () => rules.fromFen(fen) });
  const castle = at('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.equal(replayChess(castle, rng, challenge, ['e1g1']).reason, 'unfinished_round');
  const ep = at('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  assert.equal(replayChess(ep, rng, challenge, ['e5d6']).reason, 'unfinished_round');
  const promote = at('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(replayChess(promote, rng, challenge, ['a7a8']).reason, 'illegal_move');
  const draw = replayChess(promote, rng, challenge, ['a7a8n']);
  assert.deepEqual(draw, { ok: true, outcome: 'draw', reason: 'insufficient material', score: 70, points: 0, plies: 1 });
});

test('a 120-ply replay is bounded, and reaching the verified move cap earns nothing', () => {
  for (let variant = 0; variant < 14; variant++) {
    const random = rng('chess-test-path:' + variant);
    const black = rng('chess:verified-v1:easy:' + variant);
    let state = rules.initial();
    const actions = [];
    for (let i = 0; i < MAX_ACTIONS; i++) {
      const status = rules.gameStatus(state);
      if (status.over) break;
      const move = status.moves[Math.floor(random() * status.moves.length)];
      actions.push(rules.squareName(move.from) + rules.squareName(move.to) + (move.promotion || '').toLowerCase());
      state = rules.applyMove(state, move);
      if (rules.gameStatus(state).over) break;
      state = rules.applyMove(state, rules.chooseMove(state, 'easy', black));
    }
    if (actions.length === MAX_ACTIONS && !rules.gameStatus(state).over) {
      assert.deepEqual(replay(actions, { seed: variant }), {
        ok: true, outcome: 'draw', reason: 'move limit', score: 0, points: 0, plies: 120
      });
      return;
    }
  }
  assert.fail('no capped game fixture generated');
});

test('shared Firestore adapter issues catalog-versioned challenges and writes only winning replay receipts', async () => {
  const active = { onboardingComplete: true, accountStatus: 'active', coins: 9 };
  const docs = new Map([
    ['users/pilot', active], ['users/other', active],
    ['games/chess', { source: 'builtin', status: 'approved', activeVersionId: 'reviewed-01' }]
  ]);
  const collection = base => ({ doc: id => ({ path: base+'/'+id, collection: nested => collection(base+'/'+id+'/'+nested) }) });
  const db = { collection, runTransaction: async run => run({
    get: async r => ({ data: () => docs.get(r.path) }),
    create: (r, data) => { assert.ok(!docs.has(r.path)); docs.set(r.path, data); },
    set: (r, data, options) => docs.set(r.path, options?.merge ? { ...docs.get(r.path), ...data } : data)
  }) };
  let time = 9000;
  const svc = createChessRewardVerifier(db, { clock: () => time, newId: () => 'round-1', newSeed: () => 2 });
  const issued = await svc.issue('pilot');
  assert.equal(issued.versionId, 'reviewed-01');
  assert.equal(issued.rulesVersion, 1);
  assert.equal(issued.maxActions, 60);
  time += 5000;
  await assert.rejects(svc.verify('other', issued.sessionId, mate), { status: 404 });
  await assert.rejects(svc.verify('pilot', issued.sessionId, { score: 200 }), { status: 400 });
  docs.set('games/chess', { source: 'builtin', status: 'approved', activeVersionId: 'reviewed-02' });
  await assert.rejects(svc.verify('pilot', issued.sessionId, mate), { status: 409 });
  docs.set('games/chess', { source: 'builtin', status: 'approved', activeVersionId: 'reviewed-01' });
  assert.deepEqual(await svc.verify('pilot', issued.sessionId, mate), { sessionId: 'round-1', points: 200, alreadyVerified: false });
  assert.equal((await svc.verify('pilot', issued.sessionId, mate)).alreadyVerified, true);
  assert.equal(docs.get('users/pilot/verifiedPointRuns/round-1').verification.versionId, 'reviewed-01');
  assert.deepEqual(docs.get('users/pilot'), active);
});
