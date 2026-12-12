/* Multiplication Master engine. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, M = globalThis.KiroMultiplicationRules;
  if (!K || !M || !globalThis.KiroEngines) return;

  const SECONDS = { easy: 75, medium: 60, hard: 50, expert: 45 };

  K.styles('multiplication-master', `
  .mm{display:flex;flex-direction:column;gap:9px;width:100%;max-width:420px;padding:11px;align-items:stretch}
  .mm-head{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#d6c19a}
  .mm-streak{color:#ffd88a;font-weight:800}
  .mm-prompt{position:relative;text-align:center;padding:14px 8px 12px;border-radius:13px;border:1px solid #5a4a2c;background:radial-gradient(circle at 50% 20%,#3a2a12,#17120a);font:800 clamp(30px,10vw,46px)/1.1 system-ui,sans-serif;letter-spacing:.02em;color:#fff4d2;text-shadow:0 0 24px #ffbc4a44}
  .mm-prompt.correct{animation:mm-good .5s}
  .mm-prompt.wrong{animation:mm-bad .5s}
  @keyframes mm-good{0%,100%{background:#17120a}40%{background:#1f4a2e;box-shadow:0 0 0 3px #6ee29a inset}}
  @keyframes mm-bad{0%,100%{transform:translateX(0)}25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
  .mm-options{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .mm-opt{min-height:62px;border-radius:12px;border:1px solid #5a4a2c;background:linear-gradient(160deg,#2a2113,#171109);color:#fff1c8;font:800 clamp(20px,6vw,26px)/1 system-ui,sans-serif}
  .mm-opt.ok{border-color:#6ee29a;background:#173a28;color:#b7ffd4}
  .mm-opt.no{border-color:#ff7b93;background:#3a1720;color:#ffc2ce}
  .mm-foot{display:flex;justify-content:space-between;gap:8px;font-size:10.5px;color:#c4b48e;flex-wrap:wrap}
  .mm-foot b{color:#ffe2a0}
  .mm-bar{height:4px;border-radius:2px;background:#2a2113;overflow:hidden}
  .mm-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffb84d,#ffe08a);width:0;transition:width .2s}
  .mm-msg{font-size:12px;min-height:1.3em;text-align:center;color:#e8d7b0}
  .mm-msg.good{color:#9ff0c8}.mm-msg.bad{color:#ffb4c3}
  `);

  globalThis.KiroEngines.register('multiplication-master', {
    title: 'Multiplication Master',
    howTo: 'Pick the correct product. Correct answers build a combo multiplier; wrong answers reset the combo and cost three seconds. Practice mode removes the clock and runs ten questions.',
    difficulties: [
      { id: 'easy', label: 'Easy · 75s' },
      { id: 'medium', label: 'Medium · 60s' },
      { id: 'hard', label: 'Hard · 50s' },
      { id: 'expert', label: 'Expert · 45s' },
      { id: 'practice', label: 'Practice · 10 questions' }
    ],
    create(ctx) {
      const practice = ctx.difficulty === 'practice';
      let score = 0, streak = 0, bestStreak = 0, correct = 0, attempts = 0;
      let combo = 0, stage = 0, level = 1, done = false;
      let remaining = practice ? null : (SECONDS[ctx.difficulty] || 60);
      let countdown = null;
      let current = null, options = [];
      let locked = false, active = false, destroyed = false;
      let nextTimer = 0;

      const wrap = K.el('div', 'mm');
      const head = K.el('div', 'mm-head');
      const progress = K.el('span', '', practice ? 'Question 1 of 10' : 'Multiplication drill');
      const streakEl = K.el('span', 'mm-streak', 'Combo ×1');
      head.append(progress, streakEl);
      const prompt = K.el('div', 'mm-prompt', '');
      const bar = K.el('div', 'mm-bar');
      const fill = K.el('i', '');
      bar.append(fill);
      const optionsEl = K.el('div', 'mm-options');
      const foot = K.el('div', 'mm-foot');
      const acc = K.el('span', '', '0 / 0 correct');
      const best = K.el('span', '', 'Best streak 0');
      foot.append(acc, best);
      const msg = K.el('p', 'mm-msg', 'Choose the correct answer.');
      wrap.append(head, prompt, bar, optionsEl, foot, msg);
      ctx.root.append(wrap);

      function updateStats() {
        const percent = attempts ? Math.round(correct / attempts * 100) : 100;
        acc.textContent = correct + ' / ' + attempts + ' correct · ' + percent + '%';
        best.firstChild.textContent = 'Best streak ' + bestStreak;
        streakEl.textContent = 'Combo ×' + (1 + Math.min(5, Math.max(0, combo - 1)) * 0.25).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
        if (practice) progress.textContent = 'Question ' + Math.min(10, attempts + (locked ? 0 : 1)) + ' of 10';
      }

      function newQuestion() {
        if (done) return;
        locked = false;
        current = M.question(practice ? 'medium' : ctx.difficulty, stage, Math.random);
        options = M.choices(current, ctx.difficulty, Math.random);
        prompt.textContent = current.text + ' = ?';
        prompt.classList.remove('correct', 'wrong');
        optionsEl.replaceChildren();
        options.forEach((value, index) => {
          const btn = K.button('', 'mm-opt');
          btn.textContent = String(value);
          btn.dataset.value = String(value);
          btn.setAttribute('aria-label', 'Answer ' + value);
          btn.addEventListener('click', () => answer(value, btn));
          optionsEl.append(btn);
        });
        msg.textContent = practice ? 'Practice: take your time.' : 'Answer before the clock runs out.';
        msg.className = 'mm-msg';
        updateStats();
      }

      function answer(value, button) {
        if (!active || locked || done) return;
        locked = true;
        attempts++;
        const ok = value === current.answer;
        if (ok) {
          correct++; combo++; streak++;
          bestStreak = Math.max(bestStreak, streak);
          const gained = M.scoreFor(ctx.difficulty, combo, stage);
          score += gained;
          ctx.setScore(score);
          prompt.classList.add('correct');
          button.classList.add('ok');
          ctx.sfx.good(); K.haptic(8);
          msg.textContent = 'Correct · +' + gained + (combo > 1 ? ' · combo ×' + combo : '');
          msg.className = 'mm-msg good';
        } else {
          combo = 0; streak = 0;
          prompt.classList.add('wrong');
          button.classList.add('no');
          [...optionsEl.children].forEach((btn) => { if (Number(btn.dataset.value) === current.answer) btn.classList.add('ok'); });
          ctx.sfx.bad(); K.haptic(20);
          msg.textContent = 'Correct answer was ' + current.answer + '. Combo reset.';
          msg.className = 'mm-msg bad';
          if (remaining !== null && countdown) { remaining = Math.max(0, remaining - 3); countdown.add(-3); }
        }
        stage = Math.floor(correct / 5);
        updateStats();
        clearTimeout(nextTimer);
        nextTimer = setTimeout(() => {
          if (destroyed || done) return;
          if (practice && attempts >= 10) finishRun();
          else newQuestion();
        }, ok ? 560 : 900);
      }

      function finishRun() {
        if (done) return;
        done = true; active = false;
        clearTimeout(nextTimer);
        if (countdown) countdown.stop();
        const percent = attempts ? Math.round(correct / attempts * 100) : 0;
        ctx.finish({
          win: true,
          score,
          level,
          detail: (practice ? 'Practice complete' : 'Time!') + ' · ' + correct + ' correct of ' + attempts + ' · ' + percent + '% accuracy · best streak ' + bestStreak + '.'
        });
      }

      function resetRun(nextLevel) {
        level = nextLevel || level;
        score = 0; streak = 0; bestStreak = 0; correct = 0; attempts = 0; combo = 0; stage = 0;
        done = false; locked = false;
        clearTimeout(nextTimer);
        if (countdown) countdown.stop();
        remaining = practice ? null : (SECONDS[ctx.difficulty] || 60);
        ctx.setScore(0); ctx.setLevel(level);
        ctx.setTimer(remaining);
        if (!practice) {
          countdown = K.createCountdown(remaining, (value) => { remaining = value; ctx.setTimer(value); }, () => finishRun());
          countdown.start();
        }
        newQuestion();
      }

      const key = (event) => {
        if (!active || locked || done) return;
        if (/^[1-4]$/.test(event.key)) {
          const btn = optionsEl.children[Number(event.key) - 1];
          if (btn) btn.click();
        }
      };
      document.addEventListener('keydown', key);

      const engine = {
        start() {
          const saved = ctx.saved;
          if (saved && saved.current && !saved.done && Number.isInteger(saved.current.answer)) {
            level = Math.max(1, Number(saved.level) || 1);
            score = Number(saved.score) || 0;
            streak = Number(saved.streak) || 0;
            bestStreak = Number(saved.bestStreak) || 0;
            correct = Number(saved.correct) || 0;
            attempts = Number(saved.attempts) || 0;
            combo = Number(saved.combo) || 0;
            stage = Number(saved.stage) || 0;
            current = saved.current;
            options = Array.isArray(saved.options) ? saved.options : M.choices(current, ctx.difficulty, Math.random);
            remaining = practice ? null : Math.max(1, Number(saved.remaining) || 30);
            locked = false; done = false;
            prompt.textContent = current.text + ' = ?';
            optionsEl.replaceChildren();
            options.forEach((value) => {
              const btn = K.button(String(value), 'mm-opt');
              btn.dataset.value = String(value);
              btn.setAttribute('aria-label', 'Answer ' + value);
              btn.addEventListener('click', () => answer(value, btn));
              optionsEl.append(btn);
            });
            updateStats();
            ctx.setScore(score); ctx.setLevel(level); ctx.setTimer(remaining);
            if (!practice) {
              countdown = K.createCountdown(remaining, (value) => { remaining = value; ctx.setTimer(value); }, () => finishRun());
              countdown.start();
            }
          } else {
            resetRun(level);
          }
          active = true;
          ctx.setStatus(practice ? 'Practice mode · ten questions, no clock.' : 'Answer as many as you can. Combos multiply your score.', 2400);
        },
        pause() { active = false; if (countdown) countdown.pause(); clearTimeout(nextTimer); ctx.save(); },
        resume() { active = true; if (countdown) countdown.resume(); },
        reset() { resetRun(level); active = true; },
        nextLevel() { resetRun(level + 1); active = true; return true; },
        serialize() {
          return { score, streak, bestStreak, correct, attempts, combo, stage, level, remaining, current, options, done };
        },
        destroy() {
          destroyed = true; active = false;
          if (countdown) countdown.stop();
          clearTimeout(nextTimer);
          document.removeEventListener('keydown', key);
          wrap.remove();
        }
      };
      return engine;
    }
  });
})();
