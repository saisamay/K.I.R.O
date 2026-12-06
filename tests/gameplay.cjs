'use strict';
const assert=require('node:assert/strict'), {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
function deck(items){const a=[...items,...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(.5*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function solve3(initial){
 const end='1,2,3,4,5,6,7,8,0', start=initial.join(','), visited=new Map([[start,null]]), queue=[initial];
 for(let i=0;i<queue.length;i++){
   const a=queue[i], old=a.join(','), gap=a.indexOf(0);
   if(old===end){let next=old, moves=[];while(visited.get(next)){const [prev,move]=visited.get(next);moves.unshift(move);next=prev}return moves}
   for(let j=0;j<9;j++)if(Math.abs(j%3-gap%3)+Math.abs((j/3|0)-(gap/3|0))===1){
     const b=[...a];[b[j],b[gap]]=[b[gap],b[j]];const next=b.join(',');
     if(!visited.has(next)){visited.set(next,[old,j]);queue.push(b)}
   }
 }
 throw Error('Unsolvable board');
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await page.clock.install();
  await page.addInitScript(()=>{window.gameEvents=[];window.addEventListener('preview-game-event',e=>window.gameEvents.push(e.detail));});
  async function open(id,deterministic=false){
    await page.goto(root+'/arcade.html?playtest='+id+'#play='+id);
    await page.locator('#start-mode').waitFor();
    if(deterministic)await page.evaluate(()=>{Math.random=()=>.5});
    await page.locator('#start-mode').click();
  }
  const press=i=>page.locator('.cells button').nth(i).evaluate(b=>b.click());
  const end=async (id,win,score)=>{
    const e=await page.evaluate(id=>window.gameEvents.find(e=>e.type==='session:end'&&e.gameId===id),id);
    assert.ok(e,id+' did not end');
    assert.equal(e.win,win,id+' incorrect win state');
    if(score!==undefined)assert.equal(e.score,score,id+' incorrect score');
  };
  await open('tile',true);
  const d=deck(['✿','♠','❖','✧','✺','☀']);
  for(const t of new Set(d)){await press(d.indexOf(t));await press(d.lastIndexOf(t))}
  await end('tile',true,60);
  await open('moon',true);
  const moon=deck(['☀','☽','♃','♄','☄','✦','☁','♆']);
  for(const t of new Set(moon)){await press(moon.indexOf(t));await press(moon.lastIndexOf(t))}
  await end('moon',true,80);
  await open('echo',true);
  for(let size=1;size<=6;size++){
    await page.clock.runFor(size*800+1000);
    assert.match(await page.locator('#game-status').textContent(),/Your turn/);
    for(let i=0;i<size;i++)await press(2);
  }
  await end('echo',true,60);
  await open('flare',true);
  for(let size=1;size<=7;size++){
    await page.clock.runFor(size*700+950);
    assert.match(await page.locator('#game-status').textContent(),/Your turn/);
    for(let i=0;i<size;i++)await press(3);
  }
  await end('flare',true,70);
  await open('firefly');
  for(let i=0;i<9;i++){
    await page.clock.runFor(55);
    await page.locator('.cells .hot').evaluate(b=>b.click());
  }
  await end('firefly',true,90);
  await open('fakes');
  for(let i=0;i<12;i++){
    await page.clock.runFor(55);
    await page.locator('.cells .hot').evaluate(b=>b.click());
  }
  await end('fakes',true,120);
  await open('comet',true);
  await page.clock.runFor(10900);
  await end('comet',true,90);
  await open('harvest',true);
  for(let i=0;i<280;i++){
    await page.clock.runFor(70);
    let result=await page.evaluate(()=>{
      if(window.gameEvents.some(e=>e.type==='session:end'))return 'end';
      const c=document.querySelector('#surface canvas'), g=c.getContext('2d'), p=g.getImageData(170,338,1,45).data;
      let thorn=false;for(let y=0;y<p.length;y+=4)if(p[y]===255&&p[y+1]===115&&p[y+2]===143){thorn=true;break}
      const r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointermove',{clientX:r.left+r.width*(thorn?.37:.5),clientY:r.top+r.height*.89,bubbles:true}));
      return null;
    });
    if(result)break;
  }
  await end('harvest',true,100);
  await open('dock',true);
  for(let i=0;i<5;i++){
    let ready=false;
    for(let j=0;j<110;j++){
      await page.clock.runFor(33);
      ready=await page.evaluate(()=>{const g=document.querySelector('#surface canvas').getContext('2d'), p=g.getImageData(148,177,44,1).data;for(let k=0;k<p.length;k+=4)if(p[k]===255&&p[k+1]===255&&p[k+2]===255)return true;return false});
      if(ready)break;
    }
    assert.ok(ready,'signal never overlapped target');
    await page.getByRole('button',{name:'Stop signal'}).evaluate(b=>b.click());
    await page.clock.runFor(370);
  }
  await end('dock',true,50);
  await open('beat',true);
  for(let i=0;i<6;i++){
    let ready=false;
    for(let j=0;j<125;j++){
      await page.clock.runFor(24);
      ready=await page.evaluate(()=>{
        const g=document.querySelector('#surface canvas').getContext('2d'), p=g.getImageData(25,166,290,1).data,q=g.getImageData(25,189,290,1).data;
        let left=-1,right=-1,head=-1;
        for(let c=0;c<290;c++){
          if(head<0&&p[c*4]===255&&p[c*4+1]===255&&p[c*4+2]===255)head=c;
          if(q[c*4]===200&&q[c*4+1]===255&&q[c*4+2]===106){if(left<0)left=c;right=c;}
        }
        return left>=0&&head>=left+1&&head<=right-3;
      });
      if(ready)break;
    }
    assert.ok(ready,'pulse never entered its target');
    await page.getByRole('button',{name:'Stop signal'}).evaluate(b=>b.click());
    await page.clock.runFor(380);
  }
  await end('beat',true,60);
  await open('slide');
  const puzzle=(await page.locator('.cells button').allTextContents()).map(s=>Number(s)||0);
  for(const move of solve3(puzzle))await press(move);
  await end('slide',true,45);
  await open('vault',true);
  const board=Array.from({length:16},(_,i)=>(i+1)%16);
  let hole=15,prev=-1;const reverse=[];
  const neighbors=j=>[j>=4?j-4:-1,j<12?j+4:-1,j%4>0?j-1:-1,j%4<3?j+1:-1].filter(x=>x>=0);
  const move=x=>{reverse.unshift(hole);[board[x],board[hole]]=[board[hole],board[x]];hole=x};
  for(let i=0;i<26;i++){
    const opts=neighbors(hole).filter(x=>x!==prev);prev=hole;move(opts[Math.floor(.5*opts.length)]);
  }
  if(board.every((x,i)=>x===(i+1)%16))move(neighbors(hole)[0]);
  for(const pos of reverse)await press(pos);
  await end('vault',true,80);
  for(const runner of ['afterglow','moss','frost']){
    await page.goto(root+'/index.html?game='+runner);
    await page.getByRole('button',{name:'Play preview',exact:true}).click();
    await page.clock.runFor(4200);
    assert.equal(await page.locator('#game-title').textContent(),'Run complete');
    assert.ok(await page.evaluate(id=>window.gameEvents.some(e=>e.type==='session:end'&&e.gameId===id&&e.score>0&&e.reason==='collision'),runner));
  }
  console.log('PASS: 12 named arcade titles won to completion, and all 3 runners scored and ended by collision.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
