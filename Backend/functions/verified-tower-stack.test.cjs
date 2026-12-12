'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const rules=require('../../Games/assets/engines/tower-stack/engine.js');
const {createTowerStackVerifier,replayTowerStack,WINDOW_MS}=require('./verified-tower-stack.cjs');
const {parseRequest}=require('./request.cjs');
const seed=704;
const small=[51,26,36,42,74,1,1];

function perfectThenMiss(seed,count){
 const s=rules.create(seed),trace=[];
 for(let index=0;!s.ending;index++){
  assert.ok(index<count+10);
  const p=s.blocks.at(-1);let n=0;
  for(n=1;n<=1500;n++){
   rules.step(s);
   const overlap=Math.min(s.x+s.width,p.x+p.width)-Math.max(s.x,p.x);
   if(index<count?Math.abs(s.x-p.x)<=2400:overlap<=p.width*.7)break;
  }
  assert.ok(n<=1500);
  const type=rules.drop(s);
  if(index<count)assert.equal(type,'perfect');
  trace.push(n);
 }
 return trace;
}

test('exact shared seeded physics, trimming and streak are deterministic',()=>{
 assert.notEqual(rules.create(seed).x,rules.create(seed+1).x);
 assert.deepEqual(replayTowerStack(rules,seed,small),{points:20,level:7,minElapsedMs:2310});
 const trace=perfectThenMiss(seed,70),actual=replayTowerStack(rules,seed,trace);
 // Perfect sequence: 3,4,5,6,7, then 8 per drop; three trimmed
 // drops are one point each. The final non-overlap is zero.
 assert.equal(actual.points,548);
 assert.equal(actual.level,74);
 assert.equal(actual.minElapsedMs,trace.reduce((a,b)=>a+b,0)*10);
});

test('replay rejects empty/fake/sparse/unbounded inputs and incomplete/trailing evidence',()=>{
 for(const x of [[],[0],[-1],[1.5],[6001],Array(2),Array(513).fill(1),Array(31).fill(6000),{actions:small,points:99999}]){
  assert.throws(()=>replayTowerStack(rules,seed,x),{status:400});
 }
 assert.throws(()=>replayTowerStack(rules,seed,small.slice(0,-1)),/not finished/);
 assert.throws(()=>replayTowerStack(rules,seed,[...small,1]),/after tower toppled/);
 assert.throws(()=>parseRequest({body:{points:900}},'verified-tower-claim'),{status:404});
});

function fixture(){
 const rows=new Map();let now=0,seq=0,tail=Promise.resolve();
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 const db={collection,runTransaction(fn){
  const op=tail.then(async()=>{
   const puts=new Map(),result=await fn({
    async get(ref){assert.equal(puts.size,0);return {data:()=>structuredClone(rows.get(ref.key))};},
    create(ref,val){assert.ok(!rows.has(ref.key));puts.set(ref.key,structuredClone(val));},
    set(ref,val,opts){puts.set(ref.key,opts?.merge?{...rows.get(ref.key),...structuredClone(val)}:structuredClone(val));}
   });
   for(const [k,v] of puts)rows.set(k,v);
   return result;
  });tail=op.catch(()=>{});return op;
 }};
 for(const uid of ['alice','bob'])rows.set('users/'+uid,{uid,coins:0,accountStatus:'active',onboardingComplete:true});
 rows.set('games/tower-stack',{status:'approved',source:'builtin',activeVersionId:'v1'});
 return {rows,advance:ms=>now+=ms,adapter:createTowerStackVerifier(db,rules,{clock:()=>now,newSeed:()=>seed,newId:()=>String(++seq)})};
}
test('private challenge computes receipt once and rejects misses of the server clock or version',async()=>{
 const x=fixture(),[a,b]=await Promise.all([x.adapter.issue('alice'),x.adapter.issue('alice')]);
 assert.deepEqual(a,b);
 await assert.rejects(x.adapter.verify('bob',a.sessionId,small),{status:404});
 x.advance(2309);
 await assert.rejects(x.adapter.verify('alice',a.sessionId,small),/too quickly/);
 x.advance(1);
 const data=await Promise.all([x.adapter.verify('alice',a.sessionId,small),x.adapter.verify('alice',a.sessionId,small)]);
 assert.ok(data.every(r=>r.points===20));assert.equal(data.filter(r=>r.alreadyVerified).length,1);
 await assert.rejects(x.adapter.verify('alice',a.sessionId,[...small,1]),/already has different evidence/);
 const key='users/alice/verifiedPointRuns/'+a.sessionId;
 assert.equal(x.rows.get(key).verification.points,20);
 const old=await x.adapter.issue('alice');
 x.rows.get('games/tower-stack').activeVersionId='v2';
 await assert.rejects(x.adapter.verify('alice',old.sessionId,small),/expired or replaced/);
 const next=await x.adapter.issue('alice');x.advance(WINDOW_MS);
 await assert.rejects(x.adapter.verify('alice',next.sessionId,small),/expired or replaced/);
 assert.equal(x.rows.get('users/alice').coins,0);
 assert.equal([...x.rows.keys()].filter(k=>k.includes('/ledger/')).length,0);
});
