/* Block Puzzle engine: drag or tap placement, line clears, combos and saved board. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroBlockPuzzleRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const COLORS = ['#ff8a5c', '#8fb8f5', '#8fe3c0', '#d59cf0', '#f7d06b', '#ff9fc0'];

  K.styles('block-puzzle', `
  .bp{display:flex;flex-direction:column;gap:8px;width:100%;max-width:410px;padding:9px;align-items:center}
  .bp-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#c9dce8}
  .bp-head b{color:#9fe3ff}
  .bp-board{display:grid;grid-template-columns:repeat(8,1fr);gap:3px;width:100%;max-width:345px;aspect-ratio:1;padding:7px;border-radius:12px;background:#14222b;border:1px solid #2f4a5a;touch-action:none;user-select:none;-webkit-user-select:none}
  .bp-cell{position:relative;border-radius:5px;background:#1d3140;border:1px solid #274152;transition:background .12s}
  .bp-cell.filled{border-color:#ffffff22;box-shadow:0 1px 0 #ffffff30 inset,0 -2px 0 #00000033 inset}
  .bp-cell.c1{background:#ff8a5c}.bp-cell.c2{background:#8fb8f5}.bp-cell.c3{background:#8fe3c0}
  .bp-cell.c4{background:#d59cf0}.bp-cell.c5{background:#f7d06b}.bp-cell.c6{background:#ff9fc0}
  .bp-cell.hint{outline:2px solid #9fe3ff;outline-offset:-2px}
  .bp-cell.bad{outline:2px solid #ff7b93;outline-offset:-2px}
  .bp-cell.flash{animation:bp-flash .32s ease-out}
  @keyframes bp-flash{0%{background:#fff;box-shadow:0 0 14px #fff}100%{box-shadow:none}}
  .bp-tray{display:flex;gap:8px;justify-content:center;align-items:center;min-height:88px;width:100%;flex-wrap:wrap}
  .bp-piece{position:relative;padding:5px;border-radius:9px;border:1px solid #315065;background:#16242f;min-width:64px;min-height:64px;display:grid;place-items:center;cursor:grab;touch-action:none}
  .bp-piece.sel{border-color:#9fe3ff;box-shadow:0 0 0 2px #9fe3ff55 inset}
  .bp-piece.used{opacity:.2;pointer-events:none;border-style:dashed;background:transparent}
  .bp-mini{display:grid;gap:2px}
  .bp-mini i{width:13px;height:13px;border-radius:3px;background:transparent}
  .bp-mini i.on{background:var(--piece,#8fb8f5);box-shadow:0 1px 0 #ffffff30 inset}
  .bp-ghost{position:fixed;z-index:90;pointer-events:none;opacity:.82;transform:translate(-50%,-50%);filter:drop-shadow(0 6px 12px #000a)}
  .bp-msg{font-size:11.5px;color:#bcd6e4;min-height:1.3em;text-align:center}
  .bp-tools{display:flex;gap:6px;width:100%}
  .bp-tools button{flex:1;min-height:38px;font-size:11px}
  `);

  globalThis.KiroEngines.register('block-puzzle', {
    title: 'Block Puzzle',
    howTo: 'Drag a piece onto the grid, or tap a piece then tap a cell. Complete full rows or columns to clear them and build combos. The run ends when no tray piece fits.',
    difficulties: [{ id: 'normal', label: 'Classic 8×8' }],
    create(ctx) {
      let board = R.empty();
      let tray = R.newTray(Math.random);
      let selected = -1;
      let score = 0, combo = 0, totalLines = 0, level = 1;
      let over = false, active = false, destroyed = false, busy = false;
      let drag = null;
      let suppressClick = 0;
      const offs = [];

      const wrap = K.el('div', 'bp');
      const head = K.el('div', 'bp-head');
      const comboEl = K.el('span', '', 'Combo ×1');
      const linesEl = K.el('span', '', 'Lines 0');
      head.append(comboEl, linesEl);
      const boardEl = K.el('div', 'bp-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', 'Block puzzle board');
      const cells = [];
      for (let i = 0; i < 64; i++) {
        const cell = K.el('div', 'bp-cell');
        cell.dataset.index = String(i);
        cell.addEventListener('click', () => { if (selected >= 0) attempt(selected, Math.floor(i / 8), i % 8); });
        cells.push(cell); boardEl.append(cell);
      }
      const trayEl = K.el('div', 'bp-tray');
      const msg = K.el('p', 'bp-msg', 'Drag a piece onto the board.');
      const tools = K.el('div', 'bp-tools');
      const clearSel = K.button('Clear selection', '');
      tools.append(clearSel);
      wrap.append(head, boardEl, trayEl, msg, tools);
      ctx.root.append(wrap);

      function maxBounds(shape) {
        let rows = 0, cols = 0;
        shape.cells.forEach(([r, c]) => { rows = Math.max(rows, r + 1); cols = Math.max(cols, c + 1); });
        return { rows, cols };
      }

      function mini(shape, color) {
        const grid = K.el('div', 'bp-mini');
        const bounds = maxBounds(shape);
        grid.style.gridTemplateColumns = 'repeat(' + bounds.cols + ',1fr)';
        grid.style.setProperty('--piece', COLORS[color % COLORS.length]);
        const filled = new Set(shape.cells.map(([r, c]) => r + ':' + c));
        for (let r = 0; r < bounds.rows; r++) for (let c = 0; c < bounds.cols; c++) {
          const cell = K.el('i', filled.has(r + ':' + c) ? 'on' : '');
          grid.append(cell);
        }
        return grid;
      }

      function renderTray() {
        trayEl.replaceChildren();
        tray.forEach((shape, index) => {
          const btn = K.el('div', 'bp-piece' + (selected === index ? ' sel' : '') + (shape ? '' : ' used'));
          btn.dataset.tray = String(index);
          if (!shape) { btn.append(K.el('span', '', '·')); trayEl.append(btn); return; }
          const color = (index + trayFilter()) % COLORS.length;
          btn.append(mini(shape, color));
          btn.addEventListener('pointerdown', (event) => startDrag(event, index));
          btn.addEventListener('click', () => {
            if (busy || over || Date.now() < suppressClick) return;
            selected = selected === index ? -1 : index;
            renderTray();
            if (selected >= 0) msg.textContent = 'Tap a board cell to place the piece.';
          });
          trayEl.append(btn);
        });
      }

      function trayFilter() { return totalLines % COLORS.length; }

      function renderBoard(cleared) {
        cells.forEach((cell, index) => {
          const value = board[index];
          cell.className = 'bp-cell' + (value ? ' filled c' + (value || 1) : '') + (cleared && cleared.has(index) ? ' flash' : '');
          cell.setAttribute('aria-label', value ? 'Filled cell' : 'Empty cell');
        });
        comboEl.textContent = 'Combo ×' + (1 + Math.min(4, combo));
        linesEl.textContent = 'Lines ' + totalLines;
        ctx.setScore(score);
        ctx.setLevel(level);
      }

      function refillTray() {
        if (tray.every((shape) => !shape)) {
          tray = R.newTray(Math.random);
          combo = 0;
          selected = -1;
        }
      }

      function attempt(index, row, col) {
        if (busy || over || !active) return;
        const shape = tray[index];
        if (!shape) return;
        if (!R.canPlace(board, shape, row, col)) {
          msg.textContent = 'That piece does not fit there.';
          cells.forEach((cell) => cell.classList.remove('bad'));
          shape.cells.forEach(([dr, dc]) => {
            const r = row + dr, c = col + dc;
            if (r >= 0 && r < 8 && c >= 0 && c < 8) cells[r * 8 + c].classList.add('bad');
          });
          setTimeout(() => cells.forEach((cell) => cell.classList.remove('bad')), 380);
          ctx.sfx.bad();
          return;
        }
        busy = true;
        selected = -1;
        const color = 1 + ((index + trayFilter()) % COLORS.length);
        const result = R.place(board, shape, row, col, color);
        const cleared = new Set();
        result.clearedRows.forEach((r) => { for (let c = 0; c < 8; c++) cleared.add(r * 8 + c); });
        result.clearedCols.forEach((c) => { for (let r = 0; r < 8; r++) cleared.add(r * 8 + c); });
        board = result.board;
        tray[index] = null;
        const lines = result.lines || 0;
        if (lines) {
          combo++;
          totalLines += lines;
          score += result.gained * (1 + Math.min(4, combo - 1));
          ctx.sfx.good(); K.haptic(16);
          msg.textContent = lines + ' line' + (lines === 1 ? '' : 's') + ' cleared · combo ×' + (1 + Math.min(4, combo));
          level = 1 + Math.floor(totalLines / 10);
        } else {
          combo = 0;
          score += result.gained;
          ctx.sfx.click();
          msg.textContent = 'Piece placed. ' + shape.cells.length + ' cells covered.';
        }
        renderBoard(cleared);
        renderTray();
        setTimeout(() => {
          if (destroyed) return;
          busy = false;
          renderBoard();
          refillTray();
          renderTray();
          ctx.save();
          if (!R.hasAnyMove(board, tray.filter(Boolean))) {
            over = true; active = false;
            msg.textContent = 'No piece fits. Final score ' + score + '.';
            ctx.finish({ win: false, score, level, detail: 'No remaining piece fits. Cleared ' + totalLines + ' lines.' });
          }
        }, lines ? 340 : 90);
      }

      function startDrag(event, index) {
        if (busy || over || !active) return;
        event.preventDefault();
        suppressClick = Date.now() + 420;
        selected = index;
        renderTray();
        const shape = tray[index];
        if (!shape) return;
        const ghost = K.el('div', 'bp-ghost');
        ghost.append(mini(shape, (index + trayFilter()) % COLORS.length));
        document.body.append(ghost);
        drag = { index, ghost, pointerId: event.pointerId };
        moveGhost(event.clientX, event.clientY);
        msg.textContent = 'Release over a valid cell.';
      }

      function moveGhost(x, y) {
        if (!drag) return;
        drag.ghost.style.left = x + 'px';
        drag.ghost.style.top = y + 'px';
        const target = document.elementFromPoint(x, y);
        const cell = target && target.closest('.bp-cell');
        cells.forEach((entry) => entry.classList.remove('hint'));
        if (cell) cell.classList.add('hint');
      }

      const move = (event) => {
        if (!drag) return;
        event.preventDefault();
        moveGhost(event.clientX, event.clientY);
      };
      const up = (event) => {
        if (!drag) return;
        const { index, ghost } = drag;
        drag = null;
        ghost.remove();
        cells.forEach((entry) => entry.classList.remove('hint'));
        const target = document.elementFromPoint(event.clientX, event.clientY);
        const cell = target && target.closest('.bp-cell');
        if (cell) attempt(index, Math.floor(Number(cell.dataset.index) / 8), Number(cell.dataset.index) % 8);
        else renderTray();
      };
      offs.push(K.listen(window, 'pointermove', move, { passive: false }));
      offs.push(K.listen(window, 'pointerup', up));
      offs.push(K.listen(window, 'pointercancel', () => { if (drag) { drag.ghost.remove(); drag = null; } }));

      clearSel.addEventListener('click', () => { selected = -1; renderTray(); msg.textContent = 'Selection cleared.'; });

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 64) {
            board = saved.board.map((v) => Number.isFinite(v) && v > 0 ? Math.min(6, Math.max(1, Math.floor(v))) : 0);
            tray = Array.isArray(saved.tray) ? saved.tray.map((id) => {
              if (!id) return null;
              return R.SHAPES.find((shape) => shape.id === id) || null;
            }) : R.newTray(Math.random);
            while (tray.length < 3) tray.push(null);
            score = Math.max(0, Number(saved.score) || 0);
            combo = Number(saved.combo) || 0;
            totalLines = Number(saved.totalLines) || 0;
            level = Math.max(1, Number(saved.level) || 1);
            over = Boolean(saved.over);
          } else {
            board = R.empty(); tray = R.newTray(Math.random); score = 0; combo = 0; totalLines = 0; level = 1; over = false;
          }
          if (over) { board = R.empty(); tray = R.newTray(Math.random); score = 0; combo = 0; totalLines = 0; level = 1; over = false; }
          active = true;
          renderBoard(); renderTray();
          ctx.setScore(score); ctx.setLevel(level);
          ctx.setStatus('Drag a piece onto the board. Full rows or columns clear.', 2400);
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { board = R.empty(); tray = R.newTray(Math.random); score = 0; combo = 0; totalLines = 0; level = 1; over = false; busy = false; selected = -1; active = true; renderBoard(); renderTray(); },
        serialize() {
          return { board: board.slice(), tray: tray.map((shape) => shape ? shape.id : null), score, combo, totalLines, level, over };
        },
        destroy() {
          destroyed = true; active = false;
          if (drag) { drag.ghost.remove(); drag = null; }
          offs.forEach((off) => off());
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
