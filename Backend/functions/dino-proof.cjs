'use strict';

// Dormant first-party adapter. Dispatch only for an authenticated account and
// an approved registration matching the reviewed Dino binary, never an HTML
// copy, matching title, user-selected version, or sandbox play result.
const {createHash, randomInt, randomUUID}=require('node:crypto');
const RULES='kiro:dino-run:fixed-v1';
const HZ=60;
const MAX_TICKS=90*HZ;
const MAX_JUMPS=120;
const MAX_SESSION_MS=12*60*1000;
const MILLION=1000000;
const DINO_X=220000, HIT_WINDOW=42000;
const id=s=>typeof s==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(s);
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const utc=n=>Number.isSafeInteger(n)&&n>=0;
const isSeed=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;

class DinoProofError extends Error {
 constructor(){super('Dino Run proof is invalid or unavailable');this.name='DinoProofError';}
}
function invalid(){throw new DinoProofError();}

// Mulberry32 with unsigned integer output; no time, viewport or browser state.
function randomFor(seed){
 let s=seed>>>0;
 return ()=>{
  s=(s+0x6D2B79F5)>>>0;
  let t=s;
  t=Math.imul(t^(t>>>15),t|1);
  t^=t+Math.imul(t^(t>>>7),t|61);
  return (t^(t>>>14))>>>0;
 };
}

// Replay contract: ticks are 1-indexed, jump at tick start if grounded, advance
// travel/physics, then move/check seeded props. Height is millionths of board H,
// prop position millionths of board W. Frames may interpolate, never advance
// the rules. Starter HTML currently uses its own practice-only timing.
function createDinoSimulation(seed){
 if(!isSeed(seed))invalid();
 const random=randomFor(seed);
 let tick=0,p=0,v=0,travel=0,orbs=0,nextSpawn=84,props=[],finish=null;
 const snapshot=()=>({tick,p,travel,orbs,score:Math.floor(travel/(MILLION*3))+25*orbs,finish});
 function step(jump=false){
  if(finish||typeof jump!=='boolean'||(jump&&(p!==0||v!==0)))invalid();
  tick++;
  if(jump)v=16000;
  travel+=Math.floor((110*MILLION+Math.min(125*MILLION,Math.floor(travel*33/1000)))/HZ);
  const pace=Math.floor((290000+Math.min(350000,Math.floor(travel*3/10000)))/HZ);
  if(tick===nextSpawn){
   props.push({x:1120000,orb:random()<1288490189});
   nextSpawn+=67+(random()%36);
  }
  if(p>0||v>0){v-=667;p=Math.max(0,p+v);if(!p)v=0;}
  for(const prop of props){
   prop.x-=pace;
   if(Math.abs(prop.x-DINO_X)>HIT_WINDOW)continue;
   if(prop.orb&&p>70000&&p<310000){prop.x=-MILLION;orbs++;}
   if(!prop.orb&&p<105000){finish='collision';break;}
  }
  props=props.filter(prop=>prop.x>-120000);
  if(!finish&&tick===MAX_TICKS)finish='time-limit';
  return snapshot();
 }
 return {step,snapshot};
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
 const evidenceHash=createHash('sha256').update(JSON.stringify([RULES,uid,sessionId,registration.versionId,registration.sourceHash,evidence.endTick,evidence.jumps])).digest('hex');
 return {sessionId,gameId:record.gameId,versionId:record.versionId,sourceHash:record.sourceHash,
  verifierId:RULES,evidenceHash,...result};
}

module.exports={RULES,HZ,MAX_TICKS,MAX_JUMPS,MAX_SESSION_MS,DinoProofError,createDinoSimulation,replayDino,issueDinoChallenge,validateDinoProof};
