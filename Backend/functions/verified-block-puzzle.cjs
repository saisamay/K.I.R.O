'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {seededTiles}=require('./verified-2048.cjs');
const GAME='block-puzzle',VERIFIER='block-puzzle-v1',POLICY='verified-points-v1';
const MAX_ACTIONS=360,MAX_POINTS=1_000_000,WINDOW_MS=30*60_000,DAY_MS=86400000,MAX_STARTS_PER_DAY=12,MIN_MS_PER_ACTION=85;
const isId=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const validSeed=x=>Number.isInteger(x)&&x>=0&&x<4294967296;
const epoch=x=>Number.isSafeInteger(x)&&x>=0;
const active=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;
const readyGame=g=>g?.status==='approved'&&g.source==='builtin'&&isId(g.activeVersionId);
const readyVersion=(v,id)=>v?.gameId===GAME&&String(v.versionNumber)===id&&v.runtimeEntry==='bundled-v2:'+GAME&&
 v.config?.engine==='v2'&&v.config.gameId===GAME;
const retryAfter=ms=>{
 try{deny('Daily Block Puzzle challenge limit reached',429);}catch(error){error.retryAfter=Math.max(1,Math.ceil(ms/1000));throw error;}
};
function snapshotActions(actions){
 if(!Array.isArray(actions)||!actions.length||actions.length>MAX_ACTIONS)deny('Invalid Block Puzzle actions');
 return Array.from(actions,a=>{
  if(!Array.isArray(a)||a.length!==3||!Number.isInteger(a[0])||a[0]<0||a[0]>2||
    !Number.isInteger(a[1])||a[1]<0||a[1]>7||!Number.isInteger(a[2])||a[2]<0||a[2]>7)deny('Invalid Block Puzzle placement');
  return [a[0],a[1],a[2]];
 });
}
function replay(rules,seed,actions){
 const random=seededTiles(seed);
 let board=rules.empty(),tray=rules.newTray(random),combo=0,totalLines=0,score=0,level=1;
 let blocked=false;
 for(const [slot,row,col] of actions){
  if(blocked)deny('Block Puzzle round already completed',409);
  const shape=tray[slot];
  if(!shape)deny('Block Puzzle tray slot already used',409);
  const placed=rules.place(board,shape,row,col,rules.colorFor(slot,totalLines));
  if(!placed.ok)deny('Block Puzzle piece does not fit',409);
  board=placed.board;
  ({combo,totalLines,score,level}=rules.scorePlacement({combo,totalLines,score,level},placed));
  tray[slot]=null;
  // The engine refills only after all three placements; this resets combo.
  if(tray.every(shape=>!shape)){tray=rules.newTray(random);combo=0;}
  blocked=!rules.hasAnyMove(board,tray.filter(Boolean));
 }
 if(!blocked&&actions.length!==MAX_ACTIONS)deny('Block Puzzle round is not complete',409);
 if(!Number.isSafeInteger(score)||score<0||score>MAX_POINTS)deny('Invalid Block Puzzle score',409);
 return {points:score,level,lines:totalLines,moves:actions.length,reason:blocked?'no-fit':'move-limit'};
}
function replayBlockPuzzle(rules,seed,actions){
 if(!validSeed(seed))deny('Invalid Block Puzzle seed');
 return replay(rules,seed,snapshotActions(actions));
}

// Inject only the checked-in first-party rules, never an uploaded game.
function createBlockPuzzleRewardVerifier(db,rules,{
 clock=Date.now,newSeed=()=>crypto.randomInt(4294967296),newId=()=>crypto.randomUUID()
}={}){
 if(rules?.SIZE!==8||rules.VERIFIED_MOVE_LIMIT!==MAX_ACTIONS||
  ['empty','newTray','place','hasAnyMove','colorFor','scorePlacement'].some(key=>typeof rules[key]!=='function')){
  throw new TypeError('Pinned Block Puzzle rules required');
 }
 const user=uid=>db.collection('users').doc(uid);
 const run=(uid,id)=>user(uid).collection('verifiedPointRuns').doc(id);
 const current=uid=>user(uid).collection('rewardChallenges').doc(GAME);
 const game=db.collection('games').doc(GAME),version=id=>game.collection('versions').doc(id);
 const read=async(tx,ref)=>(await tx.get(ref)).data();
 const validRun=(p,uid,id)=>p?.uid===uid&&p.sessionId===id&&p.gameId===GAME&&p.policy===POLICY&&p.verifierId===VERIFIER&&
  isId(p.versionId)&&validSeed(p.seed)&&epoch(p.issuedAt)&&epoch(p.expiresAt)&&p.expiresAt===p.issuedAt+WINDOW_MS;
 const publicRound=p=>({sessionId:p.sessionId,seed:p.seed,versionId:p.versionId,difficulty:'normal',level:1,
  expiresAt:p.expiresAt,maxActions:MAX_ACTIONS});

 async function issue(uid){
  if(!isId(uid))deny('Block Puzzle challenge unavailable',404);
  const now=clock();
  if(!epoch(now)||!epoch(now+WINDOW_MS))throw new TypeError('Invalid challenge clock');
  return db.runTransaction(async tx=>{
   const [u,g,c]=await Promise.all([read(tx,user(uid)),read(tx,game),read(tx,current(uid))]);
   if(!active(u)||!readyGame(g))deny('Block Puzzle challenge unavailable',404);
   const [v,p]=await Promise.all([read(tx,version(g.activeVersionId)),isId(c?.sessionId)?read(tx,run(uid,c.sessionId)):undefined]);
   if(!readyVersion(v,g.activeVersionId))deny('Block Puzzle challenge unavailable',404);
   if(validRun(p,uid,c?.sessionId)&&!p.verification&&p.versionId===g.activeVersionId&&now>=p.issuedAt&&now<p.expiresAt)return publicRound(p);
   const today=Math.floor(now/DAY_MS),starts=c?.day===today?c.starts:0;
   if(!Number.isInteger(starts)||starts<0)deny('Block Puzzle challenge unavailable',409);
   if(starts>=MAX_STARTS_PER_DAY)retryAfter((today+1)*DAY_MS-now);
   const sessionId=newId(),seed=newSeed();
   if(!isId(sessionId)||!validSeed(seed))throw new TypeError('Invalid challenge generator');
   const next={uid,sessionId,seed,gameId:GAME,versionId:g.activeVersionId,verifierId:VERIFIER,policy:POLICY,
    issuedAt:now,expiresAt:now+WINDOW_MS};
   tx.create(run(uid,sessionId),next);
   tx.set(current(uid),{sessionId,day:today,starts:starts+1});
   return publicRound(next);
  });
 }
 async function verify(uid,sessionId,actions){
  if(!isId(uid)||!isId(sessionId))deny('Block Puzzle challenge unavailable',404);
  const accepted=snapshotActions(actions);
  const evidenceHash=crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
  const now=clock();
  if(!epoch(now))throw new TypeError('Invalid challenge clock');
  let replaySeed,outcome;
  return db.runTransaction(async tx=>{
   const ref=run(uid,sessionId);
   const [u,p,g]=await Promise.all([read(tx,user(uid)),read(tx,ref),read(tx,game)]);
   if(!active(u)||!validRun(p,uid,sessionId))deny('Block Puzzle challenge unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==evidenceHash)deny('Block Puzzle challenge already verified with different placements',409);
    return {sessionId,points:p.verification.points,alreadyVerified:true};
   }
   if(!readyGame(g)||p.versionId!==g.activeVersionId||now>=p.expiresAt||
      now-p.issuedAt<accepted.length*MIN_MS_PER_ACTION||!readyVersion(await read(tx,version(p.versionId)),p.versionId)){
    deny('Block Puzzle challenge expired, replaced, or submitted too soon',409);
   }
   if(replaySeed!==p.seed){outcome=replay(rules,p.seed,accepted);replaySeed=p.seed;}
   tx.set(ref,{verification:{sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,at:now,evidenceHash,...outcome}},{merge:true});
   return {sessionId,points:outcome.points,alreadyVerified:false};
  });
 }
 return {issue,verify};
}
module.exports={createBlockPuzzleRewardVerifier,replayBlockPuzzle,GAME,VERIFIER,MAX_ACTIONS,WINDOW_MS,MAX_STARTS_PER_DAY,MIN_MS_PER_ACTION};
