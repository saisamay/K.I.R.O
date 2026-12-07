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
   window.addEventListener('DOMContentLoaded',()=>window.KiroEnableNativeNavigation?.());
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const click=n=>page.getByRole('button',{name:n,exact:true}).click();
  await click('Create account');
  await page.getByLabel('Display name').fill('Native Pilot');
  await page.getByLabel('Email',{exact:true}).fill('native@example.test');
  await page.getByLabel('Password',{exact:true}).fill('PreviewOnly123!');
  await click('Sign up');
  await page.locator('.reel').first().waitFor({state:'visible'});
  assert.equal(await page.locator('.reel').count(),15);
  const screen=page.locator('#screen');
  assert.ok((await screen.boundingBox()).height>650);
  assert.equal(await page.locator('#tabs').isVisible(),false);
  for(const [route,locator] of [
    ['discover',page.getByLabel('Search games')],['saved',page.getByRole('heading',{name:'My Games'})],
    ['profile',page.getByRole('heading',{name:'Native Pilot'})],['home',page.getByRole('button',{name:'Play game',exact:true}).first()]
  ]){
   await page.evaluate(name=>window.KiroNavigate(name),route);await locator.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>nativeEvents.filter(x=>x.type==='shell:route').at(-1).route),route);
   const area=await screen.boundingBox(), content=await locator.boundingBox();
   assert.ok(content.height>0&&content.y>=area.y&&content.y<area.y+area.height);
  }
  const feed=page.locator('.game-feed');
  const mark=await feed.evaluate(x=>{x.scrollTop=x.clientHeight;return x.scrollTop});
  assert.ok(mark>0);
  await page.evaluate(()=>window.KiroNavigate('discover'));
  await page.evaluate(()=>window.KiroNavigate('profile'));
  assert.equal(await page.evaluate(()=>window.KiroBack()),true);
  await page.getByLabel('Search games').waitFor();
  assert.equal(await page.evaluate(()=>window.KiroBack()),true);
  await feed.waitFor();
  assert.equal(await feed.evaluate(x=>x.scrollTop),mark);
  const afterNav=await page.evaluate(()=>nativeEvents.filter(x=>x.type==='shell:route').at(-1).route);
  assert.equal(afterNav,'home');
  await page.setViewportSize({width:393,height:406});
  assert.ok((await screen.boundingBox()).height>300);
  await page.evaluate(()=>{
   const keys=Object.keys(localStorage);
   localStorage.setItem(keys.find(k=>k.startsWith('afterglow:profile:')),'{invalid');
  });
  await page.reload();await page.locator('.reel').first().waitFor({state:'visible'});
  await page.evaluate(()=>window.KiroNavigate('profile'));await click('Log out');
  assert.ok(await page.getByRole('heading',{name:'Log in'}).isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS: simulated Compose bridge displays every page, shrinks safely, restores recent screens and feed scroll, and recovers a corrupt local profile.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
