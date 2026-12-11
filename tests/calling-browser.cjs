'use strict';

// Runs two real Chromium WebRTC endpoints against a local LiveKit dev server.
// The Firebase account/API transport is supplied by the existing memory-store fixture.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
const {setup}=require('./fixtures/direct-chat.cjs');
require('../Games/assets/catalog-v2.js');

const localRtc=process.env.KIRO_TEST_LIVEKIT_URL||'http://127.0.0.1:7880';
const sdkFile=process.env.KIRO_TEST_LIVEKIT_SDK||path.join(__dirname,'../Backend/public/livekit-client.umd.js');
const screenshots=process.env.KIRO_CALL_SCREENSHOTS;
const games=globalThis.ARC_GAMES_V2.map(game=>({
 ...game,source:'builtin',runtimeEntry:'bundled-v2:'+game.id,ownerUid:'official',
 creatorUsername:'kiro',publishedAt:1,activeVersionId:'1'
}));
const users={alice:{name:'Alice',username:'alice',uid:'alice'},bob:{name:'Bob',username:'bob',uid:'bob'}};
let offset=0;
const store=setup({
 clock:()=>Date.now()+offset,
 env:{LIVEKIT_URL:'wss://fixture.livekit.cloud',LIVEKIT_API_KEY:'devkey',LIVEKIT_API_SECRET:'secret'},
 fetcher:(url,options)=>fetch(localRtc+new URL(url).pathname,options)
});
const requests=[];
const rtcSocket=localRtc.replace(/^http/,'ws');
function save(page,name){
 return screenshots&&page.screenshot({path:path.join(screenshots,name+'.png'),animations:'disabled'});
}
function serveCallingDocument(){
 const staticHandler=server.listeners('request')[0];
 const source=path.join(__dirname,'../Android-App/app/src/main/assets/scroll.html');
 const html=fs.readFileSync(source,'utf8').replace('wss://*.livekit.cloud',rtcSocket+' '+localRtc+' wss://*.livekit.cloud');
 server.removeListener('request',staticHandler);
 server.on('request',(req,res)=>{
  if(req.url.split('?')[0]!=='/scroll.html')return staticHandler(req,res);
  // Deliver the document over real loopback HTTP so Chromium classifies its address space correctly.
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
 });
}
async function fixture(page,uid){ const user=users[uid];
 await page.addInitScript(()=>{
  window.fixtureCaptures=[];
  window.fixtureRtc=[];
  window.fixtureDenials=0;
  const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async constraints=>{
   if(constraints.audio&&window.fixtureDenials-->0)throw new DOMException('Fixture microphone denial','NotAllowedError');
   const stream=await get(constraints);
   window.fixtureCaptures.push(...stream.getTracks());
   return stream;
  };
  const RTCPeer=window.RTCPeerConnection;
  window.RTCPeerConnection=class TestConnection extends RTCPeer{
   constructor(...args){super(...args);window.fixtureRtc.push(this);}
  };
 });
 await page.route('**/backend-mode.js',route=>route.fulfill({contentType:'application/javascript',body:'window.KiroHosted=true;'}));
 await page.route('**/livekit-client.umd.js',route=>route.fulfill({contentType:'application/javascript',path:sdkFile}));
 await page.route('**/scroll-firebase.js',route=>route.fulfill({
  contentType:'application/javascript',body:`export const cloudAuth={
   ready:async()=>({... ${JSON.stringify(user)},email:'qa@example.test',verified:true,totp:true}),
   api:async(path,body)=>{const response=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw Error(data.error);return data;}
  };`
 }));
 await page.route('**/fixture/*',async route=>{
  const method=route.request().url().split('/').at(-1),body=JSON.parse(route.request().postData()||'{}');
  requests.push({uid,method});
  try{
   let result;
   switch(method){
    case 'session-bootstrap':result={uid,complete:true,profile:user,catalog:{games,nextCursor:null}};break;
    case 'home-data':result={uid,profile:user,saved:{items:[],nextCursor:null},published:[]};break;
    case 'wallet-summary':result={coins:0};break;
    case 'catalog-page':result={games:body.ownerUid?[]:games,nextCursor:null};break;
    case 'profile-overview':result={profile:users[body.userId],avatar:null};break;
    case 'dm-inbox':result=await store.dm.inbox(uid,body.cursor);break;
    case 'dm-list':result=await store.dm.list(uid,body);break;
    case 'dm-read':result=await store.dm.read(uid,body);break;
    case 'dm-send':result=await store.dm.send(uid,body);break;
    case 'call-start':result=await store.calls.start(uid,body);break;
    case 'call-current':result=await store.calls.current(uid);break;
    case 'call-answer':result=await store.calls.answer(uid,body);break;
    case 'call-end':result=await store.calls.end(uid,body);break;
    case 'call-history':result=await store.calls.history(uid,body.userId);break;
    case 'call-media-ready':result=await store.calls.mediaReady(uid,body);break;
    case 'call-token':result={...await store.calls.token(uid,body),url:rtcSocket};break;
    default:throw Error('Unexpected test endpoint '+method);
   }
   await route.fulfill({json:result});
  }catch(error){await route.fulfill({status:error.status||500,json:{error:error.message}});}
 });
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const callPanel=page=>page.locator('.kiro-call');
const phase=(page,name,timeout=16000)=>page.locator('.kiro-call[data-phase="'+name+'"]').waitFor({timeout});
async function openChat(page,name){
 await page.locator('#tabs [data-route="home"]').click();
 await page.locator('#inbox').click();
 if(!await button(page,'Back to chats').isVisible())await page.locator('.dm-rows .dm-row').filter({hasText:name}).click();
}
async function accept(page){await callPanel(page).getByRole('button',{name:'Accept',exact:true}).filter({visible:true}).click();}
async function audioPackets(page){
 await page.waitForFunction(async()=>{
  for(const connection of window.fixtureRtc){
   const stats=await connection.getStats();
   if([...stats.values()].some(x=>x.type==='inbound-rtp'&&x.kind==='audio'&&x.packetsReceived>10&&x.totalSamplesReceived>480))return true;
  }
  return false;
 });
}
async function run(){
 if(screenshots)fs.mkdirSync(screenshots,{recursive:true});
 assert.ok(fs.existsSync(sdkFile),'Package the pinned LiveKit SDK with Backend/web/prepare-rtc.sh');
 serveCallingDocument();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const host='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 try{
  const [a,b]=await Promise.all([browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})]);
  const errors=[];
  for(const page of [a,b]){
   page.on('pageerror',e=>errors.push(e.message));
   if(process.env.KIRO_CALL_DEBUG)page.on('console',event=>{
    if(['error','warning'].includes(event.type()))console.log(event.text().replace(/([?&](?:access_token|join_request)=)[^&'\s]+/gi,'$1[redacted]').slice(0,360));
   });
  }
  await Promise.all([fixture(a,'alice'),fixture(b,'bob')]);
  await Promise.all([a.goto(host+'/scroll.html'),b.goto(host+'/scroll.html')]);
  await Promise.all([openChat(a,'Bob'),openChat(b,'Alice')]);
  await button(a,'Voice call').click();
  await phase(a,'contacting');
  await save(a,'contacting');
  await phase(b,'incoming');
  await save(b,'incoming');
  for(const width of [320,360,390,412,480]){
   await b.setViewportSize({width,height:width===320?420:720});
   const box=await callPanel(b).boundingBox(),acceptButton=await button(b,'Accept').filter({visible:true}).boundingBox();
   assert.ok(box.width<=width&&acceptButton.height>=48);
   assert.ok(acceptButton.x>=0&&acceptButton.x+acceptButton.width<=width);
   assert.equal(await b.locator('#shell').evaluate(node=>node.inert),true);
  }
  await b.setViewportSize({width:390,height:844});
  await phase(a,'ringing');
  await save(a,'ringing');
  assert.equal(requests.filter(r=>r.method==='call-token').length,0);
  await b.evaluate(()=>{window.fixtureDenials=1;});
  await accept(b);
  await phase(b,'failed');
  assert.match(await callPanel(b).locator('.call-detail').textContent(),/microphone was denied/);
  assert.equal(requests.filter(r=>r.uid==='bob'&&r.method==='call-token').length,0);
  await save(b,'permission-denied');
  await button(b,'Retry').click();
  try{await Promise.all([phase(a,'connected'),phase(b,'connected')]);}
  catch(error){
   console.log(await Promise.all([a,b].map(page=>callPanel(page).evaluate(node=>({
    phase:node.dataset.phase,stage:node.dataset.mediaStage,status:node.querySelector('.call-status').textContent,
    detail:node.querySelector('.call-detail').textContent,
    visibility:document.visibilityState,connections:window.fixtureRtc.map(pc=>[pc.connectionState,pc.iceConnectionState])
   })))));
   console.log(requests.filter(r=>['call-start','call-answer','call-token'].includes(r.method)));
   throw error;
  }
  await Promise.all([audioPackets(a),audioPackets(b)]);
  assert.equal(await a.getByText('Join call',{exact:true}).count(),0);
  await save(a,'connected-voice');
  await button(a,'Mute').filter({visible:true}).click();
  await button(a,'Unmute').filter({visible:true}).waitFor();
  await button(a,'Unmute').filter({visible:true}).click();
  await button(a,'Minimize').click();
  assert.equal(await a.locator('#shell').evaluate(node=>node.inert),false);
  await a.getByLabel('Message',{exact:true}).fill('Calling from the arcade');
  await button(a,'Send message').click();
  await a.getByText('Calling from the arcade',{exact:true}).waitFor();
  await save(a,'minimized');
  await a.evaluate(()=>window.KiroNavigate('discover'));
  const tile=a.locator('.kiro-discover .tile').first();
  await tile.waitFor();
  assert.equal(await tile.evaluate(node=>!!node.closest('[inert]')),false);
  await tile.evaluate(node=>node.click());
  await a.locator('.kc-controls').getByRole('button',{name:'Start',exact:true}).click();
  const board=a.locator('.kc-stage > :not(.kc-loading):not(.kc-intro)').first();
  await board.waitFor();
  const handle=await board.elementHandle();
  await button(a,'Expand').click();
  await button(a,'Minimize').click();
  assert.ok(await handle.evaluate(node=>node.isConnected));
  await save(a,'minimized-game');
  await button(a,'Close game').click();
  await button(a,'Expand').click();
  await button(a,'End').filter({visible:true}).click();
  await Promise.all([phase(a,'ended'),phase(b,'ended')]);
  await save(a,'ended');
  await Promise.all([a,b].map(page=>page.waitForFunction(()=>window.fixtureCaptures.every(track=>track.readyState==='ended'))));
  await button(a,'Close').click();await button(b,'Close').click();
  await openChat(a,'Bob');
  await button(a,'Video call').click();
  await phase(b,'incoming');
  await accept(b);
  await Promise.all([phase(a,'connected'),phase(b,'connected')]);
  assert.equal(await a.locator('.call-local-track').count(),0);
  await Promise.all([button(a,'Camera on').click(),button(b,'Camera on').click()]);
  await Promise.all([a,b].map(page=>page.waitForFunction(()=>{
   const remote=document.querySelector('video.call-remote-track');
   const local=document.querySelector('video.call-local-track');
   if(![remote,local].every(video=>video?.videoWidth>0&&video.getVideoPlaybackQuality().totalVideoFrames>2))return false;
   const preview=local.getBoundingClientRect();
   return document.elementFromPoint(preview.x+preview.width/2,preview.y+preview.height/2)===local;
  })));
  await save(a,'connected-video');
  await button(a,'Camera off').click();
  await b.waitForFunction(()=>!document.querySelector('video.call-remote-track:not(.call-track-muted)'));
  await button(b,'End').filter({visible:true}).click();
  await Promise.all([phase(a,'ended'),phase(b,'ended')]);
  await callPanel(b).getByRole('button',{name:'Close',exact:true}).click();
  await callPanel(a).getByRole('button',{name:'Call again',exact:true}).click();
  await phase(b,'incoming');
  await button(b,'Decline').filter({visible:true}).click();
  await phase(a,'declined');
  await save(a,'declined');
  await button(a,'Close').click();
  await button(a,'Voice call').click();
  await phase(b,'incoming');
  offset=46000;
  await phase(a,'unanswered');
  await phase(b,'missed');
  assert.equal((await store.dm.inbox('bob')).items[0].unread,true);
  await save(a,'unanswered');
  await save(b,'missed');
  await button(b,'Close').click();
  await b.getByText('Missed audio call',{exact:true}).waitFor({timeout:12000});
  await save(b,'conversation-history');
  await button(b,'Back to chats').click();
  await b.locator('.dm-missed-call').getByText(/Missed audio call/).waitFor();
  await b.locator('.dm-callback-row').getByRole('button',{name:'Call',exact:true}).waitFor();
  await save(b,'missed-inbox');
  assert.deepEqual(errors,[]);
  console.log('PASS: two Chromium clients exchanged LiveKit audio packets and decoded video frames; permission denial/retry, mute, camera off, media teardown, call history, call-back, and five viewport widths.');
 }finally{await browser.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
