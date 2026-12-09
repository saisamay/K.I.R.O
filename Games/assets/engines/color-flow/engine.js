/* Color Flow engine: drag paths between matching endpoints and fill the grid. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroColorFlowRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('color-flow', `
  .clf{display:flex;flex-direction:column;gap:8px;width:100%;max-width:440px;padding:9px;align-items:center}
  .clf-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#cfe4ea}
  .clf-head b{color:#9fe3ff}
  .clf-board{position:relative;width:100%;max-width:360px;aspect-ratio:1;border-radius:14px;background:#111b24;border:1px solid #2a4152;padding:7px;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 12px 28px #0007}
  .clf-grid{position:relative;display:grid;width:100%;height:100%;gap:1px;border-radius:9px;overflow:hidden;background:#1b2a36}
  .clf-cell{position:relative;min-width:0;min-height:0;background:#16232d;border:1px solid #1f3140;border-radius:3px}
  .clf-cell.alt{background:#1a2934}
  .clf-cell button{position:absolute;inset:0;border:0;padding:0;min-height:0;background:transparent;border-radius:0;cursor:crosshair}
  .clf-svg{position:absolute;inset:7px;width:calc(100% - 14px);height:calc(100% - 14px);pointer-events:none;z-index:2}
  .clf-msg{font-size:11.5px;color:#c4dae2;min-height:1.3em;text-align:center}
  .clf-tools{display:flex;gap:6px;width:100%}
  .clf-tools button{flex:1;min-height:40px;font-size:11px}
  .clf-tools button:disabled{opacity:.4}
  .clf-win{font-size:12px;color:#9ff0c8;text-align:center;min-height:1.3em}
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
      let active = false, destroyed = false, done = false;
      let seed = 1;

      const wrap = K.el('div', 'clf');
      const head = K.el('div', 'clf-head');
      const movesEl = K.el('span', '', 'Moves 0');
      const levelEl = K.el('span', '', 'Level 1');
      head.append(levelEl, movesEl);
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
          const colour = R.COLORS[color % R.COLORS.length];
          for (let i = 1; i < path.length; i++) {
            const a = point(path[i - 1]), b = point(path[i]);
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
            line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
            line.setAttribute('stroke', colour);
            line.setAttribute('stroke-width', String(Math.max(6, cellSize * .44)));
            line.setAttribute('stroke-linecap', 'round');
            line.setAttribute('opacity', color === activeColor ? '0.95' : '0.82');
            svg.append(line);
          }
        });
        puzzle.endpoints.forEach((pair, color) => {
          const colour = R.COLORS[color % R.COLORS.length];
          pair.forEach((index) => {
            const p = point(index);
            const outer = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            outer.setAttribute('cx', p.x); outer.setAttribute('cy', p.y);
            outer.setAttribute('r', String(cellSize * .3));
            outer.setAttribute('fill', colour);
            outer.setAttribute('stroke', color === activeColor ? '#ffffff' : '#00000033');
            outer.setAttribute('stroke-width', color === activeColor ? '1.1' : '.5');
            svg.append(outer);
            const inner = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            inner.setAttribute('cx', p.x); inner.setAttribute('cy', p.y);
            inner.setAttribute('r', String(cellSize * .13));
            inner.setAttribute('fill', '#101820');
            svg.append(inner);
          });
        });
        cells.forEach((cell) => {
          const color = occupancy.get(cell.dataset.index != null ? Number(cell.dataset.index) : -1);
          cell.classList.remove('active');
        });
        movesEl.textContent = 'Moves ' + moves;
        levelEl.textContent = 'Level ' + level;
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
        return puzzle.endpoints.findIndex((pair) => pair[0] === index || pair[1] === index);
      }

      function startAt(index) {
        const color = isEndpoint(index);
        if (color >= 0) {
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
        const size = puzzle.size;
        const path = paths[activeColor];
        if (!path.length) return;
        const tip = path[path.length - 1];
        if (index === tip) return;
        if (path.includes(index)) {
          pushUndo();
          path.length = path.indexOf(index) + 1;
          rebuildOccupancy();
          render();
          return;
        }
        if (!R.neighbours(tip, size).includes(index)) {
          setMsg('Move to a cell next to the path tip.');
          return;
        }
        if (occupancy.has(index)) {
          const owner = occupancy.get(index);
          if (owner !== activeColor) { ctx.sfx.bad(); setMsg('Paths cannot cross another colour.'); return; }
          return;
        }
        pushUndo();
        path.push(index);
        occupancy.set(index, activeColor);
        moves++;
        ctx.sfx.click();
        const pair = puzzle.endpoints[activeColor];
        const other = tip === pair[0] ? pair[1] : pair[0];
        if (index === other) {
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
          ctx.finish({ win: true, score, level, detail: 'Filled the ' + puzzle.size + '×' + puzzle.size + ' board and connected every colour in ' + moves + ' moves.' });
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

      const offMove = K.listen(document, 'pointermove', pointerMove, { passive: true });
      const offUp = K.listen(document, 'pointerup', pointerUp);
      const offCancel = K.listen(document, 'pointercancel', pointerUp);

      undoBtn.addEventListener('click', () => {
        if (!active || !undoStack.length) return;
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
        const color = puzzle.solution.findIndex((solutionPath, index) => {
          const current = paths[index] || [];
          return current.length !== solutionPath.length || current.some((value, at) => value !== solutionPath[at]);
        });
        if (color < 0) return;
        pushUndo();
        hints++;
        paths[color] = puzzle.solution[color].slice();
        activeColor = null;
        rebuildOccupancy();
        ctx.sfx.good();
        setMsg('Hint: colour ' + (color + 1) + ' path revealed.');
        render();
        ctx.save();
        checkWin();
      });

      resetBtn.addEventListener('click', () => {
        if (done) return;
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
        seed = forcedSeed || K.hash32('flow:' + ctx.difficulty + ':' + level + ':' + Math.floor(Math.random() * 1e9));
        puzzle = R.generate(level, ctx.difficulty, K.rng(seed));
        paths = R.emptyPaths(puzzle.colourCount);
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
        reset() { newPuzzle(level); active = true; },
        nextLevel() { newPuzzle(level + 1); active = true; return true; },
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
          offMove(); offUp(); offCancel();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
