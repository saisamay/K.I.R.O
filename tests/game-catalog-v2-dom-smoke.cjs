'use strict';
/*
 * Headless DOM-lifecycle smoke test for the v2 catalogue and console.
 *
 * This is intentionally not a browser test. It provides just enough DOM to
 * exercise create → start → pause → serialize → resume → nextLevel → restart →
 * destroy for all 15 engines, and checks the SDK event ordering of the console.
 * Playwright is not required. Rules correctness lives in
 * tests/game-catalog-v2-rules.cjs.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');

class ClassList {
  constructor(node) { this.node = node; }
  set() { return new Set((this.node.className || '').split(/\s+/).filter(Boolean)); }
  write(values) { this.node.className = Array.from(values).join(' '); }
  add(...names) { const values = this.set(); names.forEach((name) => values.add(name)); this.write(values); }
  remove(...names) { const values = this.set(); names.forEach((name) => values.delete(name)); this.write(values); }
  toggle(name, force) {
    const values = this.set();
    const on = force === undefined ? !values.has(name) : Boolean(force);
    if (on) values.add(name); else values.delete(name);
    this.write(values);
    return on;
  }
  contains(name) { return this.set().has(name); }
}

function canvasContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, key) {
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => gradient;
      if (key === 'measureText') return () => ({ width: 24 });
      if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (key in target) return target[key];
      return () => undefined;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}

class Node {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.className = '';
    this.classList = new ClassList(this);
    this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    this.attributes = {};
    this._text = null;
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.tabIndex = 0;
    this.type = '';
    this.width = 0;
    this.height = 0;
    this._context = null;
  }
  getContext() { if (!this._context) this._context = canvasContext(); return this._context; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get textContent() {
    if (this.tagName === '#TEXT') return this._text == null ? '' : String(this._text);
    return this.children.map((child) => child.textContent).join('');
  }
  set textContent(value) {
    const text = value == null ? '' : String(value);
    if (this.tagName === '#TEXT') { this._text = text; return; }
    const node = new Node('#text');
    node._text = text;
    node.parent = this;
    this.children = [node];
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') {
        const text = new Node('#text');
        text._text = node;
        text.parent = this;
        this.children.push(text);
      } else {
        node.parent = this;
        this.children.push(node);
      }
    }
  }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  setAttribute(key, value) { this.attributes[key] = String(value); if (key === 'id') this.id = String(value); }
  removeAttribute(key) { delete this.attributes[key]; }
  getAttribute(key) { return this.attributes[key] == null ? null : this.attributes[key]; }
  addEventListener() {}
  removeEventListener() {}
  focus() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 300 }; }
  closest(selector) {
    const matches = (node) => {
      if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
      if (selector.startsWith('#')) return node.id === selector.slice(1);
      return node.tagName === selector.toUpperCase();
    };
    let node = this;
    while (node) { if (matches(node)) return node; node = node.parent; }
    return null;
  }
  contains(node) {
    while (node) { if (node === this) return true; node = node.parent; }
    return false;
  }
  querySelectorAll(selector) {
    const matches = (node) => {
      if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
      if (selector.startsWith('#')) return node.id === selector.slice(1);
      return node.tagName === selector.toUpperCase();
    };
    const found = [];
    const walk = (node) => {
      for (const child of node.children) { if (matches(child)) found.push(child); walk(child); }
    };
    walk(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  get offsetWidth() { return 300; }
}

const head = new Node('head');
const body = new Node('body');
const documentShim = {
  head,
  body,
  hidden: false,
  createElement: (tag) => new Node(tag),
  createElementNS: (namespace, tag) => new Node(tag),
  createTextNode: (text) => { const node = new Node('#text'); node._text = text; return node; },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  elementFromPoint: () => null,
  addEventListener() {},
  removeEventListener() {}
};

const store = new Map();
const localStorageShim = {
  getItem: (key) => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Date, Math, JSON, Object, Array, Set, Map, WeakMap, Number, String, Boolean,
  RegExp, performance, Int8Array, Int16Array, Int32Array, Uint8Array,
  Uint8ClampedArray, Float32Array, Infinity, NaN,
  document: documentShim,
  localStorage: localStorageShim,
  navigator: {},
  requestAnimationFrame: (fn) => setTimeout(() => fn(performance.now()), 0),
  cancelAnimationFrame: (id) => clearTimeout(id),
  addEventListener() {},
  removeEventListener() {},
  CustomEvent: function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; },
  dispatchEvent() {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const files = ['Games/assets/shared/core.js', 'Games/assets/catalog-v2.js'];
for (const dir of fs.readdirSync(path.join(ROOT, 'Games/assets/engines')).sort()) {
  for (const name of ['rules.js', 'engine.js']) {
    const relative = path.join('Games/assets/engines', dir, name);
    if (fs.existsSync(path.join(ROOT, relative))) files.push(relative);
  }
}
files.push('Games/assets/console/console.js');
for (const file of files) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
}

const games = sandbox.ARC_GAMES_V2;
assert.ok(Array.isArray(games), 'ARC_GAMES_V2 must be defined');
assert.equal(games.length, 15, 'expected 15 catalogue games');

function makeSdk() {
  return {
    events: [],
    state: null,
    progress: null,
    loadState() { return null; },
    saveState(state) { this.state = state; return true; },
    saveProgress(progress) { this.progress = progress; return true; },
    emit(type, detail) { this.events.push({ type, detail }); return true; }
  };
}

function nextGame(index) {
  if (index >= games.length) {
    finishSuite();
    return;
  }
  const game = games[index];
  const mount = new Node('div');
  const sdk = makeSdk();
  const api = sandbox.KiroConsole.create({ game, mount, sdk, player: 'tester', best: 0 });
  api.open();
  assert.equal(api.state, 'idle', game.id + ': expected idle');
  api.restart();
  setTimeout(() => {
    try {
      assert.equal(api.state, 'playing', game.id + ': expected playing after start');
      if (game.id === 'sudoku') {
        const givenCells = mount.querySelectorAll('.sd-cell').filter((cell) => cell.classList.contains('given'));
        assert.ok(givenCells.length > 0, 'sudoku: expected given cells');
        assert.ok(givenCells.every((cell) => cell.querySelector('.sd-val').textContent.trim() !== ''), 'sudoku: given values must render');
      }
      api.pause();
      assert.equal(api.state, 'paused', game.id + ': expected paused');
      assert.ok(sdk.state && sdk.state.v === 2, game.id + ': expected versioned saved state');
      assert.equal(sdk.state.gameId, game.id, game.id + ': wrong saved gameId');
      api.resume();
      assert.equal(api.state, 'playing', game.id + ': expected playing after resume');
      api.nextLevel();
      api.restart();
      setTimeout(() => {
        try {
          assert.equal(api.state, 'playing', game.id + ': expected playing after restart');
          api.destroy();
          assert.equal(api.state, 'idle', game.id + ': expected idle after destroy');
          const types = sdk.events.map((event) => event.type);
          assert.ok(types.includes('session:start'), game.id + ': missing session:start');
          assert.ok(types.includes('session:pause'), game.id + ': missing session:pause');
          assert.ok(types.includes('session:resume'), game.id + ': missing session:resume');
          console.log('ok', game.id);
          nextGame(index + 1);
        } catch (error) {
          console.error('FAIL', game.id, error.message);
          process.exit(1);
        }
      }, 30);
    } catch (error) {
      console.error('FAIL', game.id, error.message);
      process.exit(1);
    }
  }, 90);
}

function finishSuite() {
  console.log('dom smoke ok for', games.length, 'games');
  sandbox.KiroEngines.register('smoke-finish', {
    title: 'Smoke finish',
    howTo: 'Synthetic console contract check.',
    difficulties: [{ id: 'easy', label: 'Easy' }],
    create(ctx) {
      return {
        start() { sandbox.__finish = () => ctx.finish({ win: true, score: 5, level: 1, detail: 'done' }); },
        pause() {}, resume() {}, reset() {},
        nextLevel() { return false; },
        serialize() { return { done: true }; },
        destroy() {}
      };
    }
  });
  const game = { id: 'smoke-finish', title: 'Smoke finish', color: '#8e9dff' };
  const firstSdk = makeSdk();
  firstSdk.loadState = () => null;
  const firstMount = new Node('div');
  const first = sandbox.KiroConsole.create({ game, mount: firstMount, sdk: firstSdk, player: 'tester', best: 0 });
  first.open();
  first.restart();
  setTimeout(() => {
    try {
      sandbox.__finish();
      sandbox.__finish();
      assert.equal(first.state, 'completed', 'expected completed state');
      assert.equal(firstSdk.events.filter((event) => event.type === 'session:complete').length, 1, 'completion must fire once');
      assert.equal(firstSdk.state.finished, true, 'completed save must be marked finished');
      const stored = firstSdk.state;
      first.destroy();

      const secondSdk = makeSdk();
      secondSdk.loadState = () => stored;
      const secondMount = new Node('div');
      const second = sandbox.KiroConsole.create({ game, mount: secondMount, sdk: secondSdk, player: 'tester', best: 0 });
      second.open();
      assert.ok(!secondMount.textContent.includes('saved game'), 'a completed save must not offer Continue');
      second.destroy();
      console.log('dom smoke ok for completed-state resume suppression');
    } catch (error) {
      console.error('FAIL finish suite', error.message);
      process.exit(1);
    }
  }, 120);
}

function testRestoredMathAnswerNames() {
  const root = new Node('div');
  const values = [10, 12, 14, 16];
  const engine = sandbox.KiroEngines.get('multiplication-master').create({
    root, difficulty: 'practice',
    saved: { current: { text: '3 × 4', answer: 12 }, options: values },
    setScore() {}, setLevel() {}, setTimer() {}, setStatus() {}
  });
  try {
    engine.start();
    assert.deepEqual(root.querySelectorAll('.mm-opt').map(node => node.getAttribute('aria-label')),
      values.map(value => 'Answer ' + value), 'restored answer labels must match new games');
  } finally { engine.destroy(); }
}

testRestoredMathAnswerNames();
nextGame(0);
