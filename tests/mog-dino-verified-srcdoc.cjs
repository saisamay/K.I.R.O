'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {CSP_SCRIPT,createVerifiedDinoCreatorFrame}=require('../Backend/functions/mog-dino-verified-frame.cjs');
const {issueDinoChallenge,validateDinoProof}=require('../Backend/functions/dino-proof.cjs');
const built=createVerifiedDinoCreatorFrame().build({ownerUid:'o',projectId:'p',gameId:'mog-'+ 'a'.repeat(64),versionId:'1'},{
 rulesetId:'dino-run-starter',rulesetVersion:'v1',title:'Wild runner',instructions:'Jump.',
 art:{background:'#27371b',palette:['#47f65d'],sprite:Array(8).fill('00000000')},
 levels:[{presetId:'district',name:'Fern lane',instructions:'Avoid obstacles.'}]
});
const scope={gameId:built.registration.gameId,versionId:built.registration.versionId,verifierId:'dino-fixed-v1',sourceHash:built.artifact.sourceHash};
const startedAt=Date.now();
const {record,publicChallenge}=issueDinoChallenge('u',scope,{clock:()=>startedAt,newSeed:()=>72,newId:()=>'browser-proof'});
const challenge={...publicChallenge,bindingHash:built.registration.bindingHash};
const server=http.createServer((_,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' '"+CSP_SCRIPT+"'; style-src 'unsafe-inline'; frame-src 'self'; object-src 'none'");
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.end('<style>html,body{margin:0}iframe{width:100%;height:100vh;border:0}</style>');
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 const gate=await page.evaluate(async ({html,pin})=>{
  const sum=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(await sum(html+'tamper')===pin||await sum(html)!==pin)return false;
  const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');
  window.addEventListener('message',e=>{if(e.source===f.contentWindow&&e.origin==='null')window.proofPacket=e.data;});
  f.srcdoc=html;document.body.append(f);return true;
 },{html:built.artifact.html,pin:scope.sourceHash});
 assert.equal(gate,true);
 const game=page.frameLocator('iframe');await game.getByRole('heading',{name:'Wild runner'}).waitFor();
 const send=packet=>page.evaluate(p=>document.querySelector('iframe').contentWindow.postMessage(p,'*'),packet);
 await send({type:'kiro:verified-run-config',challenge,approvedSourceHash:'b'.repeat(64)});
 await game.getByRole('button',{name:'Start',exact:true}).waitFor();
 await send({type:'kiro:verified-run-config',challenge:{...challenge,bindingHash:'0'.repeat(64)},approvedSourceHash:challenge.sourceHash});
 await game.getByRole('button',{name:'Start',exact:true}).waitFor();
 await send({type:'kiro:verified-run-config',challenge,approvedSourceHash:challenge.sourceHash});
 await game.getByRole('button',{name:'Start verified run',exact:true}).tap();
 await game.getByRole('button',{name:'Jump',exact:true}).tap();
 await page.waitForFunction(()=>window.proofPacket?.type==='kiro:verified-run-finish',{},{timeout:9000});
 const message=await page.evaluate(()=>window.proofPacket);
 assert.deepEqual(Object.keys(message).sort(),['proof','type']);
 assert.deepEqual(Object.keys(message.proof).sort(),['endTick','jumps']);
 assert.equal(message.proof.jumps.length,1);
 const r=validateDinoProof('u',record.sessionId,scope,record,message.proof,{clock:()=>startedAt+60000});
 assert.equal(await game.locator('#score').textContent(),String(r.score));
 assert.equal(await game.locator('main').evaluate(()=>self.origin),'null');
 assert.deepEqual(errors,[]);
 console.log('PASS source digest gate, inherited pinned CSP in sandbox srcdoc, source/version claim binding, jump-only proof and authoritative score parity: '+r.score);
 }finally{await browser.close();server.close();}
})().catch(err=>{server.close();console.error(err);process.exitCode=1;});
