/* 2048 rules: pure board operations with seeded tile spawn support. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Kiro2048Rules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 4;
  const empty = () => new Array(16).fill(0);

  function addTile(board, random) {
    const free = [];
    for (let i = 0; i < 16; i++) if (!board[i]) free.push(i);
    if (!free.length) return board;
    const rnd = random || Math.random;
    const index = free[Math.floor(rnd() * free.length)];
    board[index] = rnd() < 0.9 ? 2 : 4;
    return board;
  }

  function spawn(board, random) {
    const next = board.slice();
    return addTile(next, random);
  }

  function newBoard(random) {
    const board = empty();
    addTile(board, random); addTile(board, random);
    return board;
  }

  function slideLine(line) {
    const values = line.filter(Boolean);
    const out = [];
    let gained = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] === values[i + 1]) {
        const merged = values[i] * 2;
        out.push(merged); gained += merged; i++;
      } else out.push(values[i]);
    }
    while (out.length < SIZE) out.push(0);
    return { line: out, gained };
  }

  function indicesFor(direction) {
    const lines = [];
    for (let i = 0; i < SIZE; i++) {
      const line = [];
      for (let j = 0; j < SIZE; j++) {
        if (direction === 'left') line.push(i * SIZE + j);
        else if (direction === 'right') line.push(i * SIZE + (SIZE - 1 - j));
        else if (direction === 'up') line.push(j * SIZE + i);
        else if (direction === 'down') line.push((SIZE - 1 - j) * SIZE + i);
      }
      lines.push(line);
    }
    return lines;
  }

  function move(board, direction, random) {
    if (!['left', 'right', 'up', 'down'].includes(direction)) return { board: board.slice(), score: 0, moved: false, won: false, max: Math.max(...board) };
    const next = board.slice();
    let gained = 0, moved = false;
    for (const line of indicesFor(direction)) {
      const values = line.map((i) => next[i]);
      const result = slideLine(values);
      gained += result.gained;
      if (result.line.some((value, index) => value !== values[index])) moved = true;
      line.forEach((index, at) => { next[index] = result.line[at]; });
    }
    if (moved) addTile(next, random);
    return { board: next, score: gained, moved, won: next.includes(2048), max: Math.max(...next), gameOver: !canMove(next) };
  }

  function canMove(board) {
    if (board.some((value) => !value)) return true;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const value = board[r * SIZE + c];
        if (c < SIZE - 1 && value === board[r * SIZE + c + 1]) return true;
        if (r < SIZE - 1 && value === board[(r + 1) * SIZE + c]) return true;
      }
    }
    return false;
  }

  function highest(board) { return Math.max(0, ...board); }

  return { SIZE, empty, addTile, spawn, newBoard, slideLine, indicesFor, move, canMove, highest };
});
