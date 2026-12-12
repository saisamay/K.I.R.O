/* Tower Stack: precise overlap trimming, perfect bonuses, pseudo-3D canvas. */
(function () {
  'use strict';
  const TOWER_RULES = (() => {
    // Exact 0.001 px units, 10-ms ticks. All game logic is shared by the
    // verified browser renderer and trusted backend, independent of the RAF.
    const UNIT = 1000, W = 360 * UNIT, TICK_MS = 10;
    const MAX_DROPS = 512, MAX_TICKS = 180000, MAX_GAP = 6000;
    function random(seed) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let z = Math.imul(a ^ (a >>> 15), a | 1);
        z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
        return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
      };
    }
    function step(s) {
      s.x += s.dir * s.speed * TICK_MS;
      if (s.x <= 0) { s.x = 0; s.dir = 1; }
      if (s.x + s.width >= W) { s.x = W - s.width; s.dir = -1; }
    }
    function launch(s) {
      const fromLeft = s.blocks.length % 2 === 0;
      s.x = fromLeft ? 0 : W - s.width;
      s.dir = fromLeft ? 1 : -1;
      // Seed determines the starting phase on the first approach, not hidden
      // positions, speeds, collision outcomes, or bonus values.
      const phase = Math.floor(s.random() * 30);
      for (let i = 0; i < phase; i++) step(s);
    }
    function create(seed) {
      if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Invalid Tower Stack seed');
      const s = { blocks: [{ x: 70 * UNIT, width: 220 * UNIT }], score: 0, streak: 0,
        width: 220 * UNIT, speed: 135, x: 0, dir: 1, ending: false, random: random(seed) };
      launch(s);
      return s;
    }
    function drop(s) {
      if (s.ending) throw new Error('Tower Stack already finished');
      const prev = s.blocks[s.blocks.length - 1];
      const left = Math.max(s.x, prev.x), right = Math.min(s.x + s.width, prev.x + prev.width);
      const overlap = right - left;
      if (overlap <= 0) { s.ending = true; return 'miss'; }
      const perfect = Math.abs(s.x - prev.x) <= 2400;
      s.streak = perfect ? s.streak + 1 : 0;
      if (perfect) {
        s.score += 2 + Math.min(6, s.streak);
        s.blocks.push({ ...prev, perfect: true });
      } else {
        s.score++;
        s.width = overlap;
        s.blocks.push({ x: left, width: overlap });
      }
      s.speed = Math.min(360, 135 + s.blocks.length * 6.5);
      launch(s);
      return perfect ? 'perfect' : 'trim';
    }
    return Object.freeze({UNIT,TICK_MS,MAX_DROPS,MAX_TICKS,MAX_GAP,create,step,drop});
  })();
  if (typeof module === 'object' && module.exports) module.exports = TOWER_RULES;
  if (typeof globalThis !== 'undefined') globalThis.KiroTowerRules = TOWER_RULES;
  const K = globalThis.KiroShared;
  if (!K || !globalThis.KiroEngines) return;

  const W = 360, H = 520, BASE_Y = 470, BLOCK_H = 21, DEPTH = 154;

  K.styles('tower-stack', `
.ts{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;justify-items:center;gap:8px;width:min(100%,360px);padding:4px}
  .ts-wrap{position:relative;width:100%;border-radius:15px;overflow:hidden;border:1px solid #b599f655;background:#100d24;touch-action:manipulation;cursor:pointer;box-shadow:0 9px 30px #060211a0}
  .ts canvas{display:block;width:100%;height:auto}
  .ts-best{position:absolute;top:3.7%;left:50%;transform:translateX(-50%);padding:4px 10px;border-radius:20px;background:#18122abf;border:1px solid #cdb8ff51;color:#f0eafa;font:750 11px/1.15 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;pointer-events:none}
  .ts-controls{display:grid;gap:6px;width:100%;min-width:0}
  .ts-info{display:flex;gap:5px;justify-content:space-between;width:100%;font:700 11px/1.2 system-ui,sans-serif;color:#eee7fe}
  .ts-info span{padding:5px 7px;background:#1e1631;border:1px solid #57417d;border-radius:7px}
  .ts-note{margin:0;font:600 11px/1.2 system-ui,sans-serif;color:#d8cdec;text-align:center}
  .ts-drop{width:100%;min-height:44px;border-radius:10px;border:1px solid #c8a8ff;background:linear-gradient(150deg,#d7b6ff,#9981ef);color:#201136;box-shadow:inset 0 1px #fff7;font:850 14px/1 system-ui,sans-serif;letter-spacing:.02em}
  .ts-drop:disabled{opacity:.5}
  #game-dialog .kc-stage:has(> .ts){container:kiro-tower-stage / size}
  @container kiro-tower-stage (height < 620px){
    .ts{width:min(100%,max(120px,calc((100cqh - 122px) * .69)))}
  }
  @container kiro-tower-stage (height < 470px){
    .ts{width:min(100%,500px);grid-template-columns:minmax(80px,min(66%,calc((100cqh - 12px) * .69))) minmax(0,1fr)}
    .ts-info{flex-wrap:wrap}
  }
  @media (orientation:landscape) and (max-height:600px){
    .ts{grid-template-columns:minmax(80px,min(55%,calc((100cqh - 12px) * .69))) minmax(0,1fr);width:min(100%,500px)}
  }
  `);

  const HUES = [32, 48, 69, 93, 120, 147, 167, 184, 202, 222, 244, 260, 283, 308, 337, 355];

  globalThis.KiroEngines.register('tower-stack', {
    title: 'Tower Stack',
    howTo: 'A block slides across the tower. Tap the playfield or press Space to drop it. Overlap keeps width; perfect drops keep full width and build a bonus streak.',
    difficulties: [{ id: 'normal', label: 'Normal' }],
    create(ctx) {
      const verified = ctx.verified?.gameId === 'tower-stack' ? ctx.verified : null;
      if (verified && (verified.verifierId !== 'tower-stack-v1' || verified.difficulty !== 'normal' ||
          !Number.isSafeInteger(verified.seed) || verified.seed < 0 || verified.seed > 0xffffffff ||
          !Number.isSafeInteger(verified.maxActions) || verified.maxActions < 1 || verified.maxActions > TOWER_RULES.MAX_DROPS)) {
        throw Error('Invalid verified Tower Stack challenge');
      }
      let fixed = null, frameTime = 0, gap = 0, totalTicks = 0;
      const evidence = [];
      const savePractice = () => { if (!verified) ctx.save(); };
      let blocks = [];
      let movingX = 0, dir = 1, width = 220, speed = 135;
      let score = 0, perfectStreak = 0, combo = 0, best = 0;
      let active = false, done = false, destroyed = false;
      let debris = [];
      let flash = null;
      let loop = null;
      let started = false;

      const wrap = K.el('div', 'ts');
      const view = K.el('div', 'ts-wrap');
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      canvas.setAttribute('aria-label', 'Tower Stack playfield');
      view.append(canvas);
      const info = K.el('div', 'ts-info');
      const heightEl = K.el('span', '', 'Height 0');
      const streakEl = K.el('span', '', 'Perfect streak 0');
      info.append(heightEl, streakEl);
      const drop = K.button('Drop block', 'ts-drop');
      const controls = K.el('div', 'ts-controls');
      const bestEl = K.el('span', 'ts-best', 'Best 0');
      const playNote = K.el('p', 'ts-note', 'Line up the blocks before you drop.');
      controls.append(info, playNote, drop);
      view.append(bestEl);
      wrap.append(view, controls);
      ctx.root.append(wrap);
      const g = canvas.getContext('2d', { alpha: false });

      const stars = [];
      const rnd = K.rng('tower-stack-stars');
      const backdrop = document.createElement('canvas');
      backdrop.width = W; backdrop.height = H;
      const bg = backdrop.getContext('2d', { alpha: false });
      const night = bg.createLinearGradient(0, 0, 0, H);
      night.addColorStop(0, '#100d24'); night.addColorStop(.64, '#0e0b1a'); night.addColorStop(1, '#19102a');
      bg.fillStyle = night; bg.fillRect(0, 0, W, H);
      const nebula = bg.createRadialGradient(195, 370, 8, 195, 370, 206);
      nebula.addColorStop(0, '#512c6d59'); nebula.addColorStop(1, '#170e2300');
      bg.fillStyle = nebula; bg.fillRect(0, 0, W, H);
      for (let i = 0; i < 166; i++) {
        const x = rnd() * W, y = rnd() * H, r = rnd() ** 4 + .28, a = .22 + rnd() * .63;
        bg.globalAlpha = a; bg.fillStyle = i % 5 ? '#e5dbff' : '#ffe5b2';
        bg.beginPath(); bg.arc(x, y, r, 0, Math.PI * 2); bg.fill();
        if (i % 17 === 0) stars.push({ x, y, r });
      }
      bg.globalAlpha = 1;

      function cameraShift() { return Math.max(0, blocks.length * BLOCK_H - 200); }

      function blockY(index) { return BASE_Y - index * BLOCK_H + cameraShift(); }

      function reset() {
        blocks = [{ x: 70, width: 220 }];
        width = 220; movingX = 0; dir = 1; speed = 135;
        score = 0; perfectStreak = 0; combo = 0; debris = []; flash = null; done = false; started = false;
        ctx.setScore(0); ctx.setLevel(1);
        heightEl.textContent = 'Height 0';
        streakEl.textContent = 'Perfect streak 0';
        drop.disabled = false;
        if (verified) {
          fixed = TOWER_RULES.create(verified.seed);
          frameTime = gap = totalTicks = 0;
          evidence.length = 0;
          syncFixed();
        } else launchMoving();
        draw();
      }

      function launchMoving() {
        const fromLeft = blocks.length % 2 === 0;
        movingX = fromLeft ? 0 : W - width;
        dir = fromLeft ? 1 : -1;
      }

      function syncFixed() {
        const unit = TOWER_RULES.UNIT;
        movingX = fixed.x / unit;
        width = fixed.width / unit;
        score = fixed.score;
        perfectStreak = combo = fixed.streak;
      }

      function finishFixed(detail, withProof) {
        active = false; done = true;
        if (loop) loop.pause();
        drop.disabled = true;
        ctx.sfx.bad();
        ctx.finish({ win: false, score, level: blocks.length, detail,
          ...(withProof ? { proof: { actions: evidence.slice() } } : {})
        });
        draw();
      }

      function verifiedDrop() {
        if (!gap) return;
        const prior = blocks[blocks.length - 1];
        const from = movingX, fromWidth = width, newHeight = blocks.length;
        evidence.push(gap);
        gap = 0;
        const result = TOWER_RULES.drop(fixed);
        if (result === 'miss') {
          finishFixed('The tower toppled at height ' + blocks.length + ' with a score of ' + score + '.', true);
          return;
        }
        const placed = fixed.blocks[fixed.blocks.length - 1];
        blocks.push({ x: placed.x / TOWER_RULES.UNIT, width: placed.width / TOWER_RULES.UNIT, perfect: placed.perfect });
        syncFixed();
        if (result === 'perfect') {
          flash = { x: prior.x + prior.width / 2, at: performance.now() };
          ctx.sfx.good(); K.haptic(12);
        } else {
          if (from < prior.x) debris.push({ x: from, width: prior.x - from, y: blockY(newHeight) - BLOCK_H, vy: 20, rot: -.4, color: newHeight });
          else if (from + fromWidth > prior.x + prior.width) debris.push({ x: prior.x + prior.width, width: from + fromWidth - (prior.x + prior.width), y: blockY(newHeight) - BLOCK_H, vy: 20, rot: .4, color: newHeight });
          ctx.sfx.click(); K.haptic(6);
        }
        best = Math.max(best, score);
        bestEl.textContent = 'Best ' + best;
        streakEl.textContent = 'Perfect streak ' + perfectStreak;
        ctx.setScore(score); ctx.setLevel(blocks.length);
        heightEl.textContent = 'Height ' + (blocks.length - 1);
        if (evidence.length >= verified.maxActions) finishFixed('The verified run reached its drop limit. No points were submitted.', false);
      }

      function dropBlock() {
        if (!active || done) return;
        if (verified) { verifiedDrop(); return; }
        const prev = blocks[blocks.length - 1];
        const left = Math.max(movingX, prev.x);
        const right = Math.min(movingX + width, prev.x + prev.width);
        const overlap = right - left;
        if (overlap <= 0) {
          done = true; active = false;
          if (loop) loop.pause();
          ctx.sfx.bad();
          ctx.finish({ win: false, score, level: blocks.length, detail: 'The tower toppled at height ' + blocks.length + ' with a score of ' + score + '.' });
          draw();
          return;
        }
        const perfect = Math.abs(movingX - prev.x) <= 2.4;
        if (perfect) {
          perfectStreak++; combo++;
          score += 1 + Math.min(6, combo);
          blocks.push({ x: prev.x, width: prev.width, perfect: true });
          flash = { x: prev.x + prev.width / 2, at: performance.now() };
          ctx.sfx.good(); K.haptic(12);
          streakEl.textContent = 'Perfect streak ' + perfectStreak;
        } else {
          perfectStreak = 0; combo = 0;
          if (movingX < prev.x) debris.push({ x: movingX, width: prev.x - movingX, y: blockY(blocks.length) - BLOCK_H, vy: 20, rot: -.4, color: blocks.length });
          else if (movingX + width > prev.x + prev.width) debris.push({ x: prev.x + prev.width, width: movingX + width - (prev.x + prev.width), y: blockY(blocks.length) - BLOCK_H, vy: 20, rot: .4, color: blocks.length });
          width = overlap;
          blocks.push({ x: left, width: overlap });
          ctx.sfx.click(); K.haptic(6);
        }
        score += 1;
        best = Math.max(best, score);
        bestEl.textContent = 'Best ' + best;
        streakEl.textContent = 'Perfect streak ' + perfectStreak;
        ctx.setScore(score);
        ctx.setLevel(blocks.length);
        heightEl.textContent = 'Height ' + (blocks.length - 1);
        speed = Math.min(360, 135 + blocks.length * 6.5);
        launchMoving();
        savePractice();
      }

      // The underlying one-axis overlap stays unchanged. Only its presentation is
      // projected so the moving edge, trimmed edge and landing plane stay aligned.
      function project(x, z, y) {
        return [68 + .68 * x - .39 * z, y - .37 * x - .22 * z];
      }
      function polygon(points, fill, stroke) {
        g.beginPath(); g.moveTo(...points[0]);
        for (const p of points.slice(1)) g.lineTo(...p);
        g.closePath(); g.fillStyle = fill; g.fill();
        if (stroke) { g.strokeStyle = stroke; g.lineWidth = .7; g.stroke(); }
      }
      function surface(x, width, z, y) {
        return [project(x, 0, y), project(x + width, 0, y),
          project(x + width, z, y), project(x, z, y)];
      }
      function drawBlock(x, w, y, index, alpha = 1, depth = DEPTH, h = BLOCK_H) {
        if (w <= 0) return;
        const hue = HUES[(index + HUES.length) % HUES.length];
        const upper = surface(x, w, depth, y - h);
        const lower = surface(x, w, depth, y);
        const light = g.createLinearGradient(upper[3][0], upper[2][1], upper[1][0] + .01, upper[0][1]);
        light.addColorStop(0, `hsl(${hue} 89% 73%)`); light.addColorStop(1, `hsl(${hue} 67% 55%)`);
        g.globalAlpha = alpha;
        polygon([upper[0], upper[3], lower[3], lower[0]], `hsl(${hue} 69% 35%)`);
        polygon([upper[0], upper[1], lower[1], lower[0]], `hsl(${hue} 71% 49%)`);
        polygon(upper, light, `hsl(${hue} 93% 81% / .64)`);
        g.globalAlpha = 1;
      }

      function draw(now = performance.now()) {
        g.drawImage(backdrop, 0, 0);
        for (let i = 0; i < stars.length; i++) {
          const star = stars[i];
          g.globalAlpha = .20 + .18 * Math.sin(now * .002 + i);
          g.fillStyle = '#fff'; g.beginPath(); g.arc(star.x, star.y, star.r * 1.7, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        const foundationY = BASE_Y + BLOCK_H + cameraShift();
        drawBlock(54, 250, foundationY + 12, -1, .72, DEPTH + 12, 18);
        for (let i = 0; i < blocks.length; i++) {
          const y = blockY(i) + BLOCK_H;
          if (y < 0 || y > H + 180) continue;
          drawBlock(blocks[i].x, blocks[i].width, y, i);
        }
        if (!done && started) {
          const y = blockY(blocks.length) + BLOCK_H;
          const prev = blocks[blocks.length - 1];
          const target = surface(prev.x, prev.width, DEPTH, y);
          g.beginPath(); g.moveTo(...target[0]); target.slice(1).forEach(p => g.lineTo(...p)); g.closePath();
          g.setLineDash([4, 5]); g.strokeStyle = '#fff4dfaa'; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]);
          drawBlock(movingX, width, y - 38, blocks.length);
        }
        for (const piece of debris) {
          const [x, y] = project(piece.x + piece.width / 2, 0, piece.y);
          g.save(); g.translate(x, y); g.rotate(piece.rot);
          g.fillStyle = `hsl(${HUES[piece.color % HUES.length]} 74% 61%)`;
          g.fillRect(-piece.width * .34, 0, piece.width * .68, BLOCK_H * .7);
          g.restore();
        }
        if (flash) {
          const life = (now - flash.at) / 520;
          if (life > 1) flash = null;
          else {
            const [x,y] = project(flash.x, DEPTH / 2, blockY(blocks.length - 1) - 9);
            g.globalAlpha = Math.max(0, 1 - life); g.strokeStyle = '#fff0a8'; g.lineWidth = 2;
            g.beginPath(); g.ellipse(x, y, 18 + life * 37, 9 + life * 17, -.35, 0, Math.PI * 2); g.stroke();
            g.globalAlpha = 1;
          }
        }
      }

      loop = K.createLoop((dt) => {
        if (!active || done) { draw(); return; }
        started = true;
        if (verified) {
          frameTime += dt * 1000;
          while (frameTime + 1e-7 >= TOWER_RULES.TICK_MS) {
            frameTime -= TOWER_RULES.TICK_MS;
            if (gap === TOWER_RULES.MAX_GAP || totalTicks === TOWER_RULES.MAX_TICKS) {
              finishFixed('The verified run reached its time limit. No points were submitted.', false);
              return;
            }
            TOWER_RULES.step(fixed);
            gap++; totalTicks++;
          }
          syncFixed();
        } else {
          movingX += dir * speed * dt;
          if (movingX <= 0) { movingX = 0; dir = 1; }
          if (movingX + width >= W) { movingX = W - width; dir = -1; }
        }
        debris.forEach((piece) => { piece.vy += 620 * dt; piece.y += piece.vy * dt; piece.rot += dt * 2.4; });
        debris = debris.filter((piece) => piece.y < H + 80);
        draw();
      });

      view.addEventListener('pointerdown', (event) => { event.preventDefault(); dropBlock(); });
      drop.addEventListener('click', dropBlock);
      const key = (event) => {
        if (event.code === 'Space' && !event.repeat && !event.target.closest('input,textarea,select')) {
          event.preventDefault();
          dropBlock();
        }
      };
      document.addEventListener('keydown', key);

      const engine = {
        start() {
          const saved = verified ? null : ctx.saved;
          if (saved && saved.done) { reset(); }
          else if (saved && Array.isArray(saved.blocks) && saved.blocks.length) {
            blocks = saved.blocks.filter((b) => Number.isFinite(b.x) && Number.isFinite(b.width) && b.width > 1).map((b) => ({ x: b.x, width: b.width, perfect: Boolean(b.perfect) }));
            if (!blocks.length) blocks = [{ x: 70, width: 220 }];
            width = Number(saved.width) || blocks[blocks.length - 1].width;
            movingX = Number(saved.movingX) || 0;
            dir = saved.dir === -1 ? -1 : 1;
            speed = Number(saved.speed) || 135;
            score = Number(saved.score) || 0;
            best = Math.max(score, Number(saved.best) || 0);
            perfectStreak = Number(saved.perfectStreak) || 0;
            combo = Number(saved.combo) || 0;
            done = Boolean(saved.done);
            started = !done;
          } else reset();
          active = true;
          drop.disabled = false;
          bestEl.textContent = 'Best ' + best;
          ctx.setScore(score); ctx.setLevel(blocks.length);
          heightEl.textContent = 'Height ' + Math.max(0, blocks.length - 1);
          streakEl.textContent = 'Perfect streak ' + perfectStreak;
          ctx.setStatus('Tap the playfield or press Space to drop.', 2200);
          loop.start();
          draw();
        },
        pause() { active = false; if (loop) loop.pause(); savePractice(); },
        resume() { active = true; if (loop) loop.resume(); },
        reset() { reset(); active = true; loop.start(); },
        serialize() {
          if (verified) return null;
          return { blocks: blocks.map((b) => ({ x: b.x, width: b.width, perfect: Boolean(b.perfect) })), width, movingX, dir, speed, score, perfectStreak, combo, done, best };
        },
        destroy() {
          destroyed = true; active = false;
          if (loop) loop.stop();
          document.removeEventListener('keydown', key);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
