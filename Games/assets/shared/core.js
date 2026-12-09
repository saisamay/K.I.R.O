/* Kiro shared game utilities. No network, no credentials, no DOM assumptions at load. */
(function (root) {
  'use strict';
  if (!root) return;
  const K = root.KiroShared = root.KiroShared || {};

  K.VERSION = '2.0.0';
  K.clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  K.formatTime = (seconds) => {
    const s = Math.max(0, Math.ceil(Number(seconds) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  K.el = (tag, cls, text) => {
    const node = root.document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };
  K.button = (label, cls) => {
    const node = K.el('button', cls, label);
    node.type = 'button';
    return node;
  };
  K.hash32 = (input) => {
    let h = 2166136261 >>> 0;
    const text = String(input);
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  K.rng = (seed) => {
    let a = (typeof seed === 'number' ? seed : K.hash32(seed || 'kiro')) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  K.shuffle = (items, random) => {
    const list = items.slice();
    const rnd = random || Math.random;
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const value = list[i];
      list[i] = list[j];
      list[j] = value;
    }
    return list;
  };
  K.pick = (items, random) => items[Math.floor((random || Math.random)() * items.length)];
  K.todayKey = () => new Date().toISOString().slice(0, 10);
  K.dailySeed = (gameId) => K.hash32('kiro-daily:' + K.todayKey() + ':' + gameId);

  K.listen = (target, type, handler, options) => {
    if (!target || typeof target.addEventListener !== 'function') return () => {};
    target.addEventListener(type, handler, options);
    return () => {
      try { target.removeEventListener(type, handler, options); } catch (_) {}
    };
  };

  /* requestAnimationFrame loop with pause/resume, dt clamp and hard stop. */
  K.createLoop = (step) => {
    let raf = 0, last = 0, active = false, paused = false;
    const frame = (now) => {
      if (!active || paused) return;
      const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      try { step(dt, now); } catch (error) { K.safeError(error); }
      if (active && !paused) raf = root.requestAnimationFrame(frame);
    };
    return {
      start() {
        if (active) {
          if (paused) { paused = false; last = 0; raf = root.requestAnimationFrame(frame); }
          return;
        }
        active = true; paused = false; last = 0;
        raf = root.requestAnimationFrame(frame);
      },
      pause() {
        paused = true; cancelAnimationFrame(raf);
      },
      resume() {
        if (!active || !paused) return;
        paused = false; last = 0;
        raf = root.requestAnimationFrame(frame);
      },
      stop() {
        active = false; paused = false; cancelAnimationFrame(raf);
      },
      get running() { return active && !paused; },
      get started() { return active; }
    };
  };

  /* Countdown timer driven by Date.now, safe across pause/resume and teardown. */
  K.createCountdown = (totalSeconds, onTick, onDone) => {
    let remaining = Math.max(0, Number(totalSeconds) || 0);
    let running = false, due = 0, handle = 0;
    const report = () => {
      if (typeof onTick === 'function') onTick(Math.max(0, remaining));
    };
    const tick = () => {
      if (!running) return;
      remaining = Math.max(0, (due - Date.now()) / 1000);
      report();
      if (remaining <= 0) {
        running = false;
        clearInterval(handle);
        handle = 0;
        if (typeof onDone === 'function') onDone();
      }
    };
    const api = {
      start(seconds) {
        if (typeof seconds === 'number') remaining = Math.max(0, seconds);
        if (running) return;
        if (remaining <= 0) { report(); if (onDone) onDone(); return; }
        running = true;
        due = Date.now() + remaining * 1000;
        clearInterval(handle);
        handle = setInterval(tick, 250);
        report();
      },
      pause() {
        if (!running) return;
        remaining = Math.max(0, (due - Date.now()) / 1000);
        running = false;
        clearInterval(handle);
        handle = 0;
        report();
      },
      resume() {
        if (running || remaining <= 0) return;
        due = Date.now() + remaining * 1000;
        running = true;
        handle = setInterval(tick, 250);
      },
      stop() {
        running = false;
        clearInterval(handle);
        handle = 0;
      },
      add(seconds) {
        remaining = Math.max(0, remaining + (Number(seconds) || 0));
        if (running) due = Date.now() + remaining * 1000;
        report();
      },
      get remaining() { return remaining; },
      get running() { return running; }
    };
    report();
    return api;
  };

  K.safeError = (error) => {
    try {
      if (root.console && typeof root.console.warn === 'function') {
        root.console.warn('Kiro game error', error && error.message ? error.message : 'unknown');
      }
    } catch (_) {}
  };

  /* Minimal original WebAudio effects. Created lazily after a user gesture. */
  function Sound() {
    let context = null, muted = false;
    const ensure = () => {
      if (muted) return null;
      if (!context) {
        const Ctor = root.AudioContext || root.webkitAudioContext;
        if (!Ctor) return null;
        try { context = new Ctor(); } catch (_) { return null; }
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    };
    return {
      tone(frequency, duration, type, volume) {
        const ctx = ensure();
        if (!ctx) return;
        try {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type || 'sine';
          osc.frequency.value = frequency;
          const level = Math.max(0, Math.min(0.2, volume == null ? 0.06 : volume));
          gain.gain.setValueAtTime(level, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + Math.max(0.03, duration || 0.08));
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(); osc.stop(ctx.currentTime + Math.max(0.04, duration || 0.08));
        } catch (_) {}
      },
      click() { this.tone(520, 0.05, 'triangle', 0.035); },
      good() { this.tone(660, 0.09, 'sine', 0.05); this.tone(880, 0.12, 'sine', 0.04); },
      bad() { this.tone(180, 0.16, 'sawtooth', 0.04); },
      win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'triangle', 0.05), i * 90)); },
      setMuted(value) { muted = Boolean(value); if (muted && context) { try { context.close(); } catch (_) {} context = null; } },
      get muted() { return muted; },
      dispose() { muted = true; if (context) { try { context.close(); } catch (_) {} context = null; } }
    };
  }
  K.Sound = Sound;
  K.createSound = () => new Sound();

  K.haptic = (ms) => {
    try { if (root.navigator && typeof root.navigator.vibrate === 'function') root.navigator.vibrate(ms || 12); } catch (_) {}
  };

  /* Inject an engine stylesheet once. Text is authored locally, never user input. */
  K.styles = (id, css) => {
    if (!root.document || root.document.querySelector('style[data-kiro-style="' + id + '"]')) return;
    const node = root.document.createElement('style');
    node.setAttribute('data-kiro-style', id);
    node.textContent = css;
    root.document.head.append(node);
  };

  /* Pointer swipe recognizer used by mobile boards. */
  K.swipe = (target, handler) => {
    let sx = 0, sy = 0, tracking = false;
    const down = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      tracking = true; sx = event.clientX; sy = event.clientY;
    };
    const up = (event) => {
      if (!tracking) return;
      tracking = false;
      const dx = event.clientX - sx, dy = event.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      handler(direction, { dx, dy });
    };
    const off1 = K.listen(target, 'pointerdown', down);
    const off2 = K.listen(target, 'pointerup', up);
    const off3 = K.listen(target, 'pointercancel', () => { tracking = false; });
    return () => { off1(); off2(); off3(); };
  };

  const engines = new Map();
  root.KiroEngines = {
    register(id, definition) {
      if (!id || !definition || typeof definition.create !== 'function') throw new Error('Invalid Kiro engine');
      engines.set(id, { ...definition, id });
    },
    get(id) { return engines.get(id) || null; },
    has(id) { return engines.has(id); },
    list() { return Array.from(engines.keys()); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
