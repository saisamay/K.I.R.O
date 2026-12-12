'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const {coverJpeg,thumbnailUrl}=require('../Backend/functions/game-cover.cjs');
const jpeg=require('../Backend/functions/game-cover.fixture.cjs');
const profile={uid:'fixture',name:'Fixture Pilot',username:'cover_pilot',coins:50};
const mockPublicationId='a'.repeat(64),mockGameId='mog-'+'b'.repeat(64);
const row={source:'creator',runtimeEntry:'isolated-mog:'+mockPublicationId,id:mockGameId,ownerUid:'fixture',
 creatorUsername:'cover_pilot',title:'Board dash',description:'A delightful puzzle',genre:'Puzzle',categoryId:'puzzle',icon:'✦',color:'#584f92',publishedAt:30,playCount:0,activeVersionId:'1'};

async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 page.setDefaultTimeout(8000);
 const issues=[];let published=null,posted=null,archived=false;
 page.on('pageerror',e=>issues.push(e.message));
 await page.route('**/backend-mode.js',route=>route.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
 await page.route('**/scroll-firebase.js',route=>route.fulfill({contentType:'text/javascript',body:`
   export const cloudAuth={
    ready:async()=>({uid:'fixture',name:'Fixture Pilot',email:'qa@example.test',verified:true,totp:true}),
    cancelReads:()=>{},close:async()=>{},
    api:async(key,body)=>{const response=await fetch('/fixture/'+key,{method:'POST',body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
   };
 `}));
 await page.route('**/fixture/*',async route=>{
  const key=route.request().url().split('/').at(-1);
  const body=JSON.parse(route.request().postData()||'{}');
  if(key==='mog-submit'){
   assert.equal(body.projectId,'fixture-project');assert.equal(body.version,1);assert.equal(body.title,'Board dash');
   assert.equal(body.categoryId,'puzzle');assert.equal(body.description,'A delightful puzzle');
   assert.ok(body.coverJpeg.length<=12000);posted=coverJpeg(body.coverJpeg);
   published={id:mockPublicationId,gameId:mockGameId,status:'approved',...body};
   return route.fulfill({json:published});
  }
  const games=published&&!archived?[{...row,thumbnailUrl:thumbnailUrl(posted)}]:[];
  const result={
   'session-bootstrap':{complete:true,uid:'fixture',profile,catalog:{games,nextCursor:null}},
   'home-data':{uid:'fixture',profile,saved:{items:[],nextCursor:null},published:[]},
   'catalog-page':{games,nextCursor:null},'catalog-detail':{game:games[0]},
   'wallet-summary':{coins:50},'call-current':{enabled:false},'my-games':{games:[]},
   'mog-list':{projects:[{id:'fixture-project',version:1,title:'Board dash'}]},
   'mog-recover':{operation:null},
   'mog-status':{coins:50,publicationEnabled:true,providers:{gemini:true},prices:{gemini:{generate:10,refine:5,major:10,units:1}},publicationCategories:[{id:'puzzle',name:'Puzzle'}]},
   'mog-submissions':{submissions:published?[{...published,status:archived?'unpublished':'approved'}]:[]}
  }[key]||{};
  return route.fulfill({json:result});
 });
 const nav=route=>page.evaluate(value=>window.KiroNavigate(value),route);
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.locator('.home-feed').waitFor();
  await nav('mog');await page.getByLabel('AI project').selectOption('fixture-project');
  await page.getByRole('button',{name:'Review and publish',exact:true}).click();
  await page.getByRole('heading',{name:'Review your game',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Publish game',exact:true}).waitFor();
  await page.locator('#screen').getByRole('button',{name:'Back',exact:true}).click();
  await page.getByRole('heading',{name:'AI Game Studio',exact:true}).waitFor();
  await page.getByRole('button',{name:'Review and publish',exact:true}).click();
  await page.getByText('Gameplay cover pending',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Publish game',exact:true}).click();
  await page.getByText('Choose a cover before publishing.').waitFor();
  assert.equal(Boolean(posted),false);
  const picker=page.getByLabel('Game cover image',{exact:true});
  const cover=page.getByRole('img',{name:'Selected game cover',exact:true});
  await picker.setInputFiles({name:'svg-prank.png',mimeType:'image/png',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">never decoded</svg>')});
  await page.getByText(/Choose a valid, non-animated image/).waitFor();
  assert.equal(await cover.isVisible(),false);
  const input={name:'cover.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')};
  await picker.setInputFiles(input);await cover.waitFor();
  assert.deepEqual(await cover.evaluate(e=>e.decode().then(()=>[e.naturalWidth,e.naturalHeight])),[192,176]);
  await page.getByRole('button',{name:'Remove cover',exact:true}).click();
  await page.getByText('Gameplay cover pending',{exact:true}).waitFor();
  await picker.setInputFiles(input);await page.getByText(/Cover ready/).waitFor();
  await page.getByLabel('Game description').fill('A delightful puzzle');
  await page.getByLabel('Game category').selectOption('puzzle');
  await page.getByRole('button',{name:'Publish game',exact:true}).click();
  await page.getByText('Published · Public',{exact:true}).waitFor();
  assert.ok(posted);
  await nav('discover');
  const real=page.locator('.kiro-discover .tile img[src^="data:image/jpeg;base64,"]');
  await real.first().waitFor();
  assert.deepEqual(await real.first().evaluate(e=>e.decode().then(()=>[e.naturalWidth,e.naturalHeight])),[192,176]);
  archived=true;await nav('mog');
  await page.getByRole('button',{name:'View publication status',exact:true}).click();
  await page.getByText(/Unpublished. Your versions remain private/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Publish game',exact:true}).count(),0);
  assert.deepEqual(issues,[]);
  console.log('PASS: required publication cover, unsafe file rejection, preview/remove, posting, catalogue art and unpublished guard');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
