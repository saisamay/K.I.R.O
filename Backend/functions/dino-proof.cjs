'use strict';

// Dormant first-party adapter. Dispatch only for an authenticated account and
// an approved registration matching the reviewed Dino binary, never an HTML
// copy, matching title, user-selected version, or sandbox play result.
const {createHash, randomInt, randomUUID}=require('node:crypto');
const {HZ,MAX_TICKS,createDinoSimulation:createFixedDinoSimulation}=require('./dino-fixed-runtime.cjs');
const RULES='dino-fixed-v1';
const MAX_JUMPS=120;
const MAX_SESSION_MS=12*60*1000;
const id=s=>typeof s==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(s);
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const utc=n=>Number.isSafeInteger(n)&&n>=0;
const isSeed=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;

class DinoProofError extends Error {
 constructor(){super('Dino Run proof is invalid or unavailable');this.name='DinoProofError';}
}
function invalid(){throw new DinoProofError();}

function createDinoSimulation(seed){
 try {
  const sim=createFixedDinoSimulation(seed);
  return {...sim,step(jump){try{return sim.step(jump)}catch(error){if(error instanceof RangeError)invalid();throw error}}};
 } catch(error){if(error instanceof RangeError)invalid();throw error}
}

// Strict evidence shape: no client score, identity, seed, timestamp or version.
// Claimed end must exactly match an authoritative collision or the run cap.
function inspectEvidence(payload){
 if(!payload||Object.getPrototypeOf(payload)!==Object.prototype||
    Object.keys(payload).length!==2||!Object.hasOwn(payload,'endTick')||!Object.hasOwn(payload,'jumps'))invalid();
 const {endTick,jumps}=payload;
 if(!Number.isInteger(endTick)||endTick<1||endTick>MAX_TICKS||!Array.isArray(jumps)||jumps.length>MAX_JUMPS)invalid();
 let last=0;
 const accepted=[];
 for(let i=0;i<jumps.length;i++){
  if(!Object.hasOwn(jumps,i)||!Number.isInteger(jumps[i])||jumps[i]<=last||jumps[i]>endTick)invalid();
  last=jumps[i]; accepted.push(last);
 }
 return {endTick,jumps:accepted};
}

function replayDino(seed,payload){
 const evidence=inspectEvidence(payload);
 const sim=createDinoSimulation(seed);
 let result,cursor=0;
 for(let tick=1;tick<=evidence.endTick;tick++){
  if(result?.finish)invalid();
  const jump=evidence.jumps[cursor]===tick;
  if(jump)cursor++;
  result=sim.step(jump);
 }
 if(!result.finish||cursor!==evidence.jumps.length)invalid();
 return {endTick:result.tick,score:result.score,orbs:result.orbs,finish:result.finish};
}

function checkRegistration(registration){
 if(registration?.verifierId!==RULES||!id(registration?.gameId)||
    !id(registration?.versionId)||!digest(registration?.sourceHash))invalid();
}

// Persist the private record atomically in a user-scoped store, returning only
// publicChallenge. Server owns issuance, validation and identity lookup.
function issueDinoChallenge(uid,registration,{clock=Date.now,newId=randomUUID,
 newSeed=()=>randomInt(0x100000000)}={}){
 checkRegistration(registration);
 const sessionId=newId(),seed=newSeed(),issuedAt=clock(),expiresAt=issuedAt+MAX_SESSION_MS;
 if(!id(uid)||!id(sessionId)||!isSeed(seed)||!utc(issuedAt)||!utc(expiresAt))invalid();
 const {gameId,versionId,sourceHash}=registration;
 const record={uid,sessionId,gameId,versionId,sourceHash,verifierId:RULES,seed,issuedAt,expiresAt};
 return {record,publicChallenge:{sessionId,gameId,versionId,sourceHash,verifierId:RULES,seed,expiresAt,tickRate:HZ,maxTicks:MAX_TICKS}};
}

// Use the server's issuance record retrieved by uid/sessionId and the current
// trusted registration. Replay proves deterministic score, NOT that a human
// produced the legal jumps. Live rewards require server-side eligibility,
// anti-farming, transactional single-use settlement, and trusted assets.
const proofHash=(uid,sessionId,registration,evidence)=>createHash('sha256').update(JSON.stringify(
 [RULES,uid,sessionId,registration.versionId,registration.sourceHash,evidence.endTick,evidence.jumps])).digest('hex');
function validateDinoProof(uid,sessionId,registration,record,payload,{clock=Date.now}={}){
 checkRegistration(registration);
 const now=clock(),evidence=inspectEvidence(payload);
 if(!id(uid)||!id(sessionId)||record?.uid!==uid||record?.sessionId!==sessionId||
    record?.verifierId!==RULES||record?.gameId!==registration.gameId||
    record?.versionId!==registration.versionId||record?.sourceHash!==registration.sourceHash||
    !isSeed(record?.seed)||!utc(record?.issuedAt)||!utc(record?.expiresAt)||
    record.expiresAt!==record.issuedAt+MAX_SESSION_MS||!utc(now)||now<record.issuedAt||
    now>=record.expiresAt||(now-record.issuedAt)*HZ<evidence.endTick*1000)invalid();
 const result=replayDino(record.seed,evidence);
 const evidenceHash=proofHash(uid,sessionId,registration,evidence);
 return {sessionId,gameId:record.gameId,versionId:record.versionId,sourceHash:record.sourceHash,
  verifierId:RULES,evidenceHash,...result};
}

const {deny}=require('./request.cjs');
const POLICY='verified-points-v1';
const COOLDOWN_MS=15000;
const isAccount=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;

function createDinoRewardVerifier(db, trustedRegistration, {clock=Date.now,newId=randomUUID,
  newSeed=()=>randomInt(0x100000000),authorizeCreator}={}){
 checkRegistration(trustedRegistration);
 // Arbitrary existing MOG HTML is never eligible. The creator branch requires
 // a server-owned callback to verify the canonical version in each transaction.
 const firstParty=trustedRegistration.trustedFirstParty===true&&trustedRegistration.gameId==='dino-run-starter'&&trustedRegistration.versionId==='v1';
 const creator=!firstParty&&trustedRegistration.trustedFirstParty!==true&&/^mog-[a-f0-9]{64}$/.test(trustedRegistration.gameId)&&
  digest(trustedRegistration.bindingHash)&&typeof authorizeCreator==='function';
 if(!firstParty&&!creator)throw new TypeError('Pinned first-party Dino registration required');
 const registration=Object.freeze({...trustedRegistration});
 const binding=creator?{bindingHash:registration.bindingHash}:{};
 async function checkCurrent(tx){if(creator&&await authorizeCreator(tx,registration)!==true)deny('Dino challenge unavailable',404);}
 const account=uid=>db.collection('users').doc(uid);
 const run=(uid,sid)=>account(uid).collection('verifiedPointRuns').doc(sid);
 const current=uid=>account(uid).collection('rewardChallenges').doc(registration.gameId);
 const read=async(t,ref)=>(await t.get(ref)).data();
 const validScope=(p,uid,sid)=>p?.uid===uid&&p?.sessionId===sid&&p?.policy===POLICY&&
  p?.verifierId===RULES&&p?.gameId===registration.gameId&&p?.versionId===registration.versionId&&
  p?.sourceHash===registration.sourceHash&&(!creator||p.bindingHash===registration.bindingHash)&&isSeed(p.seed)&&utc(p.issuedAt)&&utc(p.expiresAt)&&
  p.expiresAt===p.issuedAt+MAX_SESSION_MS;
 const asChallenge=p=>({...binding,sessionId:p.sessionId,gameId:p.gameId,versionId:p.versionId,sourceHash:p.sourceHash,
  verifierId:RULES,seed:p.seed,expiresAt:p.expiresAt,tickRate:HZ,maxTicks:MAX_TICKS});
 async function issue(uid){
  if(!id(uid))deny('Dino challenge unavailable',404);
  const now=clock();
  return db.runTransaction(async t=>{
   await checkCurrent(t);
   const ref=current(uid);
   const [u,c]=await Promise.all([read(t,account(uid)),read(t,ref)]);
   if(!isAccount(u))deny('Dino challenge unavailable',404);
   if(id(c?.sessionId)){
    const previous=await read(t,run(uid,c.sessionId));
    if(validScope(previous,uid,c.sessionId)&&previous.issuedAt<=now){
     if(!previous.verification&&previous.expiresAt>now)return asChallenge(previous);
     if(previous.verification?.at+COOLDOWN_MS>now)deny('Wait before starting another Dino run',429);
    }
   }
   const {record,publicChallenge}=issueDinoChallenge(uid,registration,{clock:()=>now,newSeed,newId});
   t.create(run(uid,record.sessionId),{...record,...binding,policy:POLICY});
   t.set(ref,{sessionId:record.sessionId});
   return {...publicChallenge,...binding};
  });
 }
 async function verify(uid,sessionId,payload){
  if(!id(uid)||!id(sessionId))deny('Dino challenge unavailable',404);
  let evidence;
  try { evidence=inspectEvidence(payload); } catch(error){
   if(error instanceof DinoProofError)deny('Invalid Dino replay evidence',400);
   throw error;
  }
  const now=clock();
  return db.runTransaction(async t=>{
   await checkCurrent(t);
   const ref=run(uid,sessionId);
   const [u,p,c]=await Promise.all([read(t,account(uid)),read(t,ref),read(t,current(uid))]);
   if(!isAccount(u)||!validScope(p,uid,sessionId))deny('Dino challenge unavailable',404);
   // A retry of the same verified proof stays idempotent afterward, including
   // when the next challenge was issued or the original play window ended.
   if(p.verification){
    const hash=proofHash(uid,sessionId,registration,evidence);
    if(p.verification.evidenceHash!==hash)deny('Dino challenge already verified with different jumps',409);
    return {sessionId,points:p.verification.points,alreadyVerified:true};
   }
   if(c?.sessionId!==sessionId)deny('Dino challenge replaced',409);
   let result;
   try { result=validateDinoProof(uid,sessionId,registration,p,evidence,{clock:()=>now}); }
   catch(error){if(error instanceof DinoProofError)deny('Dino run could not be verified',409);throw error;}
   t.set(ref,{verification:{sessionId,gameId:p.gameId,versionId:p.versionId,verifierId:RULES,
    at:now,points:result.score,evidenceHash:result.evidenceHash,endTick:result.endTick,
    orbs:result.orbs,finish:result.finish}},{merge:true});
   return {sessionId,points:result.score,alreadyVerified:false};
  });
 }
 return {issue,verify};
}

module.exports={RULES,HZ,MAX_TICKS,MAX_JUMPS,MAX_SESSION_MS,DinoProofError,createDinoSimulation,replayDino,issueDinoChallenge,validateDinoProof,createDinoRewardVerifier,COOLDOWN_MS};
