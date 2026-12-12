'use strict';
const {createHash}=require('node:crypto');
const {deny}=require('./request.cjs');
const {hash:catalogueHash}=require('./economy.cjs');
const {createDinoRewardVerifier}=require('./dino-proof.cjs');
const {TEMPLATE}=require('./mog-dino-template.cjs');
const {FRAME_VERSION,CSP_SCRIPT,createVerifiedDinoCreatorFrame}=require('./mog-dino-verified-frame.cjs');

const creatorGame=/^mog-[a-f0-9]{64}$/;
const identifier=/^[A-Za-z0-9_-]{1,128}$/;
const digest=/^[a-f0-9]{64}$/;
const hash=x=>createHash('sha256').update(x).digest('hex');
const match=(re,x)=>typeof x==='string'&&x.trim()===x&&re.test(x);
const active=x=>x?.accountStatus==='active'&&x.onboardingComplete===true;

// Projection only. Caller owns approval; this does not confer eligibility.
function creatorDinoVersionMetadata(built){
 return {frameVersion:FRAME_VERSION,templateId:TEMPLATE.id,scriptCsp:CSP_SCRIPT,
  artifactSourceHash:built.artifact.sourceHash,verifierRuntimeHash:built.verifierRuntimeHash,
  registration:built.registration};
}

function createMogDinoVerifierAdapter(db,{enabled=false,clock=Date.now,newId,newSeed,compiler}={}){
 const frame=enabled?(compiler||createVerifiedDinoCreatorFrame()):null;
 const unavailable=()=>deny('Creator verified Dino is unavailable',404);
 const user=uid=>db.collection('users').doc(uid);
 const games=gid=>db.collection('games').doc(gid);
 const read=(tx,ref)=>(tx?tx.get(ref):ref.get()).then(s=>s.data());
 async function canonical(tx,gameId){
  if(!frame||!match(creatorGame,gameId))return null;
  const rule=games(gameId),game=await read(tx,rule),versionId=game?.activeVersionId;
  if(game?.status!=='approved'||game.source!=='creator'||!match(identifier,game.ownerUid)||!match(identifier,versionId))return null;
  const [version,owner]=await Promise.all([read(tx,rule.collection('versions').doc(versionId)),read(tx,user(game.ownerUid))]);
  const metadata=version?.creatorDino,reg=metadata?.registration;
  if(!active(owner)||version?.gameId!==gameId||String(version.versionNumber)!==versionId||version.authorUid!==game.ownerUid||
     metadata?.approval!=='server-approved-v1'||metadata.frameVersion!==FRAME_VERSION||metadata.templateId!==TEMPLATE.id||metadata.scriptCsp!==CSP_SCRIPT||
     metadata.verifierRuntimeHash!==TEMPLATE.runtimeHash||!match(digest,metadata.artifactSourceHash)||
     reg?.gameId!==gameId||reg.versionId!==versionId||reg.ownerUid!==game.ownerUid||!match(identifier,reg.projectId)||
     !match(digest,reg.bindingHash)||reg.sourceHash!==TEMPLATE.templateHash||reg.verifierId!==TEMPLATE.verifierId||reg.status!=='not_activated')return null;
  const publicationId=version.config?.publicationId;
  if(!match(digest,publicationId)||version.config?.engine!=='mog-html-v1'||version.runtimeEntry!=='isolated-mog:'+publicationId||
     gameId!=='mog-'+catalogueHash(game.ownerUid,reg.projectId))return null;
  const publication=await read(tx,db.collection('mogPublications').doc(publicationId));
  if(publication?.status!=='published'||publication.gameId!==gameId||publication.ownerUid!==game.ownerUid||
    publication.projectId!==reg.projectId||String(publication.version)!==versionId||
    typeof publication.sourceHtml!=='string'||Buffer.byteLength(publication.sourceHtml)>120000||
    publication.sourceHash!==version.config.sourceHash||catalogueHash(publication.sourceHtml)!==publication.sourceHash||
    hash(publication.sourceHtml)!==metadata.artifactSourceHash)return null;
  let built;
  try{
   built=frame.build({gameId,versionId,ownerUid:game.ownerUid,projectId:reg.projectId},reg.spec);
  }catch{return null;}
  if(built.registration.bindingHash!==reg.bindingHash||built.artifact.sourceHash!==metadata.artifactSourceHash||
     built.verifierRuntimeHash!==metadata.verifierRuntimeHash||built.scriptCsp!==metadata.scriptCsp||
     built.artifact.html!==publication.sourceHtml)return null;
  return {gameId,versionId,verifierId:TEMPLATE.verifierId,sourceHash:metadata.artifactSourceHash,bindingHash:reg.bindingHash};
 }
 async function getVerifier(gameId){
  const current=await canonical(null,gameId);if(!current)unavailable();
  return createDinoRewardVerifier(db,current,{clock,newId,newSeed,authorizeCreator:async(tx,registration)=>{
   const next=await canonical(tx,gameId);
   return !!next&&next.versionId===registration.versionId&&next.sourceHash===registration.sourceHash&&next.bindingHash===registration.bindingHash;
  }});
 }
 return Object.freeze({
  issue:async(uid,gameId)=>(await getVerifier(gameId)).issue(uid),
  verify:async(uid,gameId,sessionId,proof)=>(await getVerifier(gameId)).verify(uid,sessionId,proof)
 });
}
module.exports={creatorDinoVersionMetadata,createMogDinoVerifierAdapter};
