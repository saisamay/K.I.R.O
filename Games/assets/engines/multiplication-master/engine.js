/* Multiplication Master engine. */
(function () {
  'use strict';
  const K = globalThis.KiroShared, M = globalThis.KiroMultiplicationRules;
  if (!K || !M || !globalThis.KiroEngines) return;

  const SECONDS = { easy: 75, medium: 60, hard: 50, expert: 45 };

  K.styles('multiplication-master', `
  .mm{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:100%;max-width:460px;padding:clamp(8px,3vw,16px);border:1px solid #6d5529;border-radius:18px;background:radial-gradient(ellipse at 50% 0%,#59431e 0%,#2e2518 46%,#171411 100%);color:#fff4d2}
  .mm-head{display:flex;justify-content:space-between;align-items:center;gap:4px;color:#f1dcab;font-size:12px}
  .mm-streak{padding:5px 8px;border:1px solid #dbad62;border-radius:8px;color:#ffe4a4;background:#392911;font-weight:800;white-space:nowrap}
  .mm-prompt{display:grid;place-items:center;min-height:clamp(72px,14dvh,125px);border-radius:12px;border:1px solid #80683c;background:#241e15;font:850 clamp(28px,9vw,48px)/1 system-ui,sans-serif;color:#fff4d2;text-shadow:0 0 24px #ffbc4a44}
  .mm-equation{display:flex;align-items:center;gap:.18em;text-align:center;font-variant-numeric:tabular-nums}
  .mm-factor:first-child{color:#ffac94}.mm-factor:nth-child(3){color:#fff39f}
  .mm-operator{color:#d7c9a7;font-size:.76em}
  .mm-prompt.correct{border-color:#82da9d}.mm-prompt.wrong{border-color:#ff9da9}
  .mm-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
  .mm-opt{min-height:clamp(49px,8dvh,67px);border-radius:10px;border:1px solid #92794f;background:linear-gradient(160deg,#453a29,#292319);color:#fff2ce;font:800 clamp(20px,6vw,28px)/1 system-ui,sans-serif}
  .mm-opt.ok{border-color:#6ee29a;background:#173a28;color:#b7ffd4}
  .mm-opt.no{border-color:#ff7b93;background:#3a1720;color:#ffc2ce}
  .mm-foot{display:flex;justify-content:space-between;gap:4px;font-size:11px;color:#f0dbb1;flex-wrap:wrap}
  .mm-bar{height:6px;border-radius:4px;background:#12100d;overflow:hidden}
  .mm-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffbc4d,#fff294);width:0;transition:width .25s linear}
  .mm-msg{margin:0;font-size:12px;min-height:1.3em;text-align:center;color:#f1ddb1}
  .mm-msg.good{color:#9ff0c8}.mm-msg.bad{color:#ffb4c3}
  @media (orientation:landscape) and (max-height:520px){
    .mm{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 8px}
    .mm-head,.mm-bar,.mm-msg,.mm-foot{grid-column:1/-1}
  }
  @media (prefers-reduced-motion:reduce){.mm-bar i{transition:none}}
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
      const verified=ctx.verified?.gameId==='multiplication-master'?ctx.verified:null;
      const difficulty=verified?.difficulty??ctx.difficulty;
      const actions=[];
      const issued=verified?M.generateSet(difficulty,10,verified.seed):null;
      const practice = difficulty === 'practice';
      const fixedCount=Boolean(issued)||practice;
      let score = 0, streak = 0, bestStreak = 0, correct = 0, attempts = 0;
      let combo = 0, stage = 0, level = 1, done = false;
      let remaining = fixedCount ? null : (SECONDS[difficulty] || 60);
      let countdown = null;
      let current = null, options = [];
      let locked = false, active = false, destroyed = false;
      let nextTimer = 0;

      const wrap = K.el('div', 'mm');
      const head = K.el('div', 'mm-head');
      const progress = K.el('span', '', fixedCount ? 'Question 1 of 10' : 'Multiplication drill');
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
      msg.setAttribute('role', 'status');
      bar.setAttribute('aria-hidden', 'true');
      wrap.append(head, bar, prompt, optionsEl, foot, msg);
      ctx.root.append(wrap);

      function renderEquation() {
        const pieces = current.text.split('×');
        const title = K.el('div', 'mm-equation');
        title.append(K.el('span', 'mm-factor', pieces[0].trim()),
          K.el('span', 'mm-operator', '×'), K.el('span', 'mm-factor', (pieces[1] || '').trim()),
          K.el('span', 'mm-operator', '= ?'));
        prompt.replaceChildren(title);
        prompt.setAttribute('aria-label', current.text + ' equals what?');
      }

      function updateMeter() {
        const fraction = fixedCount ? attempts / 10 : remaining / (SECONDS[difficulty] || 60);
        fill.style.width = Math.min(100, Math.max(0, fraction * 100)) + '%';
      }

      function updateStats() {
        updateMeter();
        const percent = attempts ? Math.round(correct / attempts * 100) : 100;
        acc.textContent = correct + ' / ' + attempts + ' correct · ' + percent + '%';
        best.firstChild.textContent = 'Best streak ' + bestStreak;
        streakEl.textContent = 'Combo ×' + (1 + Math.min(5, Math.max(0, combo - 1)) * 0.25).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
        if (fixedCount) progress.textContent = 'Question ' + Math.min(10, attempts + (locked ? 0 : 1)) + ' of 10';
      }

      function newQuestion() {
        if (done) return;
        locked = false;
        current = issued?issued[attempts]:M.question(practice ? 'medium' : difficulty, stage, Math.random);
        if(!current){finishRun();return;}
        options = issued?current.options:M.choices(current, difficulty, Math.random);
        renderEquation();
        prompt.classList.remove('correct', 'wrong');
        optionsEl.replaceChildren();
        options.forEach((value) => {
          const btn = K.button('', 'mm-opt');
          btn.textContent = String(value);
          btn.dataset.value = String(value);
          btn.setAttribute('aria-label', 'Answer ' + value);
          btn.addEventListener('click', () => answer(value, btn));
          optionsEl.append(btn);
        });
        msg.textContent = verified?'Verified game: choose an answer.':practice ? 'Practice: take your time.' : 'Answer before the clock runs out.';
        msg.className = 'mm-msg';
        updateStats();
      }

      function answer(value, button) {
        if (!active || locked || done) return;
        locked = true;
        if(verified)actions.push(value);
        attempts++;
        const ok = value === current.answer;
        if (ok) {
          correct++; combo++; streak++;
          bestStreak = Math.max(bestStreak, streak);
          const gained = M.scoreFor(difficulty, combo, stage);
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
          if (fixedCount && attempts >= 10) finishRun();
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
          detail: (verified?'Verified round complete':practice ? 'Practice complete' : 'Time!') + ' · ' + correct + ' correct of ' + attempts + ' · ' + percent + '% accuracy · best streak ' + bestStreak + '.',
          ...(verified&&actions.length===10?{proof:{actions:actions.slice()}}:{})
        });
      }

      function resetRun(nextLevel) {
        if(verified)actions.length=0;
        level = nextLevel || level;
        score = 0; streak = 0; bestStreak = 0; correct = 0; attempts = 0; combo = 0; stage = 0;
        done = false; locked = false;
        clearTimeout(nextTimer);
        if (countdown) countdown.stop();
        remaining = fixedCount ? null : (SECONDS[difficulty] || 60);
        ctx.setScore(0); ctx.setLevel(level);
        ctx.setTimer(remaining);
        if (!fixedCount) {
          countdown = K.createCountdown(remaining, (value) => { remaining = value; ctx.setTimer(value); updateMeter(); }, () => finishRun());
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
          const saved = verified ? null : ctx.saved;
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
            options = Array.isArray(saved.options) ? saved.options : M.choices(current, difficulty, Math.random);
            remaining = practice ? null : Math.max(1, Number(saved.remaining) || 30);
            locked = false; done = false;
            renderEquation();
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
            if (!fixedCount) {
              countdown = K.createCountdown(remaining, (value) => { remaining = value; ctx.setTimer(value); updateMeter(); }, () => finishRun());
              countdown.start();
            }
          } else {
            resetRun(level);
          }
          active = true;
          ctx.setStatus(verified?'Verified challenge · ten questions.':practice ? 'Practice mode · ten questions, no clock.' : 'Answer as many as you can. Combos multiply your score.', 2400);
        },
        pause() { active = false; if (countdown) countdown.pause(); clearTimeout(nextTimer); ctx.save(); },
        resume() {
          active = true;
          if (countdown) countdown.resume();
          if (locked && !done) {
            if (fixedCount && attempts >= 10) finishRun();
            else newQuestion();
          }
        },
        reset() { resetRun(level); active = true; },
        nextLevel() { if(verified)return false;resetRun(level + 1); active = true; return true; },
        serialize() {
          if(verified)return null;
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
