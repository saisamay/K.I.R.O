'use strict';
const {deny}=require('./request.cjs');
const valid=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
function portfolio(x){
 if(x===undefined||x==='')return null;
 if(typeof x!=='string'||x.length>2048)deny('Invalid portfolio URL');
 try{const u=new URL(x);if(u.protocol!=='https:'||u.username||u.password)deny('Use a public HTTPS portfolio URL');return u.href}catch{deny('Use a public HTTPS portfolio URL')}
}
function createCreatorApplications(db,clock=Date.now){
 const ref=(c,id)=>db.collection(c).doc(id);
 const active=(row,uid)=>row?.uid===uid&&row.accountStatus==='active'&&row.onboardingComplete===true;
 async function status(uid){
  if(!valid(uid))deny('Invalid account');
  const row=(await ref('creatorApplications',uid).get()).data();
  if(!row)return null;
  if(row.uid&&row.uid!==uid)deny('Application needs review',409);
  return {status:row.status,note:row.note,portfolioUrl:row.portfolioUrl??null,submittedAt:row.submittedAt??row.time??null,reviewedAt:row.reviewedAt??row.reviewed??null,reviewNotes:row.reviewNotes??null};
 }
 async function apply(uid,body){
  if(!valid(uid))deny('Invalid account');
  const note=clean(body.note,400),url=portfolio(body.portfolioUrl);if(!note)deny('Tell us what you want to make');
  const app=ref('creatorApplications',uid),user=ref('users',uid);
  return db.runTransaction(async t=>{
   const [u,a]=await Promise.all([t.get(user),t.get(app)]);
   if(!active(u.data(),uid))deny('Account unavailable',403);
   const old=a.data();if(old&&(old.uid&&old.uid!==uid||old.status!=='rejected'))deny('Already applied or application needs review',409);
   const time=clock();
   t.set(app,{uid,note,portfolioUrl:url,status:'pending',submittedAt:time,time,reviewedAt:null,reviewedByAdminUid:null,reviewNotes:null});
   return {status:'pending'};
  });
 }
 // Caller must establish admin custom claim with revocation check before entry.
 async function review(adminUid,uid,approved,notes){
  if(!valid(adminUid)||!valid(uid)||adminUid===uid||typeof approved!=='boolean')deny('Invalid review');
  const app=ref('creatorApplications',uid),user=ref('users',uid);
  return db.runTransaction(async t=>{
   const [u,a]=await Promise.all([t.get(user),t.get(app)]);
   const row=a.data();
   if(!active(u.data(),uid)||!row||row.uid!==uid||row.status!=='pending')deny('No pending application',404);
   const time=clock(),status=approved?'approved':'rejected';
   t.update(app,{status,reviewedAt:time,reviewed:time,reviewedByAdminUid:adminUid,reviewNotes:clean(notes,400)||null});
   return {status};
  });
 }
 return {status,apply,review};
}
module.exports={createCreatorApplications};
