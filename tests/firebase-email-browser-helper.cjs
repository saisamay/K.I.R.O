'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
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
async function signUpThroughScroll(page,label){
 const id=randomUUID().replace(/-/g,'').slice(0,16), email=label+'-'+id+'@example.test';
 const password='TestOnly-'+randomUUID();
 const button=name=>page.getByRole('button',{name,exact:true});
 await page.goto('http://127.0.0.1:5000/scroll.html');
 await button('Sign up').click();
 await page.getByLabel('Email address',{exact:true}).fill(email);
 await page.getByLabel('Password',{exact:true}).fill(password);
 await button('Sign up').click();
 await page.getByRole('heading',{name:'Verify your email'}).waitFor();
 assert.equal(await button('Profile').isVisible(),false);
 await button('I have verified my email').click();
 await page.getByText(/not verified yet/i).waitFor();
 await verifyFromTestInbox(email);
 await button('I have verified my email').click();
 await button('Skip for now').click();
 const username=label+'_'+id;
 await page.getByLabel('Username',{exact:true}).fill(username);
 await page.getByLabel('First name',{exact:true}).fill('Kiro');
 await page.getByLabel('Last name',{exact:true}).fill('Tester');
 await button('Continue').click();
 await page.getByRole('heading',{name:'Play something'}).waitFor();
 return {email,password,username};
}
module.exports={verifyFromTestInbox,signUpThroughScroll};
