'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {RULESET,MAX_TURNS,MIN_TURN_MS,MAX_SESSION_MS,CanopyProofError,canopyTurn}=require('./canopy-proof.cjs');

const GAME_ID='canopy-climb',VERSION_ID='v1',VERIFIER_ID='canopy-v1',POLICY='verified-points-v1';
const PACE_MS=Math.max(1000,MIN_TURN_MS),STARTS_PER_DAY=12,WIN_POINTS=100;
const DAY_MS=86400000;
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const day=t=>Math.floor(t/DAY_MS);
const active=u=>u?.onboardingComplete===true&&u.accountStatus==='active';
const epoch=x=>Number.isSafeInteger(x)&&x>=0;
const ownRun=(r,uid,id)=>r?.uid===uid&&r.id===id&&r.gameId===GAME_ID&&r.versionId===VERSION_ID&&r.verifierId===VERIFIER_ID&&r.ruleset===RULESET;
const winReceipt=(p,uid,id)=>p?.uid===uid&&p.sessionId===id&&p.policy===POLICY&&p.gameId===GAME_ID&&
 p.versionId===VERSION_ID&&p.verifierId===VERIFIER_ID&&p.verification?.points===WIN_POINTS&&
 p.verification.sessionId===id&&p.verification.gameId===GAME_ID&&p.verification.versionId===VERSION_ID&&p.verification.verifierId===VERIFIER_ID;
const paceError=ms=>{
 try{deny('Wait for the next roll',429);}catch(error){error.retryAfter=Math.max(1,Math.ceil(ms/1000));throw error;}
};
function exactFields(payload,keys){
 return payload!==null&&typeof payload==='object'&&!Array.isArray(payload)&&
  Object.keys(payload).length===keys.length&&keys.every(key=>Object.hasOwn(payload,key));
}
function snapshot(run){
 const nextIndex=run.issuedTurns.length,winner=run.last?.result?.winner??null;
 const finished=Boolean(winner)||nextIndex>=MAX_TURNS;
 const r={sessionId:run.id,gameId:GAME_ID,versionId:VERSION_ID,startedAt:run.startedAt,expiresAt:run.expiresAt,
  nextIndex,playerPosition:run.last?.result?.playerPosition??0,computerPosition:run.last?.result?.computerPosition??0,
  winner,finished,points:winner==='player'?WIN_POINTS:0,
  nextRollAt:finished?null:(run.issuedTurns.at(-1)??run.startedAt)+PACE_MS};
 // Restored sessions and duplicate requests can show the last actual roll.
 if(run.last){r.index=nextIndex-1;r.dice={...run.last.dice};}
 return r;
}

function createCanopyRuntime(db,economy,{clock=Date.now,randomBytes=crypto.randomBytes,randomUUID=crypto.randomUUID}={}){
 if(typeof economy?.settleVerifiedPoints!=='function')throw TypeError('A verified points bank is required');
 const user=uid=>db.collection('users').doc(uid);
 const current=uid=>user(uid).collection('economy').doc('canopyChallenge');
 const receipt=(uid,id)=>user(uid).collection('verifiedPointRuns').doc(id);
 const row=async(tx,ref)=>(await tx.get(ref)).data();
 const now=()=>{const time=clock();if(!epoch(time)||!epoch(time+MAX_SESSION_MS))throw Error('Invalid runtime clock');return time;};

 async function start(uid){
  if(!validId(uid))deny('Canopy Climb unavailable',404);
  return db.runTransaction(async tx=>{
   const [u,prior]=await Promise.all([row(tx,user(uid)),row(tx,current(uid))]);
   if(!active(u))deny('Canopy Climb unavailable',404);
   const time=now(),today=day(time);
   if(prior&&(!ownRun(prior,uid,prior.id)||!validId(prior.id)||!Array.isArray(prior.issuedTurns)||prior.issuedTurns.length>MAX_TURNS||
    !epoch(prior.startedAt)||!epoch(prior.expiresAt)||prior.startedAt>time))deny('Canopy Climb session unavailable',409);
   if(prior){
    const previous=snapshot(prior);
    if(time<prior.expiresAt&&!previous.finished)return previous;
    if(previous.winner==='player'){
     const p=await row(tx,receipt(uid,prior.id));
     // Recover a completed win after closing the iframe or losing a claim reply.
     if(winReceipt(p,uid,prior.id)&&!p.settlement&&epoch(p.verification.at)&&
      p.verification.at<prior.expiresAt&&p.verification.at<=time&&time-p.verification.at<DAY_MS)return previous;
    }
   }
   const starts=prior?.startDay===today?prior.starts:0;
   if(!Number.isSafeInteger(starts)||starts<0)deny('Canopy Climb session unavailable',409);
   if(starts>=STARTS_PER_DAY){
    try{deny('Daily Canopy Climb run limit reached',429);}catch(error){error.retryAfter=Math.max(1,Math.ceil(((today+1)*DAY_MS-time)/1000));throw error;}
   }
   const id=randomUUID(),seed=randomBytes(32).toString('hex');
   if(!validId(id)||!/^[a-f0-9]{64}$/.test(seed)||id===prior?.id)throw Error('Unable to issue Canopy Climb session');
   const run={id,uid,gameId:GAME_ID,versionId:VERSION_ID,verifierId:VERIFIER_ID,ruleset:RULESET,seed,
    startedAt:time,expiresAt:time+MAX_SESSION_MS,startDay:today,starts:starts+1,issuedTurns:[]};
   tx.set(current(uid),run);
   return snapshot(run);
  });
 }

 async function roll(uid,input){
  if(!validId(uid))deny('Canopy Climb session unavailable',404);
  if(!exactFields(input,['sessionId','index'])||!validId(input.sessionId)||
   !Number.isInteger(input.index)||input.index<0||input.index>=MAX_TURNS)deny('Invalid Canopy Climb roll');
  const {sessionId,index}=input;
  return db.runTransaction(async tx=>{
   const [u,run]=await Promise.all([row(tx,user(uid)),row(tx,current(uid))]);
   if(!active(u)||!ownRun(run,uid,sessionId))deny('Canopy Climb session unavailable',404);
   const time=now();
   if(!epoch(run.startedAt)||!epoch(run.expiresAt)||time<run.startedAt||time>=run.expiresAt||
    !Array.isArray(run.issuedTurns)||run.issuedTurns.length>MAX_TURNS)deny('Canopy Climb session unavailable',409);
   const state=snapshot(run);
   if(run.last&&index===state.nextIndex-1)return state;
   if(state.finished||index!==state.nextIndex)deny('Unexpected Canopy Climb turn',409);
   if(time<state.nextRollAt)paceError(state.nextRollAt-time);
   const next={...run,issuedTurns:[...run.issuedTurns,time]};
   let turn;
   try{turn=canopyTurn(next,index,time);}
   catch(error){if(error instanceof CanopyProofError)deny('Canopy Climb session unavailable',409);throw error;}
   next.last={dice:turn.dice,result:turn.result};
   if(turn.result.winner==='player'){
    const verified={gameId:GAME_ID,versionId:VERSION_ID,verifierId:VERIFIER_ID,sessionId,at:time,points:WIN_POINTS};
    tx.create(receipt(uid,sessionId),{policy:POLICY,uid,sessionId,gameId:GAME_ID,versionId:VERSION_ID,
     verifierId:VERIFIER_ID,issuedAt:run.startedAt,expiresAt:run.expiresAt,verification:verified});
   }
   tx.set(current(uid),next);
   return snapshot(next);
  });
 }

 async function claim(uid,input){
  if(!validId(uid))deny('Verified Canopy Climb win unavailable',404);
  if(!exactFields(input,['sessionId'])||!validId(input.sessionId))deny('Invalid Canopy Climb claim');
  const {sessionId}=input;
  const p=(await receipt(uid,sessionId).get()).data();
  if(!winReceipt(p,uid,sessionId))deny('Verified Canopy Climb win unavailable',404);
  // Separate transaction is intentional: a retry after any network failure
  // sees the same immutable proof and the shared bank settles it exactly once.
  return economy.settleVerifiedPoints(uid,sessionId);
 }
 return {start,roll,claim};
}
module.exports={createCanopyRuntime,GAME_ID,VERSION_ID,VERIFIER_ID,PACE_MS,STARTS_PER_DAY,WIN_POINTS};
