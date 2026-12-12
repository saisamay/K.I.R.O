'use strict';
const {FieldPath,FieldValue}=require('firebase-admin/firestore');
const {puzzle,verify}=require('./verify.cjs');
const {patchConfig}=require('./config.cjs');
const {makeDraft}=require('./studio.cjs');
const crypto=require('node:crypto');
const {RequestError,errorResponse,deny,parsePath,parseRequest,readToken,requiresAdmin,quotaScope,quotas}=require('./request.cjs');
const {createReadiness}=require('./health.cjs');
const {diagnostic}=require('./diagnostics.cjs');
const {readPage}=require('./pagination.cjs');
const {createUserRepository}=require('./user-repository.cjs');
const {createFollowRepository}=require('./follow-repository.cjs');
const {createDirectory}=require('./directory.cjs');
const {createCreatorApplications}=require('./creator-applications.cjs');
const {createFriendships,pairKey}=require('./friendships.cjs');
const {createProfiles}=require('./profiles.cjs');
const {createCatalog}=require('./catalog-repository.cjs');
const {changeGameStatus,ownerDrafts}=require('./game-lifecycle.cjs');
const {unpublishGame}=require('./game-unpublish.cjs');
const {createEconomy}=require('./economy.cjs');
const {createVerifiedStarterService}=require('./verified-starter-service.cjs');
const {createMog}=require('./mog.cjs');
const {createDirectMessages}=require('./direct-messages.cjs');
const {createCalls}=require('./calls.cjs');
const createHandler=({db,auth:authProvider,clock=Date.now,probe,verifiedFactory=null})=>{
 const root=(n,id)=>db.collection(n).doc(id),now=clock;
 const users=createUserRepository(db,clock);
 // Share concurrent verification only. Every subsequent request still checks revocation.
 const verifying=new Map();
 function verifySession(token){
  const key=crypto.createHash('sha256').update(token).digest('hex');
  if(!verifying.has(key)){
   verifying.set(key,authProvider.verifyIdToken(token,true).finally(()=>verifying.delete(key)));
  }
  return verifying.get(key);
 }
 const follows=createFollowRepository(db,clock);
 const directory=createDirectory(db);
 const creators=createCreatorApplications(db,clock);
 const friendships=createFriendships(db,clock);
 const profiles=createProfiles(db,directory,clock);
 const officialCatalog=createCatalog(db,directory,FieldPath.documentId(),clock,process.env.MOG_PUBLICATION_ENABLED==='1');
 const calls=createCalls(db,{clock});
 const direct=createDirectMessages(db,officialCatalog,FieldPath.documentId(),clock);
 const economy=createEconomy(db,clock),mog=createMog(db,economy,{clock});
 const verifiedGames=verifiedFactory?verifiedFactory(db,economy,{clock}):createVerifiedStarterService({clock});

 const ready=createReadiness(probe||(()=>db.collection('publishedGames').limit(1).select().get()),{clock});
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const idOK=id=>typeof id==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(id);
const id=(x)=>idOK(x)?x:deny('Invalid id');
const d=async ref=>(await ref.get()).data();
const key=pairKey;
const group=async(gid,uid)=>{const ref=root('groups',id(gid)),g=await d(ref);if(!g?.members?.includes(uid))deny('Group not found',404);return [ref,g]};
const friends=async(uid,peer)=>{const pair=await d(root('friendships',key(uid,id(peer))));return pair?.status==='accepted'};
const launchGames=new Set(['afterglow','moss','frost','tile','moon','echo','flare','firefly','fakes','comet','harvest','dock','beat','slide','vault','sudoku','tic-tac-toe','chess','hidden-objects','multiplication-master','tower-stack','2048','block-puzzle','water-sort','word-connect','match-three','snake','bubble-shooter','connect-four','color-flow']);
const prismLevels=Object.freeze({
 '1':{depth:9,ledger:'prism-first-win'},
 '2':{depth:22,ledger:'prism-level-2'},
 '3':{depth:35,ledger:'prism-level-3'}
});
const prismLevel=x=>Object.hasOwn(prismLevels,x??1)?prismLevels[x??1]:deny('Choose Prism level 1–3');
const result=(doc)=>({id:doc.id,...doc.data()});
function project(doc,keys){
 const row=doc.data();
 return {id:doc.id,...Object.fromEntries(keys.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]))};
}
function workspace(row,personal=false){
 if(!row)return null;
 const revision=Number.isSafeInteger(row.revision)?row.revision:0;
 const config=row.config?patchConfig(null,row.config):undefined;
 return personal?{name:row.name,username:row.username,firstName:row.firstName,lastName:row.lastName,bio:row.bio,avatarUrl:row.avatarUrl??null,coins:row.coins,revision,config}:{title:row.title,revision,config};
}
let catalog, catalogUntil=0, catalogFetch;
async function getPublicCatalog(){
 if(catalog&&now()<catalogUntil)return catalog;
 if(!catalogFetch)catalogFetch=(async()=>{
  const list=await db.collection('publishedGames').orderBy('published','desc').limit(25).get();
  catalog={games:list.docs.map(doc=>({id:doc.id,config:patchConfig(null,doc.data().config)}))};
  catalogUntil=now()+30000;
  return catalog;
 })().finally(()=>{catalogFetch=undefined});
 return catalogFetch;
}
async function enforceQuota(uid,path){
 const type=quotaScope(path), ref=root('requestBudgets',uid+'_'+type), time=now(), bucket=Math.floor(time/60000);
 await db.runTransaction(async t=>{
  const prior=(await t.get(ref)).data();const used=prior?.bucket===bucket?prior.used:0;
  if(used>=quotas[type])throw new RequestError('Too many requests. Try again shortly.',429,Math.max(1,Math.ceil(((bucket+1)*60000-time)/1000)));
  t.set(ref,{bucket,used:used+1,expireAt:new Date(time+86400000)});
 });
}
async function getConnections(docs,uid,withNames){
   const connections=docs.map(x=>project(x,['members','status','to']));
   if(withNames){
    const peers=[...new Set(connections.map(x=>x.members.find(y=>y!==uid)).filter(idOK))];
    const names=new Map(peers.length?(await db.getAll(...peers.map(x=>root('users',x)),{fieldMask:['name']})).map(x=>[x.id,x.data()?.name]):[]);
    for(const connection of connections)connection.peerName=names.get(connection.members.find(x=>x!==uid))||null;
   }
 return connections;
}
return async(req,res)=>{
 const started=performance.now(),timings=[];let tick=started;
 const mark=(name)=>{const end=performance.now();timings.push(name+';dur='+Math.round(end-tick));tick=end};
 async function phase(name,operation){
  const start=performance.now();
  try{return await operation()}finally{timings.push(name+';dur='+Math.round(performance.now()-start))}
 }
 const timing=()=>res.set('Server-Timing',[...(req.setupTimings||[]),...timings,'total;dur='+Math.round(performance.now()-started)].join(', '));
 const json=res.json.bind(res);
 res.json=value=>{timing();return json(value)};
 res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');
 try{
  const path=parsePath(req.path);
  if(path==='health-live'||path==='health-ready'){
   if(req.method!=='GET'&&req.method!=='HEAD'){res.set('Allow','GET, HEAD');deny('Use GET',405);}
   const rewardPilot=path==='health-ready'?verifiedGames.pilotReady?.():null;
   const ok=path==='health-live'||await ready()&&rewardPilot!==false,status=ok?200:503;
   if(req.method==='HEAD')return res.status(status).end();
   return res.status(status).json({status:ok?'ok':'unavailable',
    ...(typeof rewardPilot==='boolean'?{rewardPilot:rewardPilot?'ready':'unavailable'}:{})});
  }
  if(path==='public-catalog'){
   if(req.method!=='GET'){res.set('Allow','GET');deny('Use GET',405);}
   const catalog=await getPublicCatalog();
   res.set('Cache-Control','public, max-age=30, s-maxage=30');
   return res.json(catalog);
  }
  const avatarGet=path==='profile-avatar'&&req.method==='GET';
  if(req.method!=='POST'&&!avatarGet){res.set('Allow','POST');deny('Use POST',405);}
  const token=readToken(req.get('authorization'));
  if(!token){res.set('WWW-Authenticate','Bearer');deny('Sign in first',401);}
  const b=avatarGet?{userId:id(new URL(req.url,'http://localhost').searchParams.get('uid'))}:parseRequest(req,path), adminOnly=requiresAdmin(path);
  let auth;
  try{auth=await verifySession(token)}
  catch(error){
   if(['auth/internal-error','auth/insufficient-permission','app/network-error','app/invalid-credential'].includes(error.code))deny('Authentication service unavailable',503);
   if(error.code==='auth/id-token-expired')res.set('X-Kiro-Auth','expired');
   res.set('WWW-Authenticate','Bearer');deny('Invalid sign-in',401);
  }
  mark('token');
  if(auth.email_verified!==true)deny('Verify your email before using Kiro.',403);
  if(adminOnly&&auth.admin!==true)deny('Admin only',403);
  const uid=id(auth.uid), mine=root('users',uid);
  await enforceQuota(uid,path);mark('quota');
  let r={ok:true};
  if(path==='onboarding-status'){const result=await users.status(auth);mark('account');timing();return res.json(result)}
  if(path==='onboarding-complete')return res.json({profile:await users.onboard(auth,b)});
  const profile=await users.load(auth);mark('account');
  if(path==='session-bootstrap'){
   if(!profile?.onboardingComplete){timing();return res.json({complete:false})}
   if(b.compact)return res.json({complete:true,uid,profile:workspace(profile,true),admin:auth.admin===true});
   const [catalog,application]=await Promise.all([b.includeCatalog?officialCatalog.page({limit:20}):undefined,d(root('creatorApplications',uid))]);
   mark('catalog');timing();
   return res.json({complete:true,uid,profile:workspace(profile,true),admin:auth.admin===true,creator:application?.status||'not_applied',catalog});
  }
  if(!profile?.onboardingComplete)deny('Complete your profile first',403);
  if(avatarGet){const image=await profiles.avatar(b.userId);if(!image)deny('Photo unavailable',404);res.set('Content-Type','image/jpeg');return res.status(200).send(Buffer.from(image,'base64'));}
  if(path==='verified-game-status')return res.json(verifiedGames.status(uid));
  if(path==='verified-play-start')return res.json(await verifiedGames.start(uid,b));
  if(path==='verified-play-input')return res.json(await verifiedGames.input(uid,b));
  if(path==='verified-play-finish')return res.json(await verifiedGames.finish(uid,b));
  if(path==='verified-points-claim')return res.json(await verifiedGames.claimBank(uid));
  if(path==='call-current')return res.json(await calls.current(uid));
  if(path==='call-history')return res.json(await calls.history(uid,b.userId));
  if(path==='call-start')return res.json(await calls.start(uid,b));
  if(path==='call-answer')return res.json(await calls.answer(uid,b));
  if(path==='call-end')return res.json(await calls.end(uid,b));
  if(path==='call-token')return res.json(await calls.token(uid,b));
  if(path==='call-media-ready')return res.json(await calls.mediaReady(uid,b));
  if(path==='dm-inbox')return res.json(await direct.inbox(uid,b.cursor));
  if(path==='dm-list')return res.json(await direct.list(uid,b));
  if(path==='dm-send')return res.json(await direct.send(uid,b));
  if(path==='dm-read')return res.json(await direct.read(uid,b));
  if(path==='wallet-summary')return res.json(await economy.summary(uid));
  if(path==='referral-register')return res.json(await economy.refer(uid,b.code));
  if(path==='referral-qualify')return res.json(await economy.qualify(uid));
  if((path==='math-start'||path==='math-claim')&&verifiedGames.status(uid).games.some(g=>g.gameId==='multiplication-master'&&g.builtin))
   deny('Use the shared verified game for Multiplication Master',409);
  if(path==='math-start')return res.json(await economy.startMath(uid,b.difficulty));
  if(path==='math-claim')return res.json(await economy.claimMath(uid,b.sessionId,b.answers));
  if(path==='mog-diagnostics')return res.json(await mog.diagnostics(uid,auth.admin===true));
  if(path==='mog-status')return res.json(await mog.ready(uid,auth.admin===true));
  if(path==='mog-list')return res.json(await mog.list(uid));
  if(path==='mog-version')return res.json(await mog.version(uid,b.projectId,b.version));
  if(path==='mog-recover')return res.json({operation:await mog.recover(uid)});
  if(path==='mog-template-draft')return res.json(await mog.templateDraft(uid,b));
  if(path==='mog-build')return res.json(await mog.build(uid,b,auth.admin===true));
  if(path==='mog-submit'){const posted=await mog.submit(uid,b);officialCatalog.invalidate();return res.json(posted);}
  if(path==='game-drafts')return res.json(await ownerDrafts(db,uid));
  if(['game-draft','game-delete','game-republish'].includes(path)){
   const result=await changeGameStatus(db,uid,b.gameId,path.slice(5),clock);
   officialCatalog.invalidate();
   return res.json(result);
  }
  if(path==='game-unpublish'){const removed=await unpublishGame(db,uid,b.gameId,clock);officialCatalog.invalidate();return res.json(removed);}
  if(path==='mog-submissions')return res.json(await mog.submissions(uid));
  if(path==='mog-review-list')return res.json(await mog.reviewList(auth.admin===true));
  if(path==='mog-review-source')return res.json(await mog.reviewSource(b.id,auth.admin===true));
  if(path==='mog-review')return res.json(await mog.review(uid,b,auth.admin===true));
  if(path==='mog-publications')return res.json(await mog.publications());
  if(path==='mog-publication-source')return res.json(await mog.publicationSource(b.id));
  if(path==='home-data'){
   const [application,saved,published,avatar,catalog]=await Promise.all([
    phase('creator',()=>d(root('creatorApplications',uid))),readPage(mine.collection('saved'),{section:'saved',limit:20},FieldPath.documentId()),
    db.collection('publishedGames').orderBy('published','desc').limit(30).get(),
    profile.avatarUrl?profiles.avatarImage(uid).catch(()=>null):null,
    b.withCatalog?phase('catalog',()=>officialCatalog.page({limit:20})):undefined
   ]);
   mark('data');timing();
   const account=b.compact?{}:{profile:workspace(profile,true),admin:auth.admin===true};
   return res.json({uid,catalog,...account,avatar,creator:application?.status||'not_applied',
    saved:{items:saved.docs.map(x=>x.id),nextCursor:saved.nextCursor},
    published:published.docs.map(x=>({id:x.id,config:patchConfig(null,x.data().config),creatorName:x.data().creatorName}))});
  }
  if(path==='me'&&b.compact===true){
   const application=await d(root('creatorApplications',uid));
   r={uid,profile:workspace(profile,true),admin:auth.admin===true,creator:application?.status||'not_applied'};
  }else if(path==='account-page'){
   const section=b.section;
   const base=section==='friends'?db.collection('friendships').where('members','array-contains',uid):
    section==='groups'?db.collection('groups').where('members','array-contains',uid):mine.collection(section);
   const {docs,nextCursor}=await readPage(base,b,FieldPath.documentId());
   const items=section==='friends'?await getConnections(docs,uid,b.friendNames===true):
    section==='groups'?docs.map(x=>({id:x.id,...workspace(x.data())})):
    section==='saved'?docs.map(x=>x.id):docs.map(x=>project(x,['coins','reason','time']));
   r={section,items,nextCursor};
  }else if(path==='me'){
   const [pending,groups,applications,saved,ledger]=await Promise.all([
    db.collection('friendships').where('members','array-contains',uid).limit(75).get(),
    db.collection('groups').where('members','array-contains',uid).limit(40).get(),db.collection('creatorApplications').doc(uid).get(),
    mine.collection('saved').orderBy('time','desc').limit(200).get(),mine.collection('ledger').orderBy('time','desc').limit(25).get()
   ]);
   const connections=await getConnections(pending.docs,uid,b.friendNames===true);
   r={uid,profile:workspace(profile,true),admin:auth.admin===true,creator:applications.data()?.status||'not_applied',
      saved:saved.docs.map(x=>x.id),friends:connections,
      groups:groups.docs.map(x=>({id:x.id,...workspace(x.data())})),ledger:ledger.docs.map(x=>project(x,['coins','reason','time']))};
  }else if(path==='catalog-page'){
   r=await officialCatalog.page(b);
  }else if(path==='catalog-by-ids'){
   r={games:await officialCatalog.byIds(b.gameIds)};
  }else if(path==='catalog-detail'){
   const game=await officialCatalog.detail(b.gameId,b.knownVersionId);if(!game)deny('Game unavailable',404);r={game};
  }else if(path==='profile-overview'){
   r=await profiles.overview(uid,b.userId);
   if(uid!==b.userId){const published=await db.collection('publishedGames').where('owner','==',b.userId).limit(25).get();r.games=published.docs.map(doc=>({id:doc.id,config:patchConfig(null,doc.data().config)}));}
  }else if(path==='profile-follow-page'){
   if(!await directory.byId(b.userId))deny('Player unavailable',404);
   r=await follows.page(b.userId,b,FieldPath.documentId(),directory);
  }else if(path==='profile-avatar-set'){
   r={avatarUrl:await profiles.setAvatar(uid,b.jpeg)};
  }else if(path==='profile-edit'){
   r={profile:await users.edit(auth,b)};
  }else if(path==='profile'){
   const name=clean(b.name,36);if(name.length<2)deny('Use a display name with at least two characters');
   await mine.set({name,updated:now()},{merge:true});
  }else if(path==='saved-set'){
   const gameId=id(b.gameId);
   if(typeof b.saved!=='boolean')deny('Choose whether to save the game');
   const ref=mine.collection('saved').doc(gameId);
   if(!b.saved)await ref.delete();
   else{
    if(!await officialCatalog.detail(gameId)&&!(await root('publishedGames',gameId).get()).exists)deny('Game not found',404);
    await ref.set({time:now()});
   }
  }else if(path==='search'){
   const person=await directory.byId(b.userId);r={userId:b.userId,name:person?.name||null,profile:person};
  }else if(path==='search-username'){
   r={profile:await directory.byUsername(b.username)};
  }else if(path==='follow-page'){
   r=await follows.page(uid,b,FieldPath.documentId(),directory);
  }else if(path==='follow-status'){
   r=await follows.status(uid,b.userId);
  }else if(path==='follow-set'){
   r=await follows.set(uid,b.userId,b.following);
  }else if(path==='friend-request'){
   r=await friendships.request(uid,b.userId);
  }else if(path==='friend-decision'){
   r=await friendships.change(uid,b.id,b.accept===true?'accept':'decline');
  }else if(path==='friend-change'){
   r=await friendships.change(uid,b.id,b.action);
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
   }else r={messages:(await messages.orderBy('time','desc').limit(40).get()).docs.map(x=>project(x,['sender','text','time'])).reverse()};
  }else if(path==='meeting-list'||path==='meeting-create'||path==='meeting-rsvp'){
   const ref=b.groupId?(await group(b.groupId,uid))[0]:root('friendships',key(uid,id(b.userId)));
   if(!b.groupId&&!await friends(uid,b.userId))deny('Friends only',403);
   const meetings=ref.collection('meetings');
   if(path==='meeting-list'){
    const resultSet=await meetings.where('when','>=',now()).orderBy('when').limit(20).get();
    r={meetings:resultSet.docs.map(x=>project(x,['title','when','attending']))};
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
   if(!await officialCatalog.detail(gameId)&&!(await root('publishedGames',gameId).get()).exists)deny('Choose a published game');
   const date=Math.floor(now()/86400000);
   await root('stories',uid+'_'+date).set({owner:uid,text,gameId,time:now(),expires:now()+86400000});
  }else if(path==='stories'){
   const links=await db.collection('friendships').where('members','array-contains',uid).limit(50).get();
   const authors=[uid,...links.docs.map(x=>x.data()).filter(x=>x.status==='accepted').map(x=>x.members.find(y=>y!==uid))];
   const date=Math.floor(now()/86400000);
   const rows=await db.getAll(...authors.slice(0,25).flatMap(x=>[root('stories',x+'_'+date),root('stories',x+'_'+(date-1))]));
   r={stories:rows.filter(x=>x.exists&&x.data().expires>now()).map(x=>project(x,['text','gameId','time','expires'])).sort((a,b)=>b.time-a.time)};
  }else if(path==='apply-creator'){
   r=await creators.apply(uid,b);
  }else if(path==='creator-status'){
   r={application:await creators.status(uid)};
  }else if(path==='admin-list'){
   if(auth.admin!==true)deny('Admin only',403);
   const apps=await db.collection('creatorApplications').where('status','==','pending').limit(50).get();
   const drafts=await db.collection('drafts').where('status','in',['Submitted','Under Review']).limit(50).get();
   r={applications:apps.docs.map(x=>project(x,['uid','note','status','time','submittedAt','portfolioUrl'])),drafts:drafts.docs.map(x=>project(x,['revision','status','config','time']))};
  }else if(path==='admin-creator'){
   if(auth.admin!==true)deny('Admin only',403);
   r=await creators.review(uid,b.userId,b.approve===true,b.reviewNotes);
  }else if(path==='draft-generate'){
   if((await d(root('creatorApplications',uid)))?.status!=='approved')deny('Creator approval required',403);
   const prompt=clean(b.prompt,400);if(!prompt)deny('Write a game prompt');
   const throttle=root('studioRate',uid);await db.runTransaction(async t=>{
    const last=(await t.get(throttle)).data()?.last||0;if(now()-last<2000)deny('Wait before generating again',429);t.set(throttle,{last:now()});
   });
   const [ref]=b.groupId?await group(b.groupId,uid):[mine];
   const prior=await d(ref);const revision=prior?.revision||0;
   if(revision!==(b.revision??0))deny('Draft changed. Reload before editing.',409);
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
   if((await d(root('games','slide')))?.status!=='approved')deny('Legacy reward game unavailable',404);
   const level=prismLevel(b.level);const ref=mine.collection('gameState').doc(level.ledger==='prism-first-win'?'prism':level.ledger);
   r=await db.runTransaction(async t=>{const previous=(await t.get(ref)).data();const time=now();
    if(previous&&!previous.used&&previous.until>time)return {tiles:previous.tiles,session:previous.session,expires:previous.until};
    const tiles=puzzle(3,level.depth),session=crypto.randomUUID(),until=time+5*60*1000;
    t.set(ref,{tiles,session,until,used:false});return {tiles,session,expires:until}
   });
  }else if(path==='puzzle-claim'){
   if((await d(root('games','slide')))?.status!=='approved')deny('Legacy reward game unavailable',404);
   const level=prismLevel(b.level);const state=mine.collection('gameState').doc(level.ledger==='prism-first-win'?'prism':level.ledger);
   r=await db.runTransaction(async t=>{const session=(await t.get(state)).data();
    if(!session||session.used||session.session!==b.session||session.until<now()||!verify(session.tiles,b.moves))deny('Invalid or expired run',409);
    t.update(state,{used:true});
    // Archived Prism levels stay playable, but Kiro Coins now come only from the current reward policy.
    return {reward:0,retired:true};
   });
  }else deny('Not found',404);
  res.json(r);
 }catch(e){
  const {status,message,retryAfter}=errorResponse(e);
  if(status>=500){console.error('Kiro API operation failed',{route:parsePath(req.path),status});diagnostic('api_operation',e)}
  if(status===429)res.set('Retry-After',String(retryAfter||2));
  res.status(status).json({error:message});
 }
};
};
module.exports={createHandler};
