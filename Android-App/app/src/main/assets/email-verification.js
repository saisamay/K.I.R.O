'use strict';
(function(scope){
 const cooldownMs=45000;
 function mount({titleId,email,initialStatus,delivery,check,resend,change}){
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
  const root=el('section','auth-pane email-verify figma-auth-step');
  const title=el('h1','figma-step-title','Verify your email');title.id=titleId;
  root.setAttribute('aria-labelledby',titleId);
  const header=el('header','figma-step-header'),back=el('button','figma-step-back');
  back.type='button';back.setAttribute('aria-label','Go back');header.append(back,title);
  const body=el('div','figma-step-body'),actions=el('div','figma-step-actions');
  const intro=el('p','figma-step-description',initialStatus===true?'We sent a verification link to your email address.':'Confirm that this address belongs to you.');
  const card=el('div','figma-verification-card'),target=el('p','email-verify__address',email);
  card.append(el('h3','','Verification pending'),el('p','','Open the email and tap the verification link.'),target);
  const help=el('p','figma-step-note','Return here after verifying. Your account remains protected until verification succeeds.');
  const feedback=el('p','email-verify__status');feedback.setAttribute('role','status');feedback.setAttribute('aria-atomic','true');
  const primary=el('button','email-verify__primary','I have verified my email');
  const secondary=el('button','email-verify__secondary','Resend verification email');
  const alternative=el('button','email-verify__alternative','Sign out / change account');
  for(const b of [primary,secondary,alternative])b.type='button';
  body.append(el('h2','email-verify__title figma-step-heading','Check your inbox'),intro,card,help,feedback);
  actions.append(primary,secondary,alternative);root.append(header,body,actions);
  let sending=Boolean(delivery),busy=false,disposed=false,timer=null,resendAfter=0;
  function say(text,state=''){
   if(disposed)return;
   feedback.textContent=text;
   if(state)feedback.dataset.state=state;else delete feedback.dataset.state;
  }
  function draw(){
   if(disposed)return;
   const secs=Math.max(0,Math.ceil((resendAfter-Date.now())/1000));
   primary.disabled=alternative.disabled=back.disabled=busy;
   secondary.disabled=sending||busy||secs>0;
   primary.setAttribute('aria-busy',String(busy));
   secondary.setAttribute('aria-busy',String(busy));
   secondary.textContent=secs>0?'Resend in '+secs+'s':'Resend verification email';
   if(timer!==null)clearTimeout(timer);
   if(secs>0)timer=setTimeout(draw,1000);else timer=null;
  }
  function sent(){
   if(disposed)return;
   resendAfter=Date.now()+cooldownMs;
   intro.textContent='We sent a verification link to your email address.';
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
  alternative.onclick=back.onclick=action(change);
  if(delivery){
   say('Sending verification email…','pending');draw();
   delivery.then(ok=>{sending=false;if(ok)sent();else{say('The email couldn’t be sent. Tap “Resend verification email” to try again.','error');draw()}});
  }
  if(initialStatus===true)sent();
  if(initialStatus===false)say('The email couldn’t be sent. Tap “Resend verification email” to try again.','error');
  return {element:root,sent,say,dispose(){disposed=true;if(timer!==null)clearTimeout(timer);}};
 }
 scope.KiroEmailVerificationUI={mount};
})(typeof window==='undefined'?globalThis:window);
