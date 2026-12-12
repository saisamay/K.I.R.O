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
    process.env.KIRO_VERIFIED_STARTERS !== '1' || process.env.KIRO_VERIFIED_SUDOKU !== '1') {
  throw Error('Expected local loopback-only demo-kiro emulators with Sudoku enabled');
}
const req = createRequire(path.resolve(__dirname, '../Backend/functions/package.json'));
const {initializeApp, deleteApp} = req('firebase-admin/app');
const {getAuth} = req('firebase-admin/auth');
const {getFirestore} = req('firebase-admin/firestore');
const express = req('express');
const {createHandler} = require('../Backend/functions/handler.cjs');
const {createStarterFactory} = require('../Backend/functions/verified-starter-bootstrap.cjs');
const {seededSudoku} = require('../Backend/functions/verified-sudoku.cjs');
const rules = require('../Games/assets/engines/sudoku/rules.js');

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
    const game = db.collection('games').doc('sudoku');
    await game.set({status:'approved',source:'builtin',ownerUid:peer.uid,activeVersionId:'1',publishedAt:Date.now(),
      title:'Sudoku',description:'Restore a 9×9 grid.',categoryId:'puzzle',genre:'Puzzle',icon:'▦',color:'#3f4f9e'});
    await game.collection('versions').doc('1').set({gameId:'sudoku',versionNumber:1,
      runtimeEntry:'bundled-v2:sudoku',config:{engine:'v2',gameId:'sudoku'}});
    assert.ok((await call(owner,'verified-game-status')).games.some(g => g.gameId === 'sudoku' && g.builtin));
    await call(null,'verified-game-status',{},401);
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {if(process.env.KIRO_DEBUG) console.log('console',m.text().slice(0,300));});
    let lastProof, dropped = false;
    await page.route('**/api/online/verified-play-finish', async route => {
      lastProof = route.request().postDataJSON();
      if (dropped) return route.continue();
      // The server commits, but the browser loses the first response. The same
      // explicit Retry must show the settled receipt without a second payout.
      const upstream = await route.fetch();
      assert.equal(upstream.status(),200,await upstream.text());
      dropped = true;
      await route.abort();
    });
    await page.goto(origin+'/scroll.html');
    await page.locator('#email').fill(owner.email);
    await page.locator('#password').fill(owner.password);
    await page.locator('#auth-submit').tap();
    const skip = page.getByRole('button',{name:'Skip for now',exact:true});
    const gate = await Promise.race([skip.waitFor().then(()=>true),page.locator('.home-feed').waitFor().then(()=>false)]);
    if (gate) await skip.tap();
    await page.locator('.home-feed').waitFor();
    const dialog = page.locator('#game-dialog');
    await page.locator('#tabs').getByRole('button',{name:'Discover',exact:true}).tap();
    await page.locator('.kiro-discover-results').getByRole('button',{name:'Sudoku',exact:true}).tap();

    let total = 0;
    const sessions = new Set();
    for (let i = 0; i < 6 && total < 500; i++) {
      const starts = page.waitForResponse(r => r.url().endsWith('/verified-play-start'));
      await dialog.getByRole('button',{name:'Start verified round',exact:true}).tap();
      const {challenge} = await (await starts).json();
      assert.equal(challenge.versionId,'1');
      assert.ok(!sessions.has(challenge.sessionId));
      sessions.add(challenge.sessionId);
      await dialog.locator('.kc[data-play-state=playing]').waitFor();
      assert.equal(await dialog.getByRole('button',{name:'Daily challenge',exact:true}).isVisible(),false);
      assert.equal(await dialog.getByRole('button',{name:'Restart',exact:true}).isVisible(),false);
      const p = rules.generate(challenge.difficulty,seededSudoku(challenge.seed));
      assert.deepEqual(await dialog.locator('.sd-cell.given').evaluateAll(c=>c.map(x=>Number(x.dataset.index))),
        p.givens.flatMap((digit,index)=>digit?[index]:[]));
      if (!i) {
        await call(peer,'verified-play-finish',{gameId:'sudoku',sessionId:challenge.sessionId,proof:{actions:[['digit',0,1]]}},404);
        await call(owner,'verified-play-finish',{gameId:'sudoku',sessionId:challenge.sessionId,proof:{score:999999}},400);
        await call(owner,'verified-play-finish',{gameId:'sudoku',sessionId:challenge.sessionId,proof:{actions:[['digit',0,1]]}},409);
        await dialog.getByRole('button',{name:'Hint',exact:true}).tap();
        await dialog.getByRole('button',{name:'Undo',exact:true}).tap();
      }
      for (let j=0;j<81;j++) {
        if (p.givens[j]) continue;
        await dialog.locator('.sd-cell[data-index="'+j+'"]').tap();
        await page.keyboard.press(String(p.solution[j]));
      }
      if (!i) await dialog.getByRole('button',{name:'Retry verification',exact:true}).tap();
      await dialog.locator('.kc-badge').filter({hasText:/verified points .* banked/}).waitFor();
      assert.deepEqual(Object.keys(lastProof).sort(),['gameId','proof','sessionId']);
      assert.deepEqual(Object.keys(lastProof.proof),['actions']);
      if (!i) {
        assert.equal(lastProof.proof.actions[0][0],'hint');
        assert.equal(lastProof.proof.actions[1],'undo');
      }
      const run = (await account.collection('verifiedPointRuns').doc(challenge.sessionId).get()).data();
      assert.equal(run.verification.points,rules.scoreForWin(challenge.difficulty,0,0,run.verification.elapsedSeconds));
      total += run.verification.points;
      assert.equal(run.settlement.reward,total>=500?1:0);
      const retry = (await call(owner,'verified-play-finish',lastProof)).result;
      assert.equal(retry.alreadyClaimed,true);
      assert.equal(retry.pendingPoints,total%500);
      if (total<500) await dialog.getByRole('button',{name:'New verified round',exact:true}).tap();
    }
    assert.ok(total>=500 && total<1000);
    assert.equal((await account.get()).data().coins,startCoins+1);
    assert.equal((await account.collection('ledger').get()).docs.filter(x=>x.data().reason==='Verified game points').length,1);
    await dialog.getByRole('button',{name:'Close game',exact:true}).tap();
    await page.locator('.kiro-discover-results').getByRole('button',{name:'Sudoku',exact:true}).tap();
    await dialog.getByRole('button',{name:'Start',exact:true}).tap();
    await dialog.getByRole('button',{name:'Daily challenge',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: browser shared player + real loopback Auth/API/Firestore, '+sessions.size+
      ' Sudoku rounds yielded '+total+' verified points and exactly one emulator coin; terminal retry was idempotent.');
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await deleteApp(project);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
