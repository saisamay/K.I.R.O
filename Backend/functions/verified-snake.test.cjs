'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {seededTiles}=require('./verified-2048.cjs');
const {createSnakeVerifier,replaySnake,MAX_TICKS,MAX_TURNS,WINDOW_MS}=require('./verified-snake.cjs');
const {parseRequest}=require('./request.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../../Games/assets/engines/snake/engine.js'),'utf8');
const directions={u:[0,-1,'ArrowUp'],d:[0,1,'ArrowDown'],l:[-1,0,'ArrowLeft'],r:[1,0,'ArrowRight']};

function engineFixture(seed,difficulty){
 const noop=()=>{},paint={addColorStop:noop};
 const g=new Proxy({createLinearGradient:()=>paint,createRadialGradient:()=>paint},{get:(o,k)=>o[k]||noop});
 const el=()=>({setAttribute:noop,append:noop,remove:noop,addEventListener:noop,getContext:()=>g});
 let key,callback,registration,result;
 const math=Object.create(Math);math.random=seededTiles(seed);
 const env={Math:math,performance:{now:()=>0},document:{createElement:el,createTextNode:el,addEventListener:(event,listener)=>{if(event==='keydown')key=listener;}},
  KiroEngines:{register(id,game){assert.equal(id,'snake');registration=game;}},
  KiroShared:{styles:noop,el,button:el,haptic:noop,swipe:()=>noop,createLoop(fn){callback=fn;return {start:noop};}}};
 vm.runInNewContext(source,env);
 const engine=registration.create({root:el(),difficulty,saved:null,setScore:noop,setLevel:noop,save:noop,setStatus:noop,
  finish:r=>{result=r;},sfx:{good:noop,win:noop}});
 engine.start();
 return {read:()=>JSON.parse(JSON.stringify(engine.serialize())),
  tick(turn,ms){if(turn)key({key:directions[turn][2],target:{},preventDefault:noop});callback(ms/1000+1e-6);},get result(){return result;}};
}

function pathToFood(s){
 const {snake,food,direction}=s;
 const goal=food.x+food.y*20;
 const blocked=new Set(snake.slice(0,-1).map(p=>p.x+p.y*20));
 const start=snake[0];
 const queue=[[start.x,start.y,null,direction.x,direction.y]],seen=new Set([start.x+start.y*20]);
 for(let i=0;i<queue.length;i++){
  const [x,y,first,dx,dy]=queue[i];
  for(const [d,[nx,ny]] of Object.entries(directions)){
   if(dx===-nx&&dy===-ny)continue;
   const px=x+nx,py=y+ny,index=px+py*20;
   if(px<0||px>=20||py<0||py>=20||blocked.has(index)||seen.has(index))continue;
   if(index===goal)return first||d;
   seen.add(index);queue.push([px,py,first||d,nx,ny]);
  }
 }
 return null;
}
function shippedRun(seed,difficulty,choose=pathToFood){
 const client=engineFixture(seed,difficulty);
 let s=client.read(),elapsed=0,ticks=0;const turns=[];
 while(!s.dead&&ticks<MAX_TICKS){
  ticks++;
  let choice=choose(s,ticks);
  if(choice&&directions[choice][0]===s.direction.x&&directions[choice][1]===s.direction.y)choice=null;
  if(choice)turns.push([ticks,choice]);
  const base={easy:175,normal:140,hard:105}[difficulty];
  const ms=Math.max(62,base-(s.level-1)*12-s.eaten*1.6);
  elapsed+=Math.round(ms*10);
  client.tick(choice,ms);
  s=client.read();
 }
 assert.ok(s.dead);
 return {proof:{ticks,turns},s,expected:{points:s.score,fruit:s.eaten,level:s.level,
  outcome:s.won?'goal':client.result.detail.includes('tail')?'tail':'wall',minElapsedMs:Math.ceil(elapsed/10)}};
}

function fixture(){
 const rows=new Map();let now=100000,seq=0,tail=Promise.resolve();
 const collection=prefix=>({doc:id=>({key:prefix+'/'+id,collection:name=>collection(prefix+'/'+id+'/'+name)})});
 const db={collection,runTransaction(fn){
  const tx=tail.then(async()=>{
   const puts=new Map();
   const result=await fn({
    async get(ref){assert.equal(puts.size,0);return {data:()=>structuredClone(rows.get(ref.key))};},
    create(ref,val){assert.ok(!rows.has(ref.key));puts.set(ref.key,structuredClone(val));},
    set(ref,val,opts){puts.set(ref.key,opts?.merge?{...rows.get(ref.key),...structuredClone(val)}:structuredClone(val));}
   });
   for(const [key,val] of puts)rows.set(key,val);
   return result;
  });
  tail=tx.catch(()=>{});return tx;
 }};
 for(const uid of ['alice','bob'])rows.set('users/'+uid,{uid,coins:0,accountStatus:'active',onboardingComplete:true});
 rows.set('games/snake',{source:'builtin',status:'approved',activeVersionId:'v1'});
 return {rows,adapter:createSnakeVerifier(db,{clock:()=>now,newSeed:()=>1,newId:()=>String(++seq)}),advance:ms=>now+=ms};
}

test('Snake timed replay exactly matches shipped practice outcomes and speed at three difficulties',()=>{
 const seen=new Set();
 for(const difficulty of ['easy','normal','hard']){
  for(const seed of [0,1,25,999,0xffffffff]){
   const {proof,expected}=shippedRun(seed,difficulty);
   assert.deepEqual(replaySnake(seed,difficulty,proof),expected);
   seen.add(expected.outcome);
  }
  const wall=shippedRun(1,difficulty,()=>null);
  assert.equal(wall.expected.outcome,'wall');assert.deepEqual(replaySnake(1,difficulty,wall.proof),wall.expected);
 }
 assert.ok(seen.has('goal'));
 const goal=shippedRun(1,'normal');
 assert.equal(goal.expected.fruit,20);
 assert.equal(goal.expected.points,300);
});

test('Snake differentiates own-body collisions from the moving tail and walls',()=>{
 // Once enough fruit is eaten, find a legal turn path into the non-tail body.
 function hitBody(s){
  let queue=[{body:s.snake,direction:[s.direction.x,s.direction.y],path:[]}];
  for(let depth=0;depth<6;depth++){
   const next=[];
   for(const node of queue)for(const [turn,[dx,dy]] of Object.entries(directions)){
    if(dx===-node.direction[0]&&dy===-node.direction[1])continue;
    const x=node.body[0].x+dx,y=node.body[0].y+dy;
    if(x<0||x>=20||y<0||y>=20||x===s.food.x&&y===s.food.y)continue;
    const path=[...node.path,turn];
    if(node.body.slice(0,-1).some(p=>p.x===x&&p.y===y))return path;
    next.push({body:[{x,y},...node.body.slice(0,-1)],direction:[dx,dy],path});
   }
   queue=next;
  }
  return [];
 }
 let crash=[];
 const client=shippedRun(1,'normal',s=>{
  if(!crash.length&&s.eaten>=3)crash=hitBody(s);
  return crash.length?crash.shift():pathToFood(s);
 });
 assert.equal(client.expected.outcome,'tail');
 assert.equal(client.expected.points,36);
 assert.deepEqual(replaySnake(1,'normal',client.proof),client.expected);
});

test('Snake rejects raw score, invalid ticks, direction reversals, incomplete or trailing evidence',()=>{
 const wall=shippedRun(1,'normal',()=>null);
 for(const proof of [{ticks:1,turns:[],score:500},{ticks:MAX_TICKS+1,turns:[]},
  {ticks:3,turns:Array(1)},{ticks:3,turns:[[1,'u'],[1,'r']]},{ticks:3,turns:[[4,'r']]},
  {ticks:MAX_TICKS,turns:Array(MAX_TURNS+1).fill([1,'r'])}]){
  assert.throws(()=>replaySnake(1,'normal',proof),{status:400});
 }
 for(const turn of ['l','r'])assert.throws(()=>replaySnake(1,'normal',{ticks:wall.proof.ticks,turns:[[1,turn]]}),/Illegal Snake turn/);
 assert.throws(()=>replaySnake(1,'normal',{...wall.proof,ticks:wall.proof.ticks-1}),/not complete/);
 assert.throws(()=>replaySnake(1,'normal',{...wall.proof,ticks:wall.proof.ticks+1}),/already finished/);
 assert.throws(()=>parseRequest({body:{score:900}},'verified-snake-claim'),{status:404});
});

test('Snake timing is enforced by private server receipt, and the version/account is pinned',async()=>{
 const x=fixture();
 const [a,b]=await Promise.all([x.adapter.issue('alice','normal'),x.adapter.issue('alice','hard')]);
 assert.deepEqual(a,b);assert.equal(a.difficulty,'normal');
 const run=shippedRun(a.seed,a.difficulty);
 await assert.rejects(x.adapter.verify('bob',a.sessionId,run.proof),{status:404});
 x.advance(run.expected.minElapsedMs-1);
 await assert.rejects(x.adapter.verify('alice',a.sessionId,run.proof),/too quickly/);
 x.advance(1);
 const results=await Promise.all([x.adapter.verify('alice',a.sessionId,run.proof),x.adapter.verify('alice',a.sessionId,run.proof)]);
 assert.ok(results.every(r=>r.points===run.expected.points));
 assert.equal(results.filter(r=>r.alreadyVerified).length,1);
 await assert.rejects(x.adapter.verify('alice',a.sessionId,shippedRun(a.seed,a.difficulty,()=>null).proof),/different evidence/);
 const next=await x.adapter.issue('alice','normal');
 x.rows.get('games/snake').activeVersionId='v2';
 await assert.rejects(x.adapter.verify('alice',next.sessionId,run.proof),/expired or replaced/);
 const fresh=await x.adapter.issue('alice','normal');x.advance(WINDOW_MS);
 await assert.rejects(x.adapter.verify('alice',fresh.sessionId,run.proof),/expired or replaced/);
 assert.equal(x.rows.get('users/alice').coins,0);
 assert.equal([...x.rows.keys()].filter(k=>k.includes('/ledger/')).length,0);
 assert.equal(x.rows.get('users/alice/verifiedPointRuns/'+a.sessionId).verification.verifierId,'snake-arcade-v1');
});
