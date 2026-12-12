'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {resolve}=require('node:path');
const {createVerifiedStarterService,makeProof}=require('./verified-starter-service.cjs');
const {createStarterFactory,reviewedAssets,approved}=require('./verified-starter-bootstrap.cjs');
const now=100;
const dinoId='dino-run-starter',canopyId='canopy-climb';
const expiresAt=10000;
const assets={[dinoId]:'a'.repeat(64),[canopyId]:'b'.repeat(64)};
const calls=[];
const canopy={async start(uid){calls.push(['board start',uid]);return {sessionId:'bound-round',expiresAt,nextIndex:0,playerPosition:0,computerPosition:0}},async roll(uid,b){calls.push(['roll',uid,b]);return {sessionId:b.sessionId,expiresAt,nextIndex:b.index+1,playerPosition:100,computerPosition:75,dice:{player:5,computer:null},index:b.index,finished:true,winner:'player',points:100}},async claim(uid,b){calls.push(['settle board',uid,b]);return {points:100,reward:1,pendingPoints:0}}};
const dino={async issue(uid){calls.push(['runner start',uid]);return {sessionId:'runner-round',expiresAt,seed:500,tickRate:60,maxTicks:5400}},async verify(uid,s,proof){calls.push(['replay runner',uid,s,proof]);}};
const economy={async settleVerifiedPoints(uid,s){calls.push(['settle runner',uid,s]);return {points:350,reward:0,pendingPoints:350}}};
test('the common starter service accepts only inputs and replays, not scores',async()=>{
 calls.length=0;
 const g=createVerifiedStarterService({enabled:true,assets,canopy,dino,economy,clock:()=>now});
 assert.equal(g.status().carryAcrossRounds,true);
 const c=await g.start('test-owner',{gameId:canopyId,operationId:'o1'});assert.equal(c.challenge.sourceHash,assets[canopyId]);assert.equal(c.challenge.nextIndex,0);
 const r=await g.input('test-owner',{gameId:canopyId,sessionId:c.challenge.sessionId,index:0});
 assert.equal(r.state.points,100);assert.equal(r.state.winner,'player');assert.equal(r.state.nextIndex,1);
 await assert.rejects(()=>g.finish('test-owner',{gameId:canopyId,sessionId:'bound-round',proof:{points:2000}}),{status:400});
 assert.equal((await g.finish('test-owner',{gameId:canopyId,sessionId:'bound-round',proof:{}})).result.reward,1);
 const x=await g.start('test-owner',{gameId:dinoId,operationId:'o2'});
 assert.equal(x.challenge.seed,500);assert.equal(x.challenge.sourceHash,assets[dinoId]);
 await assert.rejects(()=>g.finish('test-owner',{gameId:dinoId,sessionId:'runner-round',proof:{endTick:20,jumps:[1],score:9999}}),{status:400});
 const y=await g.finish('test-owner',{gameId:dinoId,sessionId:'runner-round',proof:{endTick:20,jumps:[1,20]}});
 assert.equal(y.result.pendingPoints,350);
 assert.deepEqual(calls.at(-2),['replay runner','test-owner','runner-round',{endTick:20,jumps:[1,20]}]);
 assert.deepEqual(calls.at(-1),['settle runner','test-owner','runner-round']);
 await assert.rejects(()=>g.start('test-owner',{gameId:'arbitrary-user-game',operationId:'o3'}),{status:404});
});
test('invalid or disabled modes fail closed and pinned asset bytes are required',async()=>{
 const disabled=createVerifiedStarterService({assets,canopy,dino,economy});
 assert.deepEqual(disabled.status().games,[]);
 await assert.rejects(()=>disabled.start('owner',{gameId:dinoId,operationId:'op'}),{status:404});
 assert.throws(()=>makeProof({endTick:40,jumps:[20,20]}),{status:400});
 assert.throws(()=>makeProof({endTick:40,jumps:[0]}),{status:400});
 assert.throws(()=>makeProof({endTick:40,jumps:[41]}),{status:400});
 const local=reviewedAssets([resolve(__dirname,'../../AI-Game-Builder/assets/templates')]);
 assert.equal(local[dinoId],approved[dinoId].sourceHash);
 assert.equal(local[canopyId],approved[canopyId].sourceHash);
 assert.deepEqual(createStarterFactory({KIRO_VERIFIED_STARTERS:'1',VERCEL_ENV:'production'})({},{}).status('owner').games,[]);
});

test('catalog pilot is off by default and only exact allowed testers can see private preview games',()=>{
 const db={collection(){return {doc(){return {}}}}};
 const config={VERCEL_ENV:'preview',KIRO_VERIFIED_STARTERS:'1',KIRO_VERIFIED_SUDOKU:'1',
  KIRO_VERIFIED_PILOT_BUILD_SHA:'a'.repeat(40),VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),
  KIRO_VERIFIED_BUILTINS:'1',KIRO_VERIFIED_STARTER_TEST_UIDS:'qa-gated'};
 const economy={settleVerifiedPoints(){}};
 const without=createStarterFactory(config)(db,economy);
 assert.equal(without.status('qa-gated').games.some(g=>g.builtin),false);
 const withOptin={...config,KIRO_VERIFIED_ALLOW_PREVIEW:'1',KIRO_CREATOR_REWARDS:'1',MOG_PUBLICATION_ENABLED:'1'};
 const pilot=createStarterFactory(withOptin)(db,economy);
 assert.ok(pilot.status('qa-gated').games.some(g=>g.builtin&&g.gameId==='sudoku'));
 assert.equal(pilot.status('qa-gated').games.filter(g=>g.builtin).length,15);
 assert.equal(pilot.pilotReady(),true);
 assert.equal(createStarterFactory({...withOptin,KIRO_CREATOR_REWARDS:'0'})(db,economy).pilotReady(),false);
 assert.deepEqual(pilot.status('not-listed').games,[]);
 assert.deepEqual(createStarterFactory({...withOptin,VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)})(db,economy).status('qa-gated').games,[]);
 assert.deepEqual(createStarterFactory({...withOptin,VERCEL_ENV:'production'})(db,economy).status('qa-gated').games,[]);
});
