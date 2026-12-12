/* Tic Tac Toe engine. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, G = globalThis.KiroTicTacToeRules;
  if (!K || !G || !globalThis.KiroEngines) return;

  K.styles('tic-tac-toe', `
  .ttt{box-sizing:border-box;display:grid;width:min(100%,430px);margin:auto;justify-items:center;gap:clamp(5px,1.3svh,12px);padding:clamp(7px,1.8vw,13px);color:#fff3d9;border:1px solid #d89a5b42;border-radius:17px;background:radial-gradient(ellipse at 20% 5%,#ad6c3f45,transparent 68%),repeating-linear-gradient(172deg,#fbb37008 0px,#ffb97600 2px 8px,#2d13091a 10px 12px),linear-gradient(150deg,#53321f,#2a1b18 80%);box-shadow:0 8px 24px #1a0d0870}
  .ttt button:focus-visible{outline:2px solid #fff6d5;outline-offset:2px;z-index:2}
  .ttt-modes{display:flex;gap:6px;width:100%}
  .ttt-modes button{box-sizing:border-box;min-width:0;min-height:44px;flex:1;padding:5px 8px;border:1px solid #eabb7d59;border-radius:9px;background:linear-gradient(#805134,#4d2b20);color:#fff1d4;font:700 12px/1.2 system-ui,sans-serif;box-shadow:inset 0 1px #ffc78d55,0 2px 3px #150c0b9c;touch-action:manipulation}
  .ttt-modes button[aria-pressed=true]{color:#29170b;background:linear-gradient(#ffdc9c,#d09353);border-color:#ffdc9c;box-shadow:inset 0 1px #fff2cc}

  .ttt{grid-template-areas:"modes" "stats" "turn" "board"}
  .ttt-modes{grid-area:modes}
  .ttt-board{grid-area:board;box-sizing:border-box;display:grid;grid-template:repeat(3,minmax(0,1fr)) / repeat(3,minmax(0,1fr));gap:clamp(3px,1vw,7px);width:min(100%,333px,max(184px,calc(75svh - 138px)));aspect-ratio:1;padding:clamp(5px,1.8vw,11px);border:1px solid #dfac70;border-radius:14px;background:repeating-linear-gradient(92deg,#41220f18 0 1px,transparent 3px 8px),linear-gradient(155deg,#bc874c,#744124);box-shadow:inset 0 1px #ffda8d,inset 0 -4px #4e2a19,0 5px 10px #1c0d08a8}
  .ttt-cell{box-sizing:border-box;position:relative;display:grid;place-items:center;min-width:0;min-height:0;padding:0;border:1px solid #d49a615c;border-radius:9px;background:repeating-linear-gradient(88deg,#e4ab770b 0px 1px,transparent 2px 8px),linear-gradient(160deg,#2e170f,#613824 86%);box-shadow:inset 0 3px 5px #20110cde,inset 0 -1px #e9a36b55;color:transparent;font-size:0;cursor:pointer;touch-action:manipulation}
  .ttt-cell:disabled{opacity:1}
  .ttt-cell.x::before,.ttt-cell.x::after,.ttt-cell.o::before{content:"";position:absolute;pointer-events:none;box-sizing:border-box;border-radius:999px;background:var(--piece);filter:drop-shadow(0 3px 2px #180f0bc9)}
  .ttt-cell.x{--piece:linear-gradient(90deg,#852c24,#ea7a50 45%,#bd442c 86%)}
  .ttt-cell.x::before,.ttt-cell.x::after{height:69%;width:17%;box-shadow:inset 1px 1px #ffd1a68a;transform:rotate(45deg)}
  .ttt-cell.x::after{transform:rotate(-45deg)}
  .ttt-cell.o::before{width:61%;aspect-ratio:1;background:none;border:clamp(5px,2.6vw,12px) solid #58c3b4;box-shadow:inset 0 2px 3px #1e504a,0 1px 2px #d6fff4,0 4px #2f665b}
  .ttt-cell:not(:disabled):active{box-shadow:inset 0 0 0 2px #fcdfb3}
  .ttt-cell.win{border-color:#ffdf8b;box-shadow:inset 0 0 0 2px #ffe6a494,0 0 10px #ffc66d80}
  .ttt-stats{grid-area:stats;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;width:100%;font:600 11px/1.15 system-ui,sans-serif;color:#ffe7ba;text-align:center}
  .ttt-stats div{padding:5px 3px;border-radius:8px;border:1px solid #dca56a55;background:linear-gradient(#70452f,#4b2e21);box-shadow:inset 0 1px #e4ae7455}
  .ttt-stats b{display:block;font-size:16px;color:#fff1c9}
  .ttt-turn{grid-area:turn;margin:0;color:#fff0cb;background:#332117;border:1px solid #c68a54a6;border-radius:99px;padding:4px 10px;font:700 12px/1.2 system-ui,sans-serif;text-align:center}
  @media(max-height:570px){
    .ttt{grid-template-columns:minmax(0,1.2fr) minmax(92px,1fr);grid-template-areas:"board modes" "board stats" "board turn";align-items:center;max-width:445px}
    .ttt-board{width:min(100%,max(144px,calc(88svh - 90px)))}.ttt-modes{gap:3px}.ttt-modes button{padding-inline:4px}
    .ttt-cell.o::before{border-width:clamp(5px,1.6vw,9px)}
  }
  @media(orientation:landscape) and (max-height:440px){.ttt{padding:6px;gap:4px}.ttt-board{width:min(100%,max(116px,calc(100svh - 240px)))}}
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
      const verified=ctx.verified?.gameId==='tic-tac-toe'?ctx.verified:null;
      const difficulty=verified?.difficulty??ctx.difficulty;
      const actions=[];
      let seed=verified?.seed;
      const random=verified?()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}:Math.random;
      const finish=result=>ctx.finish({...result,...(verified?{proof:{actions:actions.slice()}}:{})});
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
      if(verified)modes.hidden=true;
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
          finish({ win: false, score: 40, level, detail: 'Draw. A hard-mode draw is a strong result.' });
        } else if (mode === 'computer' && end.player === 'O') {
          stats.losses++;
          ctx.setStatus('Computer wins this round.');
          finish({ win: false, score: 0, level, detail: 'The computer connected three.' });
        } else {
          stats.wins++;
          const bonus = difficulty === 'hard' ? 120 : difficulty === 'medium' ? 90 : 70;
          ctx.setStatus(end.player + ' wins!');
          finish({ win: true, score: bonus + stats.wins * 5, level, detail: end.player + ' connected ' + end.line.map((i) => i + 1).join('–') + '.' });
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
          const move = G.moveFor(board, 'O', 'X', difficulty, random);
          if (move >= 0) board[move] = 'O';
          turn = 'X';
          if (!evaluateEnd()) { ctx.sfx.click(); render(); }
        }, 280);
      }

      function play(index) {
        if (!active || finished) return;
        if (board[index]) return;
        if (mode === 'computer' && turn !== 'X') return;
        if(verified)actions.push(index);
        board[index] = turn;
        ctx.sfx.click();
        turn = G.other(turn);
        if (evaluateEnd()) return;
        render();
        if (mode === 'computer') scheduleAI();
      }

      function setMode(next) {
        if (verified || finished) return;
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
          const saved = verified ? null : ctx.saved;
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
        reset() { if(verified){seed=verified.seed;actions.length=0;} resetBoard(!verified); active = true; ctx.setLevel(level); },
        nextLevel() { if(verified)return false;level++; ctx.setLevel(level); resetBoard(true); active = true; return true; },
        serialize() { if(verified)return null;return { board: board.slice(), turn, mode, stats: { ...stats }, level, winLine: winLine.slice(), finished }; },
        destroy() { destroyed = true; active = false; clearTimeout(aiTimer); wrap.remove(); }
      };
      return engine;
    }
  });
})();
