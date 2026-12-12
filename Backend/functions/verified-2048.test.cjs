'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const rules=require('../../Games/assets/engines/2048/rules.js');
const {createEconomy}=require('./economy.cjs');
const {parseRequest}=require('./request.cjs');
const {create2048RewardVerifier,replay2048,seededTiles,MAX_ACTIONS,WINDOW_MS}=require('./verified-2048.cjs');

function setup(){
 const rows=new Map();let tail=Promise.resolve(),now=100000,seq=0;
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 const db={collection,runTransaction(fn){
  const promise=tail.then(async()=>{
   const writes=new Map();
   const tx={
    async get(ref){assert.equal(writes.size,0,'reads must precede writes');return {data:()=>structuredClone(rows.get(ref.key))}},
    set(ref,value,{merge}={}){writes.set(ref.key,merge?{...rows.get(ref.key),...structuredClone(value)}:structuredClone(value))},
    create(ref,value){assert.ok(!rows.has(ref.key),'receipt/store duplicate');writes.set(ref.key,structuredClone(value))}
   };
   const result=await fn(tx);
   for(const [key,value] of writes)rows.set(key,value);
   return result;
  });
  tail=promise.catch(()=>{});return promise;
 }};
 rows.set('users/alice',{uid:'alice',coins:0,onboardingComplete:true,accountStatus:'active'});
 rows.set('users/bob',{uid:'bob',coins:0,onboardingComplete:true,accountStatus:'active'});
 rows.set('games/2048',{status:'approved',source:'builtin',activeVersionId:'v1'});
 const clock=()=>now;
 const adapter=create2048RewardVerifier(db,rules,{clock,newSeed:()=>1,newId:()=>String(++seq)});
 return {rows,adapter,economy:createEconomy(db,clock),advance:ms=>now+=ms};
}

// Simulate real play through the shipped rules without spending live RNG when
// checking possible moves; exact accepted inputs are the only thing submitted.
function play(seed,alternate=false){
 const random=seededTiles(seed);
 let board=rules.newBoard(random),points=0;
 const actions=[],blocked=[];
 while(rules.canMove(board)){
  const dirs=(alternate?['right','up','down','left']:['left','down','up','right']);
  const dir=dirs.find(d=>{
   const moved=rules.move(board,d,()=>0).moved;
   if(!moved)blocked.push(d);
   return moved;
  });
  const result=rules.move(board,dir,random);
  board=result.board;points+=result.score;actions.push(dir);
  assert.ok(actions.length<=MAX_ACTIONS);
 }
 return {actions,points,max:rules.highest(board),blocked};
}

test('numeric seed exactly matches browser RNG, board and tile spawn rules',()=>{
 const global={};vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../Games/assets/shared/core.js'),'utf8'),global);
 for(const seed of [0,1,42,2**32-1]){
  const ours=seededTiles(seed), browser=global.KiroShared.rng(seed);
  for(let i=0;i<100;i++)assert.equal(ours(),browser());
 }
 const sample=play(1);
 assert.ok(sample.points>=500);
 assert.deepEqual(replay2048(rules,1,sample.actions),{points:sample.points,max:sample.max,moves:sample.actions.length});
});

test('bounded terminal replay rejects forged score payloads, sparse, blocked and trailing actions',()=>{
 const {actions}=play(1);
 for(const value of [null,{actions,score:9000},[],Array(2),['undo'],['UP'],Array(MAX_ACTIONS+1).fill('up')]){
  assert.throws(()=>replay2048(rules,1,value),{status:400});
 }
 const random=seededTiles(1);let board=rules.newBoard(random),blocked=null;
 const prefix=[];
 for(const next of actions){
  const d=['left','right','up','down'].find(k=>!rules.move(board,k,()=>0).moved);
  if(d){blocked=[...prefix,d];break}
  board=rules.move(board,next,random).board;prefix.push(next);
 }
 assert.ok(blocked);
 assert.throws(()=>replay2048(rules,1,blocked),/did not change/);
 assert.throws(()=>replay2048(rules,1,actions.slice(0,-1)),/not complete/);
 assert.throws(()=>replay2048(rules,1,[...actions,'up']),/already completed/);
 assert.throws(()=>parseRequest({body:{actions,score:500}},'verified-2048-submit'),{status:404});
});

test('private server challenge is single-active, version-bound and rejects expired or foreign evidence without a wallet write',async()=>{
 const x=setup();
 const [a,b]=await Promise.all([x.adapter.issue('alice'),x.adapter.issue('alice')]);
 assert.deepEqual(a,b);
 const {actions}=play(a.seed);
 await assert.rejects(x.adapter.verify('bob',a.sessionId,actions),{status:404});
 await assert.rejects(x.adapter.verify('alice',a.sessionId,{actions,points:999999}),{status:400});
 x.rows.get('games/2048').activeVersionId='v2';
 await assert.rejects(x.adapter.verify('alice',a.sessionId,actions),/expired or replaced/);
 const v2=await x.adapter.issue('alice');assert.notEqual(v2.sessionId,a.sessionId);
 x.advance(WINDOW_MS);
 await assert.rejects(x.adapter.verify('alice',v2.sessionId,actions),/expired or replaced/);
 assert.equal(x.rows.get('users/alice').coins,0);
 assert.equal([...x.rows.keys()].filter(k=>k.includes('/ledger/')).length,0);
});

test('server-derived 2048 receipt can be settled once; replay cannot replace the evidence',async()=>{
 const x=setup(),a=await x.adapter.issue('alice');
 const {actions,points}=play(a.seed);
 const proof=await Promise.all([x.adapter.verify('alice',a.sessionId,actions),x.adapter.verify('alice',a.sessionId,actions)]);
 assert.ok(proof.every(v=>v.points===points));
 assert.equal(proof.filter(v=>v.alreadyVerified).length,1);
 const receipt=x.rows.get('users/alice/verifiedPointRuns/'+a.sessionId);
 assert.equal(receipt.verification.versionId,a.versionId);
 assert.match(receipt.verification.evidenceHash,/^[a-f0-9]{64}$/);
 assert.equal(x.rows.get('users/alice').coins,0);
 await assert.rejects(x.adapter.verify('alice',a.sessionId,play(a.seed,true).actions),/different moves/);
 const result=await x.economy.settleVerifiedPoints('alice',a.sessionId);
 assert.equal(result.reward,Math.min(15,Math.floor(points/500)));
 assert.equal((await x.economy.settleVerifiedPoints('alice',a.sessionId)).alreadyClaimed,true);
 assert.equal([...x.rows.keys()].filter(k=>k.includes('/ledger/')).length,1);
});
