/* Sudoku engine for the Kiro console. Rules live in rules.js. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, S = globalThis.KiroSudokuRules;
  if (!K || !S || !globalThis.KiroEngines) return;

  K.styles('sudoku', `
  .sd{display:flex;flex-direction:column;gap:8px;width:100%;max-width:420px;padding:9px}
  .sd-top{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:#c9c1e2}
  .sd-top button{min-height:34px;padding:5px 9px;font-size:11px}
  .sd-grid{display:grid;grid-template-columns:repeat(9,1fr);gap:1px;padding:3px;background:#5a4f80;border:2px solid #7a68ad;border-radius:9px;touch-action:manipulation}
  .sd-cell{position:relative;aspect-ratio:1;min-width:0;padding:0;border:0;border-radius:2px;background:#17132a;color:#f3efff;font:600 clamp(13px,4.4vw,21px)/1 system-ui,sans-serif;display:grid;place-items:center;cursor:pointer}
  .sd-cell:nth-child(9n+4),.sd-cell:nth-child(9n+7){border-left:1px solid #7a68ad}
  .sd-cell:nth-child(n+28):nth-child(-n+36),.sd-cell:nth-child(n+55):nth-child(-n+63){border-top:1px solid #7a68ad}
  .sd-cell.given{color:#cfd8ff;background:#1e1938}
  .sd-cell.peer{background:#241d45}
  .sd-cell.same{background:#2e2458}
  .sd-cell.sel{background:#43306f;box-shadow:0 0 0 2px #b89dff inset}
  .sd-cell.bad{color:#ff8da8;background:#3a1b30}
  .sd-cell.hinted{color:#9ff0c8}
  .sd-cell .sd-val{pointer-events:none}
  .sd-notes{position:absolute;inset:1px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);pointer-events:none;color:#a89bd0;font-size:clamp(6px,1.8vw,9px);line-height:1}
  .sd-notes span{display:grid;place-items:center}
  .sd-pad{display:grid;grid-template-columns:repeat(9,1fr);gap:4px}
  .sd-pad button{min-height:44px;padding:2px;font-size:clamp(16px,5vw,21px);border-radius:7px;background:#221b3c}
  .sd-actions{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
  .sd-actions button{min-height:42px;padding:5px 3px;font-size:11px;border-radius:8px;background:#1c1730}
  .sd-actions button[aria-pressed=true]{border-color:#b89dff;color:#d8c8ff;background:#2c2350}
  .sd-bad{color:#ff9ab0}
  `);

  const BASE = { easy: 120, medium: 220, hard: 340, expert: 500 };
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
      let level = 1;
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
      const tally = K.el('span', '', 'Mistakes 0 · Hints 0');
      top.append(dailyBtn, tally);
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
      actions.append(noteBtn, eraseBtn, undoBtn, hintBtn);
      wrap.append(top, grid, pad, actions);
      ctx.root.append(wrap);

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
        const base = BASE[difficulty] || 220;
        const final = Math.max(25, base - mistakes * 8 - hints * 18 - Math.floor(elapsed / 10));
        render();
        ctx.finish({
          win: true,
          score: final,
          level,
          detail: 'Solved in ' + K.formatTime(elapsed) + ' with ' + mistakes + ' mistake' + (mistakes === 1 ? '' : 's') + ' and ' + hints + ' hint' + (hints === 1 ? '' : 's') + '.'
        });
        return true;
      }

      function finish(win, detail) {
        if (done) return;
        done = true; active = false; clearInterval(interval);
        ctx.finish({ win, score: win ? Math.max(25, (BASE[difficulty] || 220) - mistakes * 8 - hints * 18 - Math.floor(elapsed / 10)) : filledCount() * 2, level, detail });
      }

      function erase() {
        if (!active || done || selected < 0 || givens[selected]) return;
        if (!values[selected] && !notes[selected].length) return;
        snapshot();
        values[selected] = 0;
        notes[selected] = [];
        ctx.setScore(filledCount() * 3);
        persistSoon(); render();
      }

      function undo() {
        const last = undoStack.pop();
        if (!last) { ctx.setStatus('Nothing to undo.', 1200); return; }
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
        if (done) return;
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
          if (validateSaved(ctx.saved)) hydrate(ctx.saved);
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
        reset() { daily = false; level = 1; generateFresh(); active = true; interval = setInterval(tick, 1000); },
        nextLevel() {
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
          document.removeEventListener('keydown', key);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
