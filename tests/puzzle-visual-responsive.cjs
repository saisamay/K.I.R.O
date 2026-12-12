'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');

const devices=[[320,568],[360,640],[390,775],[430,932],[700,480],[840,390]];
const games=[
 {name:'Water Sort',surface:'.ws',board:'.ws-tubes',action:'.ws-options',cell:'.ws-tube',minCell:44,height:69},
 {name:'Sudoku',surface:'.sd',board:'.sd-grid',action:'.sd-pad,.sd-actions',cell:'.sd-cell',minCell:20,height:20,square:true},
 {name:'Color Flow',surface:'.clf',board:'.clf-board',action:'.clf-tools',cell:'.clf-cell',minCell:24,height:24,square:true}
];

async function playableGeometry(page,game){
 for(const [width,height] of devices){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const g=await page.evaluate(({surface,board,action,cell})=>{
   const root=document.querySelector(surface), grid=document.querySelector(board), key=root.querySelector(cell);
   const b=grid.getBoundingClientRect(), c=key.getBoundingClientRect(), r=root.getBoundingClientRect();
   const buttons=[...root.querySelectorAll(action)].flatMap(x=>[...x.querySelectorAll('button')]).map(x=>x.getBoundingClientRect()).map(x=>[x.width,x.height,x.left,x.right]);
   const collision=[...root.querySelectorAll(action)].some(el=>{
    const t=el.getBoundingClientRect();
    return Math.min(t.right,b.right)-Math.max(t.left,b.left)>1 && Math.min(t.bottom,b.bottom)-Math.max(t.top,b.top)>1;
   });
   return {b:[b.width,b.height,b.left,b.right], c:[c.width,c.height], root:[r.left,r.right], buttons,collision,
    doc:document.documentElement.scrollWidth,width:innerWidth};
  },game);
  assert.ok(g.doc<=g.width+1,game.name+' horizontal page scroll');
  assert.equal(g.collision,false,game.name+' board and action rail overlap at '+width+'x'+height);
  assert.ok(g.b[2]>=g.root[0]-1&&g.b[3]<=g.root[1]+1,game.name+' board overflows: '+JSON.stringify({width,height,g}));
  assert.ok(g.c[0]>=game.minCell&&g.c[1]>=game.height,game.name+' board targets too small: '+JSON.stringify({width,height,g}));
  if(game.square)assert.ok(Math.abs(g.b[0]-g.b[1])<2,game.name+' board lost square aspect ratio: '+JSON.stringify({width,height,g}));
  assert.ok(g.buttons.every(([w,h,l,r])=>w>=29&&h>=44&&l>=g.root[0]-1&&r<=g.root[1]+1),game.name+' action clips: '+JSON.stringify({width,height,g}));
  const lastAction=page.locator(game.action).last().locator('button').last();
  await lastAction.scrollIntoViewIfNeeded();
  assert.ok(await lastAction.evaluate(el=>{
    const r=el.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return target===el||el.contains(target);
  }),game.name+' bottom action remains hit-testable after scrolling');
  if(process.env.KIRO_PUZZLE_CAPTURE_DIR && (width===320||width===840)){
    fs.mkdirSync(process.env.KIRO_PUZZLE_CAPTURE_DIR,{recursive:true});
    await page.screenshot({path:path.join(process.env.KIRO_PUZZLE_CAPTURE_DIR,game.name.toLowerCase().replaceAll(' ','-')+'-'+width+'x'+height+'.png'),scale:'css',animations:'disabled'});
  }
 }
 await page.setViewportSize({width:390,height:775});
 if(process.env.KIRO_PUZZLE_CAPTURE_DIR){
  fs.mkdirSync(process.env.KIRO_PUZZLE_CAPTURE_DIR,{recursive:true});
  await page.locator(game.surface).scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(process.env.KIRO_PUZZLE_CAPTURE_DIR,game.name.toLowerCase().replaceAll(' ','-')+'.png'),scale:'css',animations:'disabled'});
 }
}

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:775},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.on('pageerror',e=>console.error('PAGE ERROR',e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
  await page.getByRole('heading',{name:'Log in',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByLabel('Display name').fill('Puzzle QA');
  await page.getByLabel('Email address',{exact:true}).fill('puzzle-qa@example.test');
  await page.getByLabel('Password',{exact:true}).fill('OnlyLocalPreview321!');
  await page.getByRole('button',{name:'Sign up',exact:true}).click();
  await page.getByRole('heading',{name:'Play something',exact:true}).waitFor();
  const cdp=await page.context().newCDPSession(page);
  const control=name=>page.locator('#stage .kc-controls').getByRole('button',{name,exact:true});
  const result=page.locator('.kc-results:not([hidden])');
  for(const game of games.filter(g=>!process.env.KIRO_PUZZLE_FILTER||g.name===process.env.KIRO_PUZZLE_FILTER)){
   await page.evaluate(()=>window.KiroNavigate('discover'));
   await page.getByRole('searchbox').fill(game.name);
   await page.locator('#screen').getByRole('button',{name:game.name,exact:true}).first().tap();
   const entry=page.locator('.kiro-game-entry');
   await entry.waitFor();
   await entry.getByRole('button',{name:'Start',exact:true}).tap();
   await page.locator(game.surface).waitFor();
   await control('Pause').tap();
   const state=await page.evaluate(()=>window.PreviewGameSDK.loadState()?.state);
   assert.ok(state,game.name+' must save native SDK v2 state on pause');
   await control('Resume').tap();
   await playableGeometry(page,game);
   if(game.name==='Water Sort'){
    const solution=await page.evaluate(t=>window.KiroWaterSortRules.solve(t,4,60000),state.tubes);
    assert.ok(solution&&solution.length,'solvable Water Sort fixture');
    const [from,to]=solution[0];
    await page.locator('.ws-tube').nth(from).tap();
    await page.locator('.ws-tube').nth(to).tap();
    assert.match(await page.locator('.ws-readout').innerText(),/Moves 1/i);
    await page.locator('.ws-options').getByRole('button',{name:'Undo'}).tap();
    assert.match(await page.locator('.ws-readout').innerText(),/Moves 0/i);
    await page.evaluate(moves=>{for(const [from,to] of moves){document.querySelectorAll('.ws-tube')[from].click();document.querySelectorAll('.ws-tube')[to].click()}},solution);
   }else if(game.name==='Sudoku'){
    const first=state.puzzle.givens.indexOf(0), answer=state.puzzle.solution[first];
    const notes=page.locator('.sd-actions').getByRole('button',{name:'Notes'});
    await page.locator('.sd-cell').nth(first).tap();await notes.tap();
    await page.locator('.sd-pad [data-number="'+answer+'"]').tap();
    assert.match(await page.locator('.sd-cell').nth(first).locator('.sd-notes').innerText(),new RegExp(String(answer)));
    await page.locator('.sd-actions').getByRole('button',{name:'Undo'}).tap();
    await notes.tap();
    await page.evaluate(({givens,solution})=>{
      for(let i=0;i<81;i++)if(!givens[i]){document.querySelectorAll('.sd-cell')[i].click();document.querySelector('.sd-pad [data-number="'+solution[i]+'"]').click()}
    },state.puzzle);
   }else{
    await page.locator('.clf-board').scrollIntoViewIfNeeded();
    const first=state.puzzle.solution[0];
    const points=await page.evaluate(route=>route.map(i=>{const b=document.querySelectorAll('.clf-cell')[i].getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}}),first);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
    for(const p of points.slice(1))await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[p]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.match(await page.locator('.clf-readout').innerText(),/Pairs 1 \/ /);
    // Use the established Hint UI for the remaining color paths.
    const hint=page.locator('.clf-tools').getByRole('button',{name:'Hint'});
    for(let i=0;i<state.puzzle.solution.length && !(await result.isVisible());i++){
      const before=await page.evaluate(()=>window.PreviewGameSDK.loadState()?.state?.hints||0);
      await hint.click();
      await page.waitForFunction(count=>document.querySelector('.kc-results:not([hidden])')||
        Number(window.PreviewGameSDK.loadState()?.state?.hints)>count,before,{timeout:3000});
    }
    if(!(await result.isVisible()))console.warn(JSON.stringify(await page.evaluate(()=>window.PreviewGameSDK.loadState()?.state)));
   }
   await result.waitFor({timeout:10000});
   assert.match(await result.innerText(),/Complete|Solved|Filled|sorted/i);
   await result.getByRole('button',{name:'Next level',exact:true}).click();
   await result.waitFor({state:'hidden'});
   await page.locator(game.surface).waitFor();
   await page.locator('#close-game').click();
   await page.locator('#game-dialog').waitFor({state:'hidden'});
   console.log('PASS',game.name,devices.length+' viewports, touch solve, pause/resume, SDK save, next level and close');
  }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
