'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const rules=require('../../Games/assets/engines/word-connect/rules.js');
const {createWordConnectVerifier,createWordReplay}=require('./verified-word-connect.cjs');
const replay=createWordReplay(rules);
test('replays target, hints, bonuses and exact shipped score',()=>{
 const challenge={difficulty:'medium',level:1};
 const puzzle=rules.levelFor(challenge.level,challenge.difficulty);
 const bonus=[...rules.DICTIONARY].find(w=>rules.isBonus(w,puzzle));
 assert.ok(bonus);
 const words=['?',bonus,...puzzle.words.slice(1)];
 assert.deepEqual(replay(challenge,words),{ok:true,points:rules.scoreFor(puzzle.words.length,1,1,challenge.difficulty)});
 for(const bad of [words.slice(0,-1),['?',bonus,bonus,...puzzle.words.slice(1)],['zz',...puzzle.words],['?','?','?',...puzzle.words],words.concat('notvalid')])assert.deepEqual(replay(challenge,bad),{ok:false});
});
test('server owns the round and writes one exact idempotent receipt',async()=>{
 const owner={onboardingComplete:true,accountStatus:'active'};
 const rows=new Map([['users/one',owner],['users/two',owner],['games/word-connect',{source:'builtin',status:'approved',activeVersionId:'approved-v1'}]]);
 const doc=path=>({path,collection:name=>({doc:id=>doc(path+'/'+name+'/'+id)})});
 const db={collection:name=>({doc:id=>doc(name+'/'+id)}),runTransaction:fn=>fn({
  async get(ref){return {data:()=>rows.get(ref.path)};},
  create(ref,value){assert.ok(!rows.has(ref.path));rows.set(ref.path,value);},
  set(ref,value,{merge}={}){rows.set(ref.path,merge?{...rows.get(ref.path),...value}:value);}
 })};
 let clock=10000;
 const v=createWordConnectVerifier(db,rules,{clock:()=>clock,newId:()=> 'word-round',newSeed:()=>0});
 const ticket=await v.issue('one'),words=rules.levelFor(ticket.level,ticket.difficulty).words;
 assert.equal(ticket.level,1);
 await assert.rejects(v.verify('one',ticket.sessionId,words),{status:409});
 clock+=3000;
 await assert.rejects(v.verify('two',ticket.sessionId,words),{status:404});
 const {points}=await v.verify('one',ticket.sessionId,words);
 assert.equal(points,rules.scoreFor(words.length,0,0,ticket.difficulty));
 assert.equal((await v.verify('one',ticket.sessionId,words)).alreadyVerified,true);
 await assert.rejects(v.verify('one',ticket.sessionId,['?',...words.slice(1)]),{status:409});
 const record=rows.get('users/one/verifiedPointRuns/word-round');
 assert.equal(record.verification.points,points);
 assert.equal(record.verification.versionId,'approved-v1');
 assert.equal(rows.get('users/one').coins,undefined);
});
