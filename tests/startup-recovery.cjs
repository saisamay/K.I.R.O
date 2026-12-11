'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');

async function run(){
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const url = 'http://127.0.0.1:'+server.address().port+'/scroll.html';
    const retry = page.locator('#startup-retry');
    await page.route('**/backend-mode.js',route=>route.fulfill({
      contentType:'text/javascript',body:'window.KiroHosted=true;'
    }));
    await page.route('**/scroll-firebase.js',route=>route.fulfill({
      contentType:'text/javascript',
      body:'export const cloudAuth={ready:()=>new Promise(resolve=>window.finishRestore=resolve)}'
    }));
    await page.addInitScript(()=>localStorage.setItem('kiro:debug:startup','1'));
    await page.goto(url);
    await page.waitForFunction(()=>window.finishRestore);
    for(const src of ['https://apis.google.com/js/api.js','https://vercel.live/_next-live/feedback/feedback.js']){
      await page.evaluate(src=>new Promise(resolve=>{
        const script=document.createElement('script');
        script.onerror=()=>resolve();
        script.src=src;
        document.head.append(script);
      }),src);
      assert.equal(await retry.isVisible(),false,src);
      assert.equal(await page.locator('#auth-error').textContent(),'');
    }
    await page.evaluate(()=>window.finishRestore(null));
    await page.waitForSelector('#login:visible');
    assert.equal(await page.evaluate(()=>performance.getEntriesByName('kiro:restoreMs').length),1);
    for(const file of ['scroll.js','backend-mode.js','scroll-auth.js']){
      await page.route('**/'+file,route=>route.abort(),{times:1});
      await page.goto(url);
      await retry.waitFor();
      assert.equal(await page.locator('#login').isVisible(),false);
      await retry.click();
      await page.waitForFunction(()=>window.finishRestore);
      await page.evaluate(()=>window.finishRestore(null));
      await page.waitForSelector('#login:visible');
    }
    await page.clock.install();
    await page.route('**/scroll.js',route=>route.fulfill({contentType:'text/javascript',body:''}),{times:1});
    await page.goto(url);
    await retry.waitFor();
    let release;
    const stalled=new Promise(resolve=>{release=resolve});
    await page.route('**/scroll.js',async route=>{await stalled;await route.continue()},{times:1});
    await page.goto(url,{waitUntil:'commit'});
    await page.waitForFunction(()=>document.readyState==='interactive' && !!window.KiroAuth);
    await page.clock.fastForward(17000);
    assert.equal(await retry.isVisible(),true);
    release();
    await page.waitForFunction(()=>window.finishRestore);
    await page.evaluate(()=>window.finishRestore(null));
    await page.waitForSelector('#login:visible');
    assert.equal(await retry.isVisible(),false);
    await page.goto(url);
    await page.waitForFunction(()=>window.finishRestore);
    await page.clock.fastForward(17000);
    await page.getByRole('button',{name:'Retry',exact:true}).waitFor();
    console.log('PASS: optional CSP failures, required script failures, reload and restore timeout');
  } finally {await browser.close();server.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
