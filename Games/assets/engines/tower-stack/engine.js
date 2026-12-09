/* Tower Stack: precise overlap trimming, perfect bonuses, pseudo-3D canvas. */
(function () {
  'use strict';
  const K = globalThis.KiroShared;
  if (!K || !globalThis.KiroEngines) return;

  const W = 360, H = 520, BASE_Y = 470, BLOCK_H = 21, DEPTH = 11;

  K.styles('tower-stack', `
  .ts{display:flex;flex-direction:column;gap:7px;width:100%;max-width:380px;padding:8px;align-items:center}
  .ts-wrap{position:relative;width:100%;border-radius:12px;overflow:hidden;border:1px solid #4a3548;background:#120d1c;touch-action:manipulation;cursor:pointer}
  .ts canvas{display:block;width:100%;height:auto}
  .ts-info{display:flex;justify-content:space-between;width:100%;font-size:10.5px;color:#d0bfd8;padding:0 4px}
  .ts-info b{color:#ffe0a8}
  .ts-drop{width:100%;min-height:46px;border-radius:11px;font-weight:800;background:linear-gradient(135deg,#f47a5a,#b8436a);color:#fff;border:0;font-size:14px;letter-spacing:.03em}
  .ts-drop:disabled{opacity:.5}
  `);

  const COLORS = [
    ['#ff8a5c', '#b8442f', '#ffb089'],
    ['#f7d06b', '#ad7f26', '#ffe7a6'],
    ['#8fe3c0', '#3d9a76', '#c2f5e1'],
    ['#8fb8f5', '#3e63a8', '#bdd8ff'],
    ['#d59cf0', '#8549a8', '#ecc7ff'],
    ['#ff9fc0', '#ad3f6b', '#ffc9dc']
  ];

  globalThis.KiroEngines.register('tower-stack', {
    title: 'Tower Stack',
    howTo: 'A block slides across the tower. Tap the playfield or press Space to drop it. Overlap keeps width; perfect drops keep full width and build a bonus streak.',
    difficulties: [{ id: 'normal', label: 'Normal' }],
    create(ctx) {
      let blocks = [];
      let movingX = 0, dir = 1, width = 220, speed = 135;
      let score = 0, perfectStreak = 0, combo = 0;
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
      wrap.append(view, info, drop);
      ctx.root.append(wrap);
      const g = canvas.getContext('2d', { alpha: false });

      const stars = [];
      const rnd = K.rng('tower-stack-stars');
      for (let i = 0; i < 60; i++) stars.push({ x: rnd() * W, y: rnd() * 300, r: rnd() * 1.6 + .4 });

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
        launchMoving();
        draw();
      }

      function launchMoving() {
        const fromLeft = blocks.length % 2 === 0;
        movingX = fromLeft ? 0 : W - width;
        dir = fromLeft ? 1 : -1;
      }

      function dropBlock() {
        if (!active || done) return;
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
        ctx.setScore(score);
        ctx.setLevel(blocks.length);
        heightEl.textContent = 'Height ' + blocks.length;
        speed = Math.min(360, 135 + blocks.length * 6.5);
        launchMoving();
        ctx.save();
      }

      function drawBlock(x, w, y, index, alpha) {
        const palette = COLORS[index % COLORS.length];
        g.globalAlpha = alpha == null ? 1 : alpha;
        /* side */
        g.fillStyle = palette[1];
        g.beginPath(); g.moveTo(x + w, y - BLOCK_H); g.lineTo(x + w + DEPTH, y - BLOCK_H - DEPTH); g.lineTo(x + w + DEPTH, y - DEPTH); g.lineTo(x + w, y); g.closePath(); g.fill();
        /* top */
        g.fillStyle = palette[2];
        g.beginPath(); g.moveTo(x, y - BLOCK_H); g.lineTo(x + DEPTH, y - BLOCK_H - DEPTH); g.lineTo(x + w + DEPTH, y - BLOCK_H - DEPTH); g.lineTo(x + w, y - BLOCK_H); g.closePath(); g.fill();
        /* front */
        const gradient = g.createLinearGradient(x, y - BLOCK_H, x + w, y);
        gradient.addColorStop(0, palette[0]); gradient.addColorStop(1, palette[1]);
        g.fillStyle = gradient; g.fillRect(x, y - BLOCK_H, w, BLOCK_H);
        g.globalAlpha = 1;
      }

      function draw(now) {
        const time = now || performance.now();
        /* sky */
        const sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#1a1230'); sky.addColorStop(.55, '#3a2145'); sky.addColorStop(1, '#0f0a18');
        g.fillStyle = sky; g.fillRect(0, 0, W, H);
        const shift = cameraShift();
        g.fillStyle = '#f7e7b5'; g.globalAlpha = .82; g.beginPath(); g.arc(292, 88, 30, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        stars.forEach((star, i) => {
          g.globalAlpha = .3 + Math.sin(time / 700 + i) * .2; g.fillStyle = '#fff4cf';
          g.fillRect(star.x, star.y, star.r, star.r);
        });
        g.globalAlpha = 1;
        /* skyline parallax */
        g.fillStyle = '#241a35';
        for (let i = 0; i < 13; i++) {
          const bx = (i * 41 + 7) % W, bh = 50 + ((i * 67) % 120), by = 330 - bh + (shift * .06) % 40;
          g.fillRect(bx, by, 30, bh);
          g.fillStyle = '#ffcf7a'; for (let wy = by + 10; wy < 330; wy += 16) if ((wy + i) % 3) g.fillRect(bx + 6, wy, 4, 6);
          g.fillStyle = '#241a35';
        }
        /* ground glow */
        const glow = g.createRadialGradient(W / 2, 470, 40, W / 2, 470, 260);
        glow.addColorStop(0, '#8a4b7a44'); glow.addColorStop(1, '#00000000');
        g.fillStyle = glow; g.fillRect(0, 320, W, 200);
        /* base */
        drawBlock(blocks[0] ? blocks[0].x - 40 : 30, (blocks[0] ? blocks[0].width : 220) + 80, BASE_Y + BLOCK_H, 0, .55);
        for (let i = 0; i < blocks.length; i++) {
          const y = blockY(i) + BLOCK_H;
          drawBlock(blocks[i].x, blocks[i].width, y, i);
        }
        if (!done && started) {
          const y = blockY(blocks.length) + BLOCK_H;
          drawBlock(movingX, width, y, blocks.length, .96);
          /* guide line */
          g.strokeStyle = '#ffffff33'; g.lineWidth = 1;
          const prev = blocks[blocks.length - 1];
          g.beginPath(); g.moveTo(prev.x, y - BLOCK_H - DEPTH - 2); g.lineTo(prev.x, y + 2); g.moveTo(prev.x + prev.width, y - BLOCK_H - DEPTH - 2); g.lineTo(prev.x + prev.width, y + 2); g.stroke();
        }
        /* debris */
        debris.forEach((piece) => {
          g.save(); g.translate(piece.x + piece.width / 2, piece.y); g.rotate(piece.rot);
          g.fillStyle = COLORS[piece.color % COLORS.length][1];
          g.fillRect(-piece.width / 2, 0, piece.width, BLOCK_H);
          g.fillStyle = COLORS[piece.color % COLORS.length][0];
          g.fillRect(-piece.width / 2, 0, piece.width, 4);
          g.restore();
        });
        if (flash) {
          const life = (time - flash.at) / 520;
          if (life > 1) flash = null;
          else {
            g.globalAlpha = 1 - life; g.strokeStyle = '#ffe08a'; g.lineWidth = 3;
            g.beginPath(); g.arc(flash.x, blockY(blocks.length - 1) - 10, 18 + life * 34, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
          }
        }
        /* vignette */
        const vignette = g.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 340);
        vignette.addColorStop(0, '#00000000'); vignette.addColorStop(1, '#00000066');
        g.fillStyle = vignette; g.fillRect(0, 0, W, H);
      }

      loop = K.createLoop((dt) => {
        if (!active || done) { draw(); return; }
        started = true;
        movingX += dir * speed * dt;
        if (movingX <= 0) { movingX = 0; dir = 1; }
        if (movingX + width >= W) { movingX = W - width; dir = -1; }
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
          const saved = ctx.saved;
          if (saved && saved.done) { reset(); }
          else if (saved && Array.isArray(saved.blocks) && saved.blocks.length) {
            blocks = saved.blocks.filter((b) => Number.isFinite(b.x) && Number.isFinite(b.width) && b.width > 1).map((b) => ({ x: b.x, width: b.width, perfect: Boolean(b.perfect) }));
            if (!blocks.length) blocks = [{ x: 70, width: 220 }];
            width = Number(saved.width) || blocks[blocks.length - 1].width;
            movingX = Number(saved.movingX) || 0;
            dir = saved.dir === -1 ? -1 : 1;
            speed = Number(saved.speed) || 135;
            score = Number(saved.score) || 0;
            perfectStreak = Number(saved.perfectStreak) || 0;
            combo = Number(saved.combo) || 0;
            done = Boolean(saved.done);
            started = !done;
          } else reset();
          active = true;
          drop.disabled = false;
          ctx.setScore(score); ctx.setLevel(blocks.length);
          heightEl.textContent = 'Height ' + Math.max(0, blocks.length - 1);
          streakEl.textContent = 'Perfect streak ' + perfectStreak;
          ctx.setStatus('Tap the playfield or press Space to drop.', 2200);
          loop.start();
          draw();
        },
        pause() { active = false; if (loop) loop.pause(); ctx.save(); },
        resume() { active = true; if (loop) loop.resume(); },
        reset() { reset(); active = true; loop.start(); },
        serialize() {
          return { blocks: blocks.map((b) => ({ x: b.x, width: b.width, perfect: Boolean(b.perfect) })), width, movingX, dir, speed, score, perfectStreak, combo, done };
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
