'use strict';
const assert=require('node:assert/strict');
async function verifyFromTestInbox(email){
 const emulator='http://127.0.0.1:9099';
 for(let attempt=0;attempt<25;attempt++){
  const res=await fetch(emulator+'/emulator/v1/projects/demo-kiro/oobCodes');
  assert.ok(res.ok,'Could not read emulator mailbox');
  const code=(await res.json()).oobCodes.find(x=>x.email===email&&x.requestType==='VERIFY_EMAIL');
  if(code){
   const apply=await fetch(emulator+'/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({oobCode:code.oobCode})
   });
   assert.ok(apply.ok,'Emulator rejected its verification code');
   return;
  }
  await new Promise(r=>setTimeout(r,100));
 }
 throw Error('Verification code did not reach emulator mailbox');
}
module.exports={verifyFromTestInbox};
