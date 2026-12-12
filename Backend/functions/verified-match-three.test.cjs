'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const rules=require('../../Games/assets/engines/match-three/rules.js');
const {seededTiles}=require('./verified-2048.cjs');
const {createEconomy}=require('./economy.cjs');
const {createMatchThreeRewardVerifier,replayMatchThree,MAX_ACTIONS,MAX_STARTS_PER_DAY,WINDOW_MS}=require('./verified-match-three.cjs');

const engineSource=fs.readFileSync(path.join(__dirname,'../../Games/assets/engines/match-three/engine.js'),'utf8');
const coreSource=fs.readFileSync(path.join(__dirname,'../../Games/assets/shared/core.js'),'utf8');

// Run the checked-in browser engine as-is against minimal DOM/timer adapters.
// Install the numeric RNG after create() consumes its throwaway practice board,
// thus exactly reproducing the verified startup contract: seed before start().
function playExactEngine(seed,difficulty='hard',level=1,{alternate=false}={}){
 const cells=[],timers=new Map();
 let sequence=0,finish,definition,score;
 const node=(tag,kind)=>{const events={};const stub={style:{},dataset:{},
  classList:{add(){},remove(){}},setAttribute(){},append(){},replaceChildren(){},remove(){},
  addEventListener(name,action){events[name]=action;},click(){events.click();}
 };if(tag==='button'&&kind==='mt-cell')cells.push(stub);return stub;};
 const globals={KiroMatchThreeRules:rules,
  document:{},setTimeout(fn){timers.set(++sequence,fn);return sequence;},clearTimeout(id){timers.delete(id);}};
 vm.createContext(globals);
 vm.runInContext(coreSource,globals);
 globals.KiroEngines={register(id,value){assert.equal(id,'match-three');definition=value;}};
 Object.assign(globals.KiroShared,{styles(){},el:node,listen(){return()=>{};},haptic(){}});
 vm.runInContext(engineSource,globals);
 globals.randomPractice=globals.KiroShared.rng(451);
 vm.runInContext('Math.random=randomPractice',globals); // discarded, historical pre-start board
 const ctx={difficulty,saved:null,root:node(),setLevel(){},setStatus(){},setScore(n){score=n;},
  save(){},sfx:{good(){},win(){},bad(){}},finish(x){finish=x;}};
 const e=definition.create(ctx);
 globals.seeded=globals.KiroShared.rng(seed);
 vm.runInContext('Math.random=seeded',globals);
 if(level===1)e.start();
 else{
  e.nextLevel();
  for(let i=2;i<level;i++)e.nextLevel();
  // For an explicitly higher trusted level, reset once with a fresh verified
  // stream before applying evidence, rather than reusing practice RNG state.
  globals.seeded=globals.KiroShared.rng(seed);
  vm.runInContext('Math.random=seeded',globals);
  e.reset();
 }
 const initial=e.serialize(),actions=[];
 let hadInvalid;
 const flush=()=>{while(timers.size){const [id,callback]=timers.entries().next().value;timers.delete(id);callback();}};
 function validMoves(board){
  const valid=[];
  for(let a=0;a<64;a++)for(const b of [a+1,a+8]){
   if(b>=64)continue;
   const swap=rules.swap(board,a,b);if(!swap.ok)continue;
   if(rules.matches(swap.board).size)valid.push([a,b]);
   else if(!hadInvalid)hadInvalid=[a,b];
  }
  return valid;
 }
 validMoves(initial.board);
 // A rejected browser attempt consumes neither a move nor the shared RNG.
 if(hadInvalid){cells[hadInvalid[0]].click();cells[hadInvalid[1]].click();flush();
  assert.deepEqual(Array.from(e.serialize().board),Array.from(initial.board));assert.equal(e.serialize().moves,initial.moves);}
 while(!finish){
  const candidates=validMoves(e.serialize().board);
  const pair=(alternate?candidates.at(-1):candidates[0]);assert.ok(pair,'engine must expose a playable board');
  const [a,b]=pair;const prior=e.serialize();
  cells[a].click();cells[b].click();flush();
  assert.equal(e.serialize().moves,prior.moves-1);
  actions.push(pair);assert.ok(actions.length<=MAX_ACTIONS);
 }
 const terminal=e.serialize();
 assert.equal(score,finish.score);
 return {actions,points:finish.score,won:finish.win,movesRemaining:terminal.moves,target:terminal.target,initial:Array.from(initial.board),hadInvalid};
}
const round=(seed,difficulty='hard',level=1)=>({seed,difficulty,level});
test('exact engine/browser RNG parity: early win, move-limit loss, cascades, dead-board reshuffle and level targets',()=>{
 const cases=[
  {seed:0,points:1920,moves:14,won:true,reshuffles:0},
  {seed:1,points:1480,moves:18,won:false,reshuffles:0},
  {seed:428,points:1800,moves:18,won:true,reshuffles:1}
 ];
 for(const {seed,points,moves,won,reshuffles} of cases){
  const a=playExactEngine(seed),backend=replayMatchThree(rules,round(seed),a.actions);
  assert.deepEqual(a.initial,rules.newBoard(seededTiles(seed)));
  assert.deepEqual(backend,{points,won,moves,movesRemaining:a.movesRemaining,target:a.target,reshuffles});
  assert.equal(backend.points,a.points);assert.equal(backend.won,a.won);
 }
 for(const [seed,difficulty,level] of [[333,'easy',1],[99,'medium',2],[89,'hard',20]]){
  const engine=playExactEngine(seed,difficulty,level),backend=replayMatchThree(rules,round(seed,difficulty,level),engine.actions);
  assert.equal(backend.points,engine.points);assert.equal(backend.won,engine.won);
  assert.equal(backend.target,engine.target);assert.equal(backend.movesRemaining,engine.movesRemaining);
 }
});

test('proof shape, limits, non-matching moves, premature proof, and trailing swaps rejected',()=>{
 const a=playExactEngine(0),r=round(0);
 for(const actions of [[],null,Array(1),[Array(2)],[[null,1]],[[0,64]],[[0,0]],[[7,8]],[[0,9]],
  [a.actions[0].concat(2)],{score:4000,actions:a.actions},Array(MAX_ACTIONS+1).fill([0,1])]){
  assert.throws(()=>replayMatchThree(rules,r,actions),{status:400});
 }
 assert.throws(()=>replayMatchThree(rules,r,[a.hadInvalid]),{status:409,message:'Match Three swap does not create a match'});
 assert.throws(()=>replayMatchThree(rules,r,a.actions.slice(0,-1)),{status:409,message:'Match Three round is not complete'});
 assert.throws(()=>replayMatchThree(rules,r,[...a.actions,a.actions[0]]),{status:409,message:'Match Three round already completed'});
 assert.throws(()=>replayMatchThree(rules,round(2**32),a.actions),{status:400});
 assert.throws(()=>replayMatchThree(rules,round(0,'world',1),a.actions),{status:400});
 const reverse=a.actions.map(([x,y])=>[y,x]);
 assert.deepEqual(replayMatchThree(rules,r,reverse),replayMatchThree(rules,r,a.actions));
});

function setup(seed=0){
 const rows=new Map();let tail=Promise.resolve(),now=123456,seq=0;
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:n=>collection(prefix+'/'+id+'/'+n)})});
 const db={collection,runTransaction(fn){
  const promise=tail.then(async()=>{
   const writes=new Map();
   const tx={
    async get(ref){assert.equal(writes.size,0,'reads before writes');return {data:()=>structuredClone(rows.get(ref.key))};},
    set(ref,value,{merge}={}){writes.set(ref.key,merge?{...structuredClone(rows.get(ref.key)),...structuredClone(value)}:structuredClone(value));},
    create(ref,value){assert.equal(rows.has(ref.key),false,'duplicate round');writes.set(ref.key,structuredClone(value));}
   };
   const result=await fn(tx);for(const [key,value] of writes)rows.set(key,value);return result;
  });
  tail=promise.catch(()=>{});return promise;
 }};
 const clock=()=>now;
 const version={gameId:'match-three',versionNumber:1,runtimeEntry:'bundled-v2:match-three',config:{engine:'v2',gameId:'match-three'}};
 rows.set('games/match-three',{status:'approved',source:'builtin',activeVersionId:'1'});
 rows.set('games/match-three/versions/1',version);
 for(const uid of ['alice','bob'])rows.set('users/'+uid,{uid,accountStatus:'active',onboardingComplete:true,coins:0});
 const adapter=createMatchThreeRewardVerifier(db,rules,{clock,newSeed:()=>seed,newId:()=>String(++seq)});
 return {rows,adapter,version,economy:createEconomy(db,clock),advance:ms=>now+=ms};
}

test('version-bound issuance, UID isolation, canonical replay receipt, duplicate claim and carried points',async()=>{
 const {adapter,rows,economy,advance}=setup(0),opts={difficulty:'hard'};
 const [a,b]=await Promise.all([adapter.issue('alice',opts),adapter.issue('alice',opts)]);
 assert.deepEqual(a,b);assert.equal(a.moveLimit,18);
 await assert.rejects(adapter.issue('alice',{difficulty:'easy'}),{status:409});
 const {actions}=playExactEngine(a.seed);
 await assert.rejects(adapter.verify('bob',a.sessionId,actions),{status:404});
 await assert.rejects(adapter.verify('alice',a.sessionId,actions),{status:409});
 advance(10000);
 const reverse=actions.map(([x,y])=>[y,x]);
 const replies=await Promise.all([adapter.verify('alice',a.sessionId,actions),adapter.verify('alice',a.sessionId,reverse)]);
 assert.equal(replies.filter(reply=>reply.alreadyVerified).length,1);
 assert.ok(replies.every(reply=>reply.points===1920&&reply.won));
 const persisted=rows.get('users/alice/verifiedPointRuns/'+a.sessionId);
 assert.equal(persisted.verification.evidenceHash.length,64);
 assert.equal(persisted.verification.versionId,'1');assert.equal(persisted.verification.gameId,'match-three');
 const alt=playExactEngine(a.seed,'hard',1,{alternate:true});
 assert.notDeepEqual(alt.actions,actions);
 await assert.rejects(adapter.verify('alice',a.sessionId,alt.actions),{status:409});
 const payment=await Promise.all([economy.settleVerifiedPoints('alice',a.sessionId),economy.settleVerifiedPoints('alice',a.sessionId)]);
 assert.ok(payment.every(x=>x.coins===3&&x.pendingPoints===420));
 assert.equal(payment.filter(x=>x.alreadyClaimed).length,1);
});

test('canonical runtime and version, disabled users, expiry and daily issuance are enforced',async()=>{
 const {adapter,rows,version,advance}=setup(1),options={difficulty:'hard'};
 const a=await adapter.issue('alice',options),{actions}=playExactEngine(a.seed);
 advance(10000);
 rows.set('games/match-three/versions/1',{...version,runtimeEntry:'isolated-mog:123'});
 await assert.rejects(adapter.issue('alice'),{status:404});
 await assert.rejects(adapter.verify('alice',a.sessionId,actions),{status:409});
 rows.set('games/match-three/versions/1',version);
 const account=rows.get('users/alice');
 rows.set('users/alice',{...account,accountStatus:'disabled'});
 await assert.rejects(adapter.verify('alice',a.sessionId,actions),{status:404});
 rows.set('users/alice',account);
 for(let n=1;n<MAX_STARTS_PER_DAY;n++){
  advance(WINDOW_MS);
  await adapter.issue('alice',options);
 }
 await assert.rejects(adapter.verify('alice',a.sessionId,actions),{status:409});
 advance(WINDOW_MS);
 await assert.rejects(adapter.issue('alice',options),e=>e.status===429&&e.retryAfter>0);
 advance(86400000);
 assert.ok(await adapter.issue('alice',options));
});
