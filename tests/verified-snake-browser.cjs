'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {replaySnake}=require('../Backend/functions/verified-snake.cjs');
const asset=path.resolve(__dirname,'../Games/assets');

async function mount(page,challenge={}){
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>');
 // Keep the real shared scheduler. Drive its frames with a deterministic clock.
 await page.evaluate(()=>{
  const pending=new Map();let seq=0,time=100;
  window.requestAnimationFrame=fn=>{const id=++seq;pending.set(id,fn);return id;};
  window.cancelAnimationFrame=id=>pending.delete(id);
  window.advanceSnake=ms=>{
   while(ms>0){
    const jump=Math.min(5,ms);time+=jump;ms-=jump;
    const queue=[...pending.values()];pending.clear();
    for(const fn of queue)fn(time);
   }
  };
 });
 for(const file of ['shared/core.js','engines/snake/engine.js'])await page.addScriptTag({path:path.join(asset,file)});
 return page.evaluate(extra=>{
  const root=document.querySelector('main'),noop=()=>{};
  const saved={snake:[{x:3,y:2},{x:2,y:2},{x:1,y:2}],direction:{x:1,y:0},food:{x:8,y:8},level:4,score:88,eaten:5};
  const verified=extra===null?null:{gameId:'snake',verifierId:'snake-arcade-v1',seed:149,difficulty:'easy',maxTicks:4096,maxTurns:2048,...extra};
  window.results=[];window.saves=0;
  window.snake=KiroEngines.get('snake').create({root,verified,saved,difficulty:'hard',setLevel:noop,setScore:noop,setStatus:noop,
   save:()=>window.saves++,finish:r=>window.results.push(r),sfx:{good:noop,win:noop}});
  window.snake.start();
 },challenge);
}
async function proof(page){
 return page.evaluate(()=>window.results.at(-1));
}
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const size of [{width:320,height:568},{width:740,height:390}]){
   const page=await browser.newPage({viewport:size,hasTouch:true,isMobile:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await mount(page);
   await page.getByRole('button',{name:'Up',exact:true}).tap();
   await page.keyboard.press('ArrowDown'); // Reverse against queued Up: ignored.
   await page.evaluate(()=>advanceSnake(130)); // Would step on local (hard) settings.
   assert.match(await page.locator('.sn-head').innerText(),/Fruit 0 \/ 20/);
   await page.evaluate(()=>advanceSnake(65));
   assert.match(await page.locator('.sn-head').innerText(),/Fruit 1 \/ 20/);
   assert.equal(await page.evaluate(()=>window.snake.serialize()),null);
   await page.evaluate(()=>{window.snake.pause();advanceSnake(1000);window.snake.reset();});
   assert.match(await page.locator('.sn-head').innerText(),/Score 0/);
   await page.keyboard.press('ArrowUp');
   await page.evaluate(()=>advanceSnake(2500));
   const result=await proof(page);
   assert.deepEqual(result.proof.actions,[11,[1,'u']]);
   const [ticks,...turns]=result.proof.actions;
   const replay=replaySnake(149,'easy',{ticks,turns});
   assert.equal(result.score,12);
   assert.equal(result.score,replay.points);
   assert.equal(replay.outcome,'wall');
   assert.equal(await page.evaluate(()=>window.saves),0);
   assert.equal(await page.evaluate(()=>window.snake.nextLevel()),false);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  const limited=await browser.newPage();
  await mount(limited,{maxTicks:2});
  await limited.evaluate(()=>advanceSnake(500));
  assert.match((await proof(limited)).detail,/move limit/);
  assert.equal((await proof(limited)).proof,undefined);
  await limited.close();
  const turnLimited=await browser.newPage();
  await mount(turnLimited,{maxTurns:1});
  await turnLimited.keyboard.press('ArrowUp');await turnLimited.keyboard.press('ArrowRight');
  await turnLimited.evaluate(()=>advanceSnake(800));
  assert.equal((await proof(turnLimited)).proof,undefined);
  await turnLimited.close();
  const practice=await browser.newPage();
  await mount(practice,null);
  assert.equal(await practice.evaluate(()=>window.snake.serialize().score),88);
  await practice.evaluate(()=>{window.snake.pause();window.snake.reset();advanceSnake(3000);});
  assert.equal((await proof(practice)).proof,undefined);
  assert.ok(await practice.evaluate(()=>window.saves)>0);
  console.log('PASS: portrait/landscape keyboard and touch Snake controls, trusted difficulty, repeatable seed, terminal proof parity, caps, and practice isolation.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
