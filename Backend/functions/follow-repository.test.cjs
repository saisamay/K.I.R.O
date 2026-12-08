'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFollowRepository,pairId}=require('./follow-repository.cjs');
const {parseRequest}=require('./request.cjs');
function setup(){
 const records=new Map(['a','b'].map(uid=>['users/'+uid,{uid,onboardingComplete:true,accountStatus:'active'}]));
 const snap=path=>({exists:records.has(path),data:()=>records.get(path)});
 const db={collection:col=>({doc:id=>col+'/'+id}),getAll:async(...paths)=>paths.map(snap),runTransaction:async fn=>fn({get:async path=>snap(path),create:(path,row)=>{assert(!records.has(path));records.set(path,row)},delete:path=>records.delete(path)})};
 return {records,repo:createFollowRepository(db,()=>123)};
}
test('directional and idempotent follow and unfollow',async()=>{
 const {repo,records}=setup();
 assert.notEqual(pairId('a','b'),pairId('b','a'));
 assert.deepEqual(await repo.status('a','b'),{following:false});
 await repo.set('a','b',true);await repo.set('a','b',true);
 assert.deepEqual(records.get('followers/'+pairId('a','b')),{followerUid:'a',followedUid:'b',createdAt:123});
 assert.deepEqual(await repo.status('b','a'),{following:false});
 await repo.set('a','b',false);await repo.set('a','b',false);
 assert.deepEqual(await repo.status('a','b'),{following:false});
});
test('reject self, missing, inactive and incomplete accounts',async()=>{
 const {repo,records}=setup();
 await assert.rejects(repo.set('a','a',true),{status:400});
 await assert.rejects(repo.set('a','missing',true),{status:404});
 records.get('users/b').accountStatus='suspended';
 await assert.rejects(repo.set('a','b',true),{status:404});
 records.get('users/a').onboardingComplete=false;
 await assert.rejects(repo.set('a','b',false),{status:403});
});
test('reject corrupt edge; allow cleanup if target unavailable',async()=>{
 const {repo,records}=setup(),key='followers/'+pairId('a','b');
 records.set(key,{followerUid:'b',followedUid:'a'});
 await assert.rejects(repo.set('a','b',false),{status:409});
 records.delete(key);await repo.set('a','b',true);records.delete('users/b');
 assert.deepEqual(await repo.set('a','b',false),{following:false});
});
test('follow routes reject missing boolean and spoofed actor',()=>{
 const req=body=>({body,get:()=> 'application/json'});
 assert.deepEqual(parseRequest(req({userId:'b',following:true}),'follow-set'),{userId:'b',following:true});
 assert.throws(()=>parseRequest(req({userId:'b'}),'follow-set'));
 assert.throws(()=>parseRequest(req({userId:'b',following:true,followerUid:'c'}),'follow-set'));
});
