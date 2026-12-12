'use strict';
const {deny}=require('./request.cjs');
const gameIdOK=x=>typeof x==='string'&&/^mog-[a-f0-9]{64}$/.test(x);
const pubIdOK=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);

// Archival is intentionally terminal. Source, review records, scores and
// other users' saved references remain, but the game is not publicly playable.
async function unpublishGame(db,uid,gameId,clock=Date.now){
 if(!gameIdOK(gameId))deny('Published game unavailable',404);
 const game=db.collection('games').doc(gameId);
 return db.runTransaction(async tx=>{
  const g=(await tx.get(game)).data();
  if(!g||g.source!=='creator'||g.ownerUid!==uid)deny('Published game unavailable',404);
  if(g.status==='archived')return {id:gameId,unpublished:true};
  if(g.status!=='approved'||!(/^[1-9][0-9]{0,4}$/.test(g.activeVersionId||'')))deny('This game is not published',409);
  const v=(await tx.get(game.collection('versions').doc(g.activeVersionId))).data();
  const pubId=v?.config?.publicationId;
  if(v?.gameId!==gameId||v.authorUid!==uid||String(v.versionNumber)!==g.activeVersionId||!pubIdOK(pubId))deny('Publication information changed. Refresh and try again.',409);
  const publication=db.collection('mogPublications').doc(pubId), submission=db.collection('mogSubmissions').doc(pubId);
  const [p,s]=(await Promise.all([tx.get(publication),tx.get(submission)])).map(x=>x.data());
  if(p?.ownerUid!==uid||p.gameId!==gameId||p.status!=='published'||p.sourceHash!==v.config.sourceHash||
     s?.ownerUid!==uid||s.gameId!==gameId||s.status!=='approved'||s.publishedId!==pubId||
     String(p.version)!==g.activeVersionId||String(s.version)!==g.activeVersionId)deny('Publication information changed. Refresh and try again.',409);
  const unpublishedAt=clock();
  tx.update(game,{status:'archived',unpublishedAt,unpublishedByUid:uid});
  tx.update(publication,{status:'unpublished',unpublishedAt});
  tx.update(submission,{status:'unpublished',unpublishedAt});
  return {id:gameId,unpublished:true};
 });
}
module.exports={unpublishGame};
