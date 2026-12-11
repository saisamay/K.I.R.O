/* Match Three engine: tap/swipe swaps, cascades, move limits and targets. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroMatchThreeRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const GEMS = [
    { glyph: '●', cls: 'mt-g1' },
    { glyph: '◆', cls: 'mt-g2' },
    { glyph: '▲', cls: 'mt-g3' },
    { glyph: '★', cls: 'mt-g4' },
    { glyph: '✦', cls: 'mt-g5' },
    { glyph: '⬢', cls: 'mt-g6' }
  ];
  const MOVES = { easy: 26, medium: 22, hard: 18, normal: 22 };

  K.styles('match-three', `
  .mt{display:flex;flex-direction:column;gap:7px;width:100%;max-width:420px;padding:9px;align-items:center}
  .mt-head{display:flex;justify-content:space-between;gap:8px;width:100%;font-size:11px;color:#e3d3e6}
  .mt-head b{color:#ffd6ee}
  .mt-target{width:100%}
  .mt-bar{height:7px;border-radius:4px;background:#2c1c33;overflow:hidden;margin-top:3px}
  .mt-bar i{display:block;height:100%;width:0;border-radius:4px;background:linear-gradient(90deg,#ff6f91,#ffd166);transition:width .3s}
  .mt-board{position:relative;display:grid;grid-template-columns:repeat(8,1fr);gap:3px;width:100%;max-width:350px;aspect-ratio:1;padding:6px;border-radius:13px;background:#24172e;border:1px solid #443050;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 12px 28px #0008}
  .mt-cell{position:relative;min-width:0;min-height:0;border-radius:7px;background:#1a1022;display:grid;place-items:center;overflow:hidden}
  .mt-gem{position:absolute;inset:5%;border-radius:7px;display:grid;place-items:center;font:700 clamp(13px,4.6vw,21px)/1 system-ui,sans-serif;color:#fff9;text-shadow:0 1px 2px #0008;transition:transform .12s,box-shadow .12s;box-shadow:0 2px 4px #0007 inset,0 -2px 3px #ffffff20 inset}
  .mt-g1{background:radial-gradient(circle at 32% 26%,#ff9ab0,#c62d52)}
  .mt-g2{background:radial-gradient(circle at 32% 26%,#9ec8ff,#2e5bc6)}
  .mt-g3{background:radial-gradient(circle at 32% 26%,#9ff0c0,#1f8a5a)}
  .mt-g4{background:radial-gradient(circle at 32% 26%,#ffe9a0,#b88a1f)}
  .mt-g5{background:radial-gradient(circle at 32% 26%,#ddb0ff,#7a3fb0)}
  .mt-g6{background:radial-gradient(circle at 32% 26%,#9fe8e8,#1f7a8a)}
  .mt-cell.sel .mt-gem{transform:scale(.9);box-shadow:0 0 0 3px #fff,0 0 14px #fff8}
  .mt-cell.flash .mt-gem{animation:mt-pop .34s ease-out}
  @keyframes mt-pop{0%{transform:scale(1)}40%{transform:scale(1.22);filter:brightness(1.8)}100%{transform:scale(0)}}
  .mt-cell.bad{animation:mt-shake .3s}
  @keyframes mt-shake{0%,100%{transform:translateX(0)}30%{transform:translateX(-4px)}70%{transform:translateX(4px)}}
  .mt-msg{font-size:11.5px;color:#d9c6dd;text-align:center;min-height:1.3em}
  .mt-msg.good{color:#9ff0c8}.mt-msg.bad{color:#ffb4c3}
  .mt-foot{display:flex;justify-content:space-between;width:100%;font-size:10.5px;color:#c8b3ce}
  .mt-foot b{color:#ffe0a8}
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
      let level = 1;
      let board = R.newBoard(Math.random);
      let score = 0, moves = MOVES[ctx.difficulty] || 22;
      let target = Math.round(R.scoreFor(ctx.difficulty) * (1 + (level - 1) * 0.22));
      let selected = -1;
      let busy = false, active = false, destroyed = false, done = false;
      let flashTimer = 0, revertTimer = 0;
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
        const cell = K.el('div', 'mt-cell');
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
          const gem = K.el('div', 'mt-gem ' + GEMS[(value - 1) % GEMS.length].cls, GEMS[(value - 1) % GEMS.length].glyph);
          cell.append(gem);
          cell.setAttribute('aria-label', 'Gem ' + value);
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
          board = R.shuffle(board, Math.random);
          render();
          setMsg('No moves left on the board — gems reshuffled.');
        }
        busy = false;
        if (!done && score >= target) {
          finish(true);
        } else if (!done && moves <= 0) {
          finish(false);
        }
        ctx.save();
      }

      function resolveBoard(next, firstCleared) {
        const result = R.resolve(next, Math.random);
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
          const before = board.slice();
          board = swapped.board;
          render();
          cells[a].classList.add('bad'); cells[b].classList.add('bad');
          ctx.sfx.bad(); K.haptic(16);
          setMsg('That swap does not make a line of three.', 'bad');
          revertTimer = setTimeout(() => {
            if (destroyed) return;
            board = before;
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
        setTimeout(() => {
          if (destroyed) return;
          ctx.finish({ win, score, level, detail });
        }, 420);
      }

      function newRun(nextLevel, keepBoard) {
        level = nextLevel;
        score = 0;
        moves = MOVES[ctx.difficulty] || 22;
        target = Math.round(R.scoreFor(ctx.difficulty) * (1 + (level - 1) * 0.22));
        selected = -1; busy = false; done = false; pointerStart = null;
        clearTimeout(flashTimer); clearTimeout(revertTimer);
        cells.forEach((cell) => cell.classList.remove('flash', 'bad', 'sel'));
        if (!keepBoard) board = R.newBoard(Math.random);
        ctx.setLevel(level);
        ctx.setScore(0);
        setMsg('Tap two adjacent gems, or swipe one.');
        render();
      }

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 64 && saved.board.every((value) => Number.isInteger(value) && value >= 1 && value <= R.TYPES)) {
            board = saved.board.slice();
            score = Math.max(0, Number(saved.score) || 0);
            moves = Math.max(0, Number(saved.moves) || 0);
            level = Math.max(1, Number(saved.level) || 1);
            target = Math.max(1, Number(saved.target) || Math.round(R.scoreFor(ctx.difficulty)));
            done = Boolean(saved.done);
            if (done) newRun(level + 1);
            else { render(); setMsg('Saved board restored.'); }
          } else {
            newRun(1);
          }
          active = true;
          ctx.setLevel(level);
          if (!ctx.saved) ctx.setStatus('Swap adjacent gems to clear lines and reach the target.', 2400);
        },
        pause() { active = false; clearTimeout(flashTimer); clearTimeout(revertTimer); if (awaitingResolve) { awaitingResolve = false; resumeResolve = true; } busy = false; ctx.save(); },
        resume() { active = true; if (resumeResolve) { resumeResolve = false; afterResolve(); } else if (!done && score >= target) finish(true); else if (!done && moves <= 0) finish(false); },
        reset() { newRun(level); active = true; },
        nextLevel() { newRun(level + 1); active = true; return true; },
        serialize() { return { board: board.slice(), score, moves, target, level, done }; },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(flashTimer); clearTimeout(revertTimer);
          offDown(); offUp();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
