/* Block Puzzle rules: 8x8 grid, fixed polyomino tray and line clearing. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroBlockPuzzleRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 8;
  const VERIFIED_MOVE_LIMIT = 360;

  const SHAPES = [
    { id: 'dot', cells: [[0, 0]] },
    { id: 'i2', cells: [[0, 0], [0, 1]] },
    { id: 'i3', cells: [[0, 0], [0, 1], [0, 2]] },
    { id: 'i4', cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
    { id: 'v2', cells: [[0, 0], [1, 0]] },
    { id: 'v3', cells: [[0, 0], [1, 0], [2, 0]] },
    { id: 'v4', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
    { id: 'sq2', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
    { id: 'sq3', cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]] },
    { id: 'l3', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
    { id: 'l3b', cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
    { id: 'l3c', cells: [[0, 0], [1, 0], [1, 1], [1, 2]] },
    { id: 'l3d', cells: [[0, 0], [0, 1], [1, 0], [2, 0]] },
    { id: 't', cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
    { id: 's', cells: [[0, 1], [0, 2], [1, 0], [1, 1]] },
    { id: 'z', cells: [[0, 0], [0, 1], [1, 1], [1, 2]] }
  ];

  const empty = () => new Array(SIZE * SIZE).fill(0);
  const key = (board) => board.join('');
  const at = (board, row, col) => board[row * SIZE + col];

  function canPlace(board, shape, row, col) {
    if (!shape || !Array.isArray(shape.cells)) return false;
    for (const [dr, dc] of shape.cells) {
      const r = row + dr, c = col + dc;
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return false;
      if (board[r * SIZE + c]) return false;
    }
    return true;
  }

  function placements(board, shape) {
    const list = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (canPlace(board, shape, r, c)) list.push([r, c]);
    return list;
  }

  function hasAnyMove(board, shapes) {
    return shapes.some((shape) => placements(board, shape).length > 0);
  }

  function place(board, shape, row, col, color) {
    if (!canPlace(board, shape, row, col)) return { ok: false, board: board.slice(), clearedRows: [], clearedCols: [], gained: 0 };
    const next = board.slice();
    const fill = color || 1;
    for (const [dr, dc] of shape.cells) next[(row + dr) * SIZE + col + dc] = fill;
    const clearedRows = [], clearedCols = [];
    for (let r = 0; r < SIZE; r++) {
      let full = true;
      for (let c = 0; c < SIZE; c++) if (!next[r * SIZE + c]) { full = false; break; }
      if (full) clearedRows.push(r);
    }
    for (let c = 0; c < SIZE; c++) {
      let full = true;
      for (let r = 0; r < SIZE; r++) if (!next[r * SIZE + c]) { full = false; break; }
      if (full) clearedCols.push(c);
    }
    for (const r of clearedRows) for (let c = 0; c < SIZE; c++) next[r * SIZE + c] = 0;
    for (const c of clearedCols) for (let r = 0; r < SIZE; r++) next[r * SIZE + c] = 0;
    const lines = clearedRows.length + clearedCols.length;
    const gained = shape.cells.length + (lines ? lines * lines * 10 : 0);
    return { ok: true, board: next, clearedRows, clearedCols, gained, lines };
  }

  function trayFor(tray, random) {
    const rnd = random || Math.random;
    return tray.map(() => SHAPES[Math.floor(rnd() * SHAPES.length)]);
  }

  function newTray(random) {
    const rnd = random || Math.random;
    return [0, 1, 2].map(() => SHAPES[Math.floor(rnd() * SHAPES.length)]);
  }

  const colorFor = (slot, totalLines) => 1 + ((slot + totalLines % 6) % 6);
  function scorePlacement(state, result) {
    const lines = result.lines || 0;
    const combo = lines ? state.combo + 1 : 0;
    const totalLines = state.totalLines + lines;
    return {
      combo,
      totalLines,
      score: state.score + result.gained * (lines ? 1 + Math.min(4, combo - 1) : 1),
      level: lines ? 1 + Math.floor(totalLines / 10) : state.level
    };
  }

  return { SIZE, VERIFIED_MOVE_LIMIT, SHAPES, colorFor, scorePlacement, empty, key, at, canPlace, placements, hasAnyMove, place, newTray, trayFor };
});
