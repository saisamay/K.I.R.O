'use strict';
const {deny}=require('./request.cjs');
const {hash}=require('./economy.cjs');
const {reviewedReplacement}=require('./reviewed-creator-replacement.cjs');

async function ownerDrafts(db, uid) {
 const limit=20;
 const rows=await db.collection('games').where('ownerUid','==',uid).where('status','==','draft').where('ownerDraft','==',true)
  .select('title','draftProjectId').limit(limit+1).get();
 return {games:rows.docs.slice(0,limit).map(doc=>{
  const {title,draftProjectId}=doc.data();
  return {id:doc.id,title:typeof title==='string'?title.slice(0,80):'Untitled game',projectId:typeof draftProjectId==='string'?draftProjectId:null};
 }),truncated:rows.docs.length>limit};
}

async function changeGameStatus(db, uid, id, action, clock=Date.now, publishingEnabled=process.env.MOG_PUBLICATION_ENABLED==='1') {
 const target={draft:'draft',delete:'deleted',republish:'approved'}[action];
 if(!target)deny('Unknown game action');
 const game=db.collection('games').doc(id);
 const projectRef=projectId=>db.collection('users').doc(uid).collection('mogProjects').doc(projectId);
 const result=await db.runTransaction(async tx=>{
  const g=(await tx.get(game)).data();
  if(!g||g.ownerUid!==uid)deny('Game unavailable',404);
  if(g.status==='draft'&&g.ownerDraft!==true)deny('Game unavailable',409);
  if(g.status===target)return {projectId:g.draftProjectId};
  if(!['draft','approved'].includes(g.status)||action==='republish'&&g.status!=='draft')deny('Game unavailable',409);
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(g.activeVersionId||''))deny('Game version unavailable',409);
  const version=(await tx.get(game.collection('versions').doc(g.activeVersionId))).data();
  if(!version||version.authorUid!==uid||version.gameId!==id||String(version.versionNumber)!==g.activeVersionId)deny('Game version unavailable',409);
  const now=clock();
  let projectId=null;
  const reviewed=reviewedReplacement({...g,status:'approved'},id,version);
  if(reviewed){
   const audit=(await tx.get(game.collection('reviewedReplacements').doc(g.activeVersionId))).data();
   projectId=audit?.projectId;
   if(typeof projectId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(projectId)||id!=='mog-'+hash(uid,projectId)||
      audit.ownerUid!==uid||audit.gameId!==id||audit.versionId!==g.activeVersionId||audit.sourceHash!==reviewed.sourceHash)
    deny('Game version unavailable',409);
   const project=projectRef(projectId),saved=(await tx.get(project)).data();
   if(!saved||saved.status==='deleted')deny('Project unavailable',409);
   if(action==='republish'&&!publishingEnabled)deny('Publishing unavailable',403);
   if(action==='delete')tx.set(project,{status:'deleted',version:saved.version,deletedAt:now});
   else tx.update(project,{status:action==='republish'?'published':target,updatedAt:now});
  }else if(g.source==='creator'){
   const pubId=version.config?.publicationId;
   if(!/^[a-f0-9]{64}$/.test(pubId||'')||version.config.engine!=='mog-html-v1'||version.runtimeEntry!=='isolated-mog:'+pubId)deny('Game version unavailable',409);
   const pub=db.collection('mogPublications').doc(pubId),sub=db.collection('mogSubmissions').doc(pubId);
   const [p,s]=await Promise.all([tx.get(pub),tx.get(sub)]).then(docs=>docs.map(doc=>doc.data()));
   projectId=p?.projectId;
   if(typeof projectId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(projectId)||id!=='mog-'+hash(uid,projectId)||s?.projectId!==projectId||s.ownerUid!==uid||p.ownerUid!==uid||
      p.gameId!==id||s.gameId!==id||p.sourceHash!==version.config.sourceHash||s.sourceHash!==p.sourceHash||String(p.version)!==g.activeVersionId||s.version!==p.version)
    deny('Publication unavailable',409);
   const project=projectRef(projectId),saved=(await tx.get(project)).data();
   if(!saved||saved.status==='deleted')deny('Project unavailable',409);
   if(action==='republish'&&!publishingEnabled)deny('Publishing unavailable',403);
   if(action==='republish'&&(hash(p.sourceHtml)!==p.sourceHash||s.sourceHash!==p.sourceHash||p.status!=='draft'||s.status!=='draft'||!g.thumbnailJpeg))deny('Open the project and choose a cover before publishing',409);
   tx.update(pub,{status:action==='republish'?'published':target});
   tx.update(sub,{status:target});
   if(action==='delete')tx.set(project,{status:'deleted',version:saved.version,deletedAt:now});
   else tx.update(project,{status:action==='republish'?'published':target,updatedAt:now,hasCover:Boolean(g.thumbnailJpeg)});
  }else if(g.source!=='builtin'||version.runtimeEntry!=='bundled-v2:'+id||version.config?.engine!=='v2'||version.config.gameId!==id)deny('Game version unavailable',409);
  if(action==='delete')tx.set(game,{ownerUid:uid,status:'deleted',draftProjectId:projectId,deletedAt:now});
  else tx.update(game,{status:target,ownerDraft:action==='draft',draftProjectId:projectId,updatedAt:now});
  return {projectId};
 });
 if(action==='delete'&&result.projectId){
  // The committed tombstones already exclude all readers and writers. Cleanup
  // can be retried after interruption without making a deleted project visible.
  const project=projectRef(result.projectId);
  await db.recursiveDelete(project.collection('versions'));
  const publications=db.collection('mogPublications').where('gameId','==',id).where('ownerUid','==',uid).where('projectId','==',result.projectId);
  for(;;){
   const page=await publications.select().limit(100).get();
   if(page.empty)break;
   const batch=db.batch();
   for(const doc of page.docs)batch.delete(doc.ref);
   await batch.commit();
   if(page.size<100)break;
  }
 }
 return {id,status:target};
}
module.exports={changeGameStatus,ownerDrafts};
