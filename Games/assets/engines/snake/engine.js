/* Snake engine: orchard grid, swipe/keys/d-pad, speed levels and saved run. */
(function () {
  'use strict';
  const K = globalThis.KiroShared;
  if (!K || !globalThis.KiroEngines) return;

  const N = 20, CELL = 22, PAD = 4;
  const SIZE = N * CELL + PAD * 2;
  const GOAL = 20;

  K.styles('snake', `
  .sn{box-sizing:border-box;display:grid;justify-items:center;gap:7px;width:min(100%,430px);padding:clamp(5px,2vw,12px);background:radial-gradient(ellipse at 50% 20%,#477d31,#244922 70%);border-radius:12px}
  .sn-head{display:flex;justify-content:space-between;gap:6px;width:100%;font-size:clamp(11px,3.4vw,16px);font-weight:800;color:#fff8df}
  .sn-head span{background:#233d1dbb;border:1px solid #b7cd7b73;border-radius:10px;padding:4px 8px}
  .sn-wrap{box-sizing:border-box;position:relative;width:min(100%,min(372px,max(172px,calc(100svh - 381px))));border-radius:11px;overflow:hidden;border:3px solid #6c9c3c;background:#7aad36;box-shadow:0 7px 16px #11230b90;touch-action:none}
  .sn-wrap canvas{display:block;width:100%;height:auto}
  .sn-overlay{position:absolute;inset:0;display:grid;place-content:center;background:#122d12e5;color:#fff7d6;font-size:13px;text-align:center;padding:14px;z-index:2}
  .sn-overlay strong{display:block;font-size:17px;color:#f7e995;margin-bottom:4px}
  .sn-pad{display:grid;grid-template-columns:repeat(3,48px);gap:4px}
  .sn-pad button{min-height:44px;border:1px solid #a3bd6a;border-radius:10px;font-size:18px;background:linear-gradient(#526d34,#294722);color:#fcf5c8;box-shadow:inset 0 1px #fff4}
  .sn-pad button:active{background:#a2bd63;color:#132c16}
  .sn-pad .up{grid-column:2}.sn-pad .left{grid-column:1;grid-row:2}.sn-pad .down{grid-column:2;grid-row:2}.sn-pad .right{grid-column:3;grid-row:2}
  .sn-msg{margin:0;color:#f5f6d8;font-size:11px;text-align:center;min-height:1.2em}
  @media (orientation:landscape) and (max-height:550px){.sn{grid-template-columns:minmax(0,1fr) 156px;align-items:center}.sn-wrap{grid-column:1;grid-row:1 / span 3;width:min(100%,clamp(112px,calc(100svh - 174px),340px))}.sn-head,.sn-msg,.sn-pad{grid-column:2}.sn-head{flex-wrap:wrap}}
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
      const verified = ctx.verified?.gameId === 'snake' ? ctx.verified : null;
      if (verified && (verified.verifierId !== 'snake-arcade-v1' ||
        !Number.isSafeInteger(verified.seed) || verified.seed < 0 || verified.seed > 0xffffffff ||
        !['easy', 'normal', 'hard'].includes(verified.difficulty) ||
        !Number.isSafeInteger(verified.maxTicks) || verified.maxTicks < 1 || verified.maxTicks > 4096 ||
        !Number.isSafeInteger(verified.maxTurns) || verified.maxTurns < 1 || verified.maxTurns > 2048)) {
        throw new Error('Invalid verified Snake challenge');
      }
      const savePractice = () => { if (!verified) ctx.save(); };
      let roundRandom = Math.random;
      let ticks = 0;
      const turns = [];
      let snake = [];
      let direction = { x: 1, y: 0 };
      let queued = [];
      let food = { x: 10, y: 10 };
      let score = 0, eaten = 0, level = 1;
      let alive = true, active = false, destroyed = false, won = false;
      let accumulator = 0;
      let loop = null;
      let overlay = null;
      const difficulty = verified ? verified.difficulty : ctx.difficulty;
      const baseSpeed = difficulty === 'easy' ? 175 : difficulty === 'hard' ? 105 : 140;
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
      for (const [button, label] of [[up, 'Up'], [left, 'Left'], [down, 'Down'], [right, 'Right']]) {
        button.setAttribute('aria-label', label);
      }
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
        level = verified ? 1 : nextLevel;
        if (verified) roundRandom = K.rng(verified.seed);
        ticks = 0;
        turns.length = 0;
        snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
        direction = { x: 1, y: 0 };
        queued = [];
        score = 0; eaten = 0; alive = true; won = false;
        accumulator = 0;
        placeFood(roundRandom);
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
        if (verified) ticks++;
        if (queued.length) {
          if (verified && turns.length >= verified.maxTurns) { stopAtProofLimit(); return; }
          direction = queued.shift();
          if (verified) turns.push([ticks, direction.x < 0 ? 'l' : direction.x > 0 ? 'r' : direction.y < 0 ? 'u' : 'd']);
        }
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
          placeFood(roundRandom);
          updateHud();
          savePractice();
        } else {
          snake.pop();
        }
        draw();
        if (verified && ticks >= verified.maxTicks) stopAtProofLimit();
      }

      function stopAtProofLimit() {
        end(false, 'The verified run reached its move limit. No points were submitted.', false);
      }

      function end(win, detail, canVerify = true) {
        if (!alive || destroyed) return;
        alive = false; won = win;
        updateHud();
        savePractice();
        showOverlay(win ? 'Level complete' : 'Run over', detail + ' Score ' + score + '.');
        ctx.setStatus(detail);
        ctx.finish({
          win, score, level,
          detail: detail + ' Ate ' + eaten + ' fruit and reached level ' + level + '.',
          ...(verified && canVerify ? { proof: { actions: [ticks, ...turns] } } : {})
        });
      }

      // Paint the orchard once; timed frames only composite and draw live pieces.
      const grass = document.createElement('canvas');
      grass.width = SIZE; grass.height = SIZE;
      const field = grass.getContext('2d', { alpha: false });
      field.fillStyle = '#587a32'; field.fillRect(0, 0, SIZE, SIZE);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const left = PAD + x * CELL, top = PAD + y * CELL;
        field.fillStyle = (x + y) % 2 ? '#9cce51' : '#a7d75a';
        field.fillRect(left, top, CELL, CELL);
        if ((x * 37 + y * 71) % 9) continue;
        field.strokeStyle = '#608e3e46'; field.lineWidth = 1.2;
        field.beginPath(); field.moveTo(left + 4, top + 9); field.lineTo(left + 8, top + 13);
        field.lineTo(left + 10, top + 7); field.moveTo(left + 8, top + 13); field.lineTo(left + 13, top + 10); field.stroke();
      }
      function disk(x, y, r, fill) {
        g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      const half = PAD + CELL / 2;
      const centre = (part) => ({ x: half + part.x * CELL, y: half + part.y * CELL });

      function draw() {
        g.drawImage(grass, 0, 0);
        const f = centre(food);
        const pulse = Math.sin(performance.now() / 190) * .7;
        const apple = g.createRadialGradient(f.x - 3, f.y - 4, 1, f.x, f.y, 11);
        apple.addColorStop(0, '#fff2ab'); apple.addColorStop(.32, '#ff694d'); apple.addColorStop(1, '#a5282c');
        disk(f.x, f.y + 3, 8.5, '#587a325b');
        disk(f.x - 3, f.y + 1, 6.8 + pulse, apple);
        disk(f.x + 3, f.y + 1, 6.8 + pulse, apple);
        g.strokeStyle = '#582d22'; g.lineWidth = 2; g.beginPath(); g.moveTo(f.x, f.y - 4); g.lineTo(f.x + 2, f.y - 10); g.stroke();
        g.fillStyle = '#285916'; g.beginPath(); g.ellipse(f.x + 4, f.y - 8, 4, 1.7, -.4, 0, Math.PI * 2); g.fill();
        if (!snake.length) return;
        const colors = ['#4582fa', '#546be5', '#8d5cdc', '#d567a9', '#ef856b', '#f0b246', '#b5ba4a', '#5ca771'];
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (let i = snake.length - 1; i > 0; i--) {
          const a = centre(snake[i]), b = centre(snake[i - 1]);
          const width = Math.max(10, 17 - 6 * i / snake.length);
          g.beginPath(); g.moveTo(a.x, a.y + 2); g.lineTo(b.x, b.y + 2);
          g.lineWidth = width + 1; g.strokeStyle = '#35564280'; g.stroke();
          const paint = g.createLinearGradient(a.x, a.y, b.x, b.y);
          paint.addColorStop(0, colors[i % colors.length]); paint.addColorStop(1, colors[(i - 1) % colors.length]);
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
          g.lineWidth = width; g.strokeStyle = paint; g.stroke();
          g.strokeStyle = '#ffffff52'; g.lineWidth = 2; g.stroke();
        }
        const h = centre(snake[0]);
        const headPaint = g.createRadialGradient(h.x - 3, h.y - 5, 1, h.x, h.y, 12);
        headPaint.addColorStop(0, '#abe5ff'); headPaint.addColorStop(.55, colors[0]); headPaint.addColorStop(1, '#2853ae');
        disk(h.x, h.y + 1.5, 10.5, '#35564285');
        disk(h.x, h.y, 10.6, headPaint);
        for (const side of [-1, 1]) {
          const x = h.x + direction.x * 4 + direction.y * side * 4;
          const y = h.y + direction.y * 4 - direction.x * side * 4;
          disk(x, y, 2.75, '#fffff4');
          disk(x + direction.x, y + direction.y, 1.42, '#202737');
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
          const saved = verified ? null : ctx.saved;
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
          if (!saved) ctx.setStatus('Eat fruit, avoid the walls and your tail.', 2400);
        },
        pause() { active = false; if (loop) loop.pause(); savePractice(); },
        resume() { active = true; accumulator = 0; if (loop) loop.resume(); },
        reset() { newRun(level); active = true; loop.start(); },
        nextLevel() { if (verified) return false; newRun(level + 1); active = true; loop.start(); return true; },
        serialize() {
          if (verified) return null;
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
