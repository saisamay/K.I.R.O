'use strict';

// An internal Firestore adapter; intentionally not registered by a route.
// Integrate only with the authenticated, verified-email, reviewed first-party
// player. The present unseeded local player cannot submit eligible rounds.
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Script, createContext } = require('node:vm');
const { deny } = require('./request.cjs');
const { createConnectFourReplay } = require('./verified-connect-four.cjs');

const GAME_ID = 'connect-four', VERSION_ID = 'v1', REPLAY_VERSION = 1;
const VERIFIER_ID = 'connect-four-seeded-v1', POLICY = 'verified-points-v1';
const MAX_SESSION_MS = 12 * 60_000, STARTS_PER_DAY = 12, MAX_ATTEMPTS = 4, DAY_MS = 86_400_000;
const MIN_PLY_PAIR_MS = 200;
const RULES_HASH = 'ec0aa751885bd465fb282e1163a42aa82b8c8be8e9a2879c007f3fbead2d31fa';
const RNG_HASH = '2618f3f3eba46e74ac3bb1326acb8ba9c9b7f3bc662e0dcab3a5dfa32d43d78f';
const hash = input => createHash('sha256').update(input).digest('hex');
const SOURCE_HASH = hash([GAME_ID + '-' + VERSION_ID, RULES_HASH, RNG_HASH].join(':'));
const validId = x => typeof x === 'string' && /^[0-9A-Za-z_-]{1,128}$/.test(x);
const epoch = x => Number.isSafeInteger(x) && x >= 0;
const seedFormat = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const active = u => u?.accountStatus === 'active' && u.onboardingComplete === true;
const difficultyAllowed = x => x === 'easy' || x === 'medium';

function loadReplay(dirs) {
  for (const dir of dirs) {
    let rulesSource, rngSource;
    try {
      rulesSource = readFileSync(resolve(dir, 'engines/connect-four/rules.js'));
      rngSource = readFileSync(resolve(dir, 'shared/core.js'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    if (hash(rulesSource) !== RULES_HASH || hash(rngSource) !== RNG_HASH) {
      throw new Error('Reviewed Connect Four replay assets differ from v1');
    }
    // Use exactly the hash-checked bytes and avoid mutating application globals.
    const context = createContext({});
    new Script(rngSource.toString('utf8')).runInContext(context, { timeout: 100 });
    new Script(rulesSource.toString('utf8')).runInContext(context, { timeout: 100 });
    return createConnectFourReplay({ rules: context.KiroConnectFourRules, rng: context.KiroShared.rng });
  }
  throw new Error('Reviewed Connect Four replay assets are unavailable');
}

function columnsFor(payload) {
  if (!payload || Object.getPrototypeOf(payload) !== Object.prototype ||
      Object.keys(payload).length !== 1 || !Object.hasOwn(payload, 'columns') ||
      !Array.isArray(payload.columns) || payload.columns.length < 1 || payload.columns.length > 21) {
    deny('Invalid Connect Four move list', 400);
  }
  const columns = [];
  for (let i = 0; i < payload.columns.length; i++) {
    const c = payload.columns[i];
    if (!Object.hasOwn(payload.columns, i) || !Number.isInteger(c) || c < 0 || c >= 7) {
      deny('Invalid Connect Four column', 400);
    }
    columns.push(c);
  }
  return columns;
}

function createConnectFourSessionVerifier(db, {
  clock = Date.now, newId = randomUUID, newSeed = () => randomBytes(32).toString('hex'),
  difficulty = 'easy', enforceCatalog = false, assetDirs = [resolve(__dirname, '../../Games/assets'), resolve(__dirname, '../public')]
} = {}) {
  if (!difficultyAllowed(difficulty)) throw new TypeError('Unsupported Connect Four reward difficulty');
  const replay = loadReplay(assetDirs);
  const user = uid => db.collection('users').doc(uid);
  const catalog = db.collection('games').doc(GAME_ID);
  async function verifiedCatalog(t) {
    if (!enforceCatalog) return VERSION_ID;
    const g=await get(t,catalog);
    if(g?.status!=='approved'||g.source!=='builtin'||!validId(g.activeVersionId))deny('Connect Four unavailable',404);
    const v=await get(t,catalog.collection('versions').doc(g.activeVersionId));
    if(v?.runtimeEntry!=='bundled-v2:connect-four'||v.config?.engine!=='v2'||v.config?.gameId!==GAME_ID)deny('Connect Four version not reviewed',404);
    return g.activeVersionId;
  }
  const marker = uid => user(uid).collection('rewardChallenges').doc(GAME_ID);
  const receipt = (uid, sessionId) => user(uid).collection('verifiedPointRuns').doc(sessionId);
  const get = async (transaction, ref) => (await transaction.get(ref)).data();
  const now = () => {
    const time = clock();
    if (!epoch(time) || !epoch(time + MAX_SESSION_MS)) throw new Error('Invalid Connect Four session clock');
    return time;
  };
  const isBound = (r, uid, sid) => r?.uid === uid && r.sessionId === sid && r.gameId === GAME_ID &&
    validId(r.versionId) && (enforceCatalog || r.versionId===VERSION_ID) && r.version === REPLAY_VERSION && r.sourceHash === SOURCE_HASH &&
    r.verifierId === VERIFIER_ID && r.policy === POLICY && difficultyAllowed(r.difficulty) &&
    seedFormat(r.seed) && epoch(r.issuedAt) && r.expiresAt === r.issuedAt + MAX_SESSION_MS &&
    epoch(r.attempts) && r.attempts <= MAX_ATTEMPTS;
  const publicRound = r => ({
    gameId: GAME_ID, versionId: r.versionId, version: REPLAY_VERSION, verifierId: VERIFIER_ID, sourceHash: SOURCE_HASH,
    sessionId: r.sessionId, difficulty: r.difficulty, seed: r.seed, expiresAt: r.expiresAt
  });
  const resultView = (r, alreadyVerified) => ({
    gameId: GAME_ID, sessionId: r.sessionId, outcome: r.outcome, score: r.score, points: r.points, alreadyVerified
  });

  async function issue(uid) {
    if (!validId(uid)) deny('Connect Four round unavailable', 404);
    return db.runTransaction(async t => {
      const time = now(), today = Math.floor(time / DAY_MS), currentRef = marker(uid);
      const [account, current] = await Promise.all([get(t, user(uid)), get(t, currentRef)]);
      if (!active(account)) deny('Connect Four round unavailable', 404);
      const catalogVersion=await verifiedCatalog(t);
      if (current) {
        if (!validId(current.sessionId) || !epoch(current.day) || current.day > today ||
            !epoch(current.starts) || !current.starts || current.starts > STARTS_PER_DAY) {
          deny('Connect Four round unavailable', 409);
        }
        const prior = await get(t, receipt(uid, current.sessionId));
        if (!isBound(prior, uid, current.sessionId) || time < prior.issuedAt) deny('Connect Four round unavailable', 409);
        if (prior.versionId===catalogVersion && !prior.verification && prior.attempts < MAX_ATTEMPTS && time < prior.expiresAt) return publicRound(prior);
      }
      const starts = current?.day === today ? current.starts : 0;
      if (starts >= STARTS_PER_DAY) {
        try { deny('Daily Connect Four round limit reached', 429); }
        catch (error) { error.retryAfter = Math.max(1, Math.ceil(((today + 1) * DAY_MS - time) / 1000)); throw error; }
      }
      const sessionId = newId(), seed = newSeed();
      if (!validId(sessionId) || sessionId === current?.sessionId || !seedFormat(seed)) {
        throw new Error('Unable to issue Connect Four round');
      }
      const r = {
        uid, sessionId, gameId: GAME_ID, versionId: catalogVersion, version: REPLAY_VERSION, sourceHash: SOURCE_HASH,
        verifierId: VERIFIER_ID, policy: POLICY, seed, difficulty, issuedAt: time, expiresAt: time + MAX_SESSION_MS, attempts: 0
      };
      t.create(receipt(uid, sessionId), r);
      t.set(currentRef, { sessionId, day: today, starts: starts + 1 });
      return publicRound(r);
    });
  }

  async function verify(uid, sessionId, payload) {
    if (!validId(uid) || !validId(sessionId)) deny('Connect Four round unavailable', 404);
    const columns = columnsFor(payload);
    const decision = await db.runTransaction(async t => {
      const time = now(), ref = receipt(uid, sessionId);
      const [account, r, current] = await Promise.all([get(t, user(uid)), get(t, ref), get(t, marker(uid))]);
      if (!active(account) || !isBound(r, uid, sessionId)) deny('Connect Four round unavailable', 404);
      const evidenceHash = hash(JSON.stringify([uid, sessionId, SOURCE_HASH, VERIFIER_ID, r.difficulty, r.seed, columns]));
      if (r.verification) {
        if (r.verification.evidenceHash !== evidenceHash) deny('Connect Four round already verified', 409);
        return resultView(r.verification, true);
      }
      if (time < r.issuedAt || time >= r.expiresAt || current?.sessionId !== sessionId || (await verifiedCatalog(t))!==r.versionId) {
        deny('Connect Four round expired or replaced', 409);
      }
      if (r.attempts >= MAX_ATTEMPTS) deny('Connect Four proof limit reached', 429);
      // Modest pacing rejects immediate requests, not scripted gameplay.
      if (time - r.issuedAt < (columns.length - 1) * MIN_PLY_PAIR_MS) {
        deny('Connect Four round submitted too soon', 409);
      }
      const checked = replay.verify(r, { columns });
      const attempts = r.attempts + 1;
      if (!checked.ok) {
        t.set(ref, { attempts }, { merge: true });
        return null; // Commit the failed-attempt count before reporting rejection.
      }
      const verification = {
        sessionId, gameId: GAME_ID, versionId: r.versionId, verifierId: VERIFIER_ID, at: time, evidenceHash,
        outcome: checked.outcome, score: checked.score, turns: checked.turns, plies: checked.plies,
        points: checked.score
      };
      t.set(ref, { attempts, verification }, { merge: true });
      return resultView(verification, false);
    });
    if (!decision) deny('Connect Four result could not be verified', 409);
    return decision;
  }

  // No wallet dependency or settlement. A future routed integration should
  // use the existing verified-points bank with this immutable receipt only.
  return { issue, verify };
}

module.exports = { createConnectFourSessionVerifier, MAX_SESSION_MS, STARTS_PER_DAY, MAX_ATTEMPTS, SOURCE_HASH };
