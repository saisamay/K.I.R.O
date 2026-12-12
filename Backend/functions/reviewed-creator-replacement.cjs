'use strict';
const {createHash}=require('node:crypto');
const {hash}=require('./economy.cjs');
const {approved}=require('./verified-starter-bootstrap.cjs');

const CONTRACT='reviewed-creator-starter-v1';
const mappings=Object.freeze({
 'dino-run-starter':Object.freeze({...approved['dino-run-starter'],coverId:'dino-run-starter'}),
 'canopy-climb':Object.freeze({...approved['canopy-climb'],coverId:'snakes-ladders-starter'})
});
const gameId=x=>typeof x==='string'&&/^mog-[a-f0-9]{64}$/.test(x)&&x.length===68;
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&x===x.trim();
const username=x=>typeof x==='string'&&/^[a-z0-9_]{3,24}$/.test(x)&&x===x.trim();
const version=x=>typeof x==='string'&&/^[1-9]\d{0,3}$/.test(x)&&x===x.trim();
const sha=x=>createHash('sha256').update(x).digest('hex');
const bad=message=>{throw new Error('Reviewed replacement: '+message);};
const exact=(x,n)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===n;

function request(input){
 if(!exact(input,4)||!gameId(input.gameId)||!username(input.expectedOwner)||!version(input.expectedVersion)||!Object.hasOwn(mappings,input.edition))bad('provide exact game ID, owner username, active version, and reviewed edition');
 return {gameId:input.gameId,expectedOwner:input.expectedOwner,expectedVersion:input.expectedVersion,edition:input.edition};
}

// Catalog/API callers may use this as a structural allowlist. Never infer a
// replacement from the game title, owner text, creator prompt or thumbnail.
function reviewedReplacement(game,id,v){
 const m=v?.reviewedReplacement, entry=typeof m?.edition==='string'&&Object.hasOwn(mappings,m.edition)?mappings[m.edition]:null;
 if(!entry||!gameId(id)||game?.status!=='approved'||game.source!=='creator'||v.gameId!==id||v.authorUid!==game.ownerUid||
    String(v.versionNumber)!==game.activeVersionId||m.contract!==CONTRACT||m.gameId!==id||m.ownerUid!==game.ownerUid||
    m.versionId!==game.activeVersionId||!version(m.previousVersionId)||Number(m.previousVersionId)+1!==Number(m.versionId)||
    typeof m.coverHash!=='string'||m.coverHash.length!==64||!/^[a-f0-9]{64}$/.test(m.coverHash)||
    m.sourceHash!==entry.sourceHash||m.verifierId!==entry.verifierId||m.coverId!==entry.coverId||
    v.runtimeEntry!=='reviewed-starter:'+m.edition||v.config?.engine!==CONTRACT||v.config?.sourceHash!==entry.sourceHash)return null;
 return {edition:m.edition,coverId:entry.coverId,sourceHash:entry.sourceHash,verifierId:entry.verifierId};
}

function checkedAssets(edition,loadReviewedAsset){
 const asset=loadReviewedAsset(edition,mappings[edition].file);
 if(!Buffer.isBuffer(asset?.html)||asset.html.length<1||asset.html.length>120000||sha(asset.html)!==mappings[edition].sourceHash)bad('reviewed source digest mismatch');
 if(!Buffer.isBuffer(asset?.cover)||asset.cover.length<12||asset.cover.length>450000||
    asset.cover.toString('ascii',0,4)!=='RIFF'||asset.cover.toString('ascii',8,12)!=='WEBP')bad('approved cover asset missing or invalid');
 return {coverHash:sha(asset.cover),html:asset.html.toString("utf8")};
}

// Rollout composition owns the db handle. The CLI exposes this mutation only
// in the loopback emulator. No current publishing routes import this module.
async function migrateReviewedCreatorGames(db,inputs,{apply=false,loadReviewedAsset,clock=Date.now}={}){
 if(!Array.isArray(inputs)||inputs.length<1||inputs.length>2||typeof loadReviewedAsset!=='function')bad('one or two explicit replacements and a trusted asset loader required');
 const plan=inputs.map(request);
 if(new Set(plan.map(p=>p.gameId)).size!==plan.length||new Set(plan.map(p=>p.edition)).size!==plan.length)bad('duplicate game or edition');
 const now=clock();if(!Number.isSafeInteger(now)||now<0)bad('invalid clock');
 for(const p of plan)Object.assign(p,checkedAssets(p.edition,loadReviewedAsset));
 return db.runTransaction(async tx=>{
  const read=ref=>tx.get(ref).then(s=>s.data());
  const checked=[];
  for(const p of plan){
   const gameRef=db.collection('games').doc(p.gameId);
   const g=await read(gameRef);
   if(g?.status!=='approved'||g.source!=='creator'||!uid(g.ownerUid)||g.activeVersionId!==p.expectedVersion)bad('canonical active version changed');
   const previous=gameRef.collection('versions').doc(p.expectedVersion),newId=String(Number(p.expectedVersion)+1);
   const target=gameRef.collection('versions').doc(newId),audit=gameRef.collection('reviewedReplacements').doc(newId);
   const [owner,old,existing,receipt]=await Promise.all([
    read(db.collection('users').doc(g.ownerUid)),read(previous),read(target),read(audit)
   ]);
   if(owner?.username!==p.expectedOwner||owner.accountStatus!=='active'||owner.onboardingComplete!==true)bad('expected active creator account does not own the game');
   if(existing||receipt)bad('next immutable version already exists');
   if(old?.gameId!==p.gameId||old.authorUid!==g.ownerUid||String(old.versionNumber)!==p.expectedVersion||
      old.config?.engine!=='mog-html-v1'||!/^[a-f0-9]{64}$/.test(old.config?.publicationId||'')||
      old.runtimeEntry!=='isolated-mog:'+old.config.publicationId)bad('prior version is not the expected creator publication');
   const publication=await read(db.collection('mogPublications').doc(old.config.publicationId));
   if(publication?.status!=='published'||publication.gameId!==p.gameId||publication.ownerUid!==g.ownerUid||
      String(publication.version)!==p.expectedVersion||typeof publication.sourceHtml!=='string'||Buffer.byteLength(publication.sourceHtml)>120000||
      old.config.sourceHash!==publication.sourceHash||hash(publication.sourceHtml)!==publication.sourceHash||
      !uid(publication.projectId)||'mog-'+hash(g.ownerUid,publication.projectId)!==p.gameId)bad('prior publication identity/source changed');
   const project=db.collection('users').doc(g.ownerUid).collection('mogProjects').doc(publication.projectId);
   const draft=project.collection('versions').doc(newId);
   const [currentProject,nextDraft]=await Promise.all([read(project),read(draft)]);
   if(!currentProject||currentProject.status==='deleted'||String(currentProject.version)!==p.expectedVersion||nextDraft)bad('creator project version changed');
   const kit=mappings[p.edition];
   const marker={contract:CONTRACT,gameId:p.gameId,ownerUid:g.ownerUid,versionId:newId,previousVersionId:p.expectedVersion,
    edition:p.edition,sourceHash:kit.sourceHash,verifierId:kit.verifierId,coverId:kit.coverId,coverHash:p.coverHash};
   const next={gameId:p.gameId,authorUid:g.ownerUid,versionNumber:Number(newId),runtimeEntry:'reviewed-starter:'+p.edition,
    config:{engine:CONTRACT,sourceHash:kit.sourceHash},reviewedReplacement:marker,createdAt:now};
   if(!reviewedReplacement({...g,activeVersionId:newId},p.gameId,next))bad('new version is inconsistent');
   checked.push({gameRef,target,audit,next,marker,project,draft,projectId:publication.projectId,html:p.html,
    title:g.title,expectedOwner:p.expectedOwner,priorPublicationId:old.config.publicationId});
  }
  // All reads/preflight checks above complete before either requested game changes.
  if(apply)for(const c of checked){
   tx.create(c.target,c.next);
   tx.create(c.audit,{...c.marker,projectId:c.projectId,priorPublicationId:c.priorPublicationId,migratedAt:now});
   tx.create(c.draft,{html:c.html,prompt:'Continue refining '+c.title,provider:'kiro-reviewed',model:'starter-v1',createdAt:now,validation:'reviewed'});
   tx.set(c.project,{version:Number(c.marker.versionId),status:'published',updatedAt:now},{merge:true});
   tx.set(c.gameRef,{activeVersionId:c.marker.versionId},{merge:true});
  }
  return {applied:apply,games:checked.map(c=>({title:c.title,expectedOwner:c.expectedOwner,...c.marker}))};
 });
}
module.exports={CONTRACT,mappings,reviewedReplacement,migrateReviewedCreatorGames};
