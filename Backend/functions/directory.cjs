'use strict';
const {deny}=require('./request.cjs');
const validId=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const normalize=x=>typeof x==='string'?x.trim().replace(/^@/,'').toLowerCase():'';
function createDirectory(db){
 const ref=(col,id)=>db.collection(col).doc(id);
 async function byId(uid){
  if(!validId(uid))deny('Invalid player code');
  const row=(await ref('users',uid).get()).data();
  if(!row||row.uid!==uid||row.onboardingComplete!==true||row.accountStatus!=='active')return null;
  if(typeof row.name!=='string'||!/^[a-z0-9_]{3,24}$/.test(row.username||''))return null;
  return {uid,name:row.name,username:row.username,bio:typeof row.bio==='string'?row.bio:'',avatarUrl:typeof row.avatarUrl==='string'&&row.avatarUrl.startsWith('https://')?row.avatarUrl:null};
 }
 async function byUsername(input){
  const username=normalize(input);
  if(!/^[a-z0-9_]{3,24}$/.test(username))deny('Enter a valid username');
  const reservation=(await ref('uniqueUsernames',username).get()).data();
  if(!validId(reservation?.uid))return null;
  const profile=await byId(reservation.uid);
  return profile?.username===username?profile:null;
 }
 return {byId,byUsername};
}
module.exports={createDirectory};
