'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');

const CANVAS = 'rgb(21, 33, 39)';
const FIELD = 'rgb(23, 32, 37)';
const BORDER = 'rgb(75, 77, 79)';
const TEXT = 'rgb(243, 244, 245)';
const HINT = 'rgb(161, 164, 168)';
const ACTION = 'rgb(0, 100, 224)';
const OUTLINE = 'rgb(69, 153, 254)';
const DANGER = 'rgb(255, 154, 171)';

async function origin() {
  if (!server.listening) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}

async function authPage(browser, flow) {
  const page = await browser.newPage({viewport:{width:411,height:845},deviceScaleFactor:2.625,isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  await page.route('**/backend-mode.js', route => route.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
  await page.route('**/scroll-firebase.js', route => route.fulfill({
    contentType:'text/javascript',
    body:`
      window.authCalls=[];
      const log=(name,value)=>{window.authCalls.push(name);window.__last=value;return value};
      const account={uid:'fixture',name:'Fixture',email:'owner@example.test',verified:true,totp:true};
      export const cloudAuth={
        ready:()=>${flow === 'startup' ? 'new Promise(resolve=>{window.finishRestore=resolve})' : flow === 'welcome' ? 'account' : flow === 'verify'
          ? "({...account,verified:false,verificationSent:false})"
          : flow === 'challenge-single'
            ? "({challenge:true,factors:[{uid:'demo',name:'Authenticator app'}]})"
          : flow === 'challenge'
            ? "({challenge:true,factors:[{uid:'demo',name:'Authenticator app'},{uid:'backup',name:'Backup app'}]})"
            : flow === 'enroll'
              ? "({...account,totp:false})"
              : 'null'},
        close:async()=>log('close'),
        reset:async email=>log('reset',email),
        checkVerification:async()=>log('check',{...account,verified:false}),
        resendVerification:async()=>log('resend',true),
        resolveTotp:async(uid,code)=>{if(code==='000000')throw Object.assign(Error('That code is not valid.'),{code:'auth/invalid-verification-code'});log('resolveTotp',{uid,code});return account},
        beginTotp:async password=>{log('beginTotp',{password});return window.__beginTotpFixture},
        cancelTotp:async()=>log('cancelTotp'),
        finishTotp:async code=>{if(code==='000000')throw Error('Code rejected. Try a fresh code.');log('finishTotp',code);return account},
        async api(path){
          window.authCalls.push(path);
          if(path==='session-bootstrap') return ${flow === 'welcome' ? 'new Promise(resolve=>{window.finishBootstrap=resolve})' : "{complete:false,uid:'fixture'}"};
          if(path==='home-data') return {uid:'fixture',saved:{items:[],nextCursor:null},published:[]};
          if(path==='call-current') return {enabled:false};
          if(path==='wallet-summary') return {coins:0};
          return {};
        }
      };
      window.__beginTotpFixture={uri:'otpauth://totp/Kiro:owner%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=Kiro',key:'JBSWY3DPEHPK3PXP',deadline:new Date(Date.now()+300000).toISOString()};
    `
  }));
  await page.goto(await origin() + '/scroll.html');
  return {page};
}

async function assertFigmaAuthStep(page, label) {
  // The reference is the 390×775 content area. Native Android draws system bars.
  await page.setViewportSize({width:390,height:775});
  const pane = page.locator('.figma-auth-step');
  await pane.evaluate(async el => {
    await document.fonts.ready;
    await Promise.all(el.getAnimations().map(animation => animation.finished));
  });
  const back = pane.getByRole('button',{name:'Go back',exact:true});
  const response = await page.request.get(new URL('ui/figma-auth-back.svg',page.url()).href);
  assert.equal(response.ok(),true);
  const image = await back.evaluate(el=>{
    const style=getComputedStyle(el,'::before'),url=style.backgroundImage.match(/url\("(.+)"\)/)?.[1];
    return {url,width:style.width,height:style.height};
  });
  assert.ok(image.url?.endsWith('/ui/figma-auth-back.svg'));
  assert.equal(image.width,'24px');
  assert.equal(image.height,'24px');
  await assertHeight(page,'.figma-auth-step .figma-step-back',44);
  const backBox=await back.boundingBox(),title=await pane.locator('.figma-step-title').boundingBox();
  assert.ok(backBox.x+backBox.width<=title.x+1,`${label}: back control must precede the title`);
  const heading = await pane.locator('.figma-step-heading').boundingBox();
  const buttons = await pane.locator('.figma-step-actions').boundingBox();
  assert.ok(Math.abs(heading.x-16)<=1, `${label}: heading left gutter`);
  assert.ok(Math.abs(buttons.y+buttons.height-775)<=1,`${label}: actions not pinned to content bottom`);
  if(process.env.KIRO_AUTH_CAPTURE_DIR){
    fs.mkdirSync(process.env.KIRO_AUTH_CAPTURE_DIR,{recursive:true});
    await page.screenshot({path:path.join(process.env.KIRO_AUTH_CAPTURE_DIR,label+'.png'),scale:'css',animations:'disabled'});
  }
}
async function assertNoOverflow(page, label) {
  for (const [width, height] of [[320, 845], [360, 800], [390, 844], [411, 891], [411, 420]]) {
    await page.setViewportSize({width, height});
    const metrics = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      inner: innerWidth,
      loginWidth: document.querySelector('#login')?.scrollWidth || 0
    }));
    assert.ok(metrics.width <= metrics.inner + 1, `${label} horizontal overflow at ${width}x${height}: ${metrics.width} > ${metrics.inner}`);
    assert.ok(metrics.loginWidth <= metrics.inner + 1, `${label} login overflow at ${width}x${height}`);
  }
  await page.setViewportSize({width:411,height:845});
}

async function assertPrimaryReachable(page, selector, label) {
  for (const [width, height] of [[320, 640], [411, 420], [411, 600]]) {
    await page.setViewportSize({width, height});
    await page.locator(selector).scrollIntoViewIfNeeded();
    const bottom = await page.locator(selector).evaluate(el => el.getBoundingClientRect().bottom);
    assert.ok(bottom <= height + 1, `${label} primary action hidden by keyboard at ${width}x${height}: ${bottom}`);
  }
  await page.setViewportSize({width:411,height:845});
}

async function css(page, selector, property) {
  return page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);
}

async function assertHeight(page, selector, expected) {
  const height = await page.locator(selector).first().evaluate(el => el.getBoundingClientRect().height);
  assert.ok(Math.abs(height - expected) <= 0.5, `${selector} height ${height} != ${expected}`);
}

async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    execFileSync('python3', ['scripts/ui-reference/android-colors.py', '--check']);
    console.log('PASS Android chrome colors match the WebView primitives');

    // Login: measured palette, typography and primary/secondary/text hierarchy.
    {
      const {page} = await authPage(browser, 'login');
      await page.locator('#auth-submit').waitFor();
      assert.equal(await css(page, '#login', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await css(page, '#auth-form', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await css(page, '#auth-form', 'color'), 'rgb(245, 245, 245)');
      assert.equal(await css(page, '#auth-form .wordmark', 'font-size'), '42px');
      assert.equal(await css(page, '#email', 'background-color'), 'rgb(18, 18, 18)');
      assert.equal(await css(page, '#email', 'border-color'), 'rgb(54, 54, 54)');
      assert.equal(await css(page, '#email', 'border-radius'), '12px');
      await assertHeight(page, '#email', 60);
      await assertHeight(page, '#auth-submit', 44);
      assert.equal(await css(page, '#auth-submit', 'background-color'), 'rgb(20, 89, 212)');
      assert.equal(await css(page, '#auth-toggle', 'border-top-width'), '0px');
      assert.equal(await css(page, '#auth-toggle', 'color'), 'rgb(128, 182, 255)');
      assert.equal(await css(page, '#auth-toggle', 'background-color'), 'rgba(0, 0, 0, 0)');
      assert.equal(await css(page, '.auth-language', 'color'), 'rgb(168, 168, 168)');
      assert.equal(await page.locator('#auth-mode').isVisible(),false);
      const order = await page.evaluate(() => [...document.querySelectorAll('#auth-form [id]')].map(el => el.id));
      assert.ok(order.indexOf('auth-submit') > order.indexOf('email'));
      assert.ok(order.indexOf('auth-toggle') > order.indexOf('auth-submit'));
      await assertNoOverflow(page, 'login');
      await page.close();
    }

    // Password recovery: reachable from login, measured shell, validation and keyboard safety.
    {
      const {page} = await authPage(browser, 'login');
      await page.getByRole('button', {name:'Forgot password?'}).click();
      const pane = page.locator('.auth-recovery');
      await pane.waitFor();
      assert.equal(await css(page, '.auth-recovery', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await css(page, '.auth-recovery h1', 'font-size'), '19px');
      assert.equal(await css(page, '.auth-recovery h2', 'font-size'), '25px');
      assert.equal(await css(page, '.auth-recovery input', 'background-color'), 'rgb(18, 18, 18)');
      await assertHeight(page, '.auth-recovery input', 60);
      assert.equal(await css(page, '.auth-recovery .auth-primary', 'background-color'), 'rgb(20, 89, 212)');
      await assertHeight(page, '.auth-recovery .auth-primary',48);
      assert.equal(await css(page, '.auth-recovery .auth-secondary', 'background-color'), 'rgb(38, 38, 38)');
      await assertFigmaAuthStep(page,'recovery');
      await page.getByRole('button', {name:'Send reset link'}).click();
      assert.equal(await css(page, '.auth-recovery .auth-status', 'color'), 'rgb(255, 105, 120)');
      assert.equal(await css(page, '.auth-recovery .auth-status', 'border-color'), 'rgb(255, 105, 120)');
      await assertNoOverflow(page, 'recovery');
      await assertPrimaryReachable(page, '.auth-recovery .auth-primary', 'recovery');
      await page.close();
    }

    // Email verification: instructions, resend cooldown and error/success tones on the shared shell.
    {
      const {page} = await authPage(browser, 'verify');
      const pane = page.locator('.email-verify');
      await pane.waitFor();
      assert.equal(await css(page, '.email-verify', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await css(page, '.email-verify__title', 'font-size'), '25px');
      assert.equal(await css(page, '.figma-verification-card', 'background-color'), 'rgb(18, 18, 18)');
      assert.equal(await css(page, '.email-verify__primary', 'background-color'), 'rgb(20, 89, 212)');
      assert.equal(await css(page, '.email-verify__secondary', 'background-color'), 'rgb(38, 38, 38)');
      await assertHeight(page, '.email-verify__primary', 48);
      assert.equal(await page.locator('.email-verify__address').textContent(), 'owner@example.test');
      await assertFigmaAuthStep(page,'verification');
      await page.locator('.email-verify__secondary').click();
      await page.waitForFunction(() => document.querySelector('.email-verify__status')?.textContent.includes('sent'));
      assert.equal(await css(page, '.email-verify__status', 'color'), 'rgb(245, 245, 245)');
      assert.ok((await page.evaluate(() => window.authCalls)).includes('resend'));
      assert.equal(await page.locator('.email-verify__secondary').isDisabled(), true);
      await page.waitForFunction(() => !document.querySelector('.email-verify__primary').disabled);
      await page.locator('.email-verify__primary').click();
      await page.waitForFunction(() => document.querySelector('.email-verify__status')?.textContent.includes('Not verified'));
      assert.ok((await page.evaluate(() => window.authCalls)).includes('check'));
      await assertNoOverflow(page, 'verification');
      await assertPrimaryReachable(page, '.email-verify__primary', 'verification');
      await page.close();
    }

    if(process.env.KIRO_AUTH_CAPTURE_DIR){
      const {page}=await authPage(browser,'challenge-single');
      await page.setViewportSize({width:390,height:775});
      await page.locator('.totp-challenge').waitFor();
      await page.screenshot({path:path.join(process.env.KIRO_AUTH_CAPTURE_DIR,'totp-challenge.png'),scale:'css',animations:'disabled'});
      await page.close();
    }
    // TOTP challenge: a single accessible input, flexible slots, factor selection and retry.
    {
      const {page} = await authPage(browser,'challenge');
      const pane=page.locator('.totp-challenge');
      await pane.waitFor();
      assert.equal(await css(page,'.totp-challenge','background-color'),'rgb(0, 0, 0)');
      assert.equal(await pane.getByRole('textbox',{name:'Authentication code'}).count(),1);
      assert.equal(await pane.locator('.totp-slots span').count(),6);
      await assertHeight(page,'.totp-slot-current',56);
      const code=pane.getByRole('textbox',{name:'Authentication code'});
      await pane.getByRole('button',{name:'Verify code'}).click();
      await pane.getByText('Enter all six digits.').waitFor();
      await code.fill('000 000');
      assert.equal(await code.inputValue(),'000000');
      await code.press('Enter');
      await pane.getByText('That code is not valid.').waitFor();
      assert.equal(await code.getAttribute('aria-invalid'),'true');
      await assertNoOverflow(page,'totp challenge');
      await assertPrimaryReachable(page,'.totp-challenge .auth-primary','totp challenge');
      await pane.getByRole('combobox',{name:'Authenticator'}).selectOption('backup');
      assert.equal(await code.inputValue(),'');
      await code.fill('12a 34-56');
      assert.equal(await code.inputValue(),'123456');
      assert.equal(await pane.locator('.totp-slots').textContent(),'123456');
      await pane.getByRole('button',{name:'Verify code'}).click();
      await page.locator('.kiro-onboarding-fields').waitFor();
      assert.ok((await page.evaluate(()=>window.authCalls)).includes('resolveTotp'));
      await page.close();
    }
    {
      const {page}=await authPage(browser,'challenge');
      await page.locator('.totp-challenge').getByRole('button',{name:'Go back'}).click();
      await page.locator('#auth-submit').waitFor();
      assert.ok((await page.evaluate(()=>window.authCalls)).includes('close'));
      await page.close();
    }

    // Enrollment: generated QR, hidden manual secret, two steps and correct back/expiry handling.
    {
      const {page}=await authPage(browser,'enroll');
      async function start(){
        await page.getByLabel('Confirm password').fill('fixture password');
        await page.getByRole('button',{name:'Set up authenticator'}).click();
        await page.locator('.totp-setup').waitFor();
      }
      await start();
      const pane=page.locator('.totp-setup');
      const qr=pane.locator('.totp-qr');
      assert.match(await qr.getAttribute('src'),/^data:image\/gif;base64,/);
      await qr.evaluate(img=>img.decode());
      for(const [icon,expected] of [['key',20],['shield',26],['help',20]]){
        const svg=await page.request.get(new URL('ui/figma-totp-'+icon+'.svg',page.url()).href);
        assert.ok(svg.ok());
        assert.match(await svg.text(),new RegExp('<svg[^>]*width="'+expected+'"'));
      }
      if(process.env.KIRO_AUTH_CAPTURE_DIR){
        await page.setViewportSize({width:390,height:775});
        await page.screenshot({path:path.join(process.env.KIRO_AUTH_CAPTURE_DIR,'totp-setup.png'),scale:'css',animations:'disabled'});
      }
      assert.equal(await pane.locator('code').textContent(),'');
      assert.equal(await css(page,'.totp-manual summary','padding-left'),'13px');
      assert.equal(await css(page,'.totp-manual summary','color'),'rgb(245, 245, 245)');
      await pane.getByText('Enter a setup key instead').click();
      await pane.getByText('JBSWY3DPEHPK3PXP').waitFor();
      await pane.getByText('Enter a setup key instead').click();
      await page.waitForFunction(()=>document.querySelector('.totp-manual code')?.textContent==='');
      await assertNoOverflow(page,'totp enrollment');
      await assertPrimaryReachable(page,'.totp-setup .auth-primary','totp enrollment');
      await pane.getByRole('button',{name:'Continue to verification'}).click();
      const verify=page.locator('.totp-enroll-code');
      await verify.waitFor();
      assert.equal(await page.evaluate(()=>window.KiroBack()),true);
      await pane.waitFor();
      await pane.getByRole('button',{name:'Go back'}).click();
      await page.getByLabel('Confirm password').waitFor();
      await page.evaluate(()=>window.__beginTotpFixture.deadline=new Date(Date.now()-1).toISOString());
      await start();
      await pane.getByText(/setup session expired/).waitFor();
      assert.equal(await pane.locator('.totp-qr').getAttribute('src'),null);
      assert.equal(await pane.getByRole('button',{name:'Continue to verification'}).count(),0);
      await pane.getByRole('button',{name:'Generate new QR code'}).click();
      await page.getByLabel('Confirm password').waitFor();
      await page.evaluate(()=>window.__beginTotpFixture.deadline=new Date(Date.now()+300000).toISOString());
      await start();
      await pane.getByRole('button',{name:'Continue to verification'}).click();
      const input=verify.getByRole('textbox',{name:'Authentication code'});
      await input.fill('000000');await input.press('Enter');
      await verify.getByText('Code rejected. Try a fresh code.').waitFor();
      await input.fill('123456');await input.press('Enter');
      await page.locator('.kiro-onboarding-fields').waitFor();
      const calls=await page.evaluate(()=>window.authCalls);
      assert.ok(calls.includes('finishTotp')&&calls.includes('cancelTotp'));
      await page.close();
    }

    // Startup holds the same canvas before restore and keeps the retry action secondary.
    {
      const {page} = await authPage(browser, 'startup');
      await page.locator('#startup').waitFor();
      assert.equal(await css(page, '#startup', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await css(page, '#startup .wordmark', 'color'), 'rgb(245, 245, 245)');
      assert.equal(await css(page, '#startup .startup-tagline', 'color'), 'rgb(168, 168, 168)');
      assert.equal(await page.locator('.startup-message').textContent(), 'Loading essentials…');
      await page.waitForFunction(()=>document.querySelector('.startup-indicator')?.naturalWidth>0);
      assert.equal(await page.locator('#startup-retry').isVisible(), false);
      await assertNoOverflow(page, 'startup');
      await page.evaluate(() => window.finishRestore(null));
      await page.locator('#login').waitFor({state:'visible'});
      assert.equal(await page.locator('#startup').isVisible(), false);
      await page.close();
    }

    // A restored, verified Firebase identity shows the welcome state during the existing bootstrap.
    {
      const {page}=await authPage(browser,'welcome');
      await page.waitForFunction(()=>typeof window.finishBootstrap==='function');
      assert.equal(await page.locator('#startup').getAttribute('data-presentation'),'welcome');
      assert.equal(await page.locator('.startup-tagline').textContent(),'Welcome back');
      assert.equal(await page.locator('.startup-message').textContent(),'Getting your feed ready…');
      assert.equal(await page.locator('#shell').isVisible(),false);
      assert.equal(await page.locator('#startup-retry').isVisible(),false);
      await assertNoOverflow(page,'welcome');
      await page.evaluate(()=>window.finishBootstrap({complete:false,uid:'fixture'}));
      await page.locator('#login').waitFor({state:'visible'});
      await page.locator('.kiro-onboarding-fields.figma-auth-step').waitFor();
      assert.equal(await css(page, '.kiro-onboarding-fields', 'background-color'), 'rgb(0, 0, 0)');
      assert.equal(await page.locator('.kiro-onboarding-fields h2').textContent(),'Make it yours');
      await assertHeight(page,'#onboard-firstName',60);
      await assertHeight(page,'.kiro-onboarding-fields .auth-primary',48);
      assert.equal(await page.locator('#onboard-bio').isVisible(),false);
      await assertFigmaAuthStep(page,'profile-completion');
      await assertNoOverflow(page,'profile completion');
      await assertPrimaryReachable(page,'.kiro-onboarding-fields .auth-primary','profile completion');
      assert.equal(await page.locator('#startup').isVisible(),false);
      await page.close();
    }
    console.log('PASS auth palette, recovery, verification, TOTP geometry, overflow, keyboard safety, hierarchy and startup');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(error => {console.error(error);process.exitCode = 1;});
