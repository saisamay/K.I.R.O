'use strict';

// Real Chromium Canvas / touch / shared console, with local proof verification.
// The production auth, portfolio routes and wallet are intentionally not wired here.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const rules=require('../Games/assets/engines/hidden-objects/engine.js');
const {MAX_ACTIONS,replayHiddenObjects}=require('../Backend/functions/verified-hidden-objects.cjs');
const token={sessionId:'local-proof',versionId:'1',gameId:'hidden-objects',seed:23456,level:1,
  sceneIndex:0,difficulty:'easy',maxActions:MAX_ACTIONS};
const assets=path.resolve(__dirname,'../Games/assets');
const files={
  '/core.js':'shared/core.js',
  '/console.js':'console/console.js',
  '/console.css':'console/console.css',
  '/hidden.js':'engines/hidden-objects/engine.js'
};
let evidence, score;
const server=http.createServer(async(req,res)=>{
  if (files[req.url]) {
    res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'application/javascript');
    return fs.createReadStream(path.join(assets,files[req.url])).pipe(res);
  }
  if (req.url==='/proof'&&req.method==='POST') {
    try {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(raw.length>8000)throw Error('Request too large');}
      evidence=JSON.parse(raw);
      assert.deepEqual(Object.keys(evidence),['actions']);
      score=replayHiddenObjects(rules,token,evidence.actions,Date.now()-token.issuedAt).points;
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({points:score,reward:0,pendingPoints:score}));
    } catch(err) {
      return res.writeHead(400).end(String(err));
    }
  }
  if (req.url!=='/') return res.writeHead(404).end();
  token.issuedAt=Date.now();
  token.expiresAt=token.issuedAt+rules.LIMIT[token.difficulty]*1000;
  res.setHeader('Content-Type','text/html');
  res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/console.css"><style>body{margin:0;background:#10151e;color:white}#mount{height:100dvh}</style>
    </head><body><main id="mount"></main>
    <script src="/core.js"></script><script src="/console.js"></script><script src="/hidden.js"></script>
    <script>
      const sdk={loadState(){throw Error('verified load is not allowed')},saveState(){throw Error('verified save is not allowed')}};
      const consoleApi=window.KiroConsole.create({game:{id:'hidden-objects',title:'Hidden Objects'},
        mount:document.querySelector('main'),sdk,verified:${JSON.stringify(token)},
        async submitVerifiedProof(proof){
          const r=await fetch('/proof',{method:'POST',body:JSON.stringify(proof)});
          if(!r.ok)throw Error(await r.text()); return r.json();
        }});
      consoleApi.open();
    </script></body></html>`);
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.getByRole('button',{name:'Start',exact:true}).tap();
    await page.locator('.kc[data-play-state=playing]').waitFor();
    await page.getByRole('button',{name:'Hint 4',exact:true}).tap();
    await page.getByRole('button',{name:'Hint 3',exact:true}).waitFor();
    await page.getByRole('button',{name:'Zoom',exact:true}).tap();
    await page.getByRole('button',{name:'Zoom out',exact:true}).tap();
    const canvas=page.locator('.ho-viewport canvas');
    const targets=rules.buildPlacements(token.sceneIndex,token.seed);
    for(const target of [{x:8,y:8},...targets]){
      await canvas.scrollIntoViewIfNeeded();
      const box=await canvas.boundingBox();
      await page.touchscreen.tap(box.x+box.width*target.x/rules.W, box.y+box.height*target.y/rules.H);
      if(target.id) await page.locator('.ho-chip.done').filter({hasText:target.label}).waitFor();
      else await page.locator('.ho-note').filter({hasText:/Nothing there/}).waitFor();
    }
    await page.locator('.kc-badge').filter({hasText:/verified points/}).waitFor();
    assert.equal(evidence.actions.length,targets.length+2);
    assert.equal(evidence.actions[0],'hint');
    assert.ok(score>500);
    assert.equal(await page.locator('.kc-result-stats b').innerText(),String(score));
    assert.deepEqual(errors,[]);
    console.log('PASS: real mobile-width Canvas touch, zoom, a miss and hint, all nine seeded hits, actual shared console and server-decoded proof');
  }finally{await browser.close();server.close();}
})().catch(e=>{server.close();console.error(e);process.exitCode=1;});
