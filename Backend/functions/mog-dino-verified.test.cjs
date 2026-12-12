'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {hash}=require('./economy.cjs');
const {createDinoSimulation,HZ}=require('./dino-fixed-runtime.cjs');
const {CSP_SCRIPT,scriptCsp,createVerifiedDinoCreatorFrame}=require('./mog-dino-verified-frame.cjs');
const {creatorDinoVersionMetadata,createMogDinoVerifierAdapter}=require('./mog-dino-verifier-adapter.cjs');

const ownerUid='owner-01',projectId='project-01',versionId='1',player='pilot';
const gameId='mog-'+hash(ownerUid,projectId);
const publicationId='a'.repeat(64),gamePath='games/'+gameId,versionPath=gamePath+'/versions/1',published='mogPublications/'+publicationId;
const identity={ownerUid,projectId,gameId,versionId};
const design={rulesetId:'dino-run-starter',rulesetVersion:'v1',title:'First & forest',instructions:'Jump.',
 art:{background:'#38521a',palette:['#9bde22'],sprite:Array(8).fill('00000000')},
 levels:[{presetId:'district',name:'Jungle',instructions:'Tap.'}]};
const compiler=createVerifiedDinoCreatorFrame();
const built=compiler.build(identity,design);

function dbFixture(){
 const active={accountStatus:'active',onboardingComplete:true,coins:10};
 const contentHash=hash(built.artifact.html);
 const rows=new Map([
  ['users/'+ownerUid,active],['users/'+player,active],
  [gamePath,{ownerUid,activeVersionId:'1',status:'approved',source:'creator'}],
  [versionPath,{gameId,authorUid:ownerUid,versionNumber:1,runtimeEntry:'isolated-mog:'+publicationId,
   config:{engine:'mog-html-v1',publicationId,sourceHash:contentHash},
   creatorDino:{...creatorDinoVersionMetadata(built),approval:'server-approved-v1'}}],
  [published,{gameId,ownerUid,projectId,version:1,status:'published',sourceHtml:built.artifact.html,sourceHash:contentHash}]
 ]);
 const snap=(id)=>({data:()=>structuredClone(rows.get(id))});
 const col=base=>({doc:id=>{const path=base+'/'+id;return {path,collection:part=>col(path+'/'+part),get:async()=>snap(path)};}});
 let revokeDuringTransaction=false;
 const db={collection:col,runTransaction:fn=>fn({
  get:async(ref)=>revokeDuringTransaction&&ref.path===gamePath?{data:()=>({...rows.get(ref.path),status:'archived'})}:snap(ref.path),
  create(ref,value){assert.ok(!rows.has(ref.path));rows.set(ref.path,structuredClone(value));},
  set(ref,value,options){rows.set(ref.path,structuredClone(options?.merge?{...rows.get(ref.path),...value}:value));}
 })};
 return {db,rows,revoke(){revokeDuringTransaction=true;}};
}

test('compiled visual variations have one exact script CSP hash and distinct canonical source digests',()=>{
 const other=compiler.build({...identity,versionId:'2'},{...design,title:'Rainy & run',instructions:'Hop over water.',art:{...design.art,background:'#ddaa55',palette:['#44bb88'],sprite:Array(8).fill('0.0.0.0.')},levels:[{presetId:'district',name:'River',instructions:'Ready?'}]});
 assert.equal(scriptCsp(built.artifact.html),CSP_SCRIPT);
 assert.equal(scriptCsp(other.artifact.html),CSP_SCRIPT);
 assert.notEqual(built.artifact.sourceHash,other.artifact.sourceHash);
 assert.notEqual(built.registration.bindingHash,other.registration.bindingHash);
 assert.match(built.artifact.html,/data-sky="#38521a"/);
 assert.match(built.artifact.html,/sourceHash!==packet\.approvedSourceHash/);
 assert.doesNotMatch(built.artifact.html,/gameHost|localStorage|XMLHttpRequest|fetch\(/);
});

test('private adapter binds authorized active version, yields replay-only receipt, and leaves wallet untouched',async()=>{
 const {db,rows}=dbFixture();let time=2000;
 const m=createMogDinoVerifierAdapter(db,{enabled:true,clock:()=>time,newSeed:()=>108,newId:()=>'dino-run-id'});
 await assert.rejects(createMogDinoVerifierAdapter(db).issue(player,gameId),{status:404});
 const challenge=await m.issue(player,gameId);
 assert.equal(challenge.sourceHash,built.artifact.sourceHash);
 assert.equal(challenge.bindingHash,built.registration.bindingHash);
 assert.equal(challenge.tickRate,HZ);
 const sim=createDinoSimulation(challenge.seed);while(!sim.snapshot().finish)sim.step(false);
 const proof={endTick:sim.snapshot().tick,jumps:[]};time+=Math.ceil(proof.endTick*1000/HZ);
 await assert.rejects(m.verify(player,gameId,challenge.sessionId,{...proof,score:999999}),{status:400});
 const receipt=await m.verify(player,gameId,challenge.sessionId,proof);
 assert.equal(receipt.points,sim.snapshot().score);
 assert.equal((await m.verify(player,gameId,challenge.sessionId,proof)).alreadyVerified,true);
 assert.equal(rows.get('users/'+player).coins,10);
 assert.equal([...rows.keys()].some(k=>k.includes('wallet')||k.includes('ledger')),false);
 rows.set(gamePath,{...rows.get(gamePath),activeVersionId:'2'});
 await assert.rejects(m.verify(player,gameId,challenge.sessionId,proof),{status:404});
});
test('tampered or unapproved bytes, foreign owner, or in-transaction archival all fail closed',async()=>{
 for(const change of [
  ({rows})=>rows.set(published,{...rows.get(published),sourceHtml:built.artifact.html.replace('First','Changed')}),
  ({rows})=>rows.set(versionPath,{...rows.get(versionPath),creatorDino:{...rows.get(versionPath).creatorDino,approval:'submitted'}}),
  ({rows})=>rows.set(versionPath,{...rows.get(versionPath),authorUid:'other'}),
  ({rows})=>rows.set('users/'+ownerUid,{...rows.get('users/'+ownerUid),accountStatus:'inactive'}),
  fixture=>fixture.revoke()
 ]){
  const fixture=dbFixture();change(fixture);
  const api=createMogDinoVerifierAdapter(fixture.db,{enabled:true,newSeed:()=>108,newId:()=>'dino-run-id'});
  await assert.rejects(api.issue(player,gameId),{status:404});
  assert.equal([...fixture.rows.keys()].some(k=>k.includes('verifiedPointRuns')),false);
 }
});
