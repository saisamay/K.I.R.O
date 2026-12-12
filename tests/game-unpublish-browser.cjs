'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const gid='mog-'+'a'.repeat(64),title='Star Board',uid='pilot';
const profile={name:'Arcade Pilot',username:'arcade_pilot',firstName:'Arcade',lastName:'Pilot',coins:100};
const fixture={id:gid,ownerUid:uid,creatorUsername:'arcade_pilot',creatorName:'Arcade Pilot',title,description:'Fixture board',categoryId:'puzzle',genre:'Puzzle',icon:'✦',color:'#123456',source:'creator',publishedAt:123,playCount:0,activeVersionId:'1',runtimeEntry:'isolated-mog:'+'b'.repeat(64)};
const authJS=`export const cloudAuth={
 ready:async()=>({uid:'pilot',name:'Arcade Pilot',email:'pilot@example.test',verified:true,totp:true}),
 api:async(path,body)=>{const r=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error);return d;},
 close:async()=>{}
};`;
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);
  let archived=false,writes=0;
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  const origin='http://127.0.0.1:'+server.address().port,buttons=page.locator('#tabs');
  await page.route('**/backend-mode.js',r=>r.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
  await page.route('**/scroll-firebase.js',r=>r.fulfill({contentType:'text/javascript',body:authJS}));
  await page.route('**/fixture/*',r=>{
   const key=r.request().url().split('/').at(-1),body=JSON.parse(r.request().postData()||'{}');
   const catalog={games:archived?[]:[fixture],nextCursor:null};
   if(key==='game-delete'){
    assert.deepEqual(body,{gameId:gid});writes++;archived=true;
    return r.fulfill({json:{id:gid,unpublished:true}});
   }
   if(key==='catalog-detail')return r.fulfill(archived?{status:404,json:{error:'Game unavailable'}}:{json:{game:fixture}});
   const result={
    'session-bootstrap':{uid,complete:true,profile,catalog},
    'home-data':{uid,profile,saved:{items:[gid],nextCursor:null},published:[],creator:'not_applied'},
    'catalog-page':catalog,'catalog-by-ids':catalog,'profile-overview':{profile,followers:0,following:0},
    'account-page':{items:[gid],nextCursor:null},'my-games':{games:[]},'wallet-summary':{coins:100,dayResetsAt:Date.now()+86400000},
    'call-current':{enabled:false}
   }[key];
   return r.fulfill({json:result||{}});
  });
  await page.goto(origin+'/scroll.html');
  await page.getByRole('button',{name:'Play '+title,exact:true}).waitFor();
  await buttons.getByRole('button',{name:'Profile',exact:true}).click();
  await page.getByRole('button',{name:'Actions for '+title}).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await page.getByText(/permanently removes the game/).waitFor();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(writes,0);
  const tile=page.locator('.kiro-owner-tile .tile');
  const rect=await tile.boundingBox();
  await page.mouse.move(rect.x+12,rect.y+12);await page.mouse.down();
  await page.mouse.move(rect.x+12,rect.y+28);await page.waitForTimeout(600);await page.mouse.up();
  assert.equal(await page.getByRole('button',{name:'Save to draft',exact:true}).isVisible(),false);
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  await page.mouse.move(rect.x+12,rect.y+12);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  await page.getByRole('button',{name:'Save to draft',exact:true}).waitFor();
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await page.getByRole('button',{name:'Delete permanently',exact:true}).click();
  await page.getByText('Game deleted.',{exact:true}).waitFor();
  assert.equal(writes,1);
  await page.getByText('Manage published games',{exact:true}).waitFor({state:'detached'});
  for(const label of ['Home','Discover','Game Scroll']){
   await buttons.getByRole('button',{name:label,exact:true}).click();
   assert.equal(await page.getByText(title,{exact:true}).count(),0,label);
  }
  await buttons.getByRole('button',{name:'Home',exact:true}).click();
  await page.locator('#screen').getByRole('button',{name:'Saved games',exact:true}).click();
  await page.getByText(/Unavailable or archived game/).waitFor();
  await page.goto(origin+'/scroll.html?fresh=1#play='+gid);
  await page.getByText('This game is no longer available.',{exact:true}).waitFor();
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: creator cancels without mutation; confirms once; leaves saved reference; hides game across feeds and profile; blocks archived direct link.');
 }finally{try{await browser?.close()}finally{server.close()}}
})().catch(err=>{console.error(err);process.exitCode=1});
