'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {settings,checkedIdentity}=require('./vercel-stage.cjs');
const preview={VERCEL_ENV:'preview',KIRO_STAGING_ENABLED:'1',KIRO_FIREBASE_PROJECT:'kiro-private',KIRO_GOOGLE_PROJECT_NUMBER:'701111',KIRO_WIF_POOL:'qa-pool',KIRO_WIF_PROVIDER:'qa-provider',KIRO_WIF_ACCOUNT:'qa-account',KIRO_VERCEL_OWNER_ID:'team_Private',KIRO_VERCEL_STAGE_PROJECT:'prj_Private',KIRO_VERCEL_TEAM_SLUG:'example-team'};
const prod={VERCEL_ENV:'production',KIRO_PUBLIC_ENABLED:'1',KIRO_FIREBASE_PROJECT:'kiro-public',KIRO_STAGING_FIREBASE_PROJECT:'kiro-private',KIRO_PRIVATE_VERCEL_PROJECT:'prj_Private',KIRO_PUBLIC_GOOGLE_PROJECT_NUMBER:'802222',KIRO_PUBLIC_WIF_POOL:'production-pool',KIRO_PUBLIC_WIF_PROVIDER:'production-provider',KIRO_PUBLIC_WIF_ACCOUNT:'production-account',KIRO_PUBLIC_VERCEL_OWNER_ID:'team_Public',KIRO_PUBLIC_VERCEL_PROJECT:'prj_Public',KIRO_PUBLIC_VERCEL_TEAM_SLUG:'example-team'};
function tokenFor(s,change={}){return 'fixture.'+Buffer.from(JSON.stringify({owner_id:s.owner,project_id:s.stage,environment:s.mode,iss:'https://oidc.vercel.com/'+s.team,aud:'https://vercel.com/'+s.team,...change})).toString('base64url')+'.fixture';}
test('existing preview identity remains bound to preview',()=>{const s=settings(preview);assert.equal(s.mode,'preview');assert.equal(checkedIdentity(tokenFor(s),s),tokenFor(s));assert.throws(()=>checkedIdentity(tokenFor(s,{environment:'production'}),s));});
test('public hosting only accepts its own production identity and isolated settings',()=>{
 const s=settings(prod);assert.equal(s.mode,'production');
 assert.equal(checkedIdentity(tokenFor(s),s),tokenFor(s));
 for(const change of [{environment:'preview'},{project_id:'prj_Private'},{owner_id:'team_Private'},{aud:'wrong'}])assert.throws(()=>checkedIdentity(tokenFor(s,change),s));
 for(const change of [{KIRO_PUBLIC_ENABLED:'0'},{KIRO_STAGING_ENABLED:'1'},{KIRO_FIREBASE_PROJECT:'kiro-private'},{KIRO_FIREBASE_PROJECT:'kiro-db28d'},{KIRO_PUBLIC_GOOGLE_PROJECT_NUMBER:'603664905123'},{KIRO_PUBLIC_VERCEL_PROJECT:'prj_Private'},{KIRO_STAGING_FIREBASE_PROJECT:''},{FIRESTORE_EMULATOR_HOST:'127.0.0.1:8081'}])assert.throws(()=>settings({...prod,...change}));
});
