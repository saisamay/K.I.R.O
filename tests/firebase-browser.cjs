'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {randomUUID}=require('node:crypto');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
  const p=await browser.newPage({viewport:{width:400,height:850}});
  const err=[];p.on('pageerror',e=>err.push(e.message));
  await p.goto('http://127.0.0.1:5000/scroll.html');
  await p.getByRole('button',{name:'Create account',exact:true}).click();
  await p.getByLabel('Display name',{exact:true}).fill('Firebase Pilot');
  await p.getByLabel('Email',{exact:true}).fill('browser-'+randomUUID()+'@example.test');
  await p.getByLabel('Password',{exact:true}).fill('TestingOnly123!');
  await p.getByRole('button',{name:'Sign up',exact:true}).click();
  await p.getByRole('button',{name:'Profile',exact:true}).click();
  await p.getByRole('heading',{name:'Create your first game'}).waitFor();
  await p.getByRole('button',{name:'Log out',exact:true}).click();
  await p.getByRole('button',{name:'Log in',exact:true}).waitFor();
  await p.goto('http://127.0.0.1:5000/club.html');
  await p.getByLabel('Email',{exact:true}).fill('club-'+randomUUID()+'@example.test');
  await p.getByLabel('Password',{exact:true}).fill('TestingOnly123!');
  await p.getByRole('button',{name:'Register',exact:true}).click();
  await p.getByLabel('Display name',{exact:true}).fill('Browser Tester');
  await p.getByRole('button',{name:'Save name',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('#feedback').textContent.includes('Connected to Firebase emulators'));
  assert.equal(await p.getByLabel('Display name',{exact:true}).inputValue(),'Browser Tester');
  await p.getByRole('button',{name:'Play verified Prism challenge',exact:true}).click();
  await p.locator(".cells button").first().waitFor();
  assert.equal(await p.locator('.cells button').count(),9);
  await p.getByRole('button',{name:'Sign out',exact:true}).click();
  await p.getByRole('button',{name:'Register',exact:true}).waitFor();assert.deepEqual(err,[]);
  console.log('PASS: Hosted Club browser registration, profile save, verified puzzle launch and sign-out.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
