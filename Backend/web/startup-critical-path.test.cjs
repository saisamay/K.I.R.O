'use strict';
// Isolated orchestration test of the actual access() implementation, not a browser or live Firebase benchmark.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/scroll.js'),'utf8');
const start=source.indexOf('async function access(next,'),end=source.indexOf('\nasync function openSharedGame()',start);
assert.ok(start>=0&&end>start);
const code=source.slice(start,end)+'\nwindow.runAccess=access;';
const next={uid:'account-a',verified:true,totp:true},page={games:[{id:'sudoku'}],nextCursor:null};
function fixture(entries={}){
 const events=[],presentations=[],record=new Map(Object.entries(entries));let resolve,reject;
 const pending=new Promise((yes,no)=>{resolve=yes;reject=no});
 const ctx={window:{},performance,accessEpoch:0,sessionUid:null,homePromise:null,user:null,model:null,d:null,pending:null,games:[],profileState:null,
  auth:{hosted:true,cancelReads(){}},localStorage:{},mfaChoice:new Set(),clearVerificationPane(){},$:()=>({style:{removeProperty(){}}}),gateReset(){},screen:{replaceChildren(){}},
  setStartupPresentation(mode){presentations.push(mode)},setAuthState(){},notifyNative(){},challengeGate(){events.push(['challenge'])},verifyEmailPane(){events.push(['verification'])},status(){},
  cache:{open(){},clear(){record.clear()},get:key=>record.get(key),put:(key,value)=>record.set(key,{value,age:0})},
  deferStartupContent:true,compactHomeSync:true,api:(name,body)=>{events.push(['api',name,JSON.parse(JSON.stringify(body))]);return pending},
  connectionGate(){events.push(['blocked'])},measure(){},enrollGate(){events.push(['enroll'])},profileGate(){events.push(['profile'])},
  catalogGames:rows=>rows||[],restore:()=>({}),applyHome(){},visibility(){},go(){events.push(['home',ctx.games.map(g=>g.id).join(',')])},
  refreshCatalog(){events.push(['refresh-catalog'])},loadHome:combine=>{events.push(['home-data',Boolean(combine)]);return Promise.resolve()},dailyReward(){},
  calls:{startPolling(){}},setTimeout:()=>0,clearTimeout(){},openSharedGame(){},authForm(){},authMode:'login'};
 vm.runInNewContext(code,ctx);
 return {events,presentations,ctx,resolve,reject,run:options=>ctx.window.runAccess(next,options)};
}
const authorized={complete:true,uid:next.uid,profile:{name:'Player'},catalog:page};
test('cold catalogue is part of authorized bootstrap and playable before Home synchronization',async()=>{
 const f=fixture(),p=f.run();
 assert.deepEqual(f.events,[['api','session-bootstrap',{includeCatalog:true}]]);
 f.resolve(authorized);await p;
 assert.deepEqual(f.events.slice(1),[['home','sudoku'],['home-data',false]]);
});
test('warm cache uses compact bootstrap, and stale catalogue and Home refresh combine',async()=>{
 const cached={catalog:{value:page,age:10},home:{value:{},age:10}};
 const f=fixture(cached),p=f.run();
 assert.deepEqual(f.events,[['api','session-bootstrap',{includeCatalog:false,compact:true}]]);
 f.resolve({...authorized,catalog:undefined});await p;
 assert.deepEqual(f.events.slice(1),[['home','sudoku']]);
 const stale=fixture({catalog:{value:page,age:65000},home:{value:{},age:65000}}),q=stale.run();
 stale.resolve({...authorized,catalog:undefined});await q;
 assert.deepEqual(stale.events.slice(1),[['home','sudoku'],['home-data',true]]);
});
test('cached display remains hidden on failed validation, mismatched UID or incomplete profile',async()=>{
 const cached={catalog:{value:page,age:10},home:{value:{},age:10}};
 for(const result of [null,{...authorized,uid:'other'},{complete:false}]){
  const f=fixture(cached),p=f.run();
  assert.equal(f.events.length,1);
  if(result===null)f.reject(Error('Unavailable'));else f.resolve(result);
  await p;
  assert.equal(f.events.some(e=>e[0]==='home'||e[0]==='home-data'),false);
  assert.equal(f.events[1][0],result?.complete===false?'profile':'blocked');
 }
});

test('returning session displays welcome while bootstrap still gates Home',async()=>{
 const f=fixture(),p=f.run({returning:true});
 assert.deepEqual(f.presentations,['welcome']);
 assert.deepEqual(f.events,[['api','session-bootstrap',{includeCatalog:true}]]);
 f.resolve(authorized);await p;
 assert.deepEqual(f.events.slice(1),[['home','sudoku'],['home-data',false]]);
});
