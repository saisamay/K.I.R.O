'use strict';
// Read-only deployment check. Do not print credentials, tokens, room lists or response bodies.
const {config,sign}=require('./calls.cjs');
async function main(){
 if(process.env.VERCEL_ENV!=='preview')return;
 const c=config(process.env);if(!c){console.log('KIRO_RTC_CHECK configuration missing or invalid');return;}
 try{
  const response=await fetch(c.url.replace(/^wss:/,'https:')+'/twirp/livekit.RoomService/ListRooms',{method:'POST',headers:{Authorization:'Bearer '+sign(c,'kiro-config-check',{roomList:true},Date.now()),'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000),redirect:'error'});
  console.log('KIRO_RTC_CHECK room service HTTP '+response.status);
 }catch{console.log('KIRO_RTC_CHECK room service connection failed');}
}
main().catch(()=>console.log('KIRO_RTC_CHECK unavailable'));
