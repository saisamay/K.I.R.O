'use strict';
// Reviewed first-party solo only. A legal transcript is not proof of a human.
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createContext, Script } = require('node:vm');
const { createCatalogTraceVerifier } = require('./verified-catalog-trace.cjs');

const GAME_ID = 'chess', VERIFIER_ID = 'chess-solo-v1', RULES_VERSION = 1, MAX_ACTIONS = 60;
const RULES_HASH = '83fea0787d4638102a55a26921dd0bb3d26d1f07297fc4d87237ddc6f1a186cc';
const RNG_HASH = '2618f3f3eba46e74ac3bb1326acb8ba9c9b7f3bc662e0dcab3a5dfa32d43d78f';
const difficultyAllowed = x => x === 'easy' || x === 'medium'; // Do not expose hard search to replay traffic.
const seedAllowed = x => Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
const actionAllowed = x => typeof x === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x);
const fail = reason => ({ ok: false, reason });

function reviewedChess(dirs) {
  for (const dir of dirs) {
    let rules, core;
    try {
      rules = readFileSync(resolve(dir, 'engines/chess/rules.js'));
      core = readFileSync(resolve(dir, 'shared/core.js'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const digest = bytes => createHash('sha256').update(bytes).digest('hex');
    if (digest(rules) !== RULES_HASH || digest(core) !== RNG_HASH) throw Error('Reviewed Chess assets differ from v1');
    const context = createContext({});
    new Script(core.toString('utf8')).runInContext(context, { timeout: 100 });
    new Script(rules.toString('utf8')).runInContext(context, { timeout: 100 });
    return { rules: context.KiroChessRules, rng: context.KiroShared.rng };
  }
  throw Error('Reviewed Chess assets missing');
}

function replayChess(rules, rng, challenge, actions) {
  if (challenge?.gameId !== GAME_ID || challenge.rulesVersion !== RULES_VERSION ||
      challenge.maxActions !== MAX_ACTIONS || !seedAllowed(challenge.seed) ||
      !difficultyAllowed(challenge.difficulty)) return fail('invalid_challenge');
  if (!Array.isArray(actions) || actions.length < 1 || actions.length > MAX_ACTIONS ||
      Object.keys(actions).length !== actions.length) return fail('invalid_actions');
  for (let i = 0; i < actions.length; i++) {
    if (!Object.hasOwn(actions, i) || !actionAllowed(actions[i])) return fail('invalid_action');
  }
  const random = rng(GAME_ID + ':verified-v1:' + challenge.difficulty + ':' + challenge.seed);
  let state = rules.initial(), status = rules.gameStatus(state), plies = 0;
  function apply(move) {
    state = rules.applyMove(state, move); plies++;
    status = rules.gameStatus(state);
  }
  for (const action of actions) {
    if (status.over) return fail('extra_action_after_finish');
    if (state.turn !== 'w') return fail('unexpected_turn');
    const from = rules.squareIndex(action.slice(0, 2)), to = rules.squareIndex(action.slice(2, 4));
    const promotion = action[4] || '';
    const legal = status.moves.find(move => move.from === from && move.to === to &&
      (move.promotion || '').toLowerCase() === promotion);
    if (!legal) return fail('illegal_move');
    apply(legal);
    if (!status.over) {
      const ai = rules.chooseMove(state, challenge.difficulty, random);
      if (!ai || state.turn !== 'b') return fail('opponent_move_failed');
      apply(ai);
    }
  }
  if (!status.over && actions.length !== MAX_ACTIONS) return fail('unfinished_round');
  if (!status.over) {
    return { ok: true, outcome: 'draw', reason: 'move limit', score: 0, points: 0, plies };
  }
  const outcome = status.reason === 'checkmate' ? (status.winner === 'w' ? 'win' : 'loss') : 'draw';
  return {
    ok: true, outcome, reason: status.reason,
    score: outcome === 'win' ? 200 : (outcome === 'draw' ? 70 : 0),
    points: outcome === 'win' ? 200 : 0, plies
  };
}

/** Internal adapter only. Catalog trace checks user, approved built-in version,
 * expiration and idempotency, then writes an evidence-bound points receipt.
 * No route registration, wallet settlement or production enablement here. */
function createChessRewardVerifier(db, {
  assetDirs = [resolve(__dirname, '../../Games/assets'), resolve(__dirname, '../public')],
  difficulty = 'easy', ...sessionOptions
} = {}) {
  if (!difficultyAllowed(difficulty)) throw new TypeError('Unsupported verified Chess difficulty');
  const { rules, rng } = reviewedChess(assetDirs);
  return createCatalogTraceVerifier(db, {
    gameId: GAME_ID, verifierId: VERIFIER_ID, maxActions: MAX_ACTIONS,
    choose: () => ({ difficulty, level: 1, rulesVersion: RULES_VERSION }),
    replay: (challenge, actions) => replayChess(rules, rng, challenge, actions)
  }, sessionOptions);
}

module.exports = { createChessRewardVerifier, replayChess, reviewedChess, RULES_HASH, VERIFIER_ID, MAX_ACTIONS };
