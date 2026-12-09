'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFollowRepository,pairId}=require('./follow-repository.cjs');
const {parseRequest}=require('./request.cjs');
test('bounded directional pages, hidden profiles and cursor continuation',async()=>{
 const edges=[['a','b'],['a','c'],['a','d'],['z','a']].map(([followerUid,followedUid])=>({id:pairId(followerUid,followedUid),data:()=>({followerUid,followedUid})}));
 let reads=0;
 const db={collection:()=>({where:(field,op,uid)=>{
  let rows=edges.filter(x=>x.data()[field]===uid).sort((a,b)=>a.id.localeCompare(b.id));
  const q={orderBy:()=>q,startAfter:id=>{rows=rows.filter(x=>x.id>id);return q},limit:n=>{assert(n<=3);rows=rows.slice(0,n);return q},get:async()=>({docs:rows})};return q;
 }})};
 const dir={byId:async uid=>{reads++;return uid==='c'?null:{uid}}};
 const repo=createFollowRepository(db);
 const first=await repo.page('a',{section:'following',limit:2},'id',dir);
 assert(first.nextCursor);assert.equal(reads,2);
 const second=await repo.page('a',{section:'following',limit:2,cursor:first.nextCursor},'id',dir);
 assert.equal(second.nextCursor,null);assert.deepEqual([...first.items,...second.items].map(x=>x.uid).sort(),['b','d']);
 assert.deepEqual((await repo.page('a',{section:'followers',limit:2},'id',dir)).items,[{uid:'z'}]);
});
test('follow page rejects foreign actor and invalid section',()=>{
 const req=body=>({body,get:()=> 'application/json'});
 assert.throws(()=>parseRequest(req({section:'followers',userId:'z'}),'follow-page'));
 assert.throws(()=>parseRequest(req({section:'saved'}),'follow-page'));
 assert.throws(()=>parseRequest(req({section:'followers',limit:51}),'follow-page'));
});
