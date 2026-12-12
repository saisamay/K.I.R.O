'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const coverJpeg=require('../Backend/functions/game-cover.fixture.cjs');
module.exports=async function testLifecycle({owner,viewer,call,db}){
 const projectId=randomUUID(),ownerUid=owner.localId;
 const project=db.collection('users').doc(ownerUid).collection('mogProjects').doc(projectId);
 const html='<!doctype html><html><body><canvas></canvas><script>document.title="Game";</script></body></html>';
 await project.set({title:'Disposable board',version:1,status:'draft',updatedAt:1,createdAt:1});
 const addVersion=n=>project.collection('versions').doc(String(n)).set({html,prompt:'Roll a die',model:'fixture',provider:'fixture'});
 await addVersion(1);
 await db.collection('gameCategories').doc('puzzle').set({name:'Puzzle'});
 const details={projectId,version:1,title:'Disposable board',description:'Roll the die.',categoryId:'puzzle'};
 await call(owner,'mog-submit',details,400);
 const posted=await call(owner,'mog-submit',{...details,coverJpeg});
 const gameId=posted.gameId,id=posted.publishedId;
 const detail=()=>call(viewer,'catalog-detail',{gameId});
 assert.equal((await detail()).game.id,gameId);
 await call(viewer,'saved-set',{gameId,saved:true});
 for(const action of ['draft','delete','republish']){
  await call(viewer,'game-'+action,{gameId},404);
  await call(null,'game-'+action,{gameId},401);
 }
 await call(owner,'game-draft',{gameId});
 assert.equal((await call(owner,'game-drafts')).games[0].projectId,projectId);
 assert.deepEqual((await call(viewer,'game-drafts')).games,[]);
 async function privateGame(){
  for(const account of [viewer,owner]){
   await call(account,'catalog-detail',{gameId},404);
   assert.deepEqual((await call(account,'catalog-by-ids',{gameIds:[gameId]})).games,[]);
   assert.equal((await call(account,'catalog-page',{ownerUid})).games.some(g=>g.id===gameId),false);
   await call(account,'mog-publication-source',{id},404);
  }
  await call(null,'mog-publication-source',{id},401);
  await call(viewer,'mog-version',{projectId,version:1},404);
 }
 await privateGame();
 assert.equal((await call(owner,'mog-version',{projectId,version:1})).html,html);
 await call(owner,'game-republish',{gameId});
 assert.equal((await detail()).game.thumbnailUrl,'data:image/jpeg;base64,'+require("../Backend/functions/game-cover.cjs").coverJpeg(coverJpeg));
 await call(owner,'game-draft',{gameId});
 await call(owner,'mog-submit',{...details,coverJpeg});
 assert.equal((await detail()).game.id,gameId);
 await call(owner,'game-draft',{gameId});
 await addVersion(2);await project.update({version:2});
 await call(owner,'mog-submit',{...details,version:2});
 assert.equal((await detail()).game.activeVersionId,'2');
 await call(owner,'game-delete',{gameId});
 await privateGame();
 assert.deepEqual((await call(owner,'game-drafts')).games,[]);
 assert.ok(!(await call(owner,'mog-list')).projects.some(p=>p.id===projectId));
 await call(owner,'mog-version',{projectId,version:2},404);
 await call(owner,'mog-submit',{...details,version:2},404);
 await call(owner,'game-republish',{gameId},409);
 await call(owner,'game-delete',{gameId});
 assert.equal((await project.collection('versions').get()).size,0);
 console.log('PASS Firebase Auth and Firestore lifecycle: owner, viewer, signed-out, old links, saved lookup, versions, cover, republish and permanent deletion.');
};
