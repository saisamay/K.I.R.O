'use strict';

// Dormant replay adapter. Rules are injected at trusted startup from the
// shipped Hidden Objects engine rules export, never received through an HTTP request.
const crypto = require('node:crypto');
const {deny} = require('./request.cjs');
const GAME = 'hidden-objects';
const POLICY = 'verified-points-v1';
const VERIFIER = 'hidden-objects-v1';
const MAX_ACTIONS = 96;
const MAX_LEVEL = 20;
const DIFFICULTIES = new Set(['easy', 'normal', 'hard']);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed = x => Number.isInteger(x) && x >= 0 && x < 4294967296;
const validRound = (rules, level, difficulty, sceneIndex) => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL &&
  DIFFICULTIES.has(difficulty) && Number.isInteger(sceneIndex) && sceneIndex >= 0 && sceneIndex < rules.SCENES.length;
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const readyGame = g => g?.status === 'approved' && g.source === 'builtin' && validId(g.activeVersionId);

function snapshotActions(rules, actions) {
  if (!Array.isArray(actions) || !actions.length || actions.length > MAX_ACTIONS) deny('Invalid Hidden Objects actions');
  return Array.from(actions, action => {
    if (action === 'hint') return action;
    if (!Array.isArray(action) || action.length !== 3 || action[0] !== 'tap') deny('Invalid Hidden Objects actions');
    const [, x, y] = action;
    if (!Number.isInteger(x) || x < 0 || x > rules.W * rules.UNITS ||
        !Number.isInteger(y) || y < 0 || y > rules.H * rules.UNITS) deny('Invalid Hidden Objects actions');
    return ['tap', x, y];
  });
}

function replayHiddenObjects(rules, {seed, level, difficulty, sceneIndex}, actions, elapsedMs) {
  if (!validSeed(seed) || !validRound(rules,level,difficulty,sceneIndex) ||
      !Number.isSafeInteger(elapsedMs) || elapsedMs < 0) deny('Invalid Hidden Objects round');
  return replay(rules, {seed,difficulty,sceneIndex}, snapshotActions(rules,actions), elapsedMs);
}

function replay(rules, {seed,difficulty,sceneIndex}, actions, elapsedMs) {
  const list = rules.buildPlacements(sceneIndex,seed);
  const found = new Set();
  let wrong = 0, hints = 0;
  for (const action of actions) {
    if (found.size === list.length) deny('Hidden Objects round already completed',409);
    if (action === 'hint') {
      if (++hints > rules.HINTS[difficulty]) deny('Hidden Objects hints exhausted',409);
    } else {
      const [,x,y] = action;
      const item = rules.hit(list,found,x/rules.UNITS,y/rules.UNITS,difficulty);
      if (item) found.add(item.id); else wrong++;
    }
    // Time is derived from server receipt, never from a caller's action timestamp.
    // All accepted penalties precede final completion, so a late final action is invalid.
    if (rules.timeLeft(difficulty,elapsedMs,wrong,hints) <= 0) deny('Hidden Objects ran out of time',409);
  }
  if (found.size !== list.length) deny('Hidden Objects round is not complete',409);
  const remainingMs = rules.timeLeft(difficulty,elapsedMs,wrong,hints);
  return {points:rules.scoreForWin(found.size,remainingMs,wrong).points,found:found.size,wrong,hints,remainingMs};
}

function createHiddenObjectsRewardVerifier(db, rules, {
  clock = Date.now, newSeed = () => crypto.randomInt(4294967296), newId = () => crypto.randomUUID()
} = {}) {
  if (rules?.W !== 640 || rules.H !== 800 || rules.UNITS !== 16 || rules.SCENES?.length !== 3 ||
      ['buildPlacements','hit','timeLeft','scoreForWin'].some(k=>typeof rules[k] !== 'function')) {
    throw new TypeError('Pinned Hidden Objects rules required');
  }
  const owner = uid => db.collection('users').doc(uid);
  const run = (uid, id) => owner(uid).collection('verifiedPointRuns').doc(id);
  const current = uid => owner(uid).collection('rewardChallenges').doc(GAME);
  const game = db.collection('games').doc(GAME);
  const operation = (uid,id) => owner(uid).collection('verifiedHiddenObjectsStarts').doc(id);
  const read = async (t, ref) => (await t.get(ref)).data();
  const clientRun = ({sessionId, seed, versionId, level, difficulty, sceneIndex, issuedAt, expiresAt}) =>
    ({sessionId, seed, versionId, level, difficulty, sceneIndex, issuedAt, expiresAt, maxActions: MAX_ACTIONS});
  const validRun = (p, uid, id) => p?.uid === uid && p.sessionId === id && p.gameId === GAME && p.policy === POLICY &&
    p.verifierId === VERIFIER && validId(p.versionId) && validSeed(p.seed) && validRound(rules,p.level,p.difficulty,p.sceneIndex) &&
    Number.isSafeInteger(p.issuedAt) && Number.isSafeInteger(p.expiresAt) && p.expiresAt === p.issuedAt + rules.LIMIT[p.difficulty] * 1000;

  // level/difficulty are selected by a trusted server progression policy when integrated.
  async function issue(uid, {level = 1, difficulty = 'easy', sceneIndex = 0, operationId = null} = {}) {
    if (!validId(uid)) deny('Hidden Objects challenge unavailable', 404);
    if (!validRound(rules,level,difficulty,sceneIndex) || (operationId !== null && !validId(operationId))) deny('Invalid Hidden Objects round');
    const now = clock();
    return db.runTransaction(async t => {
      const [u, g, c] = await Promise.all([read(t, owner(uid)), read(t, game), read(t, current(uid))]);
      if (!active(u) || !readyGame(g)) deny('Hidden Objects challenge unavailable', 404);
      const opRef = operationId === null ? null : operation(uid,operationId);
      const prior = opRef ? await read(t,opRef) : null;
      if (prior) {
        if (!validId(prior.sessionId)) deny('Hidden Objects operation unavailable',409);
        const p = await read(t,run(uid,prior.sessionId));
        if (!validRun(p,uid,prior.sessionId)||p.versionId!==g.activeVersionId||now<p.issuedAt||now>=p.expiresAt||
            p.level!==level||p.difficulty!==difficulty||p.sceneIndex!==sceneIndex) deny('Hidden Objects operation expired or replaced',409);
        return clientRun(p);
      }
      if (validId(c?.sessionId)) {
        const p = await read(t, run(uid, c.sessionId));
        if (validRun(p, uid, c.sessionId) && !p.verification && p.versionId === g.activeVersionId && now >= p.issuedAt && now < p.expiresAt) {
          if (p.level !== level || p.difficulty !== difficulty || p.sceneIndex !== sceneIndex) deny('An active Hidden Objects round already exists', 409);
          return clientRun(p);
        }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || !validSeed(seed)) throw new Error('Invalid generated Hidden Objects challenge');
      const p = {uid, sessionId, seed, level, difficulty, sceneIndex, gameId: GAME, versionId: g.activeVersionId,
        policy: POLICY, verifierId: VERIFIER, issuedAt: now, expiresAt: now + rules.LIMIT[difficulty] * 1000};
      t.create(run(uid, sessionId), p);
      t.set(current(uid), {sessionId}, {merge: true});
      if (opRef) t.create(opRef,{sessionId,expiresAt:p.expiresAt});
      return clientRun(p);
    });
  }

  async function verify(uid, sessionId, actions) {
    if (!validId(uid) || !validId(sessionId)) deny('Hidden Objects challenge unavailable', 404);
    const accepted = snapshotActions(rules,actions);
    const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
    const now = clock();
    // Cache pure replay by authoritative round parameters across transaction retries.
    let result, replayKey;
    return db.runTransaction(async t => {
      const ref = run(uid, sessionId);
      const [u, p, g] = await Promise.all([read(t, owner(uid)), read(t, ref), read(t, game)]);
      if (!active(u) || !validRun(p, uid, sessionId)) deny('Hidden Objects challenge unavailable', 404);
      if (p.verification) {
        if (p.verification.evidenceHash !== evidenceHash) deny('Hidden Objects challenge already verified with different actions', 409);
        return {sessionId, points: p.verification.points, alreadyVerified: true};
      }
      if (!readyGame(g) || p.versionId !== g.activeVersionId || now < p.issuedAt || now >= p.expiresAt) {
        deny('Hidden Objects challenge expired or replaced', 409);
      }
      const key = JSON.stringify([p.seed,p.level,p.difficulty,p.sceneIndex,p.issuedAt]);
      if (key !== replayKey) { result = replay(rules, p, accepted, now - p.issuedAt); replayKey = key; }
      t.set(ref, {verification: {sessionId, gameId: GAME, versionId: p.versionId, verifierId: VERIFIER,
        at: now, evidenceHash, ...result}}, {merge: true});
      return {sessionId, points: result.points, alreadyVerified: false};
    });
  }
  return {issue, verify};
}

module.exports = {createHiddenObjectsRewardVerifier, replayHiddenObjects, MAX_ACTIONS};
