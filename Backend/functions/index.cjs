'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {puzzle,verify}=require('./verify.cjs');
const {patchConfig}=require('./config.cjs');
const {makeDraft}=require('./studio.cjs');
const crypto=require('node:crypto');
initializeApp();
const db=getFirestore(), root=(n,id)=>db.collection(n).doc(id), now=()=>Date.now();
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const idOK=id=>typeof id==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(id);
const deny=(message,status=400)=>{const error=new Error(message);error.status=status;throw error};
const id=(x)=>idOK(x)?x:deny('Invalid id');
const d=async ref=>(await ref.get()).data();
const key=(x,y)=>crypto.createHash('sha256').update([x,y].sort().join(':')).digest('hex').slice(0,40);
const group=async(gid,uid)=>{const ref=root('groups',id(gid)),g=await d(ref);if(!g?.members?.includes(uid))deny('Group not found',404);return [ref,g]};
const friends=async(uid,peer)=>{const pair=await d(root('friendships',key(uid,id(peer))));return pair?.status==='accepted'};
const launchGames=new Set(['afterglow','moss','frost','tile','moon','echo','flare','firefly','fakes','comet','harvest','dock','beat','slide','vault']);
const prismLevels=Object.freeze({
 '1':{depth:9,coins:5,ledger:'prism-first-win'},
 '2':{depth:22,coins:8,ledger:'prism-level-2'},
 '3':{depth:35,coins:12,ledger:'prism-level-3'}
});
const prismLevel=x=>Object.hasOwn(prismLevels,x??1)?prismLevels[x??1]:deny('Choose Prism level 1–3');
const result=(doc)=>({id:doc.id,...doc.data()});
exports.api=onRequest({maxInstances:4,region:'us-central1'},async(req,res)=>{
 res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');
 try{
  const path=req.path.split('/').filter(Boolean).at(-1)||'';
  if(path==='public-catalog'&&req.method==='GET'){
   const list=await db.collection('publishedGames').orderBy('published','desc').limit(25).get();
   return res.json({games:list.docs.map(doc=>({id:doc.id,config:patchConfig(null,doc.data().config)}))});
  }
  if(req.method!=='POST')deny('Use POST',405);
  if(req.rawBody?.length>16000)deny('Request too large',413);
  const token=(req.get('authorization')||'').match(/^Bearer ([^ ]+)$/)?.[1];
  if(!token)deny('Sign in first',401);
  let auth;try{auth=await getAuth().verifyIdToken(token)}catch{deny('Invalid sign-in',401)}
  const uid=id(auth.uid), mine=root('users',uid), b=req.body||{};
  let r={ok:true};
  if(path==='me'){
   const profile=await d(mine);
   const pending=await db.collection('friendships').where('members','array-contains',uid).limit(75).get();
   const groups=await db.collection('groups').where('members','array-contains',uid).limit(40).get();
   const applications=await db.collection('creatorApplications').doc(uid).get();
   const saved=await mine.collection('saved').orderBy('time','desc').limit(200).get();
   const ledger=await mine.collection('ledger').orderBy('time','desc').limit(25).get();
   r={uid,profile:profile||null,admin:auth.admin===true,creator:applications.data()?.status||'not_applied',
      saved:saved.docs.map(x=>x.id),friends:pending.docs.map(result),groups:groups.docs.map(result),ledger:ledger.docs.map(result)};
  }else if(path==='profile'){
   const name=clean(b.name,36);if(name.length<2)deny('Use a display name with at least two characters');
   await mine.set({name,updated:now()},{merge:true});
  }else if(path==='saved-set'){
   const gameId=id(b.gameId);
   if(typeof b.saved!=='boolean')deny('Choose whether to save the game');
   const ref=mine.collection('saved').doc(gameId);
   if(!b.saved)await ref.delete();
   else{
    if(!launchGames.has(gameId)&&!(await root('publishedGames',gameId).get()).exists)deny('Game not found',404);
    await ref.set({time:now()});
   }
  }else if(path==='search'){
   const target=id(b.userId), person=await d(root('users',target));r={userId:target,name:person?.name||null};
  }else if(path==='friend-request'){
   const peer=id(b.userId);if(peer===uid||!await d(root('users',peer)))deny('User not found',404);
   const ref=root('friendships',key(uid,peer));
   await db.runTransaction(async t=>{const existing=await t.get(ref);if(!existing.exists)t.create(ref,{from:uid,to:peer,members:[uid,peer],status:'pending',time:now()})});
  }else if(path==='friend-decision'){
   const friend=root('friendships',id(b.id));
   await db.runTransaction(async t=>{const p=(await t.get(friend)).data();
    if(!p||p.to!==uid||p.status!=='pending')deny('Pending request not found',404);
    if(b.accept!==true)t.delete(friend);else t.update(friend,{status:'accepted'});
   });
  }else if(path==='group-create'){
   const title=clean(b.title,45);if(!title)deny('Name your group');
   const members=[...new Set([uid,...(Array.isArray(b.members)?b.members.slice(0,4).map(id):[])])];
   for(const other of members)if(other!==uid&&!await friends(uid,other))deny('Only approved friends can join');
   const newGroup=db.collection('groups').doc();
   await newGroup.create({title,owner:uid,members,time:now(),revision:0});r={id:newGroup.id};
  }else if(path==='chat-send'||path==='chat-list'){
   const ref=b.groupId?(await group(b.groupId,uid))[0]:root('friendships',key(uid,id(b.userId)));
   if(!b.groupId&&!await friends(uid,b.userId))deny('Friends only',403);
   const messages=ref.collection('messages');
   if(path==='chat-send'){
    const text=clean(b.text,500);if(!text)deny('Write a message');
    const stamp=root('chatRate',uid);const message=messages.doc();
    await db.runTransaction(async t=>{const previous=(await t.get(stamp)).data()?.last||0;
      if(now()-previous<700)deny('Wait before sending again',429);
      t.set(stamp,{last:now()});t.create(message,{sender:uid,text,time:now()});
    });
   }else r={messages:(await messages.orderBy('time','desc').limit(40).get()).docs.map(result).reverse()};
  }else if(path==='meeting-list'||path==='meeting-create'||path==='meeting-rsvp'){
   const ref=b.groupId?(await group(b.groupId,uid))[0]:root('friendships',key(uid,id(b.userId)));
   if(!b.groupId&&!await friends(uid,b.userId))deny('Friends only',403);
   const meetings=ref.collection('meetings');
   if(path==='meeting-list'){
    const resultSet=await meetings.where('when','>=',now()).orderBy('when').limit(20).get();
    r={meetings:resultSet.docs.map(result)};
   }else if(path==='meeting-create'){
    const title=clean(b.title,60), when=b.when;
    if(!title||!Number.isSafeInteger(when)||when<now()+60000||when>now()+90*86400000)deny('Enter a title and a time 1 minute to 90 days away');
    const meeting=meetings.doc();await meeting.create({title,when,owner:uid,attending:[uid]});r={id:meeting.id};
   }else{
    const meeting=meetings.doc(id(b.id));
    await db.runTransaction(async t=>{
     const info=(await t.get(meeting)).data();if(!info||info.when<=now())deny('Upcoming meeting not found',404);
     t.update(meeting,{attending:b.attend===true?FieldValue.arrayUnion(uid):FieldValue.arrayRemove(uid)});
    });
   }
  }else if(path==='story-post'){
   const text=clean(b.text,150);const gameId=id(b.gameId);if(!text)deny('Add a challenge caption');
   const allowed=['afterglow','moss','frost','tile','moon','echo','flare','firefly','fakes','comet','harvest','dock','beat','slide','vault'];
   if(!allowed.includes(gameId))deny('Choose a catalog game');
   const date=Math.floor(now()/86400000);
   await root('stories',uid+'_'+date).set({owner:uid,text,gameId,time:now(),expires:now()+86400000});
  }else if(path==='stories'){
   const links=await db.collection('friendships').where('members','array-contains',uid).limit(50).get();
   const authors=[uid,...links.docs.map(x=>x.data()).filter(x=>x.status==='accepted').map(x=>x.members.find(y=>y!==uid))];
   const date=Math.floor(now()/86400000);
   const rows=await db.getAll(...authors.slice(0,25).flatMap(x=>[root('stories',x+'_'+date),root('stories',x+'_'+(date-1))]));
   r={stories:rows.filter(x=>x.exists&&x.data().expires>now()).map(result).sort((a,b)=>b.time-a.time)};
  }else if(path==='apply-creator'){
   const note=clean(b.note,400);if(!note)deny('Tell us what you want to make');
   const ref=root('creatorApplications',uid);
   await db.runTransaction(async t=>{const p=(await t.get(ref)).data();if(p&&p.status!=='rejected')deny('Already applied',409);
    t.set(ref,{uid,note,status:'pending',time:now()});
   });
  }else if(path==='admin-list'){
   if(auth.admin!==true)deny('Admin only',403);
   const apps=await db.collection('creatorApplications').where('status','==','pending').limit(50).get();
   const drafts=await db.collection('drafts').where('status','in',['Submitted','Under Review']).limit(50).get();
   r={applications:apps.docs.map(result),drafts:drafts.docs.map(result)};
  }else if(path==='admin-creator'){
   if(auth.admin!==true)deny('Admin only',403);
   const ref=root('creatorApplications',id(b.userId));
   await db.runTransaction(async t=>{const row=(await t.get(ref)).data();if(row?.status!=='pending')deny('No pending application',404);
    t.update(ref,{status:b.approve===true?'approved':'rejected',reviewed:now()})});
  }else if(path==='draft-generate'){
   if((await d(root('creatorApplications',uid)))?.status!=='approved')deny('Creator approval required',403);
   const prompt=clean(b.prompt,400);if(!prompt)deny('Write a game prompt');
   const throttle=root('studioRate',uid);await db.runTransaction(async t=>{
    const last=(await t.get(throttle)).data()?.last||0;if(now()-last<2000)deny('Wait before generating again',429);t.set(throttle,{last:now()});
   });
   const [ref]=b.groupId?await group(b.groupId,uid):[mine];
   const prior=await d(ref);const revision=prior?.revision||0;
   if(revision!==Number(b.revision||0))deny('Draft changed. Reload before editing.',409);
   const generated=await makeDraft({prompt,current:prior?.config});
   if(!generated.recognized){r={...generated,revision};return res.json(r)}
   await db.runTransaction(async t=>{const state=(await t.get(ref)).data();if((state?.revision||0)!==revision)deny('Draft changed',409);
    t.set(ref,{config:generated.config,revision:revision+1},{merge:true});
    t.create(ref.collection('versions').doc(String(revision+1)),{by:uid,config:generated.config,time:now()});
   });
   r={...generated,revision:revision+1};
  }else if(path==='draft-submit'){
   if((await d(root('creatorApplications',uid)))?.status!=='approved')deny('Creator approval required',403);
   const [ref,workspace]=b.groupId?await group(b.groupId,uid):[mine,null], state=await d(ref);
   if(!state?.revision||!state?.config)deny('Generate a draft first');
   const did=crypto.createHash('sha256').update(ref.path+':'+state.revision).digest('hex').slice(0,36), dr=root('drafts',did);
   await db.runTransaction(async t=>{if((await t.get(dr)).exists)deny('Already submitted',409);
    t.create(dr,{owner:uid,creators:workspace?.members||[uid],creatorName:workspace?.title||(state.name||'Community creator'),source:ref.path,revision:state.revision,config:patchConfig(null,state.config),status:'Submitted',time:now()});
   });r={id:did};
  }else if(path==='draft-review'){
   if(auth.admin!==true)deny('Admin only',403);
   const ref=root('drafts',id(b.id));const next=b.status;
   if(!['Under Review','Approved','Rejected'].includes(next))deny('Invalid state');
   await db.runTransaction(async t=>{const row=(await t.get(ref)).data();
    if(!row||!(row.status==='Submitted'&&next==='Under Review'||row.status==='Under Review'&&['Approved','Rejected'].includes(next)))deny('Invalid transition',409);
    t.update(ref,{status:next,reviewed:now()});
    if(next==='Approved')t.set(root('publishedGames',ref.id),{config:row.config,owner:row.owner,creators:row.creators||[row.owner],creatorName:row.creatorName||'Community creator',published:now()});
   });
  }else if(path==='my-games'){
   const col=db.collection('publishedGames');
   const [own,shared]=await Promise.all([col.where('owner','==',uid).limit(60).get(),col.where('creators','array-contains',uid).limit(60).get()]);
   const merged=new Map([...own.docs,...shared.docs].map(x=>[x.id,result(x)]));
   r={games:[...merged.values()].sort((a,b)=>b.published-a.published).map(x=>({id:x.id,config:patchConfig(null,x.config),creatorName:x.creatorName}))};
  }else if(path==='published'){
   r={games:(await db.collection('publishedGames').orderBy('published','desc').limit(30).get()).docs.map(x=>({id:x.id,config:patchConfig(null,x.data().config),creatorName:x.data().creatorName}))};
  }else if(path==='puzzle-start'){
   const level=prismLevel(b.level);const ref=mine.collection('gameState').doc(level.ledger==='prism-first-win'?'prism':level.ledger);
   r=await db.runTransaction(async t=>{const previous=(await t.get(ref)).data();const time=now();
    if(previous&&!previous.used&&previous.until>time)return {tiles:previous.tiles,session:previous.session,expires:previous.until};
    const tiles=puzzle(3,level.depth),session=crypto.randomUUID(),until=time+5*60*1000;
    t.set(ref,{tiles,session,until,used:false});return {tiles,session,expires:until}
   });
  }else if(path==='puzzle-claim'){
   const level=prismLevel(b.level);const state=mine.collection('gameState').doc(level.ledger==='prism-first-win'?'prism':level.ledger), ledger=mine.collection('ledger').doc(level.ledger);
   r=await db.runTransaction(async t=>{const session=(await t.get(state)).data();const previous=await t.get(ledger);
    if(!session||session.used||session.session!==b.session||session.until<now()||!verify(session.tiles,b.moves))deny('Invalid or expired run',409);
    t.update(state,{used:true});
    if(previous.exists)return {reward:0,alreadyEarned:true};
    t.create(ledger,{reason:'Prism Slide · Level '+(b.level??1),time:now(),coins:level.coins});t.set(mine,{coins:FieldValue.increment(level.coins)},{merge:true});
    return {reward:level.coins,alreadyEarned:false};
   });
  }else deny('Not found',404);
  res.json(r);
 }catch(e){if(!e.status)console.error(e.message);res.status(e.status||500).json({error:e.status?e.message:'Server error'})}
});
