'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {approved}=require('../Backend/functions/verified-starter-bootstrap.cjs');
const bundle=path.resolve(process.env.KIRO_DEPLOYED_ROOT||path.join(__dirname,'../Backend/public'));
const me={uid:'qa-verified',name:'Verified QA',username:'verified_qa',verified:true};
const aliasMode=process.env.KIRO_REVIEWED_CREATOR_ALIASES==='1';
const aliases=aliasMode?[
 ['Snake and ladder','canopy-climb','snakes-ladders-starter','samay'],
 ['Dino game','dino-run-starter','dino-run-starter','chumma']
].map(([title,edition,coverId,creatorUsername],i)=>({
 id:'mog-'+String(i+1).repeat(64),source:'creator',title,description:'Reviewed replacement',genre:'Arcade',
 categoryId:'arcade',icon:'✦',color:'#584f92',creatorUsername,ownerUid:'qa-owner-'+i,publishedAt:100,
 activeVersionId:'2',runtimeEntry:'reviewed-starter:'+edition,
 reviewedStarter:{edition,coverId,sourceHash:approved[edition].sourceHash,verifierId:approved[edition].verifierId}
})):[];
const endpoints='const aliases='+JSON.stringify(aliases)+', profile='+JSON.stringify(me)+', stamps='+JSON.stringify(approved)+', expiry='+JSON.stringify(Date.now()+300000)+';'+String.raw`
export const cloudAuth={
 ready:async()=>profile,open:async()=>profile,close:async()=>{},cancelReads(){},
 api:async(type,b)=>{
  window.qaCalls??=[];window.qaCalls.push([type,b]);
  const shared={uid:'qa-verified',complete:true,profile:{name:'Verified QA',username:'verified_qa',coins:0}};
  if(type==='session-bootstrap')return {...shared,catalog:{games:aliases,nextCursor:null}};
  if(type==='home-data')return {...shared,saved:{items:[],nextCursor:null},published:[]};
  if(type==='catalog-page')return {games:aliases,nextCursor:null};
  if(type==='catalog-detail')return {game:aliases.find(row=>row.id===b.gameId)};
  if(type==='call-current')return {enabled:false,call:null};
  if(type==='verified-game-status'){
   if(window.qaHoldVerified===true)await new Promise(resolve=>{window.qaReleaseVerified=resolve;});
   return {games:Object.keys(stamps).map(gameId=>({gameId})),pointsPerCoin:500,carryAcrossRounds:true};
  }
  function ticket(gameId){return {sessionId:'test-round',gameId,sourceHash:stamps[gameId].sourceHash,verifierId:stamps[gameId].verifierId,versionId:'v1',expiresAt:expiry,
   seed:17,tickRate:60,maxTicks:5400,playerPosition:0,computerPosition:0,nextIndex:0,nextRollAt:0,finished:false,winner:null,points:0};}
  if(type==='verified-play-start')return {challenge:ticket(b.gameId)};
  if(type==='verified-play-input'){
   if(b.index!==0||b.gameId!=='canopy-climb')throw Error('Unexpected roll');
   return {state:{...ticket(b.gameId),winner:'player',finished:true,dice:{player:5,computer:null},index:0,nextIndex:1,playerPosition:100,computerPosition:75,points:100}};
  }
  if(type==='verified-play-finish')return {result:{points:b.gameId==='canopy-climb'?100:109,reward:0,pendingPoints:b.gameId==='canopy-climb'?100:209,coins:0}};
  if(type==='wallet-summary')return {coins:0};
  throw Error('Unexpected endpoint '+type);
 }
};`;
const types={'.txt':'text/plain; charset=utf-8','.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const serve=http.createServer((req,res)=>{
 const q=new URL(req.url,'http://127.0.0.1'),f=path.resolve(bundle,q.pathname.slice(1)||'scroll.html');
 if(!f.startsWith(bundle+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();
 res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');
 fs.createReadStream(f).pipe(res);
});
(async()=>{
 await new Promise(r=>serve.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));if(process.env.KIRO_DEBUG){page.on('console',m=>console.log('console:',m.text().slice(0,300)));page.on('requestfailed',r=>console.log('request failed:',r.url(),r.failure()));}page.setDefaultTimeout(11000);
  await page.route('**/scroll-firebase.js',r=>r.fulfill({contentType:'application/javascript',body:endpoints}));
  await page.addInitScript(()=>{if(window.top===window)window.gameHost={postMessage(){}}});
  await page.goto('http://127.0.0.1:'+serve.address().port+'/scroll.html');
  await page.locator('.home-feed').waitFor();
  await page.evaluate(()=>window.KiroEnableNativeMogPreview(true,1));
  await page.evaluate(()=>{window.qaHoldVerified=true;});
  for(const [title,id] of [['Snakes & Ladders: Canopy Climb','canopy-climb'],['Dino Run: Neon District','dino-run-starter']]){
   await page.locator('#tabs').getByRole('button',{name:'Discover',exact:true}).tap();
   await page.getByLabel('Search games or players').fill(id==='canopy-climb'?'snake and ladder':'dino');
   const expected=aliases.find(row=>row.reviewedStarter.edition===id);
   const edition=expected?page.locator('.kc-discover-grid').getByRole('button',{name:expected.title,exact:true}):
    page.locator('.kiro-reviewed-discover').getByRole('button',{name:new RegExp(title+' Reviewed Kiro game')});
   if(expected)assert.equal(await page.locator('.kiro-reviewed-discover').count(),0);
   const coverName=(id==='canopy-climb'?'snakes-ladders-starter':id)+'.webp';
   const thumbnail=edition.locator('img');
   await thumbnail.waitFor();
   await thumbnail.evaluate(img=>img.decode());
   assert.ok((await thumbnail.getAttribute('src')).endsWith('/covers/'+coverName));
   assert.ok(await thumbnail.evaluate(img=>img.naturalWidth>=300));
   await edition.tap();
   const dialog=page.locator('#game-dialog');
   await dialog.getByRole('heading',{name:'How to play',exact:true}).waitFor({timeout:3000});
   if(id==='canopy-climb'){
    await page.getByText('Checking which play modes are available…',{exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>typeof window.qaReleaseVerified==='function'));
    await page.evaluate(()=>{window.qaHoldVerified=false;window.qaReleaseVerified();});
   }
   const instructionCover=dialog.locator('.kiro-game-entry-art img');
   await instructionCover.evaluate(img=>img.decode());
   assert.ok((await instructionCover.getAttribute('src')).endsWith('/covers/'+coverName));
   await dialog.getByRole('button',{name:'Start',exact:true}).tap();
   const frame=dialog.frameLocator('iframe');
   if(process.env.KIRO_DEBUG){
    await page.waitForTimeout(1200);
    console.log('dialog',await dialog.innerText(),'calls',await page.evaluate(()=>window.qaCalls));
    console.log('frames',await Promise.all(page.frames().slice(1).map(async f=>[f.url(),(await f.locator('body').innerText()).slice(-550)])));
   }
   if(id==='canopy-climb'){
    await frame.getByText('Verified run ready. Roll to start.',{exact:true}).waitFor();
    await frame.getByRole('button',{name:/Roll dice/i}).tap();
    await frame.getByText(/100 verified points saved/).waitFor();
   }else{
    await frame.getByRole('button',{name:'Start verified run',exact:true}).tap();
    await frame.getByText(/109 verified points saved/).waitFor({timeout:14000});
   }
   const body=await page.evaluate(gameId=>window.qaCalls.find(x=>x[0]==='verified-play-finish'&&x[1].gameId===gameId)?.[1],id);
   assert.ok(body);
   assert.deepEqual(Object.keys(body).sort(),['gameId','proof','sessionId']);
   assert.deepEqual(Object.keys(body.proof).sort(),id==='canopy-climb'?[]:['endTick','jumps']);
   assert.deepEqual(await frame.locator('body').evaluate(()=>[self.origin,typeof window.gameHost]),['null','undefined']);
   await dialog.getByRole('button',{name:'New verified round',exact:true}).waitFor();
   await dialog.getByRole('button',{name:'Close game',exact:true}).tap();
   await dialog.waitFor({state:'hidden'});
   console.log('PASS: '+(expected?.title||title)+' routes a sandboxed action through the common verified wallet path');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();serve.close();}
})().catch(e=>{serve.close();console.error(e);process.exitCode=1});
