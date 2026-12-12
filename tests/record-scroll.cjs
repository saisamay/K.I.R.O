'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'), fs=require('node:fs'), path=require('node:path');
const {server}=require('../server.cjs');
const out=process.argv[2];if(!out)throw Error('Pass an output folder');fs.mkdirSync(out,{recursive:true});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,isMobile:true,deviceScaleFactor:1});
  const session=await page.context().newCDPSession(page),frames=[];
  session.on('Page.screencastFrame',async e=>{
    await session.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});
    if(e.metadata.timestamp){const file='frame-'+String(frames.length).padStart(4,'0')+'.jpg';fs.writeFileSync(path.join(out,file),Buffer.from(e.data,'base64'));frames.push({file,time:e.metadata.timestamp})}
  });
  await page.goto(root);await session.send('Page.startScreencast',{format:'jpeg',quality:79,maxWidth:390,maxHeight:760});
  const wait=ms=>page.waitForTimeout(ms), click=name=>page.getByRole('button',{name,exact:true}).click(), fill=(name,value)=>page.getByLabel(name,{exact:true}).fill(value);
  await wait(900);await click('Sign up');await fill('Display name','Demo Creator');await fill('Email address','demo@example.test');await fill('Password','PreviewOnly!123');
  await click('Sign up');await wait(850);
  await page.locator('.game-feed').evaluate(x=>x.scrollBy({top:x.clientHeight,behavior:'smooth'}));await wait(1050);
  await page.locator('.reel').nth(1).getByRole('button',{name:'Play game'}).click();
  await page.frameLocator('dialog iframe').getByRole('button',{name:'Play preview'}).click();await wait(800);await click('Close game');
  await page.locator('.reel').nth(1).getByRole('button',{name:'Save',exact:true}).click();
  await click('My Games');await wait(1000);
  await click('Discover');await fill('Search games','Prism');await wait(650);
  await page.getByRole('button',{name:/Prism Slide/}).click();await click('Start');
  const tiles=(await page.locator('.cells button').allTextContents()).map(s=>Number(s)||0);
  const neighbors=i=>[i>=3?i-3:-1,i<6?i+3:-1,i%3?i-1:-1,i%3<2?i+1:-1].filter(j=>j>=0);
  const queue=[[tiles,[]]],seen=new Set([tiles.join()]);
  for(let i=0;i<queue.length;i++){
   const [row,moves]=queue[i];if(row.join()==='1,2,3,4,5,6,7,8,0'){
    for(const pos of moves){await page.locator('.cells button').nth(pos).click();await wait(100)}
    break;
   }
   const blank=row.indexOf(0);
   for(const pos of neighbors(blank)){const next=[...row];[next[blank],next[pos]]=[next[pos],next[blank]];if(!seen.has(next.join())){seen.add(next.join());queue.push([next,[...moves,pos]])}}
  }
  await wait(850);await click('Close game');
  await click('Profile');await wait(850);await page.getByText('Coin history',{exact:true}).scrollIntoViewIfNeeded();await wait(850);
  await click('Log out');await wait(500);await fill('Email address','demo@example.test');await fill('Password','PreviewOnly!123');await click('Log in');await wait(650);
  await click('Profile');await wait(550);await click('Start MOG');await fill('Creator application','Make a runner to share with friends.');
  await click('Apply for creator access');await click('Approve in demo');await wait(600);
  await fill('Game prompt','Make a sunset runner with double jumps');await click('Generate game');await wait(1000);
  await click('Play preview');await page.frameLocator('dialog iframe').getByRole('button',{name:'Play preview'}).click();await wait(1200);
  await click('Close game');await click('Submit for review');await click('Approve in demo');await wait(1000);
  await click('Make Your Own Game');await click('Group');await wait(1250);
  await session.send('Page.stopScreencast');
  let lines='ffconcat version 1.0\n';
  for(let i=0;i<frames.length;i++)lines+="file '"+frames[i].file+"'\nduration "+(i+1<frames.length?Math.max(.0167,frames[i+1].time-frames[i].time):1.3).toFixed(4)+"\n";
  lines+="file '"+frames.at(-1).file+"'\n";fs.writeFileSync(path.join(out,'frames.txt'),lines);
  console.log('Recorded',frames.length,'frames from the signed-in mobile layout');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
