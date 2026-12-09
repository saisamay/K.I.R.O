'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const valid=x=>typeof x==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(x);
const pairKey=(a,b)=>crypto.createHash('sha256').update([a,b].sort().join(':')).digest('hex').slice(0,40);
function createFriendships(db,clock=Date.now){
 const ref=(c,id)=>db.collection(c).doc(id);
 const active=(row,uid)=>row?.uid===uid&&row.onboardingComplete===true&&row.accountStatus==='active';
 function check(row,id){
  if(!row||!valid(row.from)||!valid(row.to)||row.from===row.to||pairKey(row.from,row.to)!==id||!Array.isArray(row.members)||row.members.length!==2||!row.members.includes(row.from)||!row.members.includes(row.to)||!['pending','accepted'].includes(row.status))deny('Relationship unavailable',404);
 }
 async function request(uid,peer){
  if(!valid(uid)||!valid(peer)||uid===peer)deny('Choose another player',400);
  const id=pairKey(uid,peer),edge=ref('friendships',id);
  return db.runTransaction(async t=>{
   const [a,b,e]=await Promise.all([t.get(ref('users',uid)),t.get(ref('users',peer)),t.get(edge)]);
   if(!active(a.data(),uid)||!active(b.data(),peer))deny('Player unavailable',404);
   if(e.exists){const row=e.data();check(row,id);return {id,status:row.status};}
   t.create(edge,{from:uid,to:peer,members:[uid,peer],status:'pending',time:clock()});
   return {id,status:'pending'};
  });
 }
 async function change(uid,id,action){
  if(!valid(uid)||!valid(id)||!['accept','decline','cancel','remove'].includes(action))deny('Invalid relationship action');
  const edge=ref('friendships',id);
  return db.runTransaction(async t=>{
   const row=(await t.get(edge)).data();check(row,id);
   if(!row.members.includes(uid))deny('Relationship unavailable',404);
   if(action==='accept'||action==='decline'){
    if(row.status!=='pending'||row.to!==uid)deny('Pending request not found',404);
   }else if(action==='cancel'){
    if(row.status!=='pending'||row.from!==uid)deny('Pending request not found',404);
   }else if(row.status!=='accepted')deny('Friendship not found',404);
   if(action==='accept'){
    const [a,b]=await Promise.all([t.get(ref('users',row.from)),t.get(ref('users',row.to))]);
    if(!active(a.data(),row.from)||!active(b.data(),row.to))deny('Player unavailable',404);
    t.update(edge,{status:'accepted'});return {id,status:'accepted'};
   }
   t.delete(edge);return {id,status:'none'};
  });
 }
 return {request,change};
}
module.exports={createFriendships,pairKey};
