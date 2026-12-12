'use strict';

// Dormant replay adapter. Rules are injected at trusted startup from the
// shipped Bubble Shooter rules module, never received through an HTTP request.
const crypto = require('node:crypto');
const {deny} = require('./request.cjs');
const GAME = 'bubble-shooter';
const POLICY = 'verified-points-v1';
const VERIFIER = 'bubble-shooter-v1';
const WINDOW_MS = 30 * 60_000;
const MAX_ACTIONS = 220;
const AIM_LIMIT = 3900;
const MAX_LEVEL = 20;
const MIN_FINISH_MS = 1000;
const DIFFICULTIES = new Set(['easy','normal','hard']);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed = x => Number.isInteger(x) && x >= 0 && x < 4294967296;
const validRound = (level, difficulty) => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL && DIFFICULTIES.has(difficulty);
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const readyGame = g => g?.status === 'approved' && g.source === 'builtin' && validId(g.activeVersionId);

function snapshotActions(actions) {
  if (!Array.isArray(actions) || actions.length < 1 || actions.length > MAX_ACTIONS) deny('Invalid Bubble Shooter actions');
  return Array.from(actions, action => {
    if (action === 'swap' || (Number.isInteger(action) && Math.abs(action) <= AIM_LIMIT)) return action;
    deny('Invalid Bubble Shooter actions');
  });
}

function replayBubbleShooter(rules, {seed, level, difficulty}, actions) {
  if (!validSeed(seed) || !validRound(level, difficulty)) deny('Invalid Bubble Shooter round');
  return replay(rules, {seed, level, difficulty}, snapshotActions(actions));
}
function replay(rules, round, actions) {
  const game = rules.createVerifiedRound(round);
  let terminal = null, shots = 0;
  for (const action of actions) {
    if (terminal) deny('Bubble Shooter round already completed', 409);
    if (action === 'swap') {
      if (!game.swap()) deny('Bubble Shooter swap illegal', 409);
      continue;
    }
    const result = game.shoot(action);
    if (!result) deny('Bubble Shooter shot illegal', 409);
    terminal = result.finish;
    shots = result.shots;
  }
  if (!terminal) deny('Bubble Shooter run is not complete', 409);
  const {points} = game.snapshot();
  if (!Number.isSafeInteger(points) || points <= 0) deny('Bubble Shooter run earned no verified points', 409);
  return {points, shots};
}

function createBubbleShooterRewardVerifier(db, rules, {
  clock = Date.now, newSeed = () => crypto.randomInt(4294967296), newId = () => crypto.randomUUID()
} = {}) {
  if (typeof rules?.createVerifiedRound !== 'function' || rules.MAX_ACTIONS !== MAX_ACTIONS || rules.AIM_LIMIT !== AIM_LIMIT) {
    throw new TypeError('Pinned Bubble Shooter rules required');
  }
  const owner = uid => db.collection('users').doc(uid);
  const run = (uid, id) => owner(uid).collection('verifiedPointRuns').doc(id);
  const current = uid => owner(uid).collection('rewardChallenges').doc(GAME);
  const game = db.collection('games').doc(GAME);
  const read = async (t, ref) => (await t.get(ref)).data();
  const clientRun = ({sessionId, seed, versionId, level, difficulty, expiresAt}) =>
    ({sessionId, seed, versionId, level, difficulty, expiresAt, maxActions: MAX_ACTIONS, maxShots: rules.MAX_SHOTS, aimLimit: AIM_LIMIT});
  const validRun = (p, uid, id) => p?.uid === uid && p.sessionId === id && p.gameId === GAME && p.policy === POLICY &&
    p.verifierId === VERIFIER && validId(p.versionId) && validSeed(p.seed) && validRound(p.level, p.difficulty) &&
    Number.isSafeInteger(p.issuedAt) && Number.isSafeInteger(p.expiresAt) && p.expiresAt === p.issuedAt + WINDOW_MS;

  // level/difficulty are selected by a trusted server progression policy when integrated.
  async function issue(uid, {level = 1, difficulty = 'easy'} = {}) {
    if (!validId(uid)) deny('Bubble Shooter challenge unavailable', 404);
    if (!validRound(level, difficulty)) deny('Invalid Bubble Shooter round');
    const now = clock();
    return db.runTransaction(async t => {
      const [u, g, c] = await Promise.all([read(t, owner(uid)), read(t, game), read(t, current(uid))]);
      if (!active(u) || !readyGame(g)) deny('Bubble Shooter challenge unavailable', 404);
      if (validId(c?.sessionId)) {
        const p = await read(t, run(uid, c.sessionId));
        if (validRun(p, uid, c.sessionId) && !p.verification && p.versionId === g.activeVersionId && now >= p.issuedAt && now < p.expiresAt) {
          if (p.level !== level || p.difficulty !== difficulty) deny('An active Bubble Shooter round already exists', 409);
          return clientRun(p);
        }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || !validSeed(seed)) throw new Error('Invalid generated Bubble Shooter challenge');
      const p = {uid, sessionId, seed, level, difficulty, gameId: GAME, versionId: g.activeVersionId,
        policy: POLICY, verifierId: VERIFIER, issuedAt: now, expiresAt: now + WINDOW_MS};
      t.create(run(uid, sessionId), p);
      t.set(current(uid), {sessionId}, {merge: true});
      return clientRun(p);
    });
  }

  async function verify(uid, sessionId, actions) {
    if (!validId(uid) || !validId(sessionId)) deny('Bubble Shooter challenge unavailable', 404);
    const accepted = snapshotActions(actions);
    const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
    const now = clock();
    // Cache pure replay by authoritative round parameters across transaction retries.
    let result, replayKey;
    return db.runTransaction(async t => {
      const ref = run(uid, sessionId);
      const [u, p, g, c] = await Promise.all([read(t, owner(uid)), read(t, ref), read(t, game), read(t, current(uid))]);
      if (!active(u) || !validRun(p, uid, sessionId)) deny('Bubble Shooter challenge unavailable', 404);
      if (p.verification) {
        if (p.verification.evidenceHash !== evidenceHash) deny('Bubble Shooter challenge already verified with different actions', 409);
        return {sessionId, points: p.verification.points, alreadyVerified: true};
      }
      if (!readyGame(g) || p.versionId !== g.activeVersionId || now < p.issuedAt + MIN_FINISH_MS || now >= p.expiresAt || c?.sessionId !== sessionId) {
        deny('Bubble Shooter challenge not ready, expired or replaced', 409);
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
module.exports = {createBubbleShooterRewardVerifier, replayBubbleShooter, MAX_ACTIONS, AIM_LIMIT, WINDOW_MS, MIN_FINISH_MS};
