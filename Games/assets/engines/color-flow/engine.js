/* Color Flow engine: drag paths between matching endpoints and fill the grid. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroColorFlowRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  const SIGNAL = ['#ff4b69', '#52aeff', '#42e479', '#f9ee56', '#b17cff', '#ff9b46', '#4be7df', '#ff78c7'];
  K.styles('color-flow', `
  .kc .clf{--clf-board:min(100%,395px);display:grid;align-self:stretch;min-height:max-content;grid-auto-rows:max-content;justify-items:center;align-content:start;gap:8px;width:100%;min-width:0;max-width:520px;padding:clamp(8px,2vw,14px);border-radius:12px;background:radial-gradient(ellipse at 65% 25%,#172039 0,transparent 52%),#10111a;color:#f2f5ff}
  .clf-head{display:grid;gap:6px;width:100%;font-variant-numeric:tabular-nums}
  .clf-title{display:flex;justify-content:space-between;align-items:baseline;gap:6px}
  .clf-title strong{font-size:clamp(17px,5vw,24px);font-weight:850;letter-spacing:-.035em;color:#ddfb8c}
  .clf-title span{font-size:11px;font-weight:750;white-space:nowrap;color:#d1dcf3}
  .clf-readout{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;padding:4px 5px;border:1px solid #39445b;border-radius:7px;background:#191e2c}
  .clf-readout span{min-width:0;text-align:center;font-size:10.5px;font-weight:750;color:#dce7ff}
  .clf-board{position:relative;width:var(--clf-board);height:auto;aspect-ratio:1;border-radius:9px;background:#0b1019;border:1px solid #687188;padding:4px;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 12px 24px #0007}
  .clf-grid{position:relative;display:grid;grid-auto-rows:minmax(0,1fr);width:100%;height:100%;border-radius:5px;overflow:hidden;background:#1c2639}
  .clf-cell{position:relative;min-width:0;min-height:0;background:#192134;border:1px solid #45536c70}
  .clf-cell.alt{background:#1e2940}
  .clf-cell.flow-filled{background:var(--flow-tint)}
  .kc .clf .clf-cell button{position:absolute;inset:0;width:100%;height:100%;border:0;padding:0;min-height:0;background:transparent;border-radius:0;cursor:crosshair}
  .clf-svg{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);pointer-events:none;z-index:2;overflow:visible}
  .clf-svg text{font:800 4px system-ui,sans-serif;fill:#101219;text-anchor:middle;dominant-baseline:central}
  .clf-msg{width:100%;min-height:1.4em;margin:0;padding:5px 6px;border-radius:7px;background:#202737;font-size:11px;line-height:1.25;color:#e2eafc;text-align:center}
  .clf-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;width:100%}
  .kc .clf-tools button{min-width:0;min-height:44px;padding:4px;border-color:#4e5d78;border-radius:8px;background:#222c40;font-size:11px;color:#f0f4ff;touch-action:manipulation}
  .clf-tools button:disabled{opacity:.53}
  .clf-win{font-size:12px;color:#bafaac;text-align:center;min-height:1.3em}
  @media(max-height:690px) and (orientation:portrait){.kc .clf{--clf-board:min(100%,max(210px,calc(100dvh - 286px)));gap:5px}}
  @media(orientation:landscape) and (min-width:540px){
   .kc .clf{--clf-board:100%;grid-template-columns:minmax(150px,min(var(--clf-fit,52dvh),325px)) minmax(0,1fr);grid-template-rows:repeat(3,max-content);align-items:start;max-width:680px;padding:6px}
   .clf-board{grid-row:1 / span 3;grid-column:1}.clf-head,.clf-msg,.clf-tools,.clf-win{grid-column:2}
  }
  `);

  globalThis.KiroEngines.register('color-flow', {
    title: 'Color Flow',
    howTo: 'Drag from an endpoint along empty cells to its matching endpoint. Paths may not cross. Tap a path cell to continue from there, or tap an adjacent cell after selecting a colour. Fill every cell to win. Undo and reset are free.',
    difficulties: [
      { id: 'easy', label: 'Easy · 6×6' },
      { id: 'medium', label: 'Medium · 7×7' },
      { id: 'hard', label: 'Hard · 8×8' }
    ],
    create(ctx) {
      let level = 1;
      let puzzle = null;
      let paths = [];
      let occupancy = new Map();
      let activeColor = null;
      let moves = 0, hints = 0;
      let undoStack = [];
      let drawing = false;
      let lastIndex = -1;
      let startIndex = -1;
      let startX = 0, startY = 0;
      let suppressClick = 0;
      let terminalPointer = null;
      let active = false, destroyed = false, done = false;
      let seed = 1;
      const round = ctx.verified;
      const trace = [];
      let traceHints = 0;
      function record(action) {
        if (!round) return true;
        if (trace.length >= Math.min(512, round.maxActions || 512)) {
          setMsg('Action limit reached. Restart this verified round to try again.');
          return false;
        }
        if (action === 'hint' && traceHints >= Math.min(12, round.maxHints || 12)) {
          setMsg('No hints left for this verified round.');
          return false;
        }
        if (action === 'hint') traceHints++;
        trace.push(action);
        return true;
      }

      const wrap = K.el('div', 'clf');
      const head = K.el('div', 'clf-head');
      const movesEl = K.el('span', '', 'Moves 0');
      const levelEl = K.el('span', '', 'Level 1');
      const title = K.el('div', 'clf-title');
      title.append(K.el('strong', '', 'Signal paths'), levelEl);
      const readout = K.el('div', 'clf-readout');
      const flowEl = K.el('span', '', 'Pairs 0 / 0');
      const coverageEl = K.el('span', '', 'Grid 0%');
      readout.append(flowEl, movesEl, coverageEl);
      head.append(title, readout);
      const board = K.el('div', 'clf-board');
      const grid = K.el('div', 'clf-grid');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'clf-svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      board.append(grid, svg);
      const msg = K.el('p', 'clf-msg', 'Drag from an endpoint to its matching colour.');
      const tools = K.el('div', 'clf-tools');
      const undoBtn = K.button('Undo', '');
      const hintBtn = K.button('Hint', '');
      const resetBtn = K.button('Reset paths', '');
      tools.append(undoBtn, hintBtn, resetBtn);
      wrap.append(head, board, msg, tools);
      ctx.root.append(wrap);
      const fitStage = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        const height = ctx.root.clientHeight;
        if (height) wrap.style.setProperty('--clf-fit', Math.max(150, height - 14) + 'px');
      }) : null;
      if (fitStage) fitStage.observe(ctx.root);
      let cells = [];

      function rebuildOccupancy() {
        occupancy = new Map();
        paths.forEach((path, color) => path.forEach((index) => occupancy.set(index, color)));
      }

      function pushUndo() {
        undoStack.push({ paths: paths.map((path) => path.slice()), moves, hints });
        if (undoStack.length > 100) undoStack.shift();
      }

      function setMsg(text) { msg.textContent = text; }

      function render() {
        const size = puzzle.size;
        const cellSize = 100 / size;
        const point = (index) => ({
          x: (index % size + 0.5) * cellSize,
          y: (Math.floor(index / size) + 0.5) * cellSize
        });
        svg.replaceChildren();
        paths.forEach((path, color) => {
          if (path.length < 2) return;
          const colour = SIGNAL[color % SIGNAL.length];
          for (let i = 1; i < path.length; i++) {
            const a = point(path[i - 1]), b = point(path[i]);
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
            line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
            line.setAttribute('stroke', colour);
            line.setAttribute('stroke-width', String(cellSize * .55));
            line.setAttribute('stroke-linecap', 'round');
            line.setAttribute('opacity', color === activeColor ? '1' : '.85');
            svg.append(line);
          }
        });
        puzzle.endpoints.forEach((pair, color) => {
          const colour = SIGNAL[color % SIGNAL.length];
          pair.forEach((index) => {
            const p = point(index);
            const outer = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            outer.setAttribute('cx', p.x); outer.setAttribute('cy', p.y);
            outer.setAttribute('r', String(cellSize * .3));
            outer.setAttribute('fill', colour);
            outer.setAttribute('stroke', color === activeColor ? '#ffffff' : '#00000033');
            outer.setAttribute('stroke-width', color === activeColor ? '1.1' : '.5');
            svg.append(outer);
            const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            symbol.setAttribute('x', p.x);
            symbol.setAttribute('y', p.y);
            symbol.textContent = String(color + 1);
            svg.append(symbol);
          });
        });
        cells.forEach((cell) => {
          const color = occupancy.get(Number(cell.dataset.index));
          cell.classList.toggle('flow-filled', Number.isInteger(color));
          cell.style.setProperty('--flow-tint', Number.isInteger(color) ? SIGNAL[color % SIGNAL.length] + '36' : 'transparent');
        });
        const linked = paths.filter((path, color) => {
          const ends = puzzle.endpoints[color];
          return path.length > 1 && ends.includes(path[0]) && ends.includes(path[path.length - 1]) && path[0] !== path[path.length - 1];
        }).length;
        flowEl.textContent = 'Pairs ' + linked + ' / ' + puzzle.colourCount;
        coverageEl.textContent = 'Grid ' + Math.floor(occupancy.size / (size * size) * 100) + '%';
        movesEl.textContent = 'Moves ' + moves;
        levelEl.textContent = 'Level ' + level + ' · ' + size + '×' + size;
        undoBtn.disabled = !undoStack.length || done;
        hintBtn.disabled = done;
        resetBtn.disabled = done;
        ctx.setScore(R.scoreFor(size, moves, hints));
      }

      function buildGrid() {
        const size = puzzle.size;
        grid.style.gridTemplateColumns = 'repeat(' + size + ',1fr)';
        grid.replaceChildren();
        cells = [];
        for (let index = 0; index < size * size; index++) {
          const cell = K.el('div', 'clf-cell' + ((Math.floor(index / size) + index) % 2 ? ' alt' : ''));
          cell.dataset.index = String(index);
          const btn = K.button('', '');
          btn.setAttribute('aria-label', 'Cell ' + (index + 1));
          btn.addEventListener('pointerdown', (event) => beginAt(event, index));
          btn.addEventListener('click', () => clickCell(index));
          cell.append(btn);
          cells.push(cell);
          grid.append(cell);
        }
      }

      function isEndpoint(index) {
        return R.endpointAt(puzzle.endpoints, index);
      }

      function startAt(index) {
        const color = isEndpoint(index);
        if (color >= 0) {
          if (!record(['start', index])) return;
          pushUndo();
          /* Clear the old path for this colour before beginning a new one. */
          paths[color] = [index];
          activeColor = color;
          rebuildOccupancy();
          setMsg('Tracing colour ' + (color + 1) + '. Drag to its twin.');
          ctx.sfx.click();
          render();
          return;
        }
        if (occupancy.has(index)) {
          const owner = occupancy.get(index);
          const path = paths[owner];
          const at = path.indexOf(index);
          if (at >= 0) {
            if (!record(['start', index])) return;
            pushUndo();
            path.length = at + 1;
            activeColor = owner;
            rebuildOccupancy();
            setMsg('Continuing colour ' + (owner + 1) + '.');
            render();
          }
        }
      }

      function extend(index) {
        if (activeColor === null || activeColor === undefined) return;
        const path = paths[activeColor];
        const decision = R.extendDecision(puzzle, paths, activeColor, index);
        if (decision === 'inactive') return;
        if (decision === 'nonadjacent') {
          setMsg('Move to a cell next to the path tip.');
          return;
        }
        if (decision === 'blocked') {
          ctx.sfx.bad(); setMsg('Paths cannot cross another colour.');
          return;
        }
        if (!record(['extend', index])) return;
        pushUndo();
        if (decision === 'backtrack') {
          path.length = path.indexOf(index) + 1;
          rebuildOccupancy();
          render();
          return;
        }
        path.push(index);
        occupancy.set(index, activeColor);
        moves++;
        ctx.sfx.click();
        if (decision === 'link') {
          activeColor = null;
          ctx.sfx.good(); K.haptic(10);
          setMsg('Colour connected.');
        }
        render();
        ctx.save();
        checkWin();
      }

      function checkWin() {
        if (done) return;
        if (R.solved(paths, puzzle.endpoints, puzzle.size)) {
          done = true; active = false; activeColor = null;
          const score = R.scoreFor(puzzle.size, moves, hints);
          ctx.setScore(score);
          ctx.sfx.win();
          const win = K.el('p', 'clf-win', 'Board filled · ' + puzzle.colourCount + ' colours connected in ' + moves + ' moves.');
          wrap.querySelectorAll('.clf-win').forEach((node) => node.remove());
          tools.after(win);
          ctx.finish({ win: true, score, level,
            detail: 'Filled the ' + puzzle.size + '×' + puzzle.size + ' board and connected every colour in ' + moves + ' moves.',
            ...(round ? {proof:{actions:trace.map(action => Array.isArray(action) ? action.slice() : action)}} : {})
          });
        }
      }

      function beginAt(event, index) {
        if (!active || done) return;
        event.preventDefault();
        drawing = true;
        lastIndex = index;
        startIndex = index;
        startX = event.clientX;
        startY = event.clientY;
        /* Keep an active trace when tapping the matching second endpoint. */
        if (activeColor !== null && activeColor !== undefined && isEndpoint(index) === activeColor) return;
        startAt(index);
      }

      function pointerMove(event) {
        if (!drawing || !active || done) return;
        const target = document.elementFromPoint(event.clientX, event.clientY);
        const cell = target && target.closest && target.closest('.clf-cell');
        if (!cell || !grid.contains(cell)) return;
        const index = Number(cell.dataset.index);
        if (!Number.isInteger(index) || index === lastIndex) return;
        lastIndex = index;
        extend(index);
      }

      function pointerUp(event) {
        const moved = Math.hypot(event.clientX - startX, event.clientY - startY) >= 8 || (lastIndex !== startIndex);
        if (drawing && moved) suppressClick = Date.now() + 320;
        if (drawing && !moved && active && !done && lastIndex === startIndex) {
          extend(startIndex);
          // The last tap may open results before the browser dispatches its
          // corresponding click. Do not let that click activate a result
          // button now occupying the same position on short viewports.
          if (done && event.type === 'pointerup') {
            terminalPointer = {id: event.pointerId, x: event.clientX, y: event.clientY, until: performance.now() + 400};
          }
          suppressClick = Date.now() + 320;
        }
        drawing = false;
        lastIndex = -1;
        startIndex = -1;
      }

      function clickCell(index) {
        if (!active || done) return;
        if (Date.now() < suppressClick) return;
        if (activeColor === null || activeColor === undefined) {
          if (isEndpoint(index) >= 0 || occupancy.has(index)) startAt(index);
          return;
        }
        extend(index);
      }

      const offTerminalClick = K.listen(document, 'click', (event) => {
        if (!terminalPointer || performance.now() > terminalPointer.until ||
            (event.pointerId > 0 && event.pointerId !== terminalPointer.id) ||
            Math.hypot(event.clientX - terminalPointer.x, event.clientY - terminalPointer.y) > 8 ||
            event.detail === 0) return;
        terminalPointer = null;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
      const offMove = K.listen(document, 'pointermove', pointerMove, { passive: true });
      const offUp = K.listen(document, 'pointerup', pointerUp);
      const offCancel = K.listen(document, 'pointercancel', pointerUp);

      undoBtn.addEventListener('click', () => {
        if (!active || !undoStack.length || !record('undo')) return;
        const snapshot = undoStack.pop();
        paths = snapshot.paths.map((path) => path.slice());
        moves = snapshot.moves;
        hints = snapshot.hints;
        activeColor = null;
        rebuildOccupancy();
        setMsg('Move undone.');
        render();
        ctx.save();
      });

      hintBtn.addEventListener('click', () => {
        if (!active || done) return;
        const hint = R.hintPaths(puzzle, paths);
        if (!hint || !record('hint')) return;
        const {color} = hint;
        pushUndo();
        hints++;
        paths = hint.paths;
        activeColor = null;
        rebuildOccupancy();
        ctx.sfx.good();
        setMsg('Hint: colour ' + (color + 1) + ' path revealed.');
        render();
        ctx.save();
        checkWin();
      });

      resetBtn.addEventListener('click', () => {
        if (done || !active || !record('reset')) return;
        paths = R.emptyPaths(puzzle.colourCount);
        activeColor = null;
        moves = 0;
        rebuildOccupancy();
        setMsg('Paths cleared. Start from any endpoint.');
        render();
        ctx.save();
      });

      function newPuzzle(nextLevel, forcedSeed) {
        level = nextLevel;
        const difficulty = round ? round.difficulty : ctx.difficulty;
        seed = forcedSeed ?? K.hash32('flow:' + difficulty + ':' + level + ':' + Math.floor(Math.random() * 1e9));
        puzzle = R.generate(level, difficulty, K.rng(seed));
        paths = R.emptyPaths(puzzle.colourCount);
        trace.length = 0; traceHints = 0;
        occupancy = new Map();
        activeColor = null;
        moves = 0; hints = 0; undoStack = []; done = false;
        buildGrid();
        wrap.querySelectorAll('.clf-win').forEach((node) => node.remove());
        ctx.setLevel(level);
        ctx.setScore(0);
        setMsg('Connect every pair without crossing paths.');
        render();
      }

      function hydrate(saved) {
        if (!saved || !saved.puzzle || !Number.isInteger(saved.puzzle.size)) return false;
        const p = saved.puzzle;
        if (!Array.isArray(p.endpoints) || !Array.isArray(p.solution)) return false;
        const size = Number(p.size);
        if (size < 4 || size > 9) return false;
        const count = p.endpoints.length;
        if (!count || p.solution.length !== count) return false;
        puzzle = {
          size, total: size * size, colourCount: count,
          endpoints: p.endpoints.map((pair) => Array.isArray(pair) && pair.length === 2 ? pair.map(Number) : [0, 0]),
          solution: p.solution.map((path) => Array.isArray(path) ? path.map(Number) : [])
        };
        paths = Array.isArray(saved.paths) && saved.paths.length === count
          ? saved.paths.map((path) => Array.isArray(path) ? path.filter((index) => Number.isInteger(index) && index >= 0 && index < size * size) : [])
          : R.emptyPaths(count);
        level = Math.max(1, Number(saved.level) || 1);
        moves = Math.max(0, Number(saved.moves) || 0);
        hints = Math.max(0, Number(saved.hints) || 0);
        done = Boolean(saved.done);
        seed = Number(saved.seed) || seed;
        rebuildOccupancy();
        buildGrid();
        return true;
      }

      const engine = {
        start() {
          if (round) {
            if (!Number.isInteger(round.seed) || round.seed < 0 || round.seed > 0xffffffff ||
              !Number.isInteger(round.level) || round.level < 1 || round.level > 20 ||
              !['easy', 'medium', 'hard'].includes(round.difficulty)) {
              ctx.fail('Invalid verified Color Flow round.');
              return;
            }
            newPuzzle(round.level, round.seed);
            active = true;
            ctx.setStatus('Verified round · connect every pair without crossing paths.', 2600);
            return;
          }
          if (hydrate(ctx.saved) && !done) {
            render();
            ctx.setStatus('Saved puzzle restored. Keep connecting colours.', 2200);
          } else {
            newPuzzle(ctx.saved && Number(ctx.saved.level) ? Number(ctx.saved.level) + (ctx.saved.done ? 1 : 0) : 1);
          }
          active = true;
          ctx.setLevel(level);
          if (!ctx.saved) ctx.setStatus('Drag from one endpoint to its matching twin.', 2600);
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { newPuzzle(level, round?.seed); active = true; },
        nextLevel() {
          if (round) return false;
          newPuzzle(level + 1); active = true; return true;
        },
        serialize() {
          return {
            level, seed, moves, hints, done,
            paths: paths.map((path) => path.slice()),
            puzzle: {
              size: puzzle.size,
              endpoints: puzzle.endpoints.map((pair) => pair.slice()),
              solution: puzzle.solution.map((path) => path.slice())
            }
          };
        },
        destroy() {
          destroyed = true; active = false;
          if (fitStage) fitStage.disconnect();
          offMove(); offUp(); offCancel(); offTerminalClick();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
