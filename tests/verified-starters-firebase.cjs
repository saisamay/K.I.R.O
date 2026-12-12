'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createRequire}=require('node:module');
const {resolve}=require('node:path');
if(process.env.GCLOUD_PROJECT!=='demo-kiro'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8081'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.KIRO_VERIFIED_STARTERS!=='1')throw Error('Local demo-kiro Auth and Firestore only');
const req=createRequire(resolve(__dirname,'../Backend/functions/package.json'));
const {initializeApp,deleteApp}=req('firebase-admin/app');
const {getAuth}=req('firebase-admin/auth');
const {getFirestore}=req('firebase-admin/firestore');
const express=req('express');
const {createHandler}=require('../Backend/functions/handler.cjs');
const {createStarterFactory}=require('../Backend/functions/verified-starter-bootstrap.cjs');
const {createDinoSimulation,MAX_TICKS,COOLDOWN_MS}=require('../Backend/functions/dino-proof.cjs');
const {MAX_TURNS}=require('../Backend/functions/canopy-proof.cjs');
const {PACE_MS}=require('../Backend/functions/canopy-runtime.cjs');
const app=initializeApp({projectId:'demo-kiro'});
const auth=getAuth(app),db=getFirestore(app);
let time=Date.now();
const handler=createHandler({db,auth,clock:()=>time,verifiedFactory:createStarterFactory()});
const api=express();
api.post('/api/online/:route',express.json(),handler);
const setup=async name=>{
 const email=name+'-'+randomUUID()+'@example.test',password='QA-only-'+randomUUID();
 const {uid}=await auth.createUser({email,password,emailVerified:true});
 const signin=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 assert.equal(signin.status,200);
 return {uid,token:(await signin.json()).idToken};
};
async function main(){
 const server=await new Promise(r=>{const s=api.listen(0,'127.0.0.1',()=>r(s));});
 const call=async(account,route,body={},expected=200)=>{
  const headers={'content-type':'application/json'};
  if(account)headers.authorization='Bearer '+account.token;
  const result=await fetch('http://127.0.0.1:'+server.address().port+'/api/online/'+route,{method:'POST',headers,body:JSON.stringify(body)});
  const value=await result.json();assert.equal(result.status,expected,route+': '+JSON.stringify(value));
  return value;
 };
 try{
  const owner=await setup('starter-owner'),peer=await setup('starter-peer');
  for(const a of [owner,peer])await call(a,'onboarding-complete',{username:'qa_'+randomUUID().replace(/-/g,'').slice(0,16),firstName:'Demo',lastName:'Player'});
  const row=db.collection('users').doc(owner.uid);
  const before=(await row.get()).data().coins;
  const initial=await call(owner,'verified-game-status');
  assert.deepEqual(initial.games.map(x=>x.gameId).sort(),['canopy-climb','dino-run-starter']);
  assert.deepEqual([initial.pointsPerCoin,initial.carryAcrossRounds],[500,true]);
  await call(null,'verified-game-status',{},401);
  const start=(gameId)=>call(owner,'verified-play-start',{gameId,operationId:randomUUID()}).then(x=>x.challenge);
  await call(owner,'verified-play-start',{gameId:'unknown-template',operationId:randomUUID()},404);
  let board;
  for(let attempt=0;attempt<12;attempt++){
   let state=await start('canopy-climb');
   const ref={gameId:state.gameId,sessionId:state.sessionId};
   if(attempt===0){
    await call(peer,'verified-play-input',{...ref,index:0},404);
    await call(owner,'verified-play-finish',{...ref,proof:{score:500}},400);
   }
   for(let index=0;index<MAX_TURNS&&!state.finished;index++){
    time+=PACE_MS;
    state=(await call(owner,'verified-play-input',{...ref,index})).state;
   }
   if(state.winner==='player'){
    board=(await call(owner,'verified-play-finish',{...ref,proof:{}})).result;
    const duplicate=(await call(owner,'verified-play-finish',{...ref,proof:{}})).result;
    assert.equal(duplicate.alreadyClaimed,true);
    break;
   }
   await call(owner,'verified-play-finish',{...ref,proof:{}},404);
  }
  assert.ok(board,'Expected a completed Snakes & Ladders win within the daily round limit');
  assert.deepEqual([board.points,board.reward,board.pendingPoints],[100,0,100]);
  let points=board.points;
  for(let i=0;i<10&&points<500;i++){
   const runner=await start('dino-run-starter'), sim=createDinoSimulation(runner.seed);
   const ref={gameId:runner.gameId,sessionId:runner.sessionId};
   let frame;
   for(let n=0;n<MAX_TICKS;n++){frame=sim.step(false);if(frame.done||frame.finish)break;}
   assert.ok(frame.endTick||frame.tick);
   const proof={endTick:frame.endTick||frame.tick,jumps:[]};
   time+=Math.ceil(proof.endTick*1000/60)+1000;
   if(i===0){
    await call(owner,'verified-play-finish',{...ref,proof:{...proof,score:9000}},400);
    await call(peer,'verified-play-finish',{...ref,proof},404);
   }
   const actual=(await call(owner,'verified-play-finish',{...ref,proof})).result;
   assert.ok(actual.points>0);points+=actual.points;
   assert.equal(actual.pendingPoints,points%500);
   assert.equal(actual.coins,before+Math.floor(points/500));
   assert.equal((await call(owner,'verified-play-finish',{...ref,proof})).result.alreadyClaimed,true);
   time+=COOLDOWN_MS;
  }
  assert.ok(points>=500);
  const wallet=(await row.get()).data().coins;
  assert.equal(wallet,before+Math.floor(points/500));
  const ledger=await row.collection('ledger').get();
  assert.equal(ledger.docs.filter(d=>d.data().reason==='Verified game points').length,1);
  console.log('PASS: real emulator Auth/API/Firestore; both games bank points across rounds, pay once at 500, and reject wrong accounts and invalid fields.');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await deleteApp(app);}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
