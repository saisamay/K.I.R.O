'use strict';

const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
require('../Games/assets/catalog-v2.js');

const screenshotDir=process.env.KIRO_SCREENSHOTS;
const games=globalThis.ARC_GAMES_V2.map(game=>({
 ...game,source:'builtin',runtimeEntry:'bundled-v2:'+game.id,ownerUid:'official',
 creatorUsername:'kiro',publishedAt:1,playCount:0,activeVersionId:'1'
}));
const profile={name:'Arcade Pilot',username:'arcade_pilot',firstName:'Arcade',lastName:'Pilot',
 bio:'Puzzle games and quick arcade runs.',avatarUrl:null,coins:75};
const friend={uid:'orbit',name:'Orbit',username:'orbit_racer'};
const now=Date.now();

async function fixture(page){
 const room=[];
 const received=[];
 let avatar=null;
 await page.route('**/backend-mode.js',route=>route.fulfill({
  contentType:'application/javascript',body:'window.KiroHosted=true;'
 }));
 await page.route('**/scroll-firebase.js',route=>route.fulfill({
  contentType:'application/javascript',body:`export const cloudAuth={
   ready:async()=>({uid:'pilot',name:'Arcade Pilot',email:'pilot@example.test',verified:true,totp:true}),
   api:async(path,body)=>{const response=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;},
   close:async()=>{},reset:async()=>{}
  };`
 }));
 await page.route('**/fixture/*',async route=>{
  const key=route.request().url().split('/').at(-1),body=JSON.parse(route.request().postData()||'{}');
  received.push({key,body});
  const result={
   'session-bootstrap':{uid:'pilot',complete:true,profile,catalog:{games,nextCursor:null}},
   'home-data':{uid:'pilot',profile,saved:{items:[],nextCursor:null},published:[],creator:'not_applied'},
   'catalog-page':{games:body.ownerUid?[]:games,nextCursor:null},
   'catalog-detail':{game:games.find(x=>x.id===body.gameId)},
   'my-games':{games:[]},'wallet-summary':{coins:75},
   'mog-recover':{operation:null},'mog-status':{providers:{},prices:{}},
   'mog-list':{projects:[]},'mog-submissions':{submissions:[]},
   'profile-overview':{profile,avatar,followers:4,following:8},
   'profile-edit':{profile:{...profile,...body}},
   'search-username':{profile:friend},
   'call-current':{enabled:true,call:null},
   'call-start':{call:{id:'local-fixture',peerUid:friend.uid,peerName:friend.name,type:body.type,status:'ringing',ringingAt:now,incoming:false,expiresAt:now+45000}},
   'call-end':{call:{id:'local-fixture',status:'ended'}},
   'call-history':{calls:[]},'stories':{stories:[{text:'Puzzle night',gameId:'sudoku'}]},
   'dm-inbox':{items:[
    {id:'friend',status:'accepted',peer:friend,preview:'Try Sudoku!',lastMessageAt:now-60000,unread:true},
    {id:'friend2',status:'accepted',peer:{uid:'dash',name:'Dash',username:'dash'},lastMessageAt:now-120000},
    {id:'pending',status:'pending',peer:{uid:'echo',name:'Echo',username:'echo'},received:true}
   ],nextCursor:null},
   'dm-read':{ok:true},'saved-set':{ok:true}
  }[key];
  if(key==='profile-avatar-set'){
   avatar=body.jpeg;
   return route.fulfill({json:{avatarUrl:'/fixture/avatar'}});
  }
  if(key==='dm-list'){
   const latest=[
    {id:'m1',senderUid:friend.uid,type:'text',bodyText:'Want to try a puzzle?',createdAt:now-65000},
    {id:'m2',senderUid:friend.uid,type:'game_card',bodyText:'Sudoku',gameId:'sudoku',createdAt:now-60000},
    ...room
   ];
   return route.fulfill({json:{messages:body.direction==='latest'?latest:[],oldest:'old',newest:'new',more:false}});
  }
  if(key==='dm-send'){
   await new Promise(resolve=>setTimeout(resolve,350));
   if(body.type==='text'&&!room.length&&received.filter(x=>x.key==='dm-send'&&x.body.type==='text').length===1)
    return route.fulfill({status:503,json:{error:'Temporary test failure'}});
   const id=crypto.createHash('sha256').update('pilot:'+body.operationId).digest('hex');
   const message={id,senderUid:'pilot',type:body.type,bodyText:body.text||'Sudoku',gameId:body.gameId,createdAt:Date.now()};
   room.push(message);
   return route.fulfill({json:{message}});
  }
  if(!result)throw Error('Unexpected fixture route: '+key);
  await route.fulfill({json:result});
 });
 return received;
}

async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const requests=await fixture(page),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const capture=async name=>{if(screenshotDir)await page.screenshot({path:path.join(screenshotDir,name+'.png'),animations:'disabled'});};
  if(screenshotDir)fs.mkdirSync(screenshotDir,{recursive:true});
  const switchTab=name=>page.locator('#tabs').getByRole('button',{name,exact:true}).click();
  await page.goto(origin);
  await page.getByRole('heading',{name:'Play something'}).waitFor();
  assert.deepEqual(await page.locator('#tabs button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label'))),['Home','Discover','Make your own game','Game Scroll','Profile']);
  await switchTab('Make your own game');
  await page.getByLabel('AI game prompt').waitFor();
  await page.locator('#screen').getByRole('button',{name:'Back',exact:true}).click();
  await page.getByRole('heading',{name:'Play something'}).waitFor();
  assert.equal(await page.locator('.reel').count(),0);
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/engines/'))),false);
  await capture('home');
  await button('Stories').click();
  await page.getByRole('dialog',{name:'Stories'}).getByRole('button',{name:'Puzzle night'}).click();
  await page.locator('#playing').getByText('Sudoku',{exact:true}).waitFor();
  await button('Close game').click();
  // Content viewport below Samsung's status inset and above its gesture strip.
  const sample=await browser.newPage({viewport:{width:411,height:844},deviceScaleFactor:2.625,isMobile:true,hasTouch:true});
  try {
   await fixture(sample);await sample.goto(origin);
   await sample.getByRole('heading',{name:'Play something'}).waitFor();
   const metrics=await sample.evaluate(()=>{
    const box=q=>{const e=document.querySelector(q),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bg:getComputedStyle(e).backgroundColor};};
    return {header:box('.top'),bar:box('#tabs'),icon:box('#tabs .kiro-icon'),button:box('#tabs button')};
   });
   // Latest Figma chrome removes the extra padding and uses one black canvas.
   assert.equal(metrics.header.h,53);assert.equal(metrics.header.bg,'rgb(0, 0, 0)');
   assert.equal(metrics.bar.bg,'rgb(0, 0, 0)');assert.equal(metrics.icon.h,24);assert.equal(metrics.icon.w,24);
   assert.ok(metrics.button.h>=48);assert.ok(Math.abs(metrics.icon.x+metrics.icon.w/2-metrics.button.x-metrics.button.w/2)<=2);
   if(screenshotDir){
    await sample.screenshot({path:path.join(screenshotDir,'home-a34-content.png')});
    fs.writeFileSync(path.join(screenshotDir,'home-a34-content.json'),JSON.stringify(metrics,null,2));
   }
  } finally {await sample.close();}

  await switchTab('Game Scroll');
  await page.locator('.reel').first().waitFor();
  assert.equal(await page.locator('.reel').count(),15);
  await capture('game-scroll');
  const feed=page.locator('.game-feed');
  await feed.evaluate(element=>{element.scrollTop=element.clientHeight;});
  const oldPosition=await feed.evaluate(element=>element.scrollTop);
  await switchTab('Discover');
  await page.locator('.kiro-discover .tile img').first().evaluate(image=>image.decode());
  assert.equal(await page.locator('.kiro-discover .tile').count(),15);
  assert.equal(await page.locator('.kc-discover-grid').evaluate(grid=>getComputedStyle(grid).gridTemplateColumns.split(' ').length),3);
  assert.equal(await page.locator('.kiro-discover .kiro-search').evaluate(e=>getComputedStyle(e,'::before').backgroundColor),'rgb(38, 38, 38)');
  assert.ok(Math.abs(await page.locator('.kc-discover-grid').evaluate(e=>parseFloat(getComputedStyle(e).columnGap))-6/2.625)<0.02);
  await capture('discover');
  for(const width of [320,360,375,390,412,430,480,600,768]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.locator('#screen').evaluate(screen=>screen.scrollWidth<=screen.clientWidth+1),width+'px Discover overflow');
   const tabs=await page.locator('#tabs').boundingBox();
   assert.ok(tabs.x>=0&&tabs.x+tabs.width<=width+1,width+'px navigation overflow');
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Search games or players').focus();
  await page.getByLabel('Game category').selectOption('Puzzle');
  assert.ok(await page.locator('.kiro-discover .tile').count()<15);
  await page.getByLabel('Game category').selectOption('');
  await switchTab('Game Scroll');
  assert.equal(await feed.evaluate(element=>element.scrollTop),oldPosition);
  await switchTab('Discover');
  for(const game of games){
   await button(game.title).click();
   await page.getByText('Unverified preview results · no online coins',{exact:true}).waitFor();
   assert.equal(await page.locator('#playing').textContent(),game.title);
   await page.locator('.kc-controls').getByRole('button',{name:/^(Start|Continue)$/}).click();
   await page.locator('.kc-stage > :not(.kc-loading):not(.kc-intro)').first().waitFor();
   await button('Close game').click();
  }
  await page.getByLabel('Search games or players').focus();
  await button('Players').click();
  await page.getByLabel('Search games or players').fill('orbit_racer');
  await button('Search players').click();
  await page.getByRole('button',{name:'Orbit · @orbit_racer'}).waitFor();
  await switchTab('Profile');
  await page.getByText('Create your first game',{exact:true}).waitFor();
  await capture('profile');
  await button('Create').first().click();
  await page.getByRole('dialog',{name:'Create'}).waitFor();
  await capture('create');
  await button('Close').click();
  await button('Edit profile').click();
  assert.equal(await page.locator('#tabs').isVisible(),false);
  await capture('edit-profile');
  await button('Edit profile picture').click();
  await capture('profile-picture');
  await button('Close').click();
  await page.locator('input[type=file]').setInputFiles(path.join(__dirname,'../Games/assets/covers/sudoku.webp'));
  await page.getByRole('dialog',{name:'Crop photo'}).waitFor();
  for(const width of [320,390,480]){
   await page.setViewportSize({width,height:844});
   const crop=await page.locator('.kiro-crop-canvas').boundingBox();
   assert.ok(crop.x>=0&&crop.x+crop.width<=width+1,width+'px crop overflow');
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Zoom').fill('2');
  await capture('crop-photo');
  await button('Use this photo').click();
  await page.getByText('Photo saved.',{exact:true}).waitFor();
  assert.match(requests.find(x=>x.key==='profile-avatar-set').body.jpeg,/^\/9j\//);
  await page.getByLabel('Bio').fill('Updated test biography');
  await button('Save changes').click();
  await page.getByText('Updated test biography').waitFor();
  await button('Settings').click();
  assert.equal(await page.locator('.kiro-settings .kiro-search').evaluate(e=>getComputedStyle(e,'::before').backgroundColor),'rgb(38, 38, 38)');
  await capture('settings');
  await page.getByLabel('Search settings').fill('wallet');
  await page.getByText('Wallet and referrals',{exact:true}).waitFor();
  assert.equal(await page.getByText('Sign out',{exact:true}).count(),0);
  await button('Back').click();
  await switchTab('Home');
  await page.locator('#inbox').click();
  await page.getByText('Try Sudoku!',{exact:true}).waitFor();
  await capture('chats');
  await page.getByRole('button',{name:/Try Sudoku/}).click();
  await page.getByText('Want to try a puzzle?').waitFor();
  await capture('conversation');
  await button('Voice call').click();
  await page.getByText('Ringing…',{exact:true}).waitFor();
  await capture('call-ringing');
  await button('Cancel').click();
  await button('Close').click();
  await button('Play').click();
  await page.locator('.kc-controls').getByRole('button',{name:/^(Start|Continue)$/}).click();
  const puzzle=page.locator('.kc-stage > :not(.kc-loading):not(.kc-intro)').first();
  await puzzle.waitFor();
  const puzzleNode=await puzzle.elementHandle();
  assert.equal(await page.locator('#game-social-menu').isVisible(),false);
  await button('Pause').click();
  await page.getByRole('dialog').getByText('Actions',{exact:true}).click();
  await button('Chat').click();
  await page.getByRole('region',{name:'Chat while playing'}).waitFor();
  await capture('game-chat');
  await button('Hide chat').click();
  assert.ok(await puzzleNode.evaluate(node=>node.isConnected));
  await button('Close game').click();
  await page.getByLabel('Message',{exact:true}).fill('A test message');
  await button('Send message').click();
  await page.getByText('Sending…',{exact:true}).waitFor();
  await page.getByText('Failed to send',{exact:true}).waitFor();
  await button('Retry').click();
  await page.getByText(/· Sent$/).waitFor();
  const sends=requests.filter(x=>x.key==='dm-send'&&x.body.type==='text');
  assert.equal(sends[0].body.operationId,sends[1].body.operationId);
  assert.equal(await page.getByText('A test message',{exact:true}).count(),1);
  await page.setViewportSize({width:320,height:410});
  const composer=await page.locator('.dm-compose').boundingBox();
  assert.ok(composer.y+composer.height<=410&&composer.width<=320);
  await page.setViewportSize({width:390,height:844});
  await button('Share a game').click();
  await page.getByRole('button',{name:/Sudoku @kiro/}).click();
  await page.getByRole('button',{name:/Dash @dash/}).click();
  assert.equal(await page.locator('.kiro-game-share .dm-rows').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),3);
  assert.equal(await page.locator('.kiro-recipient[aria-pressed=true]').count(),2);
  await capture('share');
  await button('Send to 2 friends').click();
  await page.getByText('Game sent.',{exact:true}).waitFor();
  const shared=requests.filter(x=>x.key==='dm-send'&&x.body.type==='game_card');
  assert.deepEqual(shared.map(x=>x.body.userId),['orbit','dash']);
  assert.ok(shared.every(x=>x.body.gameId==='sudoku'));
  await button('Close').click();
  await page.getByRole('button',{name:'Back to chats'}).click();
  await button('Requests').click();
  await page.getByText('@echo',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: 15 lazy engine launches, nine widths, crop upload, profile/settings, call signaling UI, in-game chat, message retry, multi-friend sharing.');
 }finally{await browser.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
