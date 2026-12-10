'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCalls}=require('./calls.cjs');
const {pairKey}=require('./friendships.cjs');

function historyFixture(accepted=true){
 const now=10000,key=pairKey('alice','bob'),path='conversations/'+key;
 const user=uid=>({uid,accountStatus:'active',onboardingComplete:true});
 const documents=new Map([
  ['users/alice',user('alice')],['users/bob',user('bob')],
  ['friendships/'+key,{status:accepted?'accepted':'pending',members:['alice','bob']}],
  [path,{type:'direct'}],[path+'/members/alice',{uid:'alice'}],[path+'/members/bob',{uid:'bob'}]
 ]);
 const base={id:'call',initiatedByUid:'bob',recipientUid:'alice',type:'video',status:'ringing',
  expiresAt:now-1,createdAt:100,rtcRoomId:'private-room'};
 const snap=name=>({exists:documents.has(name),data:()=>documents.get(name)});
 const calls=[
  {data:()=>base},
  {data:()=>({...base,id:'foreign',recipientUid:'charlie'})}
 ];
 let queryCount=0;
 const collection=name=>({
  doc:id=>({path:name+'/'+id,collection:sub=>collection(name+'/'+id+'/'+sub)}),
  orderBy(field,order){
   assert.equal(name,path+'/calls');assert.equal(field,'createdAt');assert.equal(order,'desc');
   return {limit(n){assert.equal(n,30);return {async get(){queryCount++;return {docs:calls};}};}};
  }
 });
 const db={collection,getAll:async(...refs)=>refs.map(ref=>snap(ref.path))};
 return {calls:createCalls(db,{clock:()=>now}),queryCount:()=>queryCount};
}
test('call history exposes an expired ring as missed and excludes room credentials and other participants',async()=>{
 const fixture=historyFixture();
 const {calls}=await fixture.calls.history('alice','bob');
 assert.equal(calls.length,1);
 assert.equal(calls[0].incoming,true);
 assert.equal(calls[0].status,'missed');
 assert.equal(calls[0].peerUid,'bob');
 assert.equal(Object.hasOwn(calls[0],'rtcRoomId'),false);
});
test('pending friends cannot read call history',async()=>{
 const fixture=historyFixture(false);
 await assert.rejects(fixture.calls.history('alice','bob'),{status:403});
 assert.equal(fixture.queryCount(),0);
});
