'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../../Games/assets/engines/color-flow/rules.js');
const {createEconomy} = require('./economy.cjs');
const {createColorFlowRewardVerifier, replayColorFlow, seededColorFlow, MAX_ACTIONS, MAX_HINTS, WINDOW_MS, MIN_FINISH_MS} = require('./verified-color-flow.cjs');

const puzzleFor = ({level, difficulty, seed}) => rules.generate(level, difficulty, seededColorFlow(seed));
const draw = path => [['start', path[0]], ...path.slice(1).map(cell => ['extend', cell])];
const proof = (game, reversed = false) => puzzleFor(game).solution.flatMap(path => draw(reversed ? path.slice().reverse() : path));
const easy = {level: 1, difficulty: 'easy', seed: 0};

test('golden Color Flow rounds accept legal paths both directions and derive a move-based score', () => {
  for (const [difficulty, points, moves] of [['easy', 274, 31], ['medium', 348, 43], ['hard', 428, 58]]) {
    const game = {...easy, difficulty};
    for (const reversed of [true, false]) {
      assert.deepEqual(replayColorFlow(rules, game, proof(game, reversed)), {points, moves, hints: 0});
    }
  }
});

test('counts hints, undo, backtracking and reset as the shipped engine does', () => {
  const puzzle = puzzleFor(easy), [[first, second, third], ...rest] = puzzle.solution;
  const [route] = puzzle.solution;
  // Undo clears active colour and restores hints/moves as of its most recent mutation.
  const afterUndo = ['hint', 'undo', ...proof(easy)];
  assert.deepEqual(replayColorFlow(rules, easy, afterUndo), {points: 274, moves: 31, hints: 0});
  const afterReset = ['hint', 'reset', ...proof(easy)];
  assert.deepEqual(replayColorFlow(rules, easy, afterReset), {points: 229, moves: 31, hints: 1});
  const afterBacktrack = [['start', first], ['extend', second], ['extend', third], ['extend', second],
    ...route.slice(2).map(cell => ['extend', cell]), ...rest.flatMap(draw)];
  assert.deepEqual(replayColorFlow(rules, easy, afterBacktrack), {points: 272, moves: 32, hints: 0});
  assert.deepEqual(replayColorFlow(rules, easy, Array(puzzle.colourCount).fill('hint')), {points: 111, moves: 0, hints: 5});
});

test('rejects raw scores, sparse/oversized/malformed traces, jumps, foreign endpoints, and post-win actions', () => {
  const puzzle = puzzleFor(easy), route = puzzle.solution[0];
  const cross = puzzle.endpoints.flat().find(cell => cell !== route[0] && !puzzle.endpoints[0].includes(cell) &&
    rules.neighbours(cell, puzzle.size).some(n => route.includes(n)));
  const tip = route.find(n => rules.neighbours(n, puzzle.size).includes(cross));
  const partial = route.slice(0, route.indexOf(tip) + 1);
  assert.equal(rules.extendDecision(puzzle, [partial, ...Array(puzzle.colourCount - 1).fill([])], 0, cross), 'blocked');
  const trace = proof(easy);
  for (const actions of [
    {score: 10000, actions: trace}, [[1, 2]], new Array(1),
    new Array(MAX_ACTIONS + 1).fill('reset'), new Array(MAX_HINTS + 1).fill('hint'),
    [['start', 63]], [['extend', route[0]]], ['undo'], trace.slice(0, -1), [...trace, 'reset'],
    [...draw(route.slice(0, route.indexOf(tip) + 1)), ['extend', cross]],
    [['start', route[0]], ['extend', route[3]]]
  ]) assert.throws(() => replayColorFlow(rules, easy, actions), /Color Flow/);
});

function fixture() {
  const rows = new Map();
  const collection = prefix => ({doc: id => ({key: prefix + '/' + id, collection: name => collection(prefix + '/' + id + '/' + name)})});
  let tail = Promise.resolve(), now = 100_000, seq = 0;
  const db = {collection, runTransaction(fn) {
    const work = tail.then(async () => {
      const writes = new Map();
      const result = await fn({
        async get(ref) { assert.equal(writes.size, 0); return {data: () => structuredClone(rows.get(ref.key))}; },
        set(ref, data, {merge} = {}) { writes.set(ref.key, structuredClone(merge ? {...rows.get(ref.key), ...data} : data)); },
        create(ref, data) { assert.ok(!rows.has(ref.key)); writes.set(ref.key, structuredClone(data)); }
      });
      for (const [key, data] of writes) rows.set(key, data);
      return result;
    });
    tail = work.catch(() => {});
    return work;
  }};
  for (const uid of ['a', 'b']) rows.set('users/' + uid, {accountStatus: 'active', onboardingComplete: true, coins: 0});
  rows.set('games/color-flow', {status: 'approved', source: 'builtin', activeVersionId: 'v1'});
  const clock = () => now;
  return {rows, adapter: createColorFlowRewardVerifier(db, rules, {clock, newId: () => 'sid-' + ++seq, newSeed: () => 0}),
    wallet: createEconomy(db, clock), advance: ms => { now += ms; }};
}

test('account and approved version bind each challenge; verified settlement can be retried without a second payment', async () => {
  const {rows, adapter, wallet, advance} = fixture();
  const [round, copy] = await Promise.all([adapter.issue('a'), adapter.issue('a')]);
  assert.deepEqual(round, copy);
  const sid = round.sessionId, trace = proof(round);
  await assert.rejects(adapter.verify('a', sid, trace), {status: 409});
  await assert.rejects(adapter.verify('b', sid, trace), {status: 404});
  await assert.rejects(wallet.settleVerifiedPoints('a', sid), {status: 409});
  advance(MIN_FINISH_MS);
  const [result, retry] = await Promise.all([adapter.verify('a', sid, trace), adapter.verify('a', sid, trace)]);
  assert.deepEqual(result, {sessionId: sid, points: 274, alreadyVerified: false});
  assert.deepEqual(retry, {...result, alreadyVerified: true});
  await assert.rejects(adapter.verify('a', sid, proof(round, true)), {status: 409});
  const first = await wallet.settleVerifiedPoints('a', sid);
  const again = await wallet.settleVerifiedPoints('a', sid);
  assert.equal(first.points, 274);
  assert.equal(first.alreadyClaimed, false);
  assert.equal(again.alreadyClaimed, true);
  assert.equal(first.coins, again.coins);
  const second = await adapter.issue('a');
  rows.set('games/color-flow', {status: 'approved', source: 'builtin', activeVersionId: 'v2'});
  advance(MIN_FINISH_MS);
  await assert.rejects(adapter.verify('a', second.sessionId, proof(second)), {status: 409});
  const third = await adapter.issue('a');
  advance(WINDOW_MS);
  await assert.rejects(adapter.verify('a', third.sessionId, proof(third)), {status: 409});
});
