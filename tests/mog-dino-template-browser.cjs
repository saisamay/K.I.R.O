'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {TEMPLATE,createDinoCreatorTemplate}=require('../Backend/functions/mog-dino-template.cjs');
const {createDinoSimulation}=require('../Backend/functions/dino-fixed-runtime.cjs');

const built=createDinoCreatorTemplate().build({ownerUid:'creator',projectId:'project',gameId:'mog-x',versionId:'1'},{
 rulesetId:TEMPLATE.rulesetId,rulesetVersion:'v1',title:'Canopy Dash',instructions:'Jump over the obstacles.',
 art:{background:'#234421',palette:['#d09c22'],sprite:['..0000..','.000000.','00000000','00000000','00000000','00000000','.000000.','..0000..']},
 levels:[{presetId:'district',name:'Fern District',instructions:'Watch the track.'}]
});
const replay=createDinoSimulation(TEMPLATE.previewSeed);
while(!replay.snapshot().finish)replay.step(false);
const expected=String(replay.snapshot().score);
const server=http.createServer((req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.url==='/play')return res.end(built.artifact.html);
 res.end('<style>html,body,iframe{margin:0;width:100%;height:100%;border:0}</style><iframe title="Creator game" sandbox="allow-scripts" src="/play"></iframe>');
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const [width,height] of [[320,568],[390,844],[844,390]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const game=page.frameLocator('iframe');
  await game.getByRole('heading',{name:'Canopy Dash',exact:true}).waitFor();
  await game.getByText('Fern District',{exact:true}).waitFor();
  await game.getByText(/Watch the track/).waitFor();
  await game.getByRole('button',{name:'Start',exact:true}).tap();
  await game.getByRole('status').getByText(/Practice result only/).waitFor({timeout:8500});
  assert.equal(await game.locator('#score').textContent(),expected);
  await game.getByRole('button',{name:'Try again',exact:true}).tap();
  await game.getByRole('button',{name:'Jump',exact:true}).tap();
  await game.getByRole('status').getByText('Jumping.',{exact:true}).waitFor();
  await game.getByRole('button',{name:'Pause',exact:true}).tap();
  const frozen=await game.locator('#score').textContent();
  await page.waitForTimeout(175);
  assert.equal(await game.locator('#score').textContent(),frozen);
  const dims=await game.locator('main').evaluate(m=>({
   screen:innerWidth,doc:document.documentElement.scrollWidth,body:m.querySelector('footer').getBoundingClientRect().bottom,h:innerHeight,
   tap:m.querySelector('button').getBoundingClientRect().height,sandbox:self.origin==='null'
  }));
  assert.ok(dims.doc<=dims.screen+1&&dims.body<=dims.h+1&&dims.tap>=44&&dims.sandbox,JSON.stringify(dims));
  assert.deepEqual(errors,[]);
  console.log('PASS creator Dino '+width+'x'+height+': custom display, fixed replay parity '+expected+', touch, restart, pause, isolated origin');
  await page.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{server.close();console.error(e);process.exitCode=1});
