'use strict';

// Run against a disposable Android emulator with the staging debug APK installed.
// The messages travel through the trusted WebView's real bridge to Android AudioManager.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');

const device=process.env.KIRO_ANDROID_DEVICE;
const staging=process.env.KIRO_ANDROID_STAGING_ORIGIN;
assert.match(device||'',/^emulator-\d+$/,'Set KIRO_ANDROID_DEVICE to a disposable emulator');
assert.match(staging||'',/^https:\/\/[a-z0-9-]+\.vercel\.app$/,'Set the staging preview origin');
const adb=(...args)=>execFileSync(process.env.ADB||'adb',['-s',device,...args],{encoding:'utf8',timeout:15000}).trim();

async function until(read,predicate){
 const limit=Date.now()+12000;
 let result;
 while(Date.now()<limit){
  result=await read();
  if(predicate(result))return result;
  await delay(250);
 }
 throw Error('Expected state was not observed: '+JSON.stringify(result));
}
function nativeAudio(){
 const lines=adb('shell','dumpsys','audio').split('\n');
 const field=label=>lines.find(line=>line.trim().startsWith(label))?.trim().slice(label.length).trim();
 const parse=value=>value==='null'?null:value?.match(/\btype:([a-z_]+)/i)?.[1];
 return {
  mode:field('- Actual mode ='),
  preferred:parse(field('Applied Preferred communication device:')),
  active:parse(field('Active communication device:'))
 };
}
async function devtools(url){
 const socket=new WebSocket(url);
 await new Promise((resolve,reject)=>{
  socket.addEventListener('open',resolve,{once:true});
  socket.addEventListener('error',()=>reject(Error('Emulator WebView debugger unavailable')),{once:true});
 });
 const requests=new Map();
 let id=0;
 socket.addEventListener('message',event=>{
  const payload=JSON.parse(event.data),pending=requests.get(payload.id);
  if(!pending)return;
  requests.delete(payload.id);
  if(payload.error)pending.reject(Error(payload.error.message));
  else pending.resolve(payload.result);
 });
 const send=(method,params)=>new Promise((resolve,reject)=>{
  const next=++id;
  requests.set(next,{resolve,reject});
  socket.send(JSON.stringify({id:next,method,params}));
 });
 async function evaluate(expression){
  const output=await send('Runtime.evaluate',{expression,returnByValue:true});
  if(output.exceptionDetails)throw Error(output.exceptionDetails.text);
  return output.result.value;
 }
 return {evaluate,close:()=>socket.close()};
}
async function run(){
 const pid=adb('shell','pidof','com.afterglow.arcade');
 assert.match(pid,/^\d+$/,'Launch Kiro on the emulator before running this test');
 const port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid);
 let client;
 try{
  const page=await until(async()=>{
   const r=await fetch('http://127.0.0.1:'+port+'/json/list').catch(()=>null);
   if(!r?.ok)return null;
   return (await r.json()).find(entry=>entry.url===staging+'/scroll.html')??null;
  },Boolean);
  client=await devtools(page.webSocketDebuggerUrl);
  await until(()=>client.evaluate("document.readyState==='complete'&&typeof window.gameHost?.postMessage==='function'&&typeof window.KiroNativeAudioRouteChanged==='function'"),Boolean);
  await client.evaluate(`(()=>{
   const original=window.KiroNativeAudioRouteChanged;
   window.__kiroRouteQa=[];
   window.KiroNativeAudioRouteChanged=value=>{window.__kiroRouteQa.push(value);original(value);};
  })()`);
  const event=(type,values)=>client.evaluate('window.gameHost.postMessage('+JSON.stringify(JSON.stringify({type,...values}))+')');
  const before=nativeAudio();
  try{
   await event('call:audio-session',{active:true});
   await until(nativeAudio,s=>s.mode==='MODE_IN_COMMUNICATION');
   await event('call:audio-route',{speaker:true});
   const speaker=await until(nativeAudio,s=>s.preferred==='speaker'&&s.active==='speaker');
   await until(()=>client.evaluate('window.__kiroRouteQa.at(-1)'),value=>value===true);
   await event('call:audio-route',{speaker:false});
   const normal=await until(nativeAudio,s=>s.preferred==='earpiece'||s.preferred===null);
   await until(()=>client.evaluate('window.__kiroRouteQa.at(-1)'),value=>value===false);
   console.log('PASS: speaker selected, '+(normal.preferred==='earpiece'?'earpiece selected':'speaker override released to emulator default'));
   console.log(JSON.stringify({before,speaker,normal}));
  }finally{
   await event('call:audio-session',{active:false});
   const restored=await until(nativeAudio,s=>s.mode===before.mode&&s.preferred===before.preferred);
   console.log('PASS: Android restored pre-call mode and route preference',JSON.stringify(restored));
  }
 }finally{
  client?.close();
  adb('forward','--remove','tcp:'+port);
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
