'use strict';

const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const SOURCE='<!doctype html><html><body>Version fixture<script>document.title="Version"</script></body></html>';
const DESIGN='A puzzle that saves stage progress.';
const profile={name:'Arcade Pilot',username:'arcade_pilot',firstName:'Arcade',lastName:'Pilot',coins:0};
const offer={providers:{gemini:true},prices:{gemini:{generate:50,refine:10,major:30,units:1}},
 sourcePilotEnabled:true,publicationEnabled:true,remaining:{gemini:10},attemptsRemaining:6,successesRemaining:3};
const authJS=`export const cloudAuth={
 ready:async()=>({uid:'pilot',name:'Arcade Pilot',email:'pilot@example.test',verified:true,totp:true}),
 api:async(path,body)=>{const response=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;},
 close:async()=>{},reset:async()=>{}
};`;

async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);
  const commands=[],errors=[]; let operation=null,projects=[],coins=0,release=null,delayFirstStudioReads=true,failRecovery=false,dropBuild=false;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/backend-mode.js',route=>route.fulfill({contentType:'application/javascript',body:'window.KiroHosted=true;'}));
  await page.route('**/scroll-firebase.js',route=>route.fulfill({contentType:'application/javascript',body:authJS}));
  await page.route('**/fixture/*',async route=>{
   const key=route.request().url().split('/').at(-1),body=JSON.parse(route.request().postData()||'{}');
   commands.push({key,body});
   if(delayFirstStudioReads&&['mog-recover','mog-list'].includes(key))await delay(1800);
   if(key==='wallet-summary'){
    // An untouched user is at 0 until the server grants the idempotent bonuses.
    await delay(2600);
    if(coins===0)coins=102;
   }
   if(key==='mog-status')assert.ok(coins>=50,'Studio priced the game before welcome coins were initialized');
   if(key==='mog-recover'&&failRecovery){failRecovery=false;return route.fulfill({status:503,json:{error:'Temporary recovery error'}});}
   if(key==='mog-build'){
    if(dropBuild){dropBuild=false;return route.abort('failed');}
    if(!operation||operation.operationId!==body.operationId){
     assert.ok(!operation||operation.status!=='pending');
     coins-=50;
     operation={operationId:body.operationId,status:'pending',projectId:body.operationId,version:1,cost:50,provider:'gemini'};
     await new Promise(resolve=>{release=resolve;});
     operation={...operation,status:'completed'};
     projects=[{id:operation.projectId,title:'Stage Puzzle',version:1}];
    }
    return route.fulfill({json:operation});
   }
   if(key==='mog-version'){
    assert.deepEqual(body,{projectId:operation.projectId,version:1});
    return route.fulfill({json:{html:SOURCE}});
   }
   const value={
    'session-bootstrap':{uid:'pilot',complete:true,profile,catalog:{games:[],nextCursor:null}},
    'home-data':{uid:'pilot',profile,saved:{items:[],nextCursor:null},published:[],creator:'not_applied'},
    'catalog-page':{games:[],nextCursor:null},'my-games':{games:[]},
    'wallet-summary':{coins,dayResetsAt:Date.now()+86400000},
    'mog-recover':{operation},'mog-status':{...offer,coins},'mog-list':{projects},
    'mog-submissions':{submissions:[]},'mog-publications':{games:[]},
    'call-current':{enabled:false},stories:{stories:[]}
   }[key];
   if(!value)throw Error('Unexpected route '+key);
   await route.fulfill({json:value});
  });

  const add=()=>page.locator('#tabs').getByRole('button',{name:'Make your own game',exact:true}).click();
  const home=()=>page.locator('#screen').getByRole('button',{name:'Back',exact:true}).click();
  const button=name=>page.locator('#screen').getByRole('button',{name,exact:true});
  const prompt=page.getByLabel('AI game prompt');
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('heading',{name:'Play something'}).waitFor();
  const started=Date.now();await add();await prompt.waitFor({timeout:900});await prompt.fill(DESIGN);
  assert.ok(Date.now()-started<1600,'cold Studio prompt waited on the delayed network');
  assert.equal(await button('Generate game').isDisabled(),true);
  await prompt.evaluate(node=>{window.testStudioPrompt=node;});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('#screen button')).some(b=>b.textContent==='Generate game'&&!b.disabled));
  assert.equal(await prompt.inputValue(),DESIGN);
  assert.equal(await prompt.evaluate(node=>window.testStudioPrompt===node),true,'hydration replaced typing control');
  assert.equal(commands.some(x=>x.key==='mog-submissions'||x.key==='mog-publications'),false,'unrelated data loaded on entry');

  delayFirstStudioReads=false;
  dropBuild=true;await button('Generate game').click();await button('Retry status').waitFor();
  assert.equal(await prompt.isEnabled(),true);
  assert.equal(await prompt.inputValue(),DESIGN);
  failRecovery=true;
  await button('Retry status').click();
  await page.getByText(/Temporary recovery error/).waitFor();
  assert.equal(await prompt.inputValue(),DESIGN);
  await button('Retry status').click();
  await button('Generate game').click();
  for(let i=0;i<50&&!release;i++)await delay(20);
  assert.equal(typeof release,'function');
  const builds=commands.filter(x=>x.key==='mog-build');
  assert.equal(builds.length,2);
  assert.equal(builds[0].body.operationId,builds[1].body.operationId,'transport retry created a second ID');

  await home();await add();
  await page.getByText('Generation pending',{exact:true}).waitFor();
  assert.equal(await button('Generate game').isDisabled(),true);
  release();
  await page.getByText('Game version saved',{exact:true}).waitFor();
  const version=page.getByLabel('Source version');
  await version.waitFor();
  await button('Inspect generated source').click();
  await page.waitForFunction(expected=>document.querySelector('.source-code')?.textContent===expected,SOURCE);
  assert.equal(coins,52);
  assert.equal(commands.filter(x=>x.key==='wallet-summary').length,1,'Home and Studio should share wallet initialization');
  assert.equal(commands.filter(x=>x.key==='mog-build').length,2);

  await page.reload();await page.getByRole('heading',{name:'Play something'}).waitFor();
  await add();await button('Open generated game').click();
  await page.getByLabel('Source version').waitFor();
  assert.equal(commands.filter(x=>x.key==='wallet-summary').length,1,'Same-day reload must reuse server-day cache');
  assert.deepEqual(errors,[]);
  console.log('PASS: cold/repeat Studio, uninterrupted typing, safe retry ID, pending route return, and saved source after reload');
 } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
