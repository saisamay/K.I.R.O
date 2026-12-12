'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const {readFileSync}=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {RULES,issueDinoChallenge,validateDinoProof}=require('../Backend/functions/dino-proof.cjs');
const html=readFileSync(require('node:path').join(__dirname,'../AI-Game-Builder/assets/templates/dino-run.html'),'utf8');
const {validateNewPublicationSource}=require('../Backend/functions/mog-provider.cjs');
assert.ok(validateNewPublicationSource(html).includes('Dino Run'));
const server=http.createServer((req,res)=>{
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(req.url==='/game'?html:'<style>html,body,iframe{margin:0;width:100%;height:100%;border:0}</style><iframe sandbox="allow-scripts" src="/game"></iframe>');
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const registration={gameId:'dino-run-starter',versionId:'v1',sourceHash:'a'.repeat(64),verifierId:RULES};
  const {record,publicChallenge}=issueDinoChallenge('pilot',registration,{newSeed:()=>1,newId:()=> 'run-fixture'});
  await page.evaluate(challenge=>{
   const target=document.querySelector('iframe').contentWindow;
   window.proofs=[];
   addEventListener('message',e=>{if(e.source===target&&e.origin==='null'&&e.data?.type==='kiro:verified-run-finish')window.proofs.push(e.data.proof);});
   target.postMessage({type:'kiro:verified-run-config',challenge},'*');
  },publicChallenge);
  const frame=page.frameLocator('iframe');
  await frame.getByRole('button',{name:'Start verified run'}).tap();
  await frame.getByRole('button',{name:'Jump',exact:true}).tap();
  await frame.getByRole('button',{name:'Pause',exact:true}).tap();
  assert.deepEqual(await page.evaluate(()=>window.proofs),[],'non-terminal runs must not emit proof');
  await frame.getByRole('button',{name:'Resume',exact:true}).tap();
  await page.waitForFunction(()=>window.proofs.length===1);
  const [proof]=await page.evaluate(()=>window.proofs);
  assert.ok(proof.jumps.length>0,'true player input must be retained');
  assert.deepEqual(Object.keys(proof).sort(),['endTick','jumps']);
  assert.equal(await frame.locator('main').evaluate(()=>self.origin),'null');
  const verified=validateDinoProof('pilot','run-fixture',registration,record,proof);
  assert.equal(Number(await frame.locator('#score').textContent()),verified.score);
  await frame.getByRole('button',{name:'Play practice'}).tap();
  assert.deepEqual(await page.evaluate(()=>window.proofs),[proof]);
  assert.deepEqual(errors,[]);
  console.log('PASS Dino actual sandbox touchscreen trace, terminal-only proof, authoritative replay, and isolated practice fallback.');
 }finally{await browser.close();server.close();}
})().catch(error=>{server.close();console.error(error);process.exitCode=1;});
