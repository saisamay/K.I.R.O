/* Sudoku engine for the Kiro console. Rules live in rules.js. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, S = globalThis.KiroSudokuRules;
  if (!K || !S || !globalThis.KiroEngines) return;

  K.styles('sudoku', `
  .kc .sd{--sd-board:min(100%,410px);display:grid;align-self:stretch;min-height:max-content;grid-auto-rows:max-content;justify-items:center;gap:8px;align-content:start;width:100%;min-width:0;max-width:510px;padding:clamp(7px,2vw,13px);border-radius:12px;background:linear-gradient(160deg,#242a31,#15191e 28%);color:#e7eff8}
  .sd-top{display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%;min-width:0}
  .sd-title{margin:0;font-size:clamp(14px,4.4vw,20px);font-weight:850;letter-spacing:.06em;line-height:1;text-transform:uppercase}
  .sd-top button{min-width:0;min-height:44px;padding:4px 7px;font-size:11px;border-color:#52729c;border-radius:8px;background:#202b39;color:#dceeff}
  .sd-top button[aria-pressed=true]{background:#1d4e79;border-color:#71c1ff}
  .sd-meter{display:grid;gap:3px;width:100%;color:#c1d0e0;font-size:10.5px;font-weight:750;font-variant-numeric:tabular-nums}
  .sd-meter-row{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}
  .sd-meter progress{width:100%;height:5px;display:block;accent-color:#58aef7;overflow:hidden;border:0;border-radius:8px;background:#344356}
  .sd-meter progress::-webkit-progress-bar{background:#35414d;border-radius:8px}
  .sd-meter progress::-webkit-progress-value{background:#57afff;border-radius:8px}
  .sd-grid{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));grid-auto-rows:1fr;aspect-ratio:1;width:var(--sd-board);border:1px solid #708197;border-radius:9px;overflow:hidden;background:#171c21;touch-action:manipulation}
  .kc .sd .sd-cell{position:relative;min-width:0;min-height:0;width:100%;height:100%;aspect-ratio:1;padding:0;border:0;border-bottom:1px solid #333e4a;border-right:1px solid #333e4a;border-radius:0;background:#1c2229;color:#6abdff;font:650 clamp(13px,4.7vw,23px)/1 system-ui,sans-serif;display:grid;place-items:center;cursor:pointer}
  .kc .sd .sd-cell:nth-child(9n+3),.kc .sd .sd-cell:nth-child(9n+6){border-right-color:#8192a7}
  .kc .sd .sd-cell:nth-child(n+19):nth-child(-n+27),.kc .sd .sd-cell:nth-child(n+46):nth-child(-n+54){border-bottom-color:#8192a7}
  .kc .sd .sd-cell.given{color:#d4dce5;background:#20262d}
  .kc .sd .sd-cell.peer{background:#273441}
  .kc .sd .sd-cell.same{background:#314957}
  .kc .sd .sd-cell.sel{background:#224d72;box-shadow:0 0 0 2px #82c6ff inset}
  .kc .sd .sd-cell.bad{color:#ff9eac;background:#442934}
  .kc .sd .sd-cell.hinted{color:#a2f0ce}
  .sd-cell .sd-val{pointer-events:none}
  .sd-notes{position:absolute;inset:1px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));pointer-events:none;color:#a8b9cc;font-size:clamp(6px,1.8vw,9px);line-height:1}
  .sd-notes span{display:grid;place-items:center}
  .sd-pad,.sd-actions{width:100%;display:grid;gap:4px}
  .sd-pad{grid-template-columns:repeat(9,minmax(0,1fr))}
  .kc .sd-pad button,.kc .sd-actions button{min-width:0;min-height:44px;padding:2px;border:1px solid #40516a;border-radius:7px;background:#242f3d;color:#83c9ff}
  .kc .sd-pad button{font:bold clamp(16px,5vw,22px)/1 system-ui,sans-serif}
  .sd-actions{grid-template-columns:repeat(4,minmax(0,1fr))}
  .kc .sd-actions button{font-size:11px;color:#d5e6f7}
  .kc .sd-actions button[aria-pressed=true]{border-color:#83c9ff;background:#254665;color:#e6f3ff}
  .sd-bad{color:#ff9ab0}
  @media(max-width:340px){.sd-pad{grid-template-columns:repeat(5,minmax(0,1fr))}}
  @media(max-height:690px) and (orientation:portrait){.kc .sd{--sd-board:min(100%,max(226px,calc(100dvh - 316px)));gap:5px}}
  @media(orientation:landscape) and (min-width:540px){
   .kc .sd{--sd-board:100%;grid-template-columns:minmax(182px,min(var(--sd-fit,53dvh),330px)) minmax(0,1fr);grid-template-rows:repeat(4,max-content);align-items:start;max-width:690px;padding:6px}
   .sd-grid{grid-row:1 / span 4;grid-column:1}.sd-top,.sd-meter,.sd-pad,.sd-actions{grid-column:2}
   .sd-pad{grid-template-columns:repeat(9,minmax(0,1fr))}
   .sd-actions{align-self:start}
   .kc .sd .sd-cell{font-size:clamp(12px,4.3dvh,21px)}
  }
  `);

  const LIMIT = { easy: 0, medium: 0, hard: 0, expert: 3 };

  globalThis.KiroEngines.register('sudoku', {
    title: 'Sudoku',
    howTo: 'Tap a cell, then a number. Row, column and box must each contain 1–9 once. Notes mark candidates. Hints reveal a correct value. Expert ends after three mistakes.',
    difficulties: [
      { id: 'easy', label: 'Easy · 44 givens' },
      { id: 'medium', label: 'Medium · 35 givens' },
      { id: 'hard', label: 'Hard · 30 givens' },
      { id: 'expert', label: 'Expert · 26 givens' }
    ],
    create(ctx) {
      const verified = ctx.verified;
      let evidence = [];
      function recordAction(action) {
        if (!verified) return;
        if (evidence.length <= verified.maxActions) evidence.push(action);
      }
      let level = verified?.level || 1;
      let difficulty = ctx.difficulty;
      let puzzle = null, solution = null, givens = null;
      let values = new Int8Array(81);
      let notes = Array.from({ length: 81 }, () => []);
      let mistakes = 0, hints = 0, elapsed = 0, selected = 50;
      let notesMode = false, daily = false, done = false, undoStack = [];
      let interval = 0, active = false, destroyed = false;
      let cells = [], notesNodes = [];

      const wrap = K.el('div', 'sd');
      const top = K.el('div', 'sd-top');
      const dailyBtn = K.button('Daily challenge', '');
      dailyBtn.hidden = Boolean(verified);
      const tally = K.el('span', '', 'Mistakes 0 · Hints 0');
      top.append(K.el('h3', 'sd-title', 'Number club'), dailyBtn);
      const meter = K.el('div', 'sd-meter');
      const meterRow = K.el('div', 'sd-meter-row');
      const filled = K.el('span', '', 'Solved 0 / 0');
      const progress = K.el('progress');
      progress.setAttribute('aria-label', 'Sudoku progress');
      meterRow.append(filled, tally);
      meter.append(meterRow, progress);
      const grid = K.el('div', 'sd-grid');
      grid.setAttribute('role', 'grid');
      grid.setAttribute('aria-label', 'Sudoku board');
      const pad = K.el('div', 'sd-pad');
      const actions = K.el('div', 'sd-actions');
      const noteBtn = K.button('Notes', '');
      const eraseBtn = K.button('Erase', '');
      const undoBtn = K.button('Undo', '');
      const hintBtn = K.button('Hint', '');
      noteBtn.setAttribute('aria-pressed', 'false');
      actions.append(undoBtn, eraseBtn, noteBtn, hintBtn);
      wrap.append(top, meter, grid, actions, pad);
      ctx.root.append(wrap);
      const fitStage = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        const height = ctx.root.clientHeight;
        if (height) wrap.style.setProperty('--sd-fit', Math.max(182, height - 14) + 'px');
      }) : null;
      if (fitStage) fitStage.observe(ctx.root);

      for (let i = 0; i < 81; i++) {
        const cell = K.button('', 'sd-cell');
        cell.dataset.index = String(i);
        cell.setAttribute('role', 'gridcell');
        const value = K.el('span', 'sd-val', '');
        const mini = K.el('div', 'sd-notes');
        for (let n = 0; n < 9; n++) mini.append(K.el('span', '', ''));
        cell.append(value, mini);
        cells.push(cell); notesNodes.push(mini);
        grid.append(cell);
      }
      for (let n = 1; n <= 9; n++) {
        const key = K.button(String(n), '');
        key.dataset.number = String(n);
        key.addEventListener('click', () => input(n));
        pad.append(key);
      }

      function validateSaved(saved) {
        if (!saved || !saved.puzzle) return false;
        const p = saved.puzzle;
        return Array.isArray(p.givens) && p.givens.length === 81 &&
          Array.isArray(p.solution) && p.solution.length === 81 &&
          Array.isArray(saved.values) && saved.values.length === 81 &&
          Array.isArray(saved.notes) && saved.notes.length === 81 &&
          S.countSolutions(p.givens, 2).count === 1;
      }

      function hydrate(saved) {
        puzzle = saved.puzzle.givens.slice();
        solution = saved.puzzle.solution.slice();
        difficulty = saved.puzzle.difficulty || difficulty;
        givens = puzzle.map((v) => v !== 0);
        values = Int8Array.from(saved.values);
        for (let i = 0; i < 81; i++) if (givens[i]) values[i] = puzzle[i];
        notes = saved.notes.map((list) => Array.isArray(list) ? list.filter((n) => n >= 1 && n <= 9) : []);
        while (notes.length < 81) notes.push([]);
        mistakes = Number(saved.mistakes) || 0;
        hints = Number(saved.hints) || 0;
        elapsed = Number(saved.elapsed) || 0;
        selected = Number.isInteger(saved.selected) ? saved.selected : 50;
        notesMode = Boolean(saved.notesMode);
        daily = Boolean(saved.daily);
        level = Math.max(1, Number(saved.level) || 1);
        undoStack = [];
        done = false;
      }

      function seedFor() {
        if (verified) return K.rng(verified.seed);
        if (daily) return K.rng(K.dailySeed('sudoku') + S.TARGET[difficulty]);
        return Math.random;
      }

      function generateFresh() {
        ctx.setStatus(daily ? 'Building today’s shared puzzle…' : 'Building a unique-solution puzzle…');
        const generated = S.generate(difficulty, seedFor());
        puzzle = generated.givens.slice();
        solution = generated.solution.slice();
        givens = puzzle.map((v) => v !== 0);
        values = Int8Array.from(puzzle);
        notes = Array.from({ length: 81 }, () => []);
        mistakes = 0; hints = 0; elapsed = 0; selected = 50;
        notesMode = false; done = false; undoStack = [];
        ctx.setScore(0);
        ctx.setTimer(0);
        ctx.setLevel(level);
        render();
        ctx.setStatus(daily ? 'Daily puzzle · ' + K.todayKey() + ' · every player gets this board.' : 'Choose a cell and enter a number.', 2600);
      }

      function noteDigit(index, n) {
        const list = notes[index];
        const at = list.indexOf(n);
        if (at >= 0) list.splice(at, 1); else { list.push(n); list.sort(); }
      }

      function snapshot() {
        undoStack.push({
          values: Array.from(values),
          notes: notes.map((list) => list.slice()),
          mistakes, hints, selected
        });
        if (undoStack.length > 120) undoStack.shift();
      }

      function removePeerNotes(index, value) {
        const r = S.rowOf(index), c = S.colOf(index), b = S.boxOf(index);
        for (let i = 0; i < 81; i++) {
          if (i === index) continue;
          if (S.rowOf(i) === r || S.colOf(i) === c || S.boxOf(i) === b) {
            const at = notes[i].indexOf(value);
            if (at >= 0) notes[i].splice(at, 1);
          }
        }
      }

      function input(n) {
        if (!active || done) return;
        if (selected < 0 || selected > 80) return;
        if (givens[selected]) { ctx.setStatus('That digit is part of the puzzle.', 1400); return; }
        snapshot();
        recordAction([notesMode ? 'note' : 'digit', selected, n]);
        if (notesMode) {
          if (!values[selected]) noteDigit(selected, n);
        } else {
          values[selected] = n;
          notes[selected] = [];
          if (n !== solution[selected]) {
            mistakes++;
            ctx.sfx.bad(); K.haptic(18);
            if (LIMIT[difficulty] && mistakes >= LIMIT[difficulty]) {
              finish(false, 'Three mistakes ended this expert run.');
              return;
            }
            ctx.setStatus('Not the right digit there. Mistakes: ' + mistakes, 1800);
          } else {
            removePeerNotes(selected, n);
            ctx.sfx.click();
            ctx.setScore(filledCount() * 3);
            ctx.setStatus('');
            if (checkComplete()) return;
          }
        }
        ctx.setScore(filledCount() * 3);
        persistSoon();
        render();
        tally.textContent = 'Mistakes ' + mistakes + ' · Hints ' + hints;
      }

      function filledCount() {
        let count = 0;
        for (let i = 0; i < 81; i++) if (values[i] && !givens[i]) count++;
        return count;
      }

      function checkComplete() {
        for (let i = 0; i < 81; i++) if (values[i] !== solution[i]) return false;
        done = true;
        active = false;
        clearInterval(interval);
        const final = S.scoreForWin(difficulty, mistakes, hints, elapsed);
        render();
        ctx.finish({
          win: true,
          score: final,
          ...(verified && evidence.length <= verified.maxActions ? {proof:{actions:evidence.slice()}} : {}),
          level,
          detail: 'Solved in ' + K.formatTime(elapsed) + ' with ' + mistakes + ' mistake' + (mistakes === 1 ? '' : 's') + ' and ' + hints + ' hint' + (hints === 1 ? '' : 's') + '.'
        });
        return true;
      }

      function finish(win, detail) {
        if (done) return;
        done = true; active = false; clearInterval(interval);
        ctx.finish({ win, score: win ? S.scoreForWin(difficulty, mistakes, hints, elapsed) : filledCount() * 2, level, detail });
      }

      function erase() {
        if (!active || done || selected < 0 || givens[selected]) return;
        if (!values[selected] && !notes[selected].length) return;
        snapshot();
        recordAction(['erase', selected]);
        values[selected] = 0;
        notes[selected] = [];
        ctx.setScore(filledCount() * 3);
        persistSoon(); render();
      }

      function undo() {
        const last = undoStack.pop();
        if (!last) { ctx.setStatus('Nothing to undo.', 1200); return; }
        recordAction('undo');
        values = Int8Array.from(last.values);
        notes = last.notes.map((list) => list.slice());
        mistakes = last.mistakes; hints = last.hints; selected = last.selected;
        ctx.setScore(filledCount() * 3);
        persistSoon(); render();
        tally.textContent = 'Mistakes ' + mistakes + ' · Hints ' + hints;
      }

      function hint() {
        if (!active || done) return;
        const candidates = [];
        for (let i = 0; i < 81; i++) if (!givens[i] && values[i] !== solution[i]) candidates.push(i);
        if (!candidates.length) return;
        snapshot();
        const index = candidates[Math.floor(Math.random() * candidates.length)];
        recordAction(['hint', index]);
        values[index] = solution[index];
        notes[index] = [];
        hints++;
        removePeerNotes(index, solution[index]);
        ctx.sfx.good();
        ctx.setScore(filledCount() * 3);
        tally.textContent = 'Mistakes ' + mistakes + ' · Hints ' + hints;
        render();
        if (!checkComplete()) { ctx.setStatus('Hint placed. Score reduced slightly.', 1800); persistSoon(); }
      }

      let saveTimer = 0;
      function persistSoon() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { if (!destroyed) ctx.save(); }, 600);
      }

      function select(index) {
        if (index < 0 || index > 80) return;
        selected = index;
        render();
      }

      function render() {
        if (givens && solution) {
          const total = givens.reduce((n, given) => n + (given ? 0 : 1), 0);
          const correct = givens.reduce((n, given, i) => n + (!given && values[i] === solution[i] ? 1 : 0), 0);
          progress.setAttribute('max', String(Math.max(1, total)));
          progress.setAttribute('value', String(correct));
          filled.textContent = 'Solved ' + correct + ' / ' + total;
        }
        if (!puzzle) return;
        const selRow = S.rowOf(selected), selCol = S.colOf(selected), selBox = S.boxOf(selected);
        const selValue = values[selected];
        for (let i = 0; i < 81; i++) {
          const cell = cells[i];
          const value = values[i];
          cell.classList.toggle('given', Boolean(givens[i]));
          cell.classList.toggle('sel', i === selected);
          cell.classList.toggle('peer', i !== selected && (S.rowOf(i) === selRow || S.colOf(i) === selCol || S.boxOf(i) === selBox));
          cell.classList.toggle('same', Boolean(selValue) && value === selValue && i !== selected);
          cell.classList.toggle('bad', Boolean(value) && value !== solution[i]);
          cell.querySelector('.sd-val').textContent = value ? String(value) : '';
          const mini = notesNodes[i];
          mini.hidden = Boolean(value);
          for (let n = 1; n <= 9; n++) mini.children[n - 1].textContent = !value && notes[i].includes(n) ? String(n) : '';
          cell.setAttribute('aria-label', 'Row ' + (S.rowOf(i) + 1) + ' column ' + (S.colOf(i) + 1) + (value ? ', ' + value : ', empty') + (givens[i] ? ', given' : ''));
        }
        noteBtn.setAttribute('aria-pressed', String(notesMode));
        noteBtn.classList.toggle('kc-primary', notesMode);
        ctx.setScore(filledCount() * 3);
      }

      cells.forEach((cell, index) => cell.addEventListener('click', () => select(index)));
      noteBtn.addEventListener('click', () => { notesMode = !notesMode; render(); });
      eraseBtn.addEventListener('click', erase);
      undoBtn.addEventListener('click', undo);
      hintBtn.addEventListener('click', hint);
      dailyBtn.addEventListener('click', () => {
        if (done || verified) return;
        daily = !daily;
        level = 1;
        generateFresh();
        dailyBtn.setAttribute('aria-pressed', String(daily));
        dailyBtn.classList.toggle('kc-primary', daily);
      });

      const key = (event) => {
        if (!active || done) return;
        if (/^[1-9]$/.test(event.key)) { event.preventDefault(); input(Number(event.key)); }
        else if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') { event.preventDefault(); erase(); }
        else if (event.key.toLowerCase() === 'n') { notesMode = !notesMode; render(); }
        else if (event.key.toLowerCase() === 'h') hint();
        else if (event.key.toLowerCase() === 'z') undo();
        else if (event.key === 'ArrowLeft') select(selected % 9 === 0 ? selected : selected - 1);
        else if (event.key === 'ArrowRight') select(selected % 9 === 8 ? selected : selected + 1);
        else if (event.key === 'ArrowUp') select(selected < 9 ? selected : selected - 9);
        else if (event.key === 'ArrowDown') select(selected > 71 ? selected : selected + 9);
      };
      document.addEventListener('keydown', key);

      function tick() {
        if (!active || done) return;
        elapsed++;
        ctx.setTimer(elapsed);
        if (elapsed % 15 === 0) ctx.save();
      }

      const engine = {
        start() {
          if (!verified && validateSaved(ctx.saved)) hydrate(ctx.saved);
          else if (!puzzle) { puzzle = null; generateFresh(); }
          active = true;
          done = false;
          interval = setInterval(tick, 1000);
          ctx.setLevel(level);
          ctx.setTimer(elapsed);
          ctx.setScore(filledCount() * 3);
          tally.textContent = 'Mistakes ' + mistakes + ' · Hints ' + hints;
          dailyBtn.setAttribute('aria-pressed', String(daily));
          dailyBtn.classList.toggle('kc-primary', daily);
          render();
          if (!ctx.saved) ctx.setStatus('Choose a cell and enter a number.', 2400);
        },
        pause() { active = false; clearInterval(interval); ctx.save(); },
        resume() { if (destroyed) return; active = true; clearInterval(interval); interval = setInterval(tick, 1000); },
        reset() { if (verified) return; daily = false; level = 1; generateFresh(); active = true; interval = setInterval(tick, 1000); },
        nextLevel() {
          if (verified) return false;
          level++;
          daily = false;
          ctx.setLevel(level);
          ctx.setTimer(0);
          generateFresh();
          active = true;
          clearInterval(interval);
          interval = setInterval(tick, 1000);
          return true;
        },
        serialize() {
          return {
            puzzle: { givens: Array.from(puzzle || []), solution: Array.from(solution || []), difficulty },
            values: Array.from(values),
            notes: notes.map((list) => list.slice()),
            mistakes, hints, elapsed, selected, notesMode, daily, level, done
          };
        },
        destroy() {
          destroyed = true;
          active = false;
          clearInterval(interval);
          clearTimeout(saveTimer);
          if (fitStage) fitStage.disconnect();
          document.removeEventListener('keydown', key);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
