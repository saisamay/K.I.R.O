'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {RULES,HZ,MAX_TICKS,MAX_JUMPS,MAX_SESSION_MS,DinoProofError,createDinoSimulation,replayDino,issueDinoChallenge,validateDinoProof}=require('./dino-proof.cjs');
const NOW=1750000000000;
const registration=Object.freeze({gameId:'dino-run',versionId:'dino-v1',sourceHash:'a'.repeat(64),verifierId:RULES});
const recordOptions={clock:()=>NOW,newId:()=> 'run_a',newSeed:()=>0};
const good={endTick:358,jumps:[205]};
const check=(payload=good,overrides={})=>{
 const {record}=issueDinoChallenge('user_a',registration,recordOptions);
 return validateDinoProof(overrides.uid??'user_a',overrides.sessionId??'run_a',overrides.registration??registration,
  {...record,...overrides.record},payload,{clock:()=>overrides.now??NOW+6000});
};
const invalid=fn=>assert.throws(fn,DinoProofError);

test('golden seeded replay reproduces travel, orb credit and collision exactly',()=>{
 assert.deepEqual(replayDino(0,good),{endTick:358,score:266,orbs:1,finish:'collision'});
 assert.deepEqual(replayDino(0,{endTick:358,jumps:[]}),{endTick:358,score:241,orbs:0,finish:'collision'});
 assert.deepEqual(replayDino(1,{endTick:282,jumps:[205]}),{endTick:282,score:186,orbs:0,finish:'collision'});
 assert.deepEqual(replayDino(1,{endTick:220,jumps:[]}),{endTick:220,score:142,orbs:0,finish:'collision'});
 const sim=createDinoSimulation(0);
 let result;
 for(let i=1;i<=358;i++)result=sim.step(i===205);
 assert.equal(result.travel,725187679);
 assert.equal(result.score,266);
 invalid(()=>sim.step());
});
test('strict, bounded evidence rejects forgery, order, extra action and incomplete runs',()=>{
 const cases=[
  {...good,score:9999999},{...good,seed:0},{...good,versionId:'dino-v1'},
  {endTick:358,jumps:[205,205]},{endTick:358,jumps:[205,180]},
  {endTick:358,jumps:[205,206]}, // double-jump in flight
  {endTick:358,jumps:[359]},{endTick:358,jumps:[205.5]},
  {endTick:358,jumps:new Array(MAX_JUMPS+1).fill(1)},{endTick:358,jumps:new Array(1)},
  {endTick:MAX_TICKS+1,jumps:[]},{endTick:357,jumps:[205]}, // stops before collision
  {endTick:359,jumps:[205]}, // appends action after collision
  {endTick:220,jumps:null},{endTick:-1,jumps:[]},null
 ];
 for(const payload of cases)invalid(()=>replayDino(0,payload));
});
test('issued identity, version, source and rules are server-bound',()=>{
 const {record,publicChallenge}=issueDinoChallenge('user_a',registration,recordOptions);
 assert.equal(publicChallenge.expiresAt,NOW+MAX_SESSION_MS);
 assert.equal(publicChallenge.tickRate,HZ);
 assert.ok(!Object.hasOwn(publicChallenge,'uid'));
 assert.ok(!Object.hasOwn(publicChallenge,'issuedAt'));
 assert.equal(record.seed,0);
 const result=check();
 assert.equal(result.score,266);
 assert.equal(result.sessionId,'run_a');
 assert.match(result.evidenceHash,/^[a-f0-9]{64}$/);
 assert.equal(check().evidenceHash,result.evidenceHash);
 assert.notEqual(check({endTick:358,jumps:[]}).evidenceHash,result.evidenceHash);
 invalid(()=>check(good,{uid:'not_the_owner'}));
 invalid(()=>check(good,{sessionId:'wrong_run'}));
 invalid(()=>check(good,{registration:{...registration,gameId:'clone'}}));
 invalid(()=>check(good,{registration:{...registration,versionId:'dino-v2'}}));
 invalid(()=>check(good,{registration:{...registration,sourceHash:'b'.repeat(64)}}));
 invalid(()=>check(good,{record:{verifierId:'invented'}}));
 invalid(()=>issueDinoChallenge('u',{...registration,sourceHash:''}));
});
test('expired, future, tampered and impossibly fast submissions are rejected',()=>{
 invalid(()=>check(good,{now:NOW+MAX_SESSION_MS}));
 invalid(()=>check(good,{now:NOW-1}));
 invalid(()=>check(good,{now:NOW+5966}));
 invalid(()=>check(good,{record:{expiresAt:NOW+MAX_SESSION_MS+1}}));
 assert.equal(check(good,{now:NOW+5967}).score,266);
});

test('embedded browser replay rules exactly match the trusted Node module',()=>{
 const fs=require('node:fs'), path=require('node:path');
 const text=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
 const extract=source=>source.split('// BEGIN FIXED DINO RUNTIME\n')[1].split('// END FIXED DINO RUNTIME')[0];
 assert.equal(extract(text('dino-fixed-runtime.cjs')),extract(text('../../AI-Game-Builder/assets/templates/dino-run.html')));
});
test('transactional issue and verify produce one wallet-compatible receipt after cooldown checks',async()=>{
 const {createDinoRewardVerifier,COOLDOWN_MS}=require('./dino-proof.cjs');
 const {createEconomy}=require('./economy.cjs');
 const rows=new Map([['users/a',{uid:'a',accountStatus:'active',onboardingComplete:true,coins:0}],
  ['users/b',{uid:'b',accountStatus:'active',onboardingComplete:true,coins:0}]]);
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 let tail=Promise.resolve();
 const db={collection,runTransaction(action){
  const task=tail.then(async()=>{
   const pending=new Map();
   const result=await action({
    async get(ref){assert.equal(pending.size,0,'read-before-write ordering');return {data:()=>structuredClone(rows.get(ref.key))};},
    create(ref,value){assert.ok(!rows.has(ref.key));pending.set(ref.key,structuredClone(value));},
    set(ref,value,{merge}={}){pending.set(ref.key,structuredClone(merge?{...rows.get(ref.key),...value}:value));}
   });
   for(const [key,value] of pending)rows.set(key,value);
   return result;
  });
  tail=task.catch(()=>{});
  return task;
 }};
 let now=NOW,count=0;
 const clock=()=>now;
 const trust={...registration,gameId:'dino-run-starter',versionId:'v1',trustedFirstParty:true};
 const adapter=createDinoRewardVerifier(db,trust,{clock,newSeed:()=>0,newId:()=> 'round-'+ ++count});
 const wallet=createEconomy(db,clock);
 const [first,repeat]=await Promise.all([adapter.issue('a'),adapter.issue('a')]);
 assert.deepEqual(first,repeat);
 const sid=first.sessionId;
 await assert.rejects(adapter.verify('b',sid,good),{status:404});
 await assert.rejects(adapter.verify('a',sid,{...good,points:10000}),{status:400});
 await assert.rejects(adapter.verify('a',sid,good),{status:409});
 await assert.rejects(wallet.settleVerifiedPoints('a',sid),{status:409});
 now+=6000;
 const [pass,retry]=await Promise.all([adapter.verify('a',sid,good),adapter.verify('a',sid,good)]);
 assert.deepEqual(pass,{sessionId:sid,points:266,alreadyVerified:false});
 assert.deepEqual(retry,{...pass,alreadyVerified:true});
 await assert.rejects(adapter.verify('a',sid,{endTick:358,jumps:[]}),{status:409});
 const [settled,again]=await Promise.all([wallet.settleVerifiedPoints('a',sid),wallet.settleVerifiedPoints('a',sid)]);
 assert.equal(settled.points,266);
 assert.equal(settled.alreadyClaimed,false);
 assert.equal(again.alreadyClaimed,true);
 assert.equal(again.coins,settled.coins);
 await assert.rejects(adapter.issue('a'),{status:429});
 now+=COOLDOWN_MS;
 assert.notEqual((await adapter.issue('a')).sessionId,sid);
 assert.deepEqual(await adapter.verify('a',sid,good),retry);
});
