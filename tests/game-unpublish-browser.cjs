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
  let state='approved',failNextDelete=false;const writes=[];
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  const origin='http://127.0.0.1:'+server.address().port,buttons=page.locator('#tabs');
  await page.route('**/backend-mode.js',r=>r.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
  await page.route('**/scroll-firebase.js',r=>r.fulfill({contentType:'text/javascript',body:authJS}));
  await page.route('**/fixture/*',r=>{
   const key=r.request().url().split('/').at(-1),body=JSON.parse(r.request().postData()||'{}');
   const catalog={games:state==='approved'?[fixture]:[],nextCursor:null};
   if(key==='game-draft'||key==='game-delete'){
    assert.deepEqual(body,{gameId:gid});
    if(key==='game-delete'&&failNextDelete){failNextDelete=false;return r.fulfill({status:409,json:{error:'Draft could not be deleted. Try again.'}});}
    writes.push(key);
    state=key==='game-draft'?'draft':'deleted';
    return r.fulfill({json:{id:gid,status:state}});
   }
   if(key==='game-drafts')return r.fulfill({json:{games:state==='draft'?[{id:gid,title,projectId:'test-project'}]:[],truncated:false}});
   if(key==='catalog-detail')return r.fulfill(state!=='approved'?{status:404,json:{error:'Game unavailable'}}:{json:{game:fixture}});
   if(key==='mog-publication-source')return r.fulfill({json:{sourceHtml:'<!doctype html><p>Game fixture</p>'}});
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
  const tile=page.locator('.kiro-owner-tile').getByRole('button',{name:title,exact:true});
  const menu=page.getByRole('dialog',{name:title,exact:true});
  await tile.waitFor();
  assert.equal(await page.locator('.kiro-owner-tile button').count(),1);
  assert.equal(await page.getByRole('button',{name:'Actions for '+title}).count(),0);
  assert.equal(await tile.getAttribute('aria-keyshortcuts'),'Shift+F10 ContextMenu');
  await tile.focus();await page.keyboard.press('Shift+F10');
  await menu.getByRole('button',{name:'Delete',exact:true}).click();
  await menu.getByText(/permanently removes the game/).waitFor();
  assert.equal(await menu.getByRole('button',{name:'Cancel',exact:true}).evaluate(x=>x===document.activeElement),true);
  await menu.getByRole('button',{name:'Cancel',exact:true}).click();
  await menu.getByRole('button',{name:'Delete',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await tile.evaluate(x=>x===document.activeElement),true);
  assert.deepEqual(writes,[]);

  // A normal tap still plays. Moving during a press cancels rather than
  // opening a sheet, and a stationary touch hold opens actions, not a game.
  await tile.tap();
  await page.locator('#game-dialog').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Close game',exact:true}).tap();
  await tile.scrollIntoViewIfNeeded();
  const rect=await tile.boundingBox();
  const touch=await page.context().newCDPSession(page);
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  const event=(type,points=[])=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await event('touchStart',[{x,y}]);await event('touchMove',[{x,y:y+25}]);await page.waitForTimeout(650);await event('touchEnd');
  assert.equal(await menu.isVisible(),false);
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  await tile.scrollIntoViewIfNeeded();
  const fresh=await tile.boundingBox();
  await event('touchStart',[{x:fresh.x+fresh.width/2,y:fresh.y+fresh.height/2}]);
  await menu.getByRole('button',{name:'Save to draft',exact:true}).waitFor();
  await event('touchEnd');
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  await menu.getByRole('button',{name:'Save to draft',exact:true}).tap();
  await page.getByText('Game moved to Draft games.',{exact:true}).waitFor();
  assert.equal(await page.locator('#app-status').getByText('Saved to drafts.',{exact:true}).count(),0);
  await page.getByText('Game moved to Draft games.',{exact:true}).waitFor({state:'detached'});
  await tile.waitFor({state:'detached'});
  assert.deepEqual(writes,['game-draft']);

  await page.getByRole('button',{name:'Draft games',exact:true}).tap();
  const drafts=page.getByRole('dialog',{name:'Draft games',exact:true});
  const remove=drafts.getByRole('button',{name:'Delete draft '+title,exact:true});
  await drafts.getByText('Draft games are private. Only you can see them.',{exact:true}).waitFor();
  await remove.tap();
  await drafts.getByText(/permanently removes this private draft/).waitFor();
  await drafts.getByRole('button',{name:'Cancel',exact:true}).tap();
  await remove.waitFor();
  assert.deepEqual(writes,['game-draft']);
  await remove.tap();
  failNextDelete=true;
  await drafts.getByRole('button',{name:'Delete permanently',exact:true}).tap();
  await drafts.getByRole('alert').getByText('Draft could not be deleted. Try again.',{exact:true}).waitFor();
  assert.deepEqual(writes,['game-draft']);
  await drafts.getByRole('button',{name:'Delete permanently',exact:true}).tap();
  await drafts.getByText('Draft deleted.',{exact:true}).waitFor();
  await drafts.getByText('No draft games.',{exact:true}).waitFor();
  assert.deepEqual(writes,['game-draft','game-delete']);
  await drafts.getByRole('button',{name:'Close',exact:true}).tap();

  // A separate fresh published entry still supports the same safe direct
  // delete flow (restore only the browser's synthetic fixture).
  state='approved';
  await page.goto(origin+'/scroll.html?second=1');
  await page.getByRole('button',{name:'Play '+title,exact:true}).waitFor();
  await buttons.getByRole('button',{name:'Profile',exact:true}).tap();
  await tile.focus();await page.keyboard.press('ContextMenu');
  await menu.getByRole('button',{name:'Delete',exact:true}).tap();
  await menu.getByRole('button',{name:'Delete permanently',exact:true}).tap();
  await page.getByText('Game deleted.',{exact:true}).waitFor();
  assert.deepEqual(writes,['game-draft','game-delete','game-delete']);
  for(const label of ['Home','Discover','Game Scroll']){
   await buttons.getByRole('button',{name:label,exact:true}).click();
   assert.equal(await page.locator('#screen').getByText(title,{exact:true}).count(),0,label);
  }
  await buttons.getByRole('button',{name:'Discover',exact:true}).click();
  await page.locator('#screen').getByRole('button',{name:'Saved games',exact:true}).click();
  await page.getByText(/Unavailable or archived game/).waitFor();
  await page.goto(origin+'/scroll.html?fresh=1#play='+gid);
  await page.getByText('This game is no longer available.',{exact:true}).waitFor();
  assert.equal(await page.locator('#game-dialog').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: own tile touch/keyboard gestures; transient draft notice; private draft cancel+delete; stale public references stay unavailable.');
 }finally{try{await browser?.close()}finally{server.close()}}
})().catch(err=>{console.error(err);process.exitCode=1});
