'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../../Games/assets/engines/sudoku/rules.js');
const {createSudokuRewardVerifier, replaySudoku, seededSudoku, MAX_ACTIONS, WINDOW_MS} = require('./verified-sudoku.cjs');
const round = {seed: 0, level: 1, difficulty: 'easy'};
const puzzle = r => rules.generate(r.difficulty, seededSudoku(r.seed));
const solution = r => {
  const p = puzzle(r);
  return p.givens.flatMap((given, i) => given ? [] : [['digit', i, p.solution[i]]]);
};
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
  rows.set('games/sudoku', {status: 'approved', source: 'builtin', activeVersionId: 'v1'});
  const adapter = createSudokuRewardVerifier(db, rules, {clock: () => now, newSeed: () => seq - 1, newId: () => String(++seq)});
  const receipt = id => rows.get('users/alice/verifiedPointRuns/' + id);
  return {rows, adapter, receipt, advance: ms => now += ms};
}

test('issued seed reproduces the exact unique browser puzzle, including seed zero', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../Games/assets/shared/core.js'), 'utf8'), sandbox);
  for (const seed of [0, 1, 42, 4294967295]) {
    for (const difficulty of ['easy', 'medium', 'hard', 'expert']) {
      const p = puzzle({seed, difficulty});
      assert.deepEqual(p, rules.generate(difficulty, sandbox.KiroShared.rng(seed)));
      assert.equal(rules.countSolutions(p.givens, 2).count, 1);
    }
  }
});

test('solved evidence derives shipped score constants, time, mistakes and hints without a raw score', () => {
  for (const [difficulty, base] of [['easy', 120], ['medium', 220], ['hard', 340], ['expert', 500]]) {
    const r = {...round, difficulty};
    assert.equal(replaySudoku(rules, r, solution(r), 19).points, base - 1);
  }
  const path = solution(round);
  const [, i, value] = path[0];
  const wrong = value % 9 + 1;
  const r = replaySudoku(rules, round, [['digit', i, wrong], ['hint', i], ...path.slice(1)], 39);
  assert.deepEqual(r, {points: 120 - 8 - 18 - 3, mistakes: 1, hints: 1, elapsedSeconds: 39});
  assert.deepEqual(replaySudoku(rules, round, [['note', i, wrong], ['erase', i], 'undo',
    ['digit', i, wrong], ['hint', i], 'undo', 'undo', ...path], 0),
  {points: 120, mistakes: 0, hints: 0, elapsedSeconds: 0});
  assert.equal(replaySudoku(rules, round, path, 1799).points, 25);
});

test('rejects malformed, partial, changed givens and any moves after terminal', () => {
  const path = solution(round);
  for (const actions of [[], Array(1), Array(MAX_ACTIONS + 1).fill('undo'), [{points: 500}], [[0, 5]],
    [['digit', 1, 0]], [['digit', 81, 1]], [['digit', 0, '5']], [['digit', 0, 1, 'extra']],
    [['hint', 0, 5]], [['note', 0, 1.5]]]) {
    assert.throws(() => replaySudoku(rules, round, actions, 0), {status: 400});
  }
  const given = puzzle(round).givens.findIndex(Boolean);
  assert.throws(() => replaySudoku(rules, round, [['digit', given, 1]], 0), /given/);
  assert.throws(() => replaySudoku(rules, round, path.slice(0, -1), 0), /not complete/);
  assert.throws(() => replaySudoku(rules, round, [...path, 'undo'], 0), /already completed/);
  assert.throws(() => replaySudoku(rules, round, ['undo', ...path], 0), /undo unavailable/);
  const expert = {...round, difficulty: 'expert'};
  const [, i, correct] = solution(expert)[0];
  const wrong = ['digit', i, correct % 9 + 1];
  assert.throws(() => replaySudoku(rules, expert, [wrong, wrong, wrong, 'undo', ...solution(expert)], 0), /three mistakes/);
});

test('same-trace retry verifies once, records trusted elapsed time and never writes a wallet', async () => {
  const {adapter, rows, receipt, advance} = setup();
  const r = await adapter.issue('alice');
  const path = solution(r);
  assert.deepEqual(await adapter.issue('alice'), r);
  await assert.rejects(adapter.issue('alice', {difficulty: 'hard'}), /already exists/);
  await assert.rejects(adapter.verify('bob', r.sessionId, path), {status: 404});
  await assert.rejects(adapter.verify('alice', r.sessionId, path.slice(0, -1)), /not complete/);
  assert.equal(receipt(r.sessionId).verification, undefined);
  advance(31_300);
  const [a, b] = await Promise.all([adapter.verify('alice', r.sessionId, path), adapter.verify('alice', r.sessionId, path)]);
  assert.deepEqual(a, {sessionId: r.sessionId, points: 117, alreadyVerified: false});
  assert.deepEqual(b, {...a, alreadyVerified: true});
  const v = receipt(r.sessionId).verification;
  assert.equal(v.gameId, 'sudoku');
  assert.equal(v.versionId, r.versionId);
  assert.equal(v.elapsedSeconds, 31);
  advance(30_000);
  assert.deepEqual(await adapter.verify('alice', r.sessionId, path), b);
  await assert.rejects(adapter.verify('alice', r.sessionId, [...path].reverse()), /different actions/);
  assert.equal(rows.get('users/alice').coins, 0);
  assert.notEqual((await adapter.issue('alice')).sessionId, r.sessionId);
});

test('active account, exact expiry and canonical shipped catalogue version are enforced', async () => {
  const {adapter, rows, advance} = setup();
  const r = await adapter.issue('alice');
  const g = rows.get('games/sudoku');
  rows.set('games/sudoku', {...g, activeVersionId: 'v2'});
  await assert.rejects(adapter.verify('alice', r.sessionId, solution(r)), /expired or replaced/);
  const next = await adapter.issue('alice', {difficulty: 'expert', level: 2});
  assert.equal(next.versionId, 'v2');
  advance(WINDOW_MS);
  await assert.rejects(adapter.verify('alice', next.sessionId, solution(next)), /expired or replaced/);
  rows.get('users/alice').accountStatus = 'disabled';
  await assert.rejects(adapter.issue('alice'), {status: 404});
  rows.set('games/sudoku', {...g, source: 'community'});
  await assert.rejects(adapter.issue('bob'), {status: 404});
});

test('an original start operation retry cannot silently create a fresh round after settlement', async () => {
  const {adapter} = setup();
  const first = await adapter.issue('alice',{operationId:'stable-operation'});
  assert.deepEqual(await adapter.issue('alice',{operationId:'stable-operation'}),first);
  await adapter.verify('alice',first.sessionId,solution(first));
  assert.deepEqual(await adapter.issue('alice',{operationId:'stable-operation'}),first);
  assert.notEqual((await adapter.issue('alice',{operationId:'new-operation'})).sessionId,first.sessionId);
});
