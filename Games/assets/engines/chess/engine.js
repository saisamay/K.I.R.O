/* Chess engine for the Kiro console. Legal rules and AI in rules.js. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, C = globalThis.KiroChessRules;
  if (!K || !C || !globalThis.KiroEngines) return;

  // Original lathe-inspired silhouettes. Each stamped SVG has its own varnish gradient.
  const FORMS = {
    p: 'M20 16a10 10 0 1 1 16 8c-2 6-1 13 5 20H15c6-7 7-14 5-20a10 10 0 0 1 0-8Z',
    r: 'M12 10h7v7h5v-7h8v7h5v-7h7v15l-6 5c0 7 1 10 5 14H13c4-4 5-7 5-14l-6-5Z',
    b: 'M27 5c2-2 5 0 5 3v2c3 3 6 6 8 10l-6 8-2-2 5-7-3-3-8 11 8 4c0 4 3 9 8 13H14c5-4 8-9 8-13-9-4-7-13 4-21V8c0-1 0-2 1-3Z',
    n: 'M13 44c5-8 4-16 12-22l-7 2-4 6-7-5 5-9 9-7-1-6 9 4c13 2 18 12 17 26l-3 11Z',
    q: 'M12 14l9 10 3-17 5 16 6-16 3 17 7-10-7 21c0 3 2 6 5 9H13c3-3 5-7 5-9Z M10 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M46 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    k: 'M25 2h6v6h7v5h-7v5c8-2 15 0 15 7 0 5-4 9-8 11 0 2 2 6 5 8H13c3-2 5-6 5-8-4-2-8-6-8-11 0-7 7-9 15-7v-5h-7V8h7Z'
  };
  const NAMES = { k:'king', q:'queen', r:'rook', b:'bishop', n:'knight', p:'pawn' };
  let stamp = 0;
  function pieceStamp(type, side) {
    const id = 'kiro-ch-varnish-' + ++stamp;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 56 58');
    svg.setAttribute('class', 'ch-piece');
    svg.setAttribute('aria-hidden', 'true');
    const pale = side === 'w';
    svg.innerHTML = `<defs><linearGradient id="${id}" x1="0" x2="1" y1=".15" y2=".8" gradientUnits="objectBoundingBox">
      <stop stop-color="${pale ? '#fff2bc' : '#9e8a73'}"/><stop offset=".33" stop-color="${pale ? '#e8ba72' : '#665446'}"/>
      <stop offset=".7" stop-color="${pale ? '#b57935' : '#2e2522'}"/><stop offset="1" stop-color="${pale ? '#73401c' : '#160f0e'}"/>
      </linearGradient></defs><ellipse cx="28" cy="51" rx="22" ry="5" fill="#241309" opacity=".31"/>
      <path d="${FORMS[type]} M15 42h26l4 4 2 5-2 2H11l-2-2 2-5Z" fill="url(#${id})" stroke="${pale ? '#7c4c22' : '#231813'}" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M14 46q14 3 28 0m-31 5q17 3 34 0M19 38q9 3 18 0" fill="none" stroke="${pale ? '#ffe6a7' : '#bfa18a'}" stroke-opacity=".62" stroke-width="1.25" stroke-linecap="round"/>
      ${type === 'n' ? '<circle cx="19" cy="16" r="1.65" fill="#21110b"/>' : ''}`;
    return svg;
  }

  K.styles('chess', `
.ch{--ch-grain:repeating-linear-gradient(89deg,#7233091a 0 1px,#ffdfa321 2px,transparent 4px 7px);display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:min(100%,440px);padding:8px;color:#fff0d6;background:linear-gradient(140deg,#25211c,#171411);border:1px solid #9e80534c;border-radius:15px;box-shadow:0 10px 28px #0006}
  .ch-side{display:grid;grid-template-columns:minmax(0,1fr);align-content:center;gap:6px;min-width:0}
  .ch-verified{color:#ffe5b5;font:800 10px/1.2 system-ui,sans-serif;letter-spacing:.07em;text-transform:uppercase}
  .ch-top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:5px}
  .ch-modes{display:flex;gap:4px;flex:1}
  .ch-modes button,.ch-actions button{flex:1;min-width:0;min-height:44px;padding:4px 6px;border-radius:8px;border:1px solid #805b39;color:#f4dbb5;background:#392b21;font:700 11px/1.2 system-ui,sans-serif}
  .ch-modes button[aria-pressed=true],.ch-actions button[aria-pressed=true]{border-color:#e4b978;background:#67482f;color:#fff2d9}
  .ch-clocks{display:flex;gap:4px;font:700 11px/1.25 system-ui,sans-serif;font-variant-numeric:tabular-nums}
  .ch-clocks[hidden],.ch-promo[hidden]{display:none}
  .ch-clock{padding:5px 7px;border-radius:6px;background:#30271e;border:1px solid #664b35;color:#f2d4a8}
  .ch-clock.hot{border-color:#f9d08e;color:#ffe5b1}
  .ch-clock.low{color:#ffa2a1;border-color:#ef6d71}
  .ch-board-wrap{position:relative;width:100%;min-width:0;padding:clamp(3px,1.5vw,7px);border:1px solid #c7985e;border-radius:9px;background:var(--ch-grain),linear-gradient(140deg,#c09052,#6c4327 52%,#b48045);box-shadow:inset 0 0 0 2px #542f1c80,0 3px 0 #4e2c17,0 9px 16px #0007}
  .ch-board{display:grid;grid-template:repeat(8,minmax(0,1fr))/repeat(8,minmax(0,1fr));width:100%;aspect-ratio:1;border:1px solid #52351b;border-radius:3px;overflow:hidden;touch-action:manipulation;container-type:inline-size}
  .ch-sq{position:relative;isolation:isolate;display:grid;place-items:center;border:0;border-radius:0;padding:0;min-width:0;min-height:0;cursor:pointer;background-image:var(--ch-grain),linear-gradient(118deg,#ffffff35,transparent 39%,#32190018 88%)}
  .ch-sq.light{background-color:#dcb880;--coord:#563514}
  .ch-sq.dark{background-color:#9b6540;--coord:#ffe8bb}
  .ch-sq:is([data-file],[data-rank])::after,.ch-sq[data-rank]::before{position:absolute;font:750 clamp(5px,2.15cqi,11px)/1 system-ui,sans-serif;color:var(--coord);z-index:3;pointer-events:none}
  .ch-sq[data-file]::after{content:attr(data-file);right:2px;bottom:2px}
  .ch-sq[data-rank]::before{content:attr(data-rank);left:2px;top:2px}
  .ch-piece{width:89%;height:89%;pointer-events:none;z-index:2}
  .ch-sq.sel{box-shadow:inset 0 0 0 3px #ffe080}
  .ch-sq.last{background-image:linear-gradient(#ffe2816b,#ffe2816b),var(--ch-grain)}
  .ch-sq.check{box-shadow:inset 0 0 0 3px #f65b69;background-color:#ab4249;--coord:#fff}
  .ch-sq:focus-visible{outline:3px solid #fcedbc;outline-offset:-3px}
  .ch-sq .dot{position:absolute;width:27%;height:27%;z-index:1;border-radius:50%;background:#234b329c;box-shadow:0 0 0 1px #fbf3cc80 inset;pointer-events:none}
  .ch-sq .cap{position:absolute;inset:3%;z-index:1;border:3px solid #1f553f;border-radius:50%;pointer-events:none}
  .ch-status{margin:0;padding:6px 8px;border-radius:8px;background:#f4e1c4;color:#392919;border-left:3px solid #c48a45;font:750 12px/1.3 system-ui,sans-serif}
  .ch-history{max-height:60px;overflow:auto;border:1px solid #664c34;border-radius:8px;background:#221a14;padding:5px 7px;font:600 10px/1.3 system-ui,sans-serif;color:#e6c69a;scrollbar-width:thin}
  .ch-history h4{font-size:9px;letter-spacing:.09em;text-transform:uppercase;margin:0 0 3px}
  .ch-history.is-empty{display:none}
  .ch-history ol{margin:0;padding:0;display:flex;flex-wrap:wrap;gap:3px 8px;list-style-position:inside}
  .ch-history li{white-space:nowrap}
  .ch-actions{display:flex;gap:5px}
  .ch-promo{position:absolute;inset:0;z-index:4;display:grid;place-content:center;justify-items:center;gap:8px;background:#1b110de9;border-radius:8px;padding:8px;color:#ffe7bf;text-align:center}
  .ch-promo h4{margin:0;font-size:14px}
  .ch-promo div{display:flex;gap:4px}
  .ch-promo button{display:grid;place-items:center;width:clamp(28px,10vw,52px);min-height:40px;padding:3px;line-height:1;background:#80603f;border:1px solid #d3a16f;border-radius:7px}
  #game-dialog .kc-stage:has(> .ch){container:kiro-chess-stage / size}
  @container kiro-chess-stage (height < 540px){
    .ch-board-wrap{width:min(100%,max(135px,calc(100cqh - 126px)));justify-self:center}
    .ch-side{grid-template-columns:repeat(2,minmax(0,1fr))}
    .ch-top{grid-area:1/1}.ch-actions{grid-area:1/2;align-self:start}
    .ch-status{grid-area:2/1}.ch-history{grid-area:2/2;max-height:36px}
  }
  @media (orientation:landscape) and (max-height:600px){
    .ch{grid-template-columns:minmax(94px,min(57%,calc(100cqh - 20px))) minmax(0,1fr);width:min(100%,610px)}
    .ch-board-wrap{width:100%}
  }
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
      const challenge = ctx.verified;
      const verified = challenge != null && challenge !== false;
      const maxMoves = 60;
      if (verified && (challenge.gameId !== 'chess' ||
          (challenge.rulesVersion != null && challenge.rulesVersion !== 1) ||
          !['easy', 'medium'].includes(challenge.difficulty) ||
          !Number.isInteger(challenge.seed) || challenge.seed < 0 || challenge.seed > 0xffffffff ||
          (challenge.maxActions != null && challenge.maxActions !== maxMoves) ||
          (challenge.level != null && challenge.level !== 1))) {
        throw new TypeError('Invalid verified Chess challenge');
      }
      const difficulty = verified ? challenge.difficulty : ctx.difficulty;
      const random = verified ? K.rng('chess:verified-v1:' + difficulty + ':' + challenge.seed) : Math.random;
      const moves = [];
      let verifiedStarted = false;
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
      clockWrap.setAttribute('aria-label', 'Five minute clocks');
      const clockW = K.el('span', 'ch-clock', '5:00');
      const clockB = K.el('span', 'ch-clock', '5:00');
      clockWrap.append(clockW, clockB);
      if (verified) top.append(K.el('span', 'ch-verified', 'Verified round · Solo vs Kiro'));
      else top.append(modes, clockWrap);

      const boardWrap = K.el('div', 'ch-board-wrap');
      const boardEl = K.el('div', 'ch-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', 'Chess board');
      const cells = [];
      const stampedPieces = Array(64);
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
      const historyLabel = K.el('h4', '', 'Move history');
      historyEl.setAttribute('aria-label', 'Move history');
      const historyList = document.createElement('ol');
      historyEl.append(historyLabel, historyList);
      const actions = K.el('div', 'ch-actions');
      const undoBtn = K.button('Undo', '');
      const clockBtn = K.button('Clock', '');
      clockBtn.setAttribute('aria-pressed', 'false');
      actions.append(undoBtn, clockBtn);
      statusEl.setAttribute('role', 'status');
      const side = K.el('div', 'ch-side');
      side.append(top, statusEl, historyEl);
      if (!verified) side.append(actions);
      wrap.append(boardWrap, side);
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
        historyEl.classList.toggle('is-empty', !history.length);
        history.slice(-80).forEach((label) => {
          const li = K.el('li', '', label);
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
          if (stampedPieces[i] !== piece) {
            if (piece) square.replaceChildren(pieceStamp(C.typeOf(piece), C.colourOf(piece)));
            else square.replaceChildren();
            stampedPieces[i] = piece;
          }
          square.querySelector('.dot,.cap')?.remove();
          const coordinate = C.squareName(i);
          if (coordinate[1] === '1') square.dataset.file = coordinate[0];
          if (coordinate[0] === 'a') square.dataset.rank = coordinate[1];
          square.classList.toggle('sel', i === selected);
          square.classList.toggle('last', Boolean(lastMove) && (i === lastMove.from || i === lastMove.to));
          square.classList.toggle('check', i === checkSquare);
          const target = legal.find((move) => move.to === i);
          if (target) {
            const marker = K.el('span', target.captured || target.ep ? 'cap' : 'dot', '');
            square.append(marker);
          }
          square.setAttribute('aria-label', C.squareName(i) + (piece ? ', ' + (C.colourOf(piece) === 'w' ? 'white ' : 'black ') + NAMES[C.typeOf(piece)] : ', empty'));
        }
        vsComputer.setAttribute('aria-pressed', String(mode === 'computer'));
        local.setAttribute('aria-pressed', String(mode === 'local'));
        renderClocks();
      }

      function updateStatus() {
        if (over) return;
        const turnName = state.turn === 'w' ? 'White' : 'Black';
        const check = C.inCheck(state, state.turn) ? ' · check!' : '';
        if (mode === 'computer' && state.turn === 'b') statusEl.textContent = (verified ? 'Kiro thinking…' : 'Computer thinking…') + check;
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
          else if (winner === 'w') { win = true; score = difficulty === 'hard' ? 240 : 200; }
          else { win = false; score = 0; }
        } else if (verified && status.reason === 'move limit') {
          detail = 'Round ended at the move limit. No points earned.';
        } else {
          detail = 'Draw by ' + status.reason + '.';
          win = false; score = 70;
        }
        statusEl.textContent = detail;
        ctx.setStatus(detail);
        ctx.sfx[win ? 'win' : 'bad']();
        const result = { win, score, level, detail };
        if (verified) result.proof = { actions: moves.slice() };
        ctx.finish(result);
      }

      function checkEnd() {
        const status = C.gameStatus(state);
        if (status.over) { complete(status); return true; }
        if (verified && state.turn === 'w' && moves.length === maxMoves) {
          complete({ reason: 'move limit' }); return true;
        }
        updateStatus();
        return false;
      }

      function commit(move) {
        const before = state;
        const label = C.moveLabel(before, move);
        if (!verified) {
          stack.push({ state: before, history: history.slice(), lastMove, clocks: { ...clocks } });
          if (stack.length > 60) stack.shift();
        } else if (before.turn === 'w') {
          moves.push(C.squareName(move.from) + C.squareName(move.to) + (move.promotion || '').toLowerCase());
        }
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
        if (!verified && now - lastSave > 1200) { lastSave = now; ctx.save(); }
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
          const btn = K.button('', '');
          btn.append(pieceStamp(letter.toLowerCase(), state.turn));
          btn.setAttribute('aria-label', 'Promote to ' + letter);
          btn.addEventListener('click', () => {
            if (verified && (!active || destroyed || over || !promoMoves.includes(move))) return;
            promo.hidden = true; promoMoves = []; commit(move);
          });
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
          const move = C.chooseMove(state, difficulty, random);
          if (move) commit(move);
        }, 260);
      }

      function setMode(next) {
        if (verified || over) return;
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
        if (!verified) startClock();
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
        if (verified) return;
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
        if (verified) return;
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
          if (verified) {
            if (verifiedStarted) return;
            verifiedStarted = true;
            active = true;
            resetBoard(true);
            ctx.setStatus('You play White. Tap a piece to begin your solo round against Kiro.', 2400);
            return;
          }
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
        pause() { active = false; clearTimeout(aiTimer); clearInterval(clockTimer); if (!verified) ctx.save(); },
        resume() { active = true; if (!over && clockOn) startClock(); if (!over && mode === 'computer' && state.turn === 'b') scheduleAI(); },
        reset() { if (verified) return false; clockOn = false; clockBtn.setAttribute('aria-pressed', 'false'); resetBoard(true); active = true; },
        nextLevel() { if (verified) return false; level++; ctx.setLevel(level); clockOn = false; clockBtn.setAttribute('aria-pressed', 'false'); resetBoard(true); active = true; return true; },
        serialize() {
          if (verified) return null;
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
