'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const emailKey=email=>crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
function identity(auth){
 if(auth?.email_verified!==true||typeof auth.email!=='string'||!auth.email.trim()||typeof auth.uid!=='string'||!/^[0-9A-Za-z_-]{1,128}$/.test(auth.uid))deny('Verified identity required',403);
 return {uid:auth.uid,email:auth.email.trim().toLowerCase()};
}
function details(b){
 const username=typeof b.username==='string'?b.username.trim().toLowerCase():'';
 if(!/^[a-z0-9_]{3,24}$/.test(username))deny('Username must contain 3–24 letters, digits or underscores');
 const name=k=>{const v=typeof b[k]==='string'?b[k].trim():'';if(!v||v.length>60||/[\u0000-\u001f\u007f]/.test(v))deny('Invalid name');return v};
 const bio=typeof b.bio==='string'?b.bio.trim():'';
 if(bio.length>300)deny('Bio too long');
 return {username,firstName:name('firstName'),lastName:name('lastName'),bio};
}
function createUserRepository(db,clock=Date.now){
 const root=(n,id)=>db.collection(n).doc(id);
 const profile=(uid)=>root('users',uid);
 async function load(auth){
  const {uid,email}=identity(auth);const row=(await profile(uid).get()).data();
  if(row?.accountStatus&&row.accountStatus!=='active')deny('Account unavailable',403);
  if(row?.onboardingComplete&&row.email!==email)deny('Account identity changed; contact support',409);
  return row;
 }
 async function status(auth){const row=await load(auth);return {complete:row?.onboardingComplete===true,profile:row?.onboardingComplete===true?publicOwn(row):null};
 }
 function publicOwn(row){return Object.fromEntries(['uid','email','username','firstName','lastName','name','bio','avatarUrl','coins','accountStatus','signupDate'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]]))}
 async function onboard(auth,body){
  const {uid,email}=identity(auth), fields=details(body), user=profile(uid), emailRef=root('uniqueEmails',emailKey(email)), usernameRef=root('uniqueUsernames',fields.username);
  return db.runTransaction(async t=>{
   const [u,e,n]=await Promise.all([t.get(user),t.get(emailRef),t.get(usernameRef)]);
   const old=u.data();
   if(old?.accountStatus&&old.accountStatus!=='active')deny('Account unavailable',403);
   if(old?.uid&&old.uid!==uid||old?.email&&old.email!==email)deny('Account identity changed; contact support',409);
   if(e.exists&&e.data().uid!==uid)deny('Account already exists',409);
   if(n.exists&&n.data().uid!==uid)deny('Username unavailable',409);
   if(fields.username==='kiro'&&auth.admin!==true&&old?.username!=='kiro')deny('Username unavailable',409);
   if(old?.onboardingComplete){
    if(old.username!==fields.username)deny('Profile already created',409);
    if(!e.exists||!n.exists)deny('Account index needs repair',409);
    return publicOwn(old);
   }
   if(old?.username&&old.username!==fields.username)deny('Existing username requires migration',409);
   const row={...fields,uid,email,name:fields.firstName+' '+fields.lastName,avatarUrl:old?.avatarUrl||null,coins:old?.coins??0,accountStatus:'active',signupDate:old?.signupDate??clock(),onboardingComplete:true,schemaVersion:1};
   if(!e.exists)t.create(emailRef,{uid});
   if(!n.exists)t.create(usernameRef,{uid});
   t.set(user,row,{merge:true});
   return publicOwn(row);
  });
 }
 async function edit(auth,body){
  const {uid,email}=identity(auth),user=profile(uid);
  return db.runTransaction(async t=>{
   const old=(await t.get(user)).data();
   if(!old||old.uid!==uid||old.accountStatus!=='active'||old.onboardingComplete!==true)deny('Account unavailable',403);
   if(old.email!==email)deny('Account identity changed; contact support',409);
   const fields=details({...body,username:body.username??old.username});
   if(fields.username!==old.username){
    if(old.username==='kiro'||fields.username==='kiro')deny('Username unavailable',409);
    const oldRef=root('uniqueUsernames',old.username),nextRef=root('uniqueUsernames',fields.username);
    const [oldIndex,nextIndex]=await Promise.all([t.get(oldRef),t.get(nextRef)]);
    if(!oldIndex.exists||oldIndex.data().uid!==uid)deny('Account index needs repair',409);
    if(nextIndex.exists)deny('Username unavailable',409);
    t.create(nextRef,{uid});t.delete(oldRef);
   }
   const patch={username:fields.username,firstName:fields.firstName,lastName:fields.lastName,bio:fields.bio,name:fields.firstName+' '+fields.lastName,updated:clock()};
   t.set(user,patch,{merge:true});
   return publicOwn({...old,...patch});
  });
 }
 return {status,onboard,load,edit};
}
module.exports={createUserRepository,emailKey,details,identity};
