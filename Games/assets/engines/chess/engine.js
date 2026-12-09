/* Chess engine for the Kiro console. Legal rules and AI in rules.js. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, C = globalThis.KiroChessRules;
  if (!K || !C || !globalThis.KiroEngines) return;

  const GLYPH = {
    w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
    b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
  };

  K.styles('chess', `
  .ch{display:flex;flex-direction:column;gap:7px;width:100%;max-width:440px;padding:9px}
  .ch-top{display:flex;justify-content:space-between;align-items:center;gap:6px}
  .ch-modes{display:flex;gap:4px}
  .ch-modes button{min-height:34px;padding:4px 8px;font-size:10px}
  .ch-modes button[aria-pressed=true]{border-color:#c8b48a;background:#332d22;color:#ffe9bd}
  .ch-clocks{display:flex;gap:4px;font-size:11px;font-variant-numeric:tabular-nums}
  .ch-clock{padding:4px 7px;border-radius:6px;background:#1a1722;border:1px solid #3e374f;color:#cfc7e0}
  .ch-clock.hot{border-color:#ffe08a;color:#ffe08a}
  .ch-clock.low{color:#ff9ab0;border-color:#ff738f}
  .ch-board-wrap{position:relative;width:100%;max-width:400px;align-self:center}
  .ch-board{display:grid;grid-template-columns:repeat(8,1fr);width:100%;aspect-ratio:1;border:2px solid #8b7657;border-radius:8px;overflow:hidden;touch-action:manipulation;box-shadow:0 12px 28px #0007}
  .ch-sq{position:relative;display:grid;place-items:center;border:0;padding:0;min-width:0;min-height:0;font:400 clamp(22px,7.4vw,36px)/1 "Segoe UI Symbol","Noto Sans Symbols",serif;cursor:pointer;transition:background .12s}
  .ch-sq.light{background:#c8bda4;color:#16121f}
  .ch-sq.dark{background:#6e5e4c;color:#fbf7ef}
  .ch-sq.white-piece{color:#fff;text-shadow:0 0 1px #20182a,0 1px 2px #20182a}
  .ch-sq.black-piece{color:#171320;text-shadow:0 0 1px #fff,0 1px 1px #fff8}
  .ch-sq.sel{box-shadow:0 0 0 3px #ffd166 inset}
  .ch-sq.last{background-image:linear-gradient(#ffe08a33,#ffe08a33)}
  .ch-sq.check{box-shadow:0 0 0 3px #ff5d7c inset;background-color:#a33a4c}
  .ch-sq .dot{position:absolute;width:26%;height:26%;border-radius:50%;background:#233a2a88;box-shadow:0 0 0 1px #ffffff55 inset;pointer-events:none}
  .ch-sq .cap{position:absolute;inset:9%;border:3px solid #233a2a99;border-radius:50%;pointer-events:none}
  .ch-status{font-size:12px;color:#d8cdea;min-height:1.3em;text-align:center}
  .ch-history{max-height:74px;overflow:auto;border:1px solid #332c4b;border-radius:8px;background:#120f1e;padding:5px 8px;font-size:10.5px;color:#bdb2d8;scrollbar-width:thin}
  .ch-history ol{margin:0;padding-left:18px;display:flex;flex-wrap:wrap;gap:2px 14px;list-style-position:inside}
  .ch-history li{white-space:nowrap}
  .ch-actions{display:flex;gap:5px}
  .ch-actions button{flex:1;min-height:38px;font-size:11px}
  .ch-promo{position:absolute;inset:0;z-index:4;display:grid;place-content:center;justify-items:center;gap:8px;background:#0a0810e8;border-radius:8px;padding:12px;text-align:center}
  .ch-promo h4{margin:0;font-size:14px}
  .ch-promo div{display:flex;gap:6px}
  .ch-promo button{min-width:50px;min-height:52px;font-size:30px;line-height:1;background:#2a2340;border-color:#6b5a95}
  `);

  globalThis.KiroEngines.register('chess', {
    title: 'Chess',
    howTo: 'Tap a piece, then a highlighted square. Castling, en passant and promotion are supported. Hard mode uses a 2-ply original search, not Stockfish.',
    difficulties: [
      { id: 'easy', label: 'Easy computer' },
      { id: 'medium', label: 'Medium computer' },
      { id: 'hard', label: 'Hard computer' }
    ],
    create(ctx) {
      let state = C.initial();
      let mode = 'computer';
      let history = [];
      let lastMove = null;
      let selected = -1;
      let legal = [];
      let over = false;
      let active = false;
      let destroyed = false;
      let aiTimer = 0;
      let clockTimer = 0;
      let clocks = { w: 300, b: 300 };
      let clockOn = false;
      let level = 1;
      let stack = [];
      let promoMoves = [];
      let lastSave = 0;

      const wrap = K.el('div', 'ch');
      const top = K.el('div', 'ch-top');
      const modes = K.el('div', 'ch-modes');
      const vsComputer = K.button('vs Computer', '');
      const local = K.button('2 Players', '');
      vsComputer.setAttribute('aria-pressed', 'true');
      local.setAttribute('aria-pressed', 'false');
      modes.append(vsComputer, local);
      const clockWrap = K.el('div', 'ch-clocks');
      clockWrap.hidden = true;
      const clockW = K.el('span', 'ch-clock', '5:00');
      const clockB = K.el('span', 'ch-clock', '5:00');
      clockWrap.append(clockW, clockB);
      top.append(modes, clockWrap);

      const boardWrap = K.el('div', 'ch-board-wrap');
      const boardEl = K.el('div', 'ch-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', 'Chess board');
      const cells = [];
      for (let i = 0; i < 64; i++) {
        const cell = K.button('', 'ch-sq');
        cell.dataset.index = String(i);
        cell.addEventListener('click', () => clickSquare(i));
        cells.push(cell); boardEl.append(cell);
      }
      const promo = K.el('div', 'ch-promo');
      promo.hidden = true;
      const promoTitle = K.el('h4', '', 'Choose promotion');
      const promoRow = K.el('div', '');
      promo.append(promoTitle, promoRow);
      boardWrap.append(boardEl, promo);

      const statusEl = K.el('p', 'ch-status', 'White to move');
      const historyEl = K.el('div', 'ch-history');
      const historyList = document.createElement('ol');
      historyEl.append(historyList);
      const actions = K.el('div', 'ch-actions');
      const undoBtn = K.button('Undo', '');
      const clockBtn = K.button('Clock', '');
      clockBtn.setAttribute('aria-pressed', 'false');
      actions.append(undoBtn, clockBtn);
      wrap.append(top, boardWrap, statusEl, historyEl, actions);
      ctx.root.append(wrap);

      function renderClocks() {
        clockWrap.hidden = !clockOn;
        clockW.textContent = K.formatTime(clocks.w).padStart(4, '0');
        clockB.textContent = K.formatTime(clocks.b).padStart(4, '0');
        clockW.classList.toggle('hot', clockOn && !over && state.turn === 'w');
        clockB.classList.toggle('hot', clockOn && !over && state.turn === 'b');
        clockW.classList.toggle('low', clocks.w <= 30);
        clockB.classList.toggle('low', clocks.b <= 30);
      }

      function renderHistory() {
        historyList.replaceChildren();
        history.slice(-80).forEach((label, index) => {
          const li = K.el('li', '', (index % 2 === 0 ? '' : '') + label);
          historyList.append(li);
        });
        historyEl.scrollTop = historyEl.scrollHeight;
      }

      function render() {
        const checkSquare = over ? -1 : (C.inCheck(state, state.turn) ? C.kingSquare(state, state.turn) : -1);
        for (let i = 0; i < 64; i++) {
          const square = cells[i];
          const piece = state.board[i];
          const light = (C.squareName(i)[0].charCodeAt(0) - 97 + Number(C.squareName(i)[1])) % 2 === 0;
          square.className = 'ch-sq ' + (light ? 'light' : 'dark');
          if (piece) square.classList.add(C.colourOf(piece) === 'w' ? 'white-piece' : 'black-piece');
          square.textContent = piece ? GLYPH[C.colourOf(piece)][C.typeOf(piece)] : '';
          square.classList.toggle('sel', i === selected);
          square.classList.toggle('last', Boolean(lastMove) && (i === lastMove.from || i === lastMove.to));
          square.classList.toggle('check', i === checkSquare);
          const target = legal.find((move) => move.to === i);
          if (target) {
            const marker = K.el('span', target.captured || target.ep ? 'cap' : 'dot', '');
            square.append(marker);
          }
          square.setAttribute('aria-label', C.squareName(i) + (piece ? ', ' + (C.colourOf(piece) === 'w' ? 'white ' : 'black ') + C.typeOf(piece) : ', empty'));
        }
        vsComputer.setAttribute('aria-pressed', String(mode === 'computer'));
        local.setAttribute('aria-pressed', String(mode === 'local'));
        renderClocks();
      }

      function updateStatus() {
        if (over) return;
        const turnName = state.turn === 'w' ? 'White' : 'Black';
        const check = C.inCheck(state, state.turn) ? ' · check!' : '';
        if (mode === 'computer' && state.turn === 'b') statusEl.textContent = 'Computer thinking…' + check;
        else if (mode === 'computer') statusEl.textContent = 'Your move · White' + check;
        else statusEl.textContent = turnName + ' to move' + check;
      }

      function complete(status) {
        if (over) return;
        over = true;
        clearTimeout(aiTimer);
        clearInterval(clockTimer);
        selected = -1; legal = [];
        render();
        let win = false, score = 0, detail = '';
        if (status.reason === 'checkmate') {
          const winner = status.winner;
          detail = (winner === 'w' ? 'White' : 'Black') + ' wins by checkmate.';
          if (mode === 'local') { win = true; score = 160; }
          else if (winner === 'w') { win = true; score = ctx.difficulty === 'hard' ? 240 : 200; }
          else { win = false; score = 0; }
        } else {
          detail = 'Draw by ' + status.reason + '.';
          win = false; score = 70;
        }
        statusEl.textContent = detail;
        ctx.setStatus(detail);
        ctx.sfx[win ? 'win' : 'bad']();
        ctx.finish({ win, score, level, detail });
      }

      function checkEnd() {
        const status = C.gameStatus(state);
        if (status.over) { complete(status); return true; }
        updateStatus();
        return false;
      }

      function commit(move) {
        const before = state;
        const label = C.moveLabel(before, move);
        stack.push({ state: before, history: history.slice(), lastMove, clocks: { ...clocks } });
        if (stack.length > 60) stack.shift();
        state = C.applyMove(before, move);
        history.push(label);
        lastMove = { from: move.from, to: move.to };
        selected = -1; legal = [];
        ctx.sfx.click();
        renderHistory();
        render();
        if (checkEnd()) return;
        if (mode === 'computer' && state.turn === 'b') scheduleAI();
        const now = Date.now();
        if (now - lastSave > 1200) { lastSave = now; ctx.save(); }
      }

      function clickSquare(index) {
        if (!active || over || promoMoves.length) return;
        if (!promo.hidden) return;
        if (mode === 'computer' && state.turn !== 'w') return;
        const piece = state.board[index];
        if (selected >= 0 && legal.some((move) => move.to === index)) {
          const moves = legal.filter((move) => move.to === index);
          if (moves.length > 1 && moves[0].promotion) {
            askPromotion(moves);
            return;
          }
          commit(moves[0]);
          return;
        }
        if (piece && C.colourOf(piece) === state.turn) {
          selected = index;
          legal = C.legalMoves(state, index);
          render();
          if (!legal.length) ctx.setStatus('That piece has no legal moves.', 1300);
        } else {
          selected = -1; legal = [];
          render();
        }
      }

      function askPromotion(moves) {
        promoMoves = moves;
        promoRow.replaceChildren();
        for (const letter of ['Q', 'R', 'B', 'N']) {
          const move = moves.find((item) => item.promotion === letter);
          if (!move) continue;
          const btn = K.button(GLYPH[state.turn][letter.toLowerCase()], '');
          btn.setAttribute('aria-label', 'Promote to ' + letter);
          btn.addEventListener('click', () => { promo.hidden = true; promoMoves = []; commit(move); });
          promoRow.append(btn);
        }
        promo.hidden = false;
        promoTitle.textContent = 'Promote your pawn';
      }

      function scheduleAI() {
        if (mode !== 'computer' || over || state.turn !== 'b') return;
        clearTimeout(aiTimer);
        updateStatus();
        aiTimer = setTimeout(() => {
          if (destroyed || !active || over || mode !== 'computer' || state.turn !== 'b') return;
          const move = C.chooseMove(state, ctx.difficulty, Math.random);
          if (move) commit(move);
        }, 260);
      }

      function setMode(next) {
        if (over) return;
        mode = next;
        clearTimeout(aiTimer);
        resetBoard(true);
        ctx.setStatus(next === 'computer' ? 'You play White. The computer plays Black.' : 'Two players share this device. White starts.', 2000);
        if (mode === 'computer' && state.turn === 'b') scheduleAI();
      }

      function resetBoard(keepLevel) {
        state = C.initial();
        history = []; lastMove = null; selected = -1; legal = []; over = false;
        stack = []; promoMoves = []; promo.hidden = true;
        clocks = { w: 300, b: 300 };
        clearTimeout(aiTimer);
        clearInterval(clockTimer);
        if (!keepLevel) level = 1;
        ctx.setScore(0);
        ctx.setLevel(level);
        renderHistory();
        render();
        updateStatus();
        startClock();
      }

      function startClock() {
        clearInterval(clockTimer);
        clockTimer = setInterval(() => {
          if (!active || over || !clockOn || promoMoves.length) return;
          clocks[state.turn] = Math.max(0, clocks[state.turn] - 1);
          renderClocks();
          if (clocks[state.turn] <= 0) {
            const winner = C.other(state.turn);
            complete({ over: true, winner, reason: 'time forfeit', line: [] });
          }
        }, 1000);
      }

      undoBtn.addEventListener('click', () => {
        if (!active || !stack.length) { ctx.setStatus('Nothing to undo.', 1200); return; }
        clearTimeout(aiTimer);
        let snapshot = stack.pop();
        if (mode === 'computer' && snapshot.state.turn === 'b' && stack.length) snapshot = stack.pop();
        state = snapshot.state;
        history = snapshot.history;
        lastMove = snapshot.lastMove;
        clocks = { ...snapshot.clocks };
        over = false; selected = -1; legal = []; promo.hidden = true; promoMoves = [];
        renderHistory(); render(); updateStatus();
        ctx.setStatus('Move undone.', 1200);
        ctx.save();
      });

      clockBtn.addEventListener('click', () => {
        clockOn = !clockOn;
        clockBtn.setAttribute('aria-pressed', String(clockOn));
        clockBtn.classList.toggle('kc-primary', clockOn);
        if (clockOn) { clocks = { w: 300, b: 300 }; startClock(); }
        renderClocks();
        ctx.setStatus(clockOn ? 'Five-minute clocks started.' : 'Clock disabled.', 1400);
      });

      vsComputer.addEventListener('click', () => setMode('computer'));
      local.addEventListener('click', () => setMode('local'));

      function hydrate(saved) {
        if (!saved || !saved.state || !Array.isArray(saved.state.board) || saved.state.board.length !== 64) return false;
        const board = saved.state.board.map((piece) => typeof piece === 'string' && /^[pnbrqkPNBRQK]$/.test(piece) ? piece : null);
        state = {
          board,
          turn: saved.state.turn === 'b' ? 'b' : 'w',
          castling: typeof saved.state.castling === 'string' ? saved.state.castling.replace(/[^KQkq]/g, '') : '',
          ep: Number.isInteger(saved.state.ep) && saved.state.ep >= 0 && saved.state.ep < 64 ? saved.state.ep : null,
          halfmove: Math.max(0, Number(saved.state.halfmove) || 0),
          fullmove: Math.max(1, Number(saved.state.fullmove) || 1)
        };
        mode = saved.mode === 'local' ? 'local' : 'computer';
        history = Array.isArray(saved.history) ? saved.history.slice(-80).map(String) : [];
        lastMove = saved.lastMove && Number.isInteger(saved.lastMove.from) ? saved.lastMove : null;
        clockOn = Boolean(saved.clockOn);
        clocks = {
          w: Math.max(0, Number(saved.clocks && saved.clocks.w) || 300),
          b: Math.max(0, Number(saved.clocks && saved.clocks.b) || 300)
        };
        level = Math.max(1, Number(saved.level) || 1);
        over = Boolean(saved.over);
        clockBtn.setAttribute('aria-pressed', String(clockOn));
        clockBtn.classList.toggle('kc-primary', clockOn);
        return true;
      }

      const engine = {
        start() {
          if (hydrate(ctx.saved)) {
            renderHistory(); render();
            if (over) statusEl.textContent = 'Saved finished game. Replay from the results screen.';
            else updateStatus();
          } else {
            resetBoard(true);
          }
          active = true;
          ctx.setLevel(level);
          startClock();
          render();
          if (!ctx.saved) ctx.setStatus(mode === 'computer' ? 'You play White. Tap a piece to begin.' : 'Two players share this device.', 2400);
          if (!over && mode === 'computer' && state.turn === 'b') scheduleAI();
        },
        pause() { active = false; clearTimeout(aiTimer); clearInterval(clockTimer); ctx.save(); },
        resume() { active = true; if (!over && clockOn) startClock(); if (!over && mode === 'computer' && state.turn === 'b') scheduleAI(); },
        reset() { clockOn = false; clockBtn.setAttribute('aria-pressed', 'false'); resetBoard(true); active = true; },
        nextLevel() { level++; ctx.setLevel(level); clockOn = false; clockBtn.setAttribute('aria-pressed', 'false'); resetBoard(true); active = true; return true; },
        serialize() {
          return {
            state: { board: state.board.slice(), turn: state.turn, castling: state.castling, ep: state.ep, halfmove: state.halfmove, fullmove: state.fullmove },
            mode, history: history.slice(), lastMove, clockOn, clocks: { ...clocks }, level, over
          };
        },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(aiTimer); clearInterval(clockTimer);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
