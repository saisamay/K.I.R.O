'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { signUpThroughScroll } = require('./firebase-email-browser-helper.cjs');

async function run() {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox','--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport:{width:400,height:850}, hasTouch:true });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', {name,exact:true});
    const click = name => button(name).click();
    const {email,password,username} = await signUpThroughScroll(page,'webqa');
    await page.reload();
    await page.getByRole('heading',{name:'Play something'}).waitFor();
    const wallet = async () => {
      await click('Profile');
      await click('Settings');
      await page.getByRole('button',{name:/^Wallet and referrals/}).click();
      const balance = page.locator('.ke-balance h1');
      await balance.waitFor();
      return Number.parseInt(await balance.textContent(),10);
    };
    const before = await wallet();
    await click('Play & earn');
    await click('Easy · 1 coins');
    for (let index=0; index<10; index++) {
      await page.getByText('Question '+(index+1)+' of 10',{exact:true}).waitFor();
      const heading = await page.locator('.ke-math h2').textContent();
      const operands = heading.match(/[0-9]+/g).map(Number);
      await page.getByLabel('Answer').fill(String(operands[0]*operands[1]));
      await click('Next');
    }
    await page.getByText('Verified · 10/10 correct · +1 coins',{exact:true}).waitFor({timeout:20000});
    await click('Close game');
    assert.equal(Number.parseInt(await page.locator('.ke-balance h1').textContent(),10),before+1);
    await click('Coin history');
    await page.getByText('Multiplication Master · easy',{exact:false}).waitFor();

    await page.goto('http://127.0.0.1:5000/club.html');
    await page.getByText('Your username: @'+username,{exact:true}).waitFor();
    await page.getByLabel('First name',{exact:true}).fill('Updated');
    const saved = page.waitForResponse(response => response.url().endsWith('/api/online/profile-edit') && response.ok());
    await click('Save profile');
    await saved;
    await page.reload();
    await page.getByText('Your username: @'+username,{exact:true}).waitFor();
    assert.equal(await page.getByLabel('First name',{exact:true}).inputValue(),'Updated');

    await click('Sign out');
    await button('Log in').waitFor();
    await page.getByLabel('Email address',{exact:true}).fill(email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await click('Log in');
    await page.getByRole('heading',{name:'Play something'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('BROWSER (not WebView), Firebase demo-kiro: signup, email verification, profile, restore, verified math claim, wallet, ledger, sign-out and login.');
  } finally {
    await browser.close();
  }
}

run().catch(error => {console.error(error);process.exitCode=1});
