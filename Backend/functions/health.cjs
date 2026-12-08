'use strict';
const {diagnostic}=require('./diagnostics.cjs');
function createReadiness(probe,{clock=Date.now,timeoutMs=1500,healthyMs=20000,unhealthyMs=5000}={}){
 let checked,validUntil=0,pending,rawInFlight=false;
 return function ready(){
  if(clock()<validUntil)return Promise.resolve(checked);
  if(pending)return pending;
  if(rawInFlight)return Promise.resolve(false);
  rawInFlight=true;
  const raw=Promise.resolve().then(probe).then(()=>true,error=>{diagnostic('firestore_readiness',error);return false}).finally(()=>{rawInFlight=false;});
  let timer;
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);});
  pending=Promise.race([raw,timeout]).then(ok=>{
   clearTimeout(timer);checked=ok;validUntil=clock()+(ok?healthyMs:unhealthyMs);return ok;
  }).finally(()=>{pending=undefined;});return pending;
 };
}
module.exports={createReadiness};
