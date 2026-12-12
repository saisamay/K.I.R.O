'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {unpublishGame}=require('./game-unpublish.cjs');
const {createCatalog}=require('./catalog-repository.cjs');
const {createMog}=require('./mog.cjs');
const {hash}=require('./economy.cjs');
const {parseRequest,requiresAdmin}=require('./request.cjs');

const uid='alice', projectId='project', gid='mog-'+hash(uid,projectId), pubId='a'.repeat(64);
const html='<!doctype html><html><body><canvas></canvas><script>document.title="Game";</script></body></html>';
function setup(){
 const game='games/'+gid,version=game+'/versions/1',publication='mogPublications/'+pubId,submission='mogSubmissions/'+pubId;
 const review='gameSubmissions/review',saved='users/bob/saved/'+gid;
 const user={uid,username:'alice',name:'Alice',accountStatus:'active',onboardingComplete:true};
 const rows=new Map([
  [game,{ownerUid:uid,source:'creator',status:'approved',activeVersionId:'1',title:'Board',description:'Play',genre:'Puzzle',icon:'✦',color:'#123456',publishedAt:123}],
  [version,{gameId:gid,authorUid:uid,versionNumber:1,runtimeEntry:'isolated-mog:'+pubId,config:{engine:'mog-html-v1',publicationId:pubId,sourceHash:hash(html)}}],
  [publication,{id:pubId,ownerUid:uid,gameId:gid,version:1,projectId,status:'published',sourceHash:hash(html),sourceHtml:html,publishedAt:123}],
  [submission,{id:pubId,ownerUid:uid,gameId:gid,projectId,version:1,status:'approved',publishedId:pubId}],
  [review,{status:'approved'}],[saved,{time:99}],['users/alice',user],
  ['games/sudoku',{ownerUid:uid,source:'builtin',status:'approved',activeVersionId:'1'}]
 ]);
 const snap=key=>({id:key.split('/').at(-1),exists:rows.has(key),data:()=>rows.get(key)});
 function collection(path,filters=[]){
  return {
   doc:id=>({key:path+'/'+id,collection:n=>collection(path+'/'+id+'/'+n),get:async()=>snap(path+'/'+id)}),
   where:(f,op,v)=>collection(path,[...filters,[f,v]]),orderBy(){return this},limit(){return this},
   get:async()=>({docs:[...rows.keys()].filter(k=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1&&filters.every(([f,v])=>rows.get(k)[f]===v)).map(snap)})
  };
 }
 let cacheReads=0;const updates=[];
 const db={
  collection,
  getAll:async(...refs)=>{if(refs.at(-1)?.fieldMask){cacheReads++;refs.pop()}return refs.map(ref=>snap(ref.key));},
  runTransaction:async fn=>{
   const writes=[];
   const out=await fn({get:async ref=>{assert.equal(writes.length,0);return snap(ref.key)},update:(ref,fields)=>writes.push([ref.key,fields])});
   for(const [key,fields] of writes){updates.push(key);rows.set(key,{...rows.get(key),...fields});}
   return out;
  }
 };
 const catalog=()=>createCatalog(db,{byId:async()=>user},'id',()=>555,true);
 const mog=createMog(db,{user:id=>collection('users').doc(id)},{env:{MOG_PUBLICATION_ENABLED:'1'}});
 return {db,rows,catalog,mog,game,version,publication,submission,review,saved,updates,cacheReads:()=>cacheReads};
}
test('only the authenticated creator-owner can unpublish, never built-ins or another creator game',async()=>{
 const x=setup();
 assert.equal(requiresAdmin('game-unpublish'),false);
 assert.deepEqual(parseRequest({get:()=> 'application/json',body:{gameId:gid}},'game-unpublish'),{gameId:gid});
 await assert.rejects(unpublishGame(x.db,'bob',gid),{status:404});
 await assert.rejects(unpublishGame(x.db,uid,'sudoku'),{status:404});
 assert.deepEqual(x.updates,[]);
 assert.equal(x.rows.get(x.game).status,'approved');
});
test('archive removes public play/listing, retains versions/reviews/saves, and repeats safely',async()=>{
 const x=setup(),viewer=x.catalog(); // Simulates another warm instance.
 assert.equal((await viewer.page()).games[0].id,gid);
 assert.equal((await viewer.page({ownerUid:uid})).games[0].id,gid);
 assert.equal((await x.mog.publicationSource(pubId)).sourceHtml,html);
 const kept=[x.version,x.review,x.saved].map(k=>x.rows.get(k));
 assert.deepEqual(await unpublishGame(x.db,uid,gid,()=>999),{id:gid,unpublished:true});
 assert.equal(x.rows.get(x.game).status,'archived');
 assert.equal(x.rows.get(x.game).unpublishedByUid,uid);
 assert.equal(x.rows.get(x.publication).sourceHtml,html);
 assert.equal(x.rows.get(x.submission).status,'unpublished');
 assert.deepEqual([x.version,x.review,x.saved].map(k=>x.rows.get(k)),kept);
 assert.deepEqual((await viewer.page()).games,[]);
 assert.deepEqual((await viewer.page({ownerUid:uid})).games,[]);
 assert.equal(x.cacheReads(),2);
 assert.equal(await viewer.detail(gid),null);
 assert.deepEqual(await viewer.byIds([gid]),[]);
 assert.deepEqual((await x.mog.publications()).games,[]);
 await assert.rejects(x.mog.publicationSource(pubId),{status:404});
 assert.deepEqual(await unpublishGame(x.db,uid,gid,()=>2000),{id:gid,unpublished:true});
 assert.equal(x.rows.get(x.game).unpublishedAt,999);
 assert.equal(x.updates.length,3);
});
test('inconsistent source links do not partially change visibility or status',async()=>{
 const x=setup();
 x.rows.set(x.publication,{...x.rows.get(x.publication),ownerUid:'bob'});
 await assert.rejects(unpublishGame(x.db,uid,gid),{status:409});
 assert.deepEqual(x.updates,[]);
});
