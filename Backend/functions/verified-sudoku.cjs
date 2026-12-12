'use strict';

// Dormant replay adapter. Rules are injected at trusted startup from the
// shipped Sudoku rules module, never received through an HTTP request.
const crypto = require('node:crypto');
const {deny} = require('./request.cjs');
const GAME = 'sudoku';
const POLICY = 'verified-points-v1';
const VERIFIER = 'sudoku-v1';
const WINDOW_MS = 30 * 60_000;
const MAX_ACTIONS = 360;
const MAX_LEVEL = 20;
const DIFFICULTIES = new Set(['easy', 'medium', 'hard', 'expert']);
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed = x => Number.isInteger(x) && x >= 0 && x < 4294967296;
const validRound = (level, difficulty) => Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL && DIFFICULTIES.has(difficulty);
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const readyGame = g => g?.status === 'approved' && g.source === 'builtin' && validId(g.activeVersionId);

function seededSudoku(seed) {
  if (!validSeed(seed)) throw new TypeError('Invalid Sudoku seed');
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
  if (!Array.isArray(actions) || !actions.length || actions.length > MAX_ACTIONS) deny('Invalid Sudoku actions');
  return Array.from(actions, action => {
    if (action === 'undo') return action;
    if (!Array.isArray(action)) deny('Invalid Sudoku actions');
    const [kind, index, digit] = action;
    if (!Number.isInteger(index) || index < 0 || index >= 81) deny('Invalid Sudoku actions');
    if ((kind === 'erase' || kind === 'hint') && action.length === 2) return [kind, index];
    if ((kind === 'digit' || kind === 'note') && action.length === 3 &&
        Number.isInteger(digit) && digit >= 1 && digit <= 9) return [kind, index, digit];
    deny('Invalid Sudoku actions');
  });
}

function replaySudoku(rules, {seed, level, difficulty}, actions, elapsedSeconds) {
  if (!validSeed(seed) || !validRound(level, difficulty) ||
      !Number.isInteger(elapsedSeconds) || elapsedSeconds < 0 || elapsedSeconds >= WINDOW_MS / 1000) {
    deny('Invalid Sudoku round');
  }
  return replay(rules, {seed, difficulty}, snapshotActions(actions), elapsedSeconds);
}

function replay(rules, {seed, difficulty}, actions, elapsedSeconds) {
  const {givens, solution} = rules.generate(difficulty, seededSudoku(seed));
  let values = Int8Array.from(givens), notes = new Int16Array(81), mistakes = 0, hints = 0;
  const undo = [];
  const solved = () => rules.isSolved(values, solution);
  function snapshot() {
    undo.push({values: values.slice(), notes: notes.slice(), mistakes, hints});
    if (undo.length > 120) undo.shift();
  }
  function removePeerNotes(index, digit) {
    const r = rules.rowOf(index), c = rules.colOf(index), b = rules.boxOf(index);
    for (let i = 0; i < 81; i++) {
      if (i !== index && (rules.rowOf(i) === r || rules.colOf(i) === c || rules.boxOf(i) === b)) {
        notes[i] &= ~(1 << digit);
      }
    }
  }

  for (const action of actions) {
    if (solved()) deny('Sudoku round already completed', 409);
    if (action === 'undo') {
      const last = undo.pop();
      if (!last) deny('Sudoku undo unavailable', 409);
      ({values, notes, mistakes, hints} = last);
      continue;
    }
    const [kind, index, digit] = action;
    if (givens[index]) deny('Cannot change a Sudoku given', 409);
    if (kind === 'erase' && !values[index] && !notes[index]) deny('Sudoku erase unavailable', 409);
    if (kind === 'hint' && values[index] === solution[index]) deny('Sudoku hint unavailable', 409);
    snapshot();
    if (kind === 'note') {
      if (!values[index]) notes[index] ^= 1 << digit;
      continue;
    }
    notes[index] = 0;
    if (kind === 'erase') { values[index] = 0; continue; }
    if (kind === 'hint') {
      // The shipped UI picks any unsolved editable cell; only that cell index
      // is evidence, never its value. The server supplies the digit here.
      hints++;
      values[index] = solution[index];
    } else {
      values[index] = digit;
      if (digit !== solution[index]) {
        mistakes++;
        if (difficulty === 'expert' && mistakes >= 3) deny('Sudoku expert round ended after three mistakes', 409);
        continue;
      }
    }
    removePeerNotes(index, values[index]);
  }
  if (!solved()) deny('Sudoku round is not complete', 409);
  return {points: rules.scoreForWin(difficulty, mistakes, hints, elapsedSeconds), mistakes, hints, elapsedSeconds};
}

function createSudokuRewardVerifier(db, rules, {
  clock = Date.now, newSeed = () => crypto.randomInt(4294967296), newId = () => crypto.randomUUID()
} = {}) {
  if (rules?.CELLS !== 81 || ['generate', 'isSolved', 'rowOf', 'colOf', 'boxOf', 'scoreForWin'].some(k => typeof rules[k] !== 'function')) {
    throw new TypeError('Pinned Sudoku rules required');
  }
  const owner = uid => db.collection('users').doc(uid);
  const run = (uid, id) => owner(uid).collection('verifiedPointRuns').doc(id);
  const current = uid => owner(uid).collection('rewardChallenges').doc(GAME);
  const game = db.collection('games').doc(GAME);
  const operation = (uid,id) => owner(uid).collection('verifiedSudokuStarts').doc(id);
  const read = async (t, ref) => (await t.get(ref)).data();
  const clientRun = ({sessionId, seed, versionId, level, difficulty, expiresAt}) =>
    ({sessionId, seed, versionId, level, difficulty, expiresAt, maxActions: MAX_ACTIONS});
  const validRun = (p, uid, id) => p?.uid === uid && p.sessionId === id && p.gameId === GAME && p.policy === POLICY &&
    p.verifierId === VERIFIER && validId(p.versionId) && validSeed(p.seed) && validRound(p.level, p.difficulty) &&
    Number.isSafeInteger(p.issuedAt) && Number.isSafeInteger(p.expiresAt) && p.expiresAt === p.issuedAt + WINDOW_MS;

  // level/difficulty are selected by a trusted server progression policy when integrated.
  async function issue(uid, {level = 1, difficulty = 'easy', operationId = null} = {}) {
    if (!validId(uid)) deny('Sudoku challenge unavailable', 404);
    if (!validRound(level, difficulty) || (operationId !== null && !validId(operationId))) deny('Invalid Sudoku round');
    const now = clock();
    return db.runTransaction(async t => {
      const [u, g, c] = await Promise.all([read(t, owner(uid)), read(t, game), read(t, current(uid))]);
      if (!active(u) || !readyGame(g)) deny('Sudoku challenge unavailable', 404);
      const opRef = operationId === null ? null : operation(uid,operationId);
      const prior = opRef ? await read(t,opRef) : null;
      if (prior) {
        if (!validId(prior.sessionId)) deny('Sudoku operation unavailable',409);
        const p = await read(t,run(uid,prior.sessionId));
        if (!validRun(p,uid,prior.sessionId)||p.versionId!==g.activeVersionId||now<p.issuedAt||now>=p.expiresAt||
            p.level!==level||p.difficulty!==difficulty) deny('Sudoku operation expired or replaced',409);
        return clientRun(p);
      }
      if (validId(c?.sessionId)) {
        const p = await read(t, run(uid, c.sessionId));
        if (validRun(p, uid, c.sessionId) && !p.verification && p.versionId === g.activeVersionId && now >= p.issuedAt && now < p.expiresAt) {
          if (p.level !== level || p.difficulty !== difficulty) deny('An active Sudoku round already exists', 409);
          return clientRun(p);
        }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || !validSeed(seed)) throw new Error('Invalid generated Sudoku challenge');
      const p = {uid, sessionId, seed, level, difficulty, gameId: GAME, versionId: g.activeVersionId,
        policy: POLICY, verifierId: VERIFIER, issuedAt: now, expiresAt: now + WINDOW_MS};
      t.create(run(uid, sessionId), p);
      t.set(current(uid), {sessionId}, {merge: true});
      if (opRef) t.create(opRef,{sessionId,expiresAt:p.expiresAt});
      return clientRun(p);
    });
  }

  async function verify(uid, sessionId, actions) {
    if (!validId(uid) || !validId(sessionId)) deny('Sudoku challenge unavailable', 404);
    const accepted = snapshotActions(actions);
    const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
    const now = clock();
    // Cache pure replay by authoritative round parameters across transaction retries.
    let result, replayKey;
    return db.runTransaction(async t => {
      const ref = run(uid, sessionId);
      const [u, p, g] = await Promise.all([read(t, owner(uid)), read(t, ref), read(t, game)]);
      if (!active(u) || !validRun(p, uid, sessionId)) deny('Sudoku challenge unavailable', 404);
      if (p.verification) {
        if (p.verification.evidenceHash !== evidenceHash) deny('Sudoku challenge already verified with different actions', 409);
        return {sessionId, points: p.verification.points, alreadyVerified: true};
      }
      if (!readyGame(g) || p.versionId !== g.activeVersionId || now < p.issuedAt || now >= p.expiresAt) {
        deny('Sudoku challenge expired or replaced', 409);
      }
      const key = JSON.stringify([p.seed, p.level, p.difficulty, p.issuedAt]);
      if (key !== replayKey) { result = replay(rules, p, accepted, Math.floor((now - p.issuedAt) / 1000)); replayKey = key; }
      t.set(ref, {verification: {sessionId, gameId: GAME, versionId: p.versionId, verifierId: VERIFIER,
        at: now, evidenceHash, ...result}}, {merge: true});
      return {sessionId, points: result.points, alreadyVerified: false};
    });
  }
  return {issue, verify};
}

module.exports = {createSudokuRewardVerifier, replaySudoku, seededSudoku, MAX_ACTIONS, WINDOW_MS};
