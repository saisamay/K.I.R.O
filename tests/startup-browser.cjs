'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {server} = require('../server.cjs');
const samples = Number(process.env.KIRO_SAMPLES || 1);
const accessDeclaration = /async function access\(next,[^\n]+\)\s*\{/;
const scrollSource = fs.readFileSync('Android-App/app/src/main/assets/scroll.js', 'utf8');
assert.match(scrollSource, accessDeclaration, 'Startup instrumentation must attach to access()');
const source = scrollSource
  .replace(accessDeclaration, '$&window.entries++;')
  .replace('function gateReset(){', '$&window.resets++;');

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.route('**/scroll.js', route => route.fulfill({contentType:'text/javascript', body:source}));
    await page.route('**/backend-mode.js', route => route.fulfill({
      contentType:'text/javascript', body:'window.KiroHosted=true;window.entries=window.resets=0;'
    }));
    await page.route('**/scroll-firebase.js', route => route.fulfill({
      contentType:'text/javascript', body:`
        const flow=location.search.slice(1);
        const account={uid:'fixture',verified:true,totp:false};
        window.requests=[];
        export const cloudAuth={
          ready:async()=>flow==='password'?null:flow==='totp'?{challenge:true,factors:[{uid:'demo',name:'Fixture'}]}:account,
          open:async()=>account,
          resolveTotp:async()=>({...account,totp:true}),
          cancelTotp:async()=>{},
          async api(path,body){
            const start=performance.now();
            const response=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});
            const text=await response.text();
            requests.push({path,ms:performance.now()-start,bytes:text.length});
            return JSON.parse(text);
          }
        };`
    }));
    const fixtureCatalogue={games:[{id:'sudoku',ownerUid:'fixture-owner',creatorUsername:'kiro',creatorName:'Kiro',title:'Sudoku',description:'Fixture puzzle',categoryId:'puzzle',genre:'Puzzle',icon:'S',color:'#3f4f9e',thumbnailUrl:null,source:'builtin',publishedAt:1,playCount:0,activeVersionId:'1',runtimeEntry:'bundled-v2:sudoku'}],nextCursor:null};
    let complete;
    await page.route('**/fixture/*', async route => {
      const key = route.request().url().split('/').pop();
      const {includeCatalog,compact,withCatalog} = JSON.parse(route.request().postData() || '{}');
      const result = {
        'session-bootstrap':complete ? {complete,uid:'fixture',profile:{name:'Test'},
          catalog:includeCatalog && !compact ? fixtureCatalogue : undefined} : {complete},
        'home-data':{uid:'fixture',catalog:withCatalog?fixtureCatalogue:undefined,saved:{items:[],nextCursor:null},published:[]},
        'wallet-summary':{coins:0,dayResetsAt:Date.now()+86400000},
        'call-current':{enabled:false}
      };
      if(key==='session-bootstrap'){
        assert.equal(await page.locator('#shell').isVisible(),false);
        if(['?cold','?password','?totp'].includes(new URL(page.url()).search)){
          assert.equal(includeCatalog,true,'Cold login must fetch the first catalogue in bootstrap');
          assert.notEqual(compact,true);
        }
      }
      if(key==='home-data'){
        assert.equal(await page.locator('#shell').isVisible(),true);
        // No catalogue dependency in the second request on a normal cold start.
        assert.equal(Boolean(withCatalog),page.url().endsWith('?stale'));
        assert.equal(await page.getByRole('button',{name:'Play Sudoku',exact:true}).isVisible(),true);
      }
      await route.fulfill({json:result[key] || {}});
    });
    const rows=[];
    for(let i=0;i<samples;i++){
      for(const flow of ['cold','warm','password','onboard']){
        complete=flow!=='onboard';
        if(flow!=='warm' && page.url()!== 'about:blank')await page.evaluate(()=>localStorage.clear());
        await page.goto(origin+'/scroll.html?'+flow);
        if(flow==='password'){
          await page.fill('#email','fixture@example.test');
          await page.fill('#password','fixture-only');
          await page.click('#auth-submit');
        }
        if(flow==='onboard'){
          const skip=page.getByRole('button',{name:'Skip for now'});
          await skip.waitFor();
          await skip.click();
          await page.waitForSelector('#onboard-username');
        }else{
          await page.waitForFunction(()=>requests.some(r=>r.path==='call-current') &&
            (location.search==='?warm'||requests.some(r=>r.path==='wallet-summary')));
        }
        rows.push(await page.evaluate(flow=>({flow,entries,resets,requests,
          ...window.KiroLoginMetrics}),flow));
      }
    }
    // The profile form grants no access. Only a fresh, successful bootstrap can open Home.
    assert.equal(await page.locator('#shell').isVisible(),false);
    await page.fill('#onboard-firstName','Test');
    await page.fill('#onboard-lastName','Player');
    await page.fill('#onboard-username','test_player');
    complete=true;
    await page.getByRole('button',{name:'Continue'}).click();
    await page.waitForSelector('#shell:visible');
    assert.deepEqual(await page.evaluate(()=>requests.map(r=>r.path).filter(p=>p==='session-bootstrap'||p==='onboarding-complete').slice(-2)),
      ['onboarding-complete','session-bootstrap']);
    await page.evaluate(()=>window.dispatchEvent(new Event('kiro-session-lost')));
    await page.waitForSelector('#login:visible');
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('kiro:content:'))),false);
    await page.goto(origin+'/scroll.html?cold');
    await page.waitForFunction(()=>requests.some(r=>r.path==='wallet-summary'));
    await page.evaluate(()=>{
      const key=Object.keys(localStorage).find(k=>k.startsWith('kiro:content:'));
      const record=JSON.parse(localStorage.getItem(key));
      record.catalog.time-=65000;
      record.home.time-=65000;
      localStorage.setItem(key,JSON.stringify(record));
    });
    await page.goto(origin+'/scroll.html?stale');
    await page.waitForFunction(()=>requests.some(r=>r.path==='call-current'));
    assert.deepEqual(await page.evaluate(()=>requests.map(r=>r.path).sort()),
      ['call-current','home-data','session-bootstrap']);
    await page.route('**/fixture/session-bootstrap',route=>route.abort(),{times:1});
    await page.goto(origin+'/scroll.html?warm');
    await page.getByRole('heading',{name:'Connection unavailable'}).waitFor();
    assert.equal(await page.locator('#shell').isVisible(),false);
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForSelector('#shell:visible');
    await page.evaluate(()=>localStorage.clear());
    await page.goto(origin+'/scroll.html?totp');
    await page.locator('[autocomplete="one-time-code"]').fill('000000');
    await page.getByRole('button',{name:'Verify and log in'}).click();
    await page.waitForFunction(()=>requests.some(r=>r.path==='home-data'));
    assert.equal(await page.evaluate(()=>requests.filter(r=>r.path==='session-bootstrap').length),1);
    for(const flow of ['cold','warm','password','onboard']){
      const group=rows.filter(r=>r.flow===flow);
      const stats=values=>{
        values.sort((a,b)=>a-b);
        return [values.length,...[0.5,0.95].map(p=>values[Math.ceil(p*values.length)-1])];
      };
      const metrics={};
      for(const name of ['restoreMs','firebaseMs','verifiedToHomeMs','interactiveHomeMs']){
        metrics[name]=stats(group.map(row=>row[name]).filter(Number.isFinite));
      }
      for(const name of ['session-bootstrap','home-data']){
        metrics[name]=stats(group.flatMap(row=>row.requests.filter(r=>r.path===name).map(r=>r.ms)));
      }
      const shapes=new Set(group.map(row=>JSON.stringify([row.entries,row.resets,
        row.requests.map(r=>r.path+'='+r.bytes).sort()])));
      console.log(flow,JSON.stringify(metrics),[...shapes]);
    }
    for(const row of rows){
      assert.equal(row.requests.filter(r=>r.path==='session-bootstrap').length,1,row.flow);
      assert.equal(row.resets,row.flow==='password'?1:0,row.flow);
      if(row.flow==='onboard')assert.equal(row.entries,1);
      assert.equal(row.requests.some(r=>r.path==='home-data'),['cold','password'].includes(row.flow));
    }
  }finally{await browser.close();server.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
