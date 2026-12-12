'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.disabled=false;this.attrs={};this.dataset={};}
 append(...els){this.children.push(...els)}
 setAttribute(k,v){this.attrs[k]=v}
}
function harness(overrides={}){
 let now=5000;
 const context={document:{createElement:x=>new Element(x)},Date:{now:()=>now},setTimeout:()=>1,clearTimeout:()=>{}};
 vm.runInNewContext(fs.readFileSync('Android-App/app/src/main/assets/email-verification.js','utf8'),context);
 const panel=context.KiroEmailVerificationUI.mount({titleId:'verify-title',email:'owner@example.test',check:async()=>false,resend:async()=>{},change:async()=>{},...overrides});
 const [header,body,actions]=panel.element.children;
 const [,,card,,status]=body.children;
 const [,,email]=card.children;
 const [primary,resend,change]=actions.children;
 const [back]=header.children;
 return {panel,email,primary,resend,change,back,status,advance(ms){now+=ms}};
}
test('keeps unverified accounts on the instructions and uses a visible address',async()=>{
 const t=harness();
 assert.equal(t.panel.element.attrs['aria-labelledby'],'verify-title');
 assert.equal(t.email.textContent,'owner@example.test');
 assert.equal(t.primary.textContent,'I have verified my email');
 await t.primary.onclick();assert.match(t.status.textContent,/not verified yet/i);
});
test('resend cools down after a successful send and prevents click racing',async()=>{
 let sends=0;
 const t=harness({resend:async()=>{sends++}});
 await Promise.all([t.resend.onclick(),t.resend.onclick()]);
 assert.equal(sends,1);assert.equal(t.resend.disabled,true);
 assert.match(t.status.textContent,/email sent/i);
 await t.resend.onclick();assert.equal(sends,1);
 t.advance(46000);await t.resend.onclick();assert.equal(sends,2);
 t.panel.dispose();
});
test('an initial send failure is actionable and another address signs out',async()=>{
 let changes=0;
 const t=harness({initialStatus:false,change:async()=>{changes++}});
 assert.match(t.status.textContent,/resend verification email/i);
 assert.equal(t.resend.disabled,false);
 await t.change.onclick();assert.equal(changes,1);
 await t.back.onclick();assert.equal(changes,2);
});
test('provider throttling is reported without displaying raw Firebase errors',async()=>{
 const t=harness({resend:async()=>{throw Object.assign(Error('internal'),{code:'auth/too-many-requests'})}});
 await t.resend.onclick();assert.match(t.status.textContent,/too many attempts/i);
 assert.doesNotMatch(t.status.textContent,/internal/);
 assert.equal(t.resend.disabled,true);
});
