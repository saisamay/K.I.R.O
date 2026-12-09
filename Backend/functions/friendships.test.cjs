'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFriendships,pairKey}=require('./friendships.cjs');
function setup(){
 const rows=new Map(['a','b','c'].map(uid=>['users/'+uid,{uid,onboardingComplete:true,accountStatus:'active'}]));
 const snap=p=>({exists:rows.has(p),data:()=>rows.get(p)});
 const db={collection:c=>({doc:id=>c+'/'+id}),runTransaction:async f=>f({get:async p=>snap(p),create:(p,v)=>{assert(!rows.has(p));rows.set(p,v)},update:(p,v)=>rows.set(p,{...rows.get(p),...v}),delete:p=>rows.delete(p)})};
 return {rows,repo:createFriendships(db,()=>123)};
}
test('duplicate and reverse request preserve recipient; only recipient accepts',async()=>{
 const {repo}=setup(),id=pairKey('a','b');
 assert.equal((await repo.request('a','b')).id,id);
 await repo.request('b','a');
 await assert.rejects(repo.change('a',id,'accept'),{status:404});
 await assert.rejects(repo.change('c',id,'accept'),{status:404});
 assert.equal((await repo.change('b',id,'accept')).status,'accepted');
 await assert.rejects(repo.change('a',id,'cancel'),{status:404});
 assert.equal((await repo.change('a',id,'remove')).status,'none');
});
test('sender cancels; recipient declines; unavailable target rejected',async()=>{
 const {repo,rows}=setup(),id=pairKey('a','b');
 await repo.request('a','b');
 await assert.rejects(repo.change('b',id,'cancel'),{status:404});
 await repo.change('a',id,'cancel');
 await repo.request('a','b');await repo.change('b',id,'decline');
 await assert.rejects(repo.request('a','a'),{status:400});
 rows.get('users/b').accountStatus='suspended';
 await assert.rejects(repo.request('a','b'),{status:404});
});
