'use strict';

// Pure replay adapter. Route integration must first load a server-issued,
// account/version-bound challenge and persist a single-use wallet receipt.
// The two-player local mode is practice and never invokes this verifier.
const {createCatalogTraceVerifier}=require('./verified-catalog-trace.cjs');
const GAME_ID='tic-tac-toe', VERIFIER_ID='tic-tac-toe-v1';
const wins=Object.freeze({easy:75,medium:95,hard:125});
const bad=reason=>({ok:false,reason});
function createTicTacToeReplay(rules){
 if(!rules||typeof rules.terminal!=='function'||typeof rules.moveFor!=='function')throw TypeError('Shipped Tic Tac Toe rules required');
 return function replay(challenge,proof){
  if(challenge?.gameId!==GAME_ID||challenge.verifierId!==VERIFIER_ID||!Object.hasOwn(wins,challenge.difficulty)||
     !Number.isSafeInteger(challenge.seed)||challenge.seed<0||challenge.seed>0xffffffff)return bad('invalid_challenge');
  if(!proof||Object.getPrototypeOf(proof)!==Object.prototype||Object.keys(proof).length!==1||!Object.hasOwn(proof,'moves')||
     !Array.isArray(proof.moves)||proof.moves.length<1||proof.moves.length>5)return bad('invalid_proof');
  let seed=challenge.seed;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const board=Array(9).fill(null);
  let end=null;
  for(const move of proof.moves){
   if(end)return bad('extra_turn_after_finish');
   if(!Number.isInteger(move)||move<0||move>8||board[move]!==null)return bad('illegal_move');
   board[move]='X';end=rules.terminal(board);
   if(end)continue;
   const opponent=rules.moveFor(board,'O','X',challenge.difficulty,random);
   if(!Number.isInteger(opponent)||opponent<0||opponent>8||board[opponent]!==null)return bad('invalid_opponent_move');
   board[opponent]='O';end=rules.terminal(board);
  }
  if(!end)return bad('not_finished');
  return {ok:true,points:end.draw?40:end.player==='X'?wins[challenge.difficulty]:0,
   outcome:end.draw?'draw':end.player==='X'?'win':'loss'};
 };
}
function createTicTacToeVerifier(db,rules,options){
 const verify=createTicTacToeReplay(rules);
 return createCatalogTraceVerifier(db,{gameId:GAME_ID,verifierId:VERIFIER_ID,maxActions:5,
  choose:()=>({difficulty:'medium',level:1}),replay:(challenge,actions)=>verify(challenge,{moves:actions})},options);
}
module.exports={GAME_ID,VERIFIER_ID,createTicTacToeReplay,createTicTacToeVerifier};
