'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:775},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    // Figma 390x844 includes 44px status and 25px navigation bars; WebView content is 775px.
    await page.route('**/backend-mode.js', route=>route.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
    await page.route('**/scroll-firebase.js', route=>route.fulfill({contentType:'text/javascript',body:'export const cloudAuth={ready:async()=>null}'}));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const email = page.getByLabel('Email address', {exact:true});
    const password = page.getByLabel('Password', {exact:true});
    await email.waitFor();
    // Visibility alone does not mean geometry is settled: the Figma entrance
    // animation translates .auth-main by 14px during its first 220ms.
    // Wait for the actual animation state, not an arbitrary sleep or screenshot.
    const waitForAuthLayout = async mode => {
      await page.waitForFunction(expected => {
        const form = document.querySelector('#auth-form');
        const main = form?.querySelector('.auth-main');
        if (!main || form.hidden || form.dataset.mode !== expected) return false;
        const style = getComputedStyle(main);
        return style.transform === 'none' && style.opacity === '1'
          && main.getAnimations().every(animation =>
            animation.playState === 'finished' || animation.playState === 'idle');
      }, mode);
    };
    await waitForAuthLayout('login');
    const capture = async name => {
      if (process.env.KIRO_SCREENSHOTS) await page.screenshot({path:path.join(process.env.KIRO_SCREENSHOTS,name+'.png')});
    };
    await capture('kiro-login');
    const bounds = async selector => await page.locator(selector).boundingBox();
    for (const [selector,height] of [['#email',60],['#password',60],['#auth-submit',44]]) {
      const box=await bounds(selector);
      assert.ok(Math.abs(box.x-26)<=1,selector+' Figma gutter: '+box.x);
      assert.ok(Math.abs(box.width-338)<=1,selector+' Figma width');
      assert.ok(Math.abs(box.height-height)<=1,selector+' Figma height');
    }
    // Reference y values are relative to content; allow text-metric variation until Inter is bundled.
    const e=await bounds('#email'), p=await bounds('#password'), a=await bounds('#auth-submit');
    assert.ok(Math.abs(e.y-295)<=12,'login vertical position: '+e.y);
    assert.ok(Math.abs(p.y-e.y-72)<=1,'field gap');
    assert.ok(Math.abs(a.y-p.y-72)<=1,'submit gap');
    assert.ok(Math.abs((await bounds('.auth-divider')).y-711)<=8,'footer divider');
    await page.locator('#auth-toggle').click();
    await page.getByRole('heading',{name:'Create your account'}).waitFor();
    await page.locator('#auth-tagline').waitFor();
    await waitForAuthLayout('signup');
    assert.equal(await page.locator('#auth-tagline').textContent(),'Create games. Play together.');
    assert.equal(await page.locator('#auth-reset').isVisible(),false);
    assert.equal(await page.locator('#auth-toggle').textContent(),'Log in');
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
      await page.locator('#auth-submit').scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await page.locator('#auth-submit').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));
    }
    console.log('PASS login geometry, signup, password visibility and short-screen reachability');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
