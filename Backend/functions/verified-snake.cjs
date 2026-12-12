'use strict';

// Dormant adapter for the bundled Snake only. The parity tests run the exact
// shipped engine with the same seeded fruit and compare every logical tick.
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {seededTiles}=require('./verified-2048.cjs');
const GAME='snake',VERIFIER='snake-arcade-v1',POLICY='verified-points-v1';
const N=20, GOAL=20, MAX_TICKS=4096, MAX_TURNS=2048, WINDOW_MS=30*60_000;
const BASE=Object.freeze({easy:175,normal:140,hard:105});
const DIRS=Object.freeze({u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]});
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const validSeed=x=>Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
const validMode=x=>typeof x==='string'&&Object.hasOwn(BASE,x);
const active=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;
const readyGame=g=>g?.status==='approved'&&g.source==='builtin'&&validId(g.activeVersionId);

function snapshot(proof){
 if(!proof||Object.getPrototypeOf(proof)!==Object.prototype||Object.keys(proof).length!==2||
    !Object.hasOwn(proof,'ticks')||!Object.hasOwn(proof,'turns')||
    !Number.isSafeInteger(proof.ticks)||proof.ticks<1||proof.ticks>MAX_TICKS||
    !Array.isArray(proof.turns)||proof.turns.length>Math.min(proof.ticks,MAX_TURNS))deny('Invalid Snake evidence');
 let last=0;
 const turns=Array.from(proof.turns,turn=>{
  if(!Array.isArray(turn)||turn.length!==2||!Number.isSafeInteger(turn[0])||turn[0]<=last||
     turn[0]>proof.ticks||typeof turn[1]!=='string'||!Object.hasOwn(DIRS,turn[1]))deny('Invalid Snake turn');
  last=turn[0];return [last,turn[1]];
 });
 return {ticks:proof.ticks,turns};
}

function initial(seed){
 if(!validSeed(seed))deny('Invalid Snake seed');
 return {body:[{x:9,y:10},{x:8,y:10},{x:7,y:10}], food:null, points:0,eaten:0,level:1,
  direction:[1,0],random:seededTiles(seed),outcome:null};
}
function placeFood(s){
 const occupied=(x,y)=>s.body.some(part=>part.x===x&&part.y===y);
 for(let attempts=0;attempts<600;attempts++){
  const x=Math.floor(s.random()*N),y=Math.floor(s.random()*N);
  if(!occupied(x,y)){s.food={x,y};return;}
 }
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  if(!occupied(x,y)){s.food={x,y};return;}
 }
}
function step(s,turn){
 if(s.outcome)deny('Snake run already finished',409);
 if(turn){
  const [x,y]=DIRS[turn], [oldX,oldY]=s.direction;
  // A consumed turn must be perpendicular; the practice engine ignores
  // redundant directions and cannot reverse into its own neck.
  if(x*oldX+y*oldY!==0)deny('Illegal Snake turn',409);
  s.direction=[x,y];
 }
 const x=s.body[0].x+s.direction[0],y=s.body[0].y+s.direction[1];
 if(x<0||x>=N||y<0||y>=N){s.outcome='wall';return;}
 if(s.body.some((part,i)=>i<s.body.length-1&&part.x===x&&part.y===y)){s.outcome='tail';return;}
 s.body.unshift({x,y});
 if(x!==s.food.x||y!==s.food.y){s.body.pop();return;}
 s.eaten++;
 s.points+=10+s.level*2;
 if(s.eaten>=GOAL){s.outcome='goal';return;}
 if(s.eaten%5===0)s.level++;
 placeFood(s);
}
function replay(seed,difficulty,proof){
 const s=initial(seed);placeFood(s);
 let turnIndex=0,tenths=0;
 for(let tick=1;tick<=proof.ticks;tick++){
  // Integer tenths of ms prevent timer rounding drifting across runtimes.
  tenths+=Math.max(620,BASE[difficulty]*10-(s.level-1)*120-s.eaten*16);
  const next=proof.turns[turnIndex];
  step(s,next?.[0]===tick?proof.turns[turnIndex++][1]:null);
 }
 if(!s.outcome)deny('Snake run is not complete',409);
 return {points:s.points,fruit:s.eaten,level:s.level,outcome:s.outcome,minElapsedMs:Math.ceil(tenths/10)};
}
function replaySnake(seed,difficulty,proof){
 if(!validMode(difficulty))deny('Invalid Snake difficulty');
 return replay(seed,difficulty,snapshot(proof));
}

function createSnakeVerifier(db,{clock=Date.now,newSeed=()=>crypto.randomInt(4294967296),newId=()=>crypto.randomUUID()}={}){
 const owner=uid=>db.collection('users').doc(uid);
 const run=(uid,id)=>owner(uid).collection('verifiedPointRuns').doc(id);
 const current=uid=>owner(uid).collection('rewardChallenges').doc(GAME);
 const game=db.collection('games').doc(GAME);
 const read=async(t,ref)=>(await t.get(ref)).data();
 const publicFields=p=>({sessionId:p.sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,seed:p.seed,difficulty:p.difficulty,
  expiresAt:p.expiresAt,maxTicks:MAX_TICKS,maxTurns:MAX_TURNS});
 const validRun=(p,uid,id)=>p?.uid===uid&&p.sessionId===id&&p.gameId===GAME&&p.verifierId===VERIFIER&&p.policy===POLICY&&
  validId(p.versionId)&&validSeed(p.seed)&&validMode(p.difficulty)&&Number.isSafeInteger(p.issuedAt)&&p.expiresAt===p.issuedAt+WINDOW_MS;
 async function issue(uid,difficulty){
  if(!validId(uid))deny('Snake challenge unavailable',404);
  if(!validMode(difficulty))deny('Invalid Snake difficulty');
  const now=clock();
  return db.runTransaction(async t=>{
   const [u,g,c]=await Promise.all([read(t,owner(uid)),read(t,game),read(t,current(uid))]);
   if(!active(u)||!readyGame(g))deny('Snake challenge unavailable',404);
   if(validId(c?.sessionId)){
    const p=await read(t,run(uid,c.sessionId));
    if(validRun(p,uid,c.sessionId)&&!p.verification&&p.versionId===g.activeVersionId&&p.expiresAt>now)return publicFields(p);
   }
   const id=newId(),seed=newSeed();
   if(!validId(id)||!validSeed(seed))throw Error('Invalid generated Snake challenge');
   const p={uid,sessionId:id,seed,difficulty,gameId:GAME,versionId:g.activeVersionId,verifierId:VERIFIER,
    policy:POLICY,issuedAt:now,expiresAt:now+WINDOW_MS};
   t.create(run(uid,id),p);t.set(current(uid),{sessionId:id},{merge:true});
   return publicFields(p);
  });
 }
 async function verify(uid,sessionId,proof){
  if(!validId(uid)||!validId(sessionId))deny('Snake challenge unavailable',404);
  const evidence=snapshot(proof),now=clock();
  const evidenceHash=crypto.createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
  return db.runTransaction(async t=>{
   const ref=run(uid,sessionId);
   const [p,u,g]=await Promise.all([read(t,ref),read(t,owner(uid)),read(t,game)]);
   if(!active(u)||!validRun(p,uid,sessionId))deny('Snake challenge unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==evidenceHash)deny('Snake challenge already has different evidence',409);
    return {sessionId,points:p.verification.points,alreadyVerified:true};
   }
   if(!readyGame(g)||p.versionId!==g.activeVersionId||now<p.issuedAt||now>=p.expiresAt)deny('Snake challenge expired or replaced',409);
   const result=replay(p.seed,p.difficulty,evidence);
   if(now-p.issuedAt<result.minElapsedMs)deny('Snake challenge finished too quickly',409);
   t.set(ref,{verification:{...result,at:now,sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,evidenceHash}},{merge:true});
   return {sessionId,points:result.points,alreadyVerified:false};
  });
 }
 return {issue,verify};
}
module.exports={createSnakeVerifier,replaySnake,MAX_TICKS,MAX_TURNS,WINDOW_MS};
