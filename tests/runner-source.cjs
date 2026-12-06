'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const vm = require('node:vm');
const { compileRunner, standaloneHtml } = require('../AI-Game-Builder/assets/runner-source.js');

function harness(source) {
  function node() {
    const handlers = {};
    return {
      textContent: '', disabled: false, focus() {},
      addEventListener(type, listener) { handlers[type] = listener; },
      fire(type, detail = {}) { handlers[type]?.(detail); }
    };
  }
  const nodes = Object.fromEntries(['track','score','status','restart','pause','jump'].map(k => [k,node()]));
  const thePlayer = [];
  nodes.track.getContext = () => new Proxy({}, {
    get(_, key) {
      if (key === 'createLinearGradient') return () => ({addColorStop() {}});
      if (key === 'fillRect') return (x,y,w,h) => { if (x===112 && w===25 && h===30) thePlayer.push(y); };
      return () => {};
    }
  });
  let frame;
  let now = 1000;
  const document = {...node(), getElementById(id) { return nodes[id]; }};
  vm.runInNewContext(source, {document, requestAnimationFrame(callback) { frame = callback; }});
  return {
    nodes, document, y: () => thePlayer.at(-1),
    frames(count = 1) { for (let i=0; i<count; i++) { now += 16; frame(now); } }
  };
}

test('produces separate deterministic offline-compatible HTML, CSS and JS', () => {
  const p = compileRunner({theme:'forest', speed:205, spawnMs:1500, jumps:2});
  assert.deepEqual(Object.keys(p), ['index.html','style.css','game.js']);
  assert.deepEqual(p, compileRunner({theme:'forest', speed:205, spawnMs:1500, jumps:2}));
  assert.match(p['index.html'], /Fern Trail/);
  assert.match(p['index.html'], /href="\.\/style\.css".*src="\.\/game\.js"/s);
  assert.match(p['index.html'], /connect-src 'none'/);
  assert.match(p['style.css'], /--sky:#0b2422/);
  assert.match(p['game.js'], /"speed":205,"spawnMs":1500,"jumps":2/);
});
test('untrusted strings, unsupported keys, out-of-range input never enter artifacts', () => {
  const payload = '</script><script src=https://attacker.invalid/x.js></script>';
  const p = compileRunner({theme:payload, speed:-1000, spawnMs:10000, jumps:7, prompt:payload, title:payload});
  for (const content of Object.values(p)) assert.doesNotMatch(content, /attacker\.invalid/);
  assert.match(p['game.js'], /"theme":"neon","speed":145,"spawnMs":2150,"jumps":2/);
});
test('standalone preview uses matching hash-only CSP for exactly the compiled bytes', async () => {
  const game = compileRunner({theme:'ice'});
  const html = await standaloneHtml({theme:'ice'});
  for (const [inline, file, tag] of [['style', 'style.css', 'style'], ['script', 'game.js', 'script']]) {
    const bytes = game[file];
    const hash = createHash('sha256').update(bytes).digest('base64');
    assert.ok(html.includes(inline + "-src 'sha256-" + hash + "'"));
    assert.ok(html.includes('<' + tag + '>' + bytes + '</' + tag + '>'));
  }
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
});
test('generated game starts, jumps, pauses/resumes, ends on collision, then restarts', () => {
  const h = harness(compileRunner({theme:'sunset',speed:390})['game.js']);
  assert.equal(h.nodes.status.textContent, 'Press Start to play.');
  h.nodes.restart.fire('click'); h.frames(5);
  const ground = h.y();
  h.nodes.jump.fire('click'); h.frames(10);
  assert.ok(h.y() < ground);
  h.nodes.pause.fire('click'); const held = h.y(); h.frames(300);
  assert.equal(h.y(), held);
  h.nodes.pause.fire('click'); h.frames(300);
  assert.match(h.nodes.status.textContent, /finished/);
  h.nodes.restart.fire('click');
  assert.equal(h.nodes.status.textContent, 'Running. Jump over the obstacles.');
  assert.equal(h.nodes.score.textContent, '0');
});
test('single vs double jump design changes generated gameplay', () => {
  function afterSecondLeap(jumps) {
    const h = harness(compileRunner({jumps})['game.js']);
    h.nodes.restart.fire('click'); h.frames(4);
    h.nodes.jump.fire('click'); h.frames(13);
    h.nodes.jump.fire('click'); h.frames(12);
    return h.y();
  }
  assert.ok(afterSecondLeap(2) < afterSecondLeap(1));
});
