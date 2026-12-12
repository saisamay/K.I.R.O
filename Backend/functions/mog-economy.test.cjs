'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createEconomy}=require('./economy.cjs'),{createMog}=require('./mog.cjs'),{generate,configured,validateSource}=require('./mog-provider.cjs');
const {parseRequest}=require('./request.cjs');
function memory(){
 const rows=new Map();let tail=Promise.resolve();const clone=x=>x===undefined?undefined:structuredClone(x);
 const snap=key=>({id:key.split('/').at(-1),exists:rows.has(key),data:()=>clone(rows.get(key))});
 function collection(path){
  const query=filters=>({orderBy(){return this},limit(){return this},where(field,op,value){return query([...filters,{field,op,value}])},async get(){const depth=path.split('/').length+1;return {docs:[...rows.keys()].filter(k=>k.startsWith(path+'/')&&k.split('/').length===depth&&filters.every(({field,op,value})=>{const row=rows.get(k);return op==='=='?row?.[field]===value:op==='in'&&value.includes(row?.[field])})).map(snap)}}});
  return {doc:id=>({key:path+'/'+id,collection:n=>collection(path+'/'+id+'/'+n),get:async()=>snap(path+'/'+id)}),...query([])};
 }
 const db={collection,runTransaction(fn){const run=tail.then(async()=>{const writes=[];let writing=false;const t={get:async ref=>{if(writing)throw Error('read after write');return snap(ref.key)},set:(ref,v,opt)=>{writing=true;writes.push(()=>rows.set(ref.key,opt?.merge?{...rows.get(ref.key),...clone(v)}:clone(v)))},create:(ref,v)=>{writing=true;writes.push(()=>{if(rows.has(ref.key))throw Error('duplicate '+ref.key);rows.set(ref.key,clone(v))})}};const value=await fn(t);writes.forEach(f=>f());return value});tail=run.catch(()=>{});return run}};
 return {rows,db};
}
const HTML='<!doctype html><html><body><canvas></canvas><script>document.title="Game"</script></body></html>';
function setup(){const {db,rows}=memory();let now=10*86400000;const clock=()=>now;const add=(uid,coins=0)=>{rows.set('users/'+uid,{coins,uid,accountStatus:'active',onboardingComplete:true,signupDate:now});rows.set('creatorApplications/'+uid,{status:'approved'})};add('alice');add('bob');rows.set('gameCategories/arcade',{name:'Arcade'});rows.set('games/multiplication-master',{status:'approved',source:'builtin',activeVersionId:'1'});const economy=createEconomy(db,clock);return {db,rows,economy,clock,add,advance:n=>now+=n}}
const env={MOG_SOURCE_PILOT_ENABLED:'1',MOG_GEMINI_API_KEY:'fake',MOG_GEMINI_MODEL:'gemini-test',MOG_GEMINI_DAILY_CALLS:'10',MOG_JANUS_API_KEY:'fake',MOG_JANUS_DAILY_CREDITS:'20'};
const request=(id='op1',extra={})=>({operationId:id,expectedVersion:0,mode:'generate',provider:'gemini',prompt:'Build a game',...extra});
test('wallet welcome and daily bonus idempotent under concurrent calls; existing coins retained',async()=>{const x=setup();x.add('alice',25);const results=await Promise.all([x.economy.summary('alice'),x.economy.summary('alice')]);assert.ok(results.every(r=>r.coins===127));assert.equal(x.rows.get('users/alice').coins,127);x.advance(86400000);assert.equal((await x.economy.summary('alice')).coins,129);assert.equal([...x.rows.keys()].filter(k=>k.startsWith('users/alice/ledger/')).length,3)});
test('math proof verifies answers, rejects premature claim, caps reward, prevents duplicate credit',async()=>{const x=setup();await x.economy.summary('alice');for(let n=0;n<3;n++){const r=await x.economy.startMath('alice','hard'),answers=r.questions.map(q=>q[0]*q[1]);await assert.rejects(x.economy.claimMath('alice',r.sessionId,answers),{status:409});x.advance(9000);const out=await x.economy.claimMath('alice',r.sessionId,answers);assert.equal(out.reward,5);assert.equal((await x.economy.claimMath('alice',r.sessionId,answers)).alreadyClaimed,true)}assert.equal(x.rows.get('users/alice').coins,117);await assert.rejects(x.economy.startMath('alice','easy'),{status:429});});
test('math challenge persists operands without nested arrays',async()=>{const x=setup();await x.economy.summary('alice');const r=await x.economy.startMath('alice','easy');assert.equal(r.questions.length,10);assert.ok(r.questions.every(q=>Array.isArray(q)&&q.length===2));const stored=x.rows.get('users/alice/economy/mathChallenge').questions;assert.equal(stored.length,20);assert.ok(stored.every(v=>Number.isSafeInteger(v)));});
test('expired math challenge cannot pay and is replaced by the requested difficulty',async()=>{
 const x=setup(), math=await x.economy.startMath('alice','easy');
 x.advance(180000);
 await assert.rejects(x.economy.claimMath('alice',math.sessionId,math.questions.map(([a,b])=>a*b)),{status:409});
 const replacement=await x.economy.startMath('alice','medium');
 assert.notEqual(replacement.sessionId,math.sessionId);
 assert.equal(replacement.mode,'medium');
 assert.equal(replacement.waitMs,8000);
 assert.equal(replacement.expiresInMs,180000);
});
test('incorrect answers award zero; referral requires qualifying reward and account age; credits both once',async()=>{const x=setup();await assert.rejects(x.economy.refer('alice','alice'),{status:400});await x.economy.refer('bob','alice');await x.economy.summary('bob');let r=await x.economy.startMath('bob','medium');x.advance(9000);assert.equal((await x.economy.claimMath('bob',r.sessionId,Array(10).fill(0))).reward,0);assert.equal((await x.economy.qualify('bob')).status,'pending');r=await x.economy.startMath('bob','medium');x.advance(9000);await x.economy.claimMath('bob',r.sessionId,r.questions.map(q=>q[0]*q[1]));assert.equal((await x.economy.qualify('bob')).status,'pending');x.advance(86400000);await Promise.all([x.economy.qualify('bob'),x.economy.qualify('bob')]);assert.equal(x.rows.get('users/alice').coins,50);assert.equal(x.rows.get('users/bob').coins,125);});
test('private MOG accepts active accounts without admin or creator approval; disabled switch and inactive accounts cannot spend',async()=>{
 const x=setup();let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>{calls++;return {html:HTML}}});
 await assert.rejects(m.build('alice',request()),{status:409});assert.equal(calls,0);
 await x.economy.summary('alice');x.rows.set('creatorApplications/alice',{status:'pending'});
 assert.equal((await m.ready('alice',false)).generationEnabled,true);
 assert.equal((await m.build('alice',request())).status,'completed');assert.equal(x.rows.get('users/alice').coins,52);
 x.rows.delete('creatorApplications/bob');await x.economy.summary('bob');
 assert.equal((await m.build('bob',request())).status,'completed');assert.equal(x.rows.get('users/bob').coins,52);
 x.rows.set('users/bob',{...x.rows.get('users/bob'),accountStatus:'disabled'});
 await assert.rejects(m.build('bob',request('op2')),{status:403});
 const off=createMog(x.db,x.economy,{clock:x.clock,env:{},provider:async()=>{throw Error('must not call')}});
 await assert.rejects(off.build('alice',request('op2'),true),{status:403});
 assert.equal(x.rows.get('users/alice').coins,52);assert.equal(x.rows.get('users/bob').coins,52);assert.equal(calls,2);
 await assert.rejects(off.diagnostics('alice',false),{status:403});
});
test('MOCK provider output that cannot run offline refunds once with a specific reason',async()=>{
 const x=setup();x.add('alice',100);
 const bad=[
  ['<html><script>const = 2;</script></html>','AI output contains invalid JavaScript'],
  ['<html><script src="https://example.test/game.js"></script></html>','Published games cannot load remote resources'],
  ['<html><script type="application/json">{"board":[]}</script></html>','AI output must include self-contained inline game JavaScript']
 ];
 for(const [index,[html,reason]] of bad.entries()){
  const mog=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>({html,model:'MOCK'})});
  const body=request('bad-source-'+index);
  const result=await mog.build('alice',body);
  assert.equal(result.status,'refunded');assert.equal(result.failure,reason);
  assert.deepEqual(await mog.build('alice',body),result);
  assert.equal(x.rows.get('users/alice').coins,100);
 }
});
test('MOG charges once, preserves immutable versions, passes prior HTML to refinement and rejects changed revision',async()=>{const x=setup();await x.economy.summary('alice');let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async(p,prompt,current)=>{calls++;if(calls===2)assert.equal(current,HTML);return {html:HTML,model:'test'}}});let r=await m.build('alice',request(),true);assert.equal(r.status,'completed');assert.equal((await m.build('alice',request(),true)).status,'completed');assert.equal(calls,1);assert.equal(x.rows.get('users/alice').coins,52);await m.build('alice',request('op2',{projectId:'op1',expectedVersion:1,mode:'refine'}),true);assert.equal(x.rows.get('users/alice').coins,42);assert.equal((await m.version('alice','op1',1)).html,HTML);assert.equal((await m.version('alice','op1',2)).html,HTML);await assert.rejects(m.version('bob','op1',1),{status:404});await assert.rejects(m.build('alice',request('op3',{projectId:'op1',expectedVersion:1,mode:'refine'}),true),{status:409});});
test('failed or malformed generation refunds exactly once, budget not refunded; global Janus cap',async()=>{const x=setup();x.add('alice',400);let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>{calls++;return {html:'invalid'}}});const b=request('janus1',{provider:'janus-pro'});assert.equal((await m.build('alice',b,true)).status,'refunded');assert.equal((await m.build('alice',b,true)).status,'refunded');assert.equal(calls,1);assert.equal(x.rows.get('users/alice').coins,400);await assert.rejects(m.build('alice',request('janus2',{provider:'janus-fast'}),true),{status:429});assert.equal(x.rows.get('mogBudgets/janus_10').used,20);});
test('concurrent generation reservations never overspend and expired reservations refund',async()=>{const x=setup();x.add('alice',60);let finish;const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:()=>new Promise(r=>finish=r)});const pending=m.build('alice',request(),true);while(!finish)await new Promise(r=>setImmediate(r));assert.equal(x.rows.get('users/alice').coins,10);await assert.rejects(m.build('alice',request('op2'),true),{status:409});x.advance(121000);assert.equal((await m.recover('alice')).status,'refunded');finish({html:HTML});assert.equal((await pending).status,'refunded');assert.equal(x.rows.get('users/alice').coins,60);});
test('provider adapters use documented URLs, secrets stay in headers, Janus prior source passed',async()=>{let seen;const fetcher=async(url,opt)=>{seen={url,opt};return {ok:true,text:async()=>JSON.stringify(url.includes('janusengine')?{html:HTML}:{candidates:[{content:{parts:[{text:HTML}]}}]})}};assert.equal((await generate('janus-fast','Game',HTML,env,fetcher)).html,HTML);assert.equal(seen.url,'https://janusengine.com/api/v1/tools/code.game');assert.equal(JSON.parse(seen.opt.body).current_html,HTML);assert.equal(JSON.parse(seen.opt.body).engine,'canvas');assert.equal((await generate('gemini','Game',null,env,fetcher)).html,HTML);assert.ok(seen.url.endsWith('gemini-test:generateContent'));assert.equal(seen.opt.headers['x-goog-api-key'],'fake');assert.ok(!seen.url.includes('fake'));assert.throws(()=>validateSource('bad'),{status:502});assert.equal(configured({...env,MOG_JANUS_DAILY_CREDITS:'0'})['janus-pro'],false)});
test('API fields reject client pricing, wallet changes and unknown providers',()=>{const req=body=>({body,get:()=> 'application/json'});assert.deepEqual(parseRequest(req(request()),'mog-build'),request());assert.throws(()=>parseRequest(req({...request(),cost:1}),'mog-build'),{status:400});assert.throws(()=>parseRequest(req({...request(),provider:'groq'}),'mog-build'),{status:400});assert.throws(()=>parseRequest(req({coins:1000}),'wallet-summary'),{status:400});});

test('latest MOG receipt remains available after settlement; global and user budget are exposed without secrets',async()=>{const x=setup();await x.economy.summary('alice');const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>({html:HTML})});await m.build('alice',request(),true);const receipt=await m.recover('alice');assert.equal(receipt.status,'completed');assert.equal(receipt.cost,50);const info=await m.ready('alice',true);assert.equal(info.attemptsRemaining,5);assert.equal(info.successesRemaining,2);assert.equal(info.remaining.gemini,9);assert.equal(info.remaining.janus,20);assert.equal(info.coins,52);assert.ok(!JSON.stringify(info).includes('fake'));});

const postDetails={coverJpeg:require('./game-cover.fixture.cjs'),projectId:'op1',version:1,title:'Snakes and Ladders',description:'A two-player board game.',categoryId:'arcade'};
test('ordinary owner publishes directly for free; immutable source and canonical metadata become visible',async()=>{
 const x=setup();x.rows.set('users/alice',{...x.rows.get('users/alice'),name:'Alice',username:'alice'});x.rows.delete('creatorApplications/alice');await x.economy.summary('alice');
 const m=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'1'},provider:async()=>({html:HTML,model:'test'})});
 await m.build('alice',request());const coins=x.rows.get('users/alice').coins;
 const sub=await m.submit('alice',postDetails);assert.equal(sub.status,'approved');assert.ok(sub.gameId);
 assert.equal((await m.submit('alice',postDetails)).id,sub.id);assert.equal(x.rows.get('users/alice').coins,coins);
 await assert.rejects(m.submit('bob',postDetails),{status:404});
 assert.equal((await m.submissions('alice')).submissions.length,1);assert.equal((await m.reviewList(true)).submissions.length,0);
 const canon=x.rows.get('games/'+sub.gameId);assert.equal(canon.activeVersionId,'1');assert.equal(canon.status,'approved');assert.equal(canon.title,postDetails.title);assert.equal(canon.description,postDetails.description);
 assert.equal(x.rows.get('games/'+sub.gameId+'/versions/1').config.publicationId,sub.id);
 const listed=await m.publications();assert.equal(listed.games.length,1);assert.ok(!('sourceHtml' in listed.games[0]));assert.equal(listed.games[0].creatorName,'alice');
 assert.equal((await m.publicationSource(sub.id)).sourceHtml,HTML);assert.equal(x.rows.get('users/alice').coins,coins);
 await assert.rejects(m.submit('alice',{...postDetails,title:'Changed'}),{status:409});
 await m.build('alice',request('op2',{projectId:'op1',expectedVersion:1,mode:'refine'}));
 const v2=await m.submit('alice',{...postDetails,version:2});assert.equal(v2.gameId,sub.gameId);assert.equal(x.rows.get('games/'+sub.gameId).activeVersionId,'2');
 assert.equal((await m.publications()).games.length,1);await assert.rejects(m.publicationSource(sub.id),{status:404});
});
test('direct publication blocks unsafe source, inactive owners, disabled flag and tampered public source',async()=>{
 const envPub={...env,MOG_PUBLICATION_ENABLED:'1'},x=setup();await x.economy.summary('alice');
 const m=createMog(x.db,x.economy,{clock:x.clock,env:envPub,provider:async()=>({html:HTML,model:'test'})});
 await m.build('alice',request());const off=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'0'}});
 await assert.rejects(off.submit('alice',postDetails),{status:403});
 const account=x.rows.get('users/alice');x.rows.set('users/alice',{...account,accountStatus:'disabled'});await assert.rejects(m.submit('alice',postDetails),{status:403});x.rows.set('users/alice',account);
 const key='users/alice/mogProjects/op1/versions/1',version=x.rows.get(key);x.rows.set(key,{...version,html:HTML.replace('</body>','<script src="https://example.test/x.js"></script></body>')});
 await assert.rejects(m.submit('alice',postDetails),{status:409});assert.equal((await m.publications()).games.length,0);
 x.rows.set(key,version);const sub=await m.submit('alice',postDetails);const pubKey='mogPublications/'+sub.id;
 x.rows.set(pubKey,{...x.rows.get(pubKey),sourceHtml:HTML.replace('Game','Changed')});await assert.rejects(m.publicationSource(sub.id),{status:409});
});
test('existing pending owner submission can post without admin, but mismatched source cannot',async()=>{
 const x=setup();await x.economy.summary('alice');const m=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'1'},provider:async()=>({html:HTML,model:'test'})});
 await m.build('alice',request());const sub=await m.submit('alice',postDetails),gkey='games/'+sub.gameId,skey='mogSubmissions/'+sub.id;
 const audit=[...x.rows.keys()].find(k=>k.startsWith('gameSubmissions/'));
 x.rows.set(gkey,{...x.rows.get(gkey),status:'submitted',activeVersionId:null,publishedAt:null});
 x.rows.set(skey,{...x.rows.get(skey),status:'submitted',publishedId:null});
 x.rows.set(audit,{...x.rows.get(audit),status:'submitted'});x.rows.delete('mogPublications/'+sub.id);
 const key='users/alice/mogProjects/op1/versions/1',original=x.rows.get(key);
 x.rows.set(key,{...original,html:HTML.replace('Game','Changed')});await assert.rejects(m.submit('alice',postDetails),{status:409});
 x.rows.set(key,original);assert.equal((await m.submit('alice',postDetails)).status,'approved');assert.equal((await m.publications()).games.length,1);
});
test('provider timeout and rejected key refund exactly once and never leak secrets or go negative',async()=>{
 const secret='super-secret-value-123';
 const localEnv={...env,MOG_GEMINI_API_KEY:secret,MOG_JANUS_API_KEY:secret};
 await assert.rejects(generate('gemini','x',null,localEnv,async()=>{throw Object.assign(new Error('boom'),{name:'TimeoutError'})}),e=>e.status===502&&!e.message.includes(secret)&&/timed out/.test(e.message));
 await assert.rejects(generate('janus-fast','x',null,localEnv,async()=>({ok:false,status:401})),e=>e.status===502&&!e.message.includes(secret));
 const x=setup();await x.economy.summary('alice');
 let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env:localEnv,provider:async()=>{calls++;throw Object.assign(new Error('boom'),{name:'TimeoutError'})}});
 const first=await m.build('alice',request(),true);assert.equal(first.status,'refunded');assert.equal(calls,1);
 assert.equal((await m.build('alice',request(),true)).status,'refunded');assert.equal(calls,1);
 assert.equal(x.rows.get('users/alice').coins,102);
 const dump=JSON.stringify([first,await m.recover('alice'),await m.ready('alice',true),await m.list('alice')]);
 assert.ok(!dump.includes(secret));assert.ok(!dump.includes('MOG_GEMINI_API_KEY')&&!dump.includes('MOG_JANUS_API_KEY'));
 x.rows.set('users/alice',{...x.rows.get('users/alice'),coins:49});
 await assert.rejects(m.build('alice',request('op2'),true),{status:409});
 assert.equal(x.rows.get('users/alice').coins,49);
});

test('referral daily and lifetime limits block credits without touching existing balances',async()=>{
 const x=setup();await x.economy.summary('alice');await x.economy.refer('bob','alice');x.advance(86400001);
 const now=x.clock(),today=Math.floor(now/86400000),coins=x.rows.get('users/alice').coins;
 x.rows.set('users/bob/economy/current',{...(x.rows.get('users/bob/economy/current')||{}),firstVerifiedAt:now-1000});
 x.rows.set('users/alice/economy/current',{...(x.rows.get('users/alice/economy/current')||{}),referralDay:today,referralToday:5,referralTotal:5});
 await assert.rejects(x.economy.qualify('bob'),{status:429});
 x.rows.set('users/alice/economy/current',{...(x.rows.get('users/alice/economy/current')||{}),referralDay:today,referralToday:0,referralTotal:20});
 await assert.rejects(x.economy.qualify('bob'),{status:429});
 assert.equal(x.rows.get('users/alice').coins,coins);assert.equal(x.rows.get('users/bob').coins,0);
});

test('provider error preserves safe upstream HTTP status without response body',async()=>{
 await assert.rejects(generate('gemini','Board game',null,env,async()=>({ok:false,status:503,text:async()=>{throw Error('must not read raw error')}})),e=>e.status===502&&e.providerHttpStatus===503&&/HTTP 503/.test(e.message));
});
test('transient Gemini failure retries once, consumes two provider units, charges coins once',async()=>{
 const x=setup();await x.economy.summary('alice');let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env,sleep:async()=>{},provider:async(p,prompt,current,attemptEnv)=>{calls++;assert.equal(attemptEnv.MOG_GEMINI_MODEL,calls===1?env.MOG_GEMINI_MODEL:'gemini-3.5-flash-lite');if(calls===1)throw Object.assign(new Error('Provider unavailable (HTTP 503)'),{status:502,providerHttpStatus:503});return {html:HTML,model:attemptEnv.MOG_GEMINI_MODEL}}});
 const out=await m.build('alice',request());assert.equal(out.status,'completed');assert.equal(out.providerAttempts,2);assert.equal(out.model,'gemini-3.5-flash-lite');assert.equal((await m.recover('alice')).model,'gemini-3.5-flash-lite');assert.equal(calls,2);assert.equal(x.rows.get('users/alice').coins,52);assert.equal(x.rows.get('mogBudgets/gemini_10').used,2);
 await m.build('alice',request());assert.equal(calls,2);
});
test('retry respects provider budget and never silently uses Janus; final failure refunds',async()=>{
 for(const [name,localEnv,status,expected] of [['gemini',{...env,MOG_GEMINI_DAILY_CALLS:'1'},503,1],['gemini',env,503,2],['gemini',env,401,1],['janus-fast',env,503,1]]){
  const x=setup();x.add('alice',200);let calls=0;const m=createMog(x.db,x.economy,{clock:x.clock,env:localEnv,sleep:async()=>{},provider:async p=>{assert.equal(p,name);calls++;throw Object.assign(new Error('Upstream error (HTTP '+status+')'),{status:502,providerHttpStatus:status})}});
  const out=await m.build('alice',request('op1',{provider:name}));assert.equal(out.status,'refunded');assert.equal(out.providerHttpStatus,status);assert.equal(calls,expected);assert.equal(x.rows.get('users/alice').coins,200);assert.equal((await m.recover('alice')).providerHttpStatus,status);
 }
});

test('Gemini fallback model is bounded, optional and validated',()=>{const {fallbackGeminiModel}=require('./mog-provider.cjs');assert.equal(fallbackGeminiModel(env),'gemini-3.5-flash-lite');assert.equal(fallbackGeminiModel({...env,MOG_GEMINI_FALLBACK_MODEL:''}),null);assert.equal(fallbackGeminiModel({...env,MOG_GEMINI_FALLBACK_MODEL:env.MOG_GEMINI_MODEL}),null);assert.equal(fallbackGeminiModel({...env,MOG_GEMINI_FALLBACK_MODEL:'../bad'}),null);});

test('timeout retries within runtime deadline and reserves provider units separately; failed user attempts do not consume success quota',async()=>{const x=setup();x.add('alice',200);let calls=0;let elapsed=0;const m=createMog(x.db,x.economy,{clock:x.clock,wallClock:()=>elapsed,env,sleep:async()=>{elapsed+=1000},provider:async(p,prompt,current,e)=>{calls++;if(calls===1){elapsed=26000;assert.equal(e.MOG_GEMINI_REQUEST_TIMEOUT_MS,26000);throw Object.assign(new Error('AI provider timed out'),{status:502,providerFailureKind:'timeout'});}assert.ok(e.MOG_GEMINI_REQUEST_TIMEOUT_MS<=20000);return {html:HTML,model:e.MOG_GEMINI_MODEL}}});const r=await m.build('alice',request());assert.equal(r.status,'completed');assert.equal(r.providerAttempts,2);assert.equal(x.rows.get('users/alice').coins,150);assert.equal(x.rows.get('mogBudgets/gemini_10').used,2);assert.equal((await m.ready('alice')).successesRemaining,2);});
test('prior failed attempts retain count but can retry under temporary six-attempt ceiling; success cap remains three',async()=>{const x=setup();x.add('alice',500);x.rows.set('users/alice/economy/current',{mogDay:10,mogAttempts:3});const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>({html:HTML,model:'test'})});assert.equal((await m.ready('alice')).attemptsRemaining,3);assert.equal((await m.ready('alice')).successesRemaining,3);for(let i=0;i<3;i++)assert.equal((await m.build('alice',request('extra'+i))).status,'completed');assert.equal((await m.ready('alice')).attemptsRemaining,0);assert.equal((await m.ready('alice')).successesRemaining,0);assert.equal(x.rows.get('users/alice').coins,350);await assert.rejects(m.build('alice',request('extra4')),{status:429});});
test('refunded attempt leaves successful build quota intact',async()=>{const x=setup();x.add('alice',100);const m=createMog(x.db,x.economy,{clock:x.clock,env,provider:async()=>{throw Object.assign(new Error('Provider rejected'),{status:502,providerHttpStatus:400})}});assert.equal((await m.build('alice',request())).status,'refunded');const info=await m.ready('alice');assert.equal(info.attemptsRemaining,5);assert.equal(info.successesRemaining,3);assert.equal(info.coins,100);});

test('publication accepts pending creators, validates metadata and category, prevents draft leakage and keeps coin balance',async()=>{const x=setup();x.add('alice',200);x.rows.set('creatorApplications/alice',{status:'pending'});x.rows.set('gameCategories/strategy',{name:'Strategy'});const m=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'1'},provider:async()=>({html:HTML,model:'test'})});await m.build('alice',request('op1',{prompt:'Private prompt not for listing'}));const data={coverJpeg:require('./game-cover.fixture.cjs'),projectId:'op1',version:1,title:'Board game',description:'Public description',categoryId:'strategy'};await assert.rejects(m.submit('alice',{...data,categoryId:'unknown'}),{status:400});await assert.rejects(m.submit('alice',{...data,description:''}),{status:400});const sub=await m.submit('alice',data);assert.equal((await m.publications()).games.length,1);await assert.rejects(m.submit('alice',{...data,title:'Changed'}),{status:409});const published=(await m.publications()).games[0];assert.equal(published.categoryId,'strategy');assert.equal(published.description,'Public description');assert.ok(!JSON.stringify(published).includes('Private prompt'));assert.equal(x.rows.get('users/alice').coins,150);});

test('MOG custom cover is atomically published, byte-bounded, kept through refinement and cannot be replaced by retry',async()=>{
 const x=setup();x.add('alice',200);x.rows.set('users/alice',{...x.rows.get('users/alice'),username:'alice',name:'Alice'});
 const cover=require('./game-cover.fixture.cjs');
 const {coverJpeg}=require('./game-cover.cjs'),{project}=require('./catalog-repository.cjs');
 const m=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'1'},provider:async()=>({html:HTML,model:'test'})});
 await m.build('alice',request());
 await assert.rejects(m.submit('alice',{...postDetails,coverJpeg:'PHN2Zz4='}),{status:400});
 assert.equal((await m.submissions('alice')).submissions.length,0);
 const post=await m.submit('alice',{...postDetails,coverJpeg:cover});
 assert.equal(post.status,'approved');
 assert.equal((await m.submit('alice',{...postDetails,coverJpeg:cover})).id,post.id);
 await assert.rejects(m.submit('alice',{...postDetails,coverJpeg:undefined}),{status:409});
 await assert.rejects(m.submit('bob',{...postDetails,coverJpeg:cover}),{status:404});
 const row=x.rows.get('games/'+post.gameId);
 assert.equal(row.thumbnailJpeg,coverJpeg(cover));
 const owner={uid:'alice',username:'alice',name:'Alice'};
 const version=x.rows.get('games/'+post.gameId+'/versions/1');
 const projectRow=game=>project({id:post.gameId,data:()=>game},{data:()=>version},owner,true);
 assert.equal(projectRow(row).thumbnailUrl,'data:image/jpeg;base64,'+coverJpeg(cover));
 assert.equal(projectRow({...row,thumbnailJpeg:'https://example.invalid/banner.jpg'}).thumbnailUrl,null);
 assert.equal(projectRow({...row,status:'archived'}),null);
 await m.build('alice',request('op2',{projectId:'op1',expectedVersion:1,mode:'refine'}));
 const update=await m.submit('alice',{...postDetails,version:2});
 assert.equal(x.rows.get('games/'+update.gameId).thumbnailJpeg,coverJpeg(cover));
 assert.equal(x.rows.get('users/alice').coins,140);
});

function verifiedPointRun(x,sessionId,points,uid='alice'){
 const run={policy:'verified-points-v1',uid,sessionId,gameId:'server-runner',versionId:'version-1',
  verifierId:'runner-v1',issuedAt:x.clock()-100,expiresAt:x.clock()+30000};
 run.verification={sessionId,gameId:run.gameId,versionId:run.versionId,verifierId:run.verifierId,points,at:x.clock()};
 const key='users/'+uid+'/verifiedPointRuns/'+sessionId;
 x.rows.set(key,run);
 return {run,key};
}

test('verified points settle to whole coins at 499/500/999/1000; no client score route',async()=>{
 const x=setup();
 const totals=[];
 for(const [points,expected] of [[499,0],[500,1],[999,1],[1000,2]]){
  const id='test-'+points;
  x.add(id);
  verifiedPointRun(x,id,points,id);
  const preview=await x.economy.settleVerifiedPoints(id,id);
  assert.equal(preview.points,points);assert.equal(preview.reward,expected);
  assert.equal(preview.pendingPoints,points % 500);
  totals.push(preview.coins);
 }
 assert.deepEqual(totals,[0,1,1,2]);
 assert.throws(()=>parseRequest({body:{sessionId:'test-500',points:999999},get:()=> 'application/json'},'verified-points-claim'),{status:404});
 assert.throws(()=>parseRequest({body:{sessionId:'test-500',answers:Array(10).fill(0),points:1000},get:()=> 'application/json'},'math-claim'),{status:400});
});

test('verified points claims are private, atomic and singular even across days',async()=>{
 const x=setup();const {run,key}=verifiedPointRun(x,'paid',1000);
 await assert.rejects(x.economy.settleVerifiedPoints('bob','paid'),{status:404});
 x.rows.set('users/bob/verifiedPointRuns/paid',run);
 await assert.rejects(x.economy.settleVerifiedPoints('bob','paid'),{status:404});
 const paid=await Promise.all([x.economy.settleVerifiedPoints('alice','paid'),x.economy.settleVerifiedPoints('alice','paid')]);
 assert.ok(paid.every(r=>r.reward===2&&r.coins===2));
 assert.equal(paid.filter(r=>r.alreadyClaimed).length,1);
 assert.equal(x.rows.get('users/bob').coins,0);
 assert.equal([...x.rows.keys()].filter(k=>k.startsWith('users/alice/ledger/points-')).length,1);
 assert.equal(x.rows.get(key).settlement.reward,2);
 x.advance(86400000);
 assert.equal((await x.economy.settleVerifiedPoints('alice','paid')).alreadyClaimed,true);
 assert.equal(x.rows.get('users/alice').coins,2);
});

test('only timely, server-versioned proof pays; points use existing daily cap and math rates do not change',async()=>{
 const x=setup();
 for(const [key,patch] of Object.entries({
  'client-only':{verification:undefined},'wrong-game':{gameId:'other-game'},'wrong-version':{versionId:'version-2'},
  'wrong-verifier':{verifierId:'other-verifier'},'late-proof':{expiresAt:x.clock()},
  'not-issued':{issuedAt:x.clock()+10},'wrong-proof-session':{proofSession:'not-ours'},'negative':{points:-500},
  'bad-points':{points:500.25}
 })){
  const {run,key:row}=verifiedPointRun(x,key,1000);
  if(Object.hasOwn(patch,'proofSession'))run.verification.sessionId=patch.proofSession;
  else if(Object.hasOwn(patch,'points'))run.verification.points=patch.points;
  else Object.assign(run,patch);
  x.rows.set(row,run);
  await assert.rejects(x.economy.settleVerifiedPoints('alice',key),{status:409});
 }
 assert.equal(x.rows.get('users/alice').coins,0);
 const quiz=await x.economy.startMath('alice','medium');
 x.advance(9000);
 assert.equal((await x.economy.claimMath('alice',quiz.sessionId,quiz.questions.map(([a,b])=>a*b))).reward,3);
 verifiedPointRun(x,'big-score',10000);
 assert.equal((await x.economy.settleVerifiedPoints('alice','big-score')).reward,12);
 verifiedPointRun(x,'cap',500);
 assert.equal((await x.economy.settleVerifiedPoints('alice','cap')).reward,0);
 verifiedPointRun(x,'expired-claim',500);
 x.advance(86400000);
 await assert.rejects(x.economy.settleVerifiedPoints('alice','expired-claim'),{status:409});
 assert.equal((await x.economy.settleVerifiedPoints('alice','cap')).reward,0);
 assert.equal(x.rows.get('users/alice').coins,15);
});

test('verified points combine across game titles without crediting a duplicate receipt or another account',async()=>{
 const x=setup();
 const a=verifiedPointRun(x,'runner-score',350);
 const b=verifiedPointRun(x,'snake-score',200);
 b.run.gameId=b.run.verification.gameId='snake';
 x.rows.set(b.key,b.run);
 const [first]=await Promise.all([
  x.economy.settleVerifiedPoints('alice','runner-score'),
  x.economy.settleVerifiedPoints('alice','runner-score')
 ]);
 assert.equal(first.pendingPoints,350); assert.equal(first.reward,0);
 await assert.rejects(x.economy.settleVerifiedPoints('bob','runner-score'),{status:404});
 const paid=await x.economy.settleVerifiedPoints('alice','snake-score');
 assert.equal(paid.pendingPoints,50);assert.equal(paid.reward,1);
 assert.equal((await x.economy.settleVerifiedPoints('alice','snake-score')).pendingPoints,50);
 assert.equal((await x.economy.claimBankedVerifiedPoints('bob')).pendingPoints,0);
 assert.equal((await x.economy.claimBankedVerifiedPoints('alice')).reward,0);
 assert.equal(x.rows.get('users/alice').coins,1);
});

test('cap defers banked points without discarding them; later bank claims only pay the carry once',async()=>{
 const x=setup();
 verifiedPointRun(x,'capped-run',8100);
 const first=await x.economy.settleVerifiedPoints('alice','capped-run');
 assert.equal(first.reward,15); assert.equal(first.pendingPoints,600);
 assert.equal((await x.economy.claimBankedVerifiedPoints('alice')).pendingPoints,600);
 x.advance(86400000);
 const claims=await Promise.all([x.economy.claimBankedVerifiedPoints('alice'),x.economy.claimBankedVerifiedPoints('alice')]);
 assert.deepEqual(claims.map(r=>r.reward).sort(),[0,1]);
 assert.ok(claims.every(r=>r.pendingPoints===100&&r.coins===16));
 assert.equal([...x.rows.keys()].filter(k=>k.startsWith('users/alice/ledger/points-')).length,2);
 const old=await x.economy.settleVerifiedPoints('alice','capped-run');
 assert.equal(old.pendingPoints,100);assert.equal(old.alreadyClaimed,true);assert.equal(old.coins,16);
 assert.throws(()=>parseRequest({body:{points:500000}},'claim-banked-verified-points'),{status:404});
});

test('MOG v2.1 stores prompt contract, reports advisory-only quality, and does not enable rewards',async()=>{
 const {CONTRACT_VERSION}=require('./mog-game-contract.cjs');
 const x=setup();x.add('alice',200);
 const m=createMog(x.db,x.economy,{clock:x.clock,env:{...env,MOG_PUBLICATION_ENABLED:'1'},provider:async()=>({html:HTML,model:'test'})});
 await m.build('alice',request());
 const path='users/alice/mogProjects/op1/versions/1',v=x.rows.get(path);
 assert.equal(v.sourceContract,CONTRACT_VERSION);
 const owned=await m.version('alice','op1',1);
 assert.equal(owned.quality.contract,CONTRACT_VERSION);
 assert.equal(owned.quality.runtimeVerified,false);
 assert.equal(owned.quality.verifiedRewards,false);
 await assert.rejects(m.version('bob','op1',1),{status:404});
 const withForm=HTML.replace('<canvas>','<form><input></form><canvas>');
 x.rows.set(path,{...v,html:withForm});
 await assert.rejects(m.submit('alice',postDetails),{status:409});
 x.rows.set(path,{...v,html:withForm,sourceContract:undefined});
 const published=await m.submit('alice',postDetails);
 assert.equal(published.status,'approved','previously saved valid games use the existing validation contract');
 assert.equal(x.rows.get('users/alice').coins,150);
});
