'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {createEconomy}=require('./economy.cjs');
const {RULESET,replayCanopy}=require('./canopy-proof.cjs');
const {createCanopyRuntime,GAME_ID,VERSION_ID,VERIFIER_ID,PACE_MS,STARTS_PER_DAY,WIN_POINTS}=require('./canopy-runtime.cjs');

function memoryFirestore(){
 const rows=new Map();let tail=Promise.resolve(),failCreate=false;
 const copy=x=>x===undefined?undefined:structuredClone(x);
 const snap=(key,store=rows)=>({data:()=>copy(store.get(key)),exists:store.has(key)});
 const collection=base=>({doc:id=>{const key=base+'/'+id;return {key,collection:name=>collection(key+'/'+name),get:async()=>snap(key)};}});
 return {rows,failNextCreate:()=>failCreate=true,db:{collection,runTransaction(fn){
  const pending=tail.then(async()=>{
   const next=new Map(rows),ops=[];let wrote=false;
   const tx={
    get:async ref=>{if(wrote)throw Error('Reads must precede writes');return snap(ref.key);},
    set:(ref,value,options)=>{wrote=true;ops.push(()=>next.set(ref.key,options?.merge?{...next.get(ref.key),...copy(value)}:copy(value)));},
    create:(ref,value)=>{wrote=true;ops.push(()=>{if(failCreate){failCreate=false;throw Error('test transaction interruption');}if(next.has(ref.key))throw Error('Duplicate document');next.set(ref.key,copy(value));});}
   };
   const response=await fn(tx);
   for(const write of ops)write();
   rows.clear();for(const [key,value] of next)rows.set(key,value);
   return response;
  });
  tail=pending.catch(()=>{});return pending;
 }}};
}

const Day=86400000;
const makeAccount=uid=>({uid,coins:0,accountStatus:'active',onboardingComplete:true});
function rig(winner='player'){
 const {rows,db,failNextCreate}=memoryFirestore();
 let time=2*Day,sequence=0,latestId='';
 const clock=()=>time;
 for(const uid of ['alice','bob'])rows.set('users/'+uid,makeAccount(uid));
 const economy=createEconomy(db,clock);
 const randomUUID=()=>{latestId='test-canopy-'+(++sequence);return latestId;};
 function randomBytes(){
  for(let i=1;i<128;i++){
   const seed=Buffer.alloc(32,i),session={id:latestId,uid:'alice',seed:seed.toString('hex'),ruleset:RULESET,startedAt:time,expiresAt:time+2700000};
   for(let turns=1;turns<=100;turns++){
    const r=replayCanopy(session,turns);
    if(r.winner===winner)return seed;
    if(r.winner)break;
   }
  }
  throw Error('No deterministic seed for fixture');
 }
 const game=createCanopyRuntime(db,economy,{clock,randomBytes,randomUUID});
 return {game,rows,failNextCreate,clock,advance:ms=>time+=ms,
  state:()=>rows.get('users/alice/economy/canopyChallenge'),
  run:id=>rows.get('users/alice/verifiedPointRuns/'+id),
  bank:()=>rows.get('users/alice/economy/current')?.verifiedPointsPending??0
 };
}
async function play(f,start,intercept){
 let next=start;
 for(let guard=0;!next.finished&&guard<160;guard++){
  f.advance(PACE_MS);
  const request={sessionId:start.sessionId,index:next.nextIndex};
  next=intercept?await intercept(request):await f.game.roll('alice',request);
 }
 assert.ok(next.finished);
 return next;
}

test('one live session across devices, bounded input, no seed/receipts exposed, and retry-safe turns',async()=>{
 const f=rig();
 await assert.rejects(f.game.start('no-account'),{status:404});
 const [a,b]=await Promise.all([f.game.start('alice'),f.game.start('alice')]);
 assert.deepEqual(a,b);
 assert.deepEqual([a.gameId,a.versionId,a.playerPosition,a.computerPosition,a.nextIndex],[GAME_ID,VERSION_ID,0,0,0]);
 assert.equal(Object.hasOwn(a,'seed'),false);assert.equal(Object.hasOwn(a,'issuedTurns'),false);
 const q={sessionId:a.sessionId,index:0};
 await assert.rejects(f.game.roll('bob',q),{status:404});
 await assert.rejects(f.game.roll('alice',{...q,score:100}),{status:400});
 await assert.rejects(f.game.roll('alice',{...q,index:1}),{status:409});
 await assert.rejects(f.game.roll('alice',q),{status:429,retryAfter:1});
 f.advance(PACE_MS);
 const [one,two]=await Promise.all([f.game.roll('alice',q),f.game.roll('alice',q)]);
 assert.deepEqual(one,two);assert.equal(f.state().issuedTurns.length,1);
 assert.equal(one.index,0);assert.equal(one.nextIndex,1);assert.ok(one.dice.player>=1&&one.dice.player<=6);
 assert.deepEqual(await f.game.start('alice'),one);
 const wrong=f.state();f.rows.set('users/alice/economy/canopyChallenge',{...wrong,versionId:'different'});
 await assert.rejects(f.game.roll('alice',q),{status:404});
 await assert.rejects(f.game.start('alice'),{status:409});
});

test('five wins carry into one coin, immutable receipt is consumed once across duplicate claims',async()=>{
 const f=rig();
 for(let n=1;n<=5;n++){
  const start=await f.game.start('alice');
  await assert.rejects(f.game.claim('alice',{sessionId:start.sessionId}),{status:404});
  const result=await play(f,start);
  assert.equal(result.winner,'player');assert.equal(result.points,WIN_POINTS);assert.equal(result.playerPosition,100);
  assert.equal(result.dice.computer,null);
  assert.deepEqual(await f.game.start('alice'),result,'Recover terminal win before claim');
  const stored=f.run(start.sessionId);
  assert.deepEqual(stored.verification,{gameId:GAME_ID,versionId:VERSION_ID,verifierId:VERIFIER_ID,
   sessionId:start.sessionId,at:f.clock(),points:WIN_POINTS});
  assert.equal(Object.hasOwn(stored,'seed'),false);
  const input={sessionId:start.sessionId};
  await assert.rejects(f.game.claim('bob',input),{status:404});
  await assert.rejects(f.game.claim('alice',{...input,points:500}),{status:400});
  const results=await Promise.all([f.game.claim('alice',input),f.game.claim('alice',input)]);
  assert.equal(results.filter(x=>x.alreadyClaimed).length,1);
  assert.ok(results.every(x=>x.pendingPoints===(n*100)%500));
  assert.equal(f.rows.get('users/alice').coins,n===5?1:0);
 }
 assert.equal([...f.rows.keys()].filter(k=>k.startsWith('users/alice/ledger/')).length,1);
});

test('computer win is playable but creates no verified points; forged or unrelated grants are rejected',async()=>{
 const f=rig('computer'),s=await f.game.start('alice');
 const result=await play(f,s);assert.equal(result.winner,'computer');assert.equal(result.points,0);
 assert.equal(f.run(s.sessionId),undefined);
 await assert.rejects(f.game.claim('alice',{sessionId:s.sessionId}),{status:404});
 f.rows.set('users/alice/verifiedPointRuns/'+s.sessionId,{uid:'alice',sessionId:s.sessionId,gameId:'a-user-template',verification:{points:9999}});
 await assert.rejects(f.game.claim('alice',{sessionId:s.sessionId}),{status:404});
 assert.equal(f.rows.get('users/alice').coins,0);assert.equal(f.bank(),0);
});

test('daily bounds, expiry and disabled accounts fail closed',async()=>{
 const f=rig();
 for(let n=0;n<STARTS_PER_DAY;n++){
  const a=await f.game.start('alice');
  assert.equal(f.state().starts,n+1);
  f.advance(a.expiresAt-a.startedAt);
  await assert.rejects(f.game.roll('alice',{sessionId:a.sessionId,index:0}),{status:409});
 }
 await assert.rejects(f.game.start('alice'),e=>e.status===429&&e.retryAfter>0);
 f.advance(Day);
 const a=await f.game.start('alice');assert.equal(f.state().starts,1);
 f.rows.set('users/alice',{...makeAccount('alice'),accountStatus:'disabled'});
 await assert.rejects(f.game.start('alice'),{status:404});
 await assert.rejects(f.game.roll('alice',{sessionId:a.sessionId,index:0}),{status:404});
});

test('a failed terminal-write transaction leaves the same final roll retryable, no partial award',async()=>{
 const f=rig(),s=await f.game.start('alice');
 let failOnce=true,retries=0;
 const result=await play(f,s,async request=>{
  const prior=f.state();
  if(replayCanopy(prior,request.index+1).winner==='player'&&failOnce){
   failOnce=false;retries++;f.failNextCreate();
   await assert.rejects(f.game.roll('alice',request),/test transaction interruption/);
   assert.equal(f.run(s.sessionId),undefined);
   assert.equal(f.state().issuedTurns.length,request.index);
  }
  return f.game.roll('alice',request);
 });
 assert.equal(retries,1);assert.equal(result.points,100);
 const duplicate=await f.game.roll('alice',{sessionId:s.sessionId,index:result.index});
 assert.deepEqual(duplicate,result);
 assert.equal((await f.game.claim('alice',{sessionId:s.sessionId})).pendingPoints,100);
});
