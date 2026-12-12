'use strict';
const assert=require('node:assert/strict'), {randomUUID}=require('node:crypto');
const functionsRequire=require('node:module').createRequire(require('node:path').resolve(__dirname,'../Backend/functions/package.json'));
const apps=functionsRequire('firebase-admin/app');
const adminAuth=functionsRequire('firebase-admin/auth');
process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099';
const app=apps.initializeApp({projectId:'demo-kiro'});
const admin=adminAuth.getAuth(app);
const db=functionsRequire('firebase-admin/firestore').getFirestore(app);
const root=process.env.KIRO_FIREBASE_ROOT||'http://127.0.0.1:5000';
if (!/^http:\/\/(?:127[.]0[.]0[.]1|localhost):5000$/.test(root) ||
    !/^(?:127[.]0[.]0[.]1|localhost):8081$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')) {
 throw Error('Integration writes require local Firebase emulators');
}
const {neighbors}=require('../Backend/functions/verify.cjs');
const pw='TestOnly-'+randomUUID();
async function identity(method,email){const url='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:'+method+'?key=demo-key';
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:pw,returnSecureToken:true})});
 const b=await r.json();if(!r.ok)throw Error(JSON.stringify(b));return b}
async function registerUnverified(label){const email=label+'-'+randomUUID()+'@example.test';return {email,...await identity('signUp',email)}}
async function verifyAccount(account){
 const root='http://127.0.0.1:9099';
 const origin=root+'/identitytoolkit.googleapis.com/v1/accounts:';
 const send=await fetch(origin+'sendOobCode?key=demo-key',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestType:'VERIFY_EMAIL',idToken:account.idToken})});
 assert.equal(send.status,200,'Verification email request');
 const r=await fetch(root+'/emulator/v1/projects/demo-kiro/oobCodes');
 const code=(await r.json()).oobCodes.find(x=>x.email===account.email&&x.requestType==='VERIFY_EMAIL');
 assert.ok(code?.oobCode,'Emulator did not create an email verification link');
 const apply=await fetch(origin+'update?key=demo-key',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({oobCode:code.oobCode})});
 assert.equal(apply.status,200,'Verification link failed');
 return {email:account.email,...await identity('signInWithPassword',account.email)};
}
async function register(label){const user=await verifyAccount(await registerUnverified(label));await onboard(user);return user}
async function onboard(user){return call(user,'onboarding-complete',{username:'u_'+randomUUID().replace(/-/g,'').slice(0,20),firstName:'Test',lastName:'Player'})}
async function call(user,route,body={},expected=200){
 const headers={'content-type':'application/json'};if(user)headers.authorization='Bearer '+user.idToken;
 const r=await fetch(root+'/api/online/'+route,{method:'POST',headers,body:JSON.stringify(body)});const txt=await r.text();
 assert.equal(r.status,expected,route+': '+txt);
 if(expected===429)assert.ok(Number(r.headers.get('retry-after'))>0);
 return JSON.parse(txt)
}
function solve(initial){
 const goal='1,2,3,4,5,6,7,8,0', start=initial.join(','), prev=new Map([[start,null]]), queue=[initial];
 for(let i=0;i<queue.length;i++){
  const current=queue[i], old=current.join(','), blank=current.indexOf(0);
  if(old===goal){const moves=[];let n=old;while(prev.get(n)!==null){const [parent,move]=prev.get(n);moves.push(move);n=parent}return moves.reverse()}
  for(const j of neighbors(blank,3)){const next=[...current];[next[blank],next[j]]=[next[j],next[blank]];const k=next.join(',');if(!prev.has(k)){prev.set(k,[old,j]);queue.push(next)}}
 }throw Error('Invalid puzzle');
}
(async()=>{
 if(process.env.KIRO_LIFECYCLE_TEST==='1'){
  const owner=await register('owner'),viewer=await register('viewer');
  await require('./game-lifecycle-fixture.cjs')({owner,viewer,call,db});
  return;
 }
 const pendingVerification=await registerUnverified('unverified');
 const denied=(await call(pendingVerification,'me',{},403)).error;
 assert.match(denied,/verify your email/i);
 await call(pendingVerification,'profile',{name:'Not allowed'},403);
 await call(pendingVerification,'saved-set',{gameId:'slide',saved:true},403);
 const verified=await verifyAccount(pendingVerification);
 assert.equal(verified.localId,pendingVerification.localId);
 await call(pendingVerification,'profile',{name:'Stale token'},403);
 await call(verified,'profile',{name:'Verified test'},403);
 await onboard(verified);
 await call(verified,'profile',{name:'Verified test'});
 assert.equal((await call(verified,'me')).profile.name,'Verified test');
 const alice=await register('alice'), bob=await register('bob'), outsider=await register('outsider');
 const duplicate=await verifyAccount(await registerUnverified('duplicate'));
 const aliceProfile=(await call(alice,'onboarding-status')).profile;
 const home=await call(alice,'home-data');assert.equal(home.uid,alice.localId);assert.equal(home.profile.username,aliceProfile.username);assert.deepEqual(home.saved.items,[]);assert.ok(Array.isArray(home.published));
 const legacy=await call(alice,'session-bootstrap',{includeCatalog:true});
 assert.ok(legacy.catalog&&legacy.profile&&legacy.creator);
 const session=await call(alice,'session-bootstrap',{includeCatalog:false,compact:true});
 assert.equal(session.uid,alice.localId);
 assert.equal(session.creator,undefined);assert.equal(session.catalog,undefined);
 const display=await call(alice,'home-data',{compact:true,withCatalog:true});
 assert.deepEqual(display.catalog,legacy.catalog);assert.equal(display.creator,legacy.creator);
 assert.equal(display.profile,undefined);assert.equal(display.admin,undefined);
 await call(duplicate,'home-data',{compact:true,withCatalog:true},403);
 await call(duplicate,'home-data',{},403);
 await call(duplicate,'onboarding-complete',{username:aliceProfile.username.toUpperCase(),firstName:'Other',lastName:'Player'},409);
 await call(duplicate,'onboarding-complete',{username:'u_'+randomUUID().replace(/-/g,'').slice(0,20),firstName:'Other',lastName:'Player',coins:900},400);
 const race1=await verifyAccount(await registerUnverified('race1')),race2=await verifyAccount(await registerUnverified('race2'));
 const raceBody={username:'r_'+randomUUID().replace(/-/g,'').slice(0,20),firstName:'Race',lastName:'Player'};
 const race=await Promise.allSettled([call(race1,'onboarding-complete',raceBody),call(race2,'onboarding-complete',raceBody)]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.match(String(race.find(x=>x.status==='rejected').reason),/Username unavailable/);
 await call(null,'me',{},401);await call(alice,'profile',{name:'Alice Arcade'});await call(bob,'profile',{name:'Bob Builder'});
 await call(alice,'friend-request',{userId:bob.localId});
 const request=(await call(bob,'me')).friends[0];
 await call(alice,'friend-decision',{id:request.id,accept:true},404);
 await call(bob,'friend-decision',{id:request.id,accept:true});
 const nameResult=await call(bob,'me',{friendNames:true});
 assert.equal(nameResult.friends[0].peerName,'Alice Arcade');
 assert.deepEqual((await call(outsider,'me',{friendNames:true})).friends,[]);

 await call(alice,'chat-send',{userId:bob.localId,text:'Try my runner.'});
 assert.equal((await call(bob,'chat-list',{userId:alice.localId})).messages[0].text,'Try my runner.');
 const group=await call(alice,'group-create',{title:'Arcade Club',members:[bob.localId]});
 await call(outsider,'chat-list',{groupId:group.id},404);
 await call(bob,'chat-send',{groupId:group.id,text:'Let us make a sunset runner.'});
 assert.equal((await call(alice,'chat-list',{groupId:group.id})).messages.length,1);
 const meetup=await call(bob,'meeting-create',{groupId:group.id,title:'Playtest together',when:Date.now()+3600000});
 await call(alice,'meeting-rsvp',{groupId:group.id,id:meetup.id,attend:true});
 assert.equal((await call(bob,'meeting-list',{groupId:group.id})).meetings[0].attending.length,2);
 await call(outsider,'meeting-list',{groupId:group.id},404);
 await call(alice,'story-post',{text:'Beat my score!',gameId:'afterglow'});
 assert.equal((await call(bob,'stories')).stories[0].text,'Beat my score!');
 assert.equal((await call(outsider,'stories')).stories.length,0);
 await call(bob,'draft-generate',{prompt:'Make it neon'},403);
 await call(bob,'apply-creator',{note:'I want to make runners with friends.'});
 await call(alice,'admin-creator',{userId:bob.localId,approve:true},403);
 await admin.setCustomUserClaims(alice.localId,{admin:true});
 alice.idToken=(await identity('signInWithPassword',alice.email)).idToken;
 await call(alice,'admin-creator',{userId:bob.localId,approve:true});
 const first=await call(bob,'draft-generate',{groupId:group.id,prompt:'Make a sunset runner with double jumps',revision:0});
 assert.equal(first.config.theme,'sunset');assert.equal(first.config.jumps,2);assert.equal(first.revision,1);
 await new Promise(resolve=>setTimeout(resolve,2050));
 const next=await call(bob,'draft-generate',{groupId:group.id,prompt:'Make obstacles faster',revision:1});assert.equal(next.config.speed,275);
 const draft=await call(bob,'draft-submit',{groupId:group.id});
 await call(alice,'draft-review',{id:draft.id,status:'Approved'},409);
 await call(alice,'draft-review',{id:draft.id,status:'Under Review'});
 await call(alice,'draft-review',{id:draft.id,status:'Approved'});
 assert.ok((await call(bob,'published')).games.some(x=>x.id===draft.id));
 const collaboratorGames=await call(alice,'my-games');
 assert.ok(collaboratorGames.games.some(x=>x.id===draft.id),'Group game missing from the collaborator profile');
 assert.ok((await call(bob,'my-games')).games.some(x=>x.id===draft.id));
 assert.equal((await call(outsider,'my-games')).games.length,0);
 await call(bob,'saved-set',{gameId:'slide',saved:true});
 assert.deepEqual((await call(bob,'me')).saved,['slide']);
 assert.deepEqual((await call(outsider,'me')).saved,[]);
 await call(bob,'saved-set',{gameId:'not-a-real-game',saved:true},404);
 await call(bob,'saved-set',{gameId:'slide',saved:false});
 assert.deepEqual((await call(bob,'me')).saved,[]);
 const wrong=await call(outsider,'math-start',{difficulty:'easy'});
 const math=await call(bob,'math-start',{difficulty:'hard'}),answers=math.questions.map(q=>q[0]*q[1]);
 const restored=await call(bob,'math-start',{difficulty:'easy'});
 assert.equal(restored.sessionId,math.sessionId);assert.equal(restored.mode,'hard');assert.deepEqual(restored.questions,math.questions);
 const persisted=(await db.doc('users/'+bob.localId+'/economy/mathChallenge').get()).data();
 assert.deepEqual(persisted.questions,math.questions.flat());
 await call(outsider,'math-claim',{sessionId:math.sessionId,answers},409);
 await call(bob,'math-claim',{sessionId:math.sessionId,answers},409);
 await new Promise(resolve=>setTimeout(resolve,8100));
 const claim=()=>call(bob,'math-claim',{sessionId:math.sessionId,answers});
 const both=await Promise.all([claim(),claim()]);
 assert.ok(both.every(x=>x.reward===5&&x.coins===5));
 assert.equal(both.filter(x=>x.alreadyClaimed).length,1);
 const profile=await call(bob,'me');assert.equal(profile.profile.coins,5);assert.equal(profile.ledger.length,1);
 assert.equal(profile.ledger[0].coins,5);
 const incorrect=await call(outsider,'math-claim',{sessionId:wrong.sessionId,answers:Array(10).fill(0)});
 assert.equal(incorrect.correct,0);assert.equal(incorrect.reward,0);assert.equal(incorrect.coins,0);
 const puzzle=await call(bob,'puzzle-start');await call(bob,'puzzle-claim',{session:puzzle.session,moves:[-1]},409);
 const moves=solve(puzzle.tiles);const retired=await call(bob,'puzzle-claim',{session:puzzle.session,moves});
 assert.equal(retired.reward,0);assert.equal(retired.retired,true);
 await call(bob,'puzzle-claim',{session:puzzle.session,moves},409);
 const stillFive=await call(bob,'puzzle-start',{level:3});
 await call(outsider,'puzzle-claim',{level:3,session:stillFive.session,moves:solve(stillFive.tiles)},409);
 assert.equal((await call(bob,'puzzle-claim',{level:3,session:stillFive.session,moves:solve(stillFive.tiles)})).reward,0);
 assert.equal((await call(bob,'me')).profile.coins,5);
 const remainder=60000-Date.now()%60000;
 if(remainder<1000)await new Promise(resolve=>setTimeout(resolve,remainder+25));
 await db.collection('requestBudgets').doc(outsider.localId+'_mutate').set({bucket:Math.floor(Date.now()/60000),used:50});
 await call(outsider,'profile',{name:'Outsider'},429);
 assert.equal((await call(outsider,'me')).profile.name,'Test Player');
 console.log('PASS: Firebase Auth, profile, friend acceptance, DM/group access, Stories, creator/admin review, shared versioning, publication, saved-game isolation, the verified multiplication challenge, retired Prism rewards, batched peer names, and quota enforcement.');
})().catch(e=>{console.error(e);process.exitCode=1});
