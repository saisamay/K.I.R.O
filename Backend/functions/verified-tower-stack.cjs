'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const GAME='tower-stack', VERIFIER='tower-stack-v1', POLICY='verified-points-v1';
const WINDOW_MS=30*60_000;
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
const active=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;
const ready=g=>g?.status==='approved'&&g.source==='builtin'&&validId(g.activeVersionId);

function checkRules(r){
 if(!r||r.TICK_MS!==10||r.MAX_TICKS!==180000||r.MAX_DROPS!==512||r.MAX_GAP!==6000||
    ['create','step','drop'].some(n=>typeof r[n]!=='function'))throw new TypeError('Pinned Tower Stack rules required');
}
function evidence(r,actions){
 if(!Array.isArray(actions)||!actions.length||actions.length>r.MAX_DROPS)deny('Invalid Tower Stack evidence');
 let elapsed=0;
 const trace=Array.from(actions,ticks=>{
  if(!Number.isSafeInteger(ticks)||ticks<1||ticks>r.MAX_GAP)deny('Invalid Tower Stack timing');
  elapsed+=ticks;
  if(elapsed>r.MAX_TICKS)deny('Tower Stack evidence exceeds the round limit');
  return ticks;
 });
 return {trace,minElapsedMs:elapsed*r.TICK_MS};
}
function replay(r,seed,proof){
 const game=r.create(seed);
 for(const ticks of proof.trace){
  if(game.ending)deny('Extra Tower Stack drop after tower toppled',409);
  for(let i=0;i<ticks;i++)r.step(game);
  r.drop(game);
 }
 if(!game.ending)deny('Tower Stack round is not finished',409);
 return {points:game.score,level:game.blocks.length,minElapsedMs:proof.minElapsedMs};
}
function replayTowerStack(rules,seed,actions){
 checkRules(rules);
 if(!validSeed(seed))deny('Invalid Tower Stack seed');
 return replay(rules,seed,evidence(rules,actions));
}

function createTowerStackVerifier(db,rules,{clock=Date.now,newSeed=()=>crypto.randomInt(4294967296),newId=()=>crypto.randomUUID()}={}){
 checkRules(rules);
 const owner=uid=>db.collection('users').doc(uid);
 const run=(uid,id)=>owner(uid).collection('verifiedPointRuns').doc(id);
 const current=uid=>owner(uid).collection('rewardChallenges').doc(GAME);
 const game=db.collection('games').doc(GAME);
 const read=async(t,ref)=>(await t.get(ref)).data();
 const publicRun=p=>({gameId:GAME,verifierId:VERIFIER,sessionId:p.sessionId,versionId:p.versionId,seed:p.seed,difficulty:'normal',expiresAt:p.expiresAt,maxActions:rules.MAX_DROPS});
 const validRun=(p,uid,id)=>p?.uid===uid&&p.sessionId===id&&p.gameId===GAME&&p.verifierId===VERIFIER&&p.policy===POLICY&&
   validId(p.versionId)&&validSeed(p.seed)&&Number.isSafeInteger(p.issuedAt)&&p.expiresAt===p.issuedAt+WINDOW_MS;
 async function issue(uid){
  if(!validId(uid))deny('Tower Stack challenge unavailable',404);
  const now=clock();
  return db.runTransaction(async t=>{
   const [u,g,c]=await Promise.all([read(t,owner(uid)),read(t,game),read(t,current(uid))]);
   if(!active(u)||!ready(g))deny('Tower Stack challenge unavailable',404);
   if(validId(c?.sessionId)){
    const p=await read(t,run(uid,c.sessionId));
    if(validRun(p,uid,c.sessionId)&&!p.verification&&p.versionId===g.activeVersionId&&p.expiresAt>now)return publicRun(p);
   }
   const id=newId(),seed=newSeed();
   if(!validId(id)||!validSeed(seed))throw Error('Invalid generated Tower Stack challenge');
   const p={uid,sessionId:id,seed,gameId:GAME,versionId:g.activeVersionId,verifierId:VERIFIER,
    policy:POLICY,issuedAt:now,expiresAt:now+WINDOW_MS};
   t.create(run(uid,id),p);t.set(current(uid),{sessionId:id},{merge:true});
   return publicRun(p);
  });
 }
 async function verify(uid,sessionId,actions){
  if(!validId(uid)||!validId(sessionId))deny('Tower Stack challenge unavailable',404);
  const proof=evidence(rules,actions),now=clock();
  const evidenceHash=crypto.createHash('sha256').update(JSON.stringify(proof.trace)).digest('hex');
  return db.runTransaction(async t=>{
   const ref=run(uid,sessionId);
   const [p,u,g]=await Promise.all([read(t,ref),read(t,owner(uid)),read(t,game)]);
   if(!active(u)||!validRun(p,uid,sessionId))deny('Tower Stack challenge unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==evidenceHash)deny('Tower Stack challenge already has different evidence',409);
    return {sessionId,points:p.verification.points,alreadyVerified:true};
   }
   if(!ready(g)||p.versionId!==g.activeVersionId||now<p.issuedAt||now>=p.expiresAt)deny('Tower Stack challenge expired or replaced',409);
   if(now-p.issuedAt<proof.minElapsedMs)deny('Tower Stack challenge finished too quickly',409);
   const result=replay(rules,p.seed,proof);
   t.set(ref,{verification:{...result,at:now,sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,evidenceHash}},{merge:true});
   return {sessionId,points:result.points,alreadyVerified:false};
  });
 }
 return {issue,verify};
}
module.exports={createTowerStackVerifier,replayTowerStack,WINDOW_MS};
