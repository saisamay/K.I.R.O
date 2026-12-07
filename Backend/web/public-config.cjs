'use strict';
const fields=Object.freeze({
 apiKey:/^[A-Za-z0-9_-]{20,200}$/,
 projectId:/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/,
 appId:/^1:[0-9]{1,32}:web:[a-fA-F0-9]{2,64}$/,
 authDomain:/^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/,
 storageBucket:/^[A-Za-z0-9][A-Za-z0-9._-]{1,221}[A-Za-z0-9]$/,
 messagingSenderId:/^[0-9]{1,32}$/,
 measurementId:/^G-[A-Za-z0-9]{1,32}$/,
 databaseURL:/^https:\/\/[A-Za-z0-9.-]+\/?$/
});
function publicConfig(raw){
 let config;
 try{config=JSON.parse(raw);}
 catch{throw Error('FIREBASE_WEB_CONFIG must be a Firebase Web SDK JSON object.');}
 if(!config||Object.getPrototypeOf(config)!==Object.prototype)throw Error('FIREBASE_WEB_CONFIG must be a Firebase Web SDK JSON object.');
 for(const key of ['apiKey','projectId','appId','authDomain'])
  if(!Object.hasOwn(config,key))throw Error('FIREBASE_WEB_CONFIG is missing a required Web SDK field.');
 const clean={};
 for(const [key,value] of Object.entries(config)){
  if(!Object.hasOwn(fields,key))throw Error('FIREBASE_WEB_CONFIG contains a field outside the public Web SDK allowlist.');
  if(typeof value!=='string'||!fields[key].test(value))throw Error('FIREBASE_WEB_CONFIG contains an invalid Web SDK value.');
  clean[key]=value;
 }
 return clean;
}
if(require.main===module){
 try{
  const c=publicConfig(process.env.FIREBASE_WEB_CONFIG||'');
  require('node:fs').writeFileSync('web/web-config.js','export const clientConfig='+JSON.stringify(c)+'; export const emulator=false;\n');
 }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={publicConfig};
