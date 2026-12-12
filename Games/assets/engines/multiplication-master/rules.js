/* Multiplication Master question generation and scoring. Pure functions. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroMultiplicationRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const RANGES = {
    easy: [[2, 5], [2, 9]],
    medium: [[2, 9], [2, 12]],
    hard: [[4, 12], [4, 14]],
    expert: [[6, 15], [6, 18]],
    practice: [[2, 9], [2, 9]]
  };

  function randInt(min, max, rnd) { return min + Math.floor((rnd || Math.random)() * (max - min + 1)); }

  function question(difficulty, stage, random) {
    const rnd = random || Math.random;
    const range = RANGES[difficulty] || RANGES.medium;
    const boost = Math.min(4, Math.max(0, Number(stage) || 0));
    const aMin = range[0][0] + (difficulty === 'easy' ? Math.min(1, boost) : boost);
    const aMax = range[0][1] + boost * 2;
    const bMin = range[1][0] + (difficulty === 'easy' ? Math.min(1, boost) : boost);
    const bMax = range[1][1] + boost * 2;
    const a = randInt(aMin, Math.max(aMin, aMax), rnd);
    const b = randInt(bMin, Math.max(bMin, bMax), rnd);
    return { a, b, answer: a * b, text: a + ' × ' + b };
  }

  function choices(q, difficulty, random, stable = false) {
    const rnd = random || Math.random;
    const values = new Set([q.answer]);
    const offsets = [1, -1, 2, -2, 3, -3, q.a, -q.a, q.b, -q.b];
    const plausible = [q.a * (q.b + 1), q.a * (q.b - 1), (q.a + 1) * q.b, (q.a - 1) * q.b];
    while (values.size < 4) {
      const pool = rnd() < .45 ? plausible : offsets.map((offset) => q.answer + offset);
      let candidate = pool[Math.floor(rnd() * pool.length)];
      if (rnd() < .25) candidate = q.answer + (rnd() < .5 ? -1 : 1) * randInt(4, Math.max(6, q.answer), stable ? rnd : undefined);
      candidate = Math.max(0, Math.round(candidate));
      if (candidate !== q.answer || values.size < 1) values.add(candidate);
      if (values.size >= 8) break;
    }
    const options=Array.from(values).slice(0,4);
    if(!stable)return options.sort(()=>rnd()-.5);
    // Verified sets consume an exactly specified number of draws. A random
    // sort comparator can consume different draws on Node and WebView.
    for(let i=options.length-1;i>0;i--){
      const j=Math.floor(rnd()*(i+1));[options[i],options[j]]=[options[j],options[i]];
    }
    return options;
  }

  function scoreFor(difficulty, combo, stage) {
    const base = { easy: 10, medium: 14, hard: 20, expert: 28, practice: 8 }[difficulty] || 14;
    const multiplier = 1 + Math.min(5, Math.max(0, combo - 1)) * 0.25;
    return Math.round(base * multiplier + Math.min(20, (stage || 0) * 4));
  }

  function generateSet(difficulty, count, seed) {
    let state = (seed >>> 0) || 123456789;
    const rnd = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    const list = [];
    let used = new Set();
    const total = Math.max(1, Math.min(50, count || 10));
    let guard = 0;
    while (list.length < total && guard++ < 500) {
      const q = question(difficulty, Math.floor(list.length / 5), rnd);
      const key = q.text;
      if (used.has(key)) continue;
      used.add(key);
      list.push({ ...q, options: choices(q, difficulty, rnd, true) });
    }
    return list;
  }

  return { RANGES, randInt, question, choices, scoreFor, generateSet };
});
