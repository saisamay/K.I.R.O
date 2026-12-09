/* Connect Four engine: local or computer play, animated drops, saved board. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroConnectFourRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('connect-four', `
  .cf{display:flex;flex-direction:column;gap:8px;width:100%;max-width:430px;padding:9px;align-items:center}
  .cf-top{display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%}
  .cf-modes{display:flex;gap:4px}
  .cf-modes button{min-height:34px;padding:4px 9px;font-size:10px}
  .cf-modes button[aria-pressed=true]{border-color:#ffcf6a;color:#ffe6a8;background:#3a2e14}
  .cf-turn{display:flex;align-items:center;gap:5px;font-size:11px;color:#e8dcc4}
  .cf-disc{width:14px;height:14px;border-radius:50%;box-shadow:0 1px 3px #0008 inset,0 -1px 2px #ffffff28 inset}
  .cf-disc.p1{background:radial-gradient(circle at 34% 30%,#ff8f8f,#c62d3d)}
  .cf-disc.p2{background:radial-gradient(circle at 34% 30%,#ffe08a,#c99a1f)}
  .cf-board{position:relative;display:grid;grid-template-columns:repeat(7,1fr);gap:6px;width:100%;max-width:360px;padding:9px;border-radius:14px;background:linear-gradient(160deg,#2b3f8f,#1a2559);box-shadow:0 14px 30px #0008;touch-action:manipulation}
  .cf-cell{position:relative;aspect-ratio:1;border-radius:50%;background:#0d1330;box-shadow:0 3px 6px #0009 inset,0 -1px 3px #ffffff12;overflow:hidden}
  .cf-cell button{position:absolute;inset:0;border:0;border-radius:50%;background:transparent;cursor:pointer;padding:0;min-height:0}
  .cf-cell .cf-fill{position:absolute;inset:6%;border-radius:50%;transform:translateY(-260%);transition:transform .34s cubic-bezier(.4,1.5,.6,1);box-shadow:0 2px 4px #0008 inset}
  .cf-cell .cf-fill.p1{background:radial-gradient(circle at 34% 30%,#ff9a9a,#c62d3d 70%)}
  .cf-cell .cf-fill.p2{background:radial-gradient(circle at 34% 30%,#ffe9a8,#c99a1f 70%)}
  .cf-cell .cf-fill.in{transform:translateY(0)}
  .cf-cell.win .cf-fill{box-shadow:0 0 0 3px #fff9,0 0 16px #fff8 inset}
  .cf-board .cf-hint{position:absolute;top:-4px;bottom:-4px;width:calc(100% / 7);border-radius:8px;background:#ffffff12;pointer-events:none;opacity:0;transition:opacity .1s}
  .cf-board .cf-hint.on{opacity:1}
  .cf-msg{font-size:11.5px;color:#d9d2c2;text-align:center;min-height:1.3em}
  .cf-ctrls{display:flex;gap:6px;width:100%}
  .cf-ctrls button{flex:1;min-height:38px;font-size:11px}
  `);

  globalThis.KiroEngines.register('connect-four', {
    title: 'Connect Four',
    howTo: 'Tap a column to drop your disc. Connect four in a row, column or diagonal. Switch between a friend on this device and the computer. Hard mode searches five plies.',
    difficulties: [
      { id: 'easy', label: 'Easy computer' },
      { id: 'medium', label: 'Medium computer' },
      { id: 'hard', label: 'Hard computer' }
    ],
    create(ctx) {
      let board = R.empty();
      let mode = 'computer';
      let turn = 1;
      let over = false, active = false, destroyed = false, won = false;
      let winLine = [];
      let history = [];
      let aiTimer = 0;
      let level = 1;
      let lastDrop = null;

      const wrap = K.el('div', 'cf');
      const top = K.el('div', 'cf-top');
      const modes = K.el('div', 'cf-modes');
      const vs = K.button('vs Computer', '');
      const local = K.button('2 Players', '');
      vs.setAttribute('aria-pressed', 'true');
      local.setAttribute('aria-pressed', 'false');
      modes.append(vs, local);
      const turnEl = K.el('div', 'cf-turn');
      const turnDisc = K.el('span', 'cf-disc p1');
      const turnText = K.el('span', '', 'Red to move');
      turnEl.append(turnDisc, turnText);
      top.append(modes, turnEl);
      const boardEl = K.el('div', 'cf-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', 'Connect Four board');
      const hint = K.el('div', 'cf-hint');
      boardEl.append(hint);
      const cells = [];
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 7; col++) {
          const cell = K.el('div', 'cf-cell');
          cell.dataset.row = String(row);
          cell.dataset.col = String(col);
          const fill = K.el('div', 'cf-fill');
          const btn = K.button('', '');
          btn.setAttribute('aria-label', 'Drop in column ' + (col + 1));
          btn.addEventListener('click', () => playColumn(col));
          cell.append(fill, btn);
          cells.push(cell); boardEl.append(cell);
        }
      }
      const msg = K.el('p', 'cf-msg', 'Tap a column to drop your disc.');
      const ctrls = K.el('div', 'cf-ctrls');
      const undoBtn = K.button('Undo', '');
      const resetBtn = K.button('New game', '');
      ctrls.append(undoBtn, resetBtn);
      wrap.append(top, boardEl, msg, ctrls);
      ctx.root.append(wrap);

      function render(dropRow) {
        for (let row = 0; row < 6; row++) {
          for (let col = 0; col < 7; col++) {
            const value = board[row * 7 + col];
            const cell = cells[row * 7 + col];
            const fill = cell.firstChild;
            fill.className = 'cf-fill' + (value ? ' p' + value : '') + (value ? ' in' : '');
            if (dropRow && dropRow.row === row && dropRow.col === col && value) {
              fill.classList.remove('in');
              void fill.offsetWidth;
              requestAnimationFrame(() => fill.classList.add('in'));
            }
            cell.classList.toggle('win', winLine.includes(row * 7 + col));
          }
        }
        turnDisc.className = 'cf-disc p' + turn;
        if (over) {
          turnText.textContent = won ? (turn === 1 ? 'Yellow wins' : 'Red wins') : 'Draw';
        } else {
          turnText.textContent = mode === 'computer' ? (turn === 1 ? 'Your move · Red' : 'Computer thinking…') : (turn === 1 ? 'Red to move' : 'Yellow to move');
        }
        vs.setAttribute('aria-pressed', String(mode === 'computer'));
        local.setAttribute('aria-pressed', String(mode === 'local'));
        undoBtn.disabled = !history.length || over;
      }

      function endGame(state) {
        over = true;
        won = Boolean(state.winner);
        winLine = state.line || [];
        clearTimeout(aiTimer);
        render();
        let label, win = false, score = 0;
        if (state.draw) { label = 'The board is full. It is a draw.'; score = 60; }
        else if (mode === 'computer') {
          if (state.winner === 1) { label = 'You win! Four connected.'; win = true; score = ctx.difficulty === 'hard' ? 320 : 240; }
          else { label = 'The computer wins this round.'; }
        } else {
          label = (state.winner === 1 ? 'Red' : 'Yellow') + ' wins with four connected.';
          win = true; score = 200;
        }
        msg.textContent = label;
        ctx.setStatus(label);
        ctx.sfx[win ? 'win' : 'bad']();
        ctx.setScore(score);
        setTimeout(() => {
          if (destroyed) return;
          ctx.finish({ win, score, level, detail: label });
        }, 520);
      }

      function check() {
        const state = R.result(board);
        if (state.over) { endGame(state); return true; }
        return false;
      }

      function place(col, player) {
        const moved = R.drop(board, col, player);
        if (!moved.ok) return false;
        history.push({ board: board.slice(), turn, over, winLine: winLine.slice() });
        if (history.length > 50) history.shift();
        board = moved.board;
        lastDrop = { row: moved.row, col: moved.col };
        turn = player === 1 ? 2 : 1;
        render(lastDrop);
        ctx.save();
        if (check()) return true;
        if (mode === 'computer' && turn === 2) scheduleAI();
        return true;
      }

      function playColumn(col) {
        if (!active || over) return;
        if (mode === 'computer' && turn !== 1) return;
        if (!R.legal(board).includes(col)) { ctx.sfx.bad(); return; }
        ctx.sfx.click(); K.haptic(5);
        place(col, turn);
      }

      function scheduleAI() {
        if (mode !== 'computer' || over || turn !== 2) return;
        clearTimeout(aiTimer);
        msg.textContent = 'Computer is thinking…';
        aiTimer = setTimeout(() => {
          if (destroyed || !active || over || mode !== 'computer' || turn !== 2) return;
          const col = R.chooseMove(board, 2, ctx.difficulty, Math.random);
          if (col >= 0) place(col, 2);
        }, 240);
      }

      function setMode(next) {
        if (over) return;
        mode = next;
        clearTimeout(aiTimer);
        resetBoard();
        ctx.setStatus(next === 'computer' ? 'You play red. The computer plays yellow.' : 'Two players share this device. Red starts.', 2000);
        if (mode === 'computer' && turn === 2) scheduleAI();
      }

      function resetBoard() {
        board = R.empty(); turn = 1; over = false; won = false; winLine = []; history = []; lastDrop = null;
        clearTimeout(aiTimer);
        render();
        msg.textContent = 'Tap a column to drop your disc.';
        ctx.setScore(0);
        ctx.setLevel(level);
        ctx.save();
      }

      vs.addEventListener('click', () => setMode('computer'));
      local.addEventListener('click', () => setMode('local'));

      undoBtn.addEventListener('click', () => {
        if (!active || !history.length) return;
        clearTimeout(aiTimer);
        let snapshot = history.pop();
        if (mode === 'computer' && snapshot.turn === 2 && history.length) snapshot = history.pop();
        board = snapshot.board; turn = snapshot.turn; over = false; won = false; winLine = []; lastDrop = null;
        render();
        msg.textContent = 'Last move undone.';
        ctx.setStatus('Move undone.', 1200);
        ctx.save();
        if (mode === 'computer' && turn === 2) scheduleAI();
      });

      resetBtn.addEventListener('click', () => {
        if (!active) return;
        resetBoard();
        ctx.setStatus('New board. Red starts.', 1400);
      });

      function hydrate(saved) {
        if (!saved || !Array.isArray(saved.board) || saved.board.length !== 42) return false;
        board = saved.board.map((value) => value === 1 || value === 2 ? value : 0);
        mode = saved.mode === 'local' ? 'local' : 'computer';
        turn = saved.turn === 2 ? 2 : 1;
        over = Boolean(saved.over);
        won = Boolean(saved.won);
        winLine = Array.isArray(saved.winLine) ? saved.winLine.filter((index) => Number.isInteger(index) && index >= 0 && index < 42) : [];
        history = [];
        level = Math.max(1, Number(saved.level) || 1);
        return true;
      }

      const engine = {
        start() {
          if (hydrate(ctx.saved)) {
            render();
            if (over) { msg.textContent = 'Saved finished game. Replay from the results screen.'; }
            else { msg.textContent = mode === 'computer' ? 'Your move · Red' : 'Red to move'; if (mode === 'computer' && turn === 2) scheduleAI(); }
          } else {
            resetBoard();
          }
          active = true;
          ctx.setLevel(level);
          if (!ctx.saved) ctx.setStatus(mode === 'computer' ? 'You play red. Tap a column to begin.' : 'Two players share this device.', 2200);
        },
        pause() { active = false; clearTimeout(aiTimer); ctx.save(); },
        resume() { active = true; if (!over && mode === 'computer' && turn === 2) scheduleAI(); },
        reset() { resetBoard(); active = true; },
        nextLevel() { level++; resetBoard(); active = true; return true; },
        serialize() { return { board: board.slice(), mode, turn, over, won, winLine: winLine.slice(), level }; },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(aiTimer);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
