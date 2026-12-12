'use strict';
(function(scope){
 const cooldownMs=45000;
 function mount({titleId,email,initialStatus,delivery,check,resend,change}){
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
  const root=el('section','auth-pane email-verify');
  const title=el('h1','email-verify__title','Verify your email');title.id=titleId;
  root.setAttribute('aria-labelledby',titleId);
  const mark=el('span','email-verify__icon','✉');mark.setAttribute('aria-hidden','true');
  const target=el('p','email-verify__address',email);
  const steps=el('ol','email-verify__steps');
  steps.append(el('li','','Open the Kiro email and tap its verification link.'),el('li','','Come back here and tap “I verified my email”.'));
  const help=el('p','email-verify__help','Can’t find it? Check your spam or junk folder.');
  const feedback=el('p','email-verify__status');feedback.setAttribute('role','status');feedback.setAttribute('aria-atomic','true');
  const primary=el('button','email-verify__primary','I verified my email');
  const secondary=el('button','email-verify__secondary','Resend email');
  const alternative=el('button','email-verify__alternative','Use another email');
  for(const b of [primary,secondary,alternative])b.type='button';
  root.append(mark,title,el('p','email-verify__intro','Confirm that this address belongs to you.'),target,steps,primary,secondary,alternative,help,feedback);
  let sending=Boolean(delivery),busy=false,disposed=false,timer=null,resendAfter=0;
  function say(text,state=''){
   if(disposed)return;
   feedback.textContent=text;
   if(state)feedback.dataset.state=state;else delete feedback.dataset.state;
  }
  function draw(){
   if(disposed)return;
   const secs=Math.max(0,Math.ceil((resendAfter-Date.now())/1000));
   primary.disabled=alternative.disabled=busy;
   secondary.disabled=sending||busy||secs>0;
   primary.setAttribute('aria-busy',String(busy));
   secondary.setAttribute('aria-busy',String(busy));
   secondary.textContent=secs>0?'Resend in '+secs+'s':'Resend email';
   if(timer!==null)clearTimeout(timer);
   if(secs>0)timer=setTimeout(draw,1000);else timer=null;
  }
  function sent(){
   if(disposed)return;
   resendAfter=Date.now()+cooldownMs;
   say('Verification email sent.','success');draw();
  }
  function action(fn){
   return async()=>{
    if(busy||disposed)return;
    busy=true;draw();
    try{await fn()}
    catch(e){
     if(e?.code==='auth/too-many-requests'){
      resendAfter=Date.now()+cooldownMs;
      say('Too many attempts. Wait a little and try again.','error');
     }else say('Couldn’t complete that step. Check your connection and try again.','error');
    }
    finally{busy=false;draw()}
   };
  }
  primary.onclick=action(async()=>{say('Checking verification…','pending');if(await check()===false)say('Not verified yet. Open the link in your inbox first.');});
  secondary.onclick=action(async()=>{if(Date.now()<resendAfter)return;await resend();sent();});
  alternative.onclick=action(change);
  if(delivery){
   say('Sending verification email…','pending');draw();
   delivery.then(ok=>{sending=false;if(ok)sent();else{say('The email couldn’t be sent. Tap “Resend email” to try again.','error');draw()}});
  }
  if(initialStatus===true)sent();
  if(initialStatus===false)say('The email couldn’t be sent. Tap “Resend email” to try again.','error');
  return {element:root,sent,say,dispose(){disposed=true;if(timer!==null)clearTimeout(timer);}};
 }
 scope.KiroEmailVerificationUI={mount};
})(typeof window==='undefined'?globalThis:window);
