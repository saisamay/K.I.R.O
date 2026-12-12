'use strict';

const {createHash}=require('node:crypto');
const {deny}=require('./request.cjs');
const isId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const valid=thisDay=>Number.isSafeInteger(thisDay)&&thisDay>=0;
const maxJumpTicks=5400;
function makeProof(raw){
 if(!raw||Object.getPrototypeOf(raw)!==Object.prototype||Object.keys(raw).length!==2||
    !Number.isSafeInteger(raw.endTick)||raw.endTick<1||raw.endTick>maxJumpTicks||
    !Array.isArray(raw.jumps)||raw.jumps.length>120||
    raw.jumps.some((x,i)=>!Number.isSafeInteger(x)||x<1||x>raw.endTick||(i>0&&x<=raw.jumps[i-1])))deny('Invalid runner actions');
 return {endTick:raw.endTick,jumps:[...raw.jumps]};
}

/**
 * The two reviewed starter engines are constructed server-side. No user game
 * can choose its own verifier, transmit score, or supply a source hash.
 * To add future creator editions, register a reviewed, immutable ruleset in
 * this service before turning on rewards; never route arbitrary generated HTML.
 */
function createVerifiedStarterService({enabled=false,canopy=null,dino=null,economy=null,assets={},builtins={},clock=Date.now}={}){
 const fixedCanopy='canopy-climb',fixedDino='dino-run-starter';
 const schemas=Object.freeze({[fixedCanopy]:'canopy-v1',[fixedDino]:'dino-fixed-v1'});
 const builtin=gameId=>Object.hasOwn(builtins,gameId)&&isHash(builtins[gameId].sourceHash)?builtins[gameId]:null;
 const on=gameId=>enabled===true&&(Boolean(builtin(gameId))||(((gameId===fixedCanopy&&!!canopy)||(gameId===fixedDino&&!!dino))&&isHash(assets[gameId])));
 const account=(uid,g)=>{if(!isId(uid))deny('Account unavailable',404);if(!on(g))deny('Verified play is unavailable for this game',404);};
 const status=()=>({games:Object.keys(schemas).filter(on).map(gameId=>({gameId,versionId:'v1',verifierId:schemas[gameId]})).concat(Object.keys(builtins).filter(on).map(gameId=>({gameId,verifierId:builtin(gameId).verifierId,builtin:true}))),pointsPerCoin:500,carryAcrossRounds:true});
 const checkSession=(p,s)=>{if(!isId(s)||!p||p.sessionId!==s)deny('Round unavailable',409);return p;};
 function view(gameId,x){
  if(!x||!isId(x.sessionId)||!valid(x.expiresAt)||x.expiresAt<=clock())deny('Round unavailable',409);
  const challenge={gameId,versionId:'v1',verifierId:schemas[gameId],sourceHash:assets[gameId],sessionId:x.sessionId,expiresAt:x.expiresAt,...(gameId===fixedCanopy&&valid(x.nextIndex)?{nextIndex:x.nextIndex}:{})};
  if(gameId===fixedDino){
   if(!Number.isSafeInteger(x.seed)||x.seed<0||x.seed>0xffffffff||x.tickRate!==60||!Number.isSafeInteger(x.maxTicks)||x.maxTicks<1||x.maxTicks>maxJumpTicks)deny('Round unavailable',409);
   return {...challenge,sourceHash:assets[gameId],seed:x.seed,tickRate:x.tickRate,maxTicks:x.maxTicks};
  }
  const narrow=n=>Number.isInteger(n)&&n>=0&&n<=100;
  if(!narrow(x.playerPosition)||!narrow(x.computerPosition)||!Number.isInteger(x.nextIndex)||x.nextIndex<0||x.nextIndex>160)deny('Round unavailable',409);
  return {...challenge,playerPosition:x.playerPosition,computerPosition:x.computerPosition,nextRollAt:valid(x.nextRollAt)?x.nextRollAt:null,winner:x.winner==='player'||x.winner==='computer'?x.winner:null,
   finished:x.finished===true,points:x.points===100?100:0,...(x.dice?{dice:x.dice,index:x.index}:{})};
 }
 async function start(uid,b){
  account(uid,b.gameId);
  const built=builtin(b.gameId);
  if(built){
   if(!isId(b.operationId))deny('Invalid operation');
   const ticket=await built.adapter.issue(uid,{operationId:b.operationId});
   if(!isId(ticket?.sessionId)||!isId(ticket.versionId)||!valid(ticket.expiresAt)||ticket.expiresAt<=clock())deny('Round unavailable',409);
   return {challenge:{...ticket,gameId:b.gameId,verifierId:built.verifierId,sourceHash:built.sourceHash}};
  }
  const raw=b.gameId===fixedCanopy?await canopy.start(uid,{operationId:b.operationId}):await dino.issue(uid,b.operationId);
  return {challenge:view(b.gameId,raw.publicChallenge||raw)};
 }
 async function input(uid,b){
  account(uid,b.gameId);
  if(b.gameId!==fixedCanopy||!isId(b.sessionId)||!Number.isInteger(b.index)||b.index<0||b.index>=160)deny('Invalid verified game action');
  const next=checkSession(await canopy.roll(uid,{sessionId:b.sessionId,index:b.index}),b.sessionId);
  return {state:view(b.gameId,next)};
 }
 async function finish(uid,b){
  account(uid,b.gameId);
  if(!isId(b.sessionId))deny('Invalid session');
  if(b.gameId===fixedCanopy){
   if(!b.proof||Object.getPrototypeOf(b.proof)!==Object.prototype||Object.keys(b.proof).length)deny('Invalid board proof');
   return {result:await canopy.claim(uid,{sessionId:b.sessionId})};
  }
  const built=builtin(b.gameId);
  if(built){
   if(!b.proof||Object.getPrototypeOf(b.proof)!==Object.prototype||Object.keys(b.proof).length!==1||
       !Object.hasOwn(b.proof,'actions')||!Array.isArray(b.proof.actions))deny('Invalid builtin game proof');
   await built.adapter.verify(uid,b.sessionId,b.proof.actions);
   return {result:await economy.settleVerifiedPoints(uid,b.sessionId)};
  }
  const proof=makeProof(b.proof);
  await dino.verify(uid,b.sessionId,proof);
  return {result:await economy.settleVerifiedPoints(uid,b.sessionId)};
 }
 async function claimBank(uid){
  if(!enabled||!economy||typeof economy.claimBankedVerifiedPoints!=='function')deny('Verified play is unavailable',404);
  if(!isId(uid))deny('Account unavailable',404);
  return {result:await economy.claimBankedVerifiedPoints(uid)};
 }
 return {status,start,input,finish,claimBank};
}
const sourceHash=text=>createHash('sha256').update(text).digest('hex');
module.exports={createVerifiedStarterService,sourceHash,makeProof};
