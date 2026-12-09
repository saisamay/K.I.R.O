'use strict';
/* Focused Node rule tests for the v2 game catalogue. These exercise pure rule
 * modules and the SDK contract; DOM engines are syntax-checked separately. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok', name);
  } catch (error) {
    console.error('FAIL', name);
    throw error;
  }
}

test('catalogue exposes 15 distinct v2 ids', () => {
  const sandbox = {};
  vm.runInNewContext(read('Games/assets/catalog-v2.js'), sandbox);
  const games = sandbox.ARC_GAMES_V2;
  assert.equal(games.length, 15);
  const ids = new Set(games.map((game) => game.id));
  assert.equal(ids.size, 15);
  for (const id of ['sudoku', 'tic-tac-toe', 'chess', 'hidden-objects', 'multiplication-master', 'tower-stack', '2048', 'block-puzzle', 'water-sort', 'word-connect', 'match-three', 'snake', 'bubble-shooter', 'connect-four', 'color-flow']) {
    assert.ok(ids.has(id), 'missing ' + id);
  }
  assert.ok(games.every((game) => game.engine === 'v2' && game.rewardVerification));
});

test('sudoku generates valid unique-solution puzzles', () => {
  const S = require('../Games/assets/engines/sudoku/rules.js');
  for (const difficulty of ['easy', 'medium', 'hard', 'expert']) {
    for (let i = 0; i < 3; i++) {
      const puzzle = S.generate(difficulty, Math.random);
      assert.ok(S.isSolved(puzzle.solution, puzzle.solution), difficulty + ' solution invalid');
      assert.equal(S.countSolutions(puzzle.givens, 2).count, 1, difficulty + ' not unique');
      puzzle.givens.forEach((value, index) => {
        if (value) assert.equal(value, puzzle.solution[index]);
      });
      assert.equal(S.conflicts(puzzle.givens).size, 0);
    }
  }
});

test('tic tac toe detects wins and hard AI never loses', () => {
  const T = require('../Games/assets/engines/tic-tac-toe/rules.js');
  const board = ['X', 'X', 'X', 'O', 'O', null, null, null, null];
  assert.equal(T.winner(board).player, 'X');
  for (let game = 0; game < 120; game++) {
    let state = Array(9).fill(null);
    let turn = 'X';
    while (!T.terminal(state)) {
      if (turn === 'X') {
        const moves = T.available(state);
        state[moves[Math.floor(Math.random() * moves.length)]] = 'X';
      } else {
        state[T.moveFor(state, 'O', 'X', 'hard')] = 'O';
      }
      assert.notEqual(T.winner(state) && T.winner(state).player, 'X', 'hard AI lost as O');
      turn = turn === 'X' ? 'O' : 'X';
    }
  }
});

test('chess perft, fool’s mate, castling and en passant', () => {
  const C = require('../Games/assets/engines/chess/rules.js');
  const start = C.initial();
  assert.equal(C.perft(start, 1), 20);
  assert.equal(C.perft(start, 2), 400);
  assert.equal(C.perft(start, 3), 8902);
  let state = C.initial();
  for (const [from, to] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) {
    const move = C.allLegalMoves(state).find((entry) => C.squareName(entry.from) === from && C.squareName(entry.to) === to);
    assert.ok(move, 'legal move missing ' + from + to);
    state = C.applyMove(state, move);
  }
  const status = C.gameStatus(state);
  assert.equal(status.reason, 'checkmate');
  assert.equal(status.winner, 'b');
  const castle = C.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(C.allLegalMoves(castle).filter((move) => move.castle).length, 2);
  const ep = C.fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  assert.equal(C.allLegalMoves(ep).filter((move) => move.ep).length, 1);
  const chosen = C.chooseMove(C.initial(), 'hard', () => 0.5);
  assert.ok(C.allLegalMoves(C.initial()).some((move) => move.from === chosen.from && move.to === chosen.to));
});

test('multiplication questions and choices are consistent', () => {
  const M = require('../Games/assets/engines/multiplication-master/rules.js');
  for (const difficulty of ['easy', 'medium', 'hard', 'expert', 'practice']) {
    const set = M.generateSet(difficulty, 10, 99);
    assert.equal(set.length, 10);
    assert.equal(new Set(set.map((question) => question.text)).size, 10);
    for (const question of set) {
      assert.equal(question.answer, question.a * question.b);
      assert.equal(question.options.length, 4);
      assert.equal(new Set(question.options).size, 4);
      assert.ok(question.options.includes(question.answer));
    }
  }
});

test('water sort generation is solvable and pouring respects colour', () => {
  const W = require('../Games/assets/engines/water-sort/rules.js');
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const level = W.generate(2, difficulty, Math.random);
    assert.equal(W.isSolved(level.tubes), false);
    assert.ok(W.solve(level.tubes, 4, 120000), difficulty + ' generated unsolvable');
  }
  const tubes = [[0, 1], [0], [], []];
  assert.equal(W.canPour(tubes, 0, 2), true);
  assert.equal(W.canPour(tubes, 0, 1), false);
  assert.equal(W.canPour([[0, 1], [1], [], []], 0, 1), true);
  const result = W.pour([[0, 0, 1], [], [], []], 0, 1);
  assert.equal(result.ok, true);
  assert.equal(result.amount, 1);
  assert.equal(result.tubes[1][0], 1);
});

test('2048 merges once per move and spawns a tile', () => {
  const G = require('../Games/assets/engines/2048/rules.js');
  assert.deepEqual(G.slideLine([2, 2, 2, 2]).line, [4, 4, 0, 0]);
  assert.equal(G.slideLine([2, 2, 2, 2]).gained, 8);
  assert.deepEqual(G.slideLine([4, 0, 4, 8]).line, [8, 8, 0, 0]);
  const board = [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const moved = G.move(board, 'left', () => 0.5);
  assert.equal(moved.moved, true);
  assert.equal(moved.score, 4);
  assert.equal(moved.board.filter(Boolean).length, 2);
  assert.equal(G.newBoard(() => 0.99).filter(Boolean).length, 2);
  assert.equal(G.canMove([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]), false);
});

test('block puzzle placement, line clear and tray', () => {
  const B = require('../Games/assets/engines/block-puzzle/rules.js');
  const board = B.empty();
  const horizontal = B.SHAPES.find((shape) => shape.id === 'i4');
  assert.equal(B.canPlace(board, horizontal, 0, 0), true);
  let filled = board.slice();
  for (let c = 0; c < 4; c++) filled[c] = 1;
  const dot = B.SHAPES.find((shape) => shape.id === 'dot');
  const result = B.place(filled, dot, 5, 0, 1);
  assert.equal(result.ok, true);
  assert.equal(result.gained, 1);
  const row = board.slice();
  for (let c = 0; c < 7; c++) row[c] = 1;
  for (let r = 1; r < 8; r++) row[r * 8 + 7] = 1;
  const clear = B.place(row, dot, 0, 7, 1);
  assert.equal(clear.lines, 2);
  assert.deepEqual(clear.clearedRows, [0]);
  assert.deepEqual(clear.clearedCols, [7]);
  assert.equal(clear.gained, 41);
  assert.ok(B.newTray(() => 0.4).every((shape) => shape && Array.isArray(shape.cells)));
});

test('word connect levels are formable and bonuses validated', () => {
  const W = require('../Games/assets/engines/word-connect/rules.js');
  for (const level of W.LEVELS) {
    for (const word of level.words) assert.ok(W.canForm(word, level.letters), level.letters + ' cannot form ' + word);
  }
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const puzzle = W.levelFor(1, difficulty);
    assert.ok(puzzle.words.length >= 4);
    assert.ok(puzzle.words.every((word) => W.canForm(word, puzzle.letters)));
  }
  assert.equal(W.isTarget('stone', W.LEVELS[0]), true);
  assert.equal(W.isBonus('ton', W.LEVELS[0]), true);
  assert.equal(W.isBonus('zzz', W.LEVELS[0]), false);
  assert.equal(W.normalise('  St-One! '), 'stone');
});

test('color flow generator covers the grid and validates solutions', () => {
  const C = require('../Games/assets/engines/color-flow/rules.js');
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 6; i++) {
      const puzzle = C.generate(i + 1, difficulty, Math.random);
      const covered = new Set(puzzle.solution.flat());
      assert.equal(covered.size, puzzle.size * puzzle.size);
      const endpoints = puzzle.endpoints.flat();
      assert.equal(new Set(endpoints).size, endpoints.length);
      assert.equal(C.solved(puzzle.solution, puzzle.endpoints, puzzle.size), true);
      assert.equal(C.solved([], puzzle.endpoints, puzzle.size), false);
      for (let color = 0; color < puzzle.endpoints.length; color++) {
        assert.equal(C.pathValid(puzzle.solution[color], puzzle.endpoints[color], puzzle.size), true);
      }
    }
  }
});

test('match three boards start stable, playable and resolve', () => {
  const M = require('../Games/assets/engines/match-three/rules.js');
  for (let i = 0; i < 25; i++) {
    const board = M.newBoard(Math.random);
    assert.equal(M.matches(board).size, 0);
    assert.equal(M.hasMove(board), true);
    const shuffled = M.shuffle(board, Math.random);
    assert.equal(M.matches(shuffled).size, 0);
    assert.equal(M.hasMove(shuffled), true);
  }
  assert.equal(M.swap(M.empty(), 0, 3).ok, false);
  const seeded = M.newBoard(() => 0.37);
  const swap = M.swap(seeded, 0, 1);
  assert.equal(swap.ok, true);
  if (M.matches(swap.board).size) {
    const result = M.resolve(swap.board, Math.random);
    assert.ok(result.gained >= 60);
    assert.equal(M.matches(result.board).size, 0);
  }
});

test('bubble grid clusters, floating drops and ceiling overflow', () => {
  const B = require('../Games/assets/engines/bubble-shooter/rules.js');
  const grid = B.emptyGrid();
  grid[2][2] = 1; grid[2][3] = 1; grid[1][2] = 1; grid[1][3] = 1;
  const cluster = B.cluster(grid, 2, 2);
  assert.equal(cluster.length, 4);
  const occupied = B.removeCells(grid, cluster);
  assert.equal(B.hasBubbles(occupied), false);
  const floatingGrid = B.emptyGrid();
  floatingGrid[0][0] = 2;
  floatingGrid[5][5] = 3;
  assert.equal(B.floating(floatingGrid).length, 1);
  assert.equal(B.connectedToTop(floatingGrid).size, 1);
  const dropped = B.removeCells(floatingGrid, B.floating(floatingGrid));
  assert.equal(B.hasBubbles(dropped), true);
  const overflowGrid = B.emptyGrid();
  overflowGrid[B.ROWS - 1][0] = 1;
  assert.equal(B.addCeilingRow(overflowGrid, () => 0.4, 5).overflow, true);
  const safe = B.addCeilingRow(B.emptyGrid(), () => 0.4, 5);
  assert.equal(safe.overflow, false);
  assert.equal(safe.grid[0].every(Boolean), true);
});

test('connect four win detection, blocking and search', () => {
  const C = require('../Games/assets/engines/connect-four/rules.js');
  let board = C.empty();
  for (let col = 0; col < 3; col++) board = C.drop(board, col, 1).board;
  for (let col = 4; col < 7; col++) board = C.drop(board, col, 2).board;
  board = C.drop(board, 3, 1).board;
  assert.equal(C.winner(board), 1);
  assert.equal(C.result(board).over, true);
  let block = C.empty();
  for (let col = 0; col < 3; col++) block = C.drop(block, col, 2).board;
  for (let col = 4; col < 7; col++) block = C.drop(block, col, 1).board;
  assert.equal(C.chooseMove(block, 1, 'easy', () => 0.9), 3);
  assert.equal(C.legal(C.empty()).length, 7);
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const move = C.chooseMove(C.empty(), 1, difficulty, () => 0.5);
    assert.ok(move >= 0 && move < 7);
  }
});

test('SDK v2 persists versioned state without credentials', () => {
  const store = new Map();
  const sandbox = {
    window: { dispatchEvent() {}, gameHost: null },
    localStorage: {
      getItem: (key) => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key)
    },
    CustomEvent: function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; },
    JSON, Math, Object, String, Number, Boolean, Array, Set, RegExp, Date, console
  };
  vm.runInNewContext(read('Game-SDK/assets/sdk.js'), sandbox);
  const sdk = sandbox.window.PreviewGameSDK;
  assert.equal(sdk.version, '2.0.0');
  assert.ok(sdk.capabilities.includes('state'));
  assert.equal(sdk.loadState(), null);
  assert.equal(sdk.init({ gameId: 'sudoku', session: 7, player: 'tester' }).gameId, 'sudoku');
  assert.equal(sdk.saveState({ v: 2, state: { moves: 3 } }), true);
  assert.deepEqual(sdk.loadState(), { v: 2, state: { moves: 3 } });
  assert.equal(sdk.clearState(), true);
  assert.equal(sdk.loadState(), null);
  assert.equal(sdk.saveProgress({ score: 12, level: 2 }), true);
  assert.deepEqual(sdk.loadProgress(), { score: 12, level: 2 });
  assert.equal(sdk.saveProgress({ score: -1, level: 2 }), false);
  assert.equal(sdk.emit('nope', {}), false);
  assert.equal(sdk.emit('score:update', { score: 4 }), true);
  assert.equal(JSON.stringify(sdk.session()).includes('apiKey'), false);
});

console.log('\n' + passed + ' rule groups passed');
