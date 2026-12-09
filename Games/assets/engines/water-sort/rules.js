/* Water Sort rules: pouring, solved detection, solvable generation and hints. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroWaterSortRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CAPACITY = 4;
  const COLORS = ['#e85f5f', '#5f9fe8', '#6fd39a', '#f0c85a', '#b57ce0', '#f08f5f', '#62d3d3', '#e57bb5'];
  const COLOUR_COUNT = { easy: 4, medium: 5, hard: 6, expert: 7 };

  const clone = (tubes) => tubes.map((tube) => tube.slice());
  const topColor = (tube) => tube.length ? tube[tube.length - 1] : -1;
  const topRun = (tube) => {
    if (!tube.length) return 0;
    const colour = tube[tube.length - 1];
    let run = 0;
    for (let i = tube.length - 1; i >= 0 && tube[i] === colour; i--) run++;
    return run;
  };

  function canPour(tubes, from, to) {
    if (from === to) return false;
    const source = tubes[from], target = tubes[to];
    if (!source || !target || !source.length) return false;
    if (target.length >= CAPACITY) return false;
    if (!target.length) return true;
    return topColor(target) === topColor(source);
  }

  function pour(tubes, from, to, capacity) {
    const cap = capacity || CAPACITY;
    if (from === to) return { ok: false, tubes: clone(tubes), amount: 0 };
    const next = clone(tubes);
    const source = next[from], target = next[to];
    if (!source || !target || !source.length || target.length >= cap) return { ok: false, tubes: next, amount: 0 };
    const colour = source[source.length - 1];
    if (target.length && target[target.length - 1] !== colour) return { ok: false, tubes: next, amount: 0 };
    const run = topRun(source);
    const space = cap - target.length;
    const amount = Math.min(run, space);
    for (let i = 0; i < amount; i++) target.push(source.pop());
    return { ok: true, tubes: next, amount, colour, from, to };
  }

  function isSolved(tubes, capacity) {
    const cap = capacity || CAPACITY;
    return tubes.every((tube) => !tube.length || (tube.length === cap && tube.every((colour) => colour === tube[0])));
  }

  function legalMoves(tubes, capacity) {
    const moves = [];
    for (let from = 0; from < tubes.length; from++) {
      if (!tubes[from].length) continue;
      for (let to = 0; to < tubes.length; to++) {
        if (!canPour(tubes, from, to)) continue;
        if (!tubes[to].length && tubes[from].length === (capacity || CAPACITY)) {
          /* Moving a complete single-colour tube into an empty one is pointless. */
          if (tubes[from].every((colour) => colour === tubes[from][0])) continue;
        }
        moves.push([from, to]);
      }
    }
    return moves;
  }

  function canonical(tubes) {
    return tubes.map((tube) => tube.join('.')).sort().join('/');
  }

  function solve(start, capacity, nodeLimit) {
    const cap = capacity || CAPACITY;
    const limit = nodeLimit || 120000;
    const seen = new Set();
    let nodes = 0;
    function dfs(tubes) {
      if (nodes++ > limit) return null;
      if (isSolved(tubes, cap)) return [];
      const key = canonical(tubes);
      if (seen.has(key)) return null;
      seen.add(key);
      const moves = legalMoves(tubes, cap);
      /* Prefer moves that complete a tube, then moves that merge colour. */
      moves.sort((a, b) => {
        const sa = scoreMove(tubes, a, cap), sb = scoreMove(tubes, b, cap);
        return sb - sa;
      });
      for (const [from, to] of moves) {
        const result = pour(tubes, from, to, cap);
        if (!result.ok) continue;
        const rest = dfs(result.tubes);
        if (rest) return [[from, to, result.amount], ...rest];
      }
      return null;
    }
    return dfs(clone(start));
  }

  function scoreMove(tubes, move, capacity) {
    const cap = capacity || CAPACITY;
    const [from, to] = move;
    const source = tubes[from], target = tubes[to];
    const run = topRun(source);
    let score = 0;
    if (target.length && topColor(target) === topColor(source)) score += 3;
    if (target.length + run === cap && (target.length === 0 ? source.every((c) => c === source[0]) : target.every((c) => c === topColor(target)))) score += 8;
    if (!target.length) score += 1;
    return score;
  }

  function shuffle(items, rnd) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
    }
    return copy;
  }

  function generate(level, difficulty, random) {
    const rnd = random || Math.random;
    const base = COLOUR_COUNT[difficulty] || 5;
    const colours = Math.min(8, base + Math.min(2, Math.floor((Math.max(1, level) - 1) / 4)));
    const tubeCount = colours + 2;
    for (let attempt = 0; attempt < 40; attempt++) {
      const tokens = [];
      for (let colour = 0; colour < colours; colour++) for (let i = 0; i < 4; i++) tokens.push(colour);
      const shuffled = shuffle(tokens, rnd);
      const tubes = [];
      for (let t = 0; t < colours; t++) tubes.push(shuffled.slice(t * 4, t * 4 + 4));
      tubes.push([], []);
      /* Ensure it is not already solved and that a solution exists. */
      if (!isSolved(tubes) && solve(tubes, CAPACITY, 40000)) {
        return { tubes, colours, tubeCount };
      }
    }
    /* Deterministic fallback: a simple scrambled but solvable layout. */
    const tubes = [];
    for (let t = 0; t < colours; t++) {
      const tube = [];
      for (let i = 0; i < 4; i++) tube.push((t + i) % colours);
      tubes.push(tube);
    }
    tubes.push([], []);
    return { tubes, colours, tubeCount };
  }

  function scoreFor(level, moves, hints) {
    return Math.max(30, 120 + level * 40 - moves * 2 - hints * 20);
  }

  return { CAPACITY, COLORS, COLOUR_COUNT, clone, topColor, topRun, canPour, pour, isSolved, legalMoves, canonical, solve, scoreMove, generate, scoreFor };
});
