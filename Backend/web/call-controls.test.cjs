'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/scroll.js'),'utf8');
function setup(){
 const node={hidden:false,textContent:''},ctx={auth:{hosted:true},nativeNavigation:true,nativeCalls:false,window:{isSecureContext:true,gameHost:{postMessage(){}}},navigator:{mediaDevices:{getUserMedia(){}}},document:{querySelectorAll:()=>[node]}};
 vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('function callUnavailableReason(){'),src.indexOf('const scriptLoads=')),ctx);return {ctx,node};
}
test('old APK cannot call but receives explicit explanation; handshake updates visible status',()=>{const {ctx,node}=setup();ctx.refreshCallAvailability();assert.match(node.textContent,/latest Kiro APK/);assert.equal(node.hidden,false);ctx.window.KiroEnableNativeCalls();assert.equal(node.hidden,true);assert.equal(ctx.callUnavailableReason(),'');});
test('missing media support, insecure contexts and offline mode are explained',()=>{const {ctx}=setup();ctx.window.KiroEnableNativeCalls();ctx.navigator.mediaDevices=undefined;assert.match(ctx.callUnavailableReason(),/WebView/);ctx.window.isSecureContext=false;assert.match(ctx.callUnavailableReason(),/HTTPS/);ctx.auth.hosted=false;assert.match(ctx.callUnavailableReason(),/connected/);});
test('both calling actions are rendered independently of capability',()=>{const thread=src.slice(src.indexOf('function renderDirectThread('),src.indexOf('const list=el(',src.indexOf('function renderDirectThread(')));assert.ok(thread.includes("['Voice call','audio']")&&thread.includes("['Video call','video']"));assert.ok(!thread.includes('if(canCall())'));});
