/* Hidden Objects: three procedurally illustrated scenes with canvas hit detection,
 * pan/zoom, hints, timer and saved progress. Original vector artwork. */
(function hiddenObjects(R) {
  'use strict';
  if (typeof module === 'object' && module.exports) { module.exports = R; return; }
  const K = globalThis.KiroShared;
  if (!K || !globalThis.KiroEngines) return;

  const {W, H, SCENES, LIMIT, HINTS} = R;

  K.styles('hidden-objects', `
  .ho{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;width:100%;max-width:520px;padding:7px;border:1px solid #3474a2;border-radius:17px;background:linear-gradient(160deg,#115586,#122f50 55%,#12243c);color:#fff}
  .ho-bar{display:flex;gap:6px;align-items:center;justify-content:space-between;padding:4px;border-radius:10px;background:linear-gradient(125deg,#72c4ed,#2873b5);color:#0a2b43}
  .ho-bar strong{font-size:clamp(12px,3.4vw,16px);line-height:1.15}
  .ho-tools{display:flex;gap:4px}
  .ho-tools button{min-height:44px;padding:3px 8px;background:#123958;border:1px solid #abd9ec;color:white;white-space:nowrap}
  .ho-tools button[aria-pressed=true]{border-color:#f4cd65;color:#fff1b3;background:#413513}
  .ho-viewport{position:relative;justify-self:center;width:min(94%,max(200px,54dvh));aspect-ratio:4/5;overflow:hidden;border-radius:10px;border:2px solid #71b5d5;background:#10130d;touch-action:none;cursor:crosshair}
  .ho-viewport canvas{display:block;width:100%;height:100%;transform-origin:50% 50%}
  .ho-viewport.flash{animation:ho-flash .35s}
  @keyframes ho-flash{30%{border-color:#ff718f}}
  .ho-targets{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
  .ho-chip{position:relative;display:grid;justify-items:center;align-content:start;gap:1px;padding:2px 1px 4px;border:1px solid #c5dfeb;border-radius:7px;background:#f6fcff;color:#163448;font-size:10px;line-height:1.05;text-align:center;overflow-wrap:anywhere}
  .ho-chip img{width:24px;height:24px}
  .ho-chip.done{background:#c5ebd5;text-decoration:line-through}
  .ho-chip.done:after{content:"✓";position:absolute;top:1px;right:2px;color:#154d28;font-size:12px;font-weight:900}
  .ho-note{margin:0;font-size:11px;color:#def5ff;text-align:center;min-height:1.2em}
  @media (orientation:portrait) and (max-height:680px){
    .ho-viewport{width:min(94%,max(134px,33dvh))}
  }
  @media (orientation:landscape) and (max-height:520px){
    .ho{grid-template-columns:minmax(140px,1fr) minmax(145px,.95fr);align-items:center}
    .ho-bar{grid-column:1/-1}
    .ho-viewport{grid-column:1;grid-row:2/4;width:min(100%,max(120px,41dvh))}
    .ho-targets{grid-template-columns:repeat(3,minmax(0,1fr))}
  }
  @media (prefers-reduced-motion:reduce){.ho-viewport.flash{animation:none;border-color:#ff718f}}
  `);

  /* ---------- drawing helpers ---------- */
  function rr(g, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + radius, y);
    g.arcTo(x + w, y, x + w, y + h, radius);
    g.arcTo(x + w, y + h, x, y + h, radius);
    g.arcTo(x, y + h, x, y, radius);
    g.arcTo(x, y, x + w, y, radius);
    g.closePath();
  }
  function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.closePath(); }
  function ellipse(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); g.closePath(); }
  function poly(g, points) { g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); }

  /* ---------- object artwork: local coordinates, base radius ~28 ---------- */
  const ART = {
    mushroom(g) {
      g.fillStyle = '#e6d3b0'; rr(g, -7, -2, 14, 26, 6); g.fill();
      g.fillStyle = '#b8443f'; g.beginPath(); g.arc(0, -4, 22, Math.PI, 0); g.fill();
      g.fillStyle = '#f4e7d0';
      [[-11, -12, 3], [5, -16, 3.4], [12, -8, 2.4], [-3, -20, 2.2]].forEach(([x, y, r]) => { circle(g, x, y, r); g.fill(); });
      g.strokeStyle = '#7d2c2b'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, -4, 22, Math.PI, 0); g.stroke();
    },
    key(g) {
      g.strokeStyle = '#d9b447'; g.fillStyle = '#e8c65b'; g.lineWidth = 5; g.lineCap = 'round';
      circle(g, -9, 0, 10); g.stroke();
      g.beginPath(); g.moveTo(2, 0); g.lineTo(24, 0); g.stroke();
      g.beginPath(); g.moveTo(18, 0); g.lineTo(18, 9); g.moveTo(24, 0); g.lineTo(24, 7); g.stroke();
      g.fillStyle = '#fff3bb'; circle(g, -9, 0, 3); g.fill();
    },
    lantern(g) {
      g.strokeStyle = '#6f5a3a'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(0, -22, 8, Math.PI, 0); g.stroke();
      g.fillStyle = '#3b3324'; rr(g, -11, -16, 22, 6, 2); g.fill(); rr(g, -13, 20, 26, 5, 2); g.fill();
      g.fillStyle = '#ffcf6a'; rr(g, -9, -10, 18, 30, 4); g.fill();
      g.fillStyle = '#fff2b5'; circle(g, 0, 4, 5); g.fill();
      g.strokeStyle = '#6f5a3a'; g.lineWidth = 2; rr(g, -11, -12, 22, 34, 4); g.stroke();
    },
    feather(g) {
      g.strokeStyle = '#8fd3c4'; g.fillStyle = '#bdeee2'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(3, 26); g.quadraticCurveTo(-18, 2, 5, -24); g.quadraticCurveTo(20, 2, -1, 24); g.closePath(); g.fill();
      g.strokeStyle = '#4c9b8b'; g.beginPath(); g.moveTo(3, 26); g.quadraticCurveTo(-2, 0, 5, -24); g.stroke();
      g.strokeStyle = '#7ab8ab'; for (let y = 16; y > -18; y -= 7) { g.beginPath(); g.moveTo(3, y); g.lineTo(-10 + y * .2, y - 5); g.stroke(); }
    },
    acorn(g) {
      g.fillStyle = '#a9743f'; ellipse(g, 0, 6, 12, 16, .1); g.fill();
      g.fillStyle = '#6d4826'; g.beginPath(); g.ellipse(0, -8, 14, 8, 0, Math.PI, 0); g.fill();
      g.strokeStyle = '#4f341a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -15); g.lineTo(1, -23); g.stroke();
      g.fillStyle = '#c48d55'; ellipse(g, -4, 2, 4, 7, .2); g.fill();
    },
    gem(g) {
      g.fillStyle = '#74d7e8'; poly(g, [[0, -24], [18, -8], [12, 20], [0, 27], [-13, 20], [-19, -8]]); g.fill();
      g.fillStyle = '#bff2fa'; poly(g, [[0, -24], [18, -8], [0, -2], [-19, -8]]); g.fill();
      g.fillStyle = '#43a9c2'; poly(g, [[0, -2], [12, 20], [0, 27], [-13, 20]]); g.fill();
      g.strokeStyle = '#e9fcff'; g.lineWidth = 1; poly(g, [[0, -24], [18, -8], [12, 20], [0, 27], [-13, 20], [-19, -8]]); g.stroke();
    },
    snail(g) {
      g.fillStyle = '#bcae86'; g.beginPath(); g.ellipse(2, 18, 20, 7, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#bcae86'; g.lineWidth = 3; g.beginPath(); g.moveTo(16, 16); g.quadraticCurveTo(22, 4, 18, -4); g.stroke();
      g.fillStyle = '#8c5f3f'; circle(g, -4, 2, 15); g.fill();
      g.strokeStyle = '#e0c39d'; g.lineWidth = 2; g.beginPath(); g.arc(-4, 2, 9, 0, Math.PI * 1.7); g.stroke(); g.beginPath(); g.arc(-4, 2, 4, 0, Math.PI * 1.4); g.stroke();
      g.strokeStyle = '#bcae86'; g.lineWidth = 2; g.beginPath(); g.moveTo(-16, 12); g.lineTo(-22, 22); g.moveTo(-12, 14); g.lineTo(-16, 24); g.stroke();
    },
    butterfly(g) {
      g.fillStyle = '#e9a64d'; ellipse(g, -11, -4, 12, 16, -.6); g.fill(); ellipse(g, 11, -4, 12, 16, .6); g.fill();
      g.fillStyle = '#f7d08a'; ellipse(g, -8, 10, 8, 9, -.25); g.fill(); ellipse(g, 8, 10, 8, 9, .25); g.fill();
      g.fillStyle = '#4b3320'; ellipse(g, 0, 2, 3, 17, 0); g.fill();
      g.strokeStyle = '#4b3320'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -14); g.quadraticCurveTo(-7, -24, -11, -20); g.moveTo(0, -14); g.quadraticCurveTo(7, -24, 11, -20); g.stroke();
      g.fillStyle = '#7a4c28'; circle(g, -7, -2, 2.4); g.fill(); circle(g, 7, -2, 2.4); g.fill();
    },
    ring(g) {
      g.strokeStyle = '#e5c15d'; g.lineWidth = 5; circle(g, 0, 7, 13); g.stroke();
      g.fillStyle = '#8fe7ff'; poly(g, [[0, -25], [9, -13], [0, -4], [-9, -13]]); g.fill();
      g.strokeStyle = '#e8fbff'; g.lineWidth = 1; poly(g, [[0, -25], [9, -13], [0, -4], [-9, -13]]); g.stroke();
    },
    watch(g) {
      g.fillStyle = '#d8b64d'; circle(g, 0, 2, 18); g.fill();
      g.fillStyle = '#f5ecd0'; circle(g, 0, 2, 14); g.fill();
      g.strokeStyle = '#5a4a2d'; g.lineWidth = 1.4; for (let a = 0; a < 12; a++) { const r = a * Math.PI / 6; g.beginPath(); g.moveTo(Math.cos(r) * 11, 2 + Math.sin(r) * 11); g.lineTo(Math.cos(r) * 13, 2 + Math.sin(r) * 13); g.stroke(); }
      g.strokeStyle = '#3c3323'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -6); g.moveTo(0, 2); g.lineTo(7, 6); g.stroke();
      g.strokeStyle = '#c7a23c'; g.lineWidth = 2.4; g.beginPath(); g.arc(0, -22, 5, Math.PI, 0); g.stroke();
      g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -15); g.stroke();
    },
    ink(g) {
      g.fillStyle = '#cfd7e6'; rr(g, -14, -8, 28, 30, 5); g.fill();
      g.fillStyle = '#22203a'; rr(g, -10, 6, 20, 14, 3); g.fill();
      g.fillStyle = '#3a3558'; rr(g, -8, -12, 16, 8, 3); g.fill();
      g.fillStyle = '#e8edf7'; rr(g, -8, 2, 16, 6, 2); g.fill();
      g.fillStyle = '#6a5b8f'; rr(g, -5, 4, 10, 2, 1); g.fill();
    },
    quill(g) {
      g.strokeStyle = '#f1ead7'; g.fillStyle = '#fbf6e8'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-16, 24); g.quadraticCurveTo(14, 8, 17, -24); g.quadraticCurveTo(-2, -26, -12, 8); g.closePath(); g.fill();
      g.strokeStyle = '#8b7f66'; g.beginPath(); g.moveTo(-16, 24); g.lineTo(17, -24); g.stroke();
      g.fillStyle = '#c9a94e'; g.beginPath(); g.moveTo(-16, 24); g.lineTo(-22, 30); g.lineTo(-14, 28); g.closePath(); g.fill();
    },
    candle(g) {
      g.fillStyle = '#e8e2cf'; rr(g, -9, -8, 18, 30, 3); g.fill();
      g.fillStyle = '#b8ae95'; rr(g, -11, 20, 22, 5, 2); g.fill();
      g.fillStyle = '#ffb84d'; g.beginPath(); g.moveTo(0, -26); g.quadraticCurveTo(9, -14, 0, -8); g.quadraticCurveTo(-8, -14, 0, -26); g.fill();
      g.fillStyle = '#fff0a8'; ellipse(g, 0, -15, 3, 6, 0); g.fill();
    },
    spectacles(g) {
      g.strokeStyle = '#b98b3c'; g.lineWidth = 3;
      circle(g, -12, 0, 11); g.stroke(); circle(g, 12, 0, 11); g.stroke();
      g.beginPath(); g.moveTo(-2, 0); g.quadraticCurveTo(0, -4, 2, 0); g.stroke();
      g.beginPath(); g.moveTo(-23, -2); g.lineTo(-31, -7); g.moveTo(23, -2); g.lineTo(31, -7); g.stroke();
      g.fillStyle = '#bfe6e055'; circle(g, -12, 0, 9); g.fill(); circle(g, 12, 0, 9); g.fill();
    },
    letter(g) {
      g.fillStyle = '#efe4c8'; rr(g, -22, -14, 44, 30, 2); g.fill();
      g.strokeStyle = '#c9b98e'; g.lineWidth = 1; g.beginPath(); g.moveTo(-22, -14); g.lineTo(0, 2); g.lineTo(22, -14); g.stroke();
      g.fillStyle = '#9e3438'; circle(g, 0, 2, 6); g.fill();
      g.fillStyle = '#c45458'; circle(g, 0, 2, 3.5); g.fill();
    },
    mouse(g) {
      g.fillStyle = '#8d8a84'; ellipse(g, 0, 4, 17, 11, 0); g.fill();
      g.fillStyle = '#a9a59d'; circle(g, -10, -6, 7); g.fill(); circle(g, 7, -8, 6); g.fill();
      g.fillStyle = '#d8b6b6'; circle(g, -10, -6, 4); g.fill(); circle(g, 7, -8, 3.4); g.fill();
      g.fillStyle = '#2b2927'; circle(g, 8, 0, 1.6); g.fill();
      g.strokeStyle = '#7c7972'; g.lineWidth = 2; g.beginPath(); g.moveTo(16, 6); g.quadraticCurveTo(28, 8, 25, 20); g.stroke();
    },
    coin(g) {
      g.fillStyle = '#d9b447'; circle(g, 0, 0, 18); g.fill();
      g.strokeStyle = '#a9872c'; g.lineWidth = 1.5; circle(g, 0, 0, 14); g.stroke();
      g.fillStyle = '#fff0a8'; poly(g, [[0, -9], [3, -2], [10, 0], [3, 2], [0, 9], [-3, 2], [-10, 0], [-3, -2]]); g.fill();
    },
    seahorse(g) {
      g.strokeStyle = '#e3a45c'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(6, -22); g.quadraticCurveTo(-16, -8, 0, 8); g.quadraticCurveTo(14, 20, 2, 26); g.stroke();
      g.lineWidth = 5; g.beginPath(); g.moveTo(6, -22); g.lineTo(18, -24); g.stroke();
      g.fillStyle = '#e3a45c'; g.beginPath(); g.moveTo(-10, -4); g.lineTo(-20, -12); g.lineTo(-8, -12); g.closePath(); g.fill();
      g.fillStyle = '#3a2415'; circle(g, 5, -21, 1.5); g.fill();
    },
    starfish(g) {
      g.fillStyle = '#e8876a'; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 25; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.fill();
      g.fillStyle = '#ffc0a8'; circle(g, 0, 0, 3); g.fill();
      g.strokeStyle = '#c96a50'; g.lineWidth = 1; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); g.stroke(); }
    },
    shell(g) {
      g.fillStyle = '#d9a6a0'; g.beginPath(); g.moveTo(0, 22); g.quadraticCurveTo(-26, 4, -18, -18); g.quadraticCurveTo(0, -26, 18, -18); g.quadraticCurveTo(26, 4, 0, 22); g.fill();
      g.strokeStyle = '#a76a66'; g.lineWidth = 1.2;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(0, 21); g.quadraticCurveTo(i * 9, -2, i * 8, -19); g.stroke(); }
      g.fillStyle = '#f4d9d2'; circle(g, 0, 20, 4); g.fill();
    },
    pearl(g) {
      g.fillStyle = '#c9a6a0'; g.beginPath(); g.moveTo(-24, 16); g.quadraticCurveTo(-22, -12, 0, -18); g.quadraticCurveTo(22, -12, 24, 16); g.closePath(); g.fill();
      g.fillStyle = '#f3ece4'; circle(g, 0, 2, 10); g.fill();
      g.fillStyle = '#fff'; circle(g, -3, -1, 3); g.fill();
      g.strokeStyle = '#a87f7c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-24, 16); g.quadraticCurveTo(-22, -12, 0, -18); g.quadraticCurveTo(22, -12, 24, 16); g.stroke();
    },
    anchor(g) {
      g.strokeStyle = '#7890a3'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 24); g.stroke();
      circle(g, 0, -25, 6); g.stroke();
      g.beginPath(); g.moveTo(-16, -8); g.lineTo(16, -8); g.stroke();
      g.beginPath(); g.moveTo(-20, 6); g.quadraticCurveTo(-18, 24, 0, 24); g.quadraticCurveTo(18, 24, 20, 6); g.stroke();
    },
    bottle(g) {
      g.fillStyle = '#8fc7c0'; rr(g, -11, -4, 22, 30, 8); g.fill();
      g.fillStyle = '#b9ded9'; rr(g, -7, -22, 14, 20, 5); g.fill();
      g.fillStyle = '#b98b52'; rr(g, -8, -26, 16, 6, 2); g.fill();
      g.fillStyle = '#f2e6c8'; rr(g, -7, 4, 14, 16, 2); g.fill();
      g.strokeStyle = '#a5726a'; g.lineWidth = 1; g.beginPath(); g.moveTo(-5, 8); g.lineTo(5, 8); g.moveTo(-5, 12); g.lineTo(4, 12); g.stroke();
    },
    crab(g) {
      g.fillStyle = '#d9634e'; ellipse(g, 0, 4, 18, 12, 0); g.fill();
      g.strokeStyle = '#d9634e'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-14, 0); g.lineTo(-27, -9); g.lineTo(-24, -18); g.stroke();
      g.beginPath(); g.moveTo(14, 0); g.lineTo(27, -9); g.lineTo(24, -18); g.stroke();
      for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 8, 14); g.lineTo(i * 12, 24); g.stroke(); }
      g.fillStyle = '#3a1b16'; circle(g, -5, -7, 2); g.fill(); circle(g, 5, -7, 2); g.fill();
    },
    fishhook(g) {
      g.strokeStyle = '#a8b6c4'; g.lineWidth = 3; g.lineCap = 'round';
      g.beginPath(); g.moveTo(10, -24); g.lineTo(10, -8); g.quadraticCurveTo(10, 14, -2, 14); g.quadraticCurveTo(-13, 14, -13, 2); g.stroke();
      g.beginPath(); g.moveTo(-13, 2); g.lineTo(-13, 10); g.stroke();
      circle(g, 10, -25, 4); g.stroke();
      g.strokeStyle = '#d8c6a4'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(10, -30); g.quadraticCurveTo(18, -38, 24, -30); g.stroke();
    },
    crown(g) {
      g.fillStyle = '#d9b447'; poly(g, [[-22, 14], [-22, -12], [-12, -3], [0, -20], [12, -3], [22, -12], [22, 14]]); g.fill();
      g.fillStyle = '#f5d97a'; rr(g, -22, 10, 44, 7, 2); g.fill();
      g.fillStyle = '#e06a7a'; circle(g, -12, 6, 2.6); g.fill(); g.fillStyle = '#6ab8d9'; circle(g, 12, 6, 2.6); g.fill(); g.fillStyle = '#8fd6a6'; circle(g, 0, -4, 3); g.fill();
    }
  };

  function drawSceneBackground(g, scene, time) {
    const p = scene.palette;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, p.sky); grad.addColorStop(1, p.haze);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);

    /* Vignette */
    const vignette = g.createRadialGradient(W / 2, H * .45, 80, W / 2, H * .45, H * .75);
    vignette.addColorStop(0, '#ffffff08'); vignette.addColorStop(1, '#00000055');
    g.fillStyle = vignette; g.fillRect(0, 0, W, H);

    if (scene.id === 'forest') {
      g.fillStyle = '#f4edc8'; g.globalAlpha = .8; circle(g, 500, 105, 42); g.fill(); g.globalAlpha = 1;
      for (let i = 0; i < 7; i++) {
        const x = 40 + i * 95 + Math.sin(i * 2.1) * 18;
        g.fillStyle = p.trunk; g.fillRect(x, 80, 24 + (i % 3) * 8, 520);
        g.fillStyle = '#2a2018'; for (let y = 160; y < 600; y += 70) g.fillRect(x - 14, y, 18, 5);
        g.fillStyle = i % 2 ? p.leaf : p.leaf2;
        for (let j = 0; j < 5; j++) { circle(g, x + 10 + Math.sin(i + j) * 34, 100 + j * 48, 34 + (i + j) % 14); g.fill(); }
      }
      g.fillStyle = p.ground; g.beginPath(); g.moveTo(0, 590); g.quadraticCurveTo(180, 550, 360, 590); g.quadraticCurveTo(520, 620, 640, 575); g.lineTo(640, 800); g.lineTo(0, 800); g.fill();
      g.fillStyle = '#1b2a17';
      for (let i = 0; i < 34; i++) { const x = (i * 97) % 640, h = 20 + (i * 37) % 60; g.beginPath(); g.moveTo(x, 720); g.quadraticCurveTo(x + 5, 720 - h, x + 12, 720 - h - 10); g.lineWidth = 2; g.strokeStyle = '#2c4a2b'; g.stroke(); }
      for (let i = 0; i < 18; i++) {
        const x = (i * 137 + 40) % 640, y = 140 + (i * 83) % 520, r = 2 + (i % 3);
        g.fillStyle = i % 3 ? '#f7e79a' : '#a8e8b0'; g.globalAlpha = .35 + Math.sin(time * 1.4 + i) * .25; circle(g, x, y, r); g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = '#3e5a2c'; for (let i = 0; i < 26; i++) { const x = (i * 71) % 640, y = 610 + (i * 47) % 180; ellipse(g, x, y, 13, 4, .4); g.fill(); }
    } else if (scene.id === 'study') {
      g.fillStyle = '#241f3a'; g.fillRect(0, 0, W, 560);
      g.fillStyle = '#332a4d';
      for (let i = 0; i < 46; i++) { g.globalAlpha = .18; g.fillRect((i * 97) % 640, ((i * 137) % 540), 36, 3); }
      g.globalAlpha = 1;
      /* Window */
      g.fillStyle = '#0d1830'; g.fillRect(370, 70, 190, 240);
      g.strokeStyle = '#6b5a45'; g.lineWidth = 8; g.strokeRect(370, 70, 190, 240);
      g.beginPath(); g.moveTo(465, 70); g.lineTo(465, 310); g.moveTo(370, 190); g.lineTo(560, 190); g.stroke();
      g.fillStyle = '#f3e9bd'; circle(g, 500, 135, 28); g.fill();
      /* Bookshelf */
      g.fillStyle = '#5a3d2a'; g.fillRect(50, 90, 250, 360);
      g.fillStyle = '#3b271b'; g.fillRect(62, 102, 226, 336);
      const bookColors = ['#7a3f4f', '#3f5a7a', '#6a5a35', '#4f6a4a', '#6b446f', '#7a5a35'];
      for (let shelf = 0; shelf < 3; shelf++) {
        const sy = 130 + shelf * 110;
        g.fillStyle = '#2a1a12'; g.fillRect(62, sy + 78, 226, 8);
        for (let b = 0; b < 9; b++) {
          g.fillStyle = bookColors[(shelf + b) % bookColors.length];
          g.fillRect(70 + b * 24, sy + 8 + (b % 3) * 4, 17, 68 - (b % 3) * 4);
          g.fillStyle = '#ffffff22'; g.fillRect(76 + b * 24, sy + 20, 4, 32);
        }
      }
      /* Desk */
      g.fillStyle = '#4a3020'; g.fillRect(30, 560, 580, 36);
      g.fillStyle = '#352215'; g.fillRect(55, 596, 26, 180); g.fillRect(556, 596, 26, 180);
      g.fillStyle = '#6b4a30'; g.fillRect(100, 500, 140, 66);
      g.fillStyle = '#d8b447'; circle(g, 220, 534, 5); g.fill();
      g.fillStyle = '#e8ddc2'; g.save(); g.translate(390, 590); g.rotate(-.08); g.fillRect(-60, -8, 120, 40); g.restore();
      g.strokeStyle = '#c9b98e'; g.lineWidth = 1; g.beginPath(); g.moveTo(340, 590); g.lineTo(390, 602); g.lineTo(440, 586); g.stroke();
      /* Lamp glow */
      const lamp = g.createRadialGradient(300, 470, 5, 300, 470, 230);
      lamp.addColorStop(0, '#ffe6a166'); lamp.addColorStop(1, '#ffe6a100');
      g.fillStyle = lamp; g.fillRect(0, 200, 640, 520);
      g.fillStyle = '#8a6a3a'; g.fillRect(297, 470, 6, 96); g.fillStyle = '#d8b447'; g.beginPath(); g.moveTo(260, 470); g.lineTo(340, 470); g.lineTo(320, 430); g.lineTo(280, 430); g.closePath(); g.fill();
      /* Rug */
      g.fillStyle = '#3a2a48'; ellipse(g, 330, 740, 230, 40, 0); g.fill();
      g.strokeStyle = '#6a4f80'; g.lineWidth = 3; ellipse(g, 330, 740, 200, 28, 0); g.stroke();
    } else {
      g.fillStyle = '#0e4d6a'; g.fillRect(0, 0, W, H);
      /* Light rays */
      for (let i = 0; i < 7; i++) {
        g.globalAlpha = .07; g.fillStyle = '#bff4ff';
        poly(g, [[120 + i * 60, 0], [220 + i * 60, 0], [360 + i * 26, 800], [230 + i * 26, 800]]); g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = '#c9b98a'; g.beginPath(); g.moveTo(0, 640); g.quadraticCurveTo(160, 590, 330, 650); g.quadraticCurveTo(500, 700, 640, 620); g.lineTo(640, 800); g.lineTo(0, 800); g.fill();
      g.fillStyle = '#a8986d'; for (let i = 0; i < 30; i++) { circle(g, (i * 89) % 640, 690 + (i * 47) % 100, 2 + (i % 3)); g.fill(); }
      /* Coral */
      const coralColors = ['#c95a78', '#e08a5a', '#8a5ac9', '#5ac9a8'];
      for (let i = 0; i < 9; i++) {
        const x = 30 + i * 72, color = coralColors[i % coralColors.length];
        g.strokeStyle = color; g.lineWidth = 7; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, 690); g.quadraticCurveTo(x + 10, 620, x - 4, 560); g.stroke();
        g.lineWidth = 4; g.beginPath(); g.moveTo(x + 2, 640); g.lineTo(x + 26, 610); g.moveTo(x, 620); g.lineTo(x - 24, 596); g.stroke();
      }
      /* Seaweed */
      for (let i = 0; i < 12; i++) {
        g.strokeStyle = i % 2 ? '#2f8a68' : '#3fa878'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(i * 57 + 12, 720);
        g.quadraticCurveTo(i * 57 + (i % 2 ? 30 : -20), 620, i * 57 + 8, 520 + (i % 4) * 30); g.stroke();
      }
      /* Rocks */
      g.fillStyle = '#4a5a6a';
      poly(g, [[0, 640], [60, 590], [140, 630], [120, 700], [0, 720]]); g.fill();
      poly(g, [[500, 660], [560, 600], [640, 640], [640, 760], [520, 720]]); g.fill();
      /* Bubbles */
      for (let i = 0; i < 26; i++) {
        const x = (i * 113 + 30) % 640, y = (i * 79 + time * 22) % 780;
        g.strokeStyle = '#d8f8ff'; g.globalAlpha = .18 + (i % 4) * .06; g.lineWidth = 1.4; circle(g, x, 790 - y, 2 + (i % 4)); g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  function drawObject(g, id, x, y, scale, rotation) {
    const art = ART[id];
    if (!art) return;
    g.save();
    g.translate(x, y);
    g.rotate(rotation || 0);
    g.scale(scale, scale);
    art(g);
    g.restore();
  }

  globalThis.KiroEngines.register('hidden-objects', {
    title: 'Hidden Objects',
    howTo: 'Find every listed object in the illustrated scene. Wrong taps cost time. Hint rings one object; Zoom magnifies the scene and lets you drag to pan.',
    difficulties: [
      { id: 'easy', label: 'Easy · 2:45' },
      { id: 'normal', label: 'Normal · 1:55' },
      { id: 'hard', label: 'Hard · 1:25' }
    ],
    create(ctx) {
      const verified = ctx.verified;
      let evidence = [];
      let level = verified?.level || 1;
      let sceneIndex = verified?.sceneIndex ?? 0;
      let seed = 0;
      let found = new Set();
      let placements = [];
      let hints = HINTS[ctx.difficulty] || 3;
      let wrong = 0;
      let zoom = 1;
      let panX = 0, panY = 0;
      let hintUntil = 0;
      let active = false, destroyed = false, done = false;
      let remaining = LIMIT[ctx.difficulty] || 115;
      let countdown = null;
      let loop = null;
      let sparkles = [];
      let ripples = [];
      let pointer = null;

      const wrap = K.el('div', 'ho');
      const bar = K.el('div', 'ho-bar');
      const sceneLabel = K.el('strong', '', SCENES[0].name);
      const tools = K.el('div', 'ho-tools');
      const hintBtn = K.button('Hint', '');
      const zoomBtn = K.button('Zoom', '');
      tools.append(hintBtn, zoomBtn);
      bar.append(sceneLabel, tools);
      const viewport = K.el('div', 'ho-viewport');
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      canvas.setAttribute('aria-label', 'Illustrated hidden object scene');
      viewport.append(canvas);
      const targets = K.el('div', 'ho-targets');
      const note = K.el('p', 'ho-note', 'Find all listed objects.');
      note.setAttribute('role', 'status');
      const chips = new Map();
      wrap.append(bar, viewport, targets, note);
      ctx.root.append(wrap);
      const g = canvas.getContext('2d', { alpha: false });

      function scene() { return SCENES[sceneIndex]; }

      function buildPlacements() {
        placements = R.buildPlacements(sceneIndex, seed);
        found = new Set();
        chips.clear();
        targets.replaceChildren();
      }

      function renderTargets() {
        placements.forEach((item) => {
          let chip = chips.get(item.id);
          if (!chip) {
            chip = K.el('div', 'ho-chip');
            const icon = document.createElement('canvas');
            icon.width = 56; icon.height = 56;
            drawObject(icon.getContext('2d'), item.id, 28, 28, .84, 0);
            const picture = K.el('img', '');
            picture.alt = '';
            picture.src = icon.toDataURL();
            chip.append(picture, K.el('span', '', item.label));
            chips.set(item.id, chip);
            targets.append(chip);
          }
          chip.classList.toggle('done', found.has(item.id));
          chip.setAttribute('aria-label', item.label + (found.has(item.id) ? ' found' : ' not yet found'));
        });
        hintBtn.textContent = 'Hint ' + hints;
        hintBtn.disabled = hints <= 0 || done;
        zoomBtn.textContent = zoom > 1 ? 'Zoom out' : 'Zoom';
        zoomBtn.setAttribute('aria-pressed', String(zoom > 1));
        zoomBtn.classList.toggle('kc-primary', zoom > 1);
      }

      function draw(time) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        drawSceneBackground(g, scene(), time / 1000);
        placements.forEach((item) => {
          if (found.has(item.id)) return;
          drawObject(g, item.id, item.x, item.y, item.scale, item.rotation);
        });
        /* found sparkles */
        sparkles = sparkles.filter((spark) => time - spark.at < 700);
        sparkles.forEach((spark) => {
          const life = (time - spark.at) / 700;
          g.globalAlpha = 1 - life;
          g.strokeStyle = '#ffe08a'; g.lineWidth = 3; circle(g, spark.x, spark.y, 14 + life * 26); g.stroke();
          g.fillStyle = '#fff6c8'; circle(g, spark.x, spark.y, 3); g.fill();
          g.globalAlpha = 1;
        });
        /* hint ring */
        if (time < hintUntil) {
          const item = placements.find((entry) => !found.has(entry.id));
          if (item) {
            const pulse = 1 + Math.sin(time / 160) * .18;
            g.strokeStyle = '#ffe08a'; g.lineWidth = 4; g.globalAlpha = .85;
            circle(g, item.x, item.y, 34 * pulse); g.stroke();
            g.globalAlpha = 1;
          }
        }
        ripples = ripples.filter((ripple) => time - ripple.at < 500);
        ripples.forEach((ripple) => {
          const life = (time - ripple.at) / 500;
          g.globalAlpha = 1 - life; g.strokeStyle = '#ff6f8f'; g.lineWidth = 3;
          circle(g, ripple.x, ripple.y, 8 + life * 30); g.stroke(); g.globalAlpha = 1;
        });
        /* subtle frame marks */
        g.strokeStyle = '#00000055'; g.lineWidth = 10; g.strokeRect(0, 0, W, H);
      }

      function record(action) {
        if (evidence.length <= verified.maxActions) evidence.push(action);
      }

      function verifiedTime() {
        return R.timeLeft(ctx.difficulty, Math.max(0, Date.now() - verified.issuedAt), wrong,
          (HINTS[ctx.difficulty] || 3) - hints) / 1000;
      }

      function syncVerifiedTime() {
        const left = verifiedTime();
        if (countdown) {
          countdown.pause();
          countdown.start(left);
        }
        return left > 0 && !done;
      }

      function tapLogical(x, y) {
        if (!active || done) return;
        if (verified) {
          if (!syncVerifiedTime()) return;
          const qx = Math.round(K.clamp(x, 0, W) * R.UNITS);
          const qy = Math.round(K.clamp(y, 0, H) * R.UNITS);
          record(['tap', qx, qy]);
          x = qx / R.UNITS; y = qy / R.UNITS;
        }
        const closest = R.hit(placements, found, x, y, ctx.difficulty);
        if (closest) {
          found.add(closest.id);
          sparkles.push({ x: closest.x, y: closest.y, at: performance.now() });
          ctx.sfx.good(); K.haptic(10);
          ctx.setScore(found.size * 25);
          renderTargets();
          note.textContent = closest.label + ' found · ' + found.size + ' of ' + placements.length;
          ctx.save();
          if (found.size === placements.length) completeScene();
          draw(performance.now());
        } else {
          wrong++;
          remaining = Math.max(0, remaining - 3);
          if (verified) syncVerifiedTime();
          else if (countdown) countdown.add(-3);
          ripples.push({ x, y, at: performance.now() });
          viewport.classList.remove('flash');
          void viewport.offsetWidth;
          viewport.classList.add('flash');
          ctx.sfx.bad(); K.haptic(22);
          note.textContent = 'Nothing there · −3 seconds';
        }
      }

      function completeScene() {
        if (done) return;
        done = true; active = false;
        if (countdown) countdown.pause();
        const {bonus,points:final} = R.scoreForWin(found.size, (verified ? verifiedTime() : remaining) * 1000, wrong);
        ctx.finish({
          win: true, score: final, level,
          ...(verified && evidence.length <= verified.maxActions ? {proof:{actions:evidence.slice()}} : {}),
          detail: 'Found all ' + placements.length + ' objects in ' + scene().name + ' with ' + wrong + ' wrong tap' + (wrong === 1 ? '' : 's') + '. Time bonus ' + bonus + '.'
        });
        draw(performance.now());
      }

      function applyTransform() {
        canvas.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
      }

      function setZoom(next) {
        zoom = next;
        panX = 0; panY = 0;
        applyTransform();
        renderTargets();
      }

      function startNewScene(nextScene, nextLevel) {
        sceneIndex = nextScene % SCENES.length;
        level = nextLevel;
        seed = verified ? verified.seed : K.hash32('hidden:' + level + ':' + sceneIndex + ':' + ctx.difficulty);
        buildPlacements();
        found = new Set();
        wrong = 0;
        hints = HINTS[ctx.difficulty] || 3;
        evidence = [];
        zoom = 1; panX = 0; panY = 0; applyTransform();
        hintUntil = 0; sparkles = []; ripples = []; done = false;
        sceneLabel.textContent = scene().name;
        ctx.setLevel(level);
        ctx.setScore(0);
        remaining = LIMIT[ctx.difficulty] || 115;
        if (countdown) countdown.stop();
        countdown = K.createCountdown(remaining, (value) => {
          remaining = value;
          ctx.setTimer(value);
        }, () => {
          if (!done) {
            done = true; active = false;
            ctx.setTimer(0);
            ctx.finish({ win: false, score: found.size * 25, level, detail: 'Time ran out with ' + found.size + ' of ' + placements.length + ' objects found.' });
          }
        });
        renderTargets();
        note.textContent = 'Find all ' + placements.length + ' objects. Wrong taps cost time.';
      }

      function begin() {
        active = true;
        countdown.start(verified ? verifiedTime() : remaining);
        loop.start();
      }

      hintBtn.addEventListener('click', () => {
        if (!active || done || hints <= 0 || (verified && !syncVerifiedTime())) return;
        if (verified) record('hint');
        hints--;
        hintUntil = performance.now() + 2600;
        remaining = Math.max(0, remaining - 4);
        if (verified) syncVerifiedTime();
        else if (countdown) countdown.add(-4);
        renderTargets();
        note.textContent = 'Hint active · next object ringed for 2.5 seconds';
      });
      zoomBtn.addEventListener('click', () => setZoom(zoom > 1 ? 1 : 1.9));

      /* Pointer interaction: tap to find, drag to pan while zoomed. */
      viewport.addEventListener('pointerdown', (event) => {
        if (!active || done || !event.isPrimary || event.button !== 0) return;
        viewport.setPointerCapture(event.pointerId);
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, panX, panY };
      });
      viewport.addEventListener('pointermove', (event) => {
        if (!pointer || pointer.id !== event.pointerId) return;
        const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
        if (Math.abs(dx) + Math.abs(dy) > 7) pointer.moved = true;
        if (pointer.moved && zoom > 1) {
          const rect = viewport.getBoundingClientRect();
          const limitX = (zoom - 1) * rect.width * .5;
          const limitY = (zoom - 1) * rect.height * .5;
          panX = K.clamp(pointer.panX + dx, -limitX, limitX);
          panY = K.clamp(pointer.panY + dy, -limitY, limitY);
          applyTransform();
        }
      });
      viewport.addEventListener('pointerup', (event) => {
        if (!pointer || pointer.id !== event.pointerId) return;
        const wasDrag = pointer.moved;
        pointer = null;
        if (wasDrag) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (event.clientX - rect.left) / rect.width * W;
        const y = (event.clientY - rect.top) / rect.height * H;
        tapLogical(x, y);
      });
      viewport.addEventListener('pointercancel', (event) => { if (pointer?.id === event.pointerId) pointer = null; });

      loop = K.createLoop((dt, now) => draw(now));

      const engine = {
        start() {
          if (verified && Date.now() >= verified.expiresAt) throw new Error("Verified scene expired.");
          const saved = verified ? null : ctx.saved;
          if (saved && Number.isInteger(saved.sceneIndex)) {
            level = Math.max(1, Number(saved.level) || 1);
            sceneIndex = saved.sceneIndex % SCENES.length;
            seed = Number(saved.seed) || K.hash32('hidden:' + level);
            buildPlacements();
            found = new Set(Array.isArray(saved.found) ? saved.found.filter((id) => placements.some((item) => item.id === id)) : []);
            hints = Math.max(0, Number(saved.hints) || 0);
            wrong = Number(saved.wrong) || 0;
            remaining = Math.max(1, Number(saved.remaining) || (LIMIT[ctx.difficulty] || 115));
            done = Boolean(saved.done);
            sceneLabel.textContent = scene().name;
            if (done) { startNewScene(sceneIndex + 1, level + 1); renderTargets(); ctx.setLevel(level); ctx.setTimer(remaining); ctx.setScore(0); ctx.setStatus('Continuing to the next scene.', 1800); begin(); return; }
            countdown = K.createCountdown(remaining, (value) => { remaining = value; ctx.setTimer(value); }, () => {
              if (!done) { done = true; active = false; ctx.finish({ win: false, score: found.size * 25, level, detail: 'Time ran out.' }); }
            });
          } else {
            startNewScene(sceneIndex, level);
          }
          renderTargets();
          ctx.setLevel(level);
          ctx.setTimer(remaining);
          ctx.setScore(found.size * 25);
          ctx.setStatus('Tap the listed objects. Use Zoom to inspect the scene.', 2600);
          if (!done) begin();
          else { active = false; draw(performance.now()); }
        },
        pause() { active = false; if (countdown) countdown.pause(); if (loop) loop.pause(); ctx.save(); },
        resume() { active = true; if (verified) syncVerifiedTime(); else if (countdown) countdown.resume(); if (loop) loop.resume(); },
        reset() { if (verified) return; zoom = 1; applyTransform(); startNewScene(sceneIndex, level); begin(); },
        nextLevel() {
          if (verified) return false;
          startNewScene(sceneIndex + 1, level + 1);
          begin();
          return true;
        },
        serialize() {
          return {
            sceneIndex, seed, level, found: Array.from(found), hints, wrong,
            remaining, done
          };
        },
        destroy() {
          destroyed = true; active = false;
          if (countdown) countdown.stop();
          if (loop) loop.stop();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})(function hiddenRules() {
  'use strict';
  const W = 640, H = 800, UNITS = 16;
  const SCENES = [
    {
      id: 'forest', name: 'Enchanted Forest', tint: '#4f7a4a',
      palette: { sky: '#16302a', haze: '#4b7659', leaf: '#2f5c3d', leaf2: '#3f7a4b', trunk: '#3b2c22', ground: '#26331f', accent: '#d8c16a' },
      objects: [
        ['mushroom', 'Red mushroom'], ['key', 'Brass key'], ['lantern', 'Glow lantern'], ['feather', 'Teal feather'],
        ['acorn', 'Acorn'], ['gem', 'Blue gem'], ['snail', 'Snail'], ['butterfly', 'Butterfly'], ['ring', 'Gold ring']
      ],
      zones: [[110, 300], [300, 260], [520, 350], [180, 520], [420, 560], [560, 640], [250, 690], [470, 740], [80, 640], [350, 410], [600, 440], [150, 760]]
    },
    {
      id: 'study', name: 'Midnight Study', tint: '#6a5a86',
      palette: { sky: '#1b1830', haze: '#4a3f6d', leaf: '#2a2340', leaf2: '#3a3058', trunk: '#5a3a2a', ground: '#241d35', accent: '#d8b447' },
      objects: [
        ['watch', 'Pocket watch'], ['ink', 'Ink bottle'], ['quill', 'Quill pen'], ['candle', 'Candle'], ['spectacles', 'Spectacles'],
        ['key', 'Brass key'], ['letter', 'Sealed letter'], ['mouse', 'Mouse'], ['coin', 'Gold coin']
      ],
      zones: [[100, 330], [300, 280], [520, 310], [190, 520], [430, 540], [560, 630], [130, 690], [330, 700], [490, 730], [300, 430], [80, 460], [600, 450]]
    },
    {
      id: 'reef', name: 'Coral Reef', tint: '#3f7a86',
      palette: { sky: '#0b3550', haze: '#2a7a92', leaf: '#2f7d6a', leaf2: '#c96a7a', trunk: '#6b5a46', ground: '#c2b48e', accent: '#ffe08a' },
      objects: [
        ['seahorse', 'Seahorse'], ['starfish', 'Starfish'], ['shell', 'Fan shell'], ['pearl', 'Pearl'], ['anchor', 'Anchor'],
        ['bottle', 'Message bottle'], ['crab', 'Crab'], ['fishhook', 'Fish hook'], ['crown', 'Crown']
      ],
      zones: [[120, 290], [310, 250], [530, 320], [170, 500], [420, 520], [580, 610], [240, 680], [450, 720], [100, 620], [340, 400], [600, 420], [160, 740]]
    }
  ];

  const LIMIT = { easy: 165, normal: 115, hard: 85 };
  const HINTS = { easy: 4, normal: 3, hard: 2 };

  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildPlacements(sceneIndex, seed) {
    const {zones: raw, objects} = SCENES[sceneIndex];
    const rnd = seeded(seed), zones = raw.slice();
    for (let i = zones.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [zones[i], zones[j]] = [zones[j], zones[i]];
    }
    return objects.map(([id, label], index) => {
      const [x, y] = zones[index];
      return {id, label, x: x + (rnd() * 34 - 17), y: y + (rnd() * 30 - 15),
        scale: .92 + rnd() * .22, rotation: rnd() * .7 - .35, radius: 30};
    });
  }

  function hit(placements, found, x, y, difficulty) {
    let closest = null, best = Infinity;
    const limit = difficulty === 'hard' ? 30 : 34;
    for (const item of placements) {
      if (found.has(item.id)) continue;
      const distance = Math.hypot(item.x - x, item.y - y);
      if (distance < limit && distance < best) { best = distance; closest = item; }
    }
    return closest;
  }

  function timeLeft(difficulty, elapsedMs, wrong, hints) {
    return Math.max(0, (LIMIT[difficulty] || 115) * 1000 - elapsedMs - 3000 * wrong - 4000 * hints);
  }
  function scoreForWin(foundCount, remainingMs, wrong) {
    const bonus = Math.max(0, Math.round(remainingMs / 500));
    return {bonus, points: Math.max(30, foundCount * 30 + bonus - wrong * 4)};
  }

  return {W, H, UNITS, SCENES, HINTS, LIMIT, buildPlacements, hit, timeLeft, scoreForWin};
}());
