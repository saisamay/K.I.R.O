'use strict';
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{server}=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:393,height:764},deviceScaleFactor:2.75,isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   window.nativeEvents=[];
   window.gameHost={postMessage:x=>nativeEvents.push(JSON.parse(x))};
   window.addEventListener('DOMContentLoaded',()=>{window.KiroEnableNativeNavigation?.();window.KiroSyncSystemBars?.()});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const click=n=>page.getByRole('button',{name:n,exact:true}).click();
  await page.waitForFunction(()=>nativeEvents.filter(x=>x.type==='shell:system-bars').at(-1)?.mode==='immersive');
  await click('Sign up');
  await page.getByLabel('Display name').fill('Native Pilot');
  await page.getByLabel('Email address',{exact:true}).fill('native@example.test');
  await page.getByLabel('Password',{exact:true}).fill('PreviewOnly123!');
  await click('Sign up');
  await page.getByRole('heading',{name:'Play something',exact:true}).waitFor({state:'visible'});
  await page.waitForFunction(()=>nativeEvents.filter(x=>x.type==='shell:system-bars').at(-1)?.mode==='normal');
  assert.equal(await page.locator('.home-feed').getByRole('button',{name:'Stories',exact:true}).count(),0);
  assert.equal(await page.locator('.home-feed').getByRole('button',{name:/^Save(?:d games)?$/}).count(),0);
  await click('Game Scroll');
  await page.locator('.reel').first().waitFor({state:'visible'});
  assert.equal(await page.locator('.reel').count(),15);
  await page.locator('.reel[data-game="water-sort"]').getByRole('button',{name:'Play game',exact:true}).click();
  await page.getByRole('heading',{name:'How to play',exact:true}).waitFor();
  await page.waitForFunction(()=>nativeEvents.filter(x=>x.type==='shell:system-bars').at(-1)?.mode==='immersive');
  await click('Start');
  await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
  const full=await page.evaluate(()=>{
   const dialog=document.querySelector('#game-dialog').getBoundingClientRect(), board=document.querySelector('.kc-stage').getBoundingClientRect();
   return {stageColor:getComputedStyle(document.querySelector('.kc-stage')).backgroundColor, dialog:[dialog.width,dialog.height],stageWidth:board.width,viewport:[innerWidth,innerHeight]};
  });
  assert.equal(full.stageColor,'rgb(0, 0, 0)');
  assert.deepEqual(full.dialog, full.viewport);
  assert.equal(full.stageWidth,full.viewport[0]);
  await click('Close game');
  await page.waitForFunction(()=>nativeEvents.filter(x=>x.type==='shell:system-bars').at(-1)?.mode==='normal');
  await page.locator('.game-feed').evaluate(feed=>{feed.scrollTop=0});
  const screen=page.locator('#screen');
  assert.ok((await screen.boundingBox()).height>650);
  assert.equal(await page.locator('#tabs').isVisible(),true);
  assert.equal(await page.locator('#tabs button').count(),5);
  for(const [route,locator] of [
    ['discover',page.getByLabel('Search games or players')],['saved',page.getByRole('heading',{name:'Saved games'})],
    ['profile',page.getByRole('heading',{name:'Native Pilot',exact:true})],['scroll',page.getByRole('button',{name:'Play game',exact:true}).first()]
  ]){
   await page.evaluate(name=>window.KiroNavigate(name),route);await locator.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>nativeEvents.some(x=>x.type==='shell:route')),false);
   const area=await screen.boundingBox(), content=await locator.boundingBox();
   assert.ok(content.height>0&&content.y>=area.y&&content.y<area.y+area.height);
  }
  const feed=page.locator('.game-feed');
  const mark=await feed.evaluate(x=>{x.scrollTop=x.clientHeight;return x.scrollTop});
  assert.ok(mark>0);
  await page.evaluate(()=>window.KiroNavigate('discover'));
  await page.evaluate(()=>window.KiroNavigate('profile'));
  assert.equal(await page.evaluate(()=>window.KiroBack()),true);
  await page.getByLabel('Search games or players').waitFor();
  assert.equal(await page.evaluate(()=>window.KiroBack()),true);
  await feed.waitFor();
  assert.equal(await feed.evaluate(x=>x.scrollTop),mark);
  await page.setViewportSize({width:393,height:406});
  assert.ok((await screen.boundingBox()).height>300);
  await page.evaluate(()=>{
   const keys=Object.keys(localStorage);
   localStorage.setItem(keys.find(k=>k.startsWith('afterglow:profile:')),'{invalid');
  });
  await page.reload();await page.getByRole('heading',{name:'Play something',exact:true}).waitFor({state:'visible'});
  await page.evaluate(()=>window.KiroNavigate('profile'));await click('Settings');await page.getByRole('button',{name:/^Sign out/}).click();
  assert.ok(await page.getByRole('heading',{name:'Log in'}).isVisible());
  await page.waitForFunction(()=>nativeEvents.filter(x=>x.type==='shell:system-bars').at(-1)?.mode==='immersive');
  assert.deepEqual(errors,[]);
  console.log('PASS: simulated Compose bridge preserves a single navigation bar, shrinks safely, restores recent screens and feed scroll, and recovers a corrupt local profile.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
