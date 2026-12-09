/* Tic Tac Toe engine. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, G = globalThis.KiroTicTacToeRules;
  if (!K || !G || !globalThis.KiroEngines) return;

  K.styles('tic-tac-toe', `
  .ttt{display:flex;flex-direction:column;gap:9px;width:100%;max-width:360px;padding:10px;align-items:center}
  .ttt-modes{display:flex;gap:5px;width:100%}
  .ttt-modes button{flex:1;min-height:38px;font-size:11px}
  .ttt-modes button[aria-pressed=true]{border-color:#ff9cc8;color:#ffd7ea;background:#3a1f34}
  .ttt-board{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;width:100%;max-width:320px;aspect-ratio:1;padding:7px;border-radius:16px;background:linear-gradient(150deg,#2a1c33,#130e19);border:1px solid #5c3a56}
  .ttt-cell{display:grid;place-items:center;border:1px solid #4d3350;border-radius:10px;background:#1b1324;color:#fff;font:800 clamp(40px,14vw,64px)/1 system-ui,sans-serif;cursor:pointer;min-width:0;min-height:0;transition:background .15s,transform .15s}
  .ttt-cell.x{color:#9cd8ff;text-shadow:0 0 22px #4ba8ff77}
  .ttt-cell.o{color:#ffb3d2;text-shadow:0 0 22px #ff71b077}
  .ttt-cell:active{transform:scale(.97)}
  .ttt-cell.win{animation:ttt-win .7s ease-in-out infinite alternate;background:#3d2a4d}
  @keyframes ttt-win{to{box-shadow:0 0 0 3px #ffe08a inset,0 0 24px #ffe08a55}}
  .ttt-stats{display:flex;gap:8px;font-size:11px;color:#cbbfe0;text-align:center}
  .ttt-stats b{display:block;font-size:17px;color:#fff}
  .ttt-turn{font-size:12px;color:#d9cdf0;min-height:1.2em}
  `);

  globalThis.KiroEngines.register('tic-tac-toe', {
    title: 'Tic Tac Toe',
    howTo: 'Take turns placing X and O. Connect three in a row, column or diagonal. Hard mode is perfect play — a draw is the best human result.',
    difficulties: [
      { id: 'easy', label: 'Easy computer' },
      { id: 'medium', label: 'Medium computer' },
      { id: 'hard', label: 'Hard · perfect AI' }
    ],
    create(ctx) {
      let board = Array(9).fill(null);
      let turn = 'X';
      let mode = 'computer';
      let stats = { wins: 0, losses: 0, draws: 0 };
      let level = 1;
      let finished = false;
      let winLine = [];
      let active = false;
      let destroyed = false;
      let aiTimer = 0;
      let aiPending = false;

      const wrap = K.el('div', 'ttt');
      const modes = K.el('div', 'ttt-modes');
      const vsComputer = K.button('vs Computer', '');
      const local = K.button('2 Players', '');
      vsComputer.setAttribute('aria-pressed', 'true');
      local.setAttribute('aria-pressed', 'false');
      modes.append(vsComputer, local);
      const boardEl = K.el('div', 'ttt-board');
      boardEl.setAttribute('role', 'grid');
      const turnEl = K.el('p', 'ttt-turn', 'Your move · X');
      const statsEl = K.el('div', 'ttt-stats');
      const w = K.el('div', ''); w.append(K.el('b', '', '0'), K.el('span', '', 'Wins'));
      const l = K.el('div', ''); l.append(K.el('b', '', '0'), K.el('span', '', 'Losses'));
      const d = K.el('div', ''); d.append(K.el('b', '', '0'), K.el('span', '', 'Draws'));
      statsEl.append(w, l, d);
      const cells = [];
      for (let i = 0; i < 9; i++) {
        const cell = K.button('', 'ttt-cell');
        cell.setAttribute('aria-label', 'Square ' + (i + 1));
        cell.addEventListener('click', () => play(i));
        cells.push(cell); boardEl.append(cell);
      }
      wrap.append(modes, boardEl, turnEl, statsEl);
      ctx.root.append(wrap);

      function renderStats() {
        w.firstChild.textContent = String(stats.wins);
        l.firstChild.textContent = String(stats.losses);
        d.firstChild.textContent = String(stats.draws);
      }

      function render() {
        for (let i = 0; i < 9; i++) {
          cells[i].textContent = board[i] || '';
          cells[i].classList.toggle('x', board[i] === 'X');
          cells[i].classList.toggle('o', board[i] === 'O');
          cells[i].classList.toggle('win', winLine.includes(i));
          cells[i].disabled = Boolean(board[i]) || finished || (mode === 'computer' && (turn === 'O' || aiPending));
        }
        vsComputer.setAttribute('aria-pressed', String(mode === 'computer'));
        local.setAttribute('aria-pressed', String(mode === 'local'));
        if (!finished) {
          turnEl.textContent = mode === 'local'
            ? 'Turn · ' + turn
            : (turn === 'X' ? 'Your move · X' : 'Computer thinking…');
        }
        renderStats();
      }

      function evaluateEnd() {
        const end = G.terminal(board);
        if (!end) return false;
        finished = true;
        winLine = end.line || [];
        if (end.draw) {
          stats.draws++;
          ctx.setStatus('Draw. Nobody could break through.');
          ctx.finish({ win: false, score: 40, level, detail: 'Draw. A hard-mode draw is a strong result.' });
        } else if (mode === 'computer' && end.player === 'O') {
          stats.losses++;
          ctx.setStatus('Computer wins this round.');
          ctx.finish({ win: false, score: 0, level, detail: 'The computer connected three.' });
        } else {
          stats.wins++;
          const bonus = ctx.difficulty === 'hard' ? 120 : ctx.difficulty === 'medium' ? 90 : 70;
          ctx.setStatus(end.player + ' wins!');
          ctx.finish({ win: true, score: bonus + stats.wins * 5, level, detail: end.player + ' connected ' + end.line.map((i) => i + 1).join('–') + '.' });
        }
        render();
        return true;
      }

      function scheduleAI() {
        if (mode !== 'computer' || turn !== 'O' || finished) return;
        aiPending = true;
        clearTimeout(aiTimer);
        aiTimer = setTimeout(() => {
          if (destroyed || !active || finished || mode !== 'computer' || turn !== 'O') return;
          aiPending = false;
          const move = G.moveFor(board, 'O', 'X', ctx.difficulty, Math.random);
          if (move >= 0) board[move] = 'O';
          turn = 'X';
          if (!evaluateEnd()) { ctx.sfx.click(); render(); }
        }, 280);
      }

      function play(index) {
        if (!active || finished) return;
        if (board[index]) return;
        if (mode === 'computer' && turn !== 'X') return;
        board[index] = turn;
        ctx.sfx.click();
        turn = G.other(turn);
        if (evaluateEnd()) return;
        render();
        if (mode === 'computer') scheduleAI();
      }

      function setMode(next) {
        if (finished) return;
        mode = next;
        clearTimeout(aiTimer);
        aiPending = false;
        if (mode === 'computer' && turn === 'O') scheduleAI();
        render();
        ctx.setStatus(mode === 'computer' ? 'You are X. The computer is O.' : 'Two players share this device. X starts.', 2000);
      }

      vsComputer.addEventListener('click', () => setMode('computer'));
      local.addEventListener('click', () => setMode('local'));

      function resetBoard(keepStats) {
        board = Array(9).fill(null);
        turn = 'X'; finished = false; winLine = [];
        aiPending = false; clearTimeout(aiTimer);
        if (!keepStats) stats = { wins: 0, losses: 0, draws: 0 };
        ctx.setScore(0);
        render();
      }

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 9) {
            board = saved.board.map((v) => v === 'X' || v === 'O' ? v : null);
            turn = saved.turn === 'O' ? 'O' : 'X';
            mode = saved.mode === 'local' ? 'local' : 'computer';
            stats = {
              wins: Number(saved.stats && saved.stats.wins) || 0,
              losses: Number(saved.stats && saved.stats.losses) || 0,
              draws: Number(saved.stats && saved.stats.draws) || 0
            };
            level = Math.max(1, Number(saved.level) || 1);
            winLine = Array.isArray(saved.winLine) ? saved.winLine : [];
            finished = Boolean(saved.finished);
          } else {
            resetBoard(true);
          }
          active = true;
          ctx.setLevel(level);
          renderStats();
          render();
          if (!finished) ctx.setStatus(mode === 'computer' ? 'You are X. Connect three before the computer.' : 'Two players: X starts.', 2200);
          if (mode === 'computer' && turn === 'O' && !finished) scheduleAI();
        },
        pause() { active = false; aiPending = false; clearTimeout(aiTimer); ctx.save(); },
        resume() { active = true; if (mode === 'computer' && turn === 'O' && !finished) scheduleAI(); },
        reset() { resetBoard(true); active = true; ctx.setLevel(level); },
        nextLevel() { level++; ctx.setLevel(level); resetBoard(true); active = true; return true; },
        serialize() { return { board: board.slice(), turn, mode, stats: { ...stats }, level, winLine: winLine.slice(), finished }; },
        destroy() { destroyed = true; active = false; clearTimeout(aiTimer); wrap.remove(); }
      };
      return engine;
    }
  });
})();
