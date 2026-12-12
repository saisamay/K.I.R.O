'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server}=require('../server.cjs');
require('../Games/assets/catalog-v2.js');
const pilot={uid:'pilot',name:'Test Pilot',username:'test_pilot',coins:2};
const alex={uid:'alex',name:'Alex Rivers',username:'alex_rivers'};
const sam={uid:'sam',name:'Sam Woods',username:'sam_woods'};
const games=globalThis.ARC_GAMES_V2.map(g=>({...g,source:'builtin',runtimeEntry:'bundled-v2:'+g.id,ownerUid:'official',
 creatorUsername:'kiro',publishedAt:1,playCount:0,activeVersionId:'1'}));
const authJS=`export const cloudAuth={
 ready:async()=>({uid:'pilot',name:'Test Pilot',email:'pilot@example.test',verified:true,totp:true}),
 api:async(path,body)=>{const r=await fetch('/fixture/'+path,{method:'POST',body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error);return d;},
 close:async()=>{},cancelReads:()=>{}
};`;

async function run(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:390,height:844},{width:320,height:500}]){
   const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let failNext=true,ledgerPage=0;const followCalls=[];
   await page.addInitScript(()=>localStorage.setItem('afterglow:profile:v2:pilot',JSON.stringify({
    played:{'water-sort':2,sudoku:1},best:{'water-sort':240},wins:['sudoku']
   })));
   await page.route('**/backend-mode.js',r=>r.fulfill({contentType:'text/javascript',body:'window.KiroHosted=true;'}));
   await page.route('**/scroll-firebase.js',r=>r.fulfill({contentType:'text/javascript',body:authJS}));
   await page.route('**/fixture/*',r=>{
    const key=r.request().url().split('/').at(-1),body=JSON.parse(r.request().postData()||'{}');
    if(key==='profile-follow-page'){
     followCalls.push(body);
     if(body.section==='following')return r.fulfill({json:{items:[],nextCursor:null}});
     if(body.userId==='alex')return r.fulfill({json:{items:[sam],nextCursor:null}});
     if(!body.cursor)return r.fulfill({json:{items:[alex],nextCursor:'p1'}});
     if(failNext){failNext=false;return r.fulfill({status:503,json:{error:'Temporary error'}});}
     return r.fulfill({json:{items:[alex,sam],nextCursor:null}});
    }
    if(key==='account-page'&&body.section==='ledger'){
     ledgerPage++;
     return r.fulfill({json:{items:body.cursor?[{id:'vp',coins:2,reason:'Verified game points'}]:
      [{id:'math',coins:1,reason:'Multiplication Master · easy'},{id:'unrelated',coins:100,reason:'Welcome bonus'}],nextCursor:body.cursor?null:'ledger-1'}});
    }
    const data={
     'session-bootstrap':{uid:'pilot',complete:true,profile:pilot,catalog:{games,nextCursor:null}},
     'home-data':{uid:'pilot',profile:pilot,saved:{items:[],nextCursor:null},published:[],creator:null},
     'catalog-page':{games:body.ownerUid?[]:games,nextCursor:null},
     'my-games':{games:[]},'account-page':{items:[],nextCursor:null},
     'profile-overview':{profile:body.userId==='alex'?alex:pilot,followers:2,following:0},
     'wallet-summary':{coins:2},'call-current':{enabled:false,call:null},'call-history':{calls:[]},'dm-inbox':{items:[],nextCursor:null}
    }[key];
    assert.ok(data,'Unhandled test mock: '+key);
    return r.fulfill({json:data});
   });
   await page.goto('http://127.0.0.1:'+server.address().port+'/scroll.html');
   const screen=page.locator('#screen'),tabs=page.locator('#tabs');
   const get=(name)=>screen.getByRole('button',{name,exact:true});
   const tap=async(name)=>get(name).tap();
   await tabs.getByRole('button',{name:'Profile'}).tap();
   await tap('Followers — accounts following you');
   await screen.getByRole('heading',{name:'Followers',exact:true}).waitFor();
   assert.equal(await tabs.isVisible(),false);
   await tap('Load more');
   await screen.getByText('Could not load followers.').waitFor();
   await get('Alex Rivers @alex_rivers').waitFor();
   await tap('Retry');
   await get('Sam Woods @sam_woods').waitFor();
   assert.equal(await get('Alex Rivers @alex_rivers').count(),1,'only one row per account');
   await tap('Alex Rivers @alex_rivers');
   await screen.getByRole('heading',{name:'@alex_rivers'}).waitFor();
   await tap('Followers of @alex_rivers');
   await get('Sam Woods @sam_woods').waitFor();
   assert.equal(followCalls.at(-1).userId,'alex');
   await tap('Back');
   await screen.getByRole('heading',{name:'@alex_rivers'}).waitFor();
   assert.equal(await page.evaluate(()=>window.KiroBack()),true);
   await screen.getByRole('heading',{name:'Followers',exact:true}).waitFor();
   await tap('Following');
   await screen.getByText('Not following anyone yet.').waitFor();
   assert.equal(followCalls.at(-1).userId,'pilot');
   assert.equal(followCalls.at(-1).section,'following');
   await tap('Back');

   await tap('Activity');
   await screen.getByRole('heading',{name:'Game activity'}).waitFor();
   await screen.getByRole('heading',{name:'Your progress'}).waitFor();
   assert.equal(await tabs.isVisible(),false);
   await screen.getByText('Best score · 240 · Local').waitFor();
   await screen.getByText('Verified challenge · 1 coin').waitFor();
   await screen.getByText('Sudoku · first completion (Local)').waitFor();
   if(process.env.KIRO_PROFILE_SCREENSHOT)await page.screenshot({path:process.env.KIRO_PROFILE_SCREENSHOT+'-'+viewport.width+'.png'});
   assert.equal(await screen.getByText('Welcome bonus').count(),0);
   await tap('Load more verified history');
   await screen.getByText('Verified reward · 2 coins').waitFor();
   assert.equal(ledgerPage,2);
   const metrics=await screen.evaluate(el=>{
    const card=el.querySelector('.kp-activity-card'),body=el.querySelector('.kp-screen-content');
    return {overflow:el.scrollWidth-el.clientWidth,fill:getComputedStyle(card).backgroundColor,
      padding:parseFloat(getComputedStyle(body).paddingLeft),radius:parseFloat(getComputedStyle(card).borderRadius),
      header:el.querySelector('.kiro-page-heading').getBoundingClientRect().height};
   });
   assert.deepEqual(metrics,{overflow:0,fill:'rgb(18, 18, 18)',padding:16,radius:12,header:53});
   await tap('Back');
   await tap('Settings');
   await screen.getByRole('button',{name:/Game activity/}).tap();
   await screen.getByRole('heading',{name:'Game activity'}).waitFor();
   await tap('Back');
   await screen.getByRole('heading',{name:'Settings',exact:true}).waitFor();
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS Profile Activity and Followers/Following, API fixtures and real touchscreen:',viewport);
  }
 }finally{await browser.close();server.close();}
}

run().catch(e=>{server.close();console.error(e);process.exitCode=1});
