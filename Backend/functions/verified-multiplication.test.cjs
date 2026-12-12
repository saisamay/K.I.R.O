'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const math=require('../../Games/assets/engines/multiplication-master/rules.js');
const {createMathReplay}=require('./verified-multiplication.cjs');
const replay=createMathReplay(math);
test('replays issued questions and derives combo points from accepted choices only',()=>{
 const c={seed:0,difficulty:'medium'};
 const q=math.generateSet(c.difficulty,10,c.seed),correct=q.map(x=>x.answer);
 const v=replay(c,correct);
 assert.deepEqual(v,{ok:true,points:correct.reduce((n,_,i)=>n+math.scoreFor(c.difficulty,i+1,Math.floor(i/5)),0),correct:10});
 const mixed=correct.slice();mixed[5]=q[5].options.find(n=>n!==q[5].answer);
 const m=replay(c,mixed);
 assert.equal(m.correct,9);assert.ok(m.points<v.points);
 mixed[5]=99999;assert.equal(replay(c,mixed).ok,false);
 assert.equal(replay(c,correct.slice(0,-1)).ok,false);
 assert.equal(replay(c,[...correct,50]).ok,false);
 assert.equal(replay({...c,seed:-1},correct).ok,false);
});

test('verified question generation never draws from ambient randomness',()=>{
 const saved=Math.random;
 try {
  Math.random=()=>{throw Error('A verified round must use only the issued seed');};
  for(const seed of [0,1,10,12345,0xffffffff]){
   const c={seed,difficulty:'medium'};
   const first=math.generateSet(c.difficulty,10,c.seed);
   assert.equal(first.length,10);
   assert.deepEqual(math.generateSet(c.difficulty,10,c.seed),first);
   assert.equal(replay(c,first.map(q=>q.answer)).correct,10);
  }
 }finally{Math.random=saved;}
});
