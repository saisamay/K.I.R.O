'use strict';
const {strict:assert}=require('node:assert');
const {readFileSync}=require('node:fs');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {validatePublicationSource}=require('../Backend/functions/mog-provider.cjs');
const html=readFileSync(require('node:path').join(__dirname,'../AI-Game-Builder/assets/templates/dino-run.html'),'utf8');
assert.ok(validatePublicationSource(html).includes('Dino Run'));
const server=http.createServer((req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.url==='/game')return res.end(html);
 res.end('<style>html,body,iframe{margin:0;width:100%;height:100%;border:0}iframe{display:block}</style><iframe sandbox="allow-scripts" src="/game"></iframe>');
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const [width,height] of [[390,844],[320,568],[375,500],[844,390]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const game=page.frameLocator('iframe'), start=game.getByRole('button',{name:'Start',exact:true});
  await start.tap();
  const jump=game.getByRole('button',{name:'Jump',exact:true});
  await jump.tap();
  await game.getByRole('status').getByText('Jumping.',{exact:true}).waitFor();
  await page.waitForTimeout(450);
  await game.getByRole('button',{name:'Pause',exact:true}).tap();
  const points=Number(await game.locator('#score').textContent());assert.ok(points>0);
  await page.waitForTimeout(110);
  assert.equal(Number(await game.locator('#score').textContent()),points,'paused score must not grow');
  await game.getByRole('button',{name:'Resume',exact:true}).tap();
  await page.waitForTimeout(200);
  assert.ok(Number(await game.locator('#score').textContent())>points,'resume must advance score');
  const shape=await game.locator('main').evaluate(m=>{
   const box=e=>e.getBoundingClientRect(),cv=m.querySelector('canvas');
   return {overflow:document.documentElement.scrollWidth-innerWidth,stage:box(cv).height,bottom:box(m.querySelector('footer')).bottom,big:box(m.querySelector('button')).height,vh:innerHeight,opaque:self.origin==='null'};
  });
  assert.ok(shape.overflow<=1&&shape.stage>=100&&shape.bottom<=shape.vh+2&&shape.big>=44&&shape.opaque,JSON.stringify(shape));
  assert.deepEqual(errors,[]);
  console.log('PASS Dino '+width+'x'+height+': real tap jump, scoring, pause/resume, opaque origin, safe controls');
  await page.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{server.close();console.error(e);process.exitCode=1});
