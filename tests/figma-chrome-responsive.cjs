'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const viewports=[[320,700],[360,780],[390,775],[411,845],[430,860],[600,950],[768,1024],[411,420]];
const black='rgb(0, 0, 0)';
async function viewportAudit(page,name,selector,{tabs=false,wrap=false}={}){
 const surface=page.locator(selector).first();await surface.waitFor();
 for(const [width,height] of viewports){
  await page.setViewportSize({width,height});
  const g=await surface.evaluate(el=>{
   const shell=document.querySelector('#shell'),nav=document.querySelector('#tabs');
   const box=el.getBoundingClientRect(),n=nav.getBoundingClientRect();
   const keys=[...nav.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return [r.width,r.height,r.left,r.right]});
   return {viewport:innerWidth,body:document.documentElement.scrollWidth,client:el.clientWidth,scroll:el.scrollWidth,
    left:box.left,right:box.right,navLeft:n.left,navRight:n.right,navHeight:n.height,tabs:keys,
    navTab:getComputedStyle(nav).backgroundColor,header:getComputedStyle(shell.querySelector('.top')).backgroundColor,
    rootColor:getComputedStyle(document.body).backgroundColor,shellColor:getComputedStyle(shell).backgroundColor};
  });
  assert.ok(g.body<=g.viewport+1, name+' horizontal page overflow at '+width+'×'+height);
  assert.ok(g.left>=-1&&g.right<=g.viewport+1,name+' clipped viewport at '+width+'×'+height);
  if(wrap)assert.ok(g.scroll<=g.client+1,name+' clipped content '+JSON.stringify({width,height,scroll:g.scroll,client:g.client}));
  assert.equal(g.rootColor,black,name+' browser root backdrop');
  assert.equal(g.shellColor,black,name+' renderer backdrop');
  assert.equal(g.header,black,name+' toolbar backdrop');
  if(tabs){
   assert.equal(g.navTab,black,name+' Kiro navigation backdrop');
   assert.equal(g.tabs.length,5);
   assert.ok(g.tabs.every(([w,h,l,r])=>w>=44&&h>=48&&l>=g.navLeft-1&&r<=g.navRight+1),name+' navigation clips or undersized targets');
  }
 }
 await page.setViewportSize({width:390,height:775});
 if(process.env.KIRO_UI_CAPTURE_DIR){
  fs.mkdirSync(process.env.KIRO_UI_CAPTURE_DIR,{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:path.join(process.env.KIRO_UI_CAPTURE_DIR,name.toLowerCase().replaceAll(/[^a-z0-9]+/g,'-')+'.png'),scale:'css',animations:'disabled'});
 }
 console.log('PASS',name,viewports.length+' viewports');
}
require('../Games/assets/catalog-v2.js');
const games=globalThis.ARC_GAMES_V2.map(game=>({
 ...game,source:'builtin',runtimeEntry:'bundled-v2:'+game.id,ownerUid:'official',creatorUsername:'kiro',publishedAt:1,
 playCount:0,activeVersionId:'1'
}));
const fixtureProfile={uid:'fixture',username:'responsive_qa',name:'Responsive QA with a long display name',bio:'A longer biography to exercise responsive wrapping.',coins:100};
const fixturePeer={uid:'peer',name:'Fixture friend with a long display name',username:'friend_responsive'};
const fixtureResponses={
 'session-bootstrap':{complete:true,uid:'fixture',profile:fixtureProfile,catalog:{games,nextCursor:null}},
 'home-data':{uid:'fixture',profile:fixtureProfile,saved:{items:[],nextCursor:null},published:[]},
 'catalog-page':{games,nextCursor:null},'my-games':{games:[]},'profile-overview':{profile:fixtureProfile,followers:0,following:0,games:[]},
 'call-current':{enabled:false,call:null},'call-history':{calls:[]},'wallet-summary':{coins:100},
 'dm-inbox':{items:[{id:'fixture-chat',peer:fixturePeer,status:'accepted',preview:'Can you solve Water Sort?',lastMessageAt:Date.now()}],nextCursor:null},
 'dm-list':{messages:[{id:'one',senderUid:'peer',type:'text',bodyText:'Can you solve Water Sort?',createdAt:Date.now()}],more:false},
 'stories':{stories:[{owner:'peer',text:'Water Sort challenge',gameId:'water-sort'}]},
 'mog-recover':{},'mog-status':{
   publicationEnabled:true,providers:{gemini:true},prices:{gemini:{generate:5,refine:3,major:5,units:1}},
   publicationCategories:[{id:'puzzle',name:'Puzzle'}]
 },
 'mog-list':{projects:[{id:'fixture-game',title:'A longer creator game title for responsive QA',version:1}]},
 'mog-submissions':{submissions:[]},'mog-publications':{games:[]}
};
async function checkHosted(browser,origin){
 const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const setup=JSON.stringify(fixtureResponses);
 await page.route('**/backend-mode.js',route=>route.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
 await page.route('**/scroll-firebase.js',route=>route.fulfill({contentType:'text/javascript',body:`
  const bodies=${setup};
  export const cloudAuth={ready:async()=>({uid:'fixture',name:'Responsive QA',email:'qa@example.test',verified:true,totp:true}),cancelReads:()=>{},close:async()=>{},api:async key=>bodies[key]??{}};
 `}));
 const navigate=route=>page.evaluate(name=>window.KiroNavigate(name),route);
 try{
  await page.goto(origin);await page.locator('.home-feed').waitFor();
  assert.equal(await page.locator('.home-feed').getByRole('button',{name:'Stories',exact:true}).count(),0);
  // The Home header has no Saved shortcut, but each hosted game card has a Save action.
  assert.equal(await page.locator('#shell .top').getByRole('button',{name:/^Save(?:d games)?$/}).count(),0);
  const cards=page.locator('.home-feed .home-actions button[aria-label="Save"]');
  assert.ok(await cards.count()>0,'Home cards retain their individual Save action');
  await navigate('inbox');await page.locator('.dm-row').first().waitFor();
  await viewportAudit(page,'Chats','.dm-inbox',{wrap:true});
  await page.locator('.dm-row').first().click();
  await page.getByRole('textbox',{name:'Message',exact:true}).waitFor();
  await viewportAudit(page,'Conversation','.dm-conversation',{wrap:true});
  await navigate('profile');await page.getByRole('button',{name:'Edit profile',exact:true}).click();
  await viewportAudit(page,'Edit profile','.kp-form',{wrap:true});
  await navigate('mog');await page.getByLabel('AI game prompt').waitFor();
  await viewportAudit(page,'Hosted MOG','.ke-studio',{wrap:true});
  await page.getByLabel('AI project').selectOption('fixture-game');
  await page.getByRole('button',{name:'Review and publish',exact:true}).click();
  await page.getByRole('button',{name:'Publish game',exact:true}).waitFor();
  await viewportAudit(page,'Publish game form','.ke-receipt:has(button:text-is("Publish game"))',{wrap:true});
 }finally{await page.close()}
}
async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.getByRole('heading',{name:'Log in',exact:true}).waitFor();
  await viewportAudit(page,'Log in','#auth-form',{wrap:true});
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await viewportAudit(page,'Sign up','#auth-form',{wrap:true});
  await page.getByLabel('Display name').fill('Responsive QA Preview');
  await page.getByLabel('Email address',{exact:true}).fill('responsive-qa@example.test');
  await page.getByLabel('Password',{exact:true}).fill('LocalPreviewOnly123!');
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByRole('heading',{name:'Play something',exact:true}).waitFor();
  await viewportAudit(page,'Home','.home-feed',{tabs:true,wrap:true});
  assert.ok(await page.getByRole('button',{name:/^Start /}).first().isVisible(),'Home needs an explicit Play control');
  const navigate=route=>page.evaluate(name=>window.KiroNavigate(name),route);
  await navigate('discover');await viewportAudit(page,'Discover','.kiro-discover',{tabs:true,wrap:true});
  assert.equal(await page.locator('.kiro-discover .kiro-search').evaluate(el=>getComputedStyle(el,'::before').backgroundColor),'rgb(38, 38, 38)');
  await navigate('scroll');await viewportAudit(page,'Game Scroll','.game-feed',{tabs:true,wrap:true});
  assert.ok(await page.getByRole('heading',{name:'Game Scroll',exact:true}).isVisible());
  assert.ok(await page.getByRole('button',{name:'Create game',exact:true}).isVisible());
  await navigate('profile');await viewportAudit(page,'Profile','.kp-profile',{tabs:true,wrap:true});
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await viewportAudit(page,'Settings','.kiro-settings',{wrap:true});
  const searchHeight=await page.locator('.kiro-settings .kiro-search').evaluate(el=>el.getBoundingClientRect().height);
  assert.ok(searchHeight>=44&&searchHeight<=50,'Settings search height '+searchHeight);
  await navigate('saved');await page.getByRole('heading',{name:'Saved games',exact:true}).waitFor();
  await viewportAudit(page,'Saved games','#screen',{wrap:true});
  await navigate('mog');await viewportAudit(page,'MOG','#screen',{wrap:true});
  await checkHosted(browser,'http://127.0.0.1:'+server.address().port+'/scroll.html');
 }finally{await browser.close();server.close();}
}
run().catch(error=>{console.error(error);server.close();process.exitCode=1;});
