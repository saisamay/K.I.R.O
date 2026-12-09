/* Snake engine: neon grid, swipe/keys/d-pad, speed levels and saved run. */
(function () {
  'use strict';
  const K = globalThis.KiroShared;
  if (!K || !globalThis.KiroEngines) return;

  const N = 20, CELL = 22, PAD = 4;
  const SIZE = N * CELL + PAD * 2;
  const GOAL = 20;

  K.styles('snake', `
  .sn{display:flex;flex-direction:column;gap:8px;width:100%;max-width:400px;padding:9px;align-items:center}
  .sn-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#cfe8d4}
  .sn-head b{color:#9ff0c0}
  .sn-wrap{position:relative;width:100%;max-width:360px;border-radius:13px;overflow:hidden;border:1px solid #2f5a3f;background:#07140c;box-shadow:0 12px 28px #0007;touch-action:none}
  .sn-wrap canvas{display:block;width:100%;height:auto}
  .sn-overlay{position:absolute;inset:0;display:grid;place-items:center;background:#04100ae0;color:#d8f5e2;font-size:13px;text-align:center;padding:18px;z-index:2}
  .sn-overlay strong{display:block;font-size:17px;color:#9ff0c0;margin-bottom:4px}
  .sn-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;width:170px}
  .sn-pad button{min-height:44px;font-size:18px;background:#13271a;border-color:#2f5a3f;color:#b9e8c7}
  .sn-pad .up{grid-column:2}.sn-pad .left{grid-column:1;grid-row:2}.sn-pad .down{grid-column:2;grid-row:2}.sn-pad .right{grid-column:3;grid-row:2}
  .sn-msg{font-size:11px;color:#a9c9b4;text-align:center;min-height:1.2em}
  `);

  globalThis.KiroEngines.register('snake', {
    title: 'Snake',
    howTo: 'Swipe the board, use arrow keys, or tap the pad. Eat fruit to grow and score. Crashing into a wall or your own tail ends the run. The snake speeds up as you grow. Eat 20 fruit to complete the level.',
    difficulties: [
      { id: 'easy', label: 'Easy · slower' },
      { id: 'normal', label: 'Normal' },
      { id: 'hard', label: 'Hard · faster' }
    ],
    create(ctx) {
      let snake = [];
      let direction = { x: 1, y: 0 };
      let queued = [];
      let food = { x: 10, y: 10 };
      let score = 0, eaten = 0, level = 1;
      let alive = true, active = false, destroyed = false, won = false;
      let accumulator = 0;
      let loop = null;
      let overlay = null;
      let lastStep = 0;

      const baseSpeed = ctx.difficulty === 'easy' ? 175 : ctx.difficulty === 'hard' ? 105 : 140;
      const speed = () => Math.max(62, baseSpeed - (level - 1) * 12 - eaten * 1.6);

      const wrap = K.el('div', 'sn');
      const head = K.el('div', 'sn-head');
      const scoreEl = K.el('span', '', 'Score 0');
      const goalEl = K.el('span', '', 'Fruit 0 / 20');
      head.append(scoreEl, goalEl);
      const view = K.el('div', 'sn-wrap');
      const canvas = document.createElement('canvas');
      canvas.width = SIZE; canvas.height = SIZE;
      canvas.setAttribute('aria-label', 'Snake playfield');
      view.append(canvas);
      const msg = K.el('p', 'sn-msg', 'Swipe or use arrow keys.');
      const pad = K.el('div', 'sn-pad');
      const up = K.button('▲', 'up'), left = K.button('◀', 'left'), down = K.button('▼', 'down'), right = K.button('▶', 'right');
      pad.append(up, left, down, right);
      wrap.append(head, view, msg, pad);
      ctx.root.append(wrap);
      const g = canvas.getContext('2d', { alpha: false });

      function occupied(x, y) { return snake.some((part) => part.x === x && part.y === y); }

      function placeFood(random) {
        const rnd = random || Math.random;
        let guard = 0;
        do {
          food = { x: Math.floor(rnd() * N), y: Math.floor(rnd() * N) };
          guard++;
        } while (occupied(food.x, food.y) && guard < 600);
        if (occupied(food.x, food.y)) {
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            if (!occupied(x, y)) { food = { x, y }; return; }
          }
        }
      }

      function newRun(nextLevel) {
        level = nextLevel;
        snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
        direction = { x: 1, y: 0 };
        queued = [];
        score = 0; eaten = 0; alive = true; won = false;
        accumulator = 0; lastStep = 0;
        placeFood(Math.random);
        removeOverlay();
        updateHud();
        draw();
        ctx.setLevel(level);
        ctx.setScore(0);
      }

      function updateHud() {
        scoreEl.textContent = 'Score ' + score;
        goalEl.textContent = 'Fruit ' + eaten + ' / ' + GOAL;
      }

      function removeOverlay() {
        if (overlay) { overlay.remove(); overlay = null; }
      }

      function showOverlay(title, text) {
        removeOverlay();
        overlay = K.el('div', 'sn-overlay');
        overlay.append(K.el('strong', '', title), document.createTextNode(text));
        view.append(overlay);
      }

      function setDirection(x, y) {
        if (!active || !alive) return;
        const reference = queued.length ? queued[queued.length - 1] : direction;
        if (x === -reference.x && y === -reference.y) return;
        if (x === reference.x && y === reference.y) return;
        if (queued.length < 2) queued.push({ x, y });
      }

      function step() {
        if (!active || !alive || won) return;
        if (queued.length) direction = queued.shift();
        const headPart = snake[0];
        const next = { x: headPart.x + direction.x, y: headPart.y + direction.y };
        if (next.x < 0 || next.x >= N || next.y < 0 || next.y >= N) { end(false, 'You hit the wall.'); return; }
        if (snake.some((part, index) => index < snake.length - 1 && part.x === next.x && part.y === next.y)) {
          end(false, 'You bit your own tail.');
          return;
        }
        snake.unshift(next);
        if (next.x === food.x && next.y === food.y) {
          eaten++;
          score += 10 + level * 2;
          ctx.setScore(score);
          ctx.sfx.good(); K.haptic(8);
          if (eaten >= GOAL) { end(true, 'Level complete — 20 fruit eaten.'); return; }
          if (eaten % 5 === 0) {
            level++;
            ctx.setLevel(level);
            ctx.sfx.win();
            msg.textContent = 'Level ' + level + ' · the snake speeds up.';
          }
          placeFood(Math.random);
          updateHud();
          ctx.save();
        } else {
          snake.pop();
        }
        draw();
      }

      function end(win, detail) {
        if (!alive || destroyed) return;
        alive = false; won = win;
        ctx.save();
        showOverlay(win ? 'Level complete' : 'Run over', detail + ' Score ' + score + '.');
        ctx.setStatus(detail);
        ctx.finish({
          win, score, level,
          detail: detail + ' Ate ' + eaten + ' fruit and reached level ' + level + '.'
        });
      }

      function draw() {
        g.fillStyle = '#07140c'; g.fillRect(0, 0, SIZE, SIZE);
        /* grid */
        g.strokeStyle = '#0f2417'; g.lineWidth = 1;
        for (let i = 0; i <= N; i++) {
          const p = PAD + i * CELL;
          g.beginPath(); g.moveTo(p, PAD); g.lineTo(p, SIZE - PAD); g.stroke();
          g.beginPath(); g.moveTo(PAD, p); g.lineTo(SIZE - PAD, p); g.stroke();
        }
        /* food pulse */
        const pulse = 1 + Math.sin(performance.now() / 190) * .12;
        const fx = PAD + food.x * CELL + CELL / 2, fy = PAD + food.y * CELL + CELL / 2;
        g.fillStyle = '#ff5d7c'; g.shadowColor = '#ff5d7c'; g.shadowBlur = 16;
        g.beginPath(); g.arc(fx, fy, CELL * .34 * pulse, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#ffd1dc'; g.beginPath(); g.arc(fx - CELL * .1, fy - CELL * .12, CELL * .1, 0, Math.PI * 2); g.fill();
        /* snake body */
        for (let i = snake.length - 1; i >= 0; i--) {
          const part = snake[i];
          const x = PAD + part.x * CELL + 1, y = PAD + part.y * CELL + 1;
          const t = i / Math.max(1, snake.length);
          const green = i === 0 ? '#b9ffd0' : 'hsl(' + (145 - t * 26) + ' 78% ' + (58 - t * 18) + '%)';
          g.fillStyle = green;
          if (i === 0) { g.shadowColor = '#7dffb0'; g.shadowBlur = 14; }
          const radius = i === 0 ? 6 : 5;
          const size = CELL - 2;
          g.beginPath();
          g.roundRect ? g.roundRect(x, y, size, size, radius) : g.rect(x, y, size, size);
          g.fill();
          g.shadowBlur = 0;
        }
        /* eyes */
        if (snake.length) {
          const part = snake[0];
          const cx = PAD + part.x * CELL + CELL / 2, cy = PAD + part.y * CELL + CELL / 2;
          const ox = direction.x * 3, oy = direction.y * 3;
          g.fillStyle = '#0b2a17';
          g.beginPath(); g.arc(cx + ox - direction.y * 4, cy + oy - direction.x * 4, 2.1, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.arc(cx + ox + direction.y * 4, cy + oy + direction.x * 4, 2.1, 0, Math.PI * 2); g.fill();
        }
      }

      loop = K.createLoop((dt) => {
        if (!active || !alive || won) { draw(); return; }
        accumulator += dt * 1000;
        if (accumulator >= speed()) {
          accumulator = 0;
          step();
        } else {
          draw();
        }
      });

      const key = (event) => {
        if (!active) return;
        const map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
        const dir = map[event.key] || map[event.key.toLowerCase()];
        if (!dir) return;
        if (event.target.closest && event.target.closest('input,textarea,select')) return;
        event.preventDefault();
        setDirection(dir[0], dir[1]);
      };
      document.addEventListener('keydown', key);
      up.addEventListener('click', () => setDirection(0, -1));
      down.addEventListener('click', () => setDirection(0, 1));
      left.addEventListener('click', () => setDirection(-1, 0));
      right.addEventListener('click', () => setDirection(1, 0));
      const offSwipe = K.swipe(view, (dir) => {
        if (dir === 'up') setDirection(0, -1);
        else if (dir === 'down') setDirection(0, 1);
        else if (dir === 'left') setDirection(-1, 0);
        else if (dir === 'right') setDirection(1, 0);
      });

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.snake) && saved.snake.length && !saved.dead) {
            snake = saved.snake
              .filter((part) => part && Number.isInteger(part.x) && Number.isInteger(part.y) && part.x >= 0 && part.x < N && part.y >= 0 && part.y < N)
              .map((part) => ({ x: part.x, y: part.y }));
            if (!snake.length) snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
            direction = saved.direction && Number.isInteger(saved.direction.x) ? { x: saved.direction.x, y: saved.direction.y } : { x: 1, y: 0 };
            queued = [];
            food = saved.food && Number.isInteger(saved.food.x) ? { x: saved.food.x, y: saved.food.y } : { x: 10, y: 10 };
            score = Math.max(0, Number(saved.score) || 0);
            eaten = Math.max(0, Number(saved.eaten) || 0);
            level = Math.max(1, Number(saved.level) || 1);
            alive = true; won = false; accumulator = 0;
            removeOverlay();
            updateHud(); draw();
            ctx.setStatus('Saved run restored.', 1800);
          } else if (saved && saved.won) {
            newRun(level + 1);
          } else {
            newRun(1);
          }
          active = true;
          ctx.setLevel(level);
          ctx.setScore(score);
          loop.start();
          if (!ctx.saved) ctx.setStatus('Eat fruit, avoid the walls and your tail.', 2400);
        },
        pause() { active = false; if (loop) loop.pause(); ctx.save(); },
        resume() { active = true; accumulator = 0; if (loop) loop.resume(); },
        reset() { newRun(level); active = true; loop.start(); },
        nextLevel() { newRun(level + 1); active = true; loop.start(); return true; },
        serialize() {
          return { snake: snake.map((part) => ({ x: part.x, y: part.y })), direction: { ...direction }, food: { ...food }, score, eaten, level, dead: !alive, won };
        },
        destroy() {
          destroyed = true; active = false;
          if (loop) loop.stop();
          document.removeEventListener('keydown', key);
          offSwipe();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
