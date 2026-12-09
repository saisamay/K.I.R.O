'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCreatorApplications}=require('./creator-applications.cjs');
const {parseRequest,requiresAdmin}=require('./request.cjs');
function setup(){
 const rows=new Map([['users/u',{uid:'u',accountStatus:'active',onboardingComplete:true}]]);
 const snap=path=>({data:()=>rows.get(path)});
 const db={collection:c=>({doc:id=>({path:c+'/'+id,get:async()=>snap(c+'/'+id)})}),runTransaction:async fn=>fn({get:async r=>snap(r.path),set:(r,v)=>rows.set(r.path,v),update:(r,v)=>rows.set(r.path,{...rows.get(r.path),...v})})};
 return {rows,repo:createCreatorApplications(db,()=>123)};
}
test('submit review reject and reapply with no stale approval',async()=>{
 const {repo,rows}=setup();
 assert.equal(await repo.status('u'),null);
 await repo.apply('u',{note:'Build a game',portfolioUrl:'https://example.com'});
 await assert.rejects(repo.apply('u',{note:'Duplicate'}),{status:409});
 await repo.review('admin','u',false,'More details');
 assert.equal((await repo.status('u')).reviewNotes,'More details');
 await repo.apply('u',{note:'More details'});
 assert.equal((await repo.status('u')).reviewNotes,null);
 await repo.review('admin','u',true,'OK');
 assert.equal(rows.get('creatorApplications/u').reviewedByAdminUid,'admin');
 await assert.rejects(repo.apply('u',{note:'Again'}),{status:409});
 await assert.rejects(repo.review('admin','u',false),{status:404});
});
test('reject invalid portfolio, missing identity and self approval',async()=>{
 const {repo}=setup();
 await assert.rejects(repo.apply('u',{note:'Game',portfolioUrl:'javascript:alert(1)'}),{status:400});
 await assert.rejects(repo.apply('other',{note:'Game'}),{status:403});
 await repo.apply('u',{note:'Game'});
 await assert.rejects(repo.review('u','u',true),{status:400});
});
test('admin review route retains admin gate and rejects spoofed actor',()=>{
 const req=body=>({body,get:()=> 'application/json'});
 assert.equal(requiresAdmin('admin-creator'),true);
 assert.throws(()=>parseRequest(req({userId:'u',approve:true,reviewedByAdminUid:'other'}),'admin-creator'));
 assert.deepEqual(parseRequest(req({note:'Game',portfolioUrl:'https://example.com'}),'apply-creator'),{note:'Game',portfolioUrl:'https://example.com'});
});
