/* Water Sort engine: pour tubes, undo, hints and level progression. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroWaterSortRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const LIQUID = ['#ff4b66', '#4cb3ff', '#47e891', '#ffe154', '#c97cff', '#ff9b52', '#54e4df', '#ff73ce'];
  K.styles('water-sort', `
  .kc .ws{--ws-ink:#e6f9ff;display:grid;gap:9px;align-self:stretch;grid-template-rows:auto minmax(min-content,1fr) auto auto;align-content:start;justify-items:stretch;min-width:0;width:100%;max-width:540px;padding:clamp(8px,2vw,14px);background:radial-gradient(circle at 16% 12%,#b5d9ff 0 1px,transparent 2px),radial-gradient(circle at 80% 20%,#b9ddff 0 1px,transparent 2px),radial-gradient(circle at 62% 47%,#9eaeff 0 1px,transparent 2px),radial-gradient(ellipse at 50% 100%,#2873ad,#20266a 58%,#141537);border-radius:12px;color:var(--ws-ink)}
  .ws-head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:6px;color:var(--ws-ink)}
  .ws-title{display:grid;gap:2px;line-height:1.08}
  .ws-title strong{font-size:clamp(17px,5vw,27px);letter-spacing:-.035em}
  .ws-title small,.ws-readout span{font-size:10px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#c0e6ff}
  .ws-readout{display:grid;gap:3px;text-align:right;font-variant-numeric:tabular-nums}
  .ws-tubes{position:relative;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));justify-items:center;align-items:end;align-content:center;gap:4px 3px;width:100%;padding-block:8px 2px}
  .kc .ws-tube{position:relative;isolation:isolate;min-width:0;min-height:0;width:min(100%,72px);height:clamp(72px,14.8dvh,137px);display:grid;grid-template-rows:minmax(0,1fr) auto;place-items:center;gap:3px;padding:6px 4px 0;border:1px solid transparent;border-radius:12px;background:transparent;cursor:pointer;touch-action:manipulation;transition:background .14s,transform .14s}
  .ws-glass{position:relative;display:flex;flex-direction:column-reverse;justify-self:center;width:min(60%,38px);height:100%;max-height:100%;padding:1px 2px 2px;border:1px solid #c5e6ffc0;border-top:1px solid #ddeaff8a;border-radius:6px 6px 12px 12px;background:linear-gradient(90deg,#b0e2ff52,#19234f48 30%,#19234f48 75%,#e5f7ff35);box-shadow:0 4px 9px #121435af,inset 0 0 8px #a4c9ff47}
  .ws-glass:before{content:"";position:absolute;inset:-6px 15% auto;height:7px;border:1px solid #b3d8ff95;border-bottom:0;border-radius:5px 5px 0 0;background:repeating-linear-gradient(0deg,transparent 0 2px,#dce9ff2f 2px 3px);pointer-events:none}
  .ws-glass:after{content:"";position:absolute;top:6px;bottom:7px;left:3px;width:2px;border-radius:2px;background:#f4fcff91;pointer-events:none}
  .ws-layer{width:100%;height:23%;border-radius:2px;box-shadow:0 -2px 0 #15134455 inset,0 2px 0 #ffffff42 inset}
  .ws-layer:first-child{border-radius:2px 2px 9px 9px}
  .ws-index{font-size:9px;line-height:1;color:#cbeaff;font-weight:800}
  .kc .ws-tube.sel{border-color:#e0f6ff;background:#8fedff32}
  .kc .ws-tube.solved .ws-glass{border-color:#95facf;box-shadow:0 0 14px #79ffc15b}
  .kc .ws-tube.bad{animation:ws-shake .34s}
  @keyframes ws-shake{0%,100%{transform:translateX(0)}30%{transform:translateX(-4px)}70%{transform:translateX(4px)}}
  .ws-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
  .kc .ws-options button{min-width:0;min-height:44px;padding:4px;border-color:#aac5ff48;border-radius:10px;background:#181c43;color:#effaff;font-size:11px}
  .ws-options button:disabled{opacity:.53}
  .ws-note{min-height:1.42em;margin:0;padding:5px 6px;background:#131d4885;border-radius:7px;font-size:11px;line-height:1.28;color:#e2f5ff;text-align:center}
  .ws-win{position:absolute;inset:0;display:grid;place-content:center;background:#111d42ef;border-radius:10px;z-index:5;text-align:center;padding:16px}
  .ws-win h4{margin:0 0 4px;font-size:16px;color:#a8f0f4}
  .ws-win p{margin:0;font-size:12px;color:#cfe6e8}
  @media(max-height:650px) and (orientation:portrait){.kc .ws{gap:6px}.kc .ws-tube{height:clamp(69px,13.5dvh,101px)}}
  @media(orientation:landscape) and (min-width:560px){.kc .ws{max-width:700px}.ws-tubes{grid-template-columns:repeat(8,minmax(0,1fr))}.kc .ws-tube{height:clamp(65px,22dvh,116px)}}
  @media(prefers-reduced-motion:reduce){.ws-tube,.ws-tube.bad{transition:none;animation:none}}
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
      const verified = ctx.verified?.gameId === 'water-sort' ? ctx.verified : null;
      const actions = [];
      let hintsRecorded = 0;
      const record = action => { if(verified && actions.length <= verified.maxActions) actions.push(action); };
      let seed = verified?.seed ?? K.hash32('water:' + ctx.difficulty + ':1');

      const wrap = K.el('div', 'ws');
      const head = K.el('div', 'ws-head');
      const movesEl = K.el('span', '', 'Moves 0');
      const levelEl = K.el('span', '', 'Level 1');
      const title = K.el('div', 'ws-title');
      title.append(K.el('small', '', 'Night lab'), K.el('strong', '', 'Sort the spectrum'));
      const readout = K.el('div', 'ws-readout');
      readout.append(levelEl, movesEl);
      head.append(title, readout);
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
          button.setAttribute('aria-pressed', String(index === selected));
          const glass = K.el('span', 'ws-glass');
          glass.setAttribute('aria-hidden', 'true');
          tube.forEach((colour) => {
            const layer = K.el('span', 'ws-layer');
            layer.style.background = LIQUID[colour % LIQUID.length];
            glass.append(layer);
          });
          const tubeNumber = K.el('span', 'ws-index', String(index + 1).padStart(2, '0'));
          tubeNumber.setAttribute('aria-hidden', 'true');
          button.append(glass, tubeNumber);
          button.addEventListener('click', () => tap(index));
          area.append(button);
        });
        movesEl.textContent = 'Moves ' + moves;
        levelEl.textContent = 'Level ' + level;
        undoBtn.disabled = !undoStack.length || solved;
        hintBtn.disabled = solved || busy || Boolean(verified && hintsRecorded >= verified.maxHints);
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
        record([from,index]);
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
          ctx.finish({win:true,score,level,detail:'Solved level '+level+' in '+moves+' moves.',
            ...(verified && actions.length <= verified.maxActions ? {proof:{actions:actions.slice()}} : {})});
        }, 650);
      }

      function makeLevel(nextLevel, reuseSeed) {
        level = nextLevel;
        seed = reuseSeed ?? K.hash32('water:' + ctx.difficulty + ':' + level);
        const generated = R.generate(level, verified?.difficulty || ctx.difficulty, K.rng(seed));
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
        record('undo');
        const snapshot = undoStack.pop();
        tubes = snapshot.tubes; moves = snapshot.moves; hintsUsed = snapshot.hintsUsed;
        selected = -1;
        note.textContent = 'Move undone.';
        render();
        ctx.save();
      });

      hintBtn.addEventListener('click', () => {
        if (!active || solved || busy || verified && hintsRecorded >= verified.maxHints) return;
        const solution = R.solve(tubes, 4, 60000);
        if (!solution || !solution.length) { note.textContent = 'No hint available — try undoing or resetting.'; ctx.sfx.bad(); return; }
        const [from, to] = solution[0];
        record('hint');
        hintsRecorded++;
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
        record('reset');
        note.textContent = 'Level reset.';
      });

      const engine = {
        start() {
          if (verified) { makeLevel(verified.level,verified.seed); active=true; return; }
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
        reset() { makeLevel(level, seed); record('reset'); active = true; },
        nextLevel() { if (verified) return false; makeLevel(level + 1); active = true; return true; },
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
