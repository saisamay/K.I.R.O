'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {decorate}=require('../AI-Game-Builder/assets/starter-visuals.js');
const {approved}=require('../Backend/functions/verified-starter-bootstrap.cjs');
const {validatePublicationSource}=require('../Backend/functions/mog-provider.cjs');
const hash=(str,encoding='hex')=>createHash('sha256').update(str).digest(encoding);
const scripts=html=>[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const raw=id=>readFileSync(resolve(__dirname,'../AI-Game-Builder/assets/templates/'+approved[id].file),'utf8');
const screenshot=process.env.KIRO_STARTER_SCREENSHOTS;

async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [id,name] of [['dino-run-starter','dino'],['canopy-climb','canopy']]){
   const original=raw(id),html=await decorate(id,original);
   assert.equal(hash(original),approved[id].sourceHash,'reviewed source bytes changed');
   assert.notEqual(hash(html),hash(original),'presentation must be visibly distinct');
   assert.deepEqual(scripts(html),scripts(original),'gameplay/replay script bytes changed');
   assert.ok(validatePublicationSource(html).includes('data-kiro-starter-visual'));
   await assert.rejects(decorate(id,original+' '),/approved visual source/);
   await assert.rejects(decorate(id==='canopy-climb'?'dino-run-starter':'canopy-climb',original),/approved visual source/);
   await assert.rejects(decorate('some-user-game',original),/unavailable/);
   const pins=scripts(original).map(code=>"'sha256-"+hash(code,'base64')+"'");
   for(const [width,height] of [[320,568],[375,500],[390,844],[844,390]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
    await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src '+pins.join(' ')+'; style-src \'unsafe-inline\'; frame-src \'self\'"><style>html,body{margin:0}iframe{width:100vw;height:100vh;display:block;border:0}</style><iframe title="Reviewed game" sandbox="allow-scripts"></iframe>');
    await page.locator('iframe').evaluate((f,source)=>{f.srcdoc=source;},html);
    const frame=page.frameLocator('iframe');await frame.locator('main').waitFor();
    const metrics=await frame.locator('main').evaluate(m=>{
     const canvas=m.querySelector('canvas'),board=m.querySelector('.board'),ctl=m.querySelector('footer,.controls');
     const b=x=>x.getBoundingClientRect();
     return {width:innerWidth,scroll:document.documentElement.scrollWidth,height:innerHeight,boardHeight:b(board).height,
      controls:b(ctl).bottom,button:b(m.querySelector(canvas?'footer button':'.actions button')).height,opaque:self.origin==='null'};
    });
    assert.ok(metrics.scroll<=width+1&&metrics.boardHeight>=100&&metrics.controls<=height+2&&metrics.button>=44&&metrics.opaque,JSON.stringify(metrics));
    if(name==='dino'){
     await frame.getByText('Run the night circuit',{exact:true}).waitFor();
     const trim=frame.locator('.kiro-dino-trim');
     assert.equal(await trim.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
     if(screenshot&&width===390)await page.screenshot({path:resolve(screenshot,'dino-night-circuit.png')});
     await frame.getByRole('button',{name:'Start',exact:true}).tap();
     await frame.getByRole('button',{name:'Jump',exact:true}).tap();
     await frame.getByRole('status').getByText('Jumping.',{exact:true}).waitFor();
     await frame.getByRole('button',{name:'Pause',exact:true}).tap();
     await frame.getByRole('button',{name:'Resume',exact:true}).waitFor();
     const score=await frame.locator('#score').textContent();
     await page.waitForTimeout(150);
     assert.equal(await frame.locator('#score').textContent(),score);
    }else{
     assert.equal(await frame.locator('[data-square]').count(),100);
     assert.equal(await frame.locator('[data-snake]').count(),7);
     assert.equal(await frame.locator('[data-ladder]').count(),7);
     assert.equal(await frame.locator('[data-token="1"] circle').evaluate(e=>getComputedStyle(e).fill),'rgb(20, 89, 212)');
     assert.equal(await frame.locator('[data-token="2"] circle').evaluate(e=>getComputedStyle(e).fill),'rgb(255, 105, 120)');
     assert.equal(await frame.locator('#tiles .tile[fill="url(#fern)"]').first().evaluate(e=>getComputedStyle(e).fill),'rgb(32, 60, 75)');
     await frame.getByRole('button',{name:'2 Players',exact:true}).tap();
     await page.frames().find(f=>f.parentFrame()).evaluate(()=>{Math.random=()=>.42;});
     await frame.getByRole('button',{name:'Roll dice'}).tap();
     await frame.locator('#pos1').getByText('Square 18',{exact:true}).waitFor();
     await frame.getByRole('button',{name:'Restart',exact:true}).tap();
     await frame.locator('#pos1').getByText('Start',{exact:true}).waitFor();
     if(screenshot&&width===390)await page.screenshot({path:resolve(screenshot,'snakes-canopy-expedition.png')});
    }
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    console.log('PASS '+name+' '+width+'×'+height+': actual visual CSS, original script CSP pin, touch + state, sandbox + responsive controls');
    await page.close();
   }
  }
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
