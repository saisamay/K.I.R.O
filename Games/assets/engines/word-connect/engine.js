/* Word Connect engine: circular letter wheel, drag/tap word building and hints. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, R = globalThis.KiroWordConnectRules;
  if (!K || !R || !globalThis.KiroEngines) return;

  K.styles('word-connect', `
  .wc{display:flex;flex-direction:column;gap:7px;width:100%;max-width:430px;padding:9px;align-items:center}
  .wc-head{display:flex;justify-content:space-between;width:100%;font-size:11px;color:#dccfeb}
  .wc-head b{color:#e3c4ff}
  .wc-preview{position:relative;display:flex;justify-content:center;align-items:center;gap:5px;min-height:52px;width:100%;padding:6px 10px;border-radius:12px;border:1px solid #4a3a63;background:linear-gradient(160deg,#241a38,#140e22);font:800 clamp(20px,6.4vw,28px)/1 system-ui,sans-serif;letter-spacing:.12em;color:#f4e9ff}
  .wc-preview .slot{min-width:22px;border-bottom:2px solid #6a5585;text-align:center;color:#c9b4e2}
  .wc-preview.bad{animation:wc-bad .36s;border-color:#ff7b93}
  .wc-preview.good{border-color:#7ee29a;box-shadow:0 0 16px #7ee29a44}
  @keyframes wc-bad{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
  .wc-wheel{position:relative;width:min(88vw,310px);max-width:310px;aspect-ratio:1;margin:2px auto;touch-action:none;user-select:none;-webkit-user-select:none}
  .wc-letter{position:absolute;width:23%;height:23%;min-width:46px;min-height:46px;transform:translate(-50%,-50%);border-radius:50%;border:1px solid #6a5585;background:radial-gradient(circle at 34% 28%,#4a3568,#241a38);color:#f6ecff;font:800 clamp(18px,5vw,24px)/1 system-ui,sans-serif;cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .12s,opacity .12s}
  .wc-letter:active,.wc-letter.sel{background:radial-gradient(circle at 34% 28%,#8a64b8,#4a3568);transform:translate(-50%,-50%) scale(1.07);border-color:#e3c4ff}
  .wc-letter.used{opacity:.28}
  .wc-letter.hint{border-color:#ffe08a;box-shadow:0 0 14px #ffe08a66}
  .wc-actions{display:flex;gap:6px;width:100%}
  .wc-actions button{flex:1;min-height:40px;font-size:11px}
  .wc-msg{font-size:11.5px;color:#cdbfdd;min-height:1.3em;text-align:center}
  .wc-msg.good{color:#9ff0c8}.wc-msg.bad{color:#ffb4c3}
  .wc-words{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;width:100%;min-height:58px}
  .wc-word{padding:4px 8px;border-radius:8px;border:1px solid #4a3a63;background:#1a1226;color:#8f7fab;font:600 11px/1.1 ui-monospace,monospace;letter-spacing:.14em}
  .wc-word.found{border-color:#6f9f78;background:#18291d;color:#b7f0c4;letter-spacing:.04em}
  .wc-bonus{font-size:10.5px;color:#c7b3e6;min-height:1.2em;text-align:center}
  .wc-bonus b{color:#ffe08a}
  .wc-win{font-size:12px;color:#9ff0c8;text-align:center;min-height:1.3em}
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
      let level = 1;
      let puzzle = R.levelFor(level, ctx.difficulty);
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
      wrap.append(head, preview, wheelEl, actions, msg, wordsEl, bonusLine);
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
        wheelEl.replaceChildren();
        const count = wheel.length;
        const radius = 38;
        wheel.forEach((letter, index) => {
          const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
          const x = 50 + Math.cos(angle) * radius;
          const y = 50 + Math.sin(angle) * radius;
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
      }

      function renderWords() {
        wordsEl.replaceChildren();
        puzzle.words.forEach((word) => {
          const solved = found.has(word);
          const chip = K.el('span', 'wc-word' + (solved ? ' found' : ''), solved ? word : word.replace(/[a-z]/g, '•'));
          chip.setAttribute('aria-label', solved ? word : word.length + ' letter word');
          wordsEl.append(chip);
        });
        progress.textContent = found.size + ' / ' + puzzle.words.length + ' words';
        bonusEl.textContent = 'Bonus ' + bonusWords.size;
        bonusLine.textContent = bonusWords.size ? 'Bonus: ' + Array.from(bonusWords).join(', ') : 'Bonus words: none yet';
        hintBtn.disabled = hints >= (HINT_LIMIT[ctx.difficulty] || 2) || done || found.size === puzzle.words.length;
        hintBtn.textContent = 'Hint ' + (hints) + '/' + (HINT_LIMIT[ctx.difficulty] || 2);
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
        const score = R.scoreFor(found.size, bonusWords.size, hints, ctx.difficulty);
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
            detail: 'Found every target word with ' + bonusWords.size + ' bonus word' + (bonusWords.size === 1 ? '' : 's') + ' and ' + hints + ' hint' + (hints === 1 ? '' : 's') + '.'
          });
        }, 600);
      }

      function useHint() {
        if (!active || done || hints >= (HINT_LIMIT[ctx.difficulty] || 2)) return;
        const remaining = puzzle.words.filter((word) => !found.has(word));
        if (!remaining.length) return;
        const word = remaining.sort((a, b) => a.length - b.length)[0];
        hints++;
        found.add(word);
        picked = [];
        setMsg('Hint revealed “' + word + '”.', 'good', 2000);
        const hintIndex = wheel.findIndex((letter) => letter === word[0]);
        if (hintIndex >= 0) {
          const button = wheelEl.children[hintIndex];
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
        puzzle = R.levelFor(level, ctx.difficulty);
        const old = wrap.querySelector('.wc-win');
        if (old) old.remove();
        wheel = R.shuffleLetters(puzzle.letters, K.rng('word:' + ctx.difficulty + ':' + level));
        found = new Set(); bonusWords = new Set(); picked = []; hints = 0; done = false;
        ctx.setLevel(level);
        ctx.setScore(0);
        render();
        setMsg('Build words from the wheel. ' + puzzle.words.length + ' target words to find.', '', 0);
      }

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && Array.isArray(saved.found) && Number.isInteger(saved.level)) {
            level = Math.max(1, Number(saved.level) || 1);
            puzzle = R.levelFor(level, ctx.difficulty);
            wheel = R.shuffleLetters(puzzle.letters, K.rng('word:' + ctx.difficulty + ':' + level));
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
        reset() { startPuzzle(level); active = true; },
        nextLevel() { startPuzzle(level + 1); active = true; return true; },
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
