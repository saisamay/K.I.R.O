/* Match Three engine: tap/swipe swaps, cascades, move limits and targets. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroMatchThreeRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const GEMS = ['Ruby', 'Sapphire', 'Emerald', 'Amber', 'Amethyst', 'Aquamarine'];
  const MOVES = { easy: 26, medium: 22, hard: 18, normal: 22 };

  K.styles('match-three', `
  .mt{box-sizing:border-box;display:grid;gap:7px;width:min(100%,448px);padding:clamp(6px,2vw,13px);color:#fff3c4;background:radial-gradient(ellipse at 50% 15%,#54a7b8 0,transparent 56%),linear-gradient(180deg,#184957,#156e7c 62%,#133742);border-radius:12px}
  .mt-head,.mt-foot{display:flex;justify-content:space-between;gap:7px;font-weight:800;font-size:clamp(11px,3.3vw,15px);color:#fff4ce}
  .mt-head span,.mt-target{padding:4px 9px;border:1px solid #deb26c;border-radius:9px;background:linear-gradient(#624321,#392617);box-shadow:inset 0 1px #fff5,0 2px 4px #11262b80}
  .mt-target{font-size:11px;font-weight:800}
  .mt-bar{height:6px;border-radius:5px;background:#1e1d1d;overflow:hidden;margin:3px 0 1px}
  .mt-bar i{display:block;height:100%;width:0;border-radius:5px;background:linear-gradient(90deg,#e78f29,#fff187);transition:width .3s}
  .mt-board{box-sizing:border-box;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));gap:2px;width:min(100%,min(390px,max(188px,calc(100svh - 345px))));aspect-ratio:1;margin-inline:auto;padding:5px;border-radius:11px;border:2px solid #e9ba71;background:#236570;touch-action:none;user-select:none;box-shadow:0 6px 16px #122633b0,inset 0 0 9px #123844}
  .mt-cell{position:relative;min-width:0;min-height:0;border-radius:4px;background:#163e4c8a;display:grid;place-items:center}
  .mt-cell:nth-child(4n+1),.mt-cell:nth-child(4n+3){background:#74b9c14f}
  .mt-gem{position:absolute;inset:4%;clip-path:var(--cut);background:linear-gradient(143deg,#fff9 0 15%,transparent 21% 39%,#fff4 41% 47%,transparent 54% 61%,#19113e50 64% 74%,transparent 78%),linear-gradient(145deg,var(--light),var(--mid) 54%,var(--dark) 95%);transition:transform .12s,filter .12s}
  .mt-gem::after{content:"";position:absolute;inset:15%;clip-path:var(--cut);background:linear-gradient(145deg,#fff5,transparent 43%,#11184266 52%,transparent 77%)}
  .mt-g1{--light:#ffb6c4;--mid:#f54867;--dark:#9c174b;--cut:polygon(18% 0,82% 0,100% 18%,100% 79%,78% 100%,22% 100%,0 79%,0 18%)}
  .mt-g2{--light:#a9f6ff;--mid:#31bfff;--dark:#1444b0;--cut:polygon(50% 0,100% 45%,50% 100%,0 45%)}
  .mt-g3{--light:#dcff95;--mid:#5adb45;--dark:#116338;--cut:polygon(0 17%,100% 17%,100% 78%,82% 100%,17% 100%,0 81%)}
  .mt-g4{--light:#fff49a;--mid:#ffbd28;--dark:#ac4b07;--cut:polygon(26% 2%,74% 2%,100% 30%,100% 70%,74% 98%,26% 98%,0 70%,0 30%)}
  .mt-g5{--light:#ffccff;--mid:#d56de9;--dark:#762eb3;--cut:polygon(50% 0,99% 25%,84% 88%,50% 100%,16% 88%,1% 25%)}
  .mt-g6{--light:#bdffff;--mid:#20dcc4;--dark:#12628a;--cut:ellipse(46% 49% at 50% 50%)}
  .mt-cell.sel{z-index:1;outline:2px solid #fff5b2;box-shadow:0 0 14px #fff4a9}
  .mt-cell.sel .mt-gem{transform:scale(.87);filter:brightness(1.35)}
  .mt-cell.flash .mt-gem{animation:mt-pop .34s ease-out}
  @keyframes mt-pop{0%{transform:scale(1)}40%{transform:scale(1.18);filter:brightness(1.8)}100%{transform:scale(.30);opacity:.16}}
  .mt-cell.bad{animation:mt-shake .3s}
  @keyframes mt-shake{0%,100%{transform:translateX(0)}30%{transform:translateX(-4px)}70%{transform:translateX(4px)}}
  .mt-msg{margin:0;font-size:12px;color:#fffcdb;text-align:center;min-height:1.3em}
  .mt-msg.good{color:#dbff9c}.mt-msg.bad{color:#ffe0e0}
  .mt-foot{font-size:11px}
  @media (orientation:landscape) and (max-height:550px){.mt{grid-template-columns:158px minmax(0,1fr);align-items:start}.mt-board{grid-column:2;grid-row:1 / span 4;width:min(100%,clamp(112px,calc(100svh - 174px),340px))}.mt-head,.mt-target,.mt-msg,.mt-foot{grid-column:1}}
  @media(prefers-reduced-motion:reduce){.mt-gem,.mt-bar i{transition:none}.mt-cell.bad,.mt-cell.flash .mt-gem{animation:none}}
  `);

  globalThis.KiroEngines.register('match-three', {
    title: 'Match Three',
    howTo: 'Tap a gem then tap an adjacent gem, or swipe a gem, to swap. A swap must create a line of three or more. Cascades multiply your score. Reach the target score before your moves run out.',
    difficulties: [
      { id: 'easy', label: 'Easy · 26 moves' },
      { id: 'medium', label: 'Medium · 22 moves' },
      { id: 'hard', label: 'Hard · 18 moves' }
    ],
    create(ctx) {
      const challenge = ctx.verified?.challenge || ctx.verified;
      const verified = challenge && typeof challenge.sessionId === 'string' &&
        Number.isInteger(challenge.seed) && challenge.seed >= 0 && challenge.seed <= 0xffffffff &&
        ['easy', 'medium', 'hard'].includes(challenge.difficulty) &&
        Number.isInteger(challenge.level) && challenge.level >= 1 && challenge.level <= 20;
      const difficulty = verified ? challenge.difficulty : ctx.difficulty;
      const swaps = [];
      let level = verified ? challenge.level : 1;
      let rng = Math.random;
      let board = verified ? R.empty() : R.newBoard(rng);
      let score = 0, moves = MOVES[difficulty] || 22;
      let target = Math.round(R.scoreFor(difficulty) * (1 + (level - 1) * 0.22));
      let selected = -1;
      let busy = false, active = false, destroyed = false, done = false;
      let flashTimer = 0, revertTimer = 0, finishTimer = 0;
      let rejectedBoard = null;
      let pointerStart = null;
      let lastGain = 0;
      let awaitingResolve = false;
      let resumeResolve = false;
      let suppressClick = 0;

      const wrap = K.el('div', 'mt');
      const head = K.el('div', 'mt-head');
      const movesEl = K.el('span', '', 'Moves 22');
      const scoreEl = K.el('span', '', 'Score 0');
      head.append(movesEl, scoreEl);
      const targetWrap = K.el('div', 'mt-target');
      const targetText = K.el('span', '', 'Target 0');
      const bar = K.el('div', 'mt-bar');
      const fill = K.el('i', '');
      bar.append(fill);
      targetWrap.append(targetText, bar);
      const boardEl = K.el('div', 'mt-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', 'Match three board');
      const cells = [];
      for (let index = 0; index < 64; index++) {
        const cell = K.el('button', 'mt-cell');
        cell.type = 'button';
        cell.style.border = '0';
        cell.style.padding = '0';
        cell.dataset.index = String(index);
        cell.addEventListener('click', () => { if (Date.now() >= suppressClick) tapCell(index); });
        cells.push(cell); boardEl.append(cell);
      }
      const msg = K.el('p', 'mt-msg', 'Swap two adjacent gems to make a line.');
      const foot = K.el('div', 'mt-foot');
      const progress = K.el('span', '', 'Objective: 0 / 0');
      const best = K.el('span', '', 'Level 1');
      foot.append(progress, best);
      wrap.append(head, targetWrap, boardEl, msg, foot);
      ctx.root.append(wrap);

      function render() {
        cells.forEach((cell, index) => {
          const value = board[index];
          cell.replaceChildren();
          cell.classList.remove('sel');
          if (!value) return;
          const gem = K.el('div', 'mt-gem mt-g' + value);
          cell.append(gem);
          cell.setAttribute('aria-label', GEMS[value - 1]);
        });
        if (selected >= 0 && cells[selected]) cells[selected].classList.add('sel');
        movesEl.textContent = 'Moves ' + moves;
        scoreEl.textContent = 'Score ' + score;
        targetText.textContent = 'Target ' + target;
        const percent = Math.min(100, Math.round(score / target * 100));
        fill.style.width = percent + '%';
        progress.textContent = 'Objective: ' + score + ' / ' + target;
        best.textContent = 'Level ' + level;
        ctx.setScore(score);
      }

      function setMsg(text, tone) {
        msg.textContent = text;
        msg.className = 'mt-msg' + (tone ? ' ' + tone : '');
      }

      function clearFlash() {
        clearTimeout(flashTimer);
        cells.forEach((cell) => cell.classList.remove('flash', 'bad'));
      }

      function afterResolve() {
        if (destroyed) return;
        awaitingResolve = false;
        if (!R.hasMove(board)) {
          board = R.shuffle(board, rng);
          render();
          setMsg('No moves left on the board — gems reshuffled.');
        }
        busy = false;
        if (!done && score >= target) {
          finish(true);
        } else if (!done && moves <= 0) {
          finish(false);
        }
        if (!verified) ctx.save();
      }

      function resolveBoard(next, firstCleared) {
        const result = R.resolve(next, rng);
        board = result.board;
        score += result.gained;
        lastGain = result.gained;
        render();
        if (firstCleared && firstCleared.length) {
          firstCleared.forEach((index) => { if (cells[index]) cells[index].classList.add('flash'); });
        }
        if (result.cascades > 1) setMsg('Cascade ×' + result.cascades + ' · +' + result.gained, 'good');
        else setMsg('Match cleared · +' + result.gained, 'good');
        ctx.sfx[result.cascades > 1 ? 'win' : 'good'](); K.haptic(9);
        flashTimer = setTimeout(() => {
          cells.forEach((cell) => cell.classList.remove('flash'));
          afterResolve();
        }, 340);
        awaitingResolve = true;
      }

      function trySwap(a, b) {
        if (!active || busy || done) return;
        const swapped = R.swap(board, a, b);
        if (!swapped.ok) return;
        const found = R.matches(swapped.board);
        if (!found.size) {
          /* Show the rejected swap briefly, then restore. */
          busy = true;
          rejectedBoard = board.slice();
          board = swapped.board;
          render();
          cells[a].classList.add('bad'); cells[b].classList.add('bad');
          ctx.sfx.bad(); K.haptic(16);
          setMsg('That swap does not make a line of three.', 'bad');
          revertTimer = setTimeout(() => {
            if (destroyed) return;
            board = rejectedBoard;
            rejectedBoard = null;
            cells.forEach((cell) => cell.classList.remove('bad'));
            busy = false;
            selected = -1;
            render();
          }, 260);
          return;
        }
        busy = true;
        selected = -1;
        moves--;
        if (verified) swaps.push([a, b]);
        board = swapped.board;
        render();
        const cleared = Array.from(found);
        resolveBoard(board, cleared);
      }

      function tapCell(index) {
        if (!active || busy || done) return;
        if (selected < 0) {
          selected = index;
          render();
          setMsg('Selected. Tap an adjacent gem to swap.');
          return;
        }
        if (selected === index) { selected = -1; render(); return; }
        const r1 = Math.floor(selected / 8), c1 = selected % 8, r2 = Math.floor(index / 8), c2 = index % 8;
        if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) {
          selected = index;
          render();
          setMsg('Choose a gem adjacent to the selection.');
          return;
        }
        const a = selected;
        selected = -1;
        trySwap(a, index);
      }

      function pointDown(event) {
        if (!active || busy || done) return;
        const target = event.target.closest && event.target.closest('.mt-cell');
        if (!target) return;
        event.preventDefault();
        pointerStart = { index: Number(target.dataset.index), x: event.clientX, y: event.clientY };
      }

      function pointUp(event) {
        if (!pointerStart || !active || busy || done) { pointerStart = null; return; }
        const origin = pointerStart;
        const start = origin.index;
        pointerStart = null;
        const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) {
          tapCell(start);
          suppressClick = Date.now() + 320;
          return;
        }
        suppressClick = Date.now() + 320;
        const r = Math.floor(start / 8), c = start % 8;
        const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? [0, 1] : [0, -1]) : (dy > 0 ? [1, 0] : [-1, 0]);
        const nr = r + direction[0], nc = c + direction[1];
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) return;
        selected = -1;
        trySwap(start, nr * 8 + nc);
      }

      const offDown = K.listen(boardEl, 'pointerdown', pointDown);
      const offUp = K.listen(document, 'pointerup', pointUp);

      function finish(win) {
        if (done) return;
        done = true; active = false; busy = true;
        clearTimeout(flashTimer); clearTimeout(revertTimer);
        const detail = win
          ? 'Reached ' + score + ' of ' + target + ' with ' + Math.max(0, moves) + ' moves to spare.'
          : 'The move limit ran out at ' + score + ' of ' + target + '.';
        setMsg(detail, win ? 'good' : 'bad');
        ctx.setStatus(detail);
        ctx.sfx[win ? 'win' : 'bad']();
        const finished = { win, score, level, detail };
        if (verified) finished.proof = { actions: swaps.map(pair => pair.slice()) };
        finishTimer = setTimeout(() => {
          if (!destroyed) ctx.finish(finished);
        }, 420);
      }

      function newRun(nextLevel, keepBoard) {
        level = nextLevel;
        score = 0;
        moves = MOVES[difficulty] || 22;
        target = Math.round(R.scoreFor(difficulty) * (1 + (level - 1) * 0.22));
        selected = -1; busy = false; done = false; pointerStart = null;
        clearTimeout(flashTimer); clearTimeout(revertTimer); clearTimeout(finishTimer);
        rejectedBoard = null; awaitingResolve = false; resumeResolve = false;
        if (verified) { rng = K.rng(challenge.seed); swaps.length = 0; }
        cells.forEach((cell) => cell.classList.remove('flash', 'bad', 'sel'));
        if (!keepBoard) board = R.newBoard(rng);
        ctx.setLevel(level);
        ctx.setScore(0);
        setMsg('Tap two adjacent gems, or swipe one.');
        render();
      }

      const engine = {
        start() {
          const saved = verified ? null : ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 64 && saved.board.every((value) => Number.isInteger(value) && value >= 1 && value <= R.TYPES)) {
            board = saved.board.slice();
            score = Math.max(0, Number(saved.score) || 0);
            moves = Math.max(0, Number(saved.moves) || 0);
            level = Math.max(1, Number(saved.level) || 1);
            target = Math.max(1, Number(saved.target) || Math.round(R.scoreFor(difficulty)));
            done = Boolean(saved.done);
            if (done) newRun(level + 1);
            else { render(); setMsg('Saved board restored.'); }
          } else {
            newRun(verified ? challenge.level : 1);
          }
          active = true;
          ctx.setLevel(level);
          if (!saved) ctx.setStatus(verified ? 'Verified round · score confirmed at the end.' : 'Swap adjacent gems to clear lines and reach the target.', 2400);
        },
        pause() {
          active = false; clearTimeout(flashTimer); clearTimeout(revertTimer);
          if (rejectedBoard) { board = rejectedBoard; rejectedBoard = null; selected = -1; clearFlash(); render(); }
          if (awaitingResolve) { awaitingResolve = false; resumeResolve = true; }
          busy = false; pointerStart = null;
          if (!verified) ctx.save();
        },
        resume() { active = true; if (resumeResolve) { resumeResolve = false; afterResolve(); } else if (!done && score >= target) finish(true); else if (!done && moves <= 0) finish(false); },
        reset() { newRun(level); active = true; },
        nextLevel() { if (verified) return false; newRun(level + 1); active = true; return true; },
        serialize() { return { board: board.slice(), score, moves, target, level, done }; },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(flashTimer); clearTimeout(revertTimer); clearTimeout(finishTimer);
          offDown(); offUp();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
