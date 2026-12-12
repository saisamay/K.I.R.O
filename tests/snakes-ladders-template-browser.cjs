'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {validatePublicationSource}=require('../Backend/functions/mog-provider.cjs');
const html=fs.readFileSync(path.join(__dirname,'../AI-Game-Builder/assets/templates/snakes-ladders.html'),'utf8');
assert.equal(validatePublicationSource(html),html.trim());
const ladders={3:18,10:29,21:42,33:51,46:68,62:81,74:94};
const snakes={16:7,36:19,49:31,57:38,73:53,88:66,98:76};
function route(from,to){
 const seen=new Set([from]),steps=[[from,[]]];
 for(const [at,rolls] of steps)for(let die=1;die<=6&&at+die<=to;die++){
  const raw=at+die,n=ladders[raw]||snakes[raw]||raw;
  if(n===to)return rolls.concat(die);
  if(n<to&&!seen.has(n)){seen.add(n);steps.push([n,rolls.concat(die)]);}
 }
 throw Error('No valid route');
}
async function run(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const [width,height] of [[390,844],[320,568],[375,500],[844,390]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
   page.setDefaultTimeout(5000);
   const errors=[],remote=[];
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>{if(/^https?:/.test(request.url()))remote.push(request.url());});
   await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe title="Isolated template" sandbox="allow-scripts"></iframe>');
   await page.locator('iframe').evaluate((frame,source)=>{frame.srcdoc=source;},html);
   const frame=page.frameLocator('iframe');
   const die=frame.getByRole('button',{name:'Roll dice'});
   await die.waitFor();
   const frameJS=page.frames().find(item=>item.parentFrame());
   await frame.locator('[data-square]').last().waitFor({state:'attached'});
   assert.equal(await frame.locator('[data-square]').count(),100);
   assert.equal(await frame.locator('[data-snake]').count(),7);
   assert.equal(await frame.locator('[data-ladder]').count(),7);
   const metrics=await frameJS.evaluate(()=>{
    const board=document.querySelector('.board').getBoundingClientRect();
    const actions=document.querySelector('.actions').getBoundingClientRect();
    return {vw:innerWidth,vh:innerHeight,boardWidth:Math.round(board.width),boardHeight:Math.round(board.height),boardBottom:Math.round(board.bottom),actionsBottom:Math.round(actions.bottom),scrollWidth:document.documentElement.scrollWidth};
   });
   assert.ok(metrics.scrollWidth<=width+1&&metrics.boardBottom<=height&&metrics.actionsBottom<=height,JSON.stringify(metrics));
   const toss=async(value,player,expect)=>{
    await frameJS.evaluate(n=>{Math.random=()=>(n-.5)/6;},value);
    await die.tap();
    await frame.locator('#status').getByText(expect,{exact:false}).waitFor();
    return frame.locator('#pos'+player).textContent();
   };
   await frame.getByRole('button',{name:'2 Players'}).tap();
   assert.equal(await toss(3,1,'Ladder: 3 → 18.'),'Square 18');
   assert.equal(await toss(6,2,'Square 6.'),'Square 6');
   assert.equal(await toss(1,1,'Square 19.'),'Square 19');
   assert.equal(await toss(6,2,'Square 12.'),'Square 12');
   assert.equal(await toss(1,1,'Square 20.'),'Square 20');
   assert.equal(await toss(4,2,'Snake: 16 → 7.'),'Square 7');
   if(width===390){
    for(const value of route(20,99)){
     await toss(value,1,'Player 2’s turn.');
     await toss(1,2,'Player 1’s turn.');
    }
    assert.equal(await frame.locator('#pos1').textContent(),'Square 99');
    assert.equal(await toss(6,1,'An exact roll is needed'),'Square 99');
    await toss(1,2,'Player 1’s turn.');
    assert.equal(await toss(1,1,'Player 1 wins!'),'Square 100');
    assert.ok(await frame.getByRole('button',{name:'Finished'}).isDisabled());
   }
   await frame.getByRole('button',{name:'Vs Computer'}).tap();
   await toss(3,1,'Ladder: 3 → 18.');
   await frame.locator('#status').getByText('Computer rolled 3',{exact:false}).waitFor();
   assert.equal(await frame.locator('#pos2').textContent(),'Square 18');
   await frame.getByRole('button',{name:'Restart'}).tap();
   assert.equal(await frame.locator('#pos1').textContent(),'Start');
   assert.equal(await frame.locator('#pos2').textContent(),'Start');
   if(process.env.KIRO_SNAKES_SCREENSHOTS)await page.screenshot({path:path.join(process.env.KIRO_SNAKES_SCREENSHOTS,'canopy-climb-'+width+'x'+height+'.png')});
   assert.deepEqual(remote,[]);
   assert.deepEqual(errors,[]);
   console.log('PASS Canopy Climb',width+'x'+height,JSON.stringify(metrics));
   await page.close();
  }
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
