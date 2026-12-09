/* Bubble Shooter grid rules: hex adjacency, clusters, floating drops, ceiling rows. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroBubbleRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ROWS = 14, COLS = 10;
  const key = (row, col) => row + ':' + col;

  function emptyGrid() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
  }

  function cloneGrid(grid) {
    return grid.map((row) => row.slice());
  }

  function neighbours(row, col) {
    const list = [];
    const same = [[row, col - 1], [row, col + 1]];
    const above = row % 2 === 0 ? [[row - 1, col - 1], [row - 1, col]] : [[row - 1, col], [row - 1, col + 1]];
    const below = row % 2 === 0 ? [[row + 1, col - 1], [row + 1, col]] : [[row + 1, col], [row + 1, col + 1]];
    for (const [r, c] of same.concat(above, below)) {
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) list.push([r, c]);
    }
    return list;
  }

  function cluster(grid, row, col) {
    const color = grid[row] && grid[row][col];
    if (!color) return [];
    const seen = new Set([key(row, col)]);
    const queue = [[row, col]];
    const result = [];
    while (queue.length) {
      const [r, c] = queue.shift();
      result.push([r, c]);
      for (const [nr, nc] of neighbours(r, c)) {
        if (grid[nr][nc] !== color) continue;
        const k = key(nr, nc);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push([nr, nc]);
      }
    }
    return result;
  }

  function removeCells(grid, cells) {
    const next = cloneGrid(grid);
    for (const cell of cells) {
      const row = Array.isArray(cell) ? cell[0] : Number(String(cell).split(':')[0]);
      const col = Array.isArray(cell) ? cell[1] : Number(String(cell).split(':')[1]);
      if (next[row]) next[row][col] = 0;
    }
    return next;
  }

  function connectedToTop(grid) {
    const seen = new Set();
    const queue = [];
    for (let col = 0; col < COLS; col++) {
      if (grid[0][col]) { seen.add(key(0, col)); queue.push([0, col]); }
    }
    while (queue.length) {
      const [r, c] = queue.shift();
      for (const [nr, nc] of neighbours(r, c)) {
        if (!grid[nr][nc]) continue;
        const k = key(nr, nc);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push([nr, nc]);
      }
    }
    return seen;
  }

  function floating(grid) {
    const connected = connectedToTop(grid);
    const list = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] && !connected.has(key(r, c))) list.push([r, c]);
    }
    return list;
  }

  function hasBubbles(grid) {
    return grid.some((row) => row.some((value) => value));
  }

  function lowestRow(grid) {
    for (let r = ROWS - 1; r >= 0; r--) if (grid[r].some((value) => value)) return r;
    return -1;
  }

  function randomRow(random, colorCount) {
    const rnd = random || Math.random;
    const count = Math.max(1, colorCount || 5);
    return Array.from({ length: COLS }, () => 1 + Math.floor(rnd() * count));
  }

  function addCeilingRow(grid, random, colorCount) {
    if (grid[ROWS - 1].some((value) => value)) return { grid: cloneGrid(grid), overflow: true };
    const next = grid.slice(1).map((row) => row.slice());
    next.unshift(randomRow(random, colorCount));
    return { grid: next, overflow: next[ROWS - 1].some((value) => value) };
  }

  function activeColors(grid) {
    const set = new Set();
    for (const row of grid) for (const value of row) if (value) set.add(value);
    return Array.from(set);
  }

  return { ROWS, COLS, emptyGrid, cloneGrid, neighbours, cluster, removeCells, connectedToTop, floating, hasBubbles, lowestRow, randomRow, addCeilingRow, activeColors };
});
