'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {hash}=require('./economy.cjs');
const {project}=require('./catalog-repository.cjs');
const {mappings,reviewedReplacement,migrateReviewedCreatorGames}=require('./reviewed-creator-replacement.cjs');
const {changeGameStatus}=require('./game-lifecycle.cjs');
const {argumentsFor}=require('../../scripts/plan-reviewed-creator-replacement.cjs');

const kit=['dino-run-starter','canopy-climb'];
const plan=kit.map((edition,i)=>({gameId:'mog-'+hash('u'+i,'project-'+i),expectedOwner:'player'+i,expectedVersion:'1',edition}));
const assets=(edition,file)=>({
 html:readFileSync(resolve(__dirname,'../../AI-Game-Builder/assets/templates',file)),
 cover:readFileSync(resolve(__dirname,'../../Games/assets/covers',mappings[edition].coverId+'.webp'))
});
function fixture(){
 const rows=new Map(),writes=[];
 for(const [i,request] of plan.entries()){
  const ownerUid='u'+i,sourceHtml='<html><body><script>let n='+i+'</script></body></html>',sourceHash=hash(sourceHtml),id=String(i+1).repeat(64);
  rows.set('users/'+ownerUid,{username:request.expectedOwner,accountStatus:'active',onboardingComplete:true});
  rows.set('games/'+request.gameId,{title:'Original title '+i,description:'Original description',genre:'Arcade',icon:'✦',categoryId:'arcade',color:'#123456',publishedAt:1,source:'creator',ownerUid,status:'approved',activeVersionId:'1',thumbnailJpeg:'existing-cover',playCount:55});
  rows.set('games/'+request.gameId+'/versions/1',{gameId:request.gameId,authorUid:ownerUid,versionNumber:1,runtimeEntry:'isolated-mog:'+id,config:{engine:'mog-html-v1',publicationId:id,sourceHash}});
  rows.set('users/'+ownerUid+'/mogProjects/project-'+i,{version:1,status:'published'});
  rows.set('mogPublications/'+id,{gameId:request.gameId,ownerUid,projectId:'project-'+i,sourceHtml,sourceHash,status:'published',version:1});
  rows.set('users/reader/saved/'+request.gameId,{createdAt:1});
 }
 const collection=prefix=>({doc:value=>{const path=prefix+'/'+value;return {path,collection:name=>collection(path+'/'+name)};}});
 const db={collection,async runTransaction(fn){
  const pending=[];
  const result=await fn({
   get:async ref=>{assert.equal(pending.length,0,'all reads precede writes');return {data:()=>structuredClone(rows.get(ref.path))};},
   update(ref,value){pending.push(()=>{assert.equal(rows.has(ref.path),true);rows.set(ref.path,structuredClone({...rows.get(ref.path),...value}));writes.push(ref.path);});},
   create(ref,value){pending.push(()=>{assert.equal(rows.has(ref.path),false);rows.set(ref.path,structuredClone(value));writes.push(ref.path);});},
   set(ref,value,{merge}){pending.push(()=>{rows.set(ref.path,structuredClone(merge?{...rows.get(ref.path),...value}:value));writes.push(ref.path);});}
  });
  pending.forEach(write=>write());return result;
 }};
 return {db,rows,writes};
}
test('preflight computes canonical stamps with no writes, then one transaction swaps exactly two pointers',async()=>{
 const x=fixture();const before=new Map(x.rows);
 const preflight=await migrateReviewedCreatorGames(x.db,plan,{loadReviewedAsset:assets,clock:()=>1});
 assert.equal(preflight.applied,false);assert.equal(x.writes.length,0);
 const outcome=await migrateReviewedCreatorGames(x.db,plan,{apply:true,loadReviewedAsset:assets,clock:()=>1});
 assert.equal(outcome.applied,true);assert.equal(x.writes.length,10);
 for(const [i,p] of plan.entries()){
  const path='games/'+p.gameId,g=x.rows.get(path),v=x.rows.get(path+'/versions/2');
  assert.deepEqual(g,{...before.get(path),activeVersionId:'2'});
  assert.equal(x.rows.get('users/u'+i+'/mogProjects/project-'+i).version,2);
  assert.match(x.rows.get('users/u'+i+'/mogProjects/project-'+i+'/versions/2').html,/<canvas|<button/i);
  assert.deepEqual(x.rows.get(path+'/versions/1'),before.get(path+'/versions/1'));
  assert.deepEqual(x.rows.get('mogPublications/'+String(i+1).repeat(64)),before.get('mogPublications/'+String(i+1).repeat(64)));
  assert.deepEqual(x.rows.get('users/reader/saved/'+p.gameId),before.get('users/reader/saved/'+p.gameId));
  assert.equal(reviewedReplacement(g,p.gameId,v).edition,p.edition);
  assert.equal(reviewedReplacement(g,p.gameId,v).verifierId,mappings[p.edition].verifierId);
  assert.equal(reviewedReplacement(g,p.gameId,{...v,authorUid:'wrong'}),null);
  assert.equal(reviewedReplacement({...g,activeVersionId:'1'},p.gameId,v),null);
  const owner={uid:g.ownerUid,username:p.expectedOwner,name:'Original Creator'};
  const shown=project({id:p.gameId,data:()=>g},{data:()=>v},owner,true);
  assert.equal(shown.id,p.gameId);assert.equal(shown.title,g.title);assert.equal(shown.creatorUsername,p.expectedOwner);
  assert.equal(shown.reviewedStarter.coverId,mappings[p.edition].coverId);
  assert.equal(project({id:p.gameId,data:()=>g},{data:()=>v},owner,false),null);
 }
 await assert.rejects(migrateReviewedCreatorGames(x.db,plan,{apply:true,loadReviewedAsset:assets}),/active version changed/);
 assert.equal(x.writes.length,10);
});
test('any second-target conflict or mismatched source prevents all writes',async()=>{
 for(const change of [
  (x,p)=>x.rows.set('users/u1',{username:'someone_else',accountStatus:'active',onboardingComplete:true}),
  (x,p)=>x.rows.set('games/'+p[1].gameId+'/versions/2',{authorUid:'unrelated'}),
  (x)=>x.rows.set('mogPublications/'+'2'.repeat(64),{status:'hidden'})
 ]){
  const x=fixture();change(x,plan);
  await assert.rejects(migrateReviewedCreatorGames(x.db,plan,{apply:true,loadReviewedAsset:assets}));
  assert.equal(x.writes.length,0);
 }
 const x=fixture();
 await assert.rejects(migrateReviewedCreatorGames(x.db,plan,{apply:true,loadReviewedAsset:(edition,file)=>({...assets(edition,file),html:Buffer.from('tampered')})}),/digest mismatch/);
 assert.equal(x.writes.length,0);
});
test('emulator CLI parses exact target flags and requires explicit write switch',()=>{
 const argv=['--project','demo-kiro','--game-id',plan[0].gameId,'--expected-owner=player0','--expected-version=1','--edition',plan[0].edition];
 assert.deepEqual(argumentsFor(argv),{project:'demo-kiro',apply:false,target:[plan[0]]});
 assert.equal(argumentsFor([...argv,'--emulator-apply']).apply,true);
 assert.throws(()=>argumentsFor([...argv,'--apply']));
});

test('the owner can draft and republish the reviewed active version; another account cannot',async()=>{
 const x=fixture(),p=plan[0],ref='games/'+p.gameId;
 await migrateReviewedCreatorGames(x.db,[p],{apply:true,loadReviewedAsset:assets});
 await assert.rejects(changeGameStatus(x.db,'other',p.gameId,'draft',()=>2,true),/unavailable/);
 await changeGameStatus(x.db,'u0',p.gameId,'draft',()=>2,true);
 assert.equal(x.rows.get(ref).status,'draft');
 assert.equal(x.rows.get('users/u0/mogProjects/project-0').status,'draft');
 await assert.rejects(changeGameStatus(x.db,'u0',p.gameId,'republish',()=>3,false),/unavailable/);
 await changeGameStatus(x.db,'u0',p.gameId,'republish',()=>3,true);
 assert.equal(x.rows.get(ref).status,'approved');
 assert.equal(x.rows.get(ref).activeVersionId,'2');
 assert.equal(x.rows.get('users/u0/mogProjects/project-0').version,2);
});
