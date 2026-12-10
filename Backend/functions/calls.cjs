'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {pairKey}=require('./friendships.cjs');
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const active=(u,uid)=>u?.uid===uid&&u.accountStatus==='active'&&u.onboardingComplete===true;
const live=s=>s&&['ringing','active'].includes(s.status);
const LIMIT=10*60*1000,RING=45000;
function config(env){
 try{const u=new URL(env.LIVEKIT_URL);if(u.protocol!=='wss:'||!u.hostname.endsWith('.livekit.cloud')||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/'||!env.LIVEKIT_API_KEY||!env.LIVEKIT_API_SECRET)return null;return {url:u.origin,key:env.LIVEKIT_API_KEY,secret:env.LIVEKIT_API_SECRET};}catch{return null}
}
function sign(c,identity,video,now,ttl=60){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),ts=Math.floor(now/1000);
 const input=enc({alg:'HS256',typ:'JWT'})+'.'+enc({iss:c.key,sub:identity,nbf:ts-5,exp:ts+ttl,video});
 return input+'.'+crypto.createHmac('sha256',c.secret).update(input).digest('base64url');
}
function createCalls(db,{clock=Date.now,env=process.env,fetcher=fetch}={}){
 const root=(n,id)=>db.collection(n).doc(id),slot=uid=>root('users',uid).collection('callState').doc('current');
 const conv=(a,b)=>root('conversations',pairKey(a,b)),member=(c,uid)=>c.collection('members').doc(uid);
 const call=(a,b,id)=>conv(a,b).collection('calls').doc(id),part=(c,uid)=>c.collection('participants').doc(uid);
 const row=async(t,r)=>(await t.get(r)).data(),get=async r=>(await r.get()).data();
 const relationship=(u,v,e,a,b)=>active(u,a)&&active(v,b)&&e?.status==='accepted'&&Array.isArray(e.members)&&e.members.length===2&&e.members.includes(a)&&e.members.includes(b);
 const expose=(s,uid)=>({id:s.id,peerUid:s.initiatedByUid===uid?s.recipientUid:s.initiatedByUid,peerName:s.initiatedByUid===uid?s.recipientName:s.initiatorName,type:s.type,status:s.status,incoming:s.recipientUid===uid,expiresAt:s.expiresAt,createdAt:s.createdAt,startedAt:s.startedAt??null,endedAt:s.endedAt??null});
 const requireConfig=()=>{const c=config(env);if(!c)deny('Calling is not configured',503);return c};
 async function closeRoom(room){
  const c=config(env);if(!c)return false;
  try{const r=await fetcher(c.url.replace(/^wss:/,'https:')+'/twirp/livekit.RoomService/DeleteRoom',{method:'POST',headers:{Authorization:'Bearer '+sign(c,'kiro-room-close',{roomAdmin:true,room},clock()),'Content-Type':'application/json'},body:JSON.stringify({room}),redirect:'error',signal:AbortSignal.timeout(5000)});return r.ok||r.status===404;}catch{return false}
 }
 async function start(uid,b){
  requireConfig();const peer=b.userId;if(!valid(peer)||peer===uid)deny('Choose a friend');
  const c=conv(uid,peer),id=crypto.createHash('sha256').update(uid+':'+b.operationId).digest('hex'),ref=call(uid,peer,id),time=clock();
  return db.runTransaction(async t=>{
   const [u,v,e,a,z,prior,cv,mu,mv]=await Promise.all([row(t,root('users',uid)),row(t,root('users',peer)),row(t,root('friendships',pairKey(uid,peer))),row(t,slot(uid)),row(t,slot(peer)),row(t,ref),row(t,c),row(t,member(c,uid)),row(t,member(c,peer))]);
   if(!relationship(u,v,e,uid,peer))deny('Only accepted active friends can call',403);
   if(prior){if(prior.initiatedByUid!==uid||prior.recipientUid!==peer||prior.type!==b.type)deny('Call request already used',409);return {call:expose(prior,uid)}}
   if([a,z].some(x=>x&&x.expiresAt>time&&live(x)))deny('One of you is already in a call',409);
   if(cv&&(cv.type!=='direct'||mu?.uid!==uid||mv?.uid!==peer))deny('Conversation unavailable',409);
   const day=Math.floor(time/86400000),count=a?.day===day?a.attempts||0:0;if(count>=10)deny('Daily call attempt limit reached',429);
   if(!cv){t.create(c,{type:'direct',createdByUid:uid,title:null,avatarUrl:null,createdAt:time,lastMessageAt:null});for(const who of [uid,peer])t.create(member(c,who),{uid:who,role:'member',isMuted:false,joinedAt:time,lastReadMessageId:null});}
   const data={id,initiatedByUid:uid,recipientUid:peer,initiatorName:u.name||u.username||'Kiro player',recipientName:v.name||v.username||'Kiro player',type:b.type,status:'ringing',rtcRoomId:'kiro-'+crypto.randomUUID(),createdAt:time,expiresAt:time+RING,startedAt:null,endedAt:null};
   t.create(ref,data);
   t.set(slot(uid),{id,peerUid:peer,status:'ringing',expiresAt:data.expiresAt,day,attempts:count+1},{merge:true});
   t.set(slot(peer),{id,peerUid:uid,status:'ringing',expiresAt:data.expiresAt},{merge:true});
   return {call:expose(data,uid)};
  });
 }
 async function transition(uid,b,action){
  const peer=b.userId,ref=call(uid,peer,b.callId),time=clock();
  const out=await db.runTransaction(async t=>{
   const [s,a,z,u,v,e]=await Promise.all([row(t,ref),row(t,slot(uid)),row(t,slot(peer)),row(t,root('users',uid)),row(t,root('users',peer)),row(t,root('friendships',pairKey(uid,peer)))]);
   if(!s||!([s.initiatedByUid,s.recipientUid].includes(uid)&&[s.initiatedByUid,s.recipientUid].includes(peer))||uid===peer)deny('Call unavailable',404);
   if(!live(s))return {call:expose(s,uid),room:s.rtcRoomId,close:true};
   const validPair=relationship(u,v,e,uid,peer),current=a?.id===s.id&&z?.id===s.id,expired=s.expiresAt<=time;
   if(action==='accept'&&(!validPair||!current||expired||s.status!=='ringing'||s.recipientUid!==uid))deny('Call no longer available',409);
   if(action==='decline'&&(s.status!=='ringing'||s.recipientUid!==uid))deny('Call no longer ringing',409);
   if(action==='accept'){
    requireConfig();const patch={status:'active',startedAt:time,expiresAt:time+LIMIT};t.set(ref,patch,{merge:true});
    for(const who of [uid,peer])t.set(slot(who),{status:'active',expiresAt:patch.expiresAt},{merge:true});
    return {call:expose({...s,...patch},uid)};
   }
   const status=s.status==='ringing'&&(expired||action==='decline')?'missed':'ended',patch={status,endedAt:time,endReason:expired?'expired':!validPair?'relationship_changed':action};
   t.set(ref,patch,{merge:true});
   if(a?.id===s.id)t.set(slot(uid),{status,expiresAt:time},{merge:true});
   if(z?.id===s.id)t.set(slot(peer),{status,expiresAt:time},{merge:true});
   for(const who of [uid,peer])t.set(part(ref,who),{uid:who,joinStatus:action==='decline'&&who===uid?'declined':s.status==='ringing'?'missed':'joined',leftAt:time},{merge:true});
   return {call:expose({...s,...patch},uid),room:s.rtcRoomId,close:true};
  });
  if(out.close)await closeRoom(out.room);return {call:out.call};
 }
 async function current(uid){
  const a=await get(slot(uid));if(!a||!live(a)||!valid(a.peerUid)||!valid(a.id))return {enabled:!!config(env),call:null};
  const peer=a.peerUid,s=await get(call(uid,peer,a.id));if(!live(s)||![s.initiatedByUid,s.recipientUid].includes(uid))return {enabled:!!config(env),call:null};
  const [u,v,e]=await db.getAll(root('users',uid),root('users',peer),root('friendships',pairKey(uid,peer)));
  if(s.expiresAt<=clock()||!relationship(u.data(),v.data(),e.data(),uid,peer)){await transition(uid,{userId:peer,callId:a.id},'expire');return {enabled:!!config(env),call:null}}
  return {enabled:!!config(env),call:expose(s,uid)};
 }
 async function token(uid,b){
  const c=requireConfig(),time=clock(),peer=b.userId,ref=call(uid,peer,b.callId);
  const s=await db.runTransaction(async t=>{
   const [s,a,z,u,v,e,prior]=await Promise.all([row(t,ref),row(t,slot(uid)),row(t,slot(peer)),row(t,root('users',uid)),row(t,root('users',peer)),row(t,root('friendships',pairKey(uid,peer))),row(t,part(ref,uid))]);
   if(!relationship(u,v,e,uid,peer)||s?.status!=='active'||s.expiresAt<=time||a?.id!==s.id||z?.id!==s.id||![s.initiatedByUid,s.recipientUid].includes(uid)||![s.initiatedByUid,s.recipientUid].includes(peer)||uid===peer)deny('Active call required',403);
   t.set(part(ref,uid),{uid,joinStatus:'joined',joinedAt:prior?.joinedAt??time,leftAt:null},{merge:true});return s;
  });
  const ttl=Math.max(1,Math.min(60,Math.floor((s.expiresAt-time)/1000)));
  return {url:c.url,token:sign(c,uid,{roomJoin:true,room:s.rtcRoomId,canPublish:true,canSubscribe:true,canPublishData:false,canPublishSources:s.type==='video'?['microphone','camera']:['microphone']},time,ttl)};
 }
 async function history(uid,peer){
  if(!valid(peer)||peer===uid)deny('Choose a friend');
  const c=conv(uid,peer);
  const [u,v,e,cv,m,o]=await db.getAll(root('users',uid),root('users',peer),root('friendships',pairKey(uid,peer)),c,member(c,uid),member(c,peer));
  if(!relationship(u.data(),v.data(),e.data(),uid,peer))deny('Only accepted active friends can view call history',403);
  if(!cv.exists)return {calls:[]};
  if(cv.data()?.type!=='direct'||m.data()?.uid!==uid||o.data()?.uid!==peer)deny('Conversation unavailable',409);
  const {docs}=await c.collection('calls').orderBy('createdAt','desc').limit(30).get();
  const time=clock();
  return {calls:docs.map(doc=>doc.data()).filter(s=>
   (s.initiatedByUid===uid&&s.recipientUid===peer)||(s.initiatedByUid===peer&&s.recipientUid===uid)
  ).map(s=>expose(s.status==='ringing'&&s.expiresAt<=time?{...s,status:'missed'}:s,uid))};
 }
 return {start,current,history,answer:(uid,b)=>transition(uid,b,b.accept?'accept':'decline'),end:(uid,b)=>transition(uid,b,'end'),token};
}
module.exports={createCalls,config,sign};
