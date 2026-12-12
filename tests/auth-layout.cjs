'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:775},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    // Figma 390x844 includes 44px status and 25px navigation bars; WebView content is 775px.
    await page.route('**/backend-mode.js', route=>route.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
    await page.route('**/scroll-firebase.js', route=>route.fulfill({contentType:'text/javascript',body:'export const cloudAuth={ready:async()=>null}'}));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const email = page.getByLabel('Email address', {exact:true});
    const password = page.getByLabel('Password', {exact:true});
    await email.waitFor();
    // Test the packaged font, not merely a CSS family declaration or system fallback.
    const loadedFont = await page.evaluate(async () => {
      for (const size of ['400 14px Inter', '600 14px Inter', '700 42px Inter']) {
        const faces = await document.fonts.load(size, 'Kiro');
        if (!faces.some(face => face.family === 'Inter' && face.status === 'loaded')) return false;
      }
      await document.fonts.ready;
      return getComputedStyle(document.querySelector('#auth-form .wordmark')).fontFamily.includes('Inter');
    });
    assert.equal(loadedFont,true,'Packaged Inter must actually load before Figma comparison');
    // Static Figma comparison uses the application's supported reduced-motion
    // mode, so screenshot capture and layout assertions never sample a moving frame.
    // The production entrance animations remain enabled for normal-motion users.
    const waitForAuthLayout = async mode => {
      await page.locator('#auth-form[data-mode="'+mode+'"]').waitFor({state:'visible'});
      const state = await page.locator('#auth-form .auth-main').evaluate(main => {
        const style=getComputedStyle(main);
        return {opacity:Number(style.opacity),transform:style.transform,
          identity:style.transform==='none'||new DOMMatrixReadOnly(style.transform).isIdentity,
          animation:style.animationName,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
      });
      assert.equal(state.reduced,true,'Static reference must use reduced motion');
      assert.equal(state.animation,'none','Reduced motion must suppress entrance animation');
      assert.ok(state.identity && Math.abs(state.opacity-1)<.001,
        'Auth layout is not at its final visual state: '+JSON.stringify(state));
    };
    await waitForAuthLayout('login');
    const capture = async name => {
      if (process.env.KIRO_SCREENSHOTS) await page.screenshot({animations:'disabled',path:path.join(process.env.KIRO_SCREENSHOTS,name+'.png')});
    };
    await capture('kiro-login');
    const bounds = async selector => await page.locator(selector).boundingBox();
    for (const [selector,height] of [['#email',60],['#password',60],['#auth-submit',44]]) {
      const box=await bounds(selector);
      assert.ok(Math.abs(box.x-26)<=1,selector+' Figma gutter: '+box.x);
      assert.ok(Math.abs(box.width-338)<=1,selector+' Figma width');
      assert.ok(Math.abs(box.height-height)<=1,selector+' Figma height');
    }
    // Reference y values are relative to content; platform text rasterization may differ.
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
    // Verify the normal-motion CSS is still enabled in a separate mode.
    // This is a configuration check, not a claim about real-device frame rates.
    await page.setViewportSize({width:390,height:775});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#auth-toggle').click();
    await page.locator('#auth-form[data-mode="login"]').waitFor({state:'visible'});
    assert.equal(await page.locator('#auth-form .auth-main').evaluate(el=>getComputedStyle(el).animationName),'figma-auth-back');
    await page.locator('#auth-toggle').click();
    await page.locator('#auth-form[data-mode="signup"]').waitFor({state:'visible'});
    assert.equal(await page.locator('#auth-form .auth-main').evaluate(el=>getComputedStyle(el).animationName),'figma-auth-forward');
    console.log('PASS login geometry, signup, password visibility, short-screen reachability and motion preferences');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
