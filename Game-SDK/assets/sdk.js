/*
 * Kiro Game SDK v2.
 * Backward compatible with the documented v1 interface: init, session, emit,
 * saveProgress and loadProgress. Adds bounded game-state persistence, error
 * reporting and capability/version advertisement.
 *
 * The SDK never receives Firebase credentials or profile data. `player` is only
 * used to scope local storage keys. Scores and completion events are telemetry,
 * never proof that a reward was earned.
 */
(function () {
'use strict';
const SDK_VERSION = '2.0.0';
const DEFAULT_GAME = 'afterglow-runner';
const MAX_DETAIL = 4096;
const MAX_STATE = 16384;
const events = new Set([
  'session:init', 'session:start', 'session:complete', 'session:end',
  'session:pause', 'session:resume', 'session:exit',
  'score:update', 'level:complete', 'level:start',
  'achievement:earned', 'reward:eligible', 'progress:save', 'error'
]);
let context = null;
const scope = (value) => typeof value === 'string' && /^[a-z0-9_:-]{1,128}$/i.test(value);
const storageScope = () => (context && context.player) ? context.player : 'preview';
const keyFor = (kind) => 'kiro:sdk:' + kind + ':' + storageScope() + ':' + ((context && context.gameId) || DEFAULT_GAME);
const read = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } };
const clear = (key) => { try { localStorage.removeItem(key); return true; } catch (_) { return false; } };

function emit(type, detail) {
  if (!events.has(type)) return false;
  const payload = {
    gameId: (context && context.gameId) || DEFAULT_GAME,
    session: context ? context.session : undefined,
    ...(detail && typeof detail === 'object' ? detail : {}),
    type
  };
  let body = '';
  try { body = JSON.stringify(payload); } catch (_) { return false; }
  if (body.length > MAX_DETAIL) {
    const fallback = { gameId: payload.gameId, session: payload.session, type, truncated: true };
    try { body = JSON.stringify(fallback); } catch (_) { return false; }
  }
  try { window.dispatchEvent(new CustomEvent('preview-game-event', { detail: payload })); } catch (_) {}
  try {
    if (typeof window.gameHost?.postMessage === 'function') window.gameHost.postMessage(body);
  } catch (_) {}
  return true;
}

window.PreviewGameSDK = Object.freeze({
  version: SDK_VERSION,
  capabilities: Object.freeze(['session', 'events', 'progress', 'state', 'error-report', 'local-preview-progress']),

  init({ gameId, session, player } = {}) {
    const candidate = gameId || DEFAULT_GAME;
    if (!scope(candidate) || !scope(String(session))) return null;
    context = Object.freeze({
      gameId: candidate,
      session: String(session),
      player: scope(player) ? player : null
    });
    emit('session:init', { gameId: candidate });
    return this.session();
  },

  session() {
    return context ? { gameId: context.gameId, session: context.session, signedIn: Boolean(context.player), sdkVersion: SDK_VERSION } : null;
  },

  saveProgress({ score = 0, level = 0 } = {}) {
    if (!Number.isSafeInteger(score) || score < 0 || score > 1000000) return false;
    if (!Number.isSafeInteger(level) || level < 0 || level > 10000) return false;
    const saved = write(keyFor('progress'), JSON.stringify({ score, level }));
    if (saved) emit('progress:save', { score, level });
    return saved;
  },

  loadProgress() {
    try {
      const parsed = JSON.parse(read(keyFor('progress')));
      if (!parsed || !Number.isSafeInteger(parsed.score) || !Number.isSafeInteger(parsed.level)) return null;
      return { score: parsed.score, level: parsed.level };
    } catch (_) { return null; }
  },

  /** Persist bounded, versioned game state. Returns false when unavailable. */
  saveState(state) {
    if (!state || typeof state !== 'object') return false;
    let body = '';
    try { body = JSON.stringify(state); } catch (_) { return false; }
    if (body.length > MAX_STATE) return false;
    return write(keyFor('state'), body);
  },

  loadState() {
    try {
      const parsed = JSON.parse(read(keyFor('state')));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) { return null; }
  },

  clearState() {
    return clear(keyFor('state'));
  },

  reportError(detail = {}) {
    return emit('error', {
      message: String(detail.message || 'Game error').slice(0, 180),
      code: String(detail.code || 'unknown').slice(0, 40),
      recoverable: Boolean(detail.recoverable)
    });
  },

  emit
});
})();
