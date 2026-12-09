/* Water Sort engine: pour tubes, undo, hints and level progression. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroWaterSortRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('water-sort', `
  .ws{display:flex;flex-direction:column;gap:8px;width:100%;max-width:460px;padding:9px;align-items:center}
  .ws-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#c8e4e8}
  .ws-head b{color:#a8f0f4}
  .ws-tubes{display:flex;flex-wrap:wrap;justify-content:center;gap:9px;width:100%;padding:8px 2px;min-height:180px;align-items:flex-end}
  .ws-tube{position:relative;width:44px;height:142px;border:2px solid #5b8590;border-top:0;border-radius:6px 6px 16px 16px;background:#0e1e25;display:flex;flex-direction:column-reverse;overflow:hidden;padding:3px;cursor:pointer;touch-action:manipulation;transition:transform .14s,border-color .14s}
  .ws-tube:before{content:"";position:absolute;inset:2px 2px 0;border-radius:4px 4px 12px 12px;background:linear-gradient(90deg,#ffffff0c,#ffffff00 40%,#ffffff08);pointer-events:none;z-index:2}
  .ws-tube.sel{border-color:#a8f0f4;transform:translateY(-9px);box-shadow:0 0 16px #6fd8e066}
  .ws-tube.solved{border-color:#7ee29a;box-shadow:0 0 12px #7ee29a44}
  .ws-tube.bad{animation:ws-shake .34s}
  @keyframes ws-shake{0%,100%{transform:translateX(0)}30%{transform:translateX(-5px)}70%{transform:translateX(5px)}}
  .ws-layer{width:100%;height:23%;border-radius:3px;box-shadow:0 -1px 0 #0004 inset,0 2px 0 #ffffff18 inset}
  .ws-empty{color:#42606a;font-size:9px;text-align:center;margin:auto;user-select:none}
  .ws-options{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
  .ws-options button{min-height:40px;font-size:11px;padding:6px 12px}
  .ws-options button:disabled{opacity:.4}
  .ws-note{font-size:11px;color:#a9c9ce;min-height:1.3em;text-align:center}
  .ws-win{position:absolute;inset:0;display:grid;place-items:center;background:#06141ae8;border-radius:10px;z-index:5;text-align:center;padding:16px}
  .ws-win h4{margin:0 0 4px;font-size:16px;color:#a8f0f4}
  .ws-win p{margin:0;font-size:12px;color:#cfe6e8}
  `);

  globalThis.KiroEngines.register('water-sort', {
    title: 'Water Sort',
    howTo: 'Tap a tube to pick up its top colour, then tap another tube to pour. Pour onto the same colour or into an empty tube. A tube is complete when it holds four of one colour. Undo and reset are free; hints reveal one useful pour.',
    difficulties: [
      { id: 'easy', label: 'Easy · 4 colours' },
      { id: 'medium', label: 'Medium · 5 colours' },
      { id: 'hard', label: 'Hard · 6+ colours' }
    ],
    create(ctx) {
      let level = 1;
      let tubes = [];
      let moves = 0;
      let hintsUsed = 0;
      let selected = -1;
      let undoStack = [];
      let solved = false;
      let active = false, destroyed = false, busy = false;
      let seed = K.hash32('water:' + ctx.difficulty + ':1');

      const wrap = K.el('div', 'ws');
      const head = K.el('div', 'ws-head');
      const movesEl = K.el('span', '', 'Moves 0');
      const levelEl = K.el('span', '', 'Level 1');
      head.append(levelEl, movesEl);
      const area = K.el('div', 'ws-tubes');
      const note = K.el('p', 'ws-note', 'Tap a tube, then another to pour.');
      const options = K.el('div', 'ws-options');
      const undoBtn = K.button('Undo', '');
      const hintBtn = K.button('Hint', '');
      const resetBtn = K.button('Reset level', '');
      options.append(undoBtn, hintBtn, resetBtn);
      wrap.append(head, area, note, options);
      ctx.root.append(wrap);

      function render() {
        area.replaceChildren();
        tubes.forEach((tube, index) => {
          const button = K.button('', 'ws-tube' + (index === selected ? ' sel' : '') + (R.isSolved([tube], 4) && tube.length === 4 ? ' solved' : ''));
          button.setAttribute('aria-label', 'Tube ' + (index + 1) + (tube.length ? ', top colour ' + tube[tube.length - 1] : ', empty'));
          if (!tube.length) button.append(K.el('span', 'ws-empty', 'empty'));
          else tube.forEach((colour) => {
            const layer = K.el('span', 'ws-layer');
            layer.style.background = R.COLORS[colour % R.COLORS.length];
            button.append(layer);
          });
          button.addEventListener('click', () => tap(index));
          area.append(button);
        });
        movesEl.textContent = 'Moves ' + moves;
        levelEl.textContent = 'Level ' + level;
        undoBtn.disabled = !undoStack.length || solved;
        hintBtn.disabled = solved || busy;
        resetBtn.disabled = solved;
        ctx.setScore(Math.max(0, 120 + level * 40 - moves * 2 - hintsUsed * 20));
      }

      function pick(index) {
        selected = index;
        const tube = tubes[index];
        note.textContent = tube && tube.length
          ? 'Picked up ' + tube[tube.length - 1] + ' — choose a tube to pour into.'
          : 'That tube is empty. Choose a full tube.';
        render();
        if (tube && tube.length) note.textContent = 'Top colour selected. Choose a matching tube or an empty one.';
      }

      function tap(index) {
        if (!active || solved || busy) return;
        if (selected < 0) {
          if (tubes[index] && tubes[index].length) pick(index);
          else ctx.sfx.bad();
          return;
        }
        if (selected === index) { selected = -1; note.textContent = 'Selection cleared.'; render(); return; }
        const from = selected;
        const result = R.pour(tubes, from, index, 4);
        if (!result.ok) {
          const tube = area.children[index];
          if (tube) { tube.classList.remove('bad'); void tube.offsetWidth; tube.classList.add('bad'); }
          ctx.sfx.bad(); K.haptic(16);
          note.textContent = 'That pour is not allowed. Match the top colour or use an empty tube.';
          selected = -1;
          render();
          return;
        }
        undoStack.push({ tubes: R.clone(tubes), moves, hintsUsed });
        if (undoStack.length > 80) undoStack.shift();
        tubes = result.tubes;
        moves++;
        selected = -1;
        ctx.sfx.click(); K.haptic(6);
        note.textContent = 'Poured ' + result.amount + ' of ' + result.colour + '.';
        render();
        ctx.save();
        if (R.isSolved(tubes, 4)) complete();
      }

      function complete() {
        if (solved) return;
        solved = true; active = false;
        render();
        const score = R.scoreFor(level, moves, hintsUsed);
        ctx.setScore(score);
        ctx.sfx.win();
        const banner = K.el('div', 'ws-win');
        banner.append(K.el('h4', '', 'All sorted!'), K.el('p', '', 'Level ' + level + ' solved in ' + moves + ' moves with ' + hintsUsed + ' hint' + (hintsUsed === 1 ? '' : 's') + '.'));
        area.append(banner);
        setTimeout(() => {
          if (destroyed) return;
          ctx.finish({ win: true, score, level, detail: 'Solved level ' + level + ' in ' + moves + ' moves. A fresh scramble is ready on the next level.' });
        }, 650);
      }

      function makeLevel(nextLevel, reuseSeed) {
        level = nextLevel;
        seed = reuseSeed || K.hash32('water:' + ctx.difficulty + ':' + level);
        const generated = R.generate(level, ctx.difficulty, K.rng(seed));
        tubes = generated.tubes;
        moves = 0; hintsUsed = 0; selected = -1; undoStack = []; solved = false; busy = false;
        ctx.setLevel(level);
        ctx.setScore(0);
        ctx.setStatus('Tap a tube to lift its top colour.', 2000);
        note.textContent = 'Pour until every full tube holds one colour.';
        render();
      }

      undoBtn.addEventListener('click', () => {
        if (!active || solved || !undoStack.length) return;
        const snapshot = undoStack.pop();
        tubes = snapshot.tubes; moves = snapshot.moves; hintsUsed = snapshot.hintsUsed;
        selected = -1;
        note.textContent = 'Move undone.';
        render();
        ctx.save();
      });

      hintBtn.addEventListener('click', () => {
        if (!active || solved || busy) return;
        const solution = R.solve(tubes, 4, 60000);
        if (!solution || !solution.length) { note.textContent = 'No hint available — try undoing or resetting.'; ctx.sfx.bad(); return; }
        const [from, to] = solution[0];
        hintsUsed++;
        note.textContent = 'Try pouring tube ' + (from + 1) + ' into tube ' + (to + 1) + '.';
        selected = from;
        render();
        const button = area.children[to];
        if (button) { button.classList.add('sel'); setTimeout(() => button.classList.remove('sel'), 900); }
        ctx.sfx.good();
        ctx.setScore(Math.max(0, 120 + level * 40 - moves * 2 - hintsUsed * 20));
      });

      resetBtn.addEventListener('click', () => {
        if (solved) return;
        makeLevel(level, seed);
        note.textContent = 'Level reset.';
      });

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.tubes) && saved.tubes.length && !saved.solved) {
            tubes = saved.tubes
              .filter((tube) => Array.isArray(tube))
              .map((tube) => tube.filter((colour) => Number.isInteger(colour) && colour >= 0 && colour < R.COLORS.length).slice(0, 4));
            level = Math.max(1, Number(saved.level) || 1);
            moves = Math.max(0, Number(saved.moves) || 0);
            hintsUsed = Math.max(0, Number(saved.hintsUsed) || 0);
            seed = Number(saved.seed) || seed;
            solved = false;
            ctx.setLevel(level);
            render();
            ctx.setStatus('Saved game restored.', 1800);
          } else if (saved && saved.solved) {
            makeLevel(Math.max(1, Number(saved.level) || 1) + 1);
          } else {
            makeLevel(1);
          }
          active = true;
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { makeLevel(level, seed); active = true; },
        nextLevel() { makeLevel(level + 1); active = true; return true; },
        serialize() {
          return { tubes: R.clone(tubes), level, moves, hintsUsed, seed, solved };
        },
        destroy() {
          destroyed = true; active = false;
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
