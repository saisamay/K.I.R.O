'use strict';
const {diagnostic}=require('./diagnostics.cjs');
const {AsyncLocalStorage}=require('node:async_hooks');
const observation=new AsyncLocalStorage();
async function timed(name,operation){
 const start=performance.now();
 try{return await operation()}finally{observation.getStore()?.push(name+';dur='+Math.round(performance.now()-start))}
}
function settings(env){
 const mode=env.VERCEL_ENV;
 const pub=mode==='production';
 if(!((mode==='preview'&&env.KIRO_STAGING_ENABLED==='1')||(pub&&env.KIRO_PUBLIC_ENABLED==='1')))throw Error('Invalid Kiro deployment environment');
 const p=env.KIRO_FIREBASE_PROJECT;
 const n=pub?env.KIRO_PUBLIC_GOOGLE_PROJECT_NUMBER:env.KIRO_GOOGLE_PROJECT_NUMBER;
 const pool=pub?env.KIRO_PUBLIC_WIF_POOL:env.KIRO_WIF_POOL;
 const provider=pub?env.KIRO_PUBLIC_WIF_PROVIDER:env.KIRO_WIF_PROVIDER;
 const account=pub?env.KIRO_PUBLIC_WIF_ACCOUNT:env.KIRO_WIF_ACCOUNT;
 const owner=pub?env.KIRO_PUBLIC_VERCEL_OWNER_ID:env.KIRO_VERCEL_OWNER_ID;
 const deploymentProject=pub?env.KIRO_PUBLIC_VERCEL_PROJECT:env.KIRO_VERCEL_STAGE_PROJECT;
 const team=pub?env.KIRO_PUBLIC_VERCEL_TEAM_SLUG:env.KIRO_VERCEL_TEAM_SLUG;
 if(!/^kiro-[a-z0-9-]{4,23}$/.test(p||'')||
    !/^\d{6,20}$/.test(n||'')||![pool,provider,account,team].every(v=>/^[a-z0-9][a-z0-9-]{2,62}$/.test(v||''))||
    !/^team_[a-zA-Z0-9]+$/.test(owner||'')||!/^prj_[a-zA-Z0-9]+$/.test(deploymentProject||'')||
    env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Invalid Kiro deployment configuration');
 if(pub&&(!env.KIRO_STAGING_FIREBASE_PROJECT||!env.KIRO_PRIVATE_VERCEL_PROJECT||
    p===env.KIRO_STAGING_FIREBASE_PROJECT||p==='kiro-db28d'||n==='603664905123'||
    deploymentProject===env.KIRO_PRIVATE_VERCEL_PROJECT||deploymentProject==='prj_TRXVLAIHcA5rUJBjf8HAInBR7BGO'||
    env.KIRO_STAGING_ENABLED==='1'))throw Error('Public Kiro cannot use the private staging project or database');
 return {p,n,pool,provider,account,owner,stage:deploymentProject,team,mode};
}

function checkedIdentity(token,s) {
 if(typeof token!=='string'||token.length>16000)throw Error('Preview identity unavailable');
 const c=JSON.parse(Buffer.from(token.split('.')[1]||'','base64url').toString());
 const audience='https://vercel.com/'+s.team;
 if(c.owner_id!==s.owner||c.project_id!==s.stage||c.environment!==s.mode||
    c.iss!=='https://oidc.vercel.com/'+s.team||!(c.aud===audience||(Array.isArray(c.aud)&&c.aud.includes(audience)))) throw Error('Unexpected preview identity');
 return token;
}
function construct(s,getIdentity){
 const {initializeApp,getApps}=require('firebase-admin/app');
 const {getAuth}=require('firebase-admin/auth');
 const {Firestore}=require('@google-cloud/firestore');
 const {GoogleAuth,IdentityPoolClient}=require('google-auth-library');
 const {createHandler}=require('./handler.cjs');
 const {createStarterFactory}=require('./verified-starter-bootstrap.cjs');
 const google=new IdentityPoolClient({
   type:'external_account',
   audience:'//iam.googleapis.com/projects/'+s.n+'/locations/global/workloadIdentityPools/'+s.pool+'/providers/'+s.provider,
   subject_token_type:'urn:ietf:params:oauth:token-type:jwt',token_url:'https://sts.googleapis.com/v1/token',
   service_account_impersonation_url:'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+s.account+'@'+s.p+'.iam.gserviceaccount.com:generateAccessToken',
   subject_token_supplier:{getSubjectToken:async()=>{try{return checkedIdentity(await timed('oidc',getIdentity),s)}catch(error){diagnostic('oidc_identity',error);throw error}}},scopes:['https://www.googleapis.com/auth/cloud-platform']
 });
 const client=new GoogleAuth({projectId:s.p,authClient:google});
 const db=new Firestore({projectId:s.p,databaseId:'(default)',preferRest:true,auth:client});
 const credential={async getAccessToken(){
   let token;try{({token}=await timed('googleCredential',()=>google.getAccessToken()));if(!token)throw Error('Google access token unavailable')}catch(error){diagnostic('google_access_token',error);throw error}
   const remaining=Math.floor((google.credentials.expiry_date-Date.now())/1000);
   return {access_token:token,expires_in:Number.isFinite(remaining)?Math.max(1,Math.min(3600,remaining)):60};
 }};
 const name='kiro-vercel-'+s.mode;const app=getApps().find(app=>app.name===name)||initializeApp({projectId:s.p,credential},name);
 return createHandler({db,auth:getAuth(app),verifiedFactory:createStarterFactory()});
}
let run;
async function stagingHandler(req,res){
 const send=(status,body)=>{res.setHeader('Cache-Control','no-store');res.status(status);return req.method==='HEAD'?res.end():res.json(body)};
 const parsed=new URL(req.url,'http://localhost'), values=parsed.searchParams.getAll('kiroRoute');
 const raw=values.length===1?values[0]:'', match=/^\/api\/online\/([a-z][a-z0-9-]{0,55})$/.exec(parsed.pathname);
 const route=match?.[1]||(/^[a-z][a-z0-9-]{0,55}$/.test(raw)?raw:null);
 if(!route||!(process.env.VERCEL_ENV==='preview'||process.env.VERCEL_ENV==='production'&&process.env.KIRO_PUBLIC_ENABLED==='1'))return send(404,{error:'Not found'});
 if(route==='health-live'){
  if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return send(405,{error:'Method not allowed'});}
  if(process.env.VERCEL_ENV==='production'){
   try{settings(process.env)}catch{return send(503,{ok:false,error:'Deployment not configured'});}
  }
  return send(200,{ok:true,status:'live'});
 }
 const cold=!run,started=performance.now();
 try{if(!run)run=construct(settings(process.env),async()=>(await import('@vercel/oidc')).getVercelOidcToken());}
 catch(error){diagnostic('staging_initialization',error);return send(503,{ok:false,error:'Deployment not configured'});}
 const wrapped=Object.create(req,{path:{value:'/api/online/'+route},get:{value:(name)=>req.headers[name.toLowerCase()]}});
 if(typeof res.set!=='function')res.set=(name,value)=>{res.setHeader(name,value);return res};
 const setup=cold?['init;dur='+Math.round(performance.now()-started)]:[];
 return observation.run(setup,()=>{
  wrapped.setupTimings=setup;
  return run(wrapped,res);
 });
}
module.exports={stagingHandler,settings,checkedIdentity};
