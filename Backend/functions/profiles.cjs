'use strict';
const {deny}=require('./request.cjs');
const {pairKey}=require('./friendships.cjs');
const {pairId}=require('./follow-repository.cjs');
const validUid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
// Only bounded JPEGs; no SVG/HTML, no external URL fetch, no client-supplied owner.
function jpegBytes(value){
 if(typeof value!=='string'||value.length>12000||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))deny('Choose a small JPEG photo');
 const bytes=Buffer.from(value,'base64');
 if(bytes.toString('base64')!==value||bytes.length<20||bytes.length>9000||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)deny('Invalid JPEG photo');
 let i=2;
 while(i<bytes.length-4){
  if(bytes[i++]!==255)deny('Invalid JPEG photo');
  while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===218||marker===217)break;
  if(i+2>bytes.length)break;const len=bytes.readUInt16BE(i);
  if(len<2||i+len>bytes.length)deny('Invalid JPEG photo');
  if([192,193,194].includes(marker)){
   if(len<8||bytes[i+2]!==8)deny('Invalid JPEG photo');
   const height=bytes.readUInt16BE(i+3),width=bytes.readUInt16BE(i+5);
   if(!width||!height||width>192||height>192)deny('Photo dimensions exceed 192 pixels');
   return bytes;
  }
  i+=len;
 }
 deny('Invalid JPEG photo');
}
function createProfiles(db,directory,clock=Date.now){
 const user=uid=>db.collection('users').doc(uid);
 const media=uid=>user(uid).collection('media').doc('avatar');
 const count=async query=>(await query.count().get()).data().count;
 async function avatarImage(uid){
  const jpeg=(await media(uid).get()).data()?.jpeg;
  if(typeof jpeg!=='string')return null;
  try{jpegBytes(jpeg);return jpeg}catch{return null}
 }
 async function avatar(uid){
  if(!validUid(uid)||!await directory.byId(uid))return null;
  return avatarImage(uid);
 }
 async function overview(uid,peer){
  const profile=await directory.byId(peer);if(!profile)deny('Player unavailable',404);
  const col=db.collection('followers');
  const [followers,following,image,edge,reverseEdge,friend,application]=await Promise.all([
   count(col.where('followedUid','==',peer)),count(col.where('followerUid','==',peer)),
   profile.avatarUrl?avatarImage(peer):null,
   uid===peer?null:col.doc(pairId(uid,peer)).get(),
   uid===peer?null:col.doc(pairId(peer,uid)).get(),
   uid===peer?null:db.collection('friendships').doc(pairKey(uid,peer)).get(),
   db.collection('creatorApplications').doc(peer).get()
  ]);
  const row=friend?.data();
  const relationship=row?.members?.includes(uid)&&row.members.includes(peer)?{id:friend.id,status:row.status,received:row.to===uid}:null;
  return {profile,followers,following,avatar:image,isFollowing:edge?.exists===true,followsYou:reverseEdge?.exists===true,friendship:relationship,approvedCreator:application.data()?.status==='approved'};
 }
 async function setAvatar(uid,jpeg){
  if(!validUid(uid))deny('Invalid identity');
  if(jpeg!=='')jpegBytes(jpeg);
  const origin=process.env.KIRO_PUBLIC_ORIGIN||'https://kiro-app-staging-git-feat-connected-g-802604-saisamaysilla-7057.vercel.app';
  if(!/^https:\/\/[a-z0-9.-]+$/.test(origin))throw Error('Invalid media origin');
  const avatarUrl=jpeg?origin+'/api/online/profile-avatar?uid='+encodeURIComponent(uid):null;
  await db.runTransaction(async t=>{
   const row=(await t.get(user(uid))).data();
   if(row?.uid!==uid||row.accountStatus!=='active'||!row.onboardingComplete)deny('Account unavailable',403);
   if(jpeg)t.set(media(uid),{jpeg,updatedAt:clock()});else t.delete(media(uid));
   t.set(user(uid),{avatarUrl,updated:clock()},{merge:true});
  });
  return avatarUrl;
 }
 return {overview,avatar,avatarImage,setAvatar};
}
module.exports={createProfiles,jpegBytes};
