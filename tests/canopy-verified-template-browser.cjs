'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const html=fs.readFileSync(path.join(__dirname,'../AI-Game-Builder/assets/templates/snakes-ladders.html'),'utf8');
const initial={sessionId:'canopy-one',nextIndex:0,playerPosition:0,computerPosition:0,winner:null,
 finished:false,points:0,nextRollAt:0,gameId:'canopy-climb',versionId:'v1'};
async function run(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:650},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts"></iframe>');
  await page.evaluate(()=>{window.packets=[];window.addEventListener('message',e=>{if(e.source===document.querySelector('iframe').contentWindow)packets.push(e.data);});});
  await page.locator('iframe').evaluate((e,source)=>{e.srcdoc=source;},html);
  const frame=page.frameLocator('iframe');const control=label=>frame.getByRole('button',{name:label,exact:true});
  const post=(type,message)=>page.locator('iframe').evaluate((e,data)=>e.contentWindow.postMessage(data,'*'),{type,...message});
  const packets=()=>page.evaluate(()=>window.packets);
  await control('Roll dice').waitFor();
  // An unrelated sender cannot switch the running practice iframe to verified mode.
  const scriptFrame=page.frames().find(item=>item.parentFrame());
  await scriptFrame.evaluate(challenge=>{
   dispatchEvent(new MessageEvent('message',{source:window,data:{type:'kiro:verified-run-config',challenge}}));
  },initial);
  assert.ok(await control('Restart').isVisible());
  await post('kiro:verified-run-config',{challenge:initial});
  await frame.getByText('Verified run ready. Roll to start.').waitFor();
  assert.equal(await control('Restart').isVisible(),false);
  assert.equal(await control('2 Players').isDisabled(),true);

  await control('Roll dice').tap();
  await page.waitForFunction(()=>packets.length===1);
  assert.deepEqual(await packets(),[{type:'kiro:verified-run-input',index:0}]);
  assert.ok(await control('Rolling…').isDisabled());
  assert.equal(await frame.locator('#pos1').textContent(),'Start','Browser must not roll locally');
  await post('kiro:verified-run-update',{state:{...initial,sessionId:'wrong-session',nextIndex:1,playerPosition:18}});
  assert.ok(await control('Rolling…').isDisabled());
  await post('kiro:verified-run-update',{state:{...initial,nextIndex:1,index:0,playerPosition:18,computerPosition:4,dice:{player:3,computer:4}}});
  await frame.getByText('You rolled 3. Computer rolled 4. Your turn.').waitFor();
  assert.equal(await frame.locator('#pos1').textContent(),'Square 18');

  await control('Roll dice').tap();
  await page.waitForFunction(()=>packets.length===2);
  assert.equal((await packets()).at(-1).index,1);
  // Synthetic authoritative terminal response tests the client bridge. It is
  // not offered to an endpoint or used to fool the backend verifier.
  await post('kiro:verified-run-update',{state:{...initial,nextIndex:2,index:1,playerPosition:100,computerPosition:4,winner:'player',finished:true,points:100,dice:{player:2,computer:null}}});
  await page.waitForFunction(()=>packets.length===3);
  assert.deepEqual((await packets()).at(-1),{type:'kiro:verified-run-finish',proof:{}});
  await post('kiro:verified-run-result',{error:'Connection interrupted.'});
  await control('Retry reward').tap();
  await page.waitForFunction(()=>packets.length===4);
  await post('kiro:verified-run-result',{result:{points:100,reward:1,pendingPoints:0}});
  await frame.getByText('100 verified points saved.').waitFor();
  await frame.getByText('1 Kiro coin added. 0 points carried.').waitFor();
  assert.ok(await control('Finished').isDisabled());
  assert.deepEqual(errors,[]);
  console.log('PASS isolated Canopy verified bridge: one indexed intent, no client dice, authoritative position/win, claim retry, and earned points notice.');
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
