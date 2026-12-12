'use strict';

// Dormant replay only. A future authenticated caller must obtain the challenge
// from a server-issued, user-bound record after expiry/version validation and
// atomically enforce single-use at award time. Do not pass request-body
// challenge data here. A legal replay is not evidence that a human made it.
const GAME_ID = 'connect-four';
const VERSION = 1;
const MAX_COLUMNS = 21; // 42 squares; the human plays exactly every other turn.
const DIFFICULTIES = new Set(['easy', 'medium']);
// Hard mode is excluded from v1 to bound replay work with the shipped search.
const validSeed = seed => typeof seed === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(seed);
const invalid = reason => ({ ok: false, reason });

/**
 * Supply the exact shipped KiroConnectFourRules and KiroShared.rng, not
 * alternate game logic. In the matching challenge UI use this same seed key
 * and consume its RNG only for the opponent, once per reconstructed AI move
 * (the chooser may pull multiple values). Client random play is not eligible.
 */
function createConnectFourReplay({ rules, rng }) {
  if (!rules || rules.SIZE !== MAX_COLUMNS * 2 || rules.COLS !== 7 ||
      ['empty', 'drop', 'result', 'chooseMove'].some(key => typeof rules[key] !== 'function') ||
      typeof rng !== 'function') throw new TypeError('Shipped Connect Four rules and RNG required');

  function verify(challenge, proof) {
    if (!challenge || challenge.gameId !== GAME_ID || challenge.version !== VERSION ||
        !DIFFICULTIES.has(challenge.difficulty) || !validSeed(challenge.seed)) {
      return invalid('invalid_challenge');
    }
    if (!proof || typeof proof !== 'object' || Array.isArray(proof) ||
        Object.keys(proof).length !== 1 || !Object.hasOwn(proof, 'columns') ||
        !Array.isArray(proof.columns) || proof.columns.length === 0 || proof.columns.length > MAX_COLUMNS) {
      return invalid('invalid_proof');
    }
    const columns = proof.columns;
    for (const col of columns) {
      if (!Number.isInteger(col) || col < 0 || col >= rules.COLS) return invalid('invalid_column');
    }

    const random = rng(connectFourSeedKey(challenge));
    let board = rules.empty();
    let status = rules.result(board);
    let plies = 0;
    for (const col of columns) {
      if (status.over) return invalid('extra_turn_after_finish');
      const player = rules.drop(board, col, 1);
      if (!player.ok) return invalid('full_column');
      board = player.board;
      plies++;
      status = rules.result(board);
      if (status.over) continue;

      const aiCol = rules.chooseMove(board, 2, challenge.difficulty, random);
      if (!Number.isInteger(aiCol) || aiCol < 0 || aiCol >= rules.COLS) return invalid('opponent_move_failed');
      const opponent = rules.drop(board, aiCol, 2);
      if (!opponent.ok) return invalid('opponent_move_failed');
      board = opponent.board;
      plies++;
      status = rules.result(board);
    }
    if (!status.over) return invalid('not_finished');

    const outcome = status.draw ? 'draw' : (status.winner === 1 ? 'win' : 'loss');
    // Mirror Connect Four's shipped solo result scoring. Only a verified
    // player win is reward eligible; result score is not a coin grant.
    const score = outcome === 'win' ? 240 : (outcome === 'draw' ? 60 : 0);
    return { ok: true, outcome, score, turns: columns.length, plies, rewardEligible: outcome === 'win' };
  }
  return { verify };
}

function connectFourSeedKey({ difficulty, seed }) {
  return GAME_ID + ':verified-v' + VERSION + ':' + difficulty + ':' + seed;
}

module.exports = { createConnectFourReplay, connectFourSeedKey };
