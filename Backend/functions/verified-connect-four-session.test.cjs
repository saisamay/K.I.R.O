'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve } = require('node:path');
const { createConnectFourSessionVerifier, MAX_SESSION_MS, MAX_ATTEMPTS, STARTS_PER_DAY, SOURCE_HASH } =
  require('./verified-connect-four-session.cjs');

const win = [3, 6, 6, 4, 3, 6, 4, 1, 2, 5];
const loss = [3, 4, 1, 4, 2, 1, 6, 5, 0];
const draw = [3, 5, 5, 2, 6, 2, 4, 5, 5, 1, 4, 0, 6, 3, 2, 3, 1, 6, 2, 1, 0];
const owner = { accountStatus: 'active', onboardingComplete: true, coins: 74 };

function fakeDb() {
  const data = new Map();
  const collection = prefix => ({
    doc(id) {
      const path = prefix + '/' + id;
      return { path, collection: next => collection(path + '/' + next) };
    }
  });
  let queue = Promise.resolve();
  const snapshot = path => ({ data: () => structuredClone(data.get(path)) });
  return {
    data, collection,
    runTransaction(callback) {
      const step = queue.then(async () => {
        const writes = new Map();
        const value = await callback({
          get: ref => {
            if (writes.size) throw new Error('Firestore requires reads before writes');
            return Promise.resolve(snapshot(ref.path));
          },
          create: (ref, doc) => {
            if (data.has(ref.path)) throw new Error('Duplicate create');
            writes.set(ref.path, structuredClone(doc));
          },
          set: (ref, doc, options) => writes.set(ref.path,
            structuredClone(options?.merge ? { ...data.get(ref.path), ...doc } : doc))
        });
        for (const [path, doc] of writes) data.set(path, doc);
        return value;
      });
      queue = step.catch(() => {});
      return step;
    }
  };
}

function setup() {
  const db = fakeDb();
  db.data.set('users/owner', owner);
  db.data.set('users/stranger', owner);
  let time = 100_000, counter = 0;
  const service = createConnectFourSessionVerifier(db, {
    clock: () => time, newId: () => 'round-' + ++counter, newSeed: () => 'a'.repeat(64)
  });
  return { ...service, advance: ms => { time += ms; }, db };
}
const receiptPath = session => 'users/owner/verifiedPointRuns/' + session.sessionId;

test('issues one v1 round and records only derived winning points atomically and idempotently', async () => {
  const { issue, verify, advance, db } = setup();
  const [a, b] = await Promise.all([issue('owner'), issue('owner')]);
  assert.deepEqual(a, b);
  assert.equal(a.sourceHash, SOURCE_HASH);
  assert.equal(a.versionId, 'v1');
  assert.equal(a.uid, undefined);
  assert.equal(a.verifierId, 'connect-four-seeded-v1');
  assert.deepEqual(await issue('owner'), a);
  advance(5_000);
  const results = await Promise.all([verify('owner', a.sessionId, { columns: win }), verify('owner', a.sessionId, { columns: win })]);
  assert.deepEqual(results.map(r => r.alreadyVerified).sort(), [false, true]);
  assert.ok(results.every(r => r.score === 240 && r.points === 240 && r.outcome === 'win'));
  const saved = db.data.get(receiptPath(a));
  assert.equal(saved.uid, 'owner');
  assert.equal(saved.policy, 'verified-points-v1');
  assert.equal(saved.verification.points, 240);
  assert.deepEqual(db.data.get('users/owner'), owner);
  assert.equal(db.data.size, 4, 'only account, decoy, marker and receipt exist');

  const next = await issue('owner');
  assert.notEqual(a.sessionId, next.sessionId);
  advance(MAX_SESSION_MS);
  assert.equal((await verify('owner', a.sessionId, { columns: win })).alreadyVerified, true);
  await assert.rejects(verify('owner', a.sessionId, { columns: loss }), { status: 409 });
});

test('a proved loss or draw consumes its round and keeps its exact score', async () => {
  const { issue, verify, advance } = setup();
  for (const [columns, outcome, score] of [[loss, 'loss', 0], [draw, 'draw', 60]]) {
    const r = await issue('owner');
    advance(5_000);
    const v = await verify('owner', r.sessionId, { columns });
    assert.equal(v.outcome, outcome);
    assert.equal(v.score, score);
    assert.equal(v.points, score);
    await assert.rejects(verify('owner', r.sessionId, { columns: win }), { status: 409 });
  }
});

test('rejects premature, cross-account, expired, changed-version, and raw-score inputs', async () => {
  const { issue, verify, advance, db } = setup();
  await assert.rejects(issue('nonexistent'), { status: 404 });
  const a = await issue('owner');
  await assert.rejects(verify('owner', a.sessionId, { columns: win }), { status: 409 });
  advance(5_000);
  await assert.rejects(verify('stranger', a.sessionId, { columns: win }), { status: 404 });
  for (const proof of [{ score: 999 }, { columns: win, points: 999 }, { columns: win, seed: a.seed }, { columns: Array(1) }]) {
    await assert.rejects(verify('owner', a.sessionId, proof), { status: 400 });
  }
  const ref = receiptPath(a), old = db.data.get(ref);
  db.data.set(ref, { ...old, versionId: 'other-version' });
  await assert.rejects(verify('owner', a.sessionId, { columns: win }), { status: 404 });
  db.data.set(ref, old);
  advance(MAX_SESSION_MS);
  await assert.rejects(verify('owner', a.sessionId, { columns: win }), { status: 409 });
  assert.equal(db.data.get(ref).verification, undefined);
});

test('invalid terminal replays commit a bounded attempt budget; daily issuance is bounded', async () => {
  const { issue, verify, advance, db } = setup();
  const a = await issue('owner');
  advance(5_000);
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    await assert.rejects(verify('owner', a.sessionId, { columns: [0] }), { status: 409 });
  }
  assert.equal(db.data.get(receiptPath(a)).attempts, MAX_ATTEMPTS);
  await assert.rejects(verify('owner', a.sessionId, { columns: win }), { status: 429 });
  for (let i = 1; i < STARTS_PER_DAY; i++) { advance(MAX_SESSION_MS); await issue('owner'); }
  advance(MAX_SESSION_MS);
  await assert.rejects(issue('owner'), { status: 429 });
  advance(86_400_000);
  assert.ok((await issue('owner')).sessionId);
});

test('hash-pinned shipped rules and RNG fail closed on a changed build', t => {
  const dir = mkdtempSync(resolve(tmpdir(), 'kiro-connect-four-pin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(resolve(dir, 'engines/connect-four'), { recursive: true });
  mkdirSync(resolve(dir, 'shared'));
  copyFileSync(resolve(__dirname, '../../Games/assets/shared/core.js'), resolve(dir, 'shared/core.js'));
  writeFileSync(resolve(dir, 'engines/connect-four/rules.js'), 'throw new Error("unreviewed bytes executed");');
  assert.throws(() => createConnectFourSessionVerifier(fakeDb(), { assetDirs: [dir] }), /assets differ/);
});

test('Firestore emulator serializes concurrent submissions and stores one receipt, not a wallet update', {
  skip: process.env.KIRO_CONNECT_FOUR_EMULATOR !== '1'
}, async t => {
  if (!/^127\.0\.0\.1:[1-9]\d{1,4}$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
    throw new Error('A loopback-only Firestore emulator is required');
  }
  const { initializeApp, deleteApp } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const app = initializeApp({ projectId: 'demo-kiro' }, 'connect-four-' + randomUUID());
  const db = getFirestore(app);
  const uid = 'connect-four-' + randomUUID(), ref = db.collection('users').doc(uid);
  t.after(async () => { try { await db.recursiveDelete(ref); } finally { await deleteApp(app); } });
  await ref.set(owner);
  let time = 100_000;
  const svc = createConnectFourSessionVerifier(db, { clock: () => time, newSeed: () => 'a'.repeat(64) });
  const issued = await svc.issue(uid);
  time += 5000;
  const results = await Promise.all(Array.from({ length: 3 }, () => svc.verify(uid, issued.sessionId, { columns: win })));
  assert.equal(results.filter(row => !row.alreadyVerified).length, 1);
  assert.ok(results.every(row => row.points === 240));
  const receipts = await ref.collection('verifiedPointRuns').get();
  assert.equal(receipts.size, 1);
  assert.equal(receipts.docs[0].data().verification.outcome, 'win');
  assert.deepEqual((await ref.get()).data(), owner);
  assert.equal((await ref.collection('economy').get()).size, 0);
});
