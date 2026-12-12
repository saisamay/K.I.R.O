'use strict';const {test}=require('node:test');const assert=require('node:assert/strict');const {project,cursor,readCursor,createCatalog}=require('./catalog-repository.cjs');const g={ownerUid:'official',status:'approved',source:'builtin',activeVersionId:'1',publishedAt:100,title:'Sudoku',description:'Puzzle',genre:'Puzzle',categoryId:'puzzle',icon:'x',color:'#123456',playCount:0};const v={gameId:'sudoku',versionNumber:1,runtimeEntry:'bundled-v2:sudoku',config:{engine:'v2',gameId:'sudoku'}};const doc=(row,id='sudoku')=>({id,exists:!!row,data:()=>row});const owner={uid:'official',name:'Kiro',username:'kiro'};test('only approved canonical version and public owner projected',()=>{assert.equal(project(doc(g),doc(v),owner).creatorUsername,'kiro');for(const status of ['draft','archived','submitted','rejected'])assert.equal(project(doc({...g,status}),doc(v),owner),null);assert.equal(project(doc(g),doc({...v,runtimeEntry:'https://other.example/a'}),owner),null);assert.equal(project(doc(g),doc(v),null),null);assert.equal(project(doc(g),doc({...v,versionNumber:2}),owner),null)});test('pagination cursor bound to owner and time',()=>{const token=cursor('official','sudoku',100);assert.deepEqual(readCursor('official',token),{id:'sudoku',time:100});assert.throws(()=>readCursor('other',token),{status:400});assert.throws(()=>readCursor('official','bad'),{status:400})});test('catalogue detail rejects archived and missing versions',async()=>{let row=g;const db={collection:()=>({doc:id=>({get:async()=>doc(row,id),collection:()=>({doc:()=>({})})})}),getAll:async()=>[doc(v)]};const r=createCatalog(db,{byId:async()=>owner},'id');assert.equal((await r.detail('sudoku')).id,'sudoku');row={...g,status:'archived'};assert.equal(await r.detail('sudoku'),null)});

test('AI catalogue projection is gated, metadata only, and binds exact reviewed version',()=>{const id='a'.repeat(64),config={engine:'mog-html-v1',publicationId:id,sourceHash:'b'.repeat(64)},g2={...g,source:'creator'},v2={...v,authorUid:'official',config,runtimeEntry:'isolated-mog:'+id,html:'private'};assert.equal(project(doc(g2),doc(v2),owner),null);const p=project(doc(g2),doc(v2),owner,true);assert.equal(p.runtimeEntry,'isolated-mog:'+id);assert.ok(!('html' in p)&&!('config' in p));assert.equal(project(doc(g2),doc({...v2,authorUid:'other'}),owner,true),null)});

test('launch version hint removes a read round trip but never authorizes a missing, stale or withdrawn game',async()=>{
 const version2={...v,versionNumber:2};
 let current=g, ownerReads=0, requests=[];
 let versions=new Map([['1',v],['2',version2]]);
 const db={collection:()=>({doc:id=>({kind:'game',id,get:async()=>{requests.push(['game']);return doc(current,id)},collection:()=>({doc:value=>({kind:'version',value})})})}),
  getAll:async(...refs)=>{requests.push(refs.map(r=>r.kind==='game'?'game':'v'+r.value));return refs.map(r=>r.kind==='game'?doc(current,r.id):doc(versions.get(r.value),r.value));}};
 const catalog=createCatalog(db,{byId:async()=>{ownerReads++;return owner}},'id');
 const normal=await catalog.detail('sudoku');
 assert.deepEqual(requests,[['game'],['v1']]);
 requests=[];
 assert.deepEqual(await catalog.detail('sudoku','1'),normal);
 assert.deepEqual(requests,[['game','v1']]);
 current={...g,activeVersionId:'2'};requests=[];
 assert.equal((await catalog.detail('sudoku','1')).activeVersionId,'2');
 assert.deepEqual(requests,[['game','v1'],['v2']]);
 current={...g,status:'archived'};requests=[];ownerReads=0;
 assert.equal(await catalog.detail('sudoku','1'),null);assert.equal(ownerReads,0);
 assert.deepEqual(requests,[['game','v1']]);
 current=g;versions.delete('1');
 assert.equal(await catalog.detail('sudoku','1'),null);
 assert.rejects(catalog.detail('sudoku','../x'),{status:400});
});
