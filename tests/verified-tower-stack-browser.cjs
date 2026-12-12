'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const rules=require('../Games/assets/engines/tower-stack/engine.js');
const {replayTowerStack}=require('../Backend/functions/verified-tower-stack.cjs');
const asset=path.resolve(__dirname,'../Games/assets');
const trace=[51,26,36,42,74,1,1],seed=704;

async function mount(page,verified){
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>');
 await page.evaluate(()=>{
  const pending=new Map();let seq=0,time=100;
  window.requestAnimationFrame=fn=>{const id=++seq;pending.set(id,fn);return id;};
  window.cancelAnimationFrame=id=>pending.delete(id);
  const frame=ms=>{time+=ms;const queued=[...pending.values()];pending.clear();for(const fn of queued)fn(time);};
  window.advanceTower=ms=>{
   if(!ms){frame(0);return;}
   while(ms>0){const jump=Math.min(5,ms);frame(jump);ms-=jump;}
  };
 });
 for(const file of ['shared/core.js','engines/tower-stack/engine.js'])await page.addScriptTag({path:path.join(asset,file)});
 await page.evaluate(cfg=>{
  const noop=()=>{};
  const verified=cfg?{gameId:'tower-stack',verifierId:'tower-stack-v1',seed:704,difficulty:'normal',...cfg}:null;
  const saved={blocks:[{x:70,width:220},{x:80,width:200}],movingX:100,width:200,score:99};
  window.results=[];window.saves=0;
  window.tower=KiroEngines.get('tower-stack').create({root:document.querySelector('main'),verified,saved,setScore:noop,setLevel:noop,
   setStatus:noop,save:()=>window.saves++,finish:x=>window.results.push(x),sfx:{click:noop,good:noop,bad:noop}});
  tower.start();advanceTower(0);
 },verified);
}

(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:320,height:568},{width:740,height:390}]){
   const page=await browser.newPage({viewport,hasTouch:true,isMobile:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await mount(page,{maxActions:512});
   assert.equal(await page.evaluate(()=>tower.serialize()),null);
   assert.match(await page.locator('.ts-info').innerText(),/Height 0/);
   const tap=()=>page.getByRole('button',{name:'Drop block',exact:true}).tap();
   await tap(); // No logical ticks yet; a zero-time action can't be captured.
   assert.match(await page.locator('.ts-info').innerText(),/Height 0/);
   // Prove that a retry clears the trace and returns to the same seed.
   await page.evaluate(()=>{advanceTower(510);tower.pause();advanceTower(5000);tower.reset();advanceTower(0);});
   for(let i=0;i<trace.length;i++){
    await page.evaluate(ms=>advanceTower(ms),trace[i]*10);
    if(i%3===0)await tap();
    else if(i%3===1)await page.keyboard.press('Space');
    else await page.locator('.ts-wrap canvas').tap();
   }
   const result=await page.evaluate(()=>results[0]);
   assert.deepEqual(result.proof.actions,trace);
   const replay=replayTowerStack(rules,seed,result.proof.actions);
   assert.equal(result.score,replay.points);
   assert.equal(result.level,replay.level);
   assert.equal(result.score,20);
   assert.equal(await page.evaluate(()=>saves),0);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  const limited=await browser.newPage();
  await mount(limited,{maxActions:1});
  await limited.evaluate(()=>advanceTower(510));
  await limited.getByRole('button',{name:'Drop block',exact:true}).click();
  assert.match(await limited.evaluate(()=>results[0].detail),/drop limit/);
  assert.equal(await limited.evaluate(()=>results[0].proof),undefined);
  await limited.close();
  const practice=await browser.newPage();
  await mount(practice,null);
  assert.equal(await practice.evaluate(()=>tower.serialize().score),99);
  await practice.evaluate(()=>tower.pause());
  assert.equal(await practice.evaluate(()=>saves),1);
  console.log('PASS: Tower Stack verified play uses real Chromium touch, spacebar and canvas input at 320×568 and 740×390. Seed, retry, score, cap, and proof exactly match server replay; practice remains separate.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
