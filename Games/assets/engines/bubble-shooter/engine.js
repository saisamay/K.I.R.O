/* Bubble Shooter engine: aim, bounce, snap to hex grid, cluster pops and ceiling drops. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, B = globalThis.KiroBubbleRules;
  if (!K || !B || !globalThis.KiroEngines) return;

  const W = 360, H = 520, TOP = 18, R = 16, D = R * 2, ROW_H = D * 0.866, LEFT = 10;
  const SHOOT = { x: W / 2, y: 478 };
  const COLORS = [null, '#ff5d7c', '#5fa8ff', '#6fd39a', '#ffd166', '#b57ce0', '#ff9f5f'];
  const SHADOWS = [null, '#a61746', '#17489e', '#22764c', '#b26710', '#6040a1', '#a94323'];

  K.styles('bubble-shooter', `
  .bs{box-sizing:border-box;display:grid;justify-items:center;gap:7px;width:min(100%,430px);padding:clamp(5px,2vw,11px);color:#fff5da;background:radial-gradient(ellipse at 50% 25%,#785284,#2d2147 75%);border-radius:12px}
  .bs-head{display:flex;justify-content:space-between;gap:5px;width:100%;font-weight:800;font-size:clamp(11px,3.2vw,14px)}
  .bs-head span{background:#39233ffc;border:1px solid #cb9b64;border-radius:9px;padding:4px 8px}
  .bs-wrap{box-sizing:border-box;position:relative;width:min(100%,min(356px,max(179px,calc((min(66svh,560px) - 126px) * .6923))));border-radius:11px;overflow:hidden;border:2px solid #b98b64;background:#543763;box-shadow:0 7px 14px #120a24b0;touch-action:none}
  .bs-wrap canvas{display:block;width:100%;height:auto;cursor:crosshair}
  .bs-msg{margin:0;color:#fff0da;font-size:12px;text-align:center;min-height:1.2em}
  .bs-actions{display:flex;gap:5px;width:100%}
  .bs-actions button{flex:1;min-height:44px;font-weight:800;font-size:12px;background:linear-gradient(#65476e,#361c4b);border:1px solid #c99573;border-radius:10px;color:#fff5da}
  .bs-actions button:active{background:#b687b1;color:#260f36}
  @media (orientation:landscape) and (max-height:550px){.bs{grid-template-columns:minmax(0,1fr) 136px;align-items:start}.bs-wrap{grid-column:1;grid-row:1 / span 3;width:min(100%,clamp(106px,calc((100svh - 161px) * .6923),285px))}.bs-head,.bs-msg,.bs-actions{grid-column:2}.bs-head,.bs-actions{flex-direction:column}.bs-actions button{flex:auto}}
  `);

  globalThis.KiroEngines.register('bubble-shooter', {
    title: 'Bubble Shooter',
    howTo: 'Drag to aim and release to fire; tap a point to shoot toward it. Balls bounce off the side walls. Match three or more of the same colour to pop the cluster, and disconnected bubbles fall. The ceiling drops every seven shots. Clear the board to win.',
    difficulties: [
      { id: 'easy', label: 'Easy · slower ceiling' },
      { id: 'normal', label: 'Normal' },
      { id: 'hard', label: 'Hard · faster ceiling' }
    ],
    create(ctx) {
      let grid = B.emptyGrid();
      let current = 1, next = 2;
      let ball = null;
      let aim = 0;
      let aiming = false;
      let score = 0, shots = 0, level = 1;
      let active = false, destroyed = false, over = false;
      let pops = [];
      let falling = [];
      let msgTimer = 0;
      const round = ctx.verified;
      const difficulty = round ? round.difficulty : ctx.difficulty;
      const ceilingEvery = difficulty === 'hard' ? 6 : difficulty === 'easy' ? 8 : 7;
      const colorCount = difficulty === 'hard' ? 6 : difficulty === 'easy' ? 4 : 5;
      let verified = null, flight = null, finishTimer = 0;
      const trace = [];

      const wrap = K.el('div', 'bs');
      const head = K.el('div', 'bs-head');
      const scoreEl = K.el('span', '', 'Score 0');
      const shotsEl = K.el('span', '', 'Ceiling in 7 shots');
      head.append(scoreEl, shotsEl);
      const view = K.el('div', 'bs-wrap');
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      canvas.setAttribute('aria-label', 'Bubble shooter playfield');
      view.append(canvas);
      const msg = K.el('p', 'bs-msg', 'Drag to aim, release to shoot.');
      const actions = K.el('div', 'bs-actions');
      const nextBtn = K.button('Swap bubble', '');
      const resetBtn = K.button('Restart level', '');
      actions.append(nextBtn, resetBtn);
      wrap.append(head, view, msg, actions);
      ctx.root.append(wrap);
      const g = canvas.getContext('2d', { alpha: false });

      function cx(row, col) { return LEFT + R + col * D + (row % 2) * R; }
      function cy(row) { return TOP + R + row * ROW_H; }
      function warningY() { return cy(B.ROWS - 2); }

      function setMsg(text, ms) {
        msg.textContent = text;
        clearTimeout(msgTimer);
        if (ms) msgTimer = setTimeout(() => { if (!destroyed) msg.textContent = 'Drag to aim, release to shoot.'; }, ms);
      }

      function randomColor() {
        const activeColors = B.activeColors(grid);
        const pool = activeColors.length ? activeColors : Array.from({ length: colorCount }, (_, i) => i + 1);
        return pool[Math.floor(Math.random() * pool.length)];
      }

      function updateHud() {
        scoreEl.textContent = 'Score ' + score;
        const untilDrop = ceilingEvery - (shots % ceilingEvery);
        shotsEl.textContent = 'Ceiling in ' + untilDrop + ' shot' + (untilDrop === 1 ? '' : 's');
        ctx.setScore(score);
        ctx.setLevel(level);
      }

      function buildLevel(nextLevel) {
        level = nextLevel;
        clearTimeout(finishTimer);
        if (round) {
          verified = B.createVerifiedRound(round);
          if (!verified) return false;
          const state = verified.snapshot();
          ({grid, current, next, shots} = state);
          score = state.points; over = false; ball = null; flight = null;
          pops = []; falling = []; trace.length = 0; aim = 0; aiming = false;
          updateHud(); draw(); return true;
        }
        grid = B.emptyGrid();
        const rows = Math.min(8, 3 + Math.min(5, level));
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < B.COLS; col++) {
            if (row === rows - 1 && Math.random() < .35) continue;
            grid[row][col] = 1 + Math.floor(Math.random() * colorCount);
          }
        }
        score = 0; shots = 0; over = false; ball = null; pops = []; falling = [];
        current = randomColor();
        next = randomColor();
        updateHud();
        draw();
        ctx.setScore(0);
        ctx.setLevel(level);
        return true;
      }

      function shoot() {
        if (!active || over || ball) return;
        const angle = Math.max(-1.32, Math.min(1.32, aim));
        if (verified) {
          if (trace.length >= B.MAX_ACTIONS) { end(false, 'Action limit reached.'); return; }
          const quantized = Math.max(-B.AIM_LIMIT, Math.min(B.AIM_LIMIT, Math.round(Math.tan(angle) * 1000)));
          const result = verified.shoot(quantized, true);
          if (!result) return;
          trace.push(quantized);
          ({current, next, shots} = result);
          ball = {x:SHOOT.x,y:SHOOT.y-R-8,color:result.color};
          flight = {result, elapsed:0};
          ctx.sfx.click(); updateHud(); return;
        }
        ball = { x: SHOOT.x, y: SHOOT.y - R - 8, vx: Math.sin(angle) * 640, vy: -Math.cos(angle) * 640, color: current };
        current = next;
        next = randomColor();
        shots++;
        ctx.sfx.click();
        updateHud();
      }

      function snapCell(x, y) {
        let best = null, bestDistance = Infinity;
        for (let row = 0; row < B.ROWS; row++) {
          for (let col = 0; col < B.COLS; col++) {
            if (grid[row][col]) continue;
            const distance = Math.hypot(cx(row, col) - x, cy(row) - y);
            if (distance < bestDistance) { bestDistance = distance; best = { row, col }; }
          }
        }
        if (!best) return null;
        /* A cell two rows away usually means the shot slipped past the cluster. */
        if (bestDistance > D * 1.9 && B.hasBubbles(grid)) {
          const row = Math.max(0, Math.min(B.ROWS - 1, Math.round((y - TOP - R) / ROW_H)));
          const col = Math.max(0, Math.min(B.COLS - 1, Math.round((x - LEFT - R - (row % 2) * R) / D)));
          if (!grid[row][col]) return { row, col };
        }
        return best;
      }

      function nearestFree(best) {
        return best;
      }

      function handleLanding(x, y, color) {
        const cell = snapCell(x, y);
        ball = null;
        if (!cell) { end(false, 'No space left for the bubble.'); return; }
        const { row, col } = cell;
        if (row >= B.ROWS - 1) { end(false, 'The bubbles reached the bottom.'); return; }
        grid[row][col] = color;
        const cluster = B.cluster(grid, row, col);
        let popped = 0, dropped = 0;
        if (cluster.length >= 3) {
          const floats = B.floating(grid);
          /* Remove the cluster first, then find what is no longer attached. */
          grid = B.removeCells(grid, cluster);
          const after = B.floating(grid);
          grid = B.removeCells(grid, after);
          popped = cluster.length;
          dropped = after.length;
          const gained = popped * 15 + dropped * 30 + (popped >= 5 ? 30 : 0);
          score += gained;
          cluster.forEach(([r, c]) => pops.push({ x: cx(r, c), y: cy(r), color, at: performance.now() }));
          after.forEach(([r, c]) => falling.push({ x: cx(r, c), y: cy(r), vy: 30 + Math.random() * 60, color: grid[r] && grid[r][c] || color }));
          ctx.sfx.good(); K.haptic(10);
          setMsg('Popped ' + popped + (dropped ? ' · ' + dropped + ' dropped' : '') + ' · +' + gained, 1600);
          if (!B.hasBubbles(grid)) { end(true, 'Board cleared!'); return; }
        } else {
          ctx.sfx.click(); K.haptic(4);
        }
        if (B.lowestRow(grid) >= B.ROWS - 1) { end(false, 'The bubbles reached the bottom.'); return; }
        if (shots > 0 && shots % ceilingEvery === 0) {
          const result = B.addCeilingRow(grid, Math.random, colorCount);
          grid = result.grid;
          if (result.overflow || B.lowestRow(grid) >= B.ROWS - 1) { end(false, 'The ceiling dropped too far.'); return; }
          ctx.sfx.bad(); K.haptic(16);
          setMsg('The ceiling dropped a new row!', 1600);
        }
        if (B.lowestRow(grid) >= B.ROWS - 1) { end(false, 'The bubbles reached the bottom.'); return; }
        updateHud();
        ctx.save();
      }

      function end(win, detail) {
        if (over) return;
        over = true; active = false;
        ball = null;
        ctx.setStatus(detail);
        setMsg(detail, 0);
        ctx.sfx[win ? 'win' : 'bad']();
        updateHud();
        finishTimer = setTimeout(() => {
          if (destroyed) return;
          ctx.finish({ win, score, level, detail: detail + ' Score ' + score + '.',
            ...(verified && verified.snapshot().finish && score > 0 ? {proof:{actions:trace.slice()}} : {})
          });
        }, 480);
      }

      function updateBall(dt) {
        if (!ball) return;
        if (flight) {
          const {result} = flight;
          flight.elapsed += dt;
          const index = Math.floor(flight.elapsed * 650 / Math.hypot(1.2,Number(trace.at(-1)) * .0012));
          if (index < result.trail.length) {
            [ball.x,ball.y] = result.trail[index];
            return;
          }
          ball = null; flight = null;
          grid = result.grid; score = result.points;
          result.popped.forEach(([r,c,color]) => pops.push({x:cx(r,c),y:cy(r),color,at:performance.now()}));
          result.dropped.forEach(([r,c,color]) => falling.push({x:cx(r,c),y:cy(r),color,vy:40}));
          if (result.popped.length) {
            ctx.sfx.good(); K.haptic(10);
            setMsg('Popped '+result.popped.length+(result.dropped.length?' · '+result.dropped.length+' dropped':'')+' · +'+result.gained,1600);
          } else if (result.ceiling) setMsg('The ceiling dropped a new row!',1600);
          if (result.finish) {
            end(result.finish === 'cleared', result.finish === 'cleared'?'Board cleared!':
              result.finish === 'shot-limit'?'Shot limit reached.':'The bubbles reached the bottom.');
            return;
          }
          updateHud(); ctx.save(); return;
        }
        const speed = Math.hypot(ball.vx, ball.vy);
        const steps = Math.max(1, Math.ceil(speed * dt / 7));
        const step = dt / steps;
        for (let i = 0; i < steps && ball; i++) {
          ball.x += ball.vx * step;
          ball.y += ball.vy * step;
          if (ball.x <= LEFT + R) { ball.x = LEFT + R; ball.vx = Math.abs(ball.vx); }
          if (ball.x >= W - LEFT - R) { ball.x = W - LEFT - R; ball.vx = -Math.abs(ball.vx); }
          let hit = ball.y <= TOP + R;
          if (!hit) {
            for (let row = 0; row < B.ROWS && !hit; row++) {
              for (let col = 0; col < B.COLS; col++) {
                if (!grid[row][col]) continue;
                if (Math.hypot(cx(row, col) - ball.x, cy(row) - ball.y) < D - 3) { hit = true; break; }
              }
            }
          }
          if (hit) {
            handleLanding(ball.x, ball.y, ball.color);
            return;
          }
        }
      }

      // A cached illustrated backdrop keeps the per-frame work focused on live pieces.
      const scenery = document.createElement('canvas');
      scenery.width = W; scenery.height = H;
      const art = scenery.getContext('2d', { alpha: false });
      const sky = art.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#392853'); sky.addColorStop(.46, '#694677'); sky.addColorStop(.78, '#a66b8b'); sky.addColorStop(1, '#3a355d');
      art.fillStyle = sky; art.fillRect(0, 0, W, H);
      const halo = art.createRadialGradient(182, 194, 15, 182, 194, 149);
      halo.addColorStop(0, '#ffdf987c'); halo.addColorStop(1, '#ffdf9800');
      art.fillStyle = halo; art.fillRect(30, 45, 300, 300);
      art.fillStyle = '#f8ce9f88'; art.beginPath(); art.arc(183, 191, 43, 0, Math.PI * 2); art.fill();
      for (let i = 0; i < 73; i++) {
        const x = 11 + (i * 83 % 335), y = 12 + (i * 47 % 354);
        art.fillStyle = i % 8 ? '#ffebc36a' : '#fff6d5b3';
        art.fillRect(x, y, i % 8 ? 1 : 2, i % 8 ? 1 : 2);
      }
      // Terraced silhouettes, then temple towers on the distant ridge.
      for (const [base, color, phase] of [[295, '#cb89a276', .5], [326, '#824b788c', 1.9], [374, '#51375bd9', 3]]) {
        art.fillStyle = color; art.beginPath(); art.moveTo(0, H);
        for (let x = 0; x <= W; x += 6) art.lineTo(x, base + Math.sin(x / 69 + phase) * 18 + Math.sin(x / 22 + phase) * 9);
        art.lineTo(W, H); art.closePath(); art.fill();
      }
      for (const [x, y, h, w] of [[83, 309, 37, 20], [108, 305, 49, 25], [141, 317, 32, 17], [247, 313, 58, 27], [282, 316, 36, 19]]) {
        art.fillStyle = '#654364'; art.fillRect(x, y - h, w, h);
        art.beginPath(); art.moveTo(x - 3, y - h); art.lineTo(x + w / 2, y - h - 12); art.lineTo(x + w + 3, y - h); art.fill();
        art.fillStyle = '#eab27a88'; art.fillRect(x + w / 2 - 2, y - h + 8, 4, 12);
      }
      art.fillStyle = '#422947'; art.beginPath(); art.ellipse(W / 2, H + 23, 187, 69, 0, 0, Math.PI * 2); art.fill();
      art.strokeStyle = '#e8b484a0'; art.lineWidth = 3; art.beginPath(); art.ellipse(W / 2, H + 23, 184, 66, 0, 0, Math.PI * 2); art.stroke();

      function drawBubble(x, y, color, alpha, pulse) {
        const radius = R * (pulse || 1);
        g.globalAlpha = alpha == null ? 1 : alpha;
        const grad = g.createRadialGradient(x - radius * .33, y - radius * .43, radius * .08, x, y, radius);
        grad.addColorStop(0, '#fff5e0');
        grad.addColorStop(.22, COLORS[color] || '#fff');
        grad.addColorStop(.7, COLORS[color] || '#fff');
        grad.addColorStop(1, SHADOWS[color] || '#544b69');
        g.fillStyle = grad;
        g.strokeStyle = '#21163888'; g.lineWidth = 1.35;
        g.beginPath(); g.arc(x, y, radius - .4, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = '#ffffffa0'; g.beginPath(); g.ellipse(x - radius * .29, y - radius * .43, radius * .34, radius * .15, -.56, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      }

      function drawAim(now) {
        const angle = Math.max(-1.32, Math.min(1.32, aim));
        let x = SHOOT.x, y = SHOOT.y - R - 8;
        let dx = Math.sin(angle), dy = -Math.cos(angle);
        g.strokeStyle = '#fff0acbb'; g.lineWidth = 2; g.setLineDash([6, 7]); g.lineDashOffset = -(now / 45 % 13);
        g.beginPath(); g.moveTo(x, y);
        let rem = 330, bounce = 0;
        while (rem > 0 && bounce < 4) {
          const tx = dx > 0 ? (W - LEFT - R - x) / dx : dx < 0 ? (LEFT + R - x) / dx : Infinity;
          const ty = dy < 0 ? (TOP + R - y) / dy : Infinity;
          const t = Math.min(tx > 0 ? tx : Infinity, ty > 0 ? ty : Infinity, rem);
          x += dx * t; y += dy * t; rem -= t;
          g.lineTo(x, y);
          if (t === ty) break;
          if (x <= LEFT + R + .5 || x >= W - LEFT - R - .5) { dx = -dx; bounce++; }
          else break;
        }
        g.stroke(); g.setLineDash([]);
        if (!ball && !over) drawBubble(SHOOT.x, SHOOT.y - R - 8, current, .98);
      }

      function draw(now) {
        const time = now || performance.now();
        g.drawImage(scenery, 0, 0);
        g.fillStyle = '#332443c4'; g.fillRect(0, 0, LEFT, H); g.fillRect(W - LEFT, 0, LEFT, H);
        g.strokeStyle = '#e6ad8490'; g.lineWidth = 1.5; g.strokeRect(LEFT + .5, .5, W - LEFT * 2 - 1, H - 1);
        /* warning line */
        g.strokeStyle = '#ff5d7c66'; g.lineWidth = 1.5; g.setLineDash([5, 6]);
        g.beginPath(); g.moveTo(LEFT, warningY()); g.lineTo(W - LEFT, warningY()); g.stroke(); g.setLineDash([]);
        /* grid bubbles */
        for (let row = 0; row < B.ROWS; row++) {
          for (let col = 0; col < B.COLS; col++) {
            if (!grid[row][col]) continue;
            drawBubble(cx(row, col), cy(row), grid[row][col], 1);
          }
        }
        /* falling bubbles */
        falling.forEach((piece) => drawBubble(piece.x, piece.y, piece.color, .9));
        /* popped rings */
        pops = pops.filter((pop) => time - pop.at < 480);
        pops.forEach((pop) => {
          const life = (time - pop.at) / 480;
          g.globalAlpha = 1 - life; g.strokeStyle = COLORS[pop.color] || '#fff'; g.lineWidth = 3;
          g.beginPath(); g.arc(pop.x, pop.y, R * (1 + life * 1.6), 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
        });
        /* shooter */
        g.save();
        g.translate(SHOOT.x, SHOOT.y);
        g.rotate(Math.max(-1.32, Math.min(1.32, aim)));
        g.fillStyle = '#84513d'; g.strokeStyle = '#f0bc75'; g.lineWidth = 2;
        g.beginPath(); g.roundRect ? g.roundRect(-10, -34, 20, 36, 8) : g.rect(-10, -34, 20, 36); g.fill(); g.stroke();
        g.restore();
        g.fillStyle = '#62435f'; g.strokeStyle = '#f0bc75'; g.lineWidth = 2;
        g.beginPath(); g.arc(SHOOT.x, SHOOT.y, 24, 0, Math.PI * 2); g.fill(); g.stroke();
        drawAim(time);
        /* next bubble */
        if (!over) {
          drawBubble(W - 52, SHOOT.y + 14, next, .92, .86);
          g.fillStyle = '#fff2d3'; g.font = '10px system-ui,sans-serif'; g.textAlign = 'center';
          g.fillText('NEXT', W - 52, SHOOT.y + 46);
        }
        if (ball) drawBubble(ball.x, ball.y, ball.color, 1);
        /* level label */
        g.fillStyle = '#fff2d3'; g.font = '11px system-ui,sans-serif'; g.textAlign = 'left';
        g.fillText('LEVEL ' + level, LEFT + 8, 16);
      }

      const loop = K.createLoop((dt, now) => {
        if (!active || destroyed) return;
        updateBall(dt);
        falling.forEach((piece) => { piece.vy += 500 * dt; piece.y += piece.vy * dt; });
        falling = falling.filter((piece) => piece.y < H + 40);
        draw(now);
      });

      function pointerAngle(event) {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (event.clientX - rect.left) / rect.width * W;
        const y = (event.clientY - rect.top) / rect.height * H;
        aim = Math.atan2(x - SHOOT.x, Math.max(12, SHOOT.y - y));
      }

      function down(event) {
        if (!active || over) return;
        event.preventDefault();
        aiming = true;
        pointerAngle(event);
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(event.pointerId); } catch (_) {} }
      }

      function move(event) {
        if (!aiming || !active || over) return;
        pointerAngle(event);
      }

      function up(event) {
        if (!aiming) return;
        pointerAngle(event);
        aiming = false;
        shoot();
      }

      const offs = [
        K.listen(canvas, 'pointerdown', down, { passive: false }),
        K.listen(canvas, 'pointermove', move),
        K.listen(canvas, 'pointerup', up),
        K.listen(canvas, 'pointercancel', () => { aiming = false; })
      ];

      nextBtn.addEventListener('click', () => {
        if (ball || over || !active) return;
        if (verified) {
          if (trace.length >= B.MAX_ACTIONS) { end(false, 'Action limit reached.'); return; }
          if (!verified.swap()) return;
          trace.push('swap');
        }
        const temp = current; current = next; next = temp;
        updateHud();
        setMsg('Bubbles swapped.', 1100);
      });
      resetBtn.addEventListener('click', () => {
        if (!active) return;
        buildLevel(level);
        setMsg('Level restarted.', 1200);
        ctx.save();
      });

      const engine = {
        start() {
          if (round) {
            if (!buildLevel(round.level)) {ctx.fail('Invalid verified Bubble Shooter round.');return;}
            active = true; loop.start();
            ctx.setStatus('Verified round · aim and release. Match three to pop.', 2400);
            return;
          }
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.grid) && saved.grid.length === B.ROWS) {
            const valid = saved.grid.every((row) => Array.isArray(row) && row.length === B.COLS && row.every((value) => Number.isInteger(value) && value >= 0 && value <= 6));
            if (valid) {
              grid = saved.grid.map((row) => row.slice());
              current = Math.max(1, Math.min(6, Number(saved.current) || randomColor()));
              next = Math.max(1, Math.min(6, Number(saved.next) || randomColor()));
              score = Math.max(0, Number(saved.score) || 0);
              shots = Math.max(0, Number(saved.shots) || 0);
              level = Math.max(1, Number(saved.level) || 1);
              over = Boolean(saved.over);
              ball = null; pops = []; falling = [];
              updateHud(); draw();
              if (over) buildLevel(level + 1);
            } else buildLevel(1);
          } else if (saved && saved.over) {
            buildLevel(Math.max(1, Number(saved.level) || 1) + 1);
          } else {
            buildLevel(1);
          }
          active = true;
          ctx.setLevel(level);
          ctx.setScore(score);
          loop.start();
          ctx.setStatus('Drag to aim and release. Match three to pop.', 2400);
        },
        pause() { active = false; aiming = false; loop.pause(); ctx.save(); },
        resume() { active = true; loop.resume(); },
        reset() { buildLevel(level); active = true; loop.start(); },
        nextLevel() { if (round) return false; buildLevel(level + 1); active = true; loop.start(); return true; },
        serialize() {
          return { grid: grid.map((row) => row.slice()), current, next, score, shots, level, over };
        },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(msgTimer);
          clearTimeout(finishTimer);
          loop.stop();
          offs.forEach((off) => off());
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
