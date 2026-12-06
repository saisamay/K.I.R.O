(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'));
  } else {
    root.KiroRunnerSource = factory(root.RunnerConfig);
  }
})(globalThis, function(configApi) {
  'use strict';

  const palettes = Object.freeze({
    neon:   { title: 'Neon Circuit', sky: '#170c38', horizon: '#482570', hill: '#2d2160', track: '#160f2d', player: '#9dfcff', hazard: '#ff6aab' },
    forest: { title: 'Fern Trail', sky: '#0b2422', horizon: '#3d6b44', hill: '#1c493a', track: '#102c22', player: '#f0ffad', hazard: '#ffb673' },
    sunset: { title: 'Ember Dunes', sky: '#411833', horizon: '#ad4d48', hill: '#663244', track: '#351d35', player: '#ffecbb', hazard: '#fc8a74' },
    ice:    { title: 'Glacier Run', sky: '#13244b', horizon: '#4e7292', hill: '#2c5378', track: '#152b49', player: '#defcff', hazard: '#b8a1ff' }
  });

  // This fixed function is serialized into game.js; it has no closure dependencies,
  // privileged application integration, network I/O, or persistent account state.
  function run(config, theme) {
    const canvas = document.getElementById('track');
    const g = canvas.getContext('2d');
    const score = document.getElementById('score');
    const status = document.getElementById('status');
    const start = document.getElementById('restart');
    const pause = document.getElementById('pause');
    const jump = document.getElementById('jump');
    const width = 600, height = 340, floor = 276, x = 112;
    const body = { y: floor - 30, dy: 0, jumps: 0 };
    let stage = 'ready', last = 0, elapsed = 0, nextSpawn = 0, points = 0, stride = 0;
    let hurdles = [];

    function setStage(value, message) {
      stage = value;
      status.textContent = message;
      pause.disabled = stage !== 'running' && stage !== 'paused';
      jump.disabled = stage !== 'running';
      pause.textContent = stage === 'paused' ? 'Resume' : 'Pause';
      start.textContent = stage === 'ready' ? 'Start' : 'Restart';
    }
    function restart() {
      Object.assign(body, { y: floor - 30, dy: 0, jumps: 0 });
      elapsed = 0; nextSpawn = .48; points = 0; stride = 0;
      hurdles = []; score.textContent = '0';
      canvas.focus();
      setStage('running', 'Running. Jump over the obstacles.');
    }
    function togglePause() {
      if (stage === 'running') setStage('paused', 'Paused.');
      else if (stage === 'paused') setStage('running', 'Running.');
    }
    function leap() {
      if (stage !== 'running' || body.jumps >= config.jumps) return;
      body.jumps += 1;
      body.dy = -480;
    }
    function step(dt) {
      elapsed += dt;
      if (elapsed >= nextSpawn) {
        const n = hurdles.length + points;
        const h = 24 + (n % 3) * 8;
        hurdles.push({ x: width + 8, y: floor - h, w: 26, h, passed: false });
        nextSpawn += config.spawnMs / 1000;
      }

      body.dy += 1430 * dt;
      body.y += body.dy * dt;
      if (body.y >= floor - 30) {
        body.y = floor - 30; body.dy = 0; body.jumps = 0;
      }
      stride += config.speed * dt;
      for (const h of hurdles) {
        h.x -= config.speed * dt;
        if (h.x + 4 < x + 20 && h.x + h.w - 4 > x + 3 && h.y + 3 < body.y + 27 && h.y + h.h > body.y + 3) {
          setStage('over', 'Run finished. Restart to try again.');
          return;
        }
        if (!h.passed && h.x + h.w < x) {
          h.passed = true;
          points += 1;
          score.textContent = String(points);
        }
      }
      hurdles = hurdles.filter(h => h.x >= -50);
    }
    function paint() {
      const gradient = g.createLinearGradient(0, 0, 0, floor);
      gradient.addColorStop(0, theme.sky); gradient.addColorStop(1, theme.horizon);
      g.fillStyle = gradient; g.fillRect(0, 0, width, height);
      g.fillStyle = theme.player; g.globalAlpha = .34;
      g.beginPath(); g.arc(476, 72, 27, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = theme.hill;
      for (let i = -1; i < 5; i++) {
        const peak = i * 178 - Math.floor(stride * .19) % 178;
        g.beginPath(); g.moveTo(peak - 85, floor); g.lineTo(peak, 120 + (i % 3) * 14);
        g.lineTo(peak + 116, floor); g.closePath(); g.fill();
      }
      g.fillStyle = theme.track; g.fillRect(0, floor, width, height - floor);
      g.globalAlpha = .5; g.fillStyle = theme.player;
      g.fillRect(0, floor, width, 2);
      for (let i = -1; i < 11; i++) g.fillRect(i * 65 - Math.floor(stride) % 65, floor + 23, 32, 2);
      g.globalAlpha = 1;
      g.fillStyle = theme.hazard;
      for (const h of hurdles) {
        g.beginPath(); g.moveTo(h.x, floor); g.lineTo(h.x + 7, h.y);
        g.lineTo(h.x + h.w - 7, h.y); g.lineTo(h.x + h.w, floor); g.closePath(); g.fill();
      }
      g.fillStyle = theme.player; g.fillRect(x, body.y, 25, 30);
      g.fillStyle = theme.track; g.fillRect(x + 15, body.y + 7, 6, 5);
    }
    function frame(now) {
      const dt = Math.min(.032, (now - (last || now)) / 1000);
      last = now;
      if (stage === 'running') step(dt);
      paint();
      requestAnimationFrame(frame);
    }
    start.addEventListener('click', restart);
    pause.addEventListener('click', togglePause);
    jump.addEventListener('click', leap);
    canvas.addEventListener('pointerdown', leap);
    document.addEventListener('keydown', event => {
      if (event.repeat || event.target.tagName === 'BUTTON') return;
      if (event.code === 'Space' || event.code === 'ArrowUp') {
        event.preventDefault(); leap();
      }
      if (event.code === 'KeyP') togglePause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && stage === 'running') togglePause();
    });
    setStage('ready', 'Press Start to play.');
    requestAnimationFrame(frame);
  }

  function style(theme) {
    return `:root{color-scheme:dark;--sky:${theme.sky};--hill:${theme.hill};--track:${theme.track};--light:${theme.player}}
*{box-sizing:border-box}body{min-height:100vh;display:grid;place-items:center;margin:0;padding:1rem;background:var(--sky);color:#fff;font:inherit;font-family:system-ui,sans-serif}
main{width:min(100%,620px);padding:clamp(.75rem,3vw,1.25rem);background:var(--track);border:1px solid var(--hill);border-radius:18px}
h1{margin:.15rem 0 .5rem;font-size:clamp(1.8rem,7vw,2.7rem);line-height:1.05}
p{margin:.65rem 0;line-height:1.4}.kicker{color:var(--light);font-size:.8rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
canvas{display:block;width:100%;height:auto;border-radius:12px;touch-action:manipulation;background:var(--sky)}
.controls{display:flex;gap:.55rem;flex-wrap:wrap;margin-top:.75rem}
button{min-height:44px;padding:.5rem 1rem;border-radius:9px;border:1px solid var(--light);background:var(--sky);color:#fff;font:inherit;cursor:pointer}
button:first-child{background:var(--light);color:var(--track);font-weight:750}
button:disabled{opacity:.55;cursor:default}button:focus-visible,canvas:focus-visible{outline:2px solid #fff;outline-offset:3px}
.hud{font-variant-numeric:tabular-nums}#status{min-height:1.4em}`;
  }

  function page(theme, csp, stylesheet, script) {
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${theme.title}</title>${stylesheet}</head>
<body><main><p class="kicker">Kiro Generated Game</p><h1>${theme.title}</h1>
<p>Tap the track, use Jump, or press Space to clear obstacles.</p>
<p class="hud">Score: <span id="score">0</span></p>
<canvas id="track" width="600" height="340" tabindex="0" aria-label="Runner track"></canvas>
<div class="controls"><button id="restart">Start</button><button id="jump" disabled>Jump</button><button id="pause" disabled>Pause</button></div>
<p id="status" role="status">Press Start to play.</p></main>${script}</body></html>`;
  }

  const basePolicy = "default-src 'none'; base-uri 'none'; object-src 'none'; connect-src 'none'; form-action 'none'";
  function compileRunner(design) {
    if (!configApi) throw new Error('Load RunnerConfig before generating source.');
    const config = configApi.patchConfig(null, design);
    const theme = palettes[config.theme];
    const html = page(theme, basePolicy + "; style-src 'self'; script-src 'self'",
      '<link rel="stylesheet" href="./style.css">', '<script src="./game.js" defer></script>');
    const game = "'use strict';\n(" + run.toString() + ')(' +
      JSON.stringify(config) + ',' + JSON.stringify(theme) + ');\n';
    return Object.freeze({'index.html': html, 'style.css': style(theme), 'game.js': game});
  }

  async function standaloneHtml(design) {
    const config = configApi.patchConfig(null, design);
    const assets = compileRunner(config);
    async function hash(value) {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
      return "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(bytes))) + "'";
    }
    const css = assets['style.css'], js = assets['game.js'];
    const [styleHash, jsHash] = await Promise.all([hash(css), hash(js)]);
    return page(palettes[config.theme],
      basePolicy + '; style-src ' + styleHash + '; script-src ' + jsHash,
      '<style>' + css + '</style>', '<script>' + js + '</script>');
  }
  return Object.freeze({compileRunner, standaloneHtml});
});
