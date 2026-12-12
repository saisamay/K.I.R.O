'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {CanopyProofError,RULESET,MAX_TURNS,MIN_TURN_MS,LADDERS,SNAKES,move,replayCanopy,canopyTurn,verifyCanopyProof}=require('./canopy-proof.cjs');
const makeSession=(seed='11')=>({id:'s',uid:'u',ruleset:RULESET,seed:seed.repeat(32),startedAt:0,expiresAt:60000,issuedTurns:[]});
function loggedRun(seed){
 const session=makeSession(seed),receipts=[];
 for(let i=0;i<MAX_TURNS;i++){
  const time=(i+1)*MIN_TURN_MS;
  session.issuedTurns.push(time);
  const turn=canopyTurn(session,i,time);
  receipts.push(turn.receipt);
  assert.deepEqual(turn.result,replayCanopy(session,i+1));
  if(turn.result.winner)return {session,proof:{sessionId:session.id,receipts},now:time,uid:session.uid};
 }
 throw Error('Test seed did not finish');
}
const rejected=fn=>assert.throws(fn,CanopyProofError);
test('rule constants agree with the exact maintained first-party template; ladders and overshoot match',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../../AI-Game-Builder/assets/templates/snakes-ladders.html'),'utf8');
 for(const [name,rules] of [['ladders',LADDERS],['snakes',SNAKES]]){
  const declared=html.match(new RegExp('const '+name+'=\\{([^}]+)\\};'));
  assert.ok(declared,name+' missing');
  const pairs=declared[1].split(',').map(pair=>pair.split(':').map(Number));
  assert.deepEqual(Object.fromEntries(pairs),rules);
 }
 assert.equal(move(0,3),18);
 assert.equal(move(12,4),7);
 assert.equal(move(97,6),97);
 assert.equal(move(99,1),100);
 rejected(()=>move(0,7));
});
test('trusted receipts reproduce authoritative first-party win and loss without trusting a supplied score',()=>{
 const win=loggedRun('11');
 assert.deepEqual(verifyCanopyProof(win),{winner:'player',turns:15,playerPosition:100,computerPosition:72});
 const final=canopyTurn(win.session,14,win.session.issuedTurns[14]);
 assert.equal(final.dice.computer,null,'A winner must end the turn before computer plays');
 const loss=loggedRun('22');
 assert.deepEqual(verifyCanopyProof(loss),{winner:'computer',turns:30,playerPosition:69,computerPosition:100});
});
test('forged, reordered, duplicated, scope-shifted or missing receipts fail closed',()=>{
 const f=loggedRun();
 const rejectReceipts=replace=>{const receipts=f.proof.receipts.slice();replace(receipts);rejected(()=>verifyCanopyProof({...f,proof:{...f.proof,receipts}}));};
 rejectReceipts(list=>{list[0]='2'.repeat(64);});
 rejectReceipts(list=>{[list[0],list[1]]=[list[1],list[0]];});
 rejectReceipts(list=>{list[1]=list[0];});
 rejectReceipts(list=>list.pop());
 rejected(()=>verifyCanopyProof({...f,uid:'different'}));
 rejected(()=>verifyCanopyProof({...f,proof:{...f.proof,sessionId:'different'}}));
 rejected(()=>verifyCanopyProof({...f,session:{...f.session,ruleset:'kiro:canopy-climb:2'}}));
 for(const key of ['score','winner','dice','seed','turns','position','issuedTurns']){
  rejected(()=>verifyCanopyProof({...f,proof:{...f.proof,[key]:500}}));
 }
});
test('bounds, incomplete runs, premature timestamps and expiry rejected',()=>{
 const f=loggedRun(),{session:s,proof:p}=f;
 rejected(()=>verifyCanopyProof({...f,proof:{...p,receipts:Array(MAX_TURNS+1).fill('1'.repeat(64))}}));
 rejected(()=>verifyCanopyProof({...f,proof:{...p,receipts:[]}}));
 rejected(()=>verifyCanopyProof({...f,session:{...s,issuedTurns:s.issuedTurns.slice(0,1)},proof:{...p,receipts:p.receipts.slice(0,1)}}));
 rejected(()=>replayCanopy(s,p.receipts.length+1));
 // An online caller may not sign or register any additional turns after the win.
 const afterFinish=[...s.issuedTurns,s.issuedTurns.at(-1)+MIN_TURN_MS];
 rejected(()=>canopyTurn({...s,issuedTurns:afterFinish},p.receipts.length,afterFinish.at(-1)));
 rejected(()=>verifyCanopyProof({...f,now:s.expiresAt}));
 rejected(()=>verifyCanopyProof({...f,now:f.now-1}));
 const issuedTurns=[...s.issuedTurns];
 issuedTurns[1]=issuedTurns[0]+MIN_TURN_MS-1;
 rejected(()=>canopyTurn({...s,issuedTurns:issuedTurns.slice(0,2)},1,issuedTurns[1]));
 rejected(()=>canopyTurn(s,p.receipts.length-1,s.issuedTurns.at(-1)+1));
 rejected(()=>verifyCanopyProof({...f,session:{...s,issuedTurns}}));
});
