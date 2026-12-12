'use strict';
/*
 * Inactive server adapter. Inject the pinned Kiro 2048 rule module from
 * Games/assets/engines/2048/rules.js at build/startup, never from a request.
 * No HTTP route, raw score input, play client or wallet call lives here.
 */
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');

const GAME='2048';
const VERIFIER='2048-classic-v1';
const POLICY='verified-points-v1';
const MAX_ACTIONS=4096;
const WINDOW_MS=30*60*1000;
const DIRECTIONS=new Set(['left','right','up','down']);
const isId=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const isSeed=x=>Number.isSafeInteger(x)&&x>=0&&x<4294967296;
const isActive=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;
const readyGame=g=>g?.status==='approved'&&g.source==='builtin'&&isId(g.activeVersionId);
const digest=xs=>crypto.createHash('sha256').update(xs.join(',')).digest('hex');

// Bit-for-bit compatible with numeric KiroShared.rng in Games/assets/shared/core.js.
function seededTiles(seed){
 if(!isSeed(seed))throw new TypeError('Invalid 2048 seed');
 let a=seed>>>0;
 return ()=>{
  a=(a+0x6D2B79F5)>>>0;
  let t=a;
  t=Math.imul(t^(t>>>15),t|1);
  t^=t+Math.imul(t^(t>>>7),t|61);
  return ((t^(t>>>14))>>>0)/4294967296;
 };
}

function validateActions(actions){
 if(!Array.isArray(actions)||!actions.length||actions.length>MAX_ACTIONS)deny('Invalid 2048 actions');
 // Index iteration rejects sparse arrays as well as invalid directions.
 for(let i=0;i<actions.length;i++)if(!Object.hasOwn(actions,i)||!DIRECTIONS.has(actions[i]))deny('Invalid 2048 actions');
}

function replay2048(rules,seed,actions){
 validateActions(actions);
 const random=seededTiles(seed);
 let board=rules.newBoard(random),points=0;
 for(const direction of actions){
  if(!rules.canMove(board))deny('2048 run already completed',409);
  const result=rules.move(board,direction,random);
  // Only accepted moves belong in evidence; blocked swipes don't spend RNG.
  if(!result.moved)deny('2048 move did not change the board',409);
  board=result.board;
  points+=result.score;
 }
 if(rules.canMove(board))deny('2048 run is not complete',409);
 if(!Number.isSafeInteger(points)||points<0||points>1000000)deny('Invalid verified score',409);
 return {points,max:rules.highest(board),moves:actions.length};
}

function create2048RewardVerifier(db,rules,{clock=Date.now,newSeed=()=>crypto.randomInt(4294967296),newId=()=>crypto.randomUUID()}={}){
 if(!rules||rules.SIZE!==4||['newBoard','move','canMove','highest'].some(n=>typeof rules[n]!=='function')){
  throw new TypeError('Pinned 2048 rules required');
 }
 const owner=uid=>db.collection('users').doc(uid);
 const run=(uid,id)=>owner(uid).collection('verifiedPointRuns').doc(id);
 const current=uid=>owner(uid).collection('rewardChallenges').doc(GAME);
 const game=db.collection('games').doc(GAME);
 const read=async(t,ref)=>(await t.get(ref)).data();
 const clientRun=p=>({sessionId:p.sessionId,seed:p.seed,versionId:p.versionId,expiresAt:p.expiresAt,maxActions:MAX_ACTIONS});
 const validRun=(p,uid,id)=>p?.uid===uid&&p?.sessionId===id&&p.gameId===GAME&&p.verifierId===VERIFIER&&
   p.policy===POLICY&&isId(p.versionId)&&isSeed(p.seed)&&Number.isSafeInteger(p.issuedAt)&&
   Number.isSafeInteger(p.expiresAt)&&p.expiresAt===p.issuedAt+WINDOW_MS;

 async function issue(uid){
  if(!isId(uid))deny('2048 challenge unavailable',404);
  const now=clock();
  return db.runTransaction(async t=>{
   const [u,g,c]=await Promise.all([read(t,owner(uid)),read(t,game),read(t,current(uid))]);
   if(!isActive(u)||!readyGame(g))deny('2048 challenge unavailable',404);
   if(isId(c?.sessionId)){
    const p=await read(t,run(uid,c.sessionId));
    if(validRun(p,uid,c.sessionId)&&!p.verification&&p.expiresAt>now&&p.versionId===g.activeVersionId)return clientRun(p);
   }
   const id=newId(),seed=newSeed();
   if(!isId(id)||!isSeed(seed))throw new Error('Invalid generated 2048 challenge');
   const p={uid,sessionId:id,seed,gameId:GAME,versionId:g.activeVersionId,verifierId:VERIFIER,
    policy:POLICY,issuedAt:now,expiresAt:now+WINDOW_MS};
   t.create(run(uid,id),p);
   t.set(current(uid),{sessionId:id}, {merge:true});
   return clientRun(p);
  });
 }

 async function verify(uid,sessionId,actions){
  if(!isId(uid)||!isId(sessionId))deny('2048 challenge unavailable',404);
  validateActions(actions);
  // Snapshot input: callers cannot change the action list during transaction retries.
  const accepted=actions.slice();
  const proof=digest(accepted);
  const now=clock();
  return db.runTransaction(async t=>{
   const ref=run(uid,sessionId);
   const [u,p,g]=await Promise.all([read(t,owner(uid)),read(t,ref),read(t,game)]);
   if(!isActive(u)||!validRun(p,uid,sessionId))deny('2048 challenge unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==proof)deny('2048 challenge already verified with different moves',409);
    return {sessionId,points:p.verification.points,alreadyVerified:true};
   }
   if(!readyGame(g)||p.versionId!==g.activeVersionId||now<p.issuedAt||now>=p.expiresAt)deny('2048 challenge expired or replaced',409);
   const result=replay2048(rules,p.seed,accepted);
   t.set(ref,{verification:{sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,
    at:now,points:result.points,evidenceHash:proof,moves:result.moves,max:result.max}},{merge:true});
   return {sessionId,points:result.points,alreadyVerified:false};
  });
 }
 return {issue,verify};
}

module.exports={create2048RewardVerifier,replay2048,seededTiles,MAX_ACTIONS,WINDOW_MS};
