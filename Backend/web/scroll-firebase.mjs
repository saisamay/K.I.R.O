import {initializeApp} from '@firebase/app';
import {connectAuthEmulator,createUserWithEmailAndPassword,getAuth,onAuthStateChanged,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,updateProfile} from '@firebase/auth';
import {clientConfig,emulator} from './web-config.js';
const auth=getAuth(initializeApp(clientConfig));
if(emulator)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
const pack=x=>x?{uid:x.uid,email:x.email,name:x.displayName}:null;
async function api(path,body={}){
 const token=await auth.currentUser?.getIdToken();if(!token)throw Error('Sign in first.');
 const r=await fetch('/api/online/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 const result=await r.json();if(!r.ok)throw Error(result.error||'Try again.');return result;
}
export const cloudAuth={
 ready:()=>new Promise((resolve,reject)=>{const unsub=onAuthStateChanged(auth,x=>{unsub();resolve(pack(x))},reject);}),
 async open(mode,email,password,name){
  if(mode==='signup'){
   if(!name||name.length<2)throw Error('Enter a display name.');
   const {user}=await createUserWithEmailAndPassword(auth,email,password);
   await updateProfile(user,{displayName:name});await api('profile',{name});
   return pack(user);
  }
  return pack((await signInWithEmailAndPassword(auth,email,password)).user);
 },
 async reset(email){
  try{await sendPasswordResetEmail(auth,email.trim())}
  catch(error){if(error.code!=='auth/user-not-found')throw error}
 },
 close:()=>signOut(auth),api
};
