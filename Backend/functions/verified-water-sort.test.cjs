'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../../Games/assets/engines/water-sort/rules.js');
const {createWaterSortRewardVerifier, replayWaterSort, seededWaterSort, MAX_ACTIONS, MAX_HINTS, WINDOW_MS} = require('./verified-water-sort.cjs');

const round = {seed: 0, level: 1, difficulty: 'easy'};
function board(round) {
  return rules.generate(round.level, round.difficulty, seededWaterSort(round.seed)).tubes;
}
const solution = round => rules.solve(board(round), rules.CAPACITY, 60000).map(step => step.slice(0, 2));

function setup() {
  const rows = new Map();
  let tail = Promise.resolve(), now = 100000, seq = 0;
  const collection = prefix => ({doc: id => ({key: prefix + '/' + id, collection: name => collection(prefix + '/' + id + '/' + name)})});
  const db = {collection, runTransaction(fn) {
    const promise = tail.then(async () => {
      const writes = new Map();
      const tx = {
        async get(ref) {
          assert.equal(writes.size, 0, 'Firestore requires reads before writes');
          return {data: () => structuredClone(rows.get(ref.key))};
        },
        set(ref, value, {merge} = {}) {
          writes.set(ref.key, merge ? {...rows.get(ref.key), ...structuredClone(value)} : structuredClone(value));
        },
        create(ref, value) {
          assert.ok(!rows.has(ref.key), 'receipt must not be overwritten');
          writes.set(ref.key, structuredClone(value));
        }
      };
      const result = await fn(tx);
      for (const [key, value] of writes) rows.set(key, value);
      return result;
    });
    tail = promise.catch(() => {});
    return promise;
  }};
  for (const uid of ['alice', 'bob']) rows.set('users/' + uid, {uid, coins: 0, onboardingComplete: true, accountStatus: 'active'});
  rows.set('games/water-sort', {status: 'approved', source: 'builtin', activeVersionId: 'v1'});
  const adapter = createWaterSortRewardVerifier(db, rules, {clock: () => now, newSeed: () => seq - 1, newId: () => String(++seq)});
  const receipt = id => rows.get('users/alice/verifiedPointRuns/' + id);
  return {rows, adapter, receipt, advance: ms => now += ms};
}

test('shipped browser numeric RNG and server board agree including seed zero', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../Games/assets/shared/core.js'), 'utf8'), sandbox);
  for (const seed of [0, 1, 42, 4294967295]) {
    const browser = sandbox.KiroShared.rng(seed);
    const server = seededWaterSort(seed);
    for (let i = 0; i < 50; i++) assert.equal(server(), browser());
    assert.deepEqual(rules.generate(8, 'hard', sandbox.KiroShared.rng(seed)).tubes, board({seed, level: 8, difficulty: 'hard'}));
  }
});

test('verified terminal score matches shipped Rules including Hint, Undo and Reset', () => {
  const path = solution(round);
  assert.ok(path.length > 2);
  const base = replayWaterSort(rules, round, path);
  assert.deepEqual(base, {points: rules.scoreFor(1, path.length, 0), moves: path.length, hints: 0});
  assert.ok(base.points > 0 && base.points < 500);
  assert.deepEqual(replayWaterSort(rules, round, [path[0], 'hint', 'undo', ...path]), base);
  assert.deepEqual(replayWaterSort(rules, round, ['hint', path[0], 'reset', ...path]), base);
  assert.deepEqual(replayWaterSort(rules, round, ['hint', ...path]), {points: rules.scoreFor(1, path.length, 1), moves: path.length, hints: 1});
});

test('invalid evidence and terminal boundaries fail closed', () => {
  const path = solution(round);
  for (const actions of [[], Array(MAX_ACTIONS + 1).fill('reset'), Array(MAX_HINTS + 1).fill('hint'),
    Array(1), [[0, NaN]], [[0, 1, 2]], [[0, 1.5]], [[0, 10]], [[0, -1]], [{score: 50000}], [['0', 4]]]) {
    assert.throws(() => replayWaterSort(rules, round, actions), {status: 400});
  }
  assert.throws(() => replayWaterSort(rules, round, [[0, 0]]), /Invalid Water Sort pour/);
  assert.throws(() => replayWaterSort(rules, round, ['undo', ...path]), /undo unavailable/);
  assert.throws(() => replayWaterSort(rules, round, path.slice(0, -1)), /not complete/);
  assert.throws(() => replayWaterSort(rules, round, [...path, 'reset']), /already completed/);
});

test('owner-bound issuance, same-trace idempotence, and no wallet writes', async () => {
  const {adapter, rows, receipt} = setup();
  const r = await adapter.issue('alice');
  assert.deepEqual(await adapter.issue('alice'), r);
  await assert.rejects(adapter.issue('alice', {difficulty: 'hard'}), /already exists/);
  await assert.rejects(adapter.verify('bob', r.sessionId, solution(r)), {status: 404});
  await assert.rejects(adapter.verify('alice', r.sessionId, solution(r).slice(0, -1)), /not complete/);
  assert.equal(receipt(r.sessionId).verification, undefined);
  const actions = solution(r);
  const [a, b] = await Promise.all([adapter.verify('alice', r.sessionId, actions), adapter.verify('alice', r.sessionId, actions)]);
  assert.equal(a.alreadyVerified, false);
  assert.equal(b.alreadyVerified, true);
  assert.equal(a.points, b.points);
  const p = receipt(r.sessionId);
  assert.equal(p.policy, 'verified-points-v1');
  assert.equal(p.verification.gameId, 'water-sort');
  assert.equal(p.verification.versionId, r.versionId);
  assert.equal(p.verification.points, rules.scoreFor(r.level, actions.length, 0));
  await assert.rejects(adapter.verify('alice', r.sessionId, ['hint', ...actions]), /different actions/);
  assert.equal(rows.get('users/alice').coins, 0);
  assert.notEqual((await adapter.issue('alice')).sessionId, r.sessionId);
});

test('inactive account, replaced catalogue version and exact expiry reject unverified claims', async () => {
  const {adapter, rows, advance} = setup();
  const r = await adapter.issue('alice');
  const storedGame = rows.get('games/water-sort');
  rows.set('games/water-sort', {...storedGame, activeVersionId: 'v2'});
  await assert.rejects(adapter.verify('alice', r.sessionId, solution(r)), /expired or replaced/);
  const next = await adapter.issue('alice', {level: 2, difficulty: 'medium'});
  assert.equal(next.versionId, 'v2');
  assert.equal(next.level, 2);
  assert.equal(next.difficulty, 'medium');
  advance(WINDOW_MS);
  await assert.rejects(adapter.verify('alice', next.sessionId, solution(next)), /expired or replaced/);
  rows.get('users/alice').accountStatus = 'disabled';
  await assert.rejects(adapter.issue('alice'), {status: 404});
  await assert.rejects(adapter.verify('alice', next.sessionId, solution(next)), {status: 404});
  rows.set('games/water-sort', {...storedGame, source: 'community'});
  await assert.rejects(adapter.issue('bob'), {status: 404});
});
