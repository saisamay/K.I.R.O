'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const rules=require('../../Games/assets/engines/bubble-shooter/rules.js');
const {createEconomy}=require('./economy.cjs');
const {createBubbleShooterRewardVerifier,replayBubbleShooter,AIM_LIMIT,MAX_ACTIONS,MIN_FINISH_MS,WINDOW_MS}=require('./verified-bubble-shooter.cjs');
const {round,actions,points,shots}=require('../../tests/fixtures/bubble-verified-win.json');

test('seeded golden replay derives the same terminal score and geometry with or without rendering',()=>{
 const run=rules.createVerifiedRound(round), visual=rules.createVerifiedRound(round);
 for(const a of actions){
  if(a==='swap'){assert.equal(run.swap(),visual.swap());continue;}
  const plain=run.shoot(a), animation=visual.shoot(a,true);
  assert.ok(animation.trail.length>0);
  assert.deepEqual({...animation,trail:[]},plain);
 }
 assert.deepEqual(replayBubbleShooter(rules,round,actions),{points,shots});
 assert.equal(run.snapshot().finish,'cleared');
 assert.equal(run.shoot(0),null);
 assert.equal(run.swap(),false);
});

test('rejects arbitrary score, supplied hit, out-of-range angles, unbounded logs, unfinished games and zero-point losses',()=>{
 const bad=[{actions,points},[...actions,0],[['shot',0]],[{x:0,y:0}],new Array(1),
  new Array(MAX_ACTIONS+1).fill(0),[AIM_LIMIT+1],[-AIM_LIMIT-1],[0.5],[Infinity],actions.slice(0,-1),[0]];
 for(const trace of bad)
  assert.throws(()=>replayBubbleShooter(rules,round,trace),/Bubble Shooter/);
 const stalled=rules.createVerifiedRound(round), zeroes=[];
 while(!stalled.snapshot().finish){zeroes.push(0);stalled.shoot(0);}
 assert.notEqual(stalled.snapshot().finish,'cleared');
 assert.throws(()=>replayBubbleShooter(rules,round,zeroes),/earned no verified points/);
});

test('awards legal nonzero points from a terminal overflow but not an equivalent unfinished run',()=>{
 const trace=[...actions.slice(0,9),...Array(15).fill(0)];
 const partial=trace.slice(0,-1);
 const game=rules.createVerifiedRound(round);
 for(const action of trace)action==='swap'?game.swap():game.shoot(action);
 assert.equal(game.snapshot().finish,'overflow');
 assert.deepEqual(replayBubbleShooter(rules,round,trace),{points:540,shots:22});
 assert.throws(()=>replayBubbleShooter(rules,round,partial),/not complete/);
 assert.throws(()=>replayBubbleShooter(rules,round,[...trace,0]),/already completed/);
});

function setup(){
 const rows=new Map([['users/a',{accountStatus:'active',onboardingComplete:true,coins:0}],
  ['users/b',{accountStatus:'active',onboardingComplete:true,coins:0}],
  ['games/bubble-shooter',{status:'approved',source:'builtin',activeVersionId:'v1'}]]);
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 let last=Promise.resolve(),now=100000,id=0;
 const db={collection,runTransaction(fn){
  const work=last.then(async()=>{
   const writes=new Map();
   const result=await fn({
    async get(ref){assert.equal(writes.size,0);return {data:()=>structuredClone(rows.get(ref.key))};},
    set(ref,data,{merge}={}){writes.set(ref.key,structuredClone(merge?{...rows.get(ref.key),...data}:data));},
    create(ref,data){assert.ok(!rows.has(ref.key));writes.set(ref.key,structuredClone(data));}
   });
   for(const [key,data] of writes)rows.set(key,data);
   return result;
  });
  last=work.catch(()=>{});
  return work;
 }};
 const clock=()=>now;
 const verifier=createBubbleShooterRewardVerifier(db,rules,{clock,newSeed:()=>0,newId:()=> 'round-'+ ++id});
 return {rows,verifier,wallet:createEconomy(db,clock),advance:t=>now+=t};
}

test('server-seeded Bubble Shooter receipt is account/version/time-bound and settles once under retries',async()=>{
 const {rows,verifier,wallet,advance}=setup();
 const [issued,retry]=await Promise.all([verifier.issue('a'),verifier.issue('a')]);
 assert.deepEqual(issued,retry);
 assert.equal(issued.seed,0);
 const sid=issued.sessionId;
 await assert.rejects(verifier.verify('a',sid,actions),{status:409});
 await assert.rejects(verifier.verify('b',sid,actions),{status:404});
 await assert.rejects(wallet.settleVerifiedPoints('a',sid),{status:409});
 advance(MIN_FINISH_MS);
 const [pass,again]=await Promise.all([verifier.verify('a',sid,actions),verifier.verify('a',sid,actions)]);
 assert.deepEqual(pass,{sessionId:sid,points,alreadyVerified:false});
 assert.deepEqual(again,{...pass,alreadyVerified:true});
 await assert.rejects(verifier.verify('a',sid,[0]),{status:409});
 const [settled,duplicate]=await Promise.all([wallet.settleVerifiedPoints('a',sid),wallet.settleVerifiedPoints('a',sid)]);
 assert.ok(settled.reward>0);
 assert.equal(settled.points,points);
 assert.equal(duplicate.reward,settled.reward);
 assert.equal(duplicate.coins,settled.coins);
 assert.equal(duplicate.alreadyClaimed,true);
 const newer=await verifier.issue('a');
 rows.set('games/bubble-shooter',{status:'approved',source:'builtin',activeVersionId:'v2'});
 advance(MIN_FINISH_MS);
 await assert.rejects(verifier.verify('a',newer.sessionId,actions),{status:409});
 const current=await verifier.issue('a');
 advance(WINDOW_MS);
 await assert.rejects(verifier.verify('a',current.sessionId,actions),{status:409});
});
