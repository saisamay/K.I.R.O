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
