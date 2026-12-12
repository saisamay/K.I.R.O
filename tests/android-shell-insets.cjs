'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');

async function geometry(page,route,top,bottom) {
 return await page.evaluate(({route,top,bottom})=>{
  const shell=document.querySelector('#shell');
  shell.style.setProperty('--browser-safe-top',top+'px');
  shell.style.setProperty('--browser-safe-bottom',bottom+'px');
  const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
  const bar=document.querySelector('#tabs'), first=bounds('#tabs button');
  const header=bounds(route==='home'?'#inbox':'.kp-heading [aria-label="Settings"]');
  return {
   top:header.y+header.height/2, bottom:first.y+first.height/2, viewport:innerHeight,
   black:getComputedStyle(shell).backgroundColor==='rgb(0, 0, 0)'&&getComputedStyle(bar).backgroundColor==='rgb(0, 0, 0)',
   tabSizes:[...bar.querySelectorAll('button')].map(el=>[el.offsetWidth,el.offsetHeight]),
   navBottom:bounds('#tabs').bottom, native:document.documentElement.dataset.kiroShellInsets==='native',
   headerH:header.height
  };
 },{route,top,bottom});
}

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.getByRole('heading',{name:'Log in',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByLabel('Display name').fill('Spacing QA');
  await page.getByLabel('Email address',{exact:true}).fill('spacing-qa@example.test');
  await page.getByLabel('Password',{exact:true}).fill('OnlyLocalPreview321!');
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByRole('heading',{name:'Play something',exact:true}).waitFor();
  for(const [mode,top,bottom,height] of [['gesture',29,13,775],['three-button',29,48,740],['keyboard',29,48,420]]){
   await page.setViewportSize({width:390,height});
   for(const route of ['home','profile']){
    await page.evaluate(next=>window.KiroNavigate(next),route);
    await page.evaluate(()=>delete document.documentElement.dataset.kiroShellInsets);
    const browser=await geometry(page,route,top,bottom);
    assert.equal(browser.native,false,'standalone browser has no native override');
    await page.evaluate(()=>window.KiroSyncSystemBars(true));
    const native=await geometry(page,route,top,bottom);
    assert.equal(native.native,true);
    assert.ok(Math.abs((browser.top-native.top)-top)<1,`${route}/${mode}: removes exactly the duplicate top inset`);
    assert.ok(Math.abs((native.bottom-browser.bottom)-bottom)<1,`${route}/${mode}: removes exactly the duplicate bottom inset`);
    assert.equal(native.navBottom,native.viewport,'tabs end at the already inset WebView edge');
    assert.equal(native.headerH,browser.headerH,'tap target geometry is unchanged');
    assert.deepEqual(native.tabSizes,browser.tabSizes,'navigation hitboxes stay the same');
    assert.ok(native.black&&browser.black,'background stays true black');
    console.log(`PASS ${route} / ${mode}: ${native.top-browser.top}px top, +${native.bottom-browser.bottom}px bottom; unchanged hitboxes`);
   }
  }
  // The separate connected Email QA wrapper intentionally has no gameHost.
  // Exercise its exact page-ready JS in the rendered app, not just the hook.
  const qaActivity=fs.readFileSync(path.join(__dirname,'../Android-App/app/src/main/java/com/afterglow/arcade/EmailQaActivity.kt'),'utf8');
  const qaReady=qaActivity.match(/view\.evaluateJavascript\("([^"]+KiroSyncSystemBars[^"]+)"\)/)?.[1];
  assert.ok(qaReady,'connected QA wrapper has an explicit trusted page-ready signal');
  await page.evaluate(()=>delete document.documentElement.dataset.kiroShellInsets);
  assert.equal(await page.evaluate(qaReady),false,'offline page does not get the connected-QA marker');
  assert.equal((await geometry(page,'profile',29,13)).native,false);
  await page.evaluate(()=>window.KiroHosted=true);
  assert.equal(await page.evaluate(qaReady),true,'connected page accepts its native inset owner');
  assert.ok((await geometry(page,'profile',29,13)).native,'connected QA wrapper does not double-pad');
  await page.evaluate(()=>window.KiroHosted=false);
  // Previously installed Android shells continue to call without parameters.
  await page.evaluate(()=>{
   delete document.documentElement.dataset.kiroShellInsets;
   window.gameHost={postMessage(){}};
   window.KiroSyncSystemBars();
  });
  assert.ok((await geometry(page,'profile',29,13)).native,'native bridge fallback supports older builds');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
