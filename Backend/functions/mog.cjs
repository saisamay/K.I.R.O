'use strict';
const {deny}=require('./request.cjs');
const {balance,active,hash,day}=require('./economy.cjs');
const {PRICES,configured,cap,generate,validateSource,probeProviders}=require('./mog-provider.cjs');
function createMog(db,economy,{clock=Date.now,env=process.env,provider=generate}={}){
 const {user,state,credit,row}=economy;
 const app=uid=>db.collection('creatorApplications').doc(uid);
 const project=(uid,id)=>user(uid).collection('mogProjects').doc(id);
 const op=(uid,id)=>user(uid).collection('mogOperations').doc(id);
 const budgets=(name,date)=>db.collection('mogBudgets').doc(name+'_'+date);
 const publicOp=o=>({status:o.status,projectId:o.projectId,version:o.version,cost:o.cost,operationId:o.operationId,provider:o.provider,expiresAt:o.expiresAt,...(o.failure?{failure:o.failure}:{})});
 const sourcePilot=admin=>admin===true&&env.MOG_SOURCE_PILOT_ENABLED==='1';
 async function ready(uid,admin=false){const today=day(clock());const [u,a,s,g,j]=await Promise.all([user(uid).get(),app(uid).get(),state(uid).get(),budgets('gemini',today).get(),budgets('janus',today).get()]);const limits={gemini:Math.max(0,cap('gemini',env)-(g.data()?.used||0)),janus:Math.max(0,cap('janus-fast',env)-(j.data()?.used||0))},attempts=Math.max(0,3-(s.data()?.mogDay===today?s.data()?.mogAttempts||0:0));return {providers:configured(env),prices:PRICES,coins:balance(u.data()),creator:a.data()?.status==='approved',previewEnabled:false,sourcePilotEnabled:sourcePilot(admin),remaining:limits,attemptsRemaining:attempts}}
 async function list(uid){const docs=(await user(uid).collection('mogProjects').orderBy('updatedAt','desc').limit(20).get()).docs;return {projects:docs.map(d=>({id:d.id,...d.data()}))}}
 async function version(uid,projectId,n){const p=(await project(uid,projectId).get()).data();if(!p||n>p.version)deny('Project unavailable',404);const v=(await project(uid,projectId).collection('versions').doc(String(n)).get()).data();if(!v)deny('Version unavailable',404);return {projectId,version:n,html:v.html,prompt:v.prompt,provider:v.provider}}
 async function settle(uid,operationId,output,failure='Reservation expired or project changed'){
  const time=clock(),opRef=op(uid,operationId);
  return db.runTransaction(async t=>{
   const [o,u,s]=await Promise.all([row(t,opRef),row(t,user(uid)),row(t,state(uid))]);
   if(!o)deny('Operation unavailable',404);if(o.status!=='pending')return publicOp(o);
   const p=project(uid,o.projectId),prior=await row(t,p);
   const success=output&&time<=o.expiresAt&&(prior?.version||0)===o.version-1&&active(u);
   if(success){
    t.create(p.collection('versions').doc(String(o.version)),{html:output.html,prompt:o.prompt,provider:o.provider,model:output.model,createdAt:time,validation:'quarantined'});
    t.set(p,{title:prior?.title||o.prompt.slice(0,80),version:o.version,updatedAt:time,createdAt:prior?.createdAt||time,status:'draft'},{merge:true});
   }else credit(t,uid,u,'mog-refund-'+hash(operationId),o.cost,'AI generation refund','mog_refund',operationId,time);
   const status=success?'completed':'refunded';t.set(opRef,{status,settledAt:time,...(!success?{failure}:{})},{merge:true});
   if(s?.pendingMog===operationId)t.set(state(uid),{pendingMog:null},{merge:true});return publicOp({...o,status,...(!success?{failure}:{})});
  });
 }
 async function recover(uid){const s=(await state(uid).get()).data();const operationId=s?.pendingMog||s?.lastMog;if(!operationId)return null;const o=(await op(uid,operationId).get()).data();if(o?.status==='pending'&&o.expiresAt<=clock())return settle(uid,operationId,null);return o?publicOp(o):null}
 async function build(uid,b,admin=false){
  if(!sourcePilot(admin))deny('AI generation is restricted to an authorized source-only pilot until the isolated player is ready',403);
  await recover(uid);
  const priorOp=(await op(uid,b.operationId).get()).data();if(priorOp){if(priorOp.requestHash!==hash(b))deny('Operation ID already used',409);return publicOp(priorOp)}
  const price=PRICES[b.provider];if(!price||!configured(env)[b.provider])deny('AI provider is not configured',503);
  const time=clock(),today=day(time),projectId=b.projectId||b.operationId,versionNumber=b.expectedVersion+1,mode=b.expectedVersion===0?'generate':b.mode;
  if(!['generate','refine','major'].includes(mode)||b.expectedVersion>0&&mode==='generate'||b.expectedVersion===0&&(b.projectId||b.mode!=='generate')||b.expectedVersion>0&&!b.projectId)deny('Invalid project operation');
  const cost=price[mode],bucket=budgets(b.provider==='gemini'?'gemini':'janus',today),p=project(uid,projectId),oRef=op(uid,b.operationId);
  const reservation=await db.runTransaction(async t=>{
   const [u,s,a,o,old,budget]=await Promise.all([row(t,user(uid)),row(t,state(uid)),row(t,app(uid)),row(t,oRef),row(t,p),row(t,bucket)]);
   if(o){if(o.requestHash!==hash(b))deny('Operation ID already used',409);return {existing:publicOp(o)}}
   if(!active(u)||a?.status!=='approved')deny('Creator approval required',403);
   if(s?.pendingMog)deny('Generation already in progress',409);
   const attempts=s?.mogDay===today?s.mogAttempts||0:0;
   if(attempts>=3||(budget?.used||0)+price.units>cap(b.provider,env))deny('Daily AI budget reached',429);
   if((old?.version||0)!==b.expectedVersion||(!b.expectedVersion&&old))deny('Project changed',409);
   if(balance(u)<cost)deny('Not enough Kiro Coins',409);
   let current=null;if(old){const v=await row(t,p.collection('versions').doc(String(old.version)));if(!v?.html)deny('Prior version unavailable',409);current=v.html}
   const oData={operationId:b.operationId,projectId,version:versionNumber,provider:b.provider,prompt:b.prompt,cost,status:'pending',requestHash:hash(b),createdAt:time,expiresAt:time+120000};
   credit(t,uid,u,'mog-charge-'+hash(b.operationId),-cost,'AI game '+mode,'mog_spend',b.operationId,time);
   t.create(oRef,oData);t.set(state(uid),{pendingMog:b.operationId,lastMog:b.operationId,mogDay:today,mogAttempts:attempts+1},{merge:true});t.set(bucket,{used:(budget?.used||0)+price.units,day:today},{merge:true});return {current};
  });
  if(reservation.existing)return reservation.existing;
  let output;try{output=await provider(b.provider,b.prompt,reservation.current,env);output={html:validateSource(output.html),model:String(output.model||b.provider).slice(0,100)}}catch(e){return settle(uid,b.operationId,null,e.status===502?String(e.message).slice(0,160):'Generation failed')}
  return settle(uid,b.operationId,output);
 }
 async function diagnostics(uid,admin){if(!sourcePilot(admin))deny('Admin pilot only',403);return probeProviders(env)}
 return {ready,list,version,build,recover,diagnostics};
}
module.exports={createMog};
