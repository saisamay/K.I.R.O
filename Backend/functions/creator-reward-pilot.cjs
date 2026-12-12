'use strict';
function createCreatorRewardGate(env=process.env){
 const loop=x=>typeof x==='string'&&/^127\.0\.0\.1:\d{1,5}$/.test(x);
 const local=env.GCLOUD_PROJECT==='demo-kiro'&&loop(env.FIRESTORE_EMULATOR_HOST)&&loop(env.FIREBASE_AUTH_EMULATOR_HOST);
 const preview=env.VERCEL_ENV==='preview'&&env.KIRO_VERIFIED_ALLOW_PREVIEW==='1'&&
  !env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST;
 const testers=new Set(String(env.KIRO_VERIFIED_STARTER_TEST_UIDS||'').split(',').filter(x=>/^[A-Za-z0-9_-]{1,128}$/.test(x)).slice(0,10));
 return uid=>env.KIRO_VERIFIED_STARTERS==='1'&&env.KIRO_CREATOR_REWARDS==='1'&&(local||preview&&testers.has(uid));
}
module.exports={createCreatorRewardGate};
