'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../../Games/assets/engines/hidden-objects/engine.js');
const {createHiddenObjectsRewardVerifier, replayHiddenObjects, MAX_ACTIONS} = require('./verified-hidden-objects.cjs');
const round = {seed:0,level:1,difficulty:'easy',sceneIndex:0};
const tap = (x,y) => ['tap',Math.round(x*rules.UNITS),Math.round(y*rules.UNITS)];
const solution = r => rules.buildPlacements(r.sceneIndex,r.seed).map(x=>tap(x.x,x.y));
function setup() {
  const rows = new Map();
  let tail = Promise.resolve(), now = 100000, seq = 0;
  const collection = prefix => ({doc: id => ({key: prefix + '/' + id, collection: name => collection(prefix + '/' + id + '/' + name)})});
  const db = {collection, runTransaction(fn) {
    const promise = tail.then(async () => {
      const writes = new Map();
      const tx = {
        async get(ref) {
          assert.equal(writes.size, 0, 'Firestore requires reads before writes');
          return {data: () => structuredClone(rows.get(ref.key))};
        },
        set(ref, value, {merge} = {}) {
          writes.set(ref.key, merge ? {...rows.get(ref.key), ...structuredClone(value)} : structuredClone(value));
        },
        create(ref, value) {
          assert.ok(!rows.has(ref.key), 'receipt must not be overwritten');
          writes.set(ref.key, structuredClone(value));
        }
      };
      const result = await fn(tx);
      for (const [key, value] of writes) rows.set(key, value);
      return result;
    });
    tail = promise.catch(() => {});
    return promise;
  }};
  for (const uid of ['alice', 'bob']) rows.set('users/' + uid, {uid, coins: 0, onboardingComplete: true, accountStatus: 'active'});
  rows.set('games/hidden-objects', {status: 'approved', source: 'builtin', activeVersionId: 'v1'});
  const adapter = createHiddenObjectsRewardVerifier(db, rules, {clock: () => now, newSeed: () => seq - 1, newId: () => String(++seq)});
  const receipt = id => rows.get('users/alice/verifiedPointRuns/' + id);
  return {rows, adapter, receipt, advance: ms => now += ms};
}

test('placement matches original shuffled browser zones and geometry at every scene including seed zero', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../Games/assets/shared/core.js'),'utf8'),sandbox);
  const K = sandbox.KiroShared;
  for (const seed of [0, 1, 123456, 4294967295]) {
    for (let scene=0;scene<3;scene++) {
      const {zones,objects} = rules.SCENES[scene], rng = K.rng(seed);
      const shuffled = K.shuffle(zones,rng).slice(0,objects.length);
      const expected = objects.map(([id,label],index)=>({
        id,label,x:shuffled[index][0]+(rng()*34-17),y:shuffled[index][1]+(rng()*30-15),
        scale:.92+rng()*.22,rotation:(rng()*.7-.35),radius:30
      }));
      assert.deepEqual(rules.buildPlacements(scene,seed),expected);
    }
  }
});

test('server uses the exact game hit radius, rejects misses as hits, and prices a genuine hint', () => {
  const path = solution(round), list = rules.buildPlacements(0,0), item = list[0], none = new Set();
  assert.equal(rules.hit([item],none,item.x+33,item.y,'easy'),item);
  assert.equal(rules.hit([item],none,item.x+33,item.y,'hard'),null);
  const result = replayHiddenObjects(rules,round,['hint',tap(0,0),...path],1000);
  assert.deepEqual(result,{points:580, found:9, wrong:1,hints:1,remainingMs:157000});
  assert.equal(replayHiddenObjects(rules,round,path,250).points,600);
  assert.equal(replayHiddenObjects(rules,round,[...path.slice(0,1),path[0],...path.slice(1)],1000).wrong,1);
});

test('bounded trace rejects malformed, wrong/incomplete, timeout and after-terminal plays', () => {
  const path = solution(round);
  for (const a of [[],Array(MAX_ACTIONS+1).fill('hint'),Array(1),[['tap',-1,0]],
    [['tap',0,12801]],[['tap',1.5,1]],[['tap',0,0,1]],[['tap','0',0]], [{score:500}], ['timeout']]) {
    assert.throws(()=>replayHiddenObjects(rules,round,a,0),{status:400});
  }
  assert.throws(()=>replayHiddenObjects(rules,round,path.slice(0,-1),0), /not complete/);
  assert.throws(()=>replayHiddenObjects(rules,round,[...path,'hint'],0), /already completed/);
  assert.throws(()=>replayHiddenObjects(rules,round,path,165000), /time/);
  assert.throws(()=>replayHiddenObjects(rules,round,['hint',...path],161000), /time/);
  assert.throws(()=>replayHiddenObjects(rules,round,[...Array(5).fill('hint'),...path],0), /hints exhausted/);
});

test('authenticated owner/official catalogue version bind the challenge and an exact trace can settle once', async()=>{
  const {adapter,rows,receipt,advance} = setup();
  const r = await adapter.issue('alice',{operationId:'one'});
  assert.deepEqual(await adapter.issue('alice',{operationId:'one'}),r);
  assert.equal(r.expiresAt-r.issuedAt,165000);
  const path = solution(r);
  await assert.rejects(adapter.verify('bob',r.sessionId,path),{status:404});
  await assert.rejects(adapter.verify('alice',r.sessionId,path.slice(0,-1)),/not complete/);
  assert.equal(receipt(r.sessionId).verification,undefined);
  advance(8000);
  const [first,second] = await Promise.all([adapter.verify('alice',r.sessionId,path),adapter.verify('alice',r.sessionId,path)]);
  assert.deepEqual(first,{sessionId:r.sessionId,points:584,alreadyVerified:false});
  assert.deepEqual(second,{...first,alreadyVerified:true});
  await assert.rejects(adapter.verify('alice',r.sessionId,['hint',...path]),/different actions/);
  assert.deepEqual(await adapter.issue('alice',{operationId:'one'}),r);
  assert.notEqual((await adapter.issue('alice',{operationId:'two'})).sessionId,r.sessionId);
  assert.equal(rows.get('users/alice').coins,0);
});

test('inactive accounts, stale versions, and the exact deadline are rejected',async()=>{
  const {adapter,rows,advance} = setup();
  const r = await adapter.issue('alice',{difficulty:'hard',sceneIndex:2,level:3});
  assert.equal(r.expiresAt-r.issuedAt,85000);
  advance(85000);
  await assert.rejects(adapter.verify('alice',r.sessionId,solution(r)),/expired or replaced/);
  const next = await adapter.issue('alice',{difficulty:'normal',sceneIndex:1});
  rows.get('games/hidden-objects').activeVersionId = 'v2';
  await assert.rejects(adapter.verify('alice',next.sessionId,solution(next)),/expired or replaced/);
  rows.get('users/alice').accountStatus = 'disabled';
  await assert.rejects(adapter.issue('alice'),{status:404});
});
