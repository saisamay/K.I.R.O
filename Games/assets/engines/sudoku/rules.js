/* Sudoku rules: randomized unique-solution generation, solver and candidates.
 * Pure functions, no DOM. Usable from the browser and Node tests. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroSudokuRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 9, CELLS = 81, ALL = 0x1FF;
  const TARGET = { easy: 44, medium: 35, hard: 30, expert: 26 };
  const rowOf = (i) => (i / 9) | 0;
  const colOf = (i) => i % 9;
  const boxOf = (i) => ((i / 27) | 0) * 3 + (((i % 9) / 3) | 0);
  const popcount = (n) => { let c = 0; while (n) { n &= n - 1; c++; } return c; };

  function masks(grid) {
    const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
    for (let i = 0; i < CELLS; i++) {
      const value = grid[i];
      if (!value) continue;
      const bit = 1 << (value - 1);
      rows[rowOf(i)] |= bit; cols[colOf(i)] |= bit; boxes[boxOf(i)] |= bit;
    }
    return { rows, cols, boxes };
  }

  function isSafe(grid, index, value) {
    if (!Number.isInteger(index) || index < 0 || index >= CELLS) return false;
    if (!Number.isInteger(value) || value < 1 || value > 9) return false;
    const row = rowOf(index), col = colOf(index), box = boxOf(index);
    for (let i = 0; i < CELLS; i++) {
      if (i === index || grid[i] !== value) continue;
      if (rowOf(i) === row || colOf(i) === col || boxOf(i) === box) return false;
    }
    return true;
  }

  function countSolutions(input, limit) {
    const max = Math.max(1, Math.min(3, limit == null ? 2 : limit));
    const work = Int8Array.from(input);
    const { rows, cols, boxes } = masks(work);
    let count = 0, solution = null;
    function search() {
      if (count >= max) return;
      let best = -1, bestMask = 0, bestCount = 10;
      for (let i = 0; i < CELLS; i++) {
        if (work[i]) continue;
        const used = rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)];
        const avail = ALL & ~used;
        const n = popcount(avail);
        if (n === 0) return;
        if (n < bestCount) { bestCount = n; best = i; bestMask = avail; if (n === 1) break; }
      }
      if (best === -1) {
        count++;
        if (!solution) solution = Array.from(work);
        return;
      }
      const r = rowOf(best), c = colOf(best), b = boxOf(best);
      for (let value = 1; value <= 9; value++) {
        const bit = 1 << (value - 1);
        if (!(bestMask & bit)) continue;
        work[best] = value;
        rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
        search();
        work[best] = 0;
        rows[r] ^= bit; cols[c] ^= bit; boxes[b] ^= bit;
        if (count >= max) return;
      }
    }
    search();
    return { count, solution };
  }

  function solve(input, limit) {
    const result = countSolutions(input, limit == null ? 1 : limit);
    return result.count === 1 ? result.solution : null;
  }

  function candidates(grid, index) {
    const used = masks(grid);
    const avail = ALL & ~(used.rows[rowOf(index)] | used.cols[colOf(index)] | used.boxes[boxOf(index)]);
    const list = [];
    for (let value = 1; value <= 9; value++) if (avail & (1 << (value - 1))) list.push(value);
    return list;
  }

  function fullSolution(random) {
    const rnd = random || Math.random;
    const base = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) base.push((r * 3 + ((r / 3) | 0) + c) % 9 + 1);
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const shuffle = (items) => {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
      }
      return copy;
    };
    const rowBands = shuffle([0, 1, 2]);
    const rowOrder = [];
    rowBands.forEach((band) => rowOrder.push(...shuffle([0, 1, 2]).map((r) => band * 3 + r)));
    const colStacks = shuffle([0, 1, 2]);
    const colOrder = [];
    colStacks.forEach((stack) => colOrder.push(...shuffle([0, 1, 2]).map((c) => stack * 3 + c)));
    const digitMap = shuffle(digits);
    const out = new Array(CELLS);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) out[r * 9 + c] = digitMap[base[rowOrder[r] * 9 + colOrder[c]] - 1];
    return out;
  }

  function generate(difficulty, random) {
    const level = TARGET[difficulty] ? difficulty : 'medium';
    const target = TARGET[level];
    const rnd = random || Math.random;
    const solution = fullSolution(rnd);
    const puzzle = solution.slice();
    const positions = [];
    for (let i = 0; i < CELLS; i++) positions.push(i);
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = positions[i]; positions[i] = positions[j]; positions[j] = t;
    }
    let givens = CELLS;
    for (const index of positions) {
      if (givens <= target) break;
      const backup = puzzle[index];
      puzzle[index] = 0;
      if (countSolutions(puzzle, 2).count !== 1) puzzle[index] = backup;
      else givens--;
    }
    return { difficulty: level, givens: puzzle, solution, target, actualGivens: givens };
  }

  function isSolved(grid, solution) {
    if (!Array.isArray(grid) && !(grid instanceof Int8Array)) return false;
    if (grid.length !== CELLS || !solution || solution.length !== CELLS) return false;
    for (let i = 0; i < CELLS; i++) if (grid[i] !== solution[i]) return false;
    return true;
  }

  function conflicts(grid) {
    const bad = new Set();
    for (let i = 0; i < CELLS; i++) {
      const value = grid[i];
      if (!value) continue;
      for (let j = i + 1; j < CELLS; j++) {
        if (grid[j] !== value) continue;
        if (rowOf(i) === rowOf(j) || colOf(i) === colOf(j) || boxOf(i) === boxOf(j)) { bad.add(i); bad.add(j); }
      }
    }
    return bad;
  }

  const BASE_SCORE = Object.freeze({ easy: 120, medium: 220, hard: 340, expert: 500 });
  function scoreForWin(difficulty, mistakes, hints, elapsedSeconds) {
    const base = Object.hasOwn(BASE_SCORE, difficulty) ? BASE_SCORE[difficulty] : 220;
    return Math.max(25, base - mistakes * 8 - hints * 18 - Math.floor(elapsedSeconds / 10));
  }

  return { SIZE, CELLS, TARGET, scoreForWin, rowOf, colOf, boxOf, isSafe, countSolutions, solve, candidates, generate, fullSolution, isSolved, conflicts };
});
