'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createUserRepository,emailKey}=require('./user-repository.cjs');
function memory(){
 const rows=new Map();let tail=Promise.resolve();
 const snap=k=>({exists:rows.has(k),data:()=>rows.get(k)});
 const db={collection:n=>({doc:id=>({key:n+'/'+id,get:async()=>snap(n+'/'+id)})}),runTransaction(fn){
 const run=tail.then(async()=>{const writes=[];const value=await fn({get:async ref=>snap(ref.key),create:(ref,v)=>writes.push(()=>{if(rows.has(ref.key))throw Error('duplicate');rows.set(ref.key,v)}),set:(ref,v)=>writes.push(()=>rows.set(ref.key,{...rows.get(ref.key),...v})),delete:ref=>writes.push(()=>rows.delete(ref.key))});writes.forEach(w=>w());return value;});tail=run.catch(()=>{});return run;
 }};return {db,rows};
}
const auth=(uid,email=uid+'@example.com')=>({uid,email,email_verified:true});
const body=(username='player')=>({username,firstName:'First',lastName:'Last',bio:''});
const conflict=e=>e.status===409;
test('email normalization',()=>assert.equal(emailKey(' Test@Example.com '),emailKey('test@example.com')));
test('duplicate username and email are denied; retries are idempotent',async()=>{
 const {db,rows}=memory(),r=createUserRepository(db,()=>123);
 const a=await r.onboard(auth('a','A@example.com'),body('Player'));
 assert.equal(a.username,'player');assert.equal(a.coins,0);
 assert.deepEqual(await r.onboard(auth('a','a@example.com'),body()),a);
 await assert.rejects(r.onboard(auth('b','a@example.com'),body('other')),conflict);
 await assert.rejects(r.onboard(auth('b'),body('PLAYER')),conflict);
 assert.equal(rows.size,3);
});
test('legacy profile coins and fields are retained',async()=>{
 const {db,rows}=memory();rows.set('users/a',{coins:44,revision:3});
 const r=createUserRepository(db);await r.onboard(auth('a'),body());
 assert.equal(rows.get('users/a').coins,44);assert.equal(rows.get('users/a').revision,3);
});
test('unverified identities, changed emails and incomplete profiles',async()=>{
 const {db}=memory(),r=createUserRepository(db);
 await assert.rejects(r.onboard({...auth('a'),email_verified:false},body()),e=>e.status===403);
 assert.equal((await r.status(auth('a'))).complete,false);
 await r.onboard(auth('a'),body());
 await assert.rejects(r.status(auth('a','changed@example.com')),conflict);
});
test('competing requests in serialized transaction model',async()=>{
 const {db}=memory(),r=createUserRepository(db);
 const result=await Promise.allSettled([r.onboard(auth('a'),body()),r.onboard(auth('b'),body())]);
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(result.filter(x=>x.status==='rejected').length,1);
});

test('load reuses the verified account row without allowing changed identity',async()=>{const {db}=memory(),r=createUserRepository(db);await r.onboard(auth('a'),body());assert.equal((await r.load(auth('a'))).onboardingComplete,true);await assert.rejects(r.load(auth('a','other@example.com')),conflict);await assert.rejects(r.load({...auth('a'),email_verified:false}),e=>e.status===403)});

test('profile edit preserves identity, reservations and reward fields',async()=>{
 const {db,rows}=memory(),r=createUserRepository(db,()=>456);
 await r.onboard(auth('a'),body());
 rows.get('users/a').coins=42;
 const result=await r.edit(auth('a'),{firstName:' New ',lastName:' Name ',bio:'Updated'});
 assert.equal(result.name,'New Name');assert.equal(result.bio,'Updated');assert.equal(result.username,'player');assert.equal(result.coins,42);
 assert.equal(rows.get('uniqueUsernames/player').uid,'a');assert.equal(rows.size,3);
 await assert.rejects(r.edit(auth('a','other@example.com'),body()),conflict);
 await assert.rejects(r.edit(auth('b'),body()),{status:403});
 await assert.rejects(r.edit(auth('a'),{firstName:' ',lastName:'Name'}),{status:400});
});

test('username changes are atomic, unique and preserve identity',async()=>{const {db,rows}=memory(),r=createUserRepository(db);await r.onboard(auth('a'),body('alpha'));await r.onboard(auth('b'),body('bravo'));await assert.rejects(r.edit(auth('a'),body('bravo')),conflict);await assert.rejects(r.edit(auth('a'),body('kiro')),conflict);const out=await r.edit(auth('a'),body('new_alpha'));assert.equal(out.username,'new_alpha');assert.equal(out.uid,'a');assert.equal(rows.has('uniqueUsernames/alpha'),false);assert.equal(rows.get('uniqueUsernames/new_alpha').uid,'a');assert.equal(rows.get('uniqueUsernames/bravo').uid,'b');});
test('official username cannot be claimed by regular signup',async()=>{const {db}=memory(),r=createUserRepository(db);await assert.rejects(r.onboard(auth('a'),body('kiro')),conflict);});
