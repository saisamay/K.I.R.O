/* Block Puzzle engine: drag or tap placement, line clears, combos and saved board. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroBlockPuzzleRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const COLORS = ['#eab268', '#91b8a9', '#b6c77f', '#bd9daa', '#edcd86', '#d89675'];

  K.styles('block-puzzle', `
  .bp{box-sizing:border-box;display:grid;width:min(100%,430px);margin:auto;justify-items:center;gap:clamp(5px,1.3svh,12px);padding:clamp(7px,1.8vw,13px);color:#fff3d9;border:1px solid #d89a5b42;border-radius:17px;background:radial-gradient(ellipse at 20% 5%,#ad6c3f45,transparent 68%),repeating-linear-gradient(172deg,#fbb37008 0px,#ffb97600 2px 8px,#2d13091a 10px 12px),linear-gradient(150deg,#53321f,#2a1b18 80%);box-shadow:0 8px 24px #1a0d0870}
  .bp button:focus-visible{outline:2px solid #fff6d5;outline-offset:2px;z-index:2}
  .bp-tools{display:flex;gap:6px;width:100%}
  .bp-tools button{box-sizing:border-box;min-width:0;min-height:44px;flex:1;padding:5px 8px;border:1px solid #eabb7d59;border-radius:9px;background:linear-gradient(#805134,#4d2b20);color:#fff1d4;font:700 12px/1.2 system-ui,sans-serif;box-shadow:inset 0 1px #ffc78d55,0 2px 3px #150c0b9c;touch-action:manipulation}
  .bp-tools button:active{color:#29170b;background:linear-gradient(#ffdc9c,#d09353);border-color:#ffdc9c;box-shadow:inset 0 1px #fff2cc}

  .bp{grid-template-areas:"head" "board" "tray" "message" "tools"}
  .bp-head{grid-area:head;display:flex;justify-content:center;gap:8px;width:100%;font:700 12px/1.1 system-ui,sans-serif;letter-spacing:.025em}
  .bp-head span{border:1px solid #d790545e;background:#2c1912b3;border-radius:8px;padding:7px 13px;color:#ffdeb1}
  .bp-board{grid-area:board;box-sizing:border-box;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));gap:clamp(1px,.48vw,3px);width:min(100%,343px,max(184px,calc(75svh - 166px)));aspect-ratio:1;padding:clamp(5px,1.4vw,10px);border-radius:13px;border:1px solid #daab70;background:repeating-linear-gradient(86deg,#702f0a18 0 1px,transparent 3px 10px),linear-gradient(145deg,#cf9a55,#87512b);box-shadow:inset 0 1px #ffe2a7,inset 0 -4px #66371d,0 5px 11px #200e06bd;touch-action:none;user-select:none;-webkit-user-select:none}
  .bp-cell{position:relative;min-width:0;min-height:0;border-radius:3px;border:1px solid #4d2c1b;background:repeating-linear-gradient(97deg,#dda0640a 0 1px,transparent 2px 6px),linear-gradient(#392118,#4f2e1f);box-shadow:inset 0 2px 4px #1608039c}
  .bp-cell.filled,.bp-mini i.on{background:linear-gradient(153deg,#fff9dc73,transparent 42%,#3c190b5c),var(--piece);border-color:#fff1c673;box-shadow:inset 0 1px #fff6d67a,inset -1px -2px #572c1945}
  .bp-cell.c1{--piece:#eab268}.bp-cell.c2{--piece:#91b8a9}.bp-cell.c3{--piece:#b6c77f}
  .bp-cell.c4{--piece:#bd9daa}.bp-cell.c5{--piece:#edcd86}.bp-cell.c6{--piece:#d89675}
  .bp-cell.hint{outline:2px solid #fff7c0;outline-offset:-2px}.bp-cell.bad{outline:2px solid #ff8e87;outline-offset:-2px}
  .bp-cell.flash{animation:bp-flash .32s ease-out}
  @keyframes bp-flash{0%{background:#fff4c9;box-shadow:0 0 12px #fff3cf}100%{box-shadow:none}}
  .bp-tray{grid-area:tray;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;width:min(100%,320px)}
  .bp-piece{box-sizing:border-box;position:relative;min-width:0;min-height:56px;display:grid;place-items:center;padding:4px;border:1px solid #d7975a73;border-radius:9px;background:linear-gradient(#4d2d21,#372016);box-shadow:inset 0 1px #281307;color:#eec795;cursor:grab;touch-action:none}
  .bp-piece.sel{border-color:#ffe5a3;box-shadow:inset 0 0 0 2px #eec78a88}
  .bp-piece.used{opacity:.35;pointer-events:none;border-style:dashed;background:transparent}
  .bp-mini{display:grid;gap:2px}
  .bp-mini i{width:clamp(6px,2.8vw,11px);height:clamp(6px,2.8vw,11px);border-radius:2px;background:transparent}
  .bp-ghost{position:fixed;z-index:90;pointer-events:none;opacity:.86;transform:translate(-50%,-50%);filter:drop-shadow(0 4px 7px #000a)}
  .bp-msg{grid-area:message;margin:0;color:#ffe8c2;font:500 11.5px/1.2 system-ui,sans-serif;text-align:center;min-height:1.2em}
  .bp-tools{grid-area:tools}
  @media(max-height:570px){
    .bp{grid-template-columns:minmax(0,1.35fr) minmax(76px,1fr);grid-template-areas:"board head" "board tray" "board message" "board tools";align-items:center;align-content:center;max-width:445px}
    .bp-board{width:min(100%,max(144px,calc(85svh - 92px)))}
    .bp-head{gap:3px;flex-wrap:wrap}.bp-head span{padding:4px 5px}
    .bp-tray{grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}
    .bp-piece{min-height:45px;padding:2px}.bp-mini{gap:1px}.bp-mini i{width:clamp(5px,1.7vw,8px);height:clamp(5px,1.7vw,8px)}
  }
  @media(prefers-reduced-motion:reduce){.bp-cell.flash{animation:none}}
  @media(orientation:landscape) and (max-height:440px){.bp{padding:6px;gap:4px}.bp-board{width:min(100%,max(116px,calc(100svh - 240px)))}}
  `);

  globalThis.KiroEngines.register('block-puzzle', {
    title: 'Block Puzzle',
    howTo: 'Drag a piece onto the grid, or tap a piece then tap a cell. Complete full rows or columns to clear them and build combos. The run ends when no tray piece fits.',
    difficulties: [{ id: 'normal', label: 'Classic 8×8' }],
    create(ctx) {
      const challenge = ctx.verified?.challenge || ctx.verified;
      const verified = challenge && typeof challenge.sessionId === 'string' &&
        Number.isInteger(challenge.seed) && challenge.seed >= 0 && challenge.seed <= 0xffffffff &&
        challenge.difficulty === 'normal' && challenge.level === 1;
      const seed = verified ? challenge.seed : null;
      const actions = [];
      let rng = Math.random;
      let board = R.empty();
      let tray = verified ? [] : R.newTray(rng);
      let placementTimer = 0;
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
          tray = R.newTray(rng);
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
        const color = R.colorFor(index, totalLines);
        const result = R.place(board, shape, row, col, color);
        if (verified) actions.push([index, row, col]);
        const cleared = new Set();
        result.clearedRows.forEach((r) => { for (let c = 0; c < 8; c++) cleared.add(r * 8 + c); });
        result.clearedCols.forEach((c) => { for (let r = 0; r < 8; r++) cleared.add(r * 8 + c); });
        board = result.board;
        tray[index] = null;
        const lines = result.lines || 0;
        ({combo, totalLines, score, level} = R.scorePlacement({combo, totalLines, score, level}, result));
        if (lines) {
          ctx.sfx.good(); K.haptic(16);
          msg.textContent = lines + ' line' + (lines === 1 ? '' : 's') + ' cleared · combo ×' + (1 + Math.min(4, combo));
        } else {
          ctx.sfx.click();
          msg.textContent = 'Piece placed. ' + shape.cells.length + ' cells covered.';
        }
        renderBoard(cleared);
        renderTray();
        placementTimer = setTimeout(() => {
          if (destroyed) return;
          busy = false;
          renderBoard();
          refillTray();
          renderTray();
          if (!verified) ctx.save();
          const blocked = !R.hasAnyMove(board, tray.filter(Boolean));
          const reachedCap = verified && actions.length >= R.VERIFIED_MOVE_LIMIT;
          if (blocked || reachedCap) {
            over = true; active = false;
            const reason = blocked ? 'No remaining piece fits.' : 'Verified move limit reached.';
            msg.textContent = reason + ' Final score ' + score + '.';
            const outcome = { win: false, score, level, detail: reason + ' Cleared ' + totalLines + ' lines.' };
            if (verified) outcome.proof = { actions: actions.map(action => action.slice()) };
            ctx.finish(outcome);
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
          if (verified) { rng = K.rng(seed); actions.length = 0; }
          const saved = verified ? null : ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 64) {
            board = saved.board.map((v) => Number.isFinite(v) && v > 0 ? Math.min(6, Math.max(1, Math.floor(v))) : 0);
            tray = Array.isArray(saved.tray) ? saved.tray.map((id) => {
              if (!id) return null;
              return R.SHAPES.find((shape) => shape.id === id) || null;
            }) : R.newTray(rng);
            while (tray.length < 3) tray.push(null);
            score = Math.max(0, Number(saved.score) || 0);
            combo = Number(saved.combo) || 0;
            totalLines = Number(saved.totalLines) || 0;
            level = Math.max(1, Number(saved.level) || 1);
            over = Boolean(saved.over);
          } else {
            board = R.empty(); tray = R.newTray(rng); score = 0; combo = 0; totalLines = 0; level = 1; over = false;
          }
          if (over) { board = R.empty(); tray = R.newTray(rng); score = 0; combo = 0; totalLines = 0; level = 1; over = false; }
          active = true;
          renderBoard(); renderTray();
          ctx.setScore(score); ctx.setLevel(level);
          ctx.setStatus(verified ? 'Verified round · up to ' + R.VERIFIED_MOVE_LIMIT + ' placements.' : 'Drag a piece onto the board. Full rows or columns clear.', 2400);
        },
        pause() { active = false; if (!verified) ctx.save(); },
        resume() { active = true; },
        reset() { clearTimeout(placementTimer); if (verified) { rng = K.rng(seed); actions.length = 0; } board = R.empty(); tray = R.newTray(rng); score = 0; combo = 0; totalLines = 0; level = 1; over = false; busy = false; selected = -1; active = true; renderBoard(); renderTray(); },
        serialize() {
          return { board: board.slice(), tray: tray.map((shape) => shape ? shape.id : null), score, combo, totalLines, level, over };
        },
        destroy() {
          destroyed = true; active = false; clearTimeout(placementTimer);
          if (drag) { drag.ghost.remove(); drag = null; }
          offs.forEach((off) => off());
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
