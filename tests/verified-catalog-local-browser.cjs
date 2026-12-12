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
    process.env.KIRO_VERIFIED_STARTERS !== '1' || process.env.KIRO_VERIFIED_BUILTINS !== '1') {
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
    const games={'2048':'2048','water-sort':'Water Sort','word-connect':'Word Connect','match-three':'Match Three',
      'color-flow':'Color Flow',snake:'Snake','connect-four':'Connect Four','tic-tac-toe':'Tic Tac Toe',
      'block-puzzle':'Block Puzzle','tower-stack':'Tower Stack','multiplication-master':'Multiplication Master',
      chess:'Chess','bubble-shooter':'Bubble Shooter','hidden-objects':'Hidden Objects'};
    for(const [gid,title] of Object.entries(games)){
      const game=db.collection('games').doc(gid);
      await game.set({status:'approved',source:'builtin',ownerUid:peer.uid,activeVersionId:'1',publishedAt:Date.now(),
        title,description:'Reward test fixture',categoryId:'puzzle',genre:'Puzzle',icon:'▦',color:'#3f4f9e'});
      await game.collection('versions').doc('1').set({gameId:gid,versionNumber:1,
        runtimeEntry:'bundled-v2:'+gid,config:{engine:'v2',gameId:gid}});
    }
    const status=await call(owner,'verified-game-status');
    for(const gid of Object.keys(games)){
      assert.ok(status.games.some(x=>x.gameId===gid&&x.builtin),gid);
      const {challenge}=await call(owner,'verified-play-start',{gameId:gid,operationId:randomUUID()});
      assert.equal(challenge.gameId,gid);
      assert.equal(challenge.versionId,'1');
      assert.match(challenge.sourceHash,/^[a-f0-9]{64}$/);
    }
    await call(null,'verified-game-status',{},401);
    await call(owner,'math-start',{difficulty:'easy'},409);
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/scroll.html');
    await page.locator('#email').fill(owner.email);
    await page.locator('#password').fill(owner.password);
    await page.locator('#auth-submit').tap();
    const skip=page.getByRole('button',{name:'Skip for now',exact:true});
    const gate=await Promise.race([skip.waitFor().then(()=>true),page.locator('.home-feed').waitFor().then(()=>false)]);
    if(gate)await skip.tap();
    await page.locator('.home-feed').waitFor();
    await page.locator('#tabs').getByRole('button',{name:'Discover',exact:true}).tap();
    const dialog=page.locator('#game-dialog');
    let total=0;
    const resultRoute='/verified-play-finish';
    for(const gid of ['water-sort','word-connect','multiplication-master']){
      await page.locator('.kiro-discover-results').getByRole('button',{name:games[gid],exact:true}).tap();
      const starts=page.waitForResponse(r=>r.url().endsWith('/verified-play-start'));
      await dialog.getByRole('button',{name:'Start verified round',exact:true}).tap();
      const {challenge}=await (await starts).json();
      await dialog.locator('.kc[data-play-state=playing]').waitFor();
      console.log('Playing '+gid+' through the hosted player');
      const done=page.waitForResponse(r=>r.url().endsWith(resultRoute),{timeout:35000}).catch(e=>e);
      let expected;
      if(gid==='water-sort'){
       const state=water.generate(challenge.level,challenge.difficulty,seededWaterSort(challenge.seed));
       const basic=water.solve(state.tubes,4,60000).map(a=>a.slice(0,2));
       expected=replayWaterSort(water,challenge,basic).points;
       for(const [a,b] of basic){for(const i of [a,b])await dialog.getByRole('button',{name:new RegExp('^Tube '+(i+1)+',')}).tap();}
      }else if(gid==='multiplication-master'){
       const questions=math.generateSet(challenge.difficulty,10,challenge.seed);
       const answers=questions.map(q=>q.answer);
       expected=createMathReplay(math)(challenge,answers).points;
       for(const [i,a] of answers.entries()){
        console.log('Math question '+(i+1)+': '+questions[i].text);
        await dialog.locator('.mm-prompt[aria-label='+JSON.stringify(questions[i].text+' equals what?')+']').waitFor({timeout:3500}).catch(async e=>{
          console.log('Visible math panel:',(await dialog.innerText()).slice(0,650),'browser errors:',errors);throw e;
        });
        await dialog.getByRole('button',{name:'Answer '+a,exact:true}).tap();
       }
      }else{
       const puzzle=words.levelFor(challenge.level,challenge.difficulty);
       expected=createWordReplay(words)(challenge,puzzle.words).points;
       for(const word of puzzle.words){
        for(const char of word)await dialog.locator('.wc-letter:not(.sel)').getByText(char.toUpperCase(),{exact:true}).first().tap();
        await dialog.getByRole('button',{name:'Submit',exact:true}).tap();
       }
      }
      const response=await done;if(response instanceof Error)throw response;
      const posted=response.request().postDataJSON();
      const body=await response.json();assert.equal(response.status(),200,JSON.stringify(body));
      total+=expected;
      assert.equal(body.result.points,expected);
      assert.equal(body.result.pendingPoints,total%500);
      assert.equal(body.result.coins,startCoins+Math.floor(total/500));
      assert.equal((await call(owner,'verified-play-finish',posted)).result.alreadyClaimed,true);
      await dialog.getByRole('button',{name:'Close game',exact:true}).tap();
    }
    assert.equal((await account.get()).data().coins,startCoins+Math.floor(total/500));
    assert.deepEqual(errors,[]);
    console.log('PASS: catalog challenges issue on real loopback Firebase; Water Sort, Word Connect and Multiplication Master settle '+total+' shared points through the browser.');
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await deleteApp(project);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
