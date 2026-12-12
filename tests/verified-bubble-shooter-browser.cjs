'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const rules=require('../Games/assets/engines/bubble-shooter/rules.js');
const {replayBubbleShooter}=require('../Backend/functions/verified-bubble-shooter.cjs');
const sample=require('./fixtures/bubble-verified-win.json');

async function run(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.clock.install();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main class="kc" id="stage"></main>');
  for(const name of ['shared/core.js','engines/bubble-shooter/rules.js','engines/bubble-shooter/engine.js'])
   await page.addScriptTag({path:path.join(__dirname,'../Games/assets',name)});
  const mount=verified=>page.evaluate(verified=>{
   window.engine?.destroy();
   window.finished=null;
   const nil=()=>{};
   window.engine=window.KiroEngines.get('bubble-shooter').create({
    root:document.querySelector('#stage'),verified,difficulty:'hard',saved:{level:9,over:true},
    setScore:nil,setLevel:nil,setStatus:nil,save:nil,
    finish:value=>{window.finished=value;},fail:message=>{throw Error(message);},
    sfx:{click:nil,good:nil,bad:nil,win:nil}
   });
   window.engine.start();
   return window.engine.serialize();
  },verified);
  const initial=await mount(sample.round);
  assert.equal(initial.level,sample.round.level,'issued level overrides local progress');
  assert.deepEqual(initial.grid,rules.createVerifiedRound(sample.round).snapshot().grid);
  const box=await page.locator('canvas[aria-label]').boundingBox();
  for(const action of sample.actions){
   if(action==='swap')await page.getByRole('button',{name:'Swap bubble'}).tap();
   else {
    const rise=42;
    await page.touchscreen.tap(box.x+box.width*(180+action*rise/1000)/360,box.y+box.height*(478-rise)/520);
    await page.clock.runFor(3000);
   }
  }
  const result=await page.evaluate(()=>window.finished);
  assert.equal(result?.win,true,'all touchscreen shots must clear the board');
  const replay=replayBubbleShooter(rules,sample.round,result.proof.actions);
  assert.equal(replay.points,sample.points);
  assert.equal(result.score,replay.points);
  assert.equal(replay.shots,sample.shots);
  assert.equal(result.proof.actions.filter(a=>a==='swap').length,sample.actions.filter(a=>a==='swap').length);
  await mount(null);
  const practice=await page.evaluate(()=>window.engine.serialize());
  assert.equal(practice.level,10,'practice still resumes its own local progression');
  assert.equal(await page.evaluate(()=>window.finished),null);
  assert.deepEqual(errors,[]);
  console.log('PASS Bubble Shooter: actual touchscreen release and swap; full seeded replay reproduced',replay);
 }finally{await browser.close();}
}

run().catch(error=>{console.error(error);process.exitCode=1;});
