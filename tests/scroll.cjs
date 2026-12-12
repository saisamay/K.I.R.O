'use strict';
const assert=require('node:assert/strict'), {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{server}=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 // Regression: some Android WebViews paint the native modal backdrop but not its contents.
 await page.addInitScript(()=>{HTMLDialogElement.prototype.showModal=()=>{throw Error('Unsupported native top layer')};});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.setDefaultTimeout(10000);
 const button=(name)=>page.getByRole('button',{name,exact:true});
 const click=name=>button(name).click();
 const show=async text=>page.getByText(text,{exact:true}).filter({visible:true}).first().waitFor();
 async function login(email,pass,signUp=false,name='') {
  if(signUp){await click('Sign up');await page.getByLabel('Display name').fill(name)}
  await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(pass);
  await click(signUp?'Sign up':'Log in');
 }
 try{
  await page.goto(root);await show('Log in');assert.equal(await page.locator('#shell').isVisible(),false);
  await login('player@example.test','Testing123!',true,'Pilot');
  await page.locator('.game-feed').waitFor();assert.equal(await page.locator('.reel').count(),15);
  assert.ok(await page.locator('.game-feed').evaluate(f=>getComputedStyle(f).scrollSnapType==='y mandatory'&&f.firstElementChild.clientHeight===f.clientHeight));
  await page.locator('.game-feed').focus();await page.keyboard.press('ArrowDown');
  await page.waitForFunction(()=>document.querySelector('.game-feed').scrollTop>=document.querySelector('.game-feed').clientHeight*.9);
  await page.locator('.reel').nth(1).getByRole('button',{name:'Play game'}).click();
  assert.equal(await page.locator('#shell').evaluate(x=>x.inert),true);
  const closer=button('Close game');const closeBox=await closer.boundingBox();
  assert.ok(closeBox&&closeBox.y>=0);
  assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.id,{x:closeBox.x+closeBox.width/2,y:closeBox.y+closeBox.height/2}),'close-game');
  assert.ok((await page.locator('dialog iframe').boundingBox())?.height>=340);
  const f=page.frameLocator('dialog iframe');await f.getByRole('button',{name:'Play preview'}).tap();
  await f.getByText('Run complete',{exact:true}).waitFor({timeout:7000});
  await click('Close game');
  assert.equal(await page.locator('#shell').evaluate(x=>x.inert),false);
  assert.equal(await page.locator('.reel').nth(1).getByRole('button',{name:'Play game'}).evaluate(x=>document.activeElement===x),true);
  assert.ok(await page.locator('.game-feed').evaluate(x=>x.scrollTop>0));
  await page.locator('.reel').nth(1).getByRole('button',{name:'Save',exact:true}).click();
  await click('My Games');
  const savedTitle=await page.locator('.row .tile').innerText();
  assert.match(savedTitle,/Moss/);
  await page.getByRole('button',{name:/Remove Moss/}).click();await show('No games saved yet.');
  await click('Discover');await page.getByLabel('Search games').fill('Prism');await page.getByRole('button',{name:/Prism Slide/}).tap();
  await button('Start').tap();assert.equal(await button('Pause').isEnabled(),true);
  await button('Pause').tap();assert.equal(await button('Resume').isEnabled(),true);
  await click('Close game');await page.getByLabel('Search games').waitFor();
  await click('Profile');await show('Activity & progress');await show('Coin history');await show('Create your first game');await click('Start MOG');
  await page.getByLabel('Creator application').fill('I want to create a game with friends.');
  await click('Apply for creator access');await click('Approve in demo');
  await page.getByLabel('Game prompt',{exact:true}).fill('a sunset runner with double jumps');await click('Generate game');await show('Sunset Run');
  await page.getByText('Generated game files',{exact:true}).click();
  for(const n of ['index.html','style.css','game.js'])await page.getByRole('link',{name:'Download '+n}).waitFor({state:'visible'});
  await page.getByText('Generated game files',{exact:true}).click();
  await page.getByLabel('Game prompt',{exact:true}).fill('make obstacles faster');await click('Refine game');await show('Revision 2 · 275 speed · 2 jump(s)');
  await click('Play preview');await page.frameLocator('dialog iframe').getByRole('button',{name:'Play preview'}).waitFor();await click('Close game');
  await click('Submit for review');await click('Approve in demo');await page.getByRole('button',{name: /Sunset Run/}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Create your first game'}).count(),0);
  await click('Make Your Own Game');await click('Group');await page.getByLabel('New group name').fill('Group Prototype');await click('Create group');
  await page.getByLabel('Game prompt',{exact:true}).fill('a forest runner with double jumps');await click('Generate game');await show('Forest Run');
  await click('Submit for review');await click('Approve in demo');
  assert.equal(await page.locator('.grid .tile').count(),2);
  await click('Log out');await login('player@example.test','WrongPass!');await show('Email or password is incorrect.');
  await login('other@example.test','Testing789!',true,'Other');await click('Profile');await show('Create your first game');
  await click('Log out');await login('player@example.test','Testing123!');await click('Profile');
  assert.equal(await page.locator('.grid .tile').count(),2);
  await page.reload();await page.locator('.reel').first().waitFor();
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('Testing123!')),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: login, 15 snap-screen games, embedded runner, preserved scroll, first-game prompt, solo and group drafts, publication to profile, account isolation and login restoration.');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
