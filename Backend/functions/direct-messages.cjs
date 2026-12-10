'use strict';
const crypto=require('node:crypto');
const {deny}=require('./request.cjs');
const {pairKey}=require('./friendships.cjs');
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const active=(u,uid)=>u?.uid===uid&&u.accountStatus==='active'&&u.onboardingComplete===true;
const token=(m)=>Buffer.from(JSON.stringify([m.createdAt,m.id])).toString('base64url');
function cursor(value){
 try{const v=JSON.parse(Buffer.from(value,'base64url').toString());if(!Array.isArray(v)||v.length!==2||!Number.isSafeInteger(v[0])||v[0]<0||!valid(v[1])||token({createdAt:v[0],id:v[1]})!==value)throw Error();return v}catch{deny('Invalid message cursor')}
}
function createDirectMessages(db,catalog,idField,clock=Date.now){
 const root=(col,id)=>db.collection(col).doc(id);
 const conversation=(uid,peer)=>root('conversations',pairKey(uid,peer));
 const member=(c,uid)=>c.collection('members').doc(uid);
 const row=async(t,r)=>(await t.get(r)).data();
 const person=u=>({uid:u.uid,name:u.name,username:u.username});
 function relationship(e,uid,peer){
  if(!valid(peer)||peer===uid||!e||e.status!=='accepted'||!Array.isArray(e.members)||e.members.length!==2||!e.members.includes(uid)||!e.members.includes(peer))deny('Only accepted friends can message',403);
 }
 async function allowed(uid,peer){
  if(!valid(peer)||uid===peer)deny('Choose a friend');
  const [a,b,e]=await db.getAll(root('users',uid),root('users',peer),root('friendships',pairKey(uid,peer)));
  if(!active(a.data(),uid)||!active(b.data(),peer))deny('Player unavailable',404);
  relationship(e.data(),uid,peer);
  const c=conversation(uid,peer),[cv,m,o]=await db.getAll(c,member(c,uid),member(c,peer));
  if(cv.exists&&(cv.data()?.type!=='direct'||m.data()?.uid!==uid||o.data()?.uid!==peer))deny('Conversation unavailable',409);
  return {c,peerReadId:o.data()?.lastReadMessageId??null};
 }
 const expose=(id,m)=>({id,senderUid:m.senderUid,type:m.type,bodyText:m.bodyText??null,gameId:m.gameId??null,createdAt:m.createdAt,...(m.type==='call_event'?{callEvent:m.callEvent}: {})});
 async function inbox(uid,after){
  let q=db.collection('friendships').where('members','array-contains',uid).orderBy(idField,'asc');
  if(after)q=q.startAfter(after);
  const docs=(await q.limit(21).get()).docs,selected=docs.slice(0,20);
  const candidates=selected.map(d=>({id:d.id,...d.data()})).filter(e=>Array.isArray(e.members)&&e.members.length===2&&e.members.includes(uid)&&['accepted','pending'].includes(e.status)).map(e=>({...e,peer:e.members.find(x=>x!==uid)})).filter(e=>valid(e.peer)&&e.id===pairKey(uid,e.peer));
  const users=candidates.length?await db.getAll(...candidates.map(e=>root('users',e.peer))):[];
  const rows=[],withAvatar=[];
  for(let i=0;i<candidates.length;i++){
   const e=candidates[i],u=users[i].data();if(!active(u,e.peer))continue;
   const item={id:e.id,peer:person(u),status:e.status,received:e.to===uid,lastMessageAt:null,preview:null,unread:false};
   rows.push(item);
   if(u.avatarUrl)withAvatar.push(item);
  }
  const accepted=rows.filter(r=>r.status==='accepted');
  if(accepted.length){
   const refs=accepted.flatMap(r=>{const c=conversation(uid,r.peer.uid);return [c,member(c,uid)]});
   const snaps=await db.getAll(...refs);
   for(let i=0;i<accepted.length;i++){const c=snaps[i*2].data(),m=snaps[i*2+1].data(),r=accepted[i];if(c?.type!=='direct')continue;r.lastMessageAt=c.lastMessageAt??null;r.preview=c.lastMessagePreview??null;r.callEvent=c.lastCallEvent??null;r.unread=Boolean(c.lastMessageId&&c.lastSenderUid!==uid&&m?.lastReadMessageId!==c.lastMessageId);}
  }
  if(withAvatar.length){
   const photos=await db.getAll(...withAvatar.map(r=>root('users',r.peer.uid).collection('media').doc('avatar')));
   for(let i=0;i<photos.length;i++){
    const jpeg=photos[i].data()?.jpeg;
    if(typeof jpeg==='string'&&jpeg.length<=12000)withAvatar[i].peer.avatar=jpeg;
   }
  }
  return {items:rows.sort((a,b)=>(b.lastMessageAt||0)-(a.lastMessageAt||0)),nextCursor:docs.length>20?selected.at(-1).id:null};
 }
 async function list(uid,b){
  const {c,peerReadId}=await allowed(uid,b.userId);
  let q=c.collection('messages').orderBy('createdAt',b.direction==='after'?'asc':'desc').orderBy(idField,b.direction==='after'?'asc':'desc');
  if(b.cursor)q=q.startAfter(...cursor(b.cursor));
  const docs=(await q.limit(26).get()).docs,selected=docs.slice(0,25);
  const messages=selected.map(x=>expose(x.id,x.data()));if(b.direction!=='after')messages.reverse();
  return {messages,peerReadId,more:docs.length>25,oldest:messages.length?token(messages[0]):null,newest:messages.length?token(messages.at(-1)):null};
 }
 async function send(uid,b){
  const peer=b.userId;if(!valid(peer)||peer===uid)deny('Choose a friend');
  const c=conversation(uid,peer),id=crypto.createHash('sha256').update(uid+':'+b.operationId).digest('hex'),msg=c.collection('messages').doc(id),rate=root('chatRate',uid);
  const type=b.type;
  if(type==='text'&&(!b.text?.trim()||b.gameId)||type==='game_card'&&(!b.gameId||b.text)||!['text','game_card'].includes(type))deny('Invalid message payload');
  let bodyText=type==='text'?b.text.trim():null;
  if(type==='game_card'){const game=await catalog.detail(b.gameId);if(!game)deny('Only published games can be shared',404);bodyText=game.title.slice(0,80);}
  return db.runTransaction(async t=>{
   const [u,v,e,old,current,own,other,stamp]=await Promise.all([row(t,root('users',uid)),row(t,root('users',peer)),row(t,root('friendships',pairKey(uid,peer))),row(t,msg),row(t,c),row(t,member(c,uid)),row(t,member(c,peer)),row(t,rate)]);
   if(!active(u,uid)||!active(v,peer))deny('Player unavailable',404);relationship(e,uid,peer);
   if(old){if(old.senderUid!==uid||old.type!==type||old.gameId!==(b.gameId||null)||(type==='text'&&old.bodyText!==bodyText))deny('Message request already used',409);return {message:expose(id,old)}}
   if(current&&(current.type!=='direct'||!own||!other||own.uid!==uid||other.uid!==peer))deny('Conversation unavailable',409);
   const time=Math.max(clock(),(current?.lastMessageAt||0)+1);if(clock()-(stamp?.last||0)<700)deny('Wait before sending again',429);
   const data={senderUid:uid,type,bodyText,mediaUrl:null,gameId:b.gameId||null,challengeId:null,lobbyId:null,replyToMessageId:null,createdAt:time};
   if(!current){t.create(c,{createdByUid:uid,type:'direct',title:null,avatarUrl:null,createdAt:time,lastMessageAt:time,lastMessageId:id,lastSenderUid:uid,lastMessagePreview:type==='game_card'?'Shared a game: '+bodyText:bodyText.slice(0,100)});t.create(member(c,uid),{uid,role:'member',isMuted:false,joinedAt:time,lastReadMessageId:id});t.create(member(c,peer),{uid:peer,role:'member',isMuted:false,joinedAt:time,lastReadMessageId:null});}
   else {t.set(c,{lastMessageAt:time,lastMessageId:id,lastSenderUid:uid,lastCallEvent:null,lastMessagePreview:type==='game_card'?'Shared a game: '+bodyText:bodyText.slice(0,100)},{merge:true});t.set(member(c,uid),{lastReadMessageId:id},{merge:true});}
   t.set(rate,{last:clock()},{merge:true});t.create(msg,data);return {message:expose(id,data)};
  });
 }
 async function read(uid,b){
  const c=conversation(uid,b.userId),m=member(c,uid);
  return db.runTransaction(async t=>{
   const [u,v,e,conv,mem]=await Promise.all([row(t,root('users',uid)),row(t,root('users',b.userId)),row(t,root('friendships',pairKey(uid,b.userId))),row(t,c),row(t,m)]);
   if(!active(u,uid)||!active(v,b.userId))deny('Player unavailable',404);relationship(e,uid,b.userId);
   if(conv?.type==='direct'&&mem?.uid===uid&&conv.lastMessageId===b.messageId&&mem.lastReadMessageId!==b.messageId)t.set(m,{lastReadMessageId:b.messageId},{merge:true});
   return {ok:true};
  });
 }
 return {inbox,list,send,read};
}
module.exports={createDirectMessages,cursor,token};
