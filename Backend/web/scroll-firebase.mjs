import {initializeApp} from '@firebase/app';
import {connectAuthEmulator,createUserWithEmailAndPassword,getAuth,onAuthStateChanged,reload,sendEmailVerification,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,multiFactor,TotpMultiFactorGenerator,getMultiFactorResolver,EmailAuthProvider,reauthenticateWithCredential} from '@firebase/auth';
import {clientConfig,emulator} from './web-config.js';
const auth=getAuth(initializeApp(clientConfig));
if(emulator)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
let resolver=null, enrollment=null;
const pack=x=>x?{uid:x.uid,email:x.email,name:x.displayName,verified:x.emailVerified===true,totp:multiFactor(x).enrolledFactors.some(f=>f.factorId==='totp')}:null;
async function api(path,body={}){
 const current=auth.currentUser;if(!current)throw Error('Sign in first.');
 if(!current.emailVerified)throw Error('Verify your email before using Kiro.');
 const token=await current.getIdToken();
 const r=await fetch('/api/online/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 const result=await r.json();if(auth.currentUser!==current)throw Error('Session changed.');if(!r.ok)throw Error(result.error||'Try again.');return result;
}
export const cloudAuth={
 ready:()=>new Promise((resolve,reject)=>{const unsub=onAuthStateChanged(auth,x=>{unsub();resolve(pack(x))},reject);}),
 async open(mode,email,password,name){
  if(mode==='signup'){
   const {user}=await createUserWithEmailAndPassword(auth,email,password);
   try{await sendEmailVerification(user);return {...pack(user),verificationSent:true}}
   catch{return {...pack(user),verificationSent:false}}
  }
  resolver=null;
  try{return pack((await signInWithEmailAndPassword(auth,email,password)).user)}
  catch(error){if(error.code!=='auth/multi-factor-auth-required')throw error;
   resolver=getMultiFactorResolver(auth,error);
   const factors=resolver.hints.filter(x=>x.factorId==='totp').map(x=>({uid:x.uid,name:x.displayName||'Authenticator'}));
   if(!factors.length){resolver=null;throw Error('This account uses an unsupported second factor. Contact support.')}
   return {challenge:true,factors};
  }
 },
 async checkVerification(){
  const current=auth.currentUser;if(!current)return null;
  await reload(current);
  if(auth.currentUser?.uid!==current.uid)return null;
  if(current.emailVerified)await current.getIdToken(true);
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
  const result=await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(factor,code));resolver=null;return pack(result.user);
 },
 async beginTotp(password){
  const current=auth.currentUser;if(!current?.emailVerified)throw Error('Verify your email first.');
  await reauthenticateWithCredential(current,EmailAuthProvider.credential(current.email,password));
  const secret=await TotpMultiFactorGenerator.generateSecret(await multiFactor(current).getSession());
  if(auth.currentUser!==current)throw Error('Session changed.');
  enrollment={current,secret};return secret.secretKey;
 },
 async finishTotp(code){
  const pending=enrollment;if(!pending||auth.currentUser!==pending.current||!/^\d{6}$/.test(code))throw Error('Enter a valid authenticator code.');
  await multiFactor(pending.current).enroll(TotpMultiFactorGenerator.assertionForEnrollment(pending.secret,code),'Kiro Authenticator');
  enrollment=null;await pending.current.getIdToken(true);return pack(pending.current);
 },
 cancelTotp(){resolver=null;enrollment=null},
 async close(){resolver=null;enrollment=null;await signOut(auth)},api
};
