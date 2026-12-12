'use strict';
const {createCatalogTraceVerifier}=require('./verified-catalog-trace.cjs');
const GAME_ID='word-connect',VERIFIER_ID='word-connect-v1',MAX_ACTIONS=80;
const HINT_LIMIT={easy:3,medium:2,hard:1};
function createWordReplay(rules){
 if(!rules||typeof rules.levelFor!=='function'||typeof rules.isBonus!=='function'||typeof rules.canForm!=='function'||typeof rules.scoreFor!=='function')throw TypeError('Shipped Word Connect rules required');
 return function replay(challenge,actions){
  const {level,difficulty}=challenge;
  if(!Number.isInteger(level)||level<1||level>100||!Object.hasOwn(HINT_LIMIT,difficulty)||!Array.isArray(actions)||actions.length<1||actions.length>MAX_ACTIONS)return {ok:false};
  const puzzle=rules.levelFor(level,difficulty),found=new Set(),bonus=new Set();
  let hints=0;
  for(const word of actions){
   if(found.size===puzzle.words.length)return {ok:false};
   if(word==='?'){
    if(++hints>HINT_LIMIT[difficulty])return {ok:false};
    const next=puzzle.words.filter(candidate=>!found.has(candidate)).sort((a,b)=>a.length-b.length)[0];
    found.add(next);continue;
   }
   if(typeof word!=='string'||!/^[a-z]{2,12}$/.test(word)||!rules.canForm(word,puzzle.letters)||found.has(word)||bonus.has(word))return {ok:false};
   if(puzzle.words.includes(word))found.add(word);
   else if(rules.isBonus(word,puzzle))bonus.add(word);
   else return {ok:false};
  }
  if(found.size!==puzzle.words.length)return {ok:false};
  return {ok:true,points:rules.scoreFor(found.size,bonus.size,hints,difficulty)};
 };
}
function createWordConnectVerifier(db,rules,options){
 const replay=createWordReplay(rules);
 return createCatalogTraceVerifier(db,{gameId:GAME_ID,verifierId:VERIFIER_ID,maxActions:MAX_ACTIONS,replay,
  choose:seed=>({difficulty:'medium',level:1+seed%rules.LEVELS.length})},options);
}
module.exports={createWordReplay,createWordConnectVerifier,VERIFIER_ID,MAX_ACTIONS};
