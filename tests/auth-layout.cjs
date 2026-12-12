'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:411,height:845},deviceScaleFactor:2.625,isMobile:true,hasTouch:true});
    await page.goto('http://127.0.0.1:' + server.address().port);
    const email = page.getByLabel('Email', {exact:true});
    const password = page.getByLabel('Password', {exact:true});
    await email.waitFor();
    const capture = async name => {
      if (process.env.KIRO_SCREENSHOTS) await page.screenshot({path:path.join(process.env.KIRO_SCREENSHOTS,name+'.png')});
    };
    await capture('kiro-login');
    for (const [selector,x,y,height] of [['#email',42,1030,158],['#password',42,1219,158],['#auth-submit',42,1408,116],['#auth-toggle',42,2108,116]]) {
      const box=await page.locator(selector).boundingBox();
      assert.ok(Math.abs(box.x*2.625-x)<=5,selector+' horizontal position');
      assert.ok(Math.abs(box.y*2.625+142-y)<=6,selector+' vertical position '+box.y);
      assert.ok(Math.abs(box.height*2.625-height)<=4,selector+' height');
    }
    await page.getByRole('button',{name:'Create account'}).click();
    await page.getByRole('heading',{name:'Create your account'}).waitFor();
    await capture('kiro-signup');
    await password.fill('x');
    await page.getByRole('button',{name:'Show password'}).click();
    assert.equal(await password.getAttribute('type'),'text');
    await page.getByRole('button',{name:'Hide password'}).click();
    assert.equal(await password.getAttribute('type'),'password');
    await password.fill('');
    assert.equal(await page.locator('#auth-visibility').isVisible(),false);
    for (const width of [320,360,375,390,412,430,600,768]) {
      await page.setViewportSize({width,height:410});
      await page.getByRole('button',{name:'Sign up'}).scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await page.locator('#auth-submit').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));
    }
    console.log('PASS login geometry, signup, password visibility and short-screen reachability');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
