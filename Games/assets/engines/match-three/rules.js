/* Match Three: match detection, cascading collapse and playable board setup. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroMatchThreeRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 8;
  const TYPES = 6;
  const idx = (r, c) => r * SIZE + c;

  function empty() { return new Array(SIZE * SIZE).fill(0); }

  function matches(board) {
    const found = new Set();
    /* Horizontal runs. */
    for (let r = 0; r < SIZE; r++) {
      let run = 1;
      for (let c = 1; c <= SIZE; c++) {
        const value = c < SIZE ? board[idx(r, c)] : -1;
        if (value && value === board[idx(r, c - 1)]) run++;
        else {
          if (run >= 3) for (let k = 1; k <= run; k++) found.add(idx(r, c - k));
          run = 1;
        }
      }
    }
    /* Vertical runs. */
    for (let c = 0; c < SIZE; c++) {
      let run = 1;
      for (let r = 1; r <= SIZE; r++) {
        const value = r < SIZE ? board[idx(r, c)] : -1;
        if (value && value === board[idx(r - 1, c)]) run++;
        else {
          if (run >= 3) for (let k = 1; k <= run; k++) found.add(idx(r - k, c));
          run = 1;
        }
      }
    }
    return found;
  }

  function swap(board, a, b) {
    const ar = Math.floor(a / SIZE), ac = a % SIZE, br = Math.floor(b / SIZE), bc = b % SIZE;
    if (Math.abs(ar - br) + Math.abs(ac - bc) !== 1) return { ok: false, board: board.slice() };
    const next = board.slice();
    const value = next[a]; next[a] = next[b]; next[b] = value;
    return { ok: true, board: next };
  }

  function collapse(board, random) {
    const rnd = random || Math.random;
    const next = board.slice();
    for (let c = 0; c < SIZE; c++) {
      const column = [];
      for (let r = SIZE - 1; r >= 0; r--) if (next[idx(r, c)]) column.push(next[idx(r, c)]);
      for (let r = SIZE - 1; r >= 0; r--) {
        const at = SIZE - 1 - r;
        next[idx(r, c)] = at < column.length ? column[at] : 1 + Math.floor(rnd() * TYPES);
      }
    }
    return next;
  }

  function hasMove(board) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const a = idx(r, c);
        if (c + 1 < SIZE) {
          const moved = swap(board, a, a + 1).board;
          if (matches(moved).size) return true;
        }
        if (r + 1 < SIZE) {
          const moved = swap(board, a, a + SIZE).board;
          if (matches(moved).size) return true;
        }
      }
    }
    return false;
  }

  function shuffle(board, random) {
    const rnd = random || Math.random;
    let next = board.slice();
    let guard = 0;
    do {
      next = next.map((value) => value || 1 + Math.floor(rnd() * TYPES));
      /* Fisher-Yates, then fix incidental matches by rerolling cells. */
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const t = next[i]; next[i] = next[j]; next[j] = t;
      }
      let attempts = 0;
      while (matches(next).size && attempts++ < 80) {
        const bad = Array.from(matches(next));
        bad.forEach((index) => { next[index] = 1 + Math.floor(rnd() * TYPES); });
      }
    } while ((matches(next).size || !hasMove(next)) && guard++ < 60);
    return next;
  }

  function newBoard(random) {
    const rnd = random || Math.random;
    for (let attempt = 0; attempt < 30; attempt++) {
      const board = empty();
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          let value;
          let guard = 0;
          do {
            value = 1 + Math.floor(rnd() * TYPES);
            guard++;
          } while (guard < 20 && (
            (c >= 2 && board[idx(r, c - 1)] === value && board[idx(r, c - 2)] === value) ||
            (r >= 2 && board[idx(r - 1, c)] === value && board[idx(r - 2, c)] === value)
          ));
          board[idx(r, c)] = value;
        }
      }
      if (!matches(board).size && hasMove(board)) return board;
    }
    return shuffle(empty(), rnd);
  }

  function resolve(board, random) {
    const rnd = random || Math.random;
    let next = board.slice();
    let total = 0, cascades = 0;
    const steps = [];
    let guard = 0;
    while (guard++ < 40) {
      const found = matches(next);
      if (!found.size) break;
      cascades++;
      const gained = found.size * 20 * cascades;
      total += gained;
      steps.push({ cleared: Array.from(found), gained, cascades });
      found.forEach((index) => { next[index] = 0; });
      next = collapse(next, rnd);
    }
    return { board: next, gained: total, cascades, steps };
  }

  function scoreFor(difficulty) {
    if (difficulty === 'easy') return 900;
    if (difficulty === 'hard') return 1800;
    return 1300;
  }

  return { SIZE, TYPES, empty, idx, matches, swap, collapse, hasMove, shuffle, newBoard, resolve, scoreFor };
});
