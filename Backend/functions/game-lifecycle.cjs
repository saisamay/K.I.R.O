'use strict';
const {deny}=require('./request.cjs');
const {hash}=require('./economy.cjs');

async function ownerDrafts(db, uid) {
 const rows=await db.collection('games').where('ownerUid','==',uid).where('status','==','draft').get();
 return {games:rows.docs.filter(doc=>doc.data().ownerDraft===true).map(doc=>{
  const {title,draftProjectId}=doc.data();
  return {id:doc.id,title,projectId:draftProjectId||null};
 })};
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
  const now=clock();
  let projectId=null;
  if(g.source==='creator'){
   const version=(await tx.get(game.collection('versions').doc(g.activeVersionId))).data();
   const pubId=version?.config?.publicationId;
   if(!/^[a-f0-9]{64}$/.test(pubId||'')||version.authorUid!==uid||version.gameId!==id)deny('Game version unavailable',409);
   const pub=db.collection('mogPublications').doc(pubId),sub=db.collection('mogSubmissions').doc(pubId);
   const [p,s]=await Promise.all([tx.get(pub),tx.get(sub)]).then(docs=>docs.map(doc=>doc.data()));
   projectId=p?.projectId;
   if(!projectId||id!=='mog-'+hash(uid,projectId)||s?.projectId!==projectId||s.ownerUid!==uid||p.ownerUid!==uid||
      p.gameId!==id||s.gameId!==id||p.sourceHash!==version.config.sourceHash||String(p.version)!==g.activeVersionId)
    deny('Publication unavailable',409);
   const project=projectRef(projectId),saved=(await tx.get(project)).data();
   if(!saved||saved.status==='deleted')deny('Project unavailable',409);
   if(action==='republish'&&!publishingEnabled)deny('Publishing unavailable',403);
   if(action==='republish'&&(hash(p.sourceHtml)!==p.sourceHash||s.sourceHash!==p.sourceHash||p.status!=='draft'||s.status!=='draft'||!g.thumbnailJpeg))deny('Open the project and choose a cover before publishing',409);
   tx.update(pub,{status:action==='republish'?'published':target});
   tx.update(sub,{status:target});
   if(action==='delete')tx.set(project,{status:'deleted',version:saved.version,deletedAt:now});
   else tx.update(project,{status:action==='republish'?'published':target,updatedAt:now,hasCover:Boolean(g.thumbnailJpeg)});
  }
  if(action==='delete')tx.set(game,{ownerUid:uid,status:'deleted',draftProjectId:projectId,deletedAt:now});
  else tx.update(game,{status:target,ownerDraft:action==='draft',draftProjectId:projectId,updatedAt:now});
  return {projectId};
 });
 if(action==='delete'&&result.projectId){
  // The committed tombstones already exclude all readers and writers. Cleanup
  // can be retried after interruption without making a deleted project visible.
  const project=projectRef(result.projectId);
  await db.recursiveDelete(project.collection('versions'));
  const publications=await db.collection('mogPublications').where('gameId','==',id).get();
  for(const doc of publications.docs)await doc.ref.delete();
 }
 return {id,status:target};
}
module.exports={changeGameStatus,ownerDrafts};
