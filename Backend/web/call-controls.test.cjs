'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/scroll.js'),'utf8');
function setup(){
 const node={hidden:false,textContent:''},ctx={auth:{hosted:true},nativeNavigation:true,nativeCalls:false,window:{isSecureContext:true,gameHost:{postMessage(){}}},navigator:{mediaDevices:{getUserMedia(){}}},document:{querySelectorAll:()=>[node]}};
 vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('function callUnavailableReason(){'),src.indexOf('const callArgs=')),ctx);return {ctx,node};
}
test('old APK cannot call but receives explicit explanation; handshake updates visible status',()=>{const {ctx,node}=setup();ctx.refreshCallAvailability();assert.match(node.textContent,/latest Kiro APK/);assert.equal(node.hidden,false);ctx.window.KiroEnableNativeCalls();assert.equal(node.hidden,true);assert.equal(ctx.callUnavailableReason(),'');});
test('missing media support, insecure contexts and offline mode are explained',()=>{const {ctx}=setup();ctx.window.KiroEnableNativeCalls();ctx.navigator.mediaDevices=undefined;assert.match(ctx.callUnavailableReason(),/WebView/);ctx.window.isSecureContext=false;assert.match(ctx.callUnavailableReason(),/HTTPS/);ctx.auth.hosted=false;assert.match(ctx.callUnavailableReason(),/connected/);});
test('both calling actions are rendered independently of capability',()=>{const thread=src.slice(src.indexOf('function renderDirectThread('),src.indexOf('const list=el(',src.indexOf('function renderDirectThread(')));assert.ok(thread.includes("['Voice call','audio']")&&thread.includes("['Video call','video']"));assert.ok(!thread.includes('if(canCall())'));});

test('denied microphone stops before network work and enables retry',async()=>{
 const note={},session={id:'call',peerUid:'friend',status:'active'};
 const ctx={document:{hidden:false},callSession:session,callSerial:0,callBusy:false,rtcRoom:null,pendingRtcRoom:null,pendingMic:null,mediaConnectedAt:0,
  canCall:()=>true,callPanel:{querySelector:selector=>selector==='.kiro-call-status'?note:{replaceChildren(){}}},
  navigator:{mediaDevices:{getUserMedia:async options=>{assert.equal(options.video,false);throw Object.assign(Error(),{name:'NotAllowedError'});}}},
  showCallPanel(){},sdkForCall(){assert.fail('SDK was loaded with permission denied')},api(){assert.fail('Token was requested with permission denied')}
 };
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('function mediaError('),src.indexOf('function startCallPolling(')),ctx);
 await ctx.joinCall();
 assert.match(note.textContent,/microphone was denied/);
 assert.equal(ctx.callBusy,false);
});

test('join acquires the microphone before requesting credentials and stops capture after connection failure',async()=>{
 const note={},events=[],session={id:'call',peerUid:'friend',status:'active',type:'audio'};
 const microphone={stop(){events.push('stop')}};
 class Room{
  on(){return this;}
  async connect(){events.push('connect');throw Error('network unavailable');}
  async disconnect(){events.push('disconnect');}
 }
 const ctx={document:{hidden:false},callSession:session,callSerial:0,callBusy:false,rtcRoom:null,pendingRtcRoom:null,pendingMic:null,mediaConnectedAt:0,
  canCall:()=>true,callPanel:{querySelector:selector=>selector==='.kiro-call-status'?note:{replaceChildren(){}}},
  navigator:{mediaDevices:{getUserMedia:async()=>{events.push('permission');return {getAudioTracks:()=>[microphone]}}}},
  showCallPanel(){},callArgs:()=>({userId:'friend',callId:'call'}),
  sdkForCall:async()=>{events.push('sdk');return {Room,RoomEvent:{}}},
  api:async()=>{events.push('token');return {url:'wss://test.invalid',token:'fixture'};}
 };
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('function mediaError('),src.indexOf('function startCallPolling(')),ctx);
 await ctx.joinCall();
 assert.deepEqual(events,['permission','sdk','token','connect','disconnect','stop']);
 assert.match(note.textContent,/could not connect/);
 assert.equal(ctx.pendingMic,null);
 assert.equal(ctx.pendingRtcRoom,null);
});
