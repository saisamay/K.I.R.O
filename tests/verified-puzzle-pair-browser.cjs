'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {seededTiles,replay2048}=require('../Backend/functions/verified-2048.cjs');
const {seededWaterSort,replayWaterSort}=require('../Backend/functions/verified-water-sort.cjs');
const r2048=require('../Games/assets/engines/2048/rules.js');
const water=require('../Games/assets/engines/water-sort/rules.js');
const dir=path.join(__dirname,'../Games/assets');
const map={left:'ArrowLeft',right:'ArrowRight',up:'ArrowUp',down:'ArrowDown'};
async function mount(page,verified){
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>');
 for(const file of ['shared/core.js','engines/'+verified.gameId+'/rules.js','engines/'+verified.gameId+'/engine.js'])
  await page.addScriptTag({path:path.join(dir,file)});
 await page.evaluate(v=>{
  const root=document.querySelector('main'),nop=()=>{};
  const ctx={root,verified:v,difficulty:v.difficulty,setLevel:nop,setStatus:nop,setScore:nop,save:nop,
   finish(result){window.result=result;},sfx:{click:nop,bad:nop,good:nop,win:nop}};
  window.engine=KiroEngines.get(v.gameId).create(ctx);
  window.engine.start();
 },verified);
}
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const p2=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
  await mount(p,{gameId:'2048',difficulty:'normal',seed:0,maxActions:1500});
  const rng=seededTiles(0);let board=r2048.newBoard(rng);
  const directions=Object.keys(map);let n=0;
  while(r2048.canMove(board)){
   const legal=directions.find(d=>r2048.move(board,d,()=>0).moved);
   assert.ok(legal&&n++<500);
   board=r2048.move(board,legal,rng).board;
   await p.keyboard.press(map[legal]);
  }
  const first=await p.evaluate(()=>window.result);
  assert.equal(await p.getByRole('button',{name:'Undo',exact:true}).isDisabled(),true);
  assert.equal(first.score,replay2048(r2048,0,first.proof.actions).points);
  assert.equal(first.proof.actions.length,n);
  await mount(p2,{gameId:'water-sort',difficulty:'easy',seed:0,level:1,maxActions:240,maxHints:8});
  const tubes=water.generate(1,'easy',seededWaterSort(0)).tubes;
  const solution=water.solve(tubes,4,60000);assert.ok(solution.length);
  await p2.getByRole('button',{name:'Hint',exact:true}).tap();
  await p2.getByRole('button',{name:'Reset level',exact:true}).tap();
  const tapTube=i=>p2.getByRole('button',{name:new RegExp('^Tube '+(i+1)+',')}).tap();
  await tapTube(solution[0][0]);await tapTube(solution[0][1]);await p2.getByRole('button',{name:'Undo',exact:true}).tap();
  for(const [from,to] of solution){await tapTube(from);await tapTube(to);}
  await p2.waitForFunction(()=>window.result!==undefined);
  const second=await p2.evaluate(()=>window.result);
  assert.deepEqual(second.proof.actions.slice(0,4),['hint','reset',solution[0].slice(0,2),'undo']);
  assert.equal(second.score,replayWaterSort(water,{seed:0,level:1,difficulty:'easy'},second.proof.actions).points);
  console.log('PASS: browser 2048 keyboard and Water Sort touch score/state match the exact server replay.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
