/* Color Flow: Hamiltonian serpentine puzzle generator and path validation. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroColorFlowRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const COLORS = ['#ff6f91', '#5fa8ff', '#6fd39a', '#f2c85a', '#b57ce0', '#ff9f5f', '#5fd8d8', '#e77bb5'];

  const DIFFICULTY = {
    easy: { size: 6, colors: 5 },
    medium: { size: 7, colors: 6 },
    hard: { size: 8, colors: 6 },
    normal: { size: 7, colors: 6 }
  };

  function neighbours(index, size) {
    const r = Math.floor(index / size), c = index % size;
    const list = [];
    if (r > 0) list.push(index - size);
    if (r < size - 1) list.push(index + size);
    if (c > 0) list.push(index - 1);
    if (c < size - 1) list.push(index + 1);
    return list;
  }

  function transform(r, c, size, symmetry) {
    let rr = r, cc = c;
    if (symmetry & 4) { rr = size - 1 - rr; }
    if (symmetry & 2) { cc = size - 1 - cc; }
    if (symmetry & 1) { const t = rr; rr = cc; cc = t; }
    return [rr, cc];
  }

  function generate(level, difficulty, random) {
    const rnd = random || Math.random;
    const config = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    const size = config.size;
    const total = size * size;
    const colourCount = Math.min(config.colors, Math.floor(total / 3));
    /* Serpentine Hamiltonian path, then a random dihedral symmetry. */
    const raw = [];
    for (let r = 0; r < size; r++) {
      if (r % 2 === 0) for (let c = 0; c < size; c++) raw.push([r, c]);
      else for (let c = size - 1; c >= 0; c--) raw.push([r, c]);
    }
    const symmetry = Math.floor(rnd() * 8);
    const path = raw.map(([r, c]) => {
      const [rr, cc] = transform(r, c, size, symmetry);
      return rr * size + cc;
    });
    /* Split the Hamiltonian path into contiguous segments with balanced lengths. */
    const lengths = new Array(colourCount).fill(0);
    for (let i = 0; i < colourCount; i++) lengths[i] = Math.floor(total / colourCount);
    let extra = total - lengths.reduce((sum, value) => sum + value, 0);
    while (extra > 0) { lengths[extra % colourCount]++; extra--; }
    /* Jitter boundaries while keeping every segment at least 3 cells. */
    for (let pass = 0; pass < 6; pass++) {
      const i = Math.floor(rnd() * colourCount);
      const j = (i + 1) % colourCount;
      if (i === colourCount - 1 && j === 0) continue;
      if (lengths[i] > 3 && lengths[j] > 3) {
        const amount = 1;
        lengths[i] -= amount; lengths[j] += amount;
      }
    }
    const solution = [];
    const endpoints = [];
    let cursor = 0;
    for (let color = 0; color < colourCount; color++) {
      const segment = path.slice(cursor, cursor + lengths[color]);
      cursor += lengths[color];
      solution.push(segment);
      endpoints.push([segment[0], segment[segment.length - 1]]);
    }
    return { size, total, colourCount, solution, endpoints, symmetry, level: Math.max(1, Number(level) || 1) };
  }

  function emptyPaths(colourCount) {
    return Array.from({ length: colourCount }, () => []);
  }

  function occupancy(paths) {
    const map = new Map();
    paths.forEach((path, color) => path.forEach((index) => map.set(index, color)));
    return map;
  }

  function pathValid(path, endpoints, size) {
    if (!path.length) return false;
    if (new Set(path).size !== path.length) return false;
    const pair = endpoints;
    if (!pair) return false;
    if (path[0] !== pair[0] && path[0] !== pair[1]) return false;
    if (path[path.length - 1] !== pair[0] && path[path.length - 1] !== pair[1]) return false;
    if (path.length === 1) return pair[0] === pair[1];
    for (let i = 1; i < path.length; i++) {
      if (!neighbours(path[i - 1], size).includes(path[i])) return false;
    }
    return true;
  }

  function solved(paths, endpoints, size) {
    const seen = new Set();
    for (let color = 0; color < paths.length; color++) {
      const path = paths[color];
      if (!pathValid(path, endpoints[color], size)) return false;
      for (const index of path) {
        if (seen.has(index)) return false;
        seen.add(index);
      }
    }
    return seen.size === size * size;
  }

  function endpointAt(endpoints, index) {
    return endpoints.findIndex((pair) => pair.includes(index));
  }

  // Shared touch/keyboard and replay legality. Reversing along your existing
  // trace truncates it; it never counts as a new step. Foreign endpoint dots
  // are reserved even before their colour has been played.
  function extendDecision(puzzle, paths, activeColor, index) {
    if (!Number.isInteger(activeColor) || !Number.isInteger(index) || index < 0 || index >= puzzle.total) return 'inactive';
    const path = paths[activeColor];
    if (!path?.length) return 'inactive';
    const tip = path[path.length - 1];
    if (tip === index) return 'inactive';
    if (path.includes(index)) return 'backtrack';
    if (!neighbours(tip, puzzle.size).includes(index)) return 'nonadjacent';
    const endpoint = endpointAt(puzzle.endpoints, index);
    if ((endpoint !== -1 && endpoint !== activeColor) ||
        paths.some((candidate, color) => color !== activeColor && candidate.includes(index))) return 'blocked';
    return endpoint === activeColor ? 'link' : 'append';
  }

  // A hint lays the first missing canonical path. Remove only paths that
  // conflict with that newly laid route so hints never create overlaps.
  function hintPaths(puzzle, paths) {
    const color = puzzle.solution.findIndex((route, i) =>
      paths[i].length !== route.length || paths[i].some((cell, j) => cell !== route[j]));
    if (color < 0) return null;
    const reveal = new Set(puzzle.solution[color]);
    return {
      color,
      paths: paths.map((path, i) => i === color ? puzzle.solution[color].slice() :
        path.some((cell) => reveal.has(cell)) ? [] : path.slice())
    };
  }

  function scoreFor(size, moves, hints) {
    return Math.max(40, size * size * 6 + size * 20 - moves * 2 - hints * 45);
  }

  return { COLORS, DIFFICULTY, neighbours, generate, emptyPaths, occupancy, pathValid, solved, endpointAt, extendDecision, hintPaths, scoreFor };
});
