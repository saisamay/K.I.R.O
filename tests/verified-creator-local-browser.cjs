'use strict';

// Deployment-shaped Android-width browser + real local Firebase Auth/Firestore.
// This test refuses live/staging projects. Test credentials and wallet are emulated.
const assert = require('node:assert/strict');
const path = require('node:path');
const {createRequire} = require('node:module');
const {randomUUID} = require('node:crypto');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
if (process.env.GCLOUD_PROJECT !== 'demo-kiro' ||
    process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8081' ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
    process.env.KIRO_VERIFIED_STARTERS !== '1' || process.env.KIRO_CREATOR_REWARDS !== '1' || process.env.MOG_PUBLICATION_ENABLED !== '1') {
  throw Error('Expected local loopback-only demo-kiro emulators with catalog enabled');
}
const req = createRequire(path.resolve(__dirname, '../Backend/functions/package.json'));
const {initializeApp, deleteApp} = req('firebase-admin/app');
const {getAuth} = req('firebase-admin/auth');
const {getFirestore} = req('firebase-admin/firestore');
const express = req('express');
const {createHandler} = require('../Backend/functions/handler.cjs');
const {createStarterFactory} = require('../Backend/functions/verified-starter-bootstrap.cjs');
const {seededWaterSort,replayWaterSort}=require('../Backend/functions/verified-water-sort.cjs');
const {createWordReplay}=require('../Backend/functions/verified-word-connect.cjs');
const water=require('../Games/assets/engines/water-sort/rules.js');
const words=require('../Games/assets/engines/word-connect/rules.js');
const math=require('../Games/assets/engines/multiplication-master/rules.js');
const {createMathReplay}=require('../Backend/functions/verified-multiplication.cjs');

async function main() {
  const project = initializeApp({projectId:'demo-kiro'});
  const auth = getAuth(project), db = getFirestore(project);
  const web = express();
  web.post('/api/online/:route', express.json({verify:(req,res,buf)=>{req.rawBody=buf;}}),
    createHandler({db,auth,verifiedFactory:createStarterFactory()}));
  const dir = path.resolve(__dirname, '../Backend/public');
  web.get('/', (req,res) => res.sendFile(path.join(dir, 'scroll.html')));
  web.use(express.static(dir));
  const server = await new Promise(resolve => { const s = web.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    async function setup() {
      const email = 'sudoku-' + randomUUID() + '@example.test', password = 'Test-only-' + randomUUID();
      const {uid} = await auth.createUser({email,password,emailVerified:true});
      const login = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
        {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
      assert.equal(login.status,200);
      const account = {email,password,uid,token:(await login.json()).idToken};
      await call(account,'onboarding-complete',{username:'qa_'+randomUUID().replace(/-/g,'').slice(0,18),firstName:'Sudoku',lastName:'Tester'});
      return account;
    }
    async function call(account,route,body={},expected=200) {
      const headers = {'content-type':'application/json'};
      if (account) headers.authorization = 'Bearer ' + account.token;
      const result = await fetch(origin+'/api/online/'+route,{method:'POST',headers,body:JSON.stringify(body)});
      const value = await result.json();
      assert.equal(result.status,expected,route+' '+JSON.stringify(value));
      return value;
    }
    const owner = await setup(), peer = await setup();
    const account = db.collection('users').doc(owner.uid);
    const startCoins = (await call(owner,'wallet-summary')).coins;
    const coverJpeg=require('../Backend/functions/game-cover.fixture.cjs');
    const declaration={title:'Aurora Runner'};
    await db.collection('gameCategories').doc('arcade').set({name:'Arcade'});
    const operationId=randomUUID(),prompt='Make a neon dino runner called "Aurora Runner"';
    await call(owner,'mog-template-draft',{operationId,prompt:'Make a forest runner with double jump'},400);
    await call(owner,'mog-template-draft',{operationId,prompt,declaration:{}},400);
    const project=await call(owner,'mog-template-draft',{operationId,prompt});
    assert.deepEqual(await call(owner,'mog-template-draft',{operationId,prompt}),project);
    await call(owner,'mog-template-draft',{operationId,prompt:'Make a sunset runner'},409);
    const studio=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    studio.setDefaultTimeout(14000);
    await studio.goto(origin+'/scroll.html');
    await studio.locator('#email').fill(owner.email);
    await studio.locator('#password').fill(owner.password);
    await studio.locator('#auth-submit').tap();
    const studioSkip=studio.getByRole('button',{name:'Skip for now',exact:true});
    if(await Promise.race([studioSkip.waitFor().then(()=>true),studio.locator('.home-feed').waitFor().then(()=>false)]))await studioSkip.tap();
    await studio.locator('.home-feed').waitFor();
    await studio.evaluate(()=>window.KiroNavigate('mog'));
    await studio.getByRole('button',{name:'Build from a prompt · free',exact:true}).tap();
    await studio.getByLabel('Guided game prompt').fill('Make a forest dino runner called "Fern Circuit"');
    const studioResponse=studio.waitForResponse(r=>r.url().endsWith('/mog-template-draft'));
    await studio.getByRole('button',{name:'Build private draft',exact:true}).tap();
    const draftResponse=await studioResponse,studioDraft=await draftResponse.json();
    assert.equal(draftResponse.status(),200,JSON.stringify(studioDraft));
    assert.match((await call(owner,'mog-version',{projectId:studioDraft.projectId,version:1})).html,/<title>Fern Circuit<\/title>/);
    await studio.close();
    const privateDraft=await call(owner,'mog-version',{projectId:project.projectId,version:1});
    assert.match(privateDraft.html,/Aurora Runner/);
    assert.doesNotMatch(privateDraft.html,/kiro:verified-run-finish/);
    await call(peer,'mog-version',{projectId:project.projectId,version:1},404);
    const posted=await call(owner,'mog-submit',{projectId:project.projectId,version:1,title:declaration.title,
      description:'An original runner by a test creator.',categoryId:'arcade',coverJpeg});
    const published=await call(peer,'catalog-detail',{gameId:posted.gameId});
    assert.equal(published.game.verifiedCreator,true);
    assert.equal(published.game.id,posted.gameId);
    assert.equal((await call(owner,'wallet-summary')).coins,startCoins);
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(14000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/scroll.html');
    await page.locator('#email').fill(peer.email);
    await page.locator('#password').fill(peer.password);
    await page.locator('#auth-submit').tap();
    const skip=page.getByRole('button',{name:'Skip for now',exact:true});
    const gate=await Promise.race([skip.waitFor().then(()=>true),page.locator('.home-feed').waitFor().then(()=>false)]);
    if(gate)await skip.tap();
    await page.locator('.home-feed').waitFor();
    await page.locator('#tabs').getByRole('button',{name:'Discover',exact:true}).tap();
    const dialog=page.locator('#game-dialog');
    await page.locator('.kiro-discover-results').getByRole('button',{name:declaration.title,exact:true}).tap();
    const starts=page.waitForResponse(r=>r.url().endsWith('/verified-play-start')).catch(e=>e);
    await dialog.getByRole('button',{name:'Start verified round',exact:true}).tap();
    const start=await starts;if(start instanceof Error)throw start;
    const {challenge}=await start.json();
    assert.equal(start.status(),200,JSON.stringify(challenge));
    assert.equal(challenge.gameId,posted.gameId);
    const frame=dialog.frameLocator('iframe');
    await frame.getByRole('button',{name:'Start verified run',exact:true}).tap();
    const paid=await page.waitForResponse(r=>r.url().endsWith('/verified-play-finish'));
    assert.equal(paid.status(),200,await paid.text());
    const proof=paid.request().postDataJSON();
    const result=(await paid.json()).result;
    const {replayDino}=require('../Backend/functions/dino-proof.cjs');
    assert.equal(result.points,replayDino(challenge.seed,proof.proof).score);
    assert.ok(result.points>0);
    assert.deepEqual(await frame.locator('body').evaluate(()=>[self.origin,typeof window.gameHost]),['null','undefined']);
    assert.equal((await call(peer,'verified-play-finish',proof)).result.alreadyClaimed,true);
    await call(owner,'verified-play-finish',proof,404);
    await call(peer,'verified-play-finish',{...proof,proof:{...proof.proof,score:50000}},400);
    await dialog.getByRole('button',{name:'Close game',exact:true}).tap();
    assert.deepEqual(errors,[]);
    console.log('PASS: private creator draft, approved publication, real shared player, exact server replay, wallet carry, isolated source and idempotent retry.');
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await deleteApp(project);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
