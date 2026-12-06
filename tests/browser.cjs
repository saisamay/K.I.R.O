'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const context=vm.createContext({});vm.runInContext(fs.readFileSync(__dirname+'/../Games/assets/catalog.js','utf8'),context);
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.setDefaultTimeout(9000);
 await page.addInitScript(()=>{window.testEvents=[];window.addEventListener('preview-game-event',e=>window.testEvents.push(e.detail));});
 const click=(name)=>page.getByRole('button',{name,exact:true}).click();
 const texts=async s=>page.locator(s).innerText();
 try{
  await page.goto(root+"/arcade.html");assert.equal(await page.locator('.feed article').count(),15);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('Discover');await page.getByRole('searchbox',{name:'Search games'}).fill('firefly');
  assert.equal(await page.locator('.card').count(),1);await click('☆ Save');await click('My Games');
  assert.equal(await texts('.card h2'),'Firefly Hunt');
  await click('Play');await click('Start');await click('Pause');
  const time=await texts('#time');await page.waitForTimeout(1100);assert.equal(await texts('#time'),time);
  await click('Resume');
  for(let i=0;i<9;i++){await page.locator('.cells .hot').click();if(i<8)await page.waitForTimeout(50)}
  await page.waitForFunction(()=>document.querySelector('#game-status').textContent.includes('You won'));
  assert.ok(await page.evaluate(()=>window.testEvents.some(e=>e.type==='session:end'&&e.score===90&&e.win)));
  await click('Close ✕');await click('Profile');assert.ok((await texts('#content')).includes('3 demo coins'));
  await page.getByRole('textbox',{name:'Creator application'}).fill('Build a runner for friends.');
  await click('Send demo application');await click('Approve in demo');await page.getByRole('link',{name:'Open Creator Studio'}).click();
  await click('Neon + double jump');await page.waitForFunction(()=>document.querySelector('#settings').textContent.includes('2 JUMPS'));
  await click('Harder run');await page.waitForFunction(()=>document.querySelector('#settings').textContent.includes('275 PX/S'));
  assert.ok((await texts('#settings')).includes('1.21S'));await click('Submit demo draft');assert.ok((await texts('#status')).includes('Draft submitted'));
  await click('Play preview');await page.locator('canvas').tap();await page.waitForFunction(()=>window.testEvents.some(e=>e.type==='score:update'&&e.score>0));
  assert.ok(await page.evaluate(()=>window.testEvents.some(e=>e.type==='session:start'&&e.config.speed===275&&e.config.jumps===2)));
  await page.goto(root+"/arcade.html");await click('Profile');await click('Review demo draft 3');await click('Approve demo draft 3');assert.ok((await texts('#content')).includes('Draft 3 · Approved'));
  for(const game of context.ARC_GAMES){
   await page.goto(root+'/arcade.html?smoke='+game.id+'#play='+game.id);
   if(game.genre==='Runner'){
    await page.waitForURL('**/index.html?game='+game.id);assert.equal(await texts('#game-title'),game.title);
    await click('Play preview');await page.waitForFunction(id=>window.testEvents.some(e=>e.type==='score:update'&&e.gameId===id),game.id);
   }else{
    assert.equal(await texts('#playing-title'),game.title);await click('Start');
    assert.ok(await page.evaluate(id=>window.testEvents.some(e=>e.type==='session:start'&&e.gameId===id),game.id));
   }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 15 game entries opened and started; mobile layout, search, favorites, pause/resume, reaction win and ledger, creator approval, prompt revision, runner score, draft review.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
