/* 2048 engine: swipe/keys, undo, saved board, win and game-over states. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.Kiro2048Rules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('2048', `
  .tf{--grain:repeating-linear-gradient(86deg,#62311816 0px,transparent 2px 8px,#ffd89418 10px,transparent 12px 20px);position:relative;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;gap:9px;width:min(100%,400px);padding:12px;border:1px solid #cc9a5c65;border-radius:18px;color:#ffe6b9;background:var(--grain),radial-gradient(ellipse at 35% 0%,#9d6035,#482516 72%);box-shadow:inset 0 1px 1px #ffe7b150,0 12px 34px #0006;container-type:inline-size}
  .tf-side{display:contents}
  .tf-head{grid-row:1;display:flex;gap:6px;width:100%;align-items:stretch;font:700 11px/1.15 system-ui,sans-serif}
  .tf-brand{margin-right:auto;font:900 clamp(28px,12cqi,48px)/1 Georgia,serif;letter-spacing:-.065em;color:#ffc888;text-shadow:0 2px #985222,0 4px #44200e,0 6px 8px #260f08}
  .tf-head span{display:grid;place-items:center;padding:5px 8px;border:1px solid #d1976266;border-radius:7px;background:linear-gradient(#53311f,#6d4329);box-shadow:inset 0 2px 4px #2a130a88,0 1px 1px #deb47c77;text-align:center}
  .tf-board{grid-row:2;container-type:inline-size;width:100%;aspect-ratio:1;display:grid;grid-template:repeat(4,minmax(0,1fr))/repeat(4,minmax(0,1fr));gap:clamp(4px,1.7cqi,8px);padding:clamp(5px,2.3cqi,10px);border-radius:13px;border:2px solid #be8558;background:var(--grain),linear-gradient(135deg,#59321f,#8b5532);touch-action:none;user-select:none;box-shadow:inset 0 3px 9px #240f08,0 5px 0 #482318,0 8px 17px #1b0b08a8}
  .tf-cell{border-radius:13%;background:var(--grain),linear-gradient(145deg,#59351f,#7a492d);display:grid;place-items:center;min-width:0;min-height:0;box-shadow:inset 0 3px 5px #2c150dbb,0 1px 1px #d9aa7355;color:var(--ink,#442010);font:800 clamp(12px,8.6cqi,34px)/1 Georgia,serif}
  .tf-cell[class*=tf-]:not([aria-label="Empty"]){background:var(--grain),linear-gradient(146deg,var(--shine,#ffdcac),var(--face,#ca8644) 72%,var(--shade,#8f481f));box-shadow:inset 0 0 0 1px #fff6cf40,inset 0 2px 3px #fff1bc82,inset 0 -3px #5a221a56,0 2px 3px #321507b8;text-shadow:0 1px #ffefc650}
  #game-dialog .tf-cell span,.tf-cell span{color:var(--ink,#442010);font:inherit;animation:tf-pop .17s ease-out}
  @keyframes tf-pop{from{transform:scale(.84)}to{transform:scale(1)}}
  .tf-2{--shine:#ffedc5;--face:#e1bd89;--shade:#b88655}.tf-4{--shine:#ffdba2;--face:#cfa06a;--shade:#9c6934}
  .tf-8{--shine:#f5c98c;--face:#ce8c3d;--shade:#ac592c}.tf-16{--shine:#f6ac7d;--face:#d48153;--shade:#a45336}
  .tf-32{--shine:#f8b565;--face:#be611d;--shade:#8f360c;--ink:#fff1cb}.tf-64{--shine:#faab82;--face:#ba4c35;--shade:#772b22;--ink:#fff1cb}
  .tf-128{--shine:#ffe2a2;--face:#cf9232;--shade:#98571d}.tf-256{--shine:#ffb96e;--face:#aa551f;--shade:#763412;--ink:#fff7df}
  .tf-512{--shine:#cb7145;--face:#863821;--shade:#5c1e18;--ink:#fff5d7}.tf-1024{--shine:#e8b863;--face:#8c5623;--shade:#51331d;--ink:#fff1cb}
  .tf-2048{--shine:#ffea8b;--face:#c58d23;--shade:#8c5211}.tf-big{--shine:#936c5d;--face:#5d3a32;--shade:#39201a;--ink:#fff; font-size:clamp(9px,6cqi,25px)}
  .tf-1024,.tf-2048{font-size:clamp(10px,7cqi,28px)}
  .tf-controls{grid-row:4;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:6px;width:100%}
  .tf-arrows{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
  #game-dialog .tf-controls button,.tf-controls button{min-width:0;min-height:44px;padding:0 6px;border:1px solid #d79860;border-radius:8px;background:var(--grain),linear-gradient(#efc38a,#b87540);box-shadow:inset 0 2px 1px #fff3c985,0 2px 0 #482719;color:#3d1b0c;font:800 16px/1 system-ui,sans-serif}
  #game-dialog .tf-tools button,.tf-tools button{font-size:12px;padding:0 10px}
  #game-dialog .tf-msg,.tf-msg{grid-row:3;margin:0;text-align:center;color:#ffdfab;font:700 11px/1.25 system-ui,sans-serif}
  #game-dialog .kc-stage:has(> .tf){container:kiro-2048-stage / size}
  @container kiro-2048-stage (height < 512px){
    .tf{gap:5px;padding:7px}
    .tf-board{width:min(100%,max(106px,calc(100cqh - 137px)))}
    .tf-head{gap:4px}.tf-head span{padding:3px 5px}.tf-brand{font-size:clamp(25px,8cqi,36px)}
  }
  @media (orientation:landscape) and (max-height:600px){
    .tf{width:min(100%,550px);padding:8px;gap:6px;grid-template-columns:minmax(90px,min(45%,calc(100cqh - 22px))) minmax(0,1fr);grid-template-rows:auto}
    .tf-board{grid-area:1/1;width:100%}.tf-side{display:flex;grid-area:1/2;flex-direction:column;justify-content:center;gap:5px;width:100%;min-width:0}.tf-brand{font-size:clamp(22px,6cqi,32px)}
  }
  @media(prefers-reduced-motion:reduce){#game-dialog .tf-cell span,.tf-cell span{animation:none}}
  `);

  globalThis.KiroEngines.register('2048', {
    title: '2048',
    howTo: 'Swipe or use arrow keys. Equal tiles merge once per move and a new tile appears. Reach 2048, then keep going for a higher score. Undo steps back one move.',
    difficulties: [{ id: 'normal', label: 'Classic 4×4' }],
    create(ctx) {
      const verified = ctx.verified?.gameId === '2048' ? ctx.verified : null;
      const actions = [];
      let roundRandom = verified ? K.rng(verified.seed) : Math.random;
      let board = [];
      let score = 0, best = 0, won = false, over = false;
      let undoStack = [];
      let active = false, destroyed = false;
      let previousMax = 0;
      let bestScore = 0;

      const wrap = K.el('div', 'tf');
      const head = K.el('div', 'tf-head');
      const bestEl = K.el('span', '', 'Best tile 2');
      const bestScoreEl = K.el('span', '', 'Best score 0');
      const brand = K.el('strong', 'tf-brand', '2048');
      brand.setAttribute('aria-hidden', 'true');
      head.append(brand, bestEl, bestScoreEl);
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
      const mk = (label, dir, cls) => { const btn = K.button(label, cls); btn.setAttribute('aria-label', label + ' Move ' + dir); btn.addEventListener('click', () => shift(dir)); return btn; };
      arrows.append(mk('↑', 'up', 'up'), mk('←', 'left', 'left'), mk('↓', 'down', 'down'), mk('→', 'right', 'right'));
      const controls = K.el('div', 'tf-controls');
      controls.append(tools, arrows);
      const side = K.el('div', 'tf-side');
      side.append(head, msg, controls);
      wrap.append(boardEl, side);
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
        bestScoreEl.textContent = 'Best score ' + bestScore;
        undoBtn.disabled = Boolean(verified) || !undoStack.length || over;
        ctx.setScore(score);
      }

      function shift(direction) {
        if (!active || over) return;
        const result = R.move(board, direction, roundRandom);
        if (!result.moved) return;
        if (verified && actions.length <= verified.maxActions) actions.push(direction);
        undoStack.push({ board: board.slice(), score, won });
        if (undoStack.length > 24) undoStack.shift();
        board = result.board;
        score += result.score;
        bestScore = Math.max(score, bestScore);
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
            detail: (won ? 'You reached 2048! ' : 'No moves left. ') + 'Best tile ' + max + '.',
            ...(verified && actions.length <= verified.maxActions ? {proof:{actions:actions.slice()}} : {})
          });
        }
        ctx.save();
      }

      undoBtn.addEventListener('click', () => {
        if (verified || !active || !undoStack.length) return;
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
          const saved = verified ? null : ctx.saved;
          if (saved && Array.isArray(saved.board) && saved.board.length === 16 && saved.board.every((v) => Number.isFinite(v) && v >= 0)) {
            board = saved.board.slice();
            score = Math.max(0, Number(saved.score) || 0);
            bestScore = Math.max(score, Number(saved.bestScore) || 0);
            won = Boolean(saved.won);
            over = Boolean(saved.over);
            previousMax = R.highest(board);
          } else {
            board = R.newBoard(roundRandom); score = 0; won = false; over = false;
          }
          active = true;
          render();
          msg.textContent = over ? 'This board has ended. Replay from the results screen.' : (won ? '2048 reached — keep going.' : 'Swipe the board or use arrow keys.');
          ctx.setStatus(verified ? 'Verified round. Undo is off for this round.' : 'Merge tiles to reach 2048.', 2200);
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { if (verified) { roundRandom=K.rng(verified.seed); actions.length=0; } board = R.newBoard(roundRandom); score = 0; won = false; over = false; undoStack = []; previousMax = 0; active = true; render(); },
        serialize() { return { board: board.slice(), score, won, over, bestScore }; },
        destroy() { destroyed = true; active = false; document.removeEventListener('keydown', key); wrap.remove(); }
      };
      return engine;
    }
  });
})();
