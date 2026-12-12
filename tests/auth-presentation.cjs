'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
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
          : flow === 'challenge'
            ? "({challenge:true,factors:[{uid:'demo',name:'Authenticator app'}]})"
            : flow === 'enroll'
              ? "({...account,totp:false})"
              : 'null'},
        close:async()=>{},
        reset:async email=>log('reset',email),
        checkVerification:async()=>log('check',{...account,verified:false}),
        resendVerification:async()=>log('resend',true),
        resolveTotp:async(uid,code)=>{if(code==='000000')throw Object.assign(Error('That code is not valid.'),{code:'auth/invalid-verification-code'});return log('resolveTotp',{uid,code})},
        beginTotp:async password=>{log('beginTotp',{password});return window.__beginTotpFixture},
        cancelTotp:async()=>{},
        finishTotp:async code=>log('finishTotp',code),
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
      assert.equal(await css(page, '.auth-recovery', 'background-color'), CANVAS);
      assert.equal(await css(page, '.auth-recovery h1', 'font-size'), '28px');
      assert.equal(await css(page, '.auth-recovery input', 'background-color'), FIELD);
      await assertHeight(page, '.auth-recovery input', 60);
      assert.equal(await css(page, '.auth-recovery .auth-primary', 'background-color'), ACTION);
      assert.equal(await css(page, '.auth-recovery .auth-text', 'border-top-width'), '0px');
      await page.getByRole('button', {name:'Continue'}).click();
      assert.equal(await css(page, '.auth-recovery .auth-status', 'color'), DANGER);
      assert.equal(await css(page, '.auth-recovery .auth-status', 'border-color'), DANGER);
      await assertNoOverflow(page, 'recovery');
      await assertPrimaryReachable(page, '.auth-recovery .auth-primary', 'recovery');
      await page.close();
    }

    // Email verification: instructions, resend cooldown and error/success tones on the shared shell.
    {
      const {page} = await authPage(browser, 'verify');
      const pane = page.locator('.email-verify');
      await pane.waitFor();
      assert.equal(await css(page, '.email-verify', 'background-color'), CANVAS);
      assert.equal(await css(page, '.email-verify__title', 'font-size'), '28px');
      assert.equal(await css(page, '.email-verify__address', 'background-color'), FIELD);
      assert.equal(await css(page, '.email-verify__primary', 'background-color'), ACTION);
      assert.equal(await css(page, '.email-verify__secondary', 'border-color'), OUTLINE);
      await assertHeight(page, '.email-verify__primary', 44);
      assert.equal(await page.locator('.email-verify__address').textContent(), 'owner@example.test');
      await page.locator('.email-verify__secondary').click();
      await page.waitForFunction(() => document.querySelector('.email-verify__status')?.textContent.includes('sent'));
      assert.equal(await css(page, '.email-verify__status', 'color'), TEXT);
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

    // TOTP challenge: select and code use measured fields, invalid codes stay inline with error tone.
    {
      const {page} = await authPage(browser, 'challenge');
      const pane = page.locator('.auth-gate');
      await pane.waitFor();
      assert.equal(await css(page, '.auth-gate', 'background-color'), CANVAS);
      await assertHeight(page, '.auth-gate select', 60);
      await assertHeight(page, '.auth-gate input', 60);
      assert.equal(await css(page, '.auth-gate .auth-primary', 'background-color'), ACTION);
      assert.equal(await css(page, '.auth-gate .auth-text', 'background-color'), 'rgba(0, 0, 0, 0)');
      await page.locator('.auth-gate input').fill('000000');
      await page.getByRole('button', {name:'Verify and log in'}).click();
      await page.waitForFunction(() => document.querySelector('.auth-status')?.dataset.tone === 'error');
      assert.equal(await css(page, '.auth-status', 'background-color'), FIELD);
      assert.equal(await css(page, '.auth-status', 'border-color'), DANGER);
      assert.equal(await page.locator('.auth-gate input').getAttribute('aria-invalid'), 'true');
      await assertNoOverflow(page, 'totp challenge');
      await assertPrimaryReachable(page, '.auth-gate .auth-primary', 'totp challenge');
      await page.close();
    }

    // TOTP enrollment: QR never exceeds the viewport, manual key wraps and setup notes use the shared palette.
    {
      const {page} = await authPage(browser, 'enroll');
      const pane = page.locator('.auth-gate');
      await pane.waitFor();
      assert.equal(await css(page, '.auth-gate .auth-primary', 'background-color'), ACTION);
      await page.locator('.auth-gate input').fill('fixture password');
      await page.getByRole('button', {name:'Set up authenticator'}).click();
      await page.locator('.totp-qr').waitFor();
      assert.ok((await page.evaluate(() => window.authCalls)).includes('beginTotp'));
      for (const width of [320, 360, 390, 411]) {
        await page.setViewportSize({width, height:845});
        const qr = await page.locator('.totp-qr').boundingBox();
        assert.ok(qr.width <= width - 32 + 1, `QR overflows ${width}px viewport`);
        const header = await page.locator('.auth-gate h1').textContent();
        assert.equal(header, 'Connect authenticator');
      }
      assert.equal(await css(page, '.auth-gate .auth-qr-note', 'color'), HINT);
      assert.equal(await page.locator('.auth-gate details summary').evaluate(el => el.getBoundingClientRect().height >= 44), true);
      await assertNoOverflow(page, 'totp enrollment');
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
