'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const POLICY=Object.freeze({welcome:100,daily:2,referrer:50,referred:20,gameDaily:15,referralsDaily:5,referralsLifetime:20});
const hash=(...xs)=>crypto.createHash('sha256').update(JSON.stringify(xs)).digest('hex');
const day=t=>Math.floor(t/86400000);
const balance=u=>{const n=u?.coins??0;if(!Number.isSafeInteger(n)||n<0)deny('Wallet requires repair',409);return n};
const active=u=>u?.onboardingComplete===true&&u.accountStatus==='active';
const pairs=xs=>{const out=[];for(let i=0;i<xs.length;i+=2)out.push([xs[i],xs[i+1]]);return out};
function createEconomy(db,clock=Date.now){
 const user=uid=>db.collection('users').doc(uid);
 const state=uid=>user(uid).collection('economy').doc('current');
 const ledger=(uid,id)=>user(uid).collection('ledger').doc(id);
 const ref=uid=>db.collection('referrals').doc(uid);
 const reward=uid=>user(uid).collection('economy').doc('mathChallenge');
 const row=async(t,r)=>(await t.get(r)).data();
 function credit(t,uid,u,id,amount,reason,type,reference,time=clock()){
  const next=balance(u)+amount;if(!Number.isSafeInteger(next)||next<0)deny('Not enough Kiro Coins',409);
  t.set(user(uid),{coins:next},{merge:true});
  t.create(ledger(uid,id),{uid,txType:type,amount,coins:amount,balanceAfter:next,referenceType:type,referenceId:reference,idempotencyKey:id,createdAt:time,time,reason});
  return next;
 }
 async function summary(uid){
  const time=clock(),today=day(time);
  return db.runTransaction(async t=>{
   const [u,s,r]=await Promise.all([row(t,user(uid)),row(t,state(uid)),row(t,ref(uid))]);if(!active(u))deny('Account unavailable',403);
   let coins=balance(u);const patch={};if(!s?.welcomeClaimed){coins=credit(t,uid,{coins},'economy-welcome-v1',POLICY.welcome,'Welcome bonus','signup_bonus','welcome',time);patch.welcomeClaimed=true}
   if(s?.dailyDay!==today){coins=credit(t,uid,{coins},'economy-daily-'+today,POLICY.daily,'Daily login bonus','daily_bonus',String(today),time);patch.dailyDay=today}
   if(Object.keys(patch).length)t.set(state(uid),patch,{merge:true});
   return {coins,policy:POLICY,referralCode:uid,referralStatus:r?.status||null,gameEarned:s?.rewardDay===today?s.rewardToday||0:0,verifiedPointsPending:readBank(s).pending,referralsToday:s?.referralDay===today?s.referralToday||0:0,referralsTotal:s?.referralTotal||0,pendingMog:s?.pendingMog||null,dayResetsAt:(today+1)*86400000,purchasesEnabled:false};
  });
 }
 async function refer(uid,code){
  if(uid===code)deny('Cannot refer yourself');
  return db.runTransaction(async t=>{
   const [u,other,existing]=await Promise.all([row(t,user(uid)),row(t,user(code)),row(t,ref(uid))]);
   if(!active(u)||!active(other))deny('Referral unavailable',404);
   if(existing){if(existing.referrerUid!==code)deny('Referral already registered',409);return {status:existing.status}}
   if(!Number.isSafeInteger(u.signupDate)||clock()-u.signupDate>7*86400000||u.signupDate>clock())deny('Referral available for new accounts only',409);
   t.create(ref(uid),{uid,referrerUid:code,status:'pending',createdAt:clock()});return {status:'pending'};
  });
 }
 async function qualify(uid){
  const time=clock(),today=day(time);
  return db.runTransaction(async t=>{
   const [r,u,s]=await Promise.all([row(t,ref(uid)),row(t,user(uid)),row(t,state(uid))]);
   if(!r)return {status:'none'};if(r.status==='credited')return {status:'credited'};
   if(!active(u)||!s?.firstVerifiedAt||time-u.signupDate<86400000)return {status:'pending'};
   const [other,os]=await Promise.all([row(t,user(r.referrerUid)),row(t,state(r.referrerUid))]);
   if(!active(other)||r.referrerUid===uid)deny('Referral unavailable',409);
   const count=os?.referralDay===today?os.referralToday||0:0;
   if(count>=POLICY.referralsDaily||(os?.referralTotal||0)>=POLICY.referralsLifetime)deny('Referral limit reached',429);
   credit(t,uid,u,'referral-joined-v1',POLICY.referred,'Qualified referral','referral_reward',uid,time);
   credit(t,r.referrerUid,other,'referral-'+hash(uid),POLICY.referrer,'Friend referral','referral_reward',uid,time);
   t.set(state(r.referrerUid),{referralDay:today,referralToday:count+1,referralTotal:(os?.referralTotal||0)+1},{merge:true});
   t.set(ref(uid),{status:'credited',creditedAt:time},{merge:true});return {status:'credited'};
  });
 }
 const readBank=s=>{
  const pending=s?.verifiedPointsPending??0,sequence=s?.verifiedPointPayoutSeq??0;
  if(!Number.isSafeInteger(pending)||pending<0||!Number.isSafeInteger(sequence)||sequence<0)deny('Verified points require repair',409);
  return {pending,sequence};
 };
 function payVerifiedBank(t,uid,u,s,add,time,reference){
  const today=day(time),earned=s?.rewardDay===today?s.rewardToday||0:0;
  if(!Number.isSafeInteger(earned)||earned<0)deny("Verified points require repair",409);
  const bank=readBank(s),total=bank.pending+add;
  if(!Number.isSafeInteger(total))deny('Verified points bank is full',409);
  const amount=Math.min(Math.floor(total/500),Math.max(0,POLICY.gameDaily-earned));
  const pending=total-amount*500;
  let coins=balance(u);
  const patch={verifiedPointsPending:pending};
  if(amount>0){
   const next=bank.sequence+1;
   if(!Number.isSafeInteger(next))deny('Verified points require repair',409);
   const ledgerKey='points-'+hash('verified-points-v1',next);
   coins=credit(t,uid,u,ledgerKey,amount,'Verified game points','game_reward',reference||ledgerKey,time);
   Object.assign(patch,{verifiedPointPayoutSeq:next,rewardDay:today,rewardToday:earned+amount,firstVerifiedAt:s?.firstVerifiedAt||time});
  }
  if(pending!==bank.pending||amount>0)t.set(state(uid),patch,{merge:true});
  return {reward:amount,coins,gameEarned:earned+amount,pendingPoints:pending};
 }

 // Server-only: a trusted adapter verifies pinned game evidence and records the
 // result on the issued receipt. This entry point accepts no raw score.
 async function settleVerifiedPoints(uid,sessionId){
  const validId=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
  if(!validId(uid)||!validId(sessionId))deny('Verified run unavailable',404);
  const time=clock(),today=day(time);
  const run=user(uid).collection('verifiedPointRuns').doc(sessionId);
  return db.runTransaction(async t=>{
   const [p,u,s]=await Promise.all([row(t,run),row(t,user(uid)),row(t,state(uid))]);
   if(!p||!active(u)||p.uid!==uid||p.sessionId!==sessionId)deny('Verified run unavailable',404);
   if(p.settlement?.policy==='verified-points-v1')return {
    points:p.settlement.points,reward:p.settlement.reward,alreadyClaimed:true,coins:balance(u),
    gameEarned:s?.rewardDay===today?s.rewardToday||0:0,pendingPoints:readBank(s).pending
   };
   const v=p.verification;
   if(p.policy!=='verified-points-v1'||!validId(p.gameId)||!validId(p.versionId)||
      !validId(p.verifierId)||!Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||
      p.expiresAt<=p.issuedAt||!v||v.gameId!==p.gameId||v.versionId!==p.versionId||
      v.verifierId!==p.verifierId||v.sessionId!==sessionId||!Number.isSafeInteger(v.at)||
      v.at<p.issuedAt||v.at>=p.expiresAt||v.at>time||time-v.at>=86400000||
      !Number.isSafeInteger(v.points)||v.points<0||v.points>1000000)deny('Run has no valid verified points',409);
   const payment=payVerifiedBank(t,uid,u,s,v.points,time,sessionId);
   t.set(run,{settlement:{policy:'verified-points-v1',points:v.points,reward:payment.reward,at:time}},{merge:true});
   return {points:v.points,alreadyClaimed:false,...payment};
  });
 }

 // Server-only: pay a carried balance after the daily allowance resets without
 // requiring another run. No receipt is replayed and no points are supplied.
 async function claimBankedVerifiedPoints(uid){
  if(typeof uid!=='string'||!(/^[0-9A-Za-z_-]{1,128}$/).test(uid))deny('Account unavailable',404);
  const time=clock();
  return db.runTransaction(async t=>{
   const [u,s]=await Promise.all([row(t,user(uid)),row(t,state(uid))]);
   if(!active(u))deny('Account unavailable',404);
   return payVerifiedBank(t,uid,u,s,0,time);
  });
 }
 const difficulty={easy:{max:9,coins:1},medium:{max:15,coins:3},hard:{max:25,coins:5}};
 const mathGame=g=>g?.status==='approved'&&g.source==='builtin'&&Boolean(g.activeVersionId);
 const mathResponse=(p,time)=>({
  sessionId:p.sessionId,questions:Array.isArray(p.questions[0])?p.questions:pairs(p.questions),
  expiresAt:p.expiresAt,mode:p.mode,
  waitMs:Math.max(0,p.startedAt+8000-time),expiresInMs:Math.max(0,p.expiresAt-time)
 });
 async function startMath(uid,mode){
  if(!Object.hasOwn(difficulty,mode))deny('Choose a difficulty');
  const rule=difficulty[mode];
  const time=clock(),questions=Array.from({length:10},()=>[crypto.randomInt(2,rule.max+1),crypto.randomInt(2,rule.max+1)]),sessionId=crypto.randomUUID();
  return db.runTransaction(async t=>{
   const [s,p,g]=await Promise.all([row(t,state(uid)),row(t,reward(uid)),row(t,db.collection('games').doc('multiplication-master'))]);
   if(!mathGame(g))deny('Reward game unavailable',409);
   if(s?.rewardDay===day(time)&&(s.rewardToday||0)>=POLICY.gameDaily)deny('Daily game reward limit reached',429);
   if(p&&!p.used&&p.expiresAt>time&&p.versionId===g.activeVersionId)return mathResponse(p,time);
   // Firestore rejects nested arrays, so persist the ten operand pairs flattened.
   const next={sessionId,questions:questions.flat(),mode,startedAt:time,expiresAt:time+180000,used:false,versionId:g.activeVersionId};t.set(reward(uid),next);return mathResponse(next,time);
  });
 }
 async function claimMath(uid,sessionId,answers){
  const time=clock(),today=day(time);
  return db.runTransaction(async t=>{
   const [p,u,s,g]=await Promise.all([row(t,reward(uid)),row(t,user(uid)),row(t,state(uid)),row(t,db.collection('games').doc('multiplication-master'))]);
   if(!p||p.sessionId!==sessionId||!active(u))deny('Invalid challenge',409);
   const earned=s?.rewardDay===today?s.rewardToday||0:0;
   if(p.used)return {reward:p.awarded||0,correct:p.correct??0,alreadyClaimed:true,coins:balance(u),gameEarned:earned};
   if(p.expiresAt<=time||time-p.startedAt<8000||!mathGame(g)||g.activeVersionId!==p.versionId)deny('Invalid or expired challenge',409);
   const rule=difficulty[p.mode];if(!rule||!Array.isArray(answers)||answers.length!==10||!answers.every(Number.isSafeInteger))deny('Invalid answers');
   const correct=(Array.isArray(p.questions[0])?p.questions:pairs(p.questions)).reduce((n,q,i)=>n+Number(q[0]*q[1]===answers[i]),0);
   const amount=correct===10?Math.min(rule.coins,Math.max(0,POLICY.gameDaily-earned)):0;
   let coins=balance(u);if(amount)coins=credit(t,uid,u,'math-'+hash(sessionId),amount,'Multiplication Master · '+p.mode,'game_reward',sessionId,time);
   t.set(reward(uid),{used:true,awarded:amount,correct},{merge:true});
   if(correct===10)t.set(state(uid),{rewardDay:today,rewardToday:earned+amount,firstVerifiedAt:s?.firstVerifiedAt||time},{merge:true});
   return {reward:amount,correct,coins,gameEarned:earned+amount};
  });
 }
 return {summary,refer,qualify,startMath,claimMath,settleVerifiedPoints,claimBankedVerifiedPoints,user,state,ledger,row,credit};
}
module.exports={createEconomy,POLICY,balance,active,hash,day};
