'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const rules=require('../../Games/assets/engines/block-puzzle/rules.js');
const {seededTiles}=require('./verified-2048.cjs');
const {createEconomy}=require('./economy.cjs');
const {createBlockPuzzleRewardVerifier,replayBlockPuzzle,MAX_ACTIONS,WINDOW_MS,MAX_STARTS_PER_DAY}=require('./verified-block-puzzle.cjs');

const read=name=>fs.readFileSync(path.join(__dirname,'../../Games/assets',name),'utf8');
const engineSource=read('engines/block-puzzle/engine.js'),coreSource=read('shared/core.js');
function playExactEngine(seed,{practice=false,alternate=false}={}){
 const cells=[],timers=new Map();
 let sequence=0,finish,definition,lastScore,localSaves=0,trayRoot;
 function node(tag,kind){
  const events={};
  const n={children:[],style:{setProperty(){}},dataset:{},
   classList:{add(){},remove(){}},setAttribute(){},append(...args){n.children.push(...args);},replaceChildren(){n.children=[];},remove(){},
   addEventListener(name,action){events[name]=action;},click(){events.click?.();}
  };
  if(kind==='bp-cell')cells.push(n);
  if(kind==='bp-tray')trayRoot=n;
  return n;
 }
 const globals={KiroBlockPuzzleRules:rules,document:{},setTimeout(fn){timers.set(++sequence,fn);return sequence;},clearTimeout(id){timers.delete(id);}};
 vm.createContext(globals);globals.window=globals;
 vm.runInContext(coreSource,globals);
 Object.assign(globals.KiroShared,{styles(){},el:node,button:()=>node('button',''),listen(){return()=>{};},haptic(){}});
 globals.KiroEngines={register(id,value){assert.equal(id,'block-puzzle');definition=value;}};
 vm.runInContext(engineSource,globals);
 globals.randomPractice=globals.KiroShared.rng(seed);vm.runInContext('Math.random=randomPractice',globals);
 const ctx={difficulty:'normal',saved:null,root:node(),setLevel(){},setStatus(){},setScore(n){lastScore=n;},
  save(){localSaves++;},sfx:{good(){},click(){},bad(){}},finish(x){finish=x;}};
 if(!practice)ctx.verified={sessionId:'s',seed,difficulty:'normal',level:1};
 const e=definition.create(ctx);e.start();
 const initial=Array.from(e.serialize().tray),actions=[];
 let hadInvalid,hadCombo=false;
 const flush=()=>{while(timers.size){const [id,callback]=timers.entries().next().value;timers.delete(id);callback();}};
 while(!finish){
  const state=e.serialize(),available=[];
  for(const i of [0,1,2]){
   const shape=rules.SHAPES.find(piece=>piece.id===state.tray[i]);if(!shape)continue;
   for(let row=0;row<8;row++)for(let col=0;col<8;col++){
    if(rules.canPlace(state.board,shape,row,col))available.push([i,row,col]);
    else if(!hadInvalid&&!actions.length){
     trayRoot.children[i].click();cells[row*8+col].click();hadCombo ||= e.serialize().combo>1;flush();
     assert.deepEqual(e.serialize(),state,'rejected input must change no gameplay fields');
     // Clear active selection without changing tray or progress.
     trayRoot.children[i].click();
     hadInvalid=[i,row,col];
    }
   }
  }
  assert.ok(available.length);
  const action=alternate?available.at(-1):available[0];
  const [i,row,col]=action;
  trayRoot.children[i].click();cells[row*8+col].click();hadCombo ||= e.serialize().combo>1;flush();
  assert.ok(e.serialize().score>state.score);
  hadCombo ||= e.serialize().combo>1;
  actions.push(action);
  assert.ok(actions.length<=MAX_ACTIONS);
 }
 const terminal=e.serialize();
 assert.equal(lastScore,finish.score);
 if(!practice){
  assert.deepEqual(JSON.parse(JSON.stringify(finish.proof)),{actions});
  assert.equal(localSaves,0,'verified play must not overwrite practice saves');
 }else{
  assert.equal(Object.hasOwn(finish,'proof'),false);
  assert.ok(localSaves>0);
 }
 return {initial,actions,score:finish.score,level:finish.level,lines:terminal.totalLines,hadCombo,hadInvalid};
}
test('actual browser engine and verifier agree on seeded tray sequence, line scoring, combo and no-fit finish',()=>{
 for(const [seed,score,moves,lines] of [[0,262,32,10],[1,44,11,0],[7,350,26,9],[11,409,38,14]]){
  const e=playExactEngine(seed),out=replayBlockPuzzle(rules,seed,e.actions);
  assert.deepEqual(e.initial,rules.newTray(seededTiles(seed)).map(x=>x.id));
  assert.deepEqual(out,{points:score,moves,lines,level:e.level,reason:'no-fit'});
  assert.equal(out.points,e.score);
  assert.equal(out.lines,e.lines);
 }
 assert.equal(playExactEngine(7).hadCombo,true);
 assert.ok(playExactEngine(7,{practice:true}).score>0);
 // Exact original formula: base placement plus ten times the square of lines,
 // scaled by one through five for consecutive clearing placements.
 assert.deepEqual(rules.scorePlacement({score:50,combo:4,totalLines:9,level:1},{gained:43,lines:2}),
  {score:265,combo:5,totalLines:11,level:2});
 assert.deepEqual(rules.scorePlacement({score:50,combo:9,totalLines:9,level:1},{gained:3,lines:0}),
  {score:53,combo:0,totalLines:9,level:1});
});

test('proof shape, used slots, non-fitting moves, early and trailing placements are rejected',()=>{
 const e=playExactEngine(7),seed=7;
 for(const a of [null,[],Array(2),[Array(3)],[[0,0]],[[0,0,0,9]],[[3,0,0]],[[0,-1,0]],[[0,0,8]],{actions:e.actions,score:1900},Array(MAX_ACTIONS+1).fill([0,0,0])]){
  assert.throws(()=>replayBlockPuzzle(rules,seed,a),{status:400});
 }
 assert.throws(()=>replayBlockPuzzle(rules,seed,[e.hadInvalid]),{status:409,message:'Block Puzzle piece does not fit'});
 assert.throws(()=>replayBlockPuzzle(rules,seed,[e.actions[0],e.actions[0]]),{status:409,message:'Block Puzzle tray slot already used'});
 assert.throws(()=>replayBlockPuzzle(rules,seed,e.actions.slice(0,-1)),{status:409,message:'Block Puzzle round is not complete'});
 assert.throws(()=>replayBlockPuzzle(rules,seed,[...e.actions,[0,0,0]]),{status:409,message:'Block Puzzle round already completed'});
 assert.throws(()=>replayBlockPuzzle(rules,-1,e.actions),{status:400});
});

test('bounded verified round can settle at its agreed placement limit, not before',()=>{
 // Narrow work-limit harness: every accepted slot leaves room. The previous
 // test covers legality, scoring, and terminal behavior on unmodified rules.
 const fixture={...rules,place:board=>({ok:true,board,gained:1,lines:0}),hasAnyMove:()=>true};
 const a=Array.from({length:MAX_ACTIONS},(_,i)=>[i%3,0,0]);
 assert.deepEqual(replayBlockPuzzle(fixture,1,a),{points:360,level:1,lines:0,moves:360,reason:'move-limit'});
 assert.throws(()=>replayBlockPuzzle(fixture,1,a.slice(0,-1)),{status:409});
});

function setup(seed=7){
 const rows=new Map();let tail=Promise.resolve(),now=123456,n=0;
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 const db={collection,runTransaction(fn){
  const work=tail.then(async()=>{
   const writes=new Map();
   const tx={
    async get(ref){assert.equal(writes.size,0,'reads before writes');return {data:()=>structuredClone(rows.get(ref.key))};},
    set(ref,value,{merge}={}){writes.set(ref.key,merge?{...structuredClone(rows.get(ref.key)),...structuredClone(value)}:structuredClone(value));},
    create(ref,value){assert.equal(rows.has(ref.key),false,'duplicate round');writes.set(ref.key,structuredClone(value));}
   };
   const result=await fn(tx);for(const [key,value] of writes)rows.set(key,value);return result;
  });
  tail=work.catch(()=>{});return work;
 }};
 const clock=()=>now;
 const version={gameId:'block-puzzle',versionNumber:1,runtimeEntry:'bundled-v2:block-puzzle',config:{engine:'v2',gameId:'block-puzzle'}};
 rows.set('games/block-puzzle',{status:'approved',source:'builtin',activeVersionId:'1'});
 rows.set('games/block-puzzle/versions/1',version);
 for(const uid of ['alice','bob'])rows.set('users/'+uid,{uid,accountStatus:'active',onboardingComplete:true,coins:0});
 const adapter=createBlockPuzzleRewardVerifier(db,rules,{clock,newSeed:()=>seed,newId:()=>String(++n)});
 return {rows,adapter,version,economy:createEconomy(db,clock),advance:ms=>now+=ms};
}
test('canonical identity, account ownership, receipt verification, duplicate claim and bank carries',async()=>{
 const {rows,adapter,economy,advance}=setup(),e=playExactEngine(7);
 const [a,b]=await Promise.all([adapter.issue('alice'),adapter.issue('alice')]);
 assert.deepEqual(a,b);assert.equal(a.maxActions,MAX_ACTIONS);assert.equal(a.difficulty,'normal');
 await assert.rejects(adapter.verify('bob',a.sessionId,e.actions),{status:404});
 await assert.rejects(adapter.verify('alice',a.sessionId,e.actions),{status:409});
 advance(5000);
 const replies=await Promise.all([adapter.verify('alice',a.sessionId,e.actions),adapter.verify('alice',a.sessionId,e.actions)]);
 assert.equal(replies.filter(x=>x.alreadyVerified).length,1);
 assert.ok(replies.every(x=>x.points===350));
 const receipt=rows.get('users/alice/verifiedPointRuns/'+a.sessionId).verification;
 assert.equal(receipt.versionId,'1');assert.equal(receipt.verifierId,'block-puzzle-v1');assert.equal(receipt.points,350);
 const other=playExactEngine(7,{alternate:true});
 assert.notDeepEqual(other.actions,e.actions);
 await assert.rejects(adapter.verify('alice',a.sessionId,other.actions),{status:409});
 const result=await economy.settleVerifiedPoints('alice',a.sessionId);
 assert.equal(result.coins,0);assert.equal(result.pendingPoints,350);
 const next=await adapter.issue('alice');
 advance(5000);await adapter.verify('alice',next.sessionId,e.actions);
 const paid=await Promise.all([economy.settleVerifiedPoints('alice',next.sessionId),economy.settleVerifiedPoints('alice',next.sessionId)]);
 assert.ok(paid.every(x=>x.coins===1&&x.pendingPoints===200));
 assert.equal(paid.filter(x=>x.alreadyClaimed).length,1);
});
test('untrusted runtime, archived catalog, expired runs and daily challenge limit fail closed',async()=>{
 const {rows,adapter,version,advance}=setup();
 const s=await adapter.issue('alice'),e=playExactEngine(7);
 advance(5000);
 rows.set('games/block-puzzle/versions/1',{...version,runtimeEntry:'isolated-mog:bad'});
 await assert.rejects(adapter.issue('alice'),{status:404});
 await assert.rejects(adapter.verify('alice',s.sessionId,e.actions),{status:409});
 rows.set('games/block-puzzle/versions/1',version);
 const game=rows.get('games/block-puzzle');
 rows.set('games/block-puzzle',{...game,status:'archived'});
 await assert.rejects(adapter.verify('alice',s.sessionId,e.actions),{status:409});
 rows.set('games/block-puzzle',game);
 for(let n=1;n<MAX_STARTS_PER_DAY;n++){advance(WINDOW_MS);await adapter.issue('alice');}
 advance(WINDOW_MS);
 await assert.rejects(adapter.verify('alice',s.sessionId,e.actions),{status:409});
 await assert.rejects(adapter.issue('alice'),e=>e.status===429&&e.retryAfter>0);
 advance(86400000);
 assert.ok(await adapter.issue('alice'));
});
