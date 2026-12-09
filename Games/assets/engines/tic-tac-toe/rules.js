/* Tic Tac Toe rules and minimax AI. Pure functions. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroTicTacToeRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  const other = (player) => player === 'X' ? 'O' : 'X';

  function winner(board) {
    for (const line of LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) return { player: board[a], line: line.slice() };
    }
    return null;
  }

  function available(board) {
    const list = [];
    for (let i = 0; i < 9; i++) if (!board[i]) list.push(i);
    return list;
  }

  function isFull(board) { return board.every(Boolean); }

  function terminal(board) {
    const win = winner(board);
    if (win) return win;
    if (isFull(board)) return { player: null, line: [], draw: true };
    return null;
  }

  function minimax(board, turn, ai, human, depth, alpha, beta) {
    const end = terminal(board);
    if (end) {
      if (end.draw) return { score: 0, move: -1 };
      return { score: end.player === ai ? 10 - depth : depth - 10, move: -1 };
    }
    const moves = available(board);
    let best = { score: turn === ai ? -Infinity : Infinity, move: moves[0] };
    for (const move of moves) {
      board[move] = turn;
      const result = minimax(board, other(turn), ai, human, depth + 1, alpha, beta);
      board[move] = null;
      if (turn === ai) {
        if (result.score > best.score) best = { score: result.score, move };
        alpha = Math.max(alpha, result.score);
      } else {
        if (result.score < best.score) best = { score: result.score, move };
        beta = Math.min(beta, result.score);
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  function moveFor(board, ai, human, difficulty, random) {
    const moves = available(board);
    if (!moves.length) return -1;
    const rnd = random || Math.random;
    if (difficulty === 'hard') return minimax(board.slice(), ai, ai, human, 0, -Infinity, Infinity).move;
    if (difficulty === 'medium') {
      if (rnd() < 0.62) return minimax(board.slice(), ai, ai, human, 0, -Infinity, Infinity).move;
      /* Take a win or block when obvious, otherwise choose randomly. */
      for (const move of moves) {
        const copy = board.slice(); copy[move] = ai;
        if (winner(copy)) return move;
      }
      for (const move of moves) {
        const copy = board.slice(); copy[move] = human;
        if (winner(copy)) return move;
      }
      return moves[Math.floor(rnd() * moves.length)];
    }
    /* Easy: usually random, occasionally blocks a direct win. */
    if (rnd() < 0.25) {
      for (const move of moves) {
        const copy = board.slice(); copy[move] = human;
        if (winner(copy)) return move;
      }
    }
    return moves[Math.floor(rnd() * moves.length)];
  }

  return { LINES, other, winner, available, isFull, terminal, minimax, moveFor };
});
