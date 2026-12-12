'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');

async function assertFeedback(page,button,label){
 await button.waitFor();
 const color=await button.evaluate(el=>getComputedStyle(el).webkitTapHighlightColor);
 assert.equal(color,'rgba(0, 0, 0, 0)',label+' touch tap highlight');
 // Last input is keyboard: programmatic focus should receive the
 // actual :focus-visible ring, not depend on a touch highlight.
 await page.keyboard.press('Tab');
 await button.focus();
 const focus=await button.evaluate(el=>({visible:el.matches(':focus-visible'),width:parseFloat(getComputedStyle(el).outlineWidth)}));
 assert.ok(focus.visible&&focus.width>=2,label+' visible keyboard focus');
}

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.getByRole('heading',{name:'Log in',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByLabel('Display name').fill('Touch QA');
  await page.getByLabel('Email address',{exact:true}).fill('touch-qa@example.test');
  await page.getByLabel('Password',{exact:true}).fill('OnlyLocalPreview321!');
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByRole('heading',{name:'Play something',exact:true}).waitFor();
  const entry=page.getByRole('button',{name:/^Start /}).first();
  await assertFeedback(page,entry,'game entry');
  await assertFeedback(page,page.locator('#tabs button').first(),'tab');
  await entry.tap();
  await assertFeedback(page,page.locator('#close-game'),'player close');
  const consoleStart=page.locator('#game-dialog .kc-btn').filter({hasText:'Start'}).first();
  await assertFeedback(page,consoleStart,'built-in Start');
  const native=fs.readFileSync(path.join(__dirname,'../Android-App/app/src/main/java/com/afterglow/arcade/MogPreviewActivity.kt'),'utf8');
  const trustedStyle=native.match(/<style>html,body\{-webkit-tap-highlight-color:transparent\}<\/style>/)?.[0];
  assert.ok(trustedStyle,'isolated native document has a tap-color-only baseline');
  await page.setContent(trustedStyle+'<style>button{background:#5ea1ff}button:focus-visible{outline:3px solid white}</style><button>Jump</button>');
  const jump=page.getByRole('button',{name:'Jump'});
  await assertFeedback(page,jump,'isolated authored control');
  assert.equal(await jump.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(94, 161, 255)','authored gameplay color unchanged');
  console.log('PASS: touch highlights are transparent on Kiro tabs, game entry/player and isolated controls; keyboard focus and authored colors preserved');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
