/* Word Connect engine: circular letter wheel, drag/tap word building and hints. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroWordConnectRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('word-connect', `
  .wc{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:100%;max-width:490px;padding:clamp(8px,3vw,16px);justify-items:center;isolation:isolate;border:1px solid #536942;border-radius:20px;background:radial-gradient(ellipse at 53% 29%,#e5c36365,transparent 52%),repeating-linear-gradient(94deg,transparent 0 8%,#192219aa 9% 11%,#d8ad5a3a 11.5%,transparent 12% 19%),radial-gradient(ellipse at 40% 0%,#677644,#283f31 53%,#10251c);color:#f4f3de}
  .wc p{margin:0}
  .wc-head,.wc-actions,.wc-preview,.wc-words{width:100%}
  .wc-head{display:flex;justify-content:space-between;gap:6px}
  .wc-head span{padding:5px 9px;border:1px solid #899263;border-radius:20px;background:#172c20;color:#f4f3de;font-size:12px;font-weight:750}
  .wc-head span+span{background:#3b351e;color:#ffe4a3}
  .wc-preview{display:flex;justify-content:center;align-items:center;gap:4px;min-height:36px;border-radius:9px;background:#172c20;color:#fcffe8;font:800 clamp(18px,6vw,27px)/1 system-ui,sans-serif}
  .wc-preview .slot{min-width:min(9%,27px);border-bottom:2px solid #aebc80;text-align:center}
  .wc-preview.bad{animation:wc-bad .36s;box-shadow:0 0 0 2px #ff7b93 inset}
  .wc-preview.good{box-shadow:0 0 0 2px #9effa6 inset}
  @keyframes wc-bad{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
  .wc-wheel{position:relative;width:min(100%,225px,clamp(148px,28dvh,225px));aspect-ratio:1;border-radius:50%;border:2px solid #f0e8b6;background:radial-gradient(circle,#fff9d9 0%,#e1ddb2 82%,#afab75);box-shadow:0 6px 24px #091a13aa;touch-action:none;user-select:none;-webkit-user-select:none}
  .wc-trace{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .wc-letter{position:absolute;width:max(44px,23%);height:max(44px,23%);min-width:0;min-height:0;padding:0;transform:translate(-50%,-50%);border-radius:50%;border:1px solid #848657;background:#fff9dc;color:#263e29;font:900 clamp(18px,6vw,27px)/1 system-ui,sans-serif;cursor:pointer;display:grid;place-items:center}
  .wc-letter:active,.wc-letter.sel{background:#397844;color:white;border-color:#23532f}
  .wc-letter.hint{border-color:#ffe08a;box-shadow:0 0 14px #ffe08a66}
  .wc-actions{display:flex;gap:6px}
  .wc-actions button{flex:1;min-width:0;min-height:44px;padding:4px;font-size:12px;background:#172c20;color:#f4f3de;border:1px solid #819466}
  .wc-actions button.kc-primary{background:#d5e9ab;color:#1c381d}
  .wc-msg,.wc-bonus,.wc-win{font-size:12px;color:#fcffe1;background:#172c20;border-radius:8px;padding:3px 7px;text-align:center;overflow-wrap:anywhere}
  .wc-msg.good,.wc-win{color:#c8ffc8}.wc-msg.bad{color:#ffbec6}
  .wc-words{display:flex;flex-wrap:wrap;gap:5px;justify-content:center}
  .wc-word{display:inline-flex;gap:2px;padding:2px;background:#1b2d20b5;border-radius:5px}
  .wc-word span{display:grid;place-items:center;min-width:clamp(14px,4vw,23px);min-height:23px;border-radius:3px;background:#ece8ca;color:#5e613e;font:800 13px/1 ui-monospace,monospace}
  .wc-word.found span{background:#418446;color:white}
  @media (orientation:landscape) and (max-height:520px){
    .wc{grid-template-columns:minmax(140px,.85fr) minmax(0,1fr);align-items:center;gap:5px 9px}
    .wc-head{grid-column:1/-1}.wc-wheel{grid-column:1;grid-row:2/6}.wc-words,.wc-preview,.wc-actions,.wc-msg{grid-column:2}.wc-bonus,.wc-win{grid-column:1/-1}
  }
  @media (prefers-reduced-motion:reduce){.wc-preview.bad{animation:none}}
  `);

  const HINT_LIMIT = { easy: 3, medium: 2, hard: 1, normal: 2 };

  globalThis.KiroEngines.register('word-connect', {
    title: 'Word Connect',
    howTo: 'Tap letters in order, or drag across the wheel. Press Submit to check the word. Find every target word shown as blanks. Extra dictionary words count as bonuses. A hint reveals one target word for a score penalty.',
    difficulties: [
      { id: 'easy', label: 'Easy · 5 words' },
      { id: 'medium', label: 'Medium · 7 words' },
      { id: 'hard', label: 'Hard · 10 words' }
    ],
    create(ctx) {
      const verified=ctx.verified?.gameId==='word-connect'?ctx.verified:null;
      const difficulty=verified?.difficulty ?? ctx.difficulty;
      const actions=[];
      const record=action=>{if(verified&&actions.length<=verified.maxActions)actions.push(action);};
      let level = 1;
      let puzzle = R.levelFor(level, difficulty);
      let wheel = [];
      let found = new Set();
      let bonusWords = new Set();
      let picked = [];
      let hints = 0;
      let done = false, active = false, destroyed = false;
      let pointer = null;
      let dragMoved = false;
      let suppressClick = 0;
      let msgTimer = 0;

      const wrap = K.el('div', 'wc');
      const head = K.el('div', 'wc-head');
      const progress = K.el('span', '', '0 / 0 words');
      const bonusEl = K.el('span', '', 'Bonus 0');
      head.append(progress, bonusEl);
      const preview = K.el('div', 'wc-preview');
      const wheelEl = K.el('div', 'wc-wheel');
      wheelEl.setAttribute('role', 'group');
      wheelEl.setAttribute('aria-label', 'Letter wheel');
      const actions = K.el('div', 'wc-actions');
      const clearBtn = K.button('Clear', '');
      const submitBtn = K.button('Submit', 'kc-primary');
      const hintBtn = K.button('Hint', '');
      actions.append(clearBtn, submitBtn, hintBtn);
      const msg = K.el('p', 'wc-msg', 'Build a word using the letters.');
      const wordsEl = K.el('div', 'wc-words');
      const bonusLine = K.el('p', 'wc-bonus', 'Bonus words: none yet');
      msg.setAttribute('role', 'status');
      wrap.append(head, wordsEl, preview, wheelEl, actions, msg, bonusLine);
      ctx.root.append(wrap);

      function setMsg(text, tone, ms) {
        msg.textContent = text;
        msg.className = 'wc-msg' + (tone ? ' ' + tone : '');
        clearTimeout(msgTimer);
        if (ms) msgTimer = setTimeout(() => { if (!destroyed) msg.className = 'wc-msg'; }, ms);
      }

      function currentWord() { return picked.map((index) => wheel[index]).join(''); }

      function renderPreview() {
        preview.replaceChildren();
        const word = currentWord();
        if (!word) {
          preview.append(K.el('span', 'slot', '·'));
          return;
        }
        word.split('').forEach((letter) => {
          const slot = K.el('span', 'slot', letter.toUpperCase());
          preview.append(slot);
        });
      }

      function renderWheel() {
        const count = wheel.length;
        const radius = 35;
        if (wheelEl.querySelectorAll('.wc-letter').length !== count ||
          [...wheelEl.querySelectorAll('.wc-letter')].some((btn, index) => btn.textContent !== wheel[index].toUpperCase())) {
          wheelEl.replaceChildren();
        }
        let trace = wheelEl.querySelector('.wc-trace');
        if (!trace) {
          trace = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          trace.setAttribute('class', 'wc-trace');
          trace.setAttribute('viewBox', '0 0 100 100');
          trace.setAttribute('aria-hidden', 'true');
          const line = document.createElementNS(trace.namespaceURI, 'polyline');
          line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#438348');
          line.setAttribute('stroke-width', '2.75'); line.setAttribute('stroke-linejoin', 'round');
          trace.append(line); wheelEl.append(trace);
        }
        const positions = [];
        wheel.forEach((letter, index) => {
          const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
          const x = 50 + Math.cos(angle) * radius;
          const y = 50 + Math.sin(angle) * radius;
          positions.push(x + ',' + y);
          const existing = wheelEl.querySelector('.wc-letter[data-index="' + index + '"]');
          if (existing) { existing.classList.toggle('sel', picked.includes(index)); return; }
          const btn = K.button(letter.toUpperCase(), 'wc-letter' + (picked.includes(index) ? ' sel' : ''));
          btn.style.left = x + '%';
          btn.style.top = y + '%';
          btn.dataset.index = String(index);
          btn.setAttribute('aria-label', 'Letter ' + letter.toUpperCase());
          if (picked.includes(index)) btn.classList.add('sel');
          btn.addEventListener('pointerdown', (event) => beginPointer(event, index));
          btn.addEventListener('click', () => { if (Date.now() >= suppressClick) tapLetter(index); });
          wheelEl.append(btn);
        });
        trace.firstChild.setAttribute('points', picked.map((index) => positions[index]).join(' '));
      }

      function renderWords() {
        wordsEl.replaceChildren();
        puzzle.words.forEach((word) => {
          const solved = found.has(word);
          const chip = K.el('span', 'wc-word' + (solved ? ' found' : ''));
          for (const letter of word) {
            const tile = K.el('span', '', solved ? letter.toUpperCase() : '·');
            tile.setAttribute('aria-hidden', 'true');
            chip.append(tile);
          }
          chip.setAttribute('aria-label', solved ? word : word.length + ' letter word');
          wordsEl.append(chip);
        });
        progress.textContent = found.size + ' / ' + puzzle.words.length + ' words';
        bonusEl.textContent = 'Bonus ' + bonusWords.size;
        bonusLine.textContent = bonusWords.size ? 'Bonus: ' + Array.from(bonusWords).join(', ') : 'Bonus words: none yet';
        hintBtn.disabled = hints >= (HINT_LIMIT[difficulty] || 2) || done || found.size === puzzle.words.length;
        hintBtn.textContent = 'Hint ' + (hints) + '/' + (HINT_LIMIT[difficulty] || 2);
        ctx.setScore(Math.max(0, found.size * 90 + bonusWords.size * 25 - hints * 30));
      }

      function render() { renderPreview(); renderWheel(); renderWords(); }

      function tapLetter(index) {
        if (!active || done) return;
        if (picked.includes(index)) {
          const at = picked.lastIndexOf(index);
          picked = picked.slice(0, at);
          renderPreview();
          renderWheel();
          return;
        }
        if (picked.length >= wheel.length) return;
        picked.push(index);
        ctx.sfx.click();
        renderPreview();
        renderWheel();
      }

      function beginPointer(event, index) {
        if (!active || done) return;
        event.preventDefault();
        dragMoved = false;
        pointer = { startIndex: index, started: false, x: event.clientX, y: event.clientY, added: [] };
      }

      function movePointer(event) {
        if (!pointer) return;
        if (!pointer.started) {
          if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 7) return;
          pointer.started = true;
          dragMoved = true;
          suppressClick = Date.now() + 400;
          if (!picked.includes(pointer.startIndex)) {
            picked.push(pointer.startIndex);
            pointer.added.push(pointer.startIndex);
            renderPreview(); renderWheel();
            ctx.sfx.click();
          }
        }
        const target = document.elementFromPoint(event.clientX, event.clientY);
        const letter = target && target.closest && target.closest('.wc-letter');
        if (!letter || !wheelEl.contains(letter)) return;
        const index = Number(letter.dataset.index);
        if (!Number.isInteger(index) || picked.includes(index)) return;
        if (picked.length >= wheel.length) return;
        picked.push(index);
        pointer.added.push(index);
        renderPreview(); renderWheel();
        ctx.sfx.click();
      }

      function endPointer() {
        if (!pointer) return;
        const started = pointer.started;
        const startIndex = pointer.startIndex;
        pointer = null;
        dragMoved = false;
        suppressClick = Date.now() + 350;
        if (!started) {
          tapLetter(startIndex);
          return;
        }
        if (picked.length >= 3) setTimeout(() => { if (!destroyed) submit(); }, 20);
      }

      function submit() {
        if (!active || done) return;
        const word = R.normalise(currentWord());
        if (word.length < 2) { setMsg('Choose at least two letters.', 'bad', 1600); ctx.sfx.bad(); return; }
        if (found.has(word) || bonusWords.has(word)) {
          setMsg('Already found “' + word + '”.', 'bad', 1600);
          picked = []; render();
          return;
        }
        if (puzzle.words.includes(word)) {
          record(word);
          found.add(word);
          picked = [];
          ctx.sfx.good(); K.haptic(10);
          preview.classList.remove('bad'); preview.classList.add('good');
          setTimeout(() => preview.classList.remove('good'), 420);
          setMsg('Found “' + word + '”!', 'good', 1400);
          render();
          ctx.save();
          if (found.size === puzzle.words.length) complete();
          return;
        }
        if (R.isBonus(word, puzzle)) {
          record(word);
          bonusWords.add(word);
          picked = [];
          ctx.sfx.good(); K.haptic(8);
          setMsg('Bonus word “' + word + '” +25.', 'good', 1700);
          render();
          ctx.save();
          return;
        }
        picked = [];
        preview.classList.remove('good');
        preview.classList.remove('bad');
        void preview.offsetWidth;
        preview.classList.add('bad');
        ctx.sfx.bad(); K.haptic(18);
        setMsg('“' + word + '” is not in this puzzle.', 'bad', 1700);
        render();
      }

      function complete() {
        if (done) return;
        done = true; active = false;
        renderWords();
        const score = R.scoreFor(found.size, bonusWords.size, hints, difficulty);
        ctx.setScore(score);
        ctx.sfx.win();
        setMsg('Every word found!', 'good');
        const old = wrap.querySelector('.wc-win');
        if (old) old.remove();
        const win = K.el('p', 'wc-win', 'Wheel complete · ' + found.size + ' words + ' + bonusWords.size + ' bonus · ' + hints + ' hint' + (hints === 1 ? '' : 's') + '.');
        wordsEl.after(win);
        setTimeout(() => {
          if (destroyed) return;
          ctx.finish({
            win: true, score, level,
            detail: 'Found every target word with ' + bonusWords.size + ' bonus word' + (bonusWords.size === 1 ? '' : 's') + ' and ' + hints + ' hint' + (hints === 1 ? '' : 's') + '.',
            ...(verified&&actions.length<=verified.maxActions?{proof:{actions:actions.slice()}}:{})
          });
        }, 600);
      }

      function useHint() {
        if (!active || done || hints >= (HINT_LIMIT[difficulty] || 2)) return;
        const remaining = puzzle.words.filter((word) => !found.has(word));
        if (!remaining.length) return;
        const word = remaining.sort((a, b) => a.length - b.length)[0];
        record('?');
        hints++;
        found.add(word);
        picked = [];
        setMsg('Hint revealed “' + word + '”.', 'good', 2000);
        const hintIndex = wheel.findIndex((letter) => letter === word[0]);
        if (hintIndex >= 0) {
          const button = wheelEl.querySelector('.wc-letter[data-index="' + hintIndex + '"]');
          if (button) { button.classList.add('hint'); setTimeout(() => button.classList.remove('hint'), 1200); }
        }
        render();
        ctx.save();
        if (found.size === puzzle.words.length) complete();
      }

      clearBtn.addEventListener('click', () => { picked = []; renderPreview(); renderWheel(); if (!done) setMsg('Selection cleared.', '', 1000); });
      submitBtn.addEventListener('click', submit);
      hintBtn.addEventListener('click', useHint);
      const offMove = K.listen(document, 'pointermove', movePointer, { passive: true });
      const offUp = K.listen(document, 'pointerup', endPointer);
      const offCancel = K.listen(document, 'pointercancel', () => { pointer = null; dragMoved = false; });

      function startPuzzle(nextLevel) {
        level = nextLevel;
        puzzle = R.levelFor(level, difficulty);
        const old = wrap.querySelector('.wc-win');
        if (old) old.remove();
        wheel = R.shuffleLetters(puzzle.letters, K.rng(verified?.seed ?? ('word:' + difficulty + ':' + level)));
        found = new Set(); bonusWords = new Set(); picked = []; hints = 0; done = false;
        ctx.setLevel(level);
        ctx.setScore(0);
        render();
        setMsg('Build words from the wheel. ' + puzzle.words.length + ' target words to find.', '', 0);
      }

      const engine = {
        start() {
          if(verified){startPuzzle(verified.level);active=true;return;}
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.found) && Number.isInteger(saved.level)) {
            level = Math.max(1, Number(saved.level) || 1);
            puzzle = R.levelFor(level, difficulty);
            wheel = R.shuffleLetters(puzzle.letters, K.rng(verified?.seed ?? ('word:' + difficulty + ':' + level)));
            found = new Set(saved.found.filter((word) => puzzle.words.includes(word)));
            bonusWords = new Set(Array.isArray(saved.bonus) ? saved.bonus.filter((word) => R.isBonus(word, puzzle)) : []);
            picked = [];
            hints = Math.max(0, Number(saved.hints) || 0);
            done = Boolean(saved.done);
            if (done) { startPuzzle(level + 1); }
            else { render(); setMsg('Saved wheel restored.', '', 1600); }
          } else {
            startPuzzle(1);
          }
          active = true;
          ctx.setLevel(level);
          if (!ctx.saved) ctx.setStatus('Drag or tap letters to build a word, then press Submit.', 2600);
        },
        pause() { active = false; ctx.save(); },
        resume() { active = true; },
        reset() { actions.length=0; startPuzzle(level); active = true; },
        nextLevel() { if(verified)return false;startPuzzle(level + 1); active = true; return true; },
        serialize() {
          return { level, found: Array.from(found), bonus: Array.from(bonusWords), hints, done };
        },
        destroy() {
          destroyed = true; active = false;
          clearTimeout(msgTimer);
          offMove(); offUp(); offCancel();
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
