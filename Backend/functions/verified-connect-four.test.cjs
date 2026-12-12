'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../../Games/assets/engines/connect-four/rules.js');
require('../../Games/assets/shared/core.js');
const { createConnectFourReplay, connectFourSeedKey } = require('./verified-connect-four.cjs');

const { verify } = createConnectFourReplay({ rules, rng: globalThis.KiroShared.rng });
const challenge = Object.freeze({ gameId: 'connect-four', version: 1, difficulty: 'easy', seed: 'test-fixture-seed-2026' });
const winning = [4, 1, 6, 2, 5, 4, 5, 5, 1, 6, 0, 6, 6, 3];
const losing = [4, 4, 6, 4, 5, 5, 2, 6, 0, 1, 5, 6, 6, 1, 0];
const drawing = [4, 4, 3, 5, 3, 6, 4, 3, 3, 6, 6, 5, 1, 0, 6, 2, 0, 0, 6, 5, 2];

test('shipped rules replay deterministic win; only it is reward eligible', () => {
  assert.equal(connectFourSeedKey(challenge), 'connect-four:verified-v1:easy:test-fixture-seed-2026');
  const expected = { ok: true, outcome: 'win', score: 240, turns: 14, plies: 27, rewardEligible: true };
  assert.deepEqual(verify(challenge, { columns: winning }), expected);
  assert.deepEqual(verify(challenge, { columns: winning }), expected, 'each replay starts a clean RNG and board');
  assert.notDeepEqual(verify({ ...challenge, seed: 'another-server-seed' }, { columns: winning }), expected);
});

test('shipped rules distinguish true terminal loss and full-board draw', () => {
  assert.deepEqual(verify(challenge, { columns: losing }), {
    ok: true, outcome: 'loss', score: 0, turns: 15, plies: 30, rewardEligible: false
  });
  assert.deepEqual(verify(challenge, { columns: drawing }), {
    ok: true, outcome: 'draw', score: 60, turns: 21, plies: 42, rewardEligible: false
  });
});

test('reject full columns, unfinished replays, and turns after a terminal result', () => {
  assert.deepEqual(verify(challenge, { columns: [4, 4, 6, 4, 5, 5, 2, 6, 0, 1, 5, 5] }), {
    ok: false, reason: 'full_column'
  });
  assert.deepEqual(verify(challenge, { columns: winning.slice(0, -1) }), { ok: false, reason: 'not_finished' });
  for (const columns of [[...winning, 0], [...losing, 0]]) {
    assert.deepEqual(verify(challenge, { columns }), { ok: false, reason: 'extra_turn_after_finish' });
  }
});

test('reject malformed proof, client scores and outcomes, and attempts to supply opponent data', () => {
  for (const proof of [null, [], { columns: [] }, { columns: Array(22).fill(0) }, { columns: winning, score: 240 },
    { columns: winning, outcome: 'win' }, { columns: winning, board: rules.empty() }, { columns: winning, opponent: [5] }]) {
    assert.deepEqual(verify(challenge, proof), { ok: false, reason: 'invalid_proof' });
  }
  for (const col of [-1, 7, 0.5, '2', NaN, undefined]) {
    assert.deepEqual(verify(challenge, { columns: [col] }), { ok: false, reason: 'invalid_column' });
  }
});

test('unknown modes, rules versions, games, and invalid seeds fail closed', () => {
  for (const override of [{ difficulty: 'hard' }, { difficulty: 'local' }, { version: 2 },
    { gameId: 'chess' }, { seed: 'too-short' }, { seed: 'x'.repeat(65) }, { seed: 'invalid seed with spaces' }]) {
    assert.deepEqual(verify({ ...challenge, ...override }, { columns: winning }), { ok: false, reason: 'invalid_challenge' });
  }
  assert.throws(() => createConnectFourReplay({ rules, rng: null }), TypeError);
});
