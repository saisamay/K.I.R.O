'use strict';
// Common Firestore issuance/receipt layer for bounded, deterministic built-ins.
// The rules are server-owned dependencies, not function bodies from a game author.
const {randomInt,randomUUID,createHash}=require('node:crypto');
const {deny}=require('./request.cjs');
const WINDOW=30*60*1000, DAY=86400000, MAX_STARTS=12;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const seed=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff;
const active=u=>u?.onboardingComplete===true&&u.accountStatus==='active';
function createCatalogTraceVerifier(db,definition,{clock=Date.now,newId=randomUUID,newSeed=()=>randomInt(0x100000000)}={}){
 const {gameId,verifierId,maxActions,choose,replay}=definition;
 if(!id(gameId)||!id(verifierId)||!Number.isSafeInteger(maxActions)||maxActions<1||maxActions>1000||typeof choose!=='function'||typeof replay!=='function')throw TypeError('Invalid traced game registration');
 const user=uid=>db.collection('users').doc(uid);
 const game=db.collection('games').doc(gameId);
 const current=uid=>user(uid).collection('rewardChallenges').doc(gameId);
 const run=(uid,s)=>user(uid).collection('verifiedPointRuns').doc(s);
 const read=async(t,r)=>(await t.get(r)).data();
 const open=g=>g?.source==='builtin'&&g.status==='approved'&&id(g.activeVersionId);
 const now=()=>{const value=clock();if(!Number.isSafeInteger(value)||value<0||!Number.isSafeInteger(value+WINDOW))throw Error('Invalid trace clock');return value;};
 const own=(r,uid,s)=>r?.uid===uid&&r.sessionId===s&&r.gameId===gameId&&r.verifierId===verifierId&&r.policy==='verified-points-v1'&&id(r.versionId)&&seed(r.seed)&&Number.isSafeInteger(r.issuedAt)&&r.expiresAt===r.issuedAt+WINDOW;
 const view=r=>({...r.parameters,gameId,verifierId,sessionId:r.sessionId,versionId:r.versionId,seed:r.seed,expiresAt:r.expiresAt,maxActions});
 async function issue(uid){
  if(!id(uid))deny('Game unavailable',404);
  return db.runTransaction(async t=>{
   const [u,g,c]=await Promise.all([read(t,user(uid)),read(t,game),read(t,current(uid))]);
   if(!active(u)||!open(g))deny('Game unavailable',404);
   const time=now(),day=Math.floor(time/DAY);
   if(id(c?.sessionId)){
    const p=await read(t,run(uid,c.sessionId));
    if(own(p,uid,c.sessionId)&&!p.verification&&p.versionId===g.activeVersionId&&p.issuedAt<=time&&p.expiresAt>time)return view(p);
   }
   const starts=c?.day===day?c.starts:0;
   if(!Number.isInteger(starts)||starts<0||starts>=MAX_STARTS)deny('Daily verified round limit reached',429);
   const s=newId(),rng=newSeed();
   if(!id(s)||!seed(rng))throw Error('Invalid generated round');
   const parameters=choose(rng);
   const p={gameId,verifierId,uid,sessionId:s,versionId:g.activeVersionId,policy:'verified-points-v1',seed:rng,parameters,issuedAt:time,expiresAt:time+WINDOW};
   t.create(run(uid,s),p);
   t.set(current(uid),{sessionId:s,day,starts:starts+1});
   return view(p);
  });
 }
 async function verify(uid,s,raw){
  if(!id(uid)||!id(s))deny('Round unavailable',404);
  if(!Array.isArray(raw)||raw.length<1||raw.length>maxActions||Object.keys(raw).length!==raw.length)deny('Invalid actions');
  for(let i=0;i<raw.length;i++)if(!Object.hasOwn(raw,i)||
    !(Number.isSafeInteger(raw[i])||typeof raw[i]==='string'&&raw[i].length<=32))deny('Invalid action');
  const actions=raw.slice(),proof=createHash('sha256').update(JSON.stringify(actions)).digest('hex');
  let cached=null,cachedKey;
  return db.runTransaction(async t=>{
   const ref=run(uid,s),[u,p,g]=await Promise.all([read(t,user(uid)),read(t,ref),read(t,game)]);
   if(!active(u)||!own(p,uid,s))deny('Round unavailable',404);
   if(p.verification){
    if(p.verification.evidenceHash!==proof)deny('Round already verified',409);
    return {sessionId:s,points:p.verification.points,alreadyVerified:true};
   }
   const time=now();
   if(!open(g)||p.versionId!==g.activeVersionId||time-p.issuedAt<Math.min(2500,100*actions.length)||time>=p.expiresAt)
    deny('Round not ready, expired or replaced',409);
   const key=JSON.stringify([p.seed,p.parameters]);
   if(cachedKey!==key){cached=replay(view(p),actions);cachedKey=key;}
   if(!cached?.ok||!Number.isSafeInteger(cached.points)||cached.points<0||cached.points>1000000)deny('Could not verify those actions',409);
   t.set(ref,{verification:{sessionId:s,gameId,versionId:p.versionId,verifierId,points:cached.points,evidenceHash:proof,at:time}},{merge:true});
   return {sessionId:s,points:cached.points,alreadyVerified:false};
  });
 }
 return {issue,verify};
}
module.exports={createCatalogTraceVerifier};
