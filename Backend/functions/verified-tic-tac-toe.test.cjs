'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const rules=require('../../Games/assets/engines/tic-tac-toe/rules.js');
const {GAME_ID,VERIFIER_ID,createTicTacToeReplay}=require('./verified-tic-tac-toe.cjs');
const replay=createTicTacToeReplay(rules);
const round={gameId:GAME_ID,verifierId:VERIFIER_ID,difficulty:'hard',seed:37};
function find(wanted,c=round,moves=[]){
 if(moves.length){
  const got=replay(c,{moves});
  if(got.ok)return got.outcome===wanted?{got,moves}:null;
  if(got.reason!=='not_finished')return null;
 }
 if(moves.length===5)return null;
 for(let i=0;i<9;i++){
  const found=find(wanted,c,[...moves,i]);if(found)return found;
 }
 return null;
}
test('hard-mode draw earns only the actual shipped draw points',()=>{
 const {got,moves}=find('draw');
 assert.deepEqual(got,{ok:true,outcome:'draw',points:40});
 assert.deepEqual(replay(round,{moves}),got);
 const loss=find('loss');
 assert.deepEqual(loss.got,{ok:true,outcome:'loss',points:0});
 assert.equal(replay(round,{moves:[...loss.moves,8]}).reason,'extra_turn_after_finish');
 assert.equal(find('win'),null);
});
test('seeded solo wins are reproducible and do not include prior local win streaks',()=>{
 const r={...round,difficulty:'easy'};
 const {got,moves}=find('win',r);
 assert.equal(got.points,75);
 assert.deepEqual(replay(r,{moves}),got);
});
test('incomplete, unsupported and malformed rounds cannot create a result',()=>{
 assert.deepEqual(replay(round,{moves:[4]}),{ok:false,reason:'not_finished'});
 assert.deepEqual(replay(round,{moves:[0,0]}),{ok:false,reason:'illegal_move'});
 assert.equal(replay(round,{moves:[0],points:500}).reason,'invalid_proof');
 assert.equal(replay(round,{moves:[1.5]}).reason,'illegal_move');
 assert.equal(replay(round,{moves:Array(6).fill(1)}).reason,'invalid_proof');
 assert.equal(replay({...round,difficulty:'two-player'},{moves:[4]}).reason,'invalid_challenge');
 assert.equal(replay({...round,verifierId:'unreviewed'},{moves:[4]}).reason,'invalid_challenge');
});
