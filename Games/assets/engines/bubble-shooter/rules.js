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

  const AIM_LIMIT = 3900, MAX_SHOTS = 110, MAX_ACTIONS = 220;
  const UNIT = 1000, ROW_HEIGHT = 27712, STEP_Y = 1200;
  const LEFT = 26000, RIGHT = 334000, TOP = 34000, START = 454000;
  const position = (row, col) => [LEFT + col * 32000 + (row % 2) * 16000, TOP + row * ROW_HEIGHT];
  const validAim = value => Number.isInteger(value) && Math.abs(value) <= AIM_LIMIT;
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function createVerifiedRound({seed, level, difficulty}) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
        !Number.isInteger(level) || level < 1 || level > 20 || !['easy','normal','hard'].includes(difficulty)) return null;
    const random = seeded(seed);
    const count = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 6 : 5;
    const every = difficulty === 'easy' ? 8 : difficulty === 'hard' ? 6 : 7;
    const initialRows = Math.min(8, 3 + Math.min(5, level));
    let grid = emptyGrid(), shots = 0, points = 0, finish = null;
    for (let row = 0; row < initialRows; row++) {
      for (let col = 0; col < COLS; col++) {
        if (row === initialRows - 1 && random() < .35) continue;
        grid[row][col] = 1 + Math.floor(random() * count);
      }
    }
    function randomColor() {
      const active = activeColors(grid);
      const pool = active.length ? active : Array.from({length:count}, (_, i) => i + 1);
      return pool[Math.floor(random() * pool.length)];
    }
    let current = randomColor(), next = randomColor();
    function snapshot() { return {grid:cloneGrid(grid), current, next, shots, points, finish}; }
    function swap() {
      if (finish) return false;
      [current,next] = [next,current];
      return true;
    }
    // Integer positions avoid RAF/float/trig drift; bounce preserves overshoot.
    // The highest step spans under five pixels even on an extreme angle.
    function shoot(aim, capture = false) {
      if (finish || shots >= MAX_SHOTS || !validAim(aim)) return null;
      const color = current;
      current = next; next = randomColor(); shots++;
      let x = 180000, y = START, dx = aim * STEP_Y / UNIT;
      dx = Math.round(dx);
      const trail = [];
      while (y > TOP) {
        x += dx; y -= STEP_Y;
        if (x < LEFT) { x = LEFT + (LEFT - x); dx = -dx; }
        if (x > RIGHT) { x = RIGHT - (x - RIGHT); dx = -dx; }
        if (capture) trail.push([x / UNIT, y / UNIT]);
        if (y <= TOP) break;
        let hit = false;
        const radius = 29000;
        const first = Math.max(0, Math.ceil((y - radius - TOP) / ROW_HEIGHT));
        const last = Math.min(ROWS - 1, Math.floor((y + radius - TOP) / ROW_HEIGHT));
        for (let row = first; row <= last && !hit; row++) {
          for (let col = 0; col < COLS; col++) {
            if (!grid[row][col]) continue;
            const [cx,cy] = position(row,col);
            if ((cx-x)**2+(cy-y)**2 < radius**2) { hit = true; break; }
          }
        }
        if (hit) break;
      }
      let chosen = null, near = Infinity;
      for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
        if (grid[row][col]) continue;
        const [cx,cy] = position(row,col), d = (cx-x)**2+(cy-y)**2;
        if (d < near) { near = d; chosen = [row,col]; }
      }
      const popped = [], dropped = [];
      let gained = 0, ceiling = false;
      if (!chosen || chosen[0] === ROWS - 1) finish = 'overflow';
      else {
        const [row,col] = chosen;
        grid[row][col] = color;
        const group = cluster(grid,row,col);
        if (group.length >= 3) {
          for (const [r,c] of group) { popped.push([r,c,color]); grid[r][c]=0; }
          for (const [r,c] of floating(grid)) { dropped.push([r,c,grid[r][c]]); grid[r][c]=0; }
          gained = popped.length*15+dropped.length*30+(popped.length>=5?30:0);
          points += gained;
          if (!hasBubbles(grid)) finish = 'cleared';
        }
        if (!finish && shots % every === 0) {
          ceiling = true;
          const added = addCeilingRow(grid,random,count);
          grid = added.grid;
          if (added.overflow) finish = 'overflow';
        }
      }
      if (!finish && shots === MAX_SHOTS) finish = 'shot-limit';
      return {color, trail, popped, dropped, gained, ceiling, ...snapshot()};
    }
    return {snapshot, swap, shoot};
  }

  return { ROWS, COLS, emptyGrid, cloneGrid, neighbours, cluster, removeCells, connectedToTop, floating, hasBubbles, lowestRow, randomRow, addCeilingRow, activeColors, AIM_LIMIT, MAX_SHOTS, MAX_ACTIONS, validAim, createVerifiedRound };
});
