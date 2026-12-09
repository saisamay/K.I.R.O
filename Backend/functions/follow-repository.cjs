'use strict';
const {createHash}=require('node:crypto');
const {deny}=require('./request.cjs');
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const pairId=(from,to)=>createHash('sha256').update(from+':'+to).digest('hex');
function createFollowRepository(db,clock=Date.now){
 const ref=(col,id)=>db.collection(col).doc(id);
 function refs(uid,peer){
  if(!valid(uid)||!valid(peer)||uid===peer)deny('Choose another player',400);
  return [ref('users',uid),ref('users',peer),ref('followers',pairId(uid,peer))];
 }
 function active(snapshot,uid){
  const u=snapshot.data();
  return u?.uid===uid&&u.onboardingComplete===true&&u.accountStatus==='active';
 }
 function consistent(row,uid,peer){
  if(row&&(row.followerUid!==uid||row.followedUid!==peer))deny('Relationship needs review',409);
 }
 async function status(uid,peer){
  const [self,target,edge]=refs(uid,peer);
  const [a,b,e]=await db.getAll(self,target,edge);
  if(!active(a,uid)||!active(b,peer))deny('Player unavailable',404);
  consistent(e.data(),uid,peer);
  return {following:e.exists};
 }
 async function set(uid,peer,following){
  if(typeof following!=='boolean')deny('Choose follow or unfollow');
  const [self,target,edge]=refs(uid,peer);
  return db.runTransaction(async t=>{
   const [a,b,e]=await Promise.all([t.get(self),t.get(target),t.get(edge)]);
   if(!active(a,uid))deny('Account unavailable',403);
   if(following&&!active(b,peer))deny('Player unavailable',404);
   consistent(e.data(),uid,peer);
   if(following&&!e.exists)t.create(edge,{followerUid:uid,followedUid:peer,createdAt:clock()});
   if(!following&&e.exists)t.delete(edge);
   return {following};
  });
 }
 async function page(uid,options,idField,directory){
  const {section,limit=20}=options;
  if(!valid(uid)||!['followers','following'].includes(section)||!Number.isInteger(limit)||limit<1||limit>50)deny('Invalid relationship page');
  const own=section==='followers'?'followedUid':'followerUid',peer=section==='followers'?'followerUid':'followedUid';
  const {readPage}=require('./pagination.cjs');
  const {docs,nextCursor}=await readPage(db.collection('followers').where(own,'==',uid),{...options,limit},idField);
  const items=await Promise.all(docs.map(async doc=>{
   const row=doc.data(),other=row[peer];
   if(row[own]!==uid||!valid(other)||other===uid||doc.id!==pairId(row.followerUid,row.followedUid))return null;
   return directory.byId(other);
  }));
  return {section,items:items.filter(Boolean),nextCursor};
 }
 return {status,set,page};
}
module.exports={createFollowRepository,pairId};
