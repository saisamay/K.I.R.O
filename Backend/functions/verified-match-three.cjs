'use strict';

// Trusted first-party Match Three replay. No routes, frontend, or wallet calls.
// Inject only the shipped Games/assets/engines/match-three/rules.js at startup.
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {seededTiles}=require('./verified-2048.cjs');
const GAME='match-three',VERIFIER='match-three-v1',POLICY='verified-points-v1';
const MOVES=Object.freeze({easy:26,medium:22,hard:18}); // engine difficulty budgets
const MAX_ACTIONS=26,MAX_LEVEL=20,MAX_POINTS=1_000_000,MAX_DRAWS=32000;
const WINDOW_MS=30*60_000,DAY_MS=86400000,MAX_STARTS_PER_DAY=12,MIN_MS_PER_ACTION=200;
const isId=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const validSeed=x=>Number.isInteger(x)&&x>=0&&x<4294967296;
const epoch=x=>Number.isSafeInteger(x)&&x>=0;
const active=u=>u?.accountStatus==='active'&&u.onboardingComplete===true;
const validRound=(difficulty,level)=>typeof difficulty==='string'&&Object.hasOwn(MOVES,difficulty)&&Number.isInteger(level)&&level>=1&&level<=MAX_LEVEL;
const readyGame=g=>g?.status==='approved'&&g.source==='builtin'&&isId(g.activeVersionId);
const readyVersion=(v,id)=>v?.gameId===GAME&&String(v.versionNumber)===id&&
 v.runtimeEntry==='bundled-v2:'+GAME&&v.config?.engine==='v2'&&v.config.gameId===GAME;
const retryAfter=ms=>{
 try{deny('Daily Match Three challenge limit reached',429);}catch(error){error.retryAfter=Math.max(1,Math.ceil(ms/1000));throw error;}
};

function snapshotActions(actions){
 if(!Array.isArray(actions)||!actions.length||actions.length>MAX_ACTIONS)deny('Invalid Match Three actions');
 return Array.from(actions,pair=>{
  if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||!Number.isInteger(pair[1])||
     pair[0]<0||pair[1]<0||pair[0]>=64||pair[1]>=64)deny('Invalid Match Three swap');
  const [a,b]=pair;
  if(Math.abs((a>>3)-(b>>3))+Math.abs((a&7)-(b&7))!==1)deny('Match Three gems must be adjacent');
  // The physical swapping order does not alter board state, scoring, or RNG.
  return a<b?[a,b]:[b,a];
 });
}
function roundSetup(rules,difficulty,level){
 return {target:Math.round(rules.scoreFor(difficulty)*(1+(level-1)*.22)),moveLimit:MOVES[difficulty]};
}
function replay(rules,{seed,difficulty,level},actions){
 const {target,moveLimit}=roundSetup(rules,difficulty,level);
 if(actions.length>moveLimit)deny('Match Three proof exceeds the move limit');
 const stream=seededTiles(seed);
 let draws=0;
 const random=()=>{if(++draws>MAX_DRAWS)deny('Match Three board could not be verified',409);return stream();};
 function stable(board){
  return Array.isArray(board)&&board.length===64&&board.every(n=>Number.isInteger(n)&&n>=1&&n<=rules.TYPES)&&!rules.matches(board).size;
 }
 let board=rules.newBoard(random),points=0,reshuffles=0;
 if(!stable(board)||!rules.hasMove(board))deny('Match Three board could not be verified',409);
 for(const [a,b] of actions){
  if(points>=target)deny('Match Three round already completed',409);
  const s=rules.swap(board,a,b);
  if(!s.ok||!rules.matches(s.board).size)deny('Match Three swap does not create a match',409);
  const result=rules.resolve(s.board,random);
  board=result.board;points+=result.gained;
  if(!Number.isSafeInteger(points)||points<0||points>MAX_POINTS||!stable(board))deny('Match Three board could not be verified',409);
  // The deployed engine runs afterResolve, including a deterministic reshuffle
  // on dead boards, before it checks target / move-limit completion.
  if(!rules.hasMove(board)){
   board=rules.shuffle(board,random);reshuffles++;
   if(!stable(board)||!rules.hasMove(board))deny('Match Three board could not be verified',409);
  }
 }
 if(points<target&&actions.length<moveLimit)deny('Match Three round is not complete',409);
 return {points,won:points>=target,moves:actions.length,movesRemaining:moveLimit-actions.length,target,reshuffles};
}
function replayMatchThree(rules,round,actions){
 const {seed,difficulty,level}=round||{};
 if(!validSeed(seed)||!validRound(difficulty,level))deny('Invalid Match Three round');
 return replay(rules,{seed,difficulty,level},snapshotActions(actions));
}

function createMatchThreeRewardVerifier(db,rules,{
 clock=Date.now,newSeed=()=>crypto.randomInt(4294967296),newId=()=>crypto.randomUUID()
}={}){
 if(rules?.SIZE!==8||rules.TYPES!==6||
  ['newBoard','hasMove','matches','swap','resolve','shuffle','scoreFor'].some(key=>typeof rules[key]!=='function')){
  throw new TypeError('Pinned Match Three rules required');
 }
 const user=uid=>db.collection('users').doc(uid);
 const run=(uid,id)=>user(uid).collection('verifiedPointRuns').doc(id);
 const current=uid=>user(uid).collection('rewardChallenges').doc(GAME);
 const game=db.collection('games').doc(GAME);
 const version=id=>game.collection('versions').doc(id);
 const read=async(tx,ref)=>(await tx.get(ref)).data();
 const validRun=(p,uid,id)=>p?.uid===uid&&p?.sessionId===id&&p.gameId===GAME&&p.policy===POLICY&&
  p.verifierId===VERIFIER&&isId(p.versionId)&&validSeed(p.seed)&&validRound(p.difficulty,p.level)&&
  epoch(p.issuedAt)&&epoch(p.expiresAt)&&p.expiresAt===p.issuedAt+WINDOW_MS;
 const publicRound=p=>({sessionId:p.sessionId,seed:p.seed,versionId:p.versionId,difficulty:p.difficulty,level:p.level,
  expiresAt:p.expiresAt,...roundSetup(rules,p.difficulty,p.level)});

 // Round options are chosen by the trusted integration. Never accept a seed,
 // board, score, clock or unreviewed rules from the client.
 async function issue(uid,{difficulty='medium',level=1}={}){
  if(!isId(uid))deny('Match Three challenge unavailable',404);
  if(!validRound(difficulty,level))deny('Invalid Match Three round');
  const now=clock();
  if(!epoch(now)||!epoch(now+WINDOW_MS))throw new TypeError('Invalid challenge clock');
  return db.runTransaction(async tx=>{
   const [u,g,c]=await Promise.all([read(tx,user(uid)),read(tx,game),read(tx,current(uid))]);
   if(!active(u)||!readyGame(g))deny('Match Three challenge unavailable',404);
   const [v,p]=await Promise.all([read(tx,version(g.activeVersionId)),isId(c?.sessionId)?read(tx,run(uid,c.sessionId)):undefined]);
   if(!readyVersion(v,g.activeVersionId))deny('Match Three challenge unavailable',404);
   if(validRun(p,uid,c?.sessionId)&&!p.verification&&p.versionId===g.activeVersionId&&now>=p.issuedAt&&now<p.expiresAt){
    if(p.difficulty!==difficulty||p.level!==level)deny('An active Match Three round already exists',409);
    return publicRound(p);
   }
   const today=Math.floor(now/DAY_MS),starts=c?.day===today?c.starts:0;
   if(!Number.isInteger(starts)||starts<0)deny('Match Three challenge unavailable',409);
   if(starts>=MAX_STARTS_PER_DAY)retryAfter((today+1)*DAY_MS-now);
   const sessionId=newId(),seed=newSeed();
   if(!isId(sessionId)||!validSeed(seed))throw new TypeError('Invalid challenge generator');
   const next={uid,sessionId,gameId:GAME,versionId:g.activeVersionId,verifierId:VERIFIER,policy:POLICY,
    seed,difficulty,level,issuedAt:now,expiresAt:now+WINDOW_MS};
   tx.create(run(uid,sessionId),next);
   tx.set(current(uid),{sessionId,day:today,starts:starts+1});
   return publicRound(next);
  });
 }

 async function verify(uid,sessionId,actions){
  if(!isId(uid)||!isId(sessionId))deny('Match Three challenge unavailable',404);
  const accepted=snapshotActions(actions);
  const evidenceHash=crypto.createHash('sha256').update(JSON.stringify(accepted)).digest('hex');
  const now=clock();
  if(!epoch(now))throw new TypeError('Invalid challenge clock');
  let replayKey,outcome;
  return db.runTransaction(async tx=>{
   const ref=run(uid,sessionId);
   const [u,p,g]=await Promise.all([read(tx,user(uid)),read(tx,ref),read(tx,game)]);
   if(!active(u)||!validRun(p,uid,sessionId))deny('Match Three challenge unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==evidenceHash)deny('Match Three challenge already verified with different swaps',409);
    return {sessionId,points:p.verification.points,won:p.verification.won,alreadyVerified:true};
   }
   if(!readyGame(g)||p.versionId!==g.activeVersionId||now>=p.expiresAt||
      now-p.issuedAt<accepted.length*MIN_MS_PER_ACTION||!readyVersion(await read(tx,version(p.versionId)),p.versionId)){
    deny('Match Three challenge expired, replaced, or submitted too soon',409);
   }
   const key=JSON.stringify([p.seed,p.difficulty,p.level]);
   if(key!==replayKey){outcome=replay(rules,p,accepted);replayKey=key;}
   tx.set(ref,{verification:{sessionId,gameId:GAME,versionId:p.versionId,verifierId:VERIFIER,at:now,evidenceHash,...outcome}},{merge:true});
   return {sessionId,points:outcome.points,won:outcome.won,alreadyVerified:false};
  });
 }
 return {issue,verify};
}
module.exports={createMatchThreeRewardVerifier,replayMatchThree,GAME,VERIFIER,MAX_ACTIONS,MAX_LEVEL,WINDOW_MS,MAX_STARTS_PER_DAY,MIN_MS_PER_ACTION};
