'use strict';
const {createCatalogTraceVerifier}=require('./verified-catalog-trace.cjs');
const GAME_ID='multiplication-master',VERIFIER_ID='multiplication-master-v1',MAX_ACTIONS=10;
const allowed=new Set(['easy','medium','hard','expert']);
function createMathReplay(rules){
 if(!rules||typeof rules.generateSet!=='function'||typeof rules.scoreFor!=='function')throw TypeError('Reviewed Multiplication rules required');
 return function(scoreRound,answers){
  if(!allowed.has(scoreRound?.difficulty)||!Number.isInteger(scoreRound.seed)||scoreRound.seed<0||scoreRound.seed>0xffffffff||
   !Array.isArray(answers)||answers.length!==MAX_ACTIONS)return {ok:false};
  const questions=rules.generateSet(scoreRound.difficulty,MAX_ACTIONS,scoreRound.seed);
  if(questions.length!==MAX_ACTIONS)return {ok:false};
  let correct=0,combo=0,points=0;
  for(let i=0;i<MAX_ACTIONS;i++){
   const q=questions[i],a=answers[i];
   if(!Number.isInteger(a)||!q.options.includes(a))return {ok:false};
   if(a===q.answer){points+=rules.scoreFor(scoreRound.difficulty,++combo,Math.floor(correct/5));correct++;}
   else combo=0;
  }
  return {ok:true,points,correct};
 };
}
function createMultiplicationVerifier(db,rules,options){
 return createCatalogTraceVerifier(db,{gameId:GAME_ID,verifierId:VERIFIER_ID,maxActions:MAX_ACTIONS,
  choose:()=>({difficulty:'medium',level:1}),replay:createMathReplay(rules)},options);
}
module.exports={createMathReplay,createMultiplicationVerifier};
