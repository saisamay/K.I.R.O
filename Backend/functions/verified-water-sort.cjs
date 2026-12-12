'use strict';

// Dormant replay adapter. Rules are injected at trusted startup from the
// shipped Water Sort rules module, never received through an HTTP request.
const crypto = require('node:crypto');
const {deny} = require('./request.cjs');
const GAME = 'water-sort';
const POLICY = 'verified-points-v1';
const VERIFIER = 'water-sort-v1';
const WINDOW_MS = 30 * 60_000;
const MAX_ACTIONS = 240;
const MAX_HINTS = 8;
const MAX_LEVEL = 20;
const DIFFICULTIES = new Set(['easy', 'medium', 'hard', 'expert']);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed = x => Number.isInteger(x) && x >= 0 && x < 4294967296;
const validRound = (level, difficulty) => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL && DIFFICULTIES.has(difficulty);
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const readyGame = g => g?.status === 'approved' && g.source === 'builtin' && validId(g.activeVersionId);

function seededWaterSort(seed) {
  if (!validSeed(seed)) throw new TypeError('Invalid Water Sort seed');
  // Numeric KiroShared.rng (Mulberry32); unsigned wrapping is intentional.
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function snapshotActions(actions) {
  if (!Array.isArray(actions) || actions.length < 1 || actions.length > MAX_ACTIONS) deny('Invalid Water Sort actions');
  let hints = 0;
  return Array.from(actions, action => {
    if (action === 'hint' && ++hints <= MAX_HINTS) return action;
    if (action === 'undo' || action === 'reset') return action;
    if (Array.isArray(action) && action.length === 2 &&
        [action[0], action[1]].every(n => Number.isInteger(n) && n >= 0 && n <= 9)) return [action[0], action[1]];
    deny('Invalid Water Sort actions');
  });
}

function replayWaterSort(rules, {seed, level, difficulty}, actions) {
  if (!validSeed(seed) || !validRound(level, difficulty)) deny('Invalid Water Sort round');
  return replay(rules, {seed, level, difficulty}, snapshotActions(actions));
}

function replay(rules, {seed, level, difficulty}, actions) {
  const cap = rules.CAPACITY;
  const original = rules.generate(level, difficulty, seededWaterSort(seed)).tubes;
  if (rules.isSolved(original, cap)) deny('Invalid starting Water Sort board', 409);
  let tubes = original, moves = 0, hints = 0;
  const undo = [];
  for (const action of actions) {
    if (rules.isSolved(tubes, cap)) deny('Water Sort round already completed', 409);
    if (action === 'reset') { tubes = original; moves = 0; hints = 0; undo.length = 0; continue; }
    if (action === 'undo') {
      const snapshot = undo.pop();
      if (!snapshot) deny('Water Sort undo unavailable', 409);
      ({tubes, moves, hints} = snapshot);
      continue;
    }
    if (action === 'hint') {
      // Mirror the shipped engine. Unsuccessful hint button presses are not evidence.
      if (!rules.solve(tubes, cap, 60000)?.length) deny('Water Sort hint unavailable', 409);
      hints++;
      continue;
    }
    const [from, to] = action;
    const result = rules.pour(tubes, from, to, cap);
    if (!result.ok) deny('Invalid Water Sort pour', 409);
    undo.push({tubes, moves, hints});
    if (undo.length > 80) undo.shift();
    tubes = result.tubes;
    moves++;
  }
  if (!rules.isSolved(tubes, cap)) deny('Water Sort round is not complete', 409);
  return {points: rules.scoreFor(level, moves, hints), moves, hints};
}

function createWaterSortRewardVerifier(db, rules, {
  clock = Date.now, newSeed = () => crypto.randomInt(4294967296), newId = () => crypto.randomUUID()
} = {}) {
  if (rules?.CAPACITY !== 4 || ['generate', 'isSolved', 'solve', 'pour', 'scoreFor'].some(k => typeof rules[k] !== 'function')) {
    throw new TypeError('Pinned Water Sort rules required');
  }
  const owner = uid => db.collection('users').doc(uid);
  const run = (uid, id) => owner(uid).collection('verifiedPointRuns').doc(id);
  const current = uid => owner(uid).collection('rewardChallenges').doc(GAME);
  const game = db.collection('games').doc(GAME);
  const read = async (t, ref) => (await t.get(ref)).data();
  const clientRun = ({sessionId, seed, versionId, level, difficulty, expiresAt}) =>
    ({sessionId, seed, versionId, level, difficulty, expiresAt, maxActions: MAX_ACTIONS, maxHints: MAX_HINTS});
  const validRun = (p, uid, id) => p?.uid === uid && p.sessionId === id && p.gameId === GAME && p.policy === POLICY &&
    p.verifierId === VERIFIER && validId(p.versionId) && validSeed(p.seed) && validRound(p.level, p.difficulty) &&
    Number.isSafeInteger(p.issuedAt) && Number.isSafeInteger(p.expiresAt) && p.expiresAt === p.issuedAt + WINDOW_MS;

  // level/difficulty are selected by a trusted server progression policy when integrated.
  async function issue(uid, {level = 1, difficulty = 'easy'} = {}) {
    if (!validId(uid)) deny('Water Sort challenge unavailable', 404);
    if (!validRound(level, difficulty)) deny('Invalid Water Sort round');
    const now = clock();
    return db.runTransaction(async t => {
      const [u, g, c] = await Promise.all([read(t, owner(uid)), read(t, game), read(t, current(uid))]);
      if (!active(u) || !readyGame(g)) deny('Water Sort challenge unavailable', 404);
      if (validId(c?.sessionId)) {
        const p = await read(t, run(uid, c.sessionId));
        if (validRun(p, uid, c.sessionId) && !p.verification && p.versionId === g.activeVersionId && now >= p.issuedAt && now < p.expiresAt) {
          if (p.level !== level || p.difficulty !== difficulty) deny('An active Water Sort round already exists', 409);
          return clientRun(p);
        }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || !validSeed(seed)) throw new Error('Invalid generated Water Sort challenge');
      const p = {uid, sessionId, seed, level, difficulty, gameId: GAME, versionId: g.activeVersionId,
        policy: POLICY, verifierId: VERIFIER, issuedAt: now, expiresAt: now + WINDOW_MS};
      t.create(run(uid, sessionId), p);
      t.set(current(uid), {sessionId}, {merge: true});
      return clientRun(p);
    });
  }

  async function verify(uid, sessionId, actions) {
    if (!validId(uid) || !validId(sessionId)) deny('Water Sort challenge unavailable', 404);
    const accepted = snapshotActions(actions);
    const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
    const now = clock();
    // Cache pure replay by authoritative round parameters across transaction retries.
    let result, replayKey;
    return db.runTransaction(async t => {
      const ref = run(uid, sessionId);
      const [u, p, g] = await Promise.all([read(t, owner(uid)), read(t, ref), read(t, game)]);
      if (!active(u) || !validRun(p, uid, sessionId)) deny('Water Sort challenge unavailable', 404);
      if (p.verification) {
        if (p.verification.evidenceHash !== evidenceHash) deny('Water Sort challenge already verified with different actions', 409);
        return {sessionId, points: p.verification.points, alreadyVerified: true};
      }
      if (!readyGame(g) || p.versionId !== g.activeVersionId || now < p.issuedAt || now >= p.expiresAt) {
        deny('Water Sort challenge expired or replaced', 409);
      }
      const key = JSON.stringify([p.seed, p.level, p.difficulty]);
      if (key !== replayKey) { result = replay(rules, p, accepted); replayKey = key; }
      t.set(ref, {verification: {sessionId, gameId: GAME, versionId: p.versionId, verifierId: VERIFIER,
        at: now, evidenceHash, ...result}}, {merge: true});
      return {sessionId, points: result.points, alreadyVerified: false};
    });
  }
  return {issue, verify};
}

module.exports = {createWaterSortRewardVerifier, replayWaterSort, seededWaterSort, MAX_ACTIONS, MAX_HINTS, WINDOW_MS};
