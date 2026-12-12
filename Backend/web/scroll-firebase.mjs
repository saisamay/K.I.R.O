import {initializeApp} from '@firebase/app';
import {connectAuthEmulator,createUserWithEmailAndPassword,getAuth,onAuthStateChanged,reload,sendEmailVerification,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,multiFactor,TotpMultiFactorGenerator,getMultiFactorResolver,EmailAuthProvider,reauthenticateWithCredential} from '@firebase/auth';
import {clientConfig,emulator} from './web-config.js';
const auth=getAuth(initializeApp(clientConfig));
if(emulator)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
let resolver=null, enrollment=null, operationEpoch=0;
const clearPending=()=>{operationEpoch++;resolver=null;enrollment=null};
const pack=x=>x?{uid:x.uid,email:x.email,name:x.displayName,verified:x.emailVerified===true,totp:multiFactor(x).enrolledFactors.some(f=>f.factorId==='totp')}:null;
// Firebase owns token persistence. These maps contain only unresolved operations.
const reads=new Set(['game-drafts','session-bootstrap','onboarding-status','home-data','catalog-page','catalog-detail','catalog-by-ids','my-games','profile-overview','profile-follow-page','follow-page','follow-status','account-page','me','published','creator-status','search-username','dm-inbox','dm-list','call-current','call-history','chat-list','meeting-list','stories','mog-list','mog-version','mog-publications','mog-submissions','mog-review-list']);
const inFlight=new Map(),controllers=new Set(),tokens=new WeakMap();
let restoring=null,opening=false;
function getToken(user,force=false){
 let pending=tokens.get(user);
 if(!pending){pending=new Map();tokens.set(user,pending)}
 const key=force?'refresh':'current';
 if(!pending.has(key))pending.set(key,user.getIdToken(force).finally(()=>pending.delete(key)));
 return pending.get(key);
}
function cancelReads(){
 for(const controller of controllers)controller.abort();
 controllers.clear();inFlight.clear();
}
function sessionLost(){window.dispatchEvent(new Event('kiro-session-lost'))}
let lastUid;
onAuthStateChanged(auth,user=>{
 const uid=user?.uid||null;
 if(lastUid!==undefined&&lastUid!==uid){
  cancelReads();
  if(lastUid)sessionLost();
  if(uid)window.dispatchEvent(new Event('kiro-session-changed'));
 }
 lastUid=uid;
});
async function request(user,path,body,read){
 const controller=new AbortController();
 if(read)controllers.add(controller);
 const timeoutMs=path==='mog-build'?60000:15000;
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
  controller.abort();reject(Error('Request timed out. Check your connection and try again.'));
 },timeoutMs)});
 async function send(){
  let refreshed=false,force=false;
  for(let attempt=0;;attempt++){
   const token=await getToken(user,force);force=false;
   if(auth.currentUser!==user||controller.signal.aborted)throw Error('Session changed.');
   const response=await fetch('/api/online/'+path,{method:'POST',signal:controller.signal,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
   if(auth.currentUser!==user)throw Error('Session changed.');
   if(read&&response.status===401&&!refreshed&&response.headers.get('X-Kiro-Auth')==='expired'){refreshed=true;force=true;continue}
   if(response.status===401){await signOut(auth);throw Error('Your session expired. Please sign in again.')}
   if(read&&attempt===0&&[502,503,504].includes(response.status)){await new Promise(resolve=>setTimeout(resolve,250));continue}
   const result=await response.json();
   if(auth.currentUser!==user)throw Error('Session changed.');
   if(!response.ok)throw Object.assign(Error(result.error||'Try again.'),{status:response.status});
   return result;
  }
 }
 try{return await Promise.race([send(),deadline])}
 finally{clearTimeout(timer);controllers.delete(controller)}
}
function api(path,body={}){
 const user=auth.currentUser;
 if(!user?.emailVerified)return Promise.reject(Error(user?'Verify your email before using Kiro.':'Sign in first.'));
 const read=reads.has(path);
 if(!read)return request(user,path,body,false);
 const key=JSON.stringify([user.uid,path,Object.entries(body).sort(([a],[b])=>a.localeCompare(b))]);
 if(!inFlight.has(key)){
  const task=request(user,path,body,true).finally(()=>{if(inFlight.get(key)===task)inFlight.delete(key)});
  inFlight.set(key,task);
 }
 return inFlight.get(key);
}
export const cloudAuth={
 cancelReads,
 ready(){
  if(!restoring)restoring=auth.authStateReady().then(()=>pack(auth.currentUser)).finally(()=>{restoring=null});
  return restoring;
 }, async open(mode,email,password,name){
  if(opening)throw Error('Sign-in already in progress.');
  opening=true;try{
  if(mode==='signup'){
   const {user}=await createUserWithEmailAndPassword(auth,email,password);
   const verificationDelivery=sendEmailVerification(user).then(()=>true,()=>false);
   return {...pack(user),verificationDelivery};
  }
  clearPending();const epoch=operationEpoch;
  try{const result=await signInWithEmailAndPassword(auth,email,password);if(epoch!==operationEpoch)throw Error('Session changed.');return pack(result.user)}
  catch(error){if(error.code!=='auth/multi-factor-auth-required')throw error;
   if(epoch!==operationEpoch)throw Error('Session changed.');
   resolver=getMultiFactorResolver(auth,error);
   const factors=resolver.hints.filter(x=>x.factorId==='totp').map(x=>({uid:x.uid,name:x.displayName||'Authenticator'}));
   if(!factors.length){resolver=null;throw Error('This account uses an unsupported second factor. Contact support.')}
   return {challenge:true,factors};
  }
  }finally{opening=false}
 },
 async checkVerification(){
  const current=auth.currentUser;if(!current)return null;
  await reload(current);
  if(auth.currentUser?.uid!==current.uid)return null;
  if(current.emailVerified)await getToken(current,true);
  return pack(current);
 },
 async resendVerification(){
  const current=auth.currentUser;if(!current)throw Error('Sign in first.');
  await sendEmailVerification(current);
 },
 async reset(email){
  try{await sendPasswordResetEmail(auth,email.trim())}
  catch(error){if(error.code!=='auth/user-not-found')throw error}
 },
 async resolveTotp(factor,code){
  if(!resolver||!resolver.hints.some(x=>x.uid===factor&&x.factorId==='totp')||!/^\d{6}$/.test(code))throw Error('Enter a valid authenticator code.');
  const epoch=operationEpoch;
  const result=await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(factor,code));if(epoch!==operationEpoch)throw Error('Session changed.');resolver=null;return pack(result.user);
 },
 async beginTotp(password){
  const epoch=operationEpoch,current=auth.currentUser;if(!current?.emailVerified)throw Error('Verify your email first.');
  await reauthenticateWithCredential(current,EmailAuthProvider.credential(current.email,password));
  const secret=await TotpMultiFactorGenerator.generateSecret(await multiFactor(current).getSession());
  if(auth.currentUser!==current||epoch!==operationEpoch)throw Error('Session changed.');
  enrollment={current,secret};return {key:secret.secretKey,uri:secret.generateQrCodeUrl(current.email,'Kiro'),deadline:secret.enrollmentCompletionDeadline,interval:secret.codeIntervalSeconds};
 },
 async finishTotp(code){
  const pending=enrollment;if(!pending||auth.currentUser!==pending.current||!/^\d{6}$/.test(code))throw Error('Enter a valid authenticator code.');
  if(Date.parse(pending.secret.enrollmentCompletionDeadline)<=Date.now()){enrollment=null;throw Error('Setup expired. Start again to generate a new QR code.')}
  try{await multiFactor(pending.current).enroll(TotpMultiFactorGenerator.assertionForEnrollment(pending.secret,code),'Kiro Authenticator')}
  catch(e){const c=String(e.code||'');const messages={'auth/invalid-verification-code':'Code rejected. Check automatic time, the new Kiro entry, and try a fresh code.','auth/code-expired':'Code expired. Start setup again if needed.','auth/session-expired':'Setup expired. Start again.','auth/invalid-multi-factor-session':'Setup session invalid or expired. Start again.','auth/requires-recent-login':'Please start setup again and confirm your password.','auth/operation-not-allowed':'TOTP enrollment is not allowed by Firebase configuration.','auth/network-request-failed':'Network error. Check your connection.'};throw Error((messages[c]||'Firebase could not enroll the authenticator.')+( /^auth\/[a-z-]+$/.test(c)?' ('+c+')':''))}

  enrollment=null;await getToken(pending.current,true);return pack(pending.current);
 },
 cancelTotp(){clearPending()},
 async close(){clearPending();cancelReads();await signOut(auth)},api
};
