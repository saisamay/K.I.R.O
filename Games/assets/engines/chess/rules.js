/* Chess rules, legal move generation and a lightweight original AI.
 * Board: 64 entries, index 0 = a8, 63 = h1. Piece case encodes colour.
 * Supports castling, en passant, promotion, check/mate, stalemate, 50-move
 * draw, insufficient material. Threefold repetition is not tracked.
 * This is a compact original engine, not Stockfish. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroChessRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';
  const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const QUEEN = BISHOP.concat(ROOK);
  const KING = QUEEN;
  const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
  const indexOf = (f, r) => r * 8 + f;
  const fileOf = (i) => i % 8;
  const rankOf = (i) => (i / 8) | 0;
  const squareName = (i) => FILES[fileOf(i)] + (8 - rankOf(i));
  const squareIndex = (name) => {
    if (!/^[a-h][1-8]$/.test(name)) return -1;
    return (8 - Number(name[1])) * 8 + FILES.indexOf(name[0]);
  };
  const colourOf = (piece) => !piece ? null : (piece === piece.toUpperCase() ? 'w' : 'b');
  const other = (colour) => colour === 'w' ? 'b' : 'w';
  const typeOf = (piece) => piece ? piece.toLowerCase() : '';

  function initial() {
    return fromFen(START_FEN);
  }

  function fromFen(fen) {
    const parts = String(fen || START_FEN).trim().split(/\s+/);
    const rows = parts[0].split('/');
    const board = new Array(64).fill(null);
    for (let r = 0; r < 8; r++) {
      let file = 0;
      for (const char of rows[r] || '') {
        if (/[1-8]/.test(char)) file += Number(char);
        else { if (file < 8) board[indexOf(file, r)] = char; file++; }
      }
    }
    return {
      board,
      turn: parts[1] === 'b' ? 'b' : 'w',
      castling: parts[2] && parts[2] !== '-' ? parts[2] : '',
      ep: parts[3] && parts[3] !== '-' ? squareIndex(parts[3]) : null,
      halfmove: Number(parts[4]) || 0,
      fullmove: Number(parts[5]) || 1
    };
  }

  function fen(state) {
    let placement = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const piece = state.board[indexOf(f, r)];
        if (piece) {
          if (empty) { placement += empty; empty = 0; }
          placement += piece;
        } else empty++;
      }
      if (empty) placement += empty;
      if (r < 7) placement += '/';
    }
    return [
      placement,
      state.turn,
      state.castling || '-',
      state.ep === null ? '-' : squareName(state.ep),
      state.halfmove,
      state.fullmove
    ].join(' ');
  }

  function clone(state) {
    return {
      board: state.board.slice(),
      turn: state.turn,
      castling: state.castling,
      ep: state.ep,
      halfmove: state.halfmove,
      fullmove: state.fullmove
    };
  }

  function kingSquare(state, colour) {
    const target = colour === 'w' ? 'K' : 'k';
    for (let i = 0; i < 64; i++) if (state.board[i] === target) return i;
    return -1;
  }

  function isSquareAttacked(state, target, byColour) {
    if (target < 0) return false;
    const board = state.board;
    const f = fileOf(target), r = rankOf(target);
    /* Pawns */
    const pawnRank = byColour === 'w' ? r + 1 : r - 1;
    const pawn = byColour === 'w' ? 'P' : 'p';
    if (onBoard(f - 1, pawnRank) && board[indexOf(f - 1, pawnRank)] === pawn) return true;
    if (onBoard(f + 1, pawnRank) && board[indexOf(f + 1, pawnRank)] === pawn) return true;
    /* Knights */
    const knight = byColour === 'w' ? 'N' : 'n';
    for (const [df, dr] of KNIGHT) {
      if (!onBoard(f + df, r + dr)) continue;
      if (board[indexOf(f + df, r + dr)] === knight) return true;
    }
    /* King */
    const king = byColour === 'w' ? 'K' : 'k';
    for (const [df, dr] of KING) {
      if (!onBoard(f + df, r + dr)) continue;
      if (board[indexOf(f + df, r + dr)] === king) return true;
    }
    /* Sliding pieces */
    for (const [df, dr] of BISHOP) {
      let nf = f + df, nr = r + dr;
      while (onBoard(nf, nr)) {
        const piece = board[indexOf(nf, nr)];
        if (piece) {
          if (colourOf(piece) === byColour && (typeOf(piece) === 'b' || typeOf(piece) === 'q')) return true;
          break;
        }
        nf += df; nr += dr;
      }
    }
    for (const [df, dr] of ROOK) {
      let nf = f + df, nr = r + dr;
      while (onBoard(nf, nr)) {
        const piece = board[indexOf(nf, nr)];
        if (piece) {
          if (colourOf(piece) === byColour && (typeOf(piece) === 'r' || typeOf(piece) === 'q')) return true;
          break;
        }
        nf += df; nr += dr;
      }
    }
    return false;
  }

  function inCheck(state, colour) {
    const square = kingSquare(state, colour);
    return square >= 0 && isSquareAttacked(state, square, other(colour));
  }

  function makeMove(move) {
    return {
      from: move.from, to: move.to, piece: move.piece, captured: move.captured || null,
      promotion: move.promotion || null, castle: move.castle || null,
      ep: Boolean(move.ep), double: Boolean(move.double)
    };
  }

  function pseudoMoves(state, colour) {
    const board = state.board;
    const moves = [];
    const add = (from, to, extra) => {
      moves.push(makeMove({ from, to, piece: board[from], captured: board[to] || null, ...(extra || {}) }));
    };
    for (let from = 0; from < 64; from++) {
      const piece = board[from];
      if (!piece || colourOf(piece) !== colour) continue;
      const type = typeOf(piece), f = fileOf(from), r = rankOf(from);
      if (type === 'p') {
        const dir = colour === 'w' ? -1 : 1;
        const startRank = colour === 'w' ? 6 : 1;
        const promoRank = colour === 'w' ? 0 : 7;
        const oneR = r + dir;
        if (onBoard(f, oneR) && !board[indexOf(f, oneR)]) {
          const to = indexOf(f, oneR);
          if (oneR === promoRank) ['Q', 'R', 'B', 'N'].forEach((promotion) => add(from, to, { promotion }));
          else {
            add(from, to, { double: false });
            const twoR = r + dir * 2;
            if (r === startRank && !board[indexOf(f, twoR)]) add(from, indexOf(f, twoR), { double: true });
          }
        }
        for (const df of [-1, 1]) {
          const nf = f + df, nr = oneR;
          if (!onBoard(nf, nr)) continue;
          const to = indexOf(nf, nr);
          const target = board[to];
          if (target && colourOf(target) !== colour) {
            if (nr === promoRank) ['Q', 'R', 'B', 'N'].forEach((promotion) => add(from, to, { promotion }));
            else add(from, to);
          } else if (!target && state.ep === to) {
            add(from, to, { ep: true, captured: board[indexOf(nf, r)] });
          }
        }
      } else if (type === 'n' || type === 'k') {
        for (const [df, dr] of (type === 'n' ? KNIGHT : KING)) {
          const nf = f + df, nr = r + dr;
          if (!onBoard(nf, nr)) continue;
          const to = indexOf(nf, nr), target = board[to];
          if (!target || colourOf(target) !== colour) add(from, to);
        }
        if (type === 'k' && !inCheck(state, colour)) {
          const home = colour === 'w' ? 60 : 4;
          if (from === home) {
            const rightK = colour === 'w' ? 'K' : 'k', rightQ = colour === 'w' ? 'Q' : 'q';
            if (state.castling.includes(rightK) &&
              !board[home + 1] && !board[home + 2] &&
              !isSquareAttacked(state, home + 1, other(colour)) &&
              !isSquareAttacked(state, home + 2, other(colour))) {
              add(from, home + 2, { castle: 'K' });
            }
            if (state.castling.includes(rightQ) &&
              !board[home - 1] && !board[home - 2] && !board[home - 3] &&
              !isSquareAttacked(state, home - 1, other(colour)) &&
              !isSquareAttacked(state, home - 2, other(colour))) {
              add(from, home - 2, { castle: 'Q' });
            }
          }
        }
      } else {
        const dirs = type === 'b' ? BISHOP : type === 'r' ? ROOK : QUEEN;
        for (const [df, dr] of dirs) {
          let nf = f + df, nr = r + dr;
          while (onBoard(nf, nr)) {
            const to = indexOf(nf, nr), target = board[to];
            if (!target) add(from, to);
            else {
              if (colourOf(target) !== colour) add(from, to);
              break;
            }
            nf += df; nr += dr;
          }
        }
      }
    }
    return moves;
  }

  function applyMove(state, move) {
    const next = clone(state);
    const board = next.board;
    const colour = state.turn;
    const moving = board[move.from];
    board[move.from] = null;
    board[move.to] = move.promotion ? (colour === 'w' ? move.promotion : move.promotion.toLowerCase()) : moving;
    if (move.ep) {
      const capturedSquare = move.to + (colour === 'w' ? 8 : -8);
      board[capturedSquare] = null;
    }
    if (move.castle === 'K') {
      const rookFrom = colour === 'w' ? 63 : 7, rookTo = colour === 'w' ? 61 : 5;
      board[rookTo] = board[rookFrom]; board[rookFrom] = null;
    } else if (move.castle === 'Q') {
      const rookFrom = colour === 'w' ? 56 : 0, rookTo = colour === 'w' ? 59 : 3;
      board[rookTo] = board[rookFrom]; board[rookFrom] = null;
    }
    /* Castling rights */
    let rights = next.castling;
    const remove = (letters) => { for (const letter of letters) rights = rights.replace(letter, ''); };
    if (typeOf(moving) === 'k') remove(colour === 'w' ? 'KQ' : 'kq');
    if (typeOf(moving) === 'r') {
      if (move.from === 63) remove('K');
      if (move.from === 56) remove('Q');
      if (move.from === 7) remove('k');
      if (move.from === 0) remove('q');
    }
    if (move.to === 63) remove('K');
    if (move.to === 56) remove('Q');
    if (move.to === 7) remove('k');
    if (move.to === 0) remove('q');
    next.castling = rights;
    next.ep = move.double ? (move.from + move.to) / 2 : null;
    next.halfmove = (typeOf(moving) === 'p' || move.captured || move.ep) ? 0 : state.halfmove + 1;
    if (colour === 'b') next.fullmove = state.fullmove + 1;
    next.turn = other(colour);
    return next;
  }

  function legalMoves(state, from) {
    const colour = state.turn;
    const candidates = from === undefined || from === null
      ? pseudoMoves(state, colour)
      : pseudoMoves(state, colour).filter((move) => move.from === from);
    const legal = [];
    for (const move of candidates) {
      const next = applyMove(state, move);
      if (!inCheck(next, colour)) legal.push(move);
    }
    return legal;
  }

  function allLegalMoves(state) { return legalMoves(state); }

  function insufficientMaterial(state) {
    const pieces = [];
    for (const piece of state.board) if (piece && typeOf(piece) !== 'k') pieces.push(piece);
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (typeOf(pieces[0]) === 'n' || typeOf(pieces[0]) === 'b')) return true;
    if (pieces.length === 2 && pieces.every((piece) => typeOf(piece) === 'b') && colourOf(pieces[0]) !== colourOf(pieces[1])) {
      /* Opposite bishops: a draw only with bishops on the same colour complex. */
      const squares = [];
      for (let i = 0; i < 64; i++) if (state.board[i] && typeOf(state.board[i]) === 'b') squares.push(i);
      if (squares.length === 2 && ((fileOf(squares[0]) + rankOf(squares[0])) % 2) === ((fileOf(squares[1]) + rankOf(squares[1])) % 2)) return true;
    }
    return false;
  }

  function gameStatus(state) {
    const moves = allLegalMoves(state);
    if (!moves.length) {
      if (inCheck(state, state.turn)) return { over: true, winner: other(state.turn), reason: 'checkmate', line: [] };
      return { over: true, winner: null, reason: 'stalemate', line: [] };
    }
    if (state.halfmove >= 100) return { over: true, winner: null, reason: 'fifty-move draw', line: [] };
    if (insufficientMaterial(state)) return { over: true, winner: null, reason: 'insufficient material', line: [] };
    return { over: false, winner: null, reason: null, line: [], moves };
  }

  function moveLabel(state, move) {
    const piece = typeOf(move.piece);
    if (move.castle === 'K') return 'O-O';
    if (move.castle === 'Q') return 'O-O-O';
    const letter = piece === 'p' ? '' : piece.toUpperCase();
    const capture = move.captured ? 'x' : '';
    const promotion = move.promotion ? '=' + move.promotion : '';
    const next = applyMove(state, move);
    const status = gameStatus(next);
    let suffix = '';
    if (status.over && status.reason === 'checkmate') suffix = '#';
    else if (inCheck(next, next.turn)) suffix = '+';
    return letter + (piece === 'p' && capture ? squareName(move.from)[0] : '') + capture + squareName(move.to) + promotion + suffix;
  }

  const PAWN_PST = [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0
  ];

  function evaluate(state) {
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const piece = state.board[i];
      if (!piece) continue;
      const type = typeOf(piece), colour = colourOf(piece);
      const value = VALUES[type] + (type === 'p' ? PAWN_PST[colour === 'w' ? i : 63 - i] : 0);
      score += colour === 'w' ? value : -value;
    }
    /* Small side-to-move bonus keeps the search from stalling. */
    score += state.turn === 'w' ? 8 : -8;
    return score;
  }

  function orderMoves(moves) {
    return moves.slice().sort((a, b) => {
      const sa = (a.captured ? VALUES[typeOf(a.captured)] : 0) + (a.promotion ? 800 : 0);
      const sb = (b.captured ? VALUES[typeOf(b.captured)] : 0) + (b.promotion ? 800 : 0);
      return sb - sa;
    });
  }

  function quiesce(state, alpha, beta, colour, depth) {
    const stand = (colour === 'w' ? 1 : -1) * evaluate(state);
    if (depth <= 0) return stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const captures = orderMoves(legalMoves(state).filter((move) => move.captured || move.promotion));
    for (const move of captures) {
      const score = -quiesce(applyMove(state, move), -beta, -alpha, other(colour), depth - 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function search(state, depth, alpha, beta, colour) {
    const status = gameStatus(state);
    if (status.over) {
      if (status.reason === 'checkmate') return -90000 + (10 - depth) * 10;
      return 0;
    }
    if (depth <= 0) return quiesce(state, alpha, beta, colour, 1);
    const moves = orderMoves(status.moves);
    let best = -Infinity;
    for (const move of moves) {
      const score = -search(applyMove(state, move), depth - 1, -beta, -alpha, other(colour));
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best === -Infinity ? 0 : best;
  }

  function chooseMove(state, difficulty, random) {
    const moves = allLegalMoves(state);
    if (!moves.length) return null;
    const rnd = random || Math.random;
    if (difficulty === 'easy') return moves[Math.floor(rnd() * moves.length)];
    if (difficulty === 'medium') {
      /* Greedy 1-ply with occasional noise. */
      let best = null, bestScore = -Infinity;
      for (const move of moves) {
        const next = applyMove(state, move);
        const score = (state.turn === 'w' ? 1 : -1) * evaluate(next) + rnd() * 18;
        if (score > bestScore) { bestScore = score; best = move; }
      }
      return best || moves[0];
    }
    let best = moves[0], bestScore = -Infinity;
    const ordered = orderMoves(moves);
    let alpha = -Infinity;
    for (const move of ordered) {
      const score = -search(applyMove(state, move), 2, -Infinity, -alpha, other(state.turn));
      if (score > bestScore) { bestScore = score; best = move; }
      if (score > alpha) alpha = score;
    }
    return best;
  }

  function perft(state, depth) {
    if (depth === 0) return 1;
    let nodes = 0;
    for (const move of allLegalMoves(state)) nodes += perft(applyMove(state, move), depth - 1);
    return nodes;
  }

  return {
    START_FEN, initial, fromFen, fen, clone, colourOf, typeOf, other, squareName, squareIndex,
    kingSquare, isSquareAttacked, inCheck, pseudoMoves, applyMove, legalMoves, allLegalMoves,
    gameStatus, moveLabel, evaluate, chooseMove, perft, insufficientMaterial
  };
});
