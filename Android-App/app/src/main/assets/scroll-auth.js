'use strict';
window.KiroAuth=(()=>{
const key='afterglow:accounts:v2',active='afterglow:session:v2';
const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{return {}}};
const encode=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function derive(password,salt){
 if(!crypto.subtle)throw Error('Open the preview from its local server or Android app.');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return encode(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:180000,hash:'SHA-256'},key,256));
}
let bridge=null;
const hosted=Boolean(window.KiroHosted);
async function init(){ if(hosted){return cloud().then(x=>x.ready())} const accounts=read();return Object.values(accounts).find(x=>x.uid===localStorage.getItem(active))||null; }
async function cloud(){if(!bridge)bridge=import('./scroll-firebase.js').then(x=>x.cloudAuth).catch(error=>{bridge=null;throw error});return bridge}
async function open(mode,email,password,name){
 email=email.trim().toLowerCase();name=name?.trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8)throw Error('Enter a valid email and at least 8 characters.');
 if(hosted)return (await cloud()).open(mode,email,password,name);
 const book=read(), row=Object.hasOwn(book,email)?book[email]:null;
 if(mode==='signup'){
  if(row)throw Error('This preview account already exists.');
  if(!name||name.length<2)throw Error('Enter a display name.');
  const salt=encode(crypto.getRandomValues(new Uint8Array(20)));
  const newRow={uid:crypto.randomUUID(),email,name,salt,digest:await derive(password,salt)};
  const latest=read();if(Object.hasOwn(latest,email))throw Error('This preview account already exists.');
  latest[email]=newRow;localStorage.setItem(key,JSON.stringify(latest));localStorage.setItem(active,newRow.uid);
  return {uid:newRow.uid,email,name};
 }
 if(!row||(await derive(password,row.salt))!==row.digest)throw Error('Email or password is incorrect.');
 localStorage.setItem(active,row.uid);return {uid:row.uid,name:row.name,email:row.email};
}
async function close(){if(hosted)return (await cloud()).close();localStorage.removeItem(active);}
return {init,open,close,hosted,cancelReads:()=>bridge?.then(x=>x.cancelReads?.()),resolveTotp:async(...args)=>(await cloud()).resolveTotp(...args),beginTotp:async(...args)=>(await cloud()).beginTotp(...args),finishTotp:async(...args)=>(await cloud()).finishTotp(...args),cancelTotp:async()=>(await cloud()).cancelTotp(),checkVerification:async()=>(await cloud()).checkVerification(),resendVerification:async()=>(await cloud()).resendVerification(),reset:async email=>(await cloud()).reset(email),api:async(path,body)=>(await cloud()).api(path,body)};
})();
