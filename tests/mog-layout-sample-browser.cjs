'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const {interpret,defaults}=require('../AI-Game-Builder/assets/config.js');
const {standaloneHtml}=require('../AI-Game-Builder/assets/runner-source.js');
const freshPrompt='Make a fast sunset runner with double jumps and fewer obstacles';
const project='fixture-fresh';
const profile={uid:'pilot',name:'Test Pilot',username:'test_pilot',coins:50};
const mockAuth=`export const cloudAuth={
 ready:async()=>({uid:'pilot',name:'Test Pilot',email:'pilot@example.test',verified:true,totp:true}),
 cancelReads:()=>{},close:async()=>{},
 api:async(key,body)=>{const response=await fetch('/fixture/'+key,{method:'POST',body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
};`;

async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:775},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  const seen=[],errors=[];let built=null,draft=null;
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(()=>{
   window.previewPackets=[];
   window.gameHost={postMessage(msg){const packet=JSON.parse(msg);if(packet.type==='mog:preview')window.previewPackets.push(packet);}};
  });
  await page.route('**/backend-mode.js',r=>r.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
  await page.route('**/scroll-firebase.js',r=>r.fulfill({contentType:'text/javascript',body:mockAuth}));
  await page.route('**/fixture/*',async r=>{
   const key=r.request().url().split('/').at(-1),body=JSON.parse(r.request().postData()||'{}');
   seen.push(key);
   if(key==='mog-build'){
    assert.equal(body.prompt,freshPrompt);
    assert.equal(body.expectedVersion,0);
    draft=await standaloneHtml(interpret(body.prompt,defaults).config);
    built={status:'completed',projectId:project,operationId:body.operationId,version:1,cost:50,model:'offline fixture'};
    return r.fulfill({json:built});
   }
   if(key==='mog-version'){
    assert.equal(body.projectId,project);
    return r.fulfill({json:{html:draft}});
   }
   const data={
    'session-bootstrap':{uid:'pilot',complete:true,profile,catalog:{games:[],nextCursor:null}},
    'home-data':{uid:'pilot',profile,saved:{items:[],nextCursor:null},published:[]},
    'catalog-page':{games:[],nextCursor:null},'my-games':{games:[]},'wallet-summary':{coins:50},
    'call-current':{enabled:false,call:null},'call-history':{calls:[]},'dm-inbox':{items:[],nextCursor:null},
    'mog-recover':{operation:built},'mog-list':{projects:built?[{id:project,title:'Ember Dunes',version:1}]:[]},
    'mog-status':{providers:{gemini:true},prices:{gemini:{generate:50,refine:10,major:25,units:1}},sourcePilotEnabled:true,coins:built?0:50},
   }[key]||{};
   return r.fulfill({json:data});
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.locator('.home-feed').waitFor();
  await page.evaluate(()=>{window.KiroEnableNativeMogPreview(true,1);window.KiroNavigate('mog');});
  const player=page.locator('#game-dialog');
  const appButton=(name)=>page.locator('#screen').getByRole('button',{name,exact:true});
  async function capture(open,description){
   const count=await page.evaluate(()=>window.previewPackets.length);
   await open.tap();
   await player.getByRole('heading',{name:'How to play'}).waitFor();
   await player.getByText(description).waitFor();
   assert.equal(await page.evaluate(()=>window.previewPackets.length),count,'no code can run before the shared Start');
   await player.getByRole('button',{name:'Start',exact:true}).tap();
   await page.waitForFunction(n=>window.previewPackets.length===n,count+1);
   const packet=await page.evaluate(()=>window.previewPackets.at(-1));
   assert.equal(packet.playerVersion,1);
   assert.equal(await player.locator('iframe').count(),0,'no authored HTML inside the Android account WebView');
   await page.evaluate(id=>{window.KiroMogPreviewReturned(id,'opened');window.KiroMogPreviewReturned(id,'closed');},packet.requestId);
   await player.waitFor({state:'hidden'});
   return packet.html;
  }
  const sample=await capture(appButton('Play layout sample · free'),/Free, on-device example/);
  assert.equal(sample,await standaloneHtml(interpret('Make an easy forest runner with double jumps.',defaults).config));
  assert.equal(seen.filter(key=>['mog-build','mog-template-draft','mog-version','mog-submit'].includes(key)).length,0);
  await page.getByLabel('AI game prompt').fill(freshPrompt);
  await appButton('Generate game').tap();
  await page.getByRole('heading',{name:'Saved game · version 1'}).waitFor();
  const newDraft=await capture(appButton('Play isolated preview'),'Private game preview');
  assert.equal(newDraft,draft);
  for(const [source,expected] of [[sample,'Fern Trail'],[newDraft,'Ember Dunes']]){
   const preview=await browser.newPage({viewport:{width:320,height:500},isMobile:true,hasTouch:true});
   await preview.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,iframe{margin:0;border:0;width:100%;height:100%}iframe{display:block}</style><iframe sandbox="allow-scripts"></iframe>');
   await preview.locator('iframe').evaluate((f,html)=>{f.srcdoc=html;},source);
   const frame=preview.frameLocator('iframe');
   await frame.getByRole('heading',{name:expected,exact:true}).waitFor();
   await frame.getByRole('button',{name:'Start',exact:true}).tap();
   await frame.getByText('Running. Jump over the obstacles.').waitFor();
   await frame.getByRole('button',{name:'Jump',exact:true}).tap();
   await frame.getByRole('button',{name:'Pause',exact:true}).tap();
   await frame.getByText('Paused.').waitFor();
   const info=await frame.locator('main').evaluate(el=>({
    height:el.querySelector('canvas').clientHeight,viewport:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
    opaque:location.origin==='null',bridge:typeof window.gameHost
   }));
   assert.ok(info.height>=info.viewport*.7);
   assert.equal(info.overflow,0);assert.equal(info.opaque,true);assert.equal(info.bridge,'undefined');
   await preview.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS no-cost Studio example, new-prompt draft using fixture only, shared Start, native dispatch shape and real sandbox controls');
 }finally{await browser.close();server.close();}
}

run().catch(error=>{console.error(error);process.exitCode=1;});
