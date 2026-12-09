/* Connect Four rules and a small alpha-beta opponent. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroConnectFourRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ROWS = 6, COLS = 7, SIZE = ROWS * COLS;
  const empty = () => new Array(SIZE).fill(0);
  const at = (board, row, col) => row < 0 || row >= ROWS || col < 0 || col >= COLS ? -1 : board[row * COLS + col];

  function legal(board) {
    const list = [];
    for (let col = 0; col < COLS; col++) if (!board[col]) list.push(col);
    return list;
  }

  function dropRow(board, col) {
    for (let row = ROWS - 1; row >= 0; row--) if (!board[row * COLS + col]) return row;
    return -1;
  }

  function drop(board, col, player) {
    const row = dropRow(board, col);
    if (row < 0) return { ok: false, board: board.slice(), row: -1, col };
    const next = board.slice();
    next[row * COLS + col] = player;
    return { ok: true, board: next, row, col };
  }

  const LINES = (() => {
    const lines = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (c + 3 < COLS) lines.push([r * COLS + c, r * COLS + c + 1, r * COLS + c + 2, r * COLS + c + 3]);
      if (r + 3 < ROWS) lines.push([r * COLS + c, (r + 1) * COLS + c, (r + 2) * COLS + c, (r + 3) * COLS + c]);
      if (r + 3 < ROWS && c + 3 < COLS) lines.push([r * COLS + c, (r + 1) * COLS + c + 1, (r + 2) * COLS + c + 2, (r + 3) * COLS + c + 3]);
      if (r + 3 < ROWS && c - 3 >= 0) lines.push([r * COLS + c, (r + 1) * COLS + c - 1, (r + 2) * COLS + c - 2, (r + 3) * COLS + c - 3]);
    }
    return lines;
  })();

  function winningLine(board) {
    for (const line of LINES) {
      const first = board[line[0]];
      if (first && line.every((index) => board[index] === first)) return { player: first, line };
    }
    return null;
  }

  function winner(board) {
    const found = winningLine(board);
    return found ? found.player : 0;
  }

  function full(board) { return board.every((value) => value !== 0); }

  function result(board) {
    const won = winningLine(board);
    if (won) return { over: true, winner: won.player, line: won.line, draw: false };
    if (full(board)) return { over: true, winner: 0, line: [], draw: true };
    return { over: false, winner: 0, line: [], draw: false };
  }

  /* Heuristic: count two/three windows and centre control. Boards are small. */
  const WINDOWS = (() => {
    const windows = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (c + 3 < COLS) windows.push([r * COLS + c, r * COLS + c + 1, r * COLS + c + 2, r * COLS + c + 3]);
      if (r + 3 < ROWS) windows.push([r * COLS + c, (r + 1) * COLS + c, (r + 2) * COLS + c, (r + 3) * COLS + c]);
      if (r + 3 < ROWS && c + 3 < COLS) windows.push([r * COLS + c, (r + 1) * COLS + c + 1, (r + 2) * COLS + c + 2, (r + 3) * COLS + c + 3]);
      if (r + 3 < ROWS && c - 3 >= 0) windows.push([r * COLS + c, (r + 1) * COLS + c - 1, (r + 2) * COLS + c - 2, (r + 3) * COLS + c - 3]);
    }
    return windows;
  })();

  function evaluate(board, player) {
    const opponent = player === 1 ? 2 : 1;
    let score = 0;
    for (const window of WINDOWS) {
      let mine = 0, theirs = 0;
      for (const index of window) {
        if (board[index] === player) mine++;
        else if (board[index] === opponent) theirs++;
      }
      if (mine && theirs) continue;
      if (mine === 3) score += 50;
      else if (mine === 2) score += 8;
      if (theirs === 3) score -= 60;
      else if (theirs === 2) score -= 9;
    }
    for (let r = 0; r < ROWS; r++) {
      const centre = board[r * COLS + 3];
      if (centre === player) score += 4;
      else if (centre === opponent) score -= 4;
    }
    return score;
  }

  function search(board, depth, alpha, beta, player, turn) {
    const state = result(board);
    if (state.over) {
      if (state.winner === player) return 100000 + depth;
      if (state.winner && state.winner !== player) return -100000 - depth;
      return 0;
    }
    if (depth <= 0) return evaluate(board, player);
    const maximizing = turn === player;
    const cols = legal(board);
    /* Centre-first ordering. */
    cols.sort((a, b) => Math.abs(3 - a) - Math.abs(3 - b));
    if (maximizing) {
      let best = -Infinity;
      for (const col of cols) {
        const moved = drop(board, col, turn);
        const score = search(moved.board, depth - 1, alpha, beta, player, turn === 1 ? 2 : 1);
        if (score > best) best = score;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    let best = Infinity;
    for (const col of cols) {
      const moved = drop(board, col, turn);
      const score = search(moved.board, depth - 1, alpha, beta, player, turn === 1 ? 2 : 1);
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function chooseMove(board, player, difficulty, random) {
    const cols = legal(board);
    if (!cols.length) return -1;
    const rnd = random || Math.random;
    const other = player === 1 ? 2 : 1;
    /* Always take an immediate win and block an immediate loss. */
    for (const col of cols) {
      const moved = drop(board, col, player);
      if (winner(moved.board) === player) return col;
    }
    for (const col of cols) {
      const moved = drop(board, col, other);
      if (winner(moved.board) === other) return col;
    }
    if (difficulty === 'easy') {
      if (rnd() < .55) return cols[Math.floor(rnd() * cols.length)];
      const depth = 1;
      let best = cols[0], bestScore = -Infinity;
      for (const col of cols) {
        const moved = drop(board, col, player);
        const score = search(moved.board, depth, -Infinity, Infinity, player, other) + rnd() * 20;
        if (score > bestScore) { bestScore = score; best = col; }
      }
      return best;
    }
    const depth = difficulty === 'hard' ? 5 : 2;
    let best = cols[0], bestScore = -Infinity;
    const ordered = cols.slice().sort((a, b) => Math.abs(3 - a) - Math.abs(3 - b));
    for (const col of ordered) {
      const moved = drop(board, col, player);
      const score = search(moved.board, depth, -Infinity, Infinity, player, other) + rnd() * (difficulty === 'hard' ? 0 : 8);
      if (score > bestScore) { bestScore = score; best = col; }
    }
    return best;
  }

  return { ROWS, COLS, SIZE, empty, at, legal, dropRow, drop, LINES, winningLine, winner, full, result, evaluate, chooseMove };
});
