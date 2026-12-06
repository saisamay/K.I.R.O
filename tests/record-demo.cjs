'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'), fs=require('node:fs'), path=require('node:path');
const {server}=require('../server.cjs');
const out=process.argv[2];if(!out)throw Error('Pass an output folder');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const page=await browser.newPage({viewport:{width:440,height:820},hasTouch:true,isMobile:true,deviceScaleFactor:1});
 const session=await page.context().newCDPSession(page);const frames=[];
 session.on('Page.screencastFrame',async event=>{
  await session.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
  if(event.metadata.timestamp){
   const file='frame-'+String(frames.length).padStart(4,'0')+'.jpg';
   fs.writeFileSync(path.join(out,file),Buffer.from(event.data,'base64'));
   frames.push({file,time:event.metadata.timestamp});
  }
 });
 await page.goto(root+"/arcade.html");
 await session.send('Page.startScreencast',{format:'jpeg',quality:83,maxWidth:440,maxHeight:820,everyNthFrame:1});
 const wait=ms=>page.waitForTimeout(ms), click=name=>page.getByRole('button',{name,exact:true}).click();
 await wait(950);await page.locator('.feed').evaluate(e=>e.scrollBy({top:e.clientHeight,behavior:'smooth'}));
 await wait(900);await click('Discover');await page.getByRole('searchbox',{name:'Search games'}).fill('firefly');
 await wait(650);await click('☆ Save');await click('My Games');await wait(700);await click('Play');await click('Start');
 for(let i=0;i<9;i++){await page.locator('.cells .hot').click();await wait(190)}
 await wait(850);await click('Close ✕');await click('Profile');await wait(600);
 await page.getByRole('textbox',{name:'Creator application'}).fill('Build a neon runner.');await click('Send demo application');await wait(500);
 await click('Approve in demo');await page.getByRole('link',{name:'Open Creator Studio'}).click();await wait(650);
 await click('Neon + double jump');await wait(850);await click('Harder run');await wait(1000);
 await click('Submit demo draft');await wait(750);await click('Play preview');await wait(650);await page.locator('canvas').tap();await wait(300);await page.locator('canvas').tap();await wait(3400);
 await session.send('Page.stopScreencast');
 let lines='ffconcat version 1.0\n';
 for(let i=0;i<frames.length;i++)lines+="file '"+frames[i].file+"'\nduration "+(i+1<frames.length?Math.max(.017,frames[i+1].time-frames[i].time):1.4).toFixed(4)+"\n";
 lines+="file '"+frames.at(-1).file+"'\n";fs.writeFileSync(path.join(out,'frames.txt'),lines);
 console.log('Captured',frames.length,'frames from the real browser demo');
 await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
