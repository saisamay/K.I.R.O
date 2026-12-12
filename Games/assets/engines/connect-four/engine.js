/* Connect Four engine: local or computer play, animated drops, saved board. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroConnectFourRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('connect-four', `
  .cf{box-sizing:border-box;display:grid;width:min(100%,430px);margin:auto;justify-items:center;gap:clamp(5px,1.3svh,12px);padding:clamp(7px,1.8vw,13px);color:#fff3d9;border:1px solid #d89a5b42;border-radius:17px;background:radial-gradient(ellipse at 20% 5%,#ad6c3f45,transparent 68%),repeating-linear-gradient(172deg,#fbb37008 0px,#ffb97600 2px 8px,#2d13091a 10px 12px),linear-gradient(150deg,#53321f,#2a1b18 80%);box-shadow:0 8px 24px #1a0d0870}
  .cf button:focus-visible{outline:2px solid #fff6d5;outline-offset:2px;z-index:2}
  .cf-modes,.cf-ctrls{display:flex;gap:6px;width:100%}
  .cf-modes button,.cf-ctrls button{box-sizing:border-box;min-width:0;min-height:44px;flex:1;padding:5px 8px;border:1px solid #eabb7d59;border-radius:9px;background:linear-gradient(#805134,#4d2b20);color:#fff1d4;font:700 12px/1.2 system-ui,sans-serif;box-shadow:inset 0 1px #ffc78d55,0 2px 3px #150c0b9c;touch-action:manipulation}
  .cf-modes button[aria-pressed=true]{color:#29170b;background:linear-gradient(#ffdc9c,#d09353);border-color:#ffdc9c;box-shadow:inset 0 1px #fff2cc}

  .cf{grid-template-areas:"header" "board" "message" "controls"}
  .cf-top{grid-area:header;display:grid;gap:5px;width:100%;min-width:0;grid-template-columns:minmax(0,1fr);justify-items:center}
  .cf-verified{color:#ffe6b1;font:800 10px/1.1 system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase;text-align:center}
  .cf-turn{display:flex;align-items:center;gap:6px;border:1px solid #c28b57;border-radius:99px;background:#352217;padding:3px 10px;color:#ffebc3;font:700 12px/1.2 system-ui,sans-serif;text-align:center;min-height:21px;max-width:100%;overflow-wrap:anywhere}
  .cf-disc{display:block;width:13px;min-width:13px;aspect-ratio:1;border-radius:50%;box-shadow:inset 0 1px #ffebca,0 1px 2px #27170d}
  .cf .p1{--disc-shade:#953d2b;--disc-light:#f39978;--disc-mid:#cd583f}.cf .p2{--disc-shade:#a57238;--disc-light:#fff2bb;--disc-mid:#e7b96b}
  .cf-disc,.cf-fill.p1,.cf-fill.p2{background:radial-gradient(circle at 35% 30%,var(--disc-light),var(--disc-mid) 62%,var(--disc-shade) 89%)}
  .cf-board{grid-area:board;position:relative;box-sizing:border-box;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(2px,1vw,6px);width:min(100%,363px,max(196px,calc(80svh - 172px)));padding:clamp(5px,2vw,12px);border:1px solid #e0a66e;border-radius:12px;background:repeating-linear-gradient(93deg,#4b1f122a 0px 1px,transparent 2px 8px),linear-gradient(150deg,#c68b56,#825132 58%,#6f3d28);box-shadow:inset 0 1px #ffd69e,inset 0 -4px #462419,0 6px 11px #190d0aa6;touch-action:manipulation}
  .cf-cell{position:relative;aspect-ratio:1;border-radius:50%;background:linear-gradient(145deg,#251711 20%,#54301f 78%);border:1px solid #dda76c92;box-shadow:inset 0 3px 6px #190c06,0 1px #ffe3a24a;overflow:hidden}
  .cf-cell button{position:absolute;inset:0;min-height:0;padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer;touch-action:manipulation}
  .cf-cell button:focus-visible{outline-offset:-2px}
  .cf-fill{position:absolute;inset:6%;border-radius:50%;transform:translateY(-260%);transition:transform .34s cubic-bezier(.4,1.35,.6,1);box-shadow:inset 0 1px #fff4d6d9,inset 0 -1px 2px #572f22,0 1px 3px #211109b9}
  .cf-fill::after{content:"";position:absolute;inset:13%;border:1px solid #4a23135e;border-radius:50%;box-shadow:0 1px #fff8dc67;pointer-events:none}
  .cf-fill.in{transform:translateY(0)}
  .cf-cell.win .cf-fill{box-shadow:inset 0 0 0 2px #fff9d6,0 0 6px #ffe894}
  .cf-hint{position:absolute;inset-block:0;width:calc(100% / 7);border-radius:8px;background:#fff4ca21;pointer-events:none;opacity:0}
  .cf-hint.on{opacity:1}
  .cf-msg{grid-area:message;margin:0;color:#ffe8c2;text-align:center;font:500 11.5px/1.2 system-ui,sans-serif;min-height:1.2em}
  .cf-ctrls{grid-area:controls}
  .cf-ctrls button:disabled{opacity:.67}
  @media(max-height:570px){
    .cf{grid-template-columns:minmax(0,1.5fr) minmax(85px,1fr);grid-template-areas:"board header" "board message" "board controls";align-items:center;max-width:472px}
    .cf-board{width:min(100%,max(158px,calc(94svh - 87px)))}.cf-modes,.cf-ctrls{gap:3px}.cf-modes button,.cf-ctrls button{padding-inline:4px;font-size:11px;overflow-wrap:anywhere}
  }
  @media(prefers-reduced-motion:reduce){.cf-fill{transition:none}}
  @media(orientation:landscape) and (max-height:440px){.cf{padding:6px;gap:4px}.cf-board{width:min(100%,max(128px,calc(115svh - 272px)))}}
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
      const challenge = ctx.verified;
      const verified = challenge != null && challenge !== false;
      if (verified && (challenge.gameId !== 'connect-four' ||
          (challenge.version != null && challenge.version !== 1) ||
          !['easy', 'medium'].includes(challenge.difficulty) ||
          typeof challenge.seed !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(challenge.seed) ||
          (challenge.maxActions != null && challenge.maxActions !== 21))) {
        throw new TypeError('Invalid verified Connect Four challenge');
      }
      const difficulty = verified ? challenge.difficulty : ctx.difficulty;
      // Same namespaced KiroShared RNG as the server replay. Animation and other
      // presentation must not consume or reseed this opponent-only stream.
      const opponentRandom = verified
        ? K.rng('connect-four:verified-v1:' + difficulty + ':' + challenge.seed)
        : Math.random;
      const columns = [];
      let verifiedStarted = false;
      const save = () => { if (!verified) ctx.save(); };
      let board = R.empty();
      let mode = 'computer';
      let turn = 1;
      let over = false, active = false, destroyed = false, won = false;
      let winLine = [];
      let history = [];
      let aiTimer = 0, finishTimer = 0;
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
      if (verified) {
        top.append(K.el('span', 'cf-verified', 'Verified round · Solo vs Kiro'), turnEl);
      } else {
        top.append(modes, turnEl);
      }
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
      wrap.append(top, boardEl, msg);
      if (!verified) wrap.append(ctrls);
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
          turnText.textContent = mode === 'computer' ? (turn === 1 ? 'Your move · Red' : (verified ? 'Kiro thinking…' : 'Computer thinking…')) : (turn === 1 ? 'Red to move' : 'Yellow to move');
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
          if (state.winner === 1) { label = 'You win! Four connected.'; win = true; score = difficulty === 'hard' ? 320 : 240; }
          else { label = verified ? 'Kiro wins this round.' : 'The computer wins this round.'; }
        } else {
          label = (state.winner === 1 ? 'Red' : 'Yellow') + ' wins with four connected.';
          win = true; score = 200;
        }
        msg.textContent = label;
        ctx.setStatus(label);
        ctx.sfx[win ? 'win' : 'bad']();
        ctx.setScore(score);
        finishTimer = setTimeout(() => {
          if (destroyed) return;
          const result = { win, score, level, detail: label };
          if (verified) result.proof = { actions: columns.slice() };
          ctx.finish(result);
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
        if (!verified) {
          history.push({ board: board.slice(), turn, over, winLine: winLine.slice() });
          if (history.length > 50) history.shift();
        } else if (player === 1) {
          columns.push(col);
        }
        board = moved.board;
        lastDrop = { row: moved.row, col: moved.col };
        turn = player === 1 ? 2 : 1;
        render(lastDrop);
        save();
        if (check()) return true;
        if (mode === 'computer' && turn === 2) scheduleAI();
        return true;
      }

      function playColumn(col) {
        if (!active || over || (verified && columns.length >= 21)) return;
        if (mode === 'computer' && turn !== 1) return;
        if (!R.legal(board).includes(col)) { ctx.sfx.bad(); return; }
        ctx.sfx.click(); K.haptic(5);
        place(col, turn);
      }

      function scheduleAI() {
        if (mode !== 'computer' || over || turn !== 2) return;
        clearTimeout(aiTimer);
        msg.textContent = verified ? 'Kiro is thinking…' : 'Computer is thinking…';
        aiTimer = setTimeout(() => {
          if (destroyed || !active || over || mode !== 'computer' || turn !== 2) return;
          const col = R.chooseMove(board, 2, difficulty, opponentRandom);
          if (col >= 0) place(col, 2);
        }, 240);
      }

      function setMode(next) {
        if (verified || over) return;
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
        save();
      }

      vs.addEventListener('click', () => setMode('computer'));
      local.addEventListener('click', () => setMode('local'));

      undoBtn.addEventListener('click', () => {
        if (verified || !active || !history.length) return;
        clearTimeout(aiTimer);
        let snapshot = history.pop();
        if (mode === 'computer' && snapshot.turn === 2 && history.length) snapshot = history.pop();
        board = snapshot.board; turn = snapshot.turn; over = false; won = false; winLine = []; lastDrop = null;
        render();
        msg.textContent = 'Last move undone.';
        ctx.setStatus('Move undone.', 1200);
        save();
        if (mode === 'computer' && turn === 2) scheduleAI();
      });

      resetBtn.addEventListener('click', () => {
        if (verified || !active) return;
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
          if (verified) {
            if (verifiedStarted) return;
            verifiedStarted = true;
            active = true;
            resetBoard();
            ctx.setStatus('Drop a red disc to start your solo round against Kiro.', 2200);
            return;
          }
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
        pause() { active = false; clearTimeout(aiTimer); save(); },
        resume() { active = true; if (!over && mode === 'computer' && turn === 2) scheduleAI(); },
        reset() { if (verified) return false; resetBoard(); active = true; },
        nextLevel() { if (verified) return false; level++; resetBoard(); active = true; return true; },
        serialize() { if (verified) return null; return { board: board.slice(), mode, turn, over, won, winLine: winLine.slice(), level }; },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(aiTimer);
          clearTimeout(finishTimer);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
