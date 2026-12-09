/* 2048 engine: swipe/keys, undo, saved board, win and game-over states. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.Kiro2048Rules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('2048', `
  .tf{display:flex;flex-direction:column;gap:8px;width:100%;max-width:390px;padding:9px;align-items:center}
  .tf-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#e3d7bd}
  .tf-head b{color:#ffe08a}
  .tf-board{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:7px;width:100%;max-width:340px;aspect-ratio:1;padding:8px;border-radius:13px;background:#3a3226;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 12px 30px #0007}
  .tf-cell{position:relative;border-radius:8px;background:#4a4032;display:grid;place-items:center;font:800 clamp(18px,6vw,30px)/1 system-ui,sans-serif;color:#5a4a32;min-width:0;min-height:0}
  .tf-cell span{position:relative;z-index:1;animation:tf-pop .18s ease-out}
  .tf-cell.new span{animation:tf-new .22s ease-out}
  @keyframes tf-pop{from{transform:scale(.82)}to{transform:scale(1)}}
  @keyframes tf-new{from{transform:scale(.2);opacity:0}to{transform:scale(1);opacity:1}}
  .tf-2{background:#eee4d3;color:#6b5a44}.tf-4{background:#ece0c2;color:#6b5a44}
  .tf-8{background:#f2b179;color:#fff}.tf-16{background:#f59563;color:#fff}
  .tf-32{background:#f67c5f;color:#fff}.tf-64{background:#f65e3b;color:#fff}
  .tf-128{background:#edcf72;color:#fff;font-size:clamp(16px,5vw,25px)}.tf-256{background:#edcc61;color:#fff;font-size:clamp(16px,5vw,25px)}
  .tf-512{background:#edc850;color:#fff;font-size:clamp(15px,4.6vw,23px)}.tf-1024{background:#edc53f;color:#fff;font-size:clamp(13px,4vw,20px)}
  .tf-2048{background:#edc22e;color:#fff;box-shadow:0 0 22px #ffe08a88;font-size:clamp(12px,3.6vw,18px)}
  .tf-big{background:#3c3a32;color:#fff;font-size:clamp(11px,3.2vw,16px)}
  .tf-arrows{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;width:150px}
  .tf-arrows button{min-height:40px;font-size:17px}
  .tf-arrows .up{grid-column:2}.tf-arrows .left{grid-column:1;grid-row:2}.tf-arrows .down{grid-column:2;grid-row:2}.tf-arrows .right{grid-column:3;grid-row:2}
  .tf-tools{display:flex;gap:6px;width:100%}
  .tf-tools button{flex:1;min-height:38px;font-size:11px}
  .tf-msg{min-height:1.3em;font-size:11.5px;color:#d8c8a8;text-align:center}
  `);

  globalThis.KiroEngines.register('2048', {
    title: '2048',
    howTo: 'Swipe or use arrow keys. Equal tiles merge once per move and a new tile appears. Reach 2048, then keep going for a higher score. Undo steps back one move.',
    difficulties: [{ id: 'normal', label: 'Classic 4×4' }],
    create(ctx) {
      let board = R.newBoard(Math.random);
      let score = 0, best = 0, won = false, over = false;
      let undoStack = [];
      let active = false, destroyed = false;
      let previousMax = 0;

      const wrap = K.el('div', 'tf');
      const head = K.el('div', 'tf-head');
      const bestEl = K.el('span', '', 'Best tile 2');
      const movesEl = K.el('span', '', 'Moves 0');
      head.append(bestEl, movesEl);
      const boardEl = K.el('div', 'tf-board');
      boardEl.setAttribute('role', 'grid');
      boardEl.setAttribute('aria-label', '2048 board');
      const cells = [];
      for (let i = 0; i < 16; i++) {
        const cell = K.el('div', 'tf-cell');
        cell.setAttribute('role', 'gridcell');
        cells.push(cell); boardEl.append(cell);
      }
      const msg = K.el('p', 'tf-msg', 'Swipe the board or use arrow keys.');
      const tools = K.el('div', 'tf-tools');
      const undoBtn = K.button('Undo', '');
      tools.append(undoBtn);
      const arrows = K.el('div', 'tf-arrows');
      const mk = (label, dir, cls) => { const btn = K.button(label, cls); btn.addEventListener('click', () => shift(dir)); return btn; };
      arrows.append(mk('↑', 'up', 'up'), mk('←', 'left', 'left'), mk('↓', 'down', 'down'), mk('→', 'right', 'right'));
      wrap.append(head, boardEl, msg, tools, arrows);
      ctx.root.append(wrap);

      function render(newIndex) {
        const max = R.highest(board);
        const tileClass = (value) => {
          if (!value) return '';
          if (value <= 2048) return 'tf-' + value;
          return 'tf-big';
        };
        cells.forEach((cell, index) => {
          const value = board[index];
          cell.className = 'tf-cell ' + tileClass(value) + (index === newIndex ? ' new' : '');
          const span = K.el('span', '', value || '');
          cell.replaceChildren(span);
          cell.setAttribute('aria-label', value ? 'Tile ' + value : 'Empty');
        });
        bestEl.textContent = 'Best tile ' + (max || 2);
        movesEl.textContent = 'Moves ' + undoStack.length;
        undoBtn.disabled = !undoStack.length || over;
        ctx.setScore(score);
      }

      function shift(direction) {
        if (!active || over) return;
        const result = R.move(board, direction, Math.random);
        if (!result.moved) return;
        undoStack.push({ board: board.slice(), score, won });
        if (undoStack.length > 24) undoStack.shift();
        board = result.board;
        score += result.score;
        ctx.setScore(score);
        ctx.sfx.click(); K.haptic(5);
        const max = R.highest(board);
        if (max > previousMax) { previousMax = max; }
        if (!won && board.includes(2048)) {
          won = true;
          ctx.sfx.win();
          msg.textContent = '2048 reached! Keep going for a higher score.';
          ctx.setStatus('2048 reached — continuing.', 2600);
        }
        render();
        if (!R.canMove(board)) {
          over = true; active = false;
          undoBtn.disabled = true;
          msg.textContent = 'No moves left. Final score ' + score + '.';
          ctx.finish({
            win: won || max >= 2048,
            score,
            detail: (won ? 'You reached 2048! ' : 'No moves left. ') + 'Best tile ' + max + '.'
          });
        }
        ctx.save();
      }

      undoBtn.addEventListener('click', () => {
        if (!active || !undoStack.length) return;
        const last = undoStack.pop();
        board = last.board; score = last.score; won = last.won; over = false;
        msg.textContent = 'Move undone.';
        render();
        ctx.setStatus('Move undone.', 1200);
        ctx.save();
      });

      const key = (event) => {
        if (!active || over) return;
        const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
        if (map[event.key]) { event.preventDefault(); shift(map[event.key]); }
      };
      document.addEventListener('keydown', key);
      K.swipe(boardEl, (direction) => shift(direction));

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 16 && saved.board.every((v) => Number.isFinite(v) && v >= 0)) {
            board = saved.board.slice();
            score = Math.max(0, Number(saved.score) || 0);
            won = Boolean(saved.won);
            over = Boolean(saved.over);
            previousMax = R.highest(board);
          } else {
            board = R.newBoard(Math.random); score = 0; won = false; over = false;
          }
          active = true;
          render();
          msg.textContent = over ? 'This board has ended. Replay from the results screen.' : (won ? '2048 reached — keep going.' : 'Swipe the board or use arrow keys.');
          ctx.setStatus('Merge tiles to reach 2048.', 2200);
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { board = R.newBoard(Math.random); score = 0; won = false; over = false; undoStack = []; previousMax = 0; active = true; render(); },
        serialize() { return { board: board.slice(), score, won, over }; },
        destroy() { destroyed = true; active = false; document.removeEventListener('keydown', key); wrap.remove(); }
      };
      return engine;
    }
  });
})();
