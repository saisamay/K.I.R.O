'use strict';

// Dormant replay adapter. Rules are injected at trusted startup from the
// shipped Color Flow rules module, never received through an HTTP request.
const crypto = require('node:crypto');
const {deny} = require('./request.cjs');
const GAME = 'color-flow';
const POLICY = 'verified-points-v1';
const VERIFIER = 'color-flow-v1';
const WINDOW_MS = 30 * 60_000;
const MAX_ACTIONS = 512;
const MAX_HINTS = 12;
const MAX_LEVEL = 20;
const MIN_FINISH_MS = 1000;
const DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed = x => Number.isInteger(x) && x >= 0 && x < 4294967296;
const validRound = (level, difficulty) => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL && DIFFICULTIES.has(difficulty);
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const readyGame = g => g?.status === 'approved' && g.source === 'builtin' && validId(g.activeVersionId);

function seededColorFlow(seed) {
  if (!validSeed(seed)) throw new TypeError('Invalid Color Flow seed');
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
  if (!Array.isArray(actions) || actions.length < 1 || actions.length > MAX_ACTIONS) deny('Invalid Color Flow actions');
  let hints = 0;
  return Array.from(actions, action => {
    if (action === 'hint' && ++hints <= MAX_HINTS) return action;
    if (action === 'undo' || action === 'reset') return action;
    if (Array.isArray(action) && action.length === 2 && (action[0] === 'start' || action[0] === 'extend') &&
        Number.isInteger(action[1]) && action[1] >= 0 && action[1] < 64) return [action[0], action[1]];
    deny('Invalid Color Flow actions');
  });
}

function replayColorFlow(rules, {seed, level, difficulty}, actions) {
  if (!validSeed(seed) || !validRound(level, difficulty)) deny('Invalid Color Flow round');
  return replay(rules, {seed, level, difficulty}, snapshotActions(actions));
}

function replay(rules, {seed, level, difficulty}, actions) {
  const puzzle = rules.generate(level, difficulty, seededColorFlow(seed));
  let paths = rules.emptyPaths(puzzle.colourCount), activeColor = null, moves = 0, hints = 0;
  const undo = [];
  const remember = () => {
    undo.push({paths: paths.map(path => path.slice()), moves, hints});
    if (undo.length > 100) undo.shift();
  };
  for (const action of actions) {
    if (rules.solved(paths, puzzle.endpoints, puzzle.size)) deny('Color Flow round already completed', 409);
    if (action === 'reset') {
      // In-board Reset paths preserves hints and undo history in the shipped engine.
      paths = rules.emptyPaths(puzzle.colourCount); activeColor = null; moves = 0; continue;
    }
    if (action === 'undo') {
      const snapshot = undo.pop();
      if (!snapshot) deny('Color Flow undo unavailable', 409);
      ({paths, moves, hints} = snapshot); activeColor = null;
      continue;
    }
    if (action === 'hint') {
      const hint = rules.hintPaths(puzzle, paths);
      if (!hint) deny('Color Flow hint unavailable', 409);
      remember();
      paths = hint.paths; activeColor = null; hints++;
      continue;
    }
    const [type, index] = action;
    if (index >= puzzle.total) deny('Color Flow cell outside board', 409);
    if (type === 'start') {
      const color = rules.endpointAt(puzzle.endpoints, index);
      if (color >= 0) {
        remember(); paths[color] = [index]; activeColor = color;
      } else {
        const owner = paths.findIndex(path => path.includes(index));
        if (owner < 0) deny('Color Flow start requires an endpoint or path', 409);
        remember(); paths[owner].length = paths[owner].indexOf(index) + 1; activeColor = owner;
      }
      continue;
    }
    const decision = rules.extendDecision(puzzle, paths, activeColor, index);
    if (!['append', 'link', 'backtrack'].includes(decision)) deny('Invalid Color Flow path extension', 409);
    const path = paths[activeColor];
    remember();
    if (decision === 'backtrack') path.length = path.indexOf(index) + 1;
    else {
      path.push(index); moves++;
      if (decision === 'link') activeColor = null;
    }
  }
  if (!rules.solved(paths, puzzle.endpoints, puzzle.size)) deny('Color Flow round is not complete', 409);
  return {points: rules.scoreFor(puzzle.size, moves, hints), moves, hints};
}

function createColorFlowRewardVerifier(db, rules, {
  clock = Date.now, newSeed = () => crypto.randomInt(4294967296), newId = () => crypto.randomUUID()
} = {}) {
  if (!rules || ['generate', 'emptyPaths', 'solved', 'endpointAt', 'extendDecision', 'hintPaths', 'scoreFor'].some(k => typeof rules[k] !== 'function')) {
    throw new TypeError('Pinned Color Flow rules required');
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
    if (!validId(uid)) deny('Color Flow challenge unavailable', 404);
    if (!validRound(level, difficulty)) deny('Invalid Color Flow round');
    const now = clock();
    return db.runTransaction(async t => {
      const [u, g, c] = await Promise.all([read(t, owner(uid)), read(t, game), read(t, current(uid))]);
      if (!active(u) || !readyGame(g)) deny('Color Flow challenge unavailable', 404);
      if (validId(c?.sessionId)) {
        const p = await read(t, run(uid, c.sessionId));
        if (validRun(p, uid, c.sessionId) && !p.verification && p.versionId === g.activeVersionId && now >= p.issuedAt && now < p.expiresAt) {
          if (p.level !== level || p.difficulty !== difficulty) deny('An active Color Flow round already exists', 409);
          return clientRun(p);
        }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || !validSeed(seed)) throw new Error('Invalid generated Color Flow challenge');
      const p = {uid, sessionId, seed, level, difficulty, gameId: GAME, versionId: g.activeVersionId,
        policy: POLICY, verifierId: VERIFIER, issuedAt: now, expiresAt: now + WINDOW_MS};
      t.create(run(uid, sessionId), p);
      t.set(current(uid), {sessionId}, {merge: true});
      return clientRun(p);
    });
  }

  async function verify(uid, sessionId, actions) {
    if (!validId(uid) || !validId(sessionId)) deny('Color Flow challenge unavailable', 404);
    const accepted = snapshotActions(actions);
    const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
    const now = clock();
    // Cache pure replay by authoritative round parameters across transaction retries.
    let result, replayKey;
    return db.runTransaction(async t => {
      const ref = run(uid, sessionId);
      const [u, p, g, c] = await Promise.all([read(t, owner(uid)), read(t, ref), read(t, game), read(t, current(uid))]);
      if (!active(u) || !validRun(p, uid, sessionId)) deny('Color Flow challenge unavailable', 404);
      if (p.verification) {
        if (p.verification.evidenceHash !== evidenceHash) deny('Color Flow challenge already verified with different actions', 409);
        return {sessionId, points: p.verification.points, alreadyVerified: true};
      }
      if (!readyGame(g) || p.versionId !== g.activeVersionId || now < p.issuedAt + MIN_FINISH_MS || now >= p.expiresAt || c?.sessionId !== sessionId) {
        deny('Color Flow challenge not ready, expired or replaced', 409);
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

// A legal replay is not proof of human play. Live rollout needs authenticated
// route gates, abuse limits, telemetry and transactional wallet settlement.
module.exports = {createColorFlowRewardVerifier, replayColorFlow, seededColorFlow, MAX_ACTIONS, MAX_HINTS, WINDOW_MS, MIN_FINISH_MS};
