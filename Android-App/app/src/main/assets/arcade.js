(function(){
'use strict';
const $=s=>document.querySelector(s), content=$('#content'), stories=$('#stories'), legacy=[...window.ARC_GAMES], library=[...(window.ARC_GAMES_V2||window.ARC_GAMES)], sdk=window.PreviewGameSDK;
const fresh=()=>({name:'',favorites:[],plays:{},prefs:{},best:{},ledger:[],won:[],creator:'not_applied',application:'',submissions:[]});
function get(){try{return {...fresh(),...JSON.parse(localStorage.getItem('afterglow-arcade-v1')||'{}')}}catch{return fresh()}}
let data=get(), tab='home',filter='',genre='All',order='listed', active=null, current=null, serial=0, appPaused=false, consolePlayer=null;
const save=()=>{try{localStorage.setItem('afterglow-arcade-v1',JSON.stringify(data))}catch{}};
const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value)e.textContent=value;if(cls)e.className=cls;return e};
const button=(label,action,cls)=>{const el=node('button',label,cls);el.type='button';el.onclick=action;return el};
const panel=(heading,body)=>{const p=node('section','','panel');p.append(node('h2',heading));if(body)p.append(node('p',body));return p};
const coins=()=>data.ledger.reduce((n,row)=>n+row.coins,0);
function award(key,label,value){if(data.ledger.some(x=>x.key===key))return;data.ledger.unshift({key,label,coins:value});save()}
function record(game){data.plays[game.id]=(data.plays[game.id]||0)+1;data.prefs[game.genre]=(data.prefs[game.genre]||0)+1;
  if(Object.keys(data.plays).length>=3)award('try3','Played three different games',5);
  if(new Set(library.filter(g=>data.plays[g.id]).map(g=>g.genre)).size>=4)award('explore4','Explored four genres',8);
  save();
}
function route(next){tab=next;document.querySelectorAll('[data-tab]').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));render()}
window.KiroNavigate=next=>{if(['home','discover','saved','profile'].includes(next))route(next)};
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>route(b.dataset.tab)));
function toggle(id){const liked=data.favorites.includes(id), game=library.find(g=>g.id===id);data.favorites=liked?data.favorites.filter(x=>x!==id):[...data.favorites,id];data.prefs[game.genre]=Math.max(0,(data.prefs[game.genre]||0)+(liked?-2:2));save();
 document.querySelectorAll('[data-save]').forEach(b=>{if(b.dataset.save===id){b.textContent=liked?'☆ Save':'★ Saved';b.setAttribute('aria-pressed',String(!liked))}});
 if(tab==='saved'&&liked)render();
}
async function share(game, btn){
 const url=new URL(location.href);url.search='';url.hash='play='+game.id;
 if(game.community){url.pathname=url.pathname.replace(/arcade\.html$|$/,'index.html');url.hash='';url.searchParams.set('preview',JSON.stringify(game.rules));}const line='Try '+game.title+' in Kiro!';
 if(location.hostname==='appassets.androidplatform.net'){
   if(window.gameHost?.postMessage)window.gameHost.postMessage(JSON.stringify({type:'share:game',gameId:game.id}));
   else btn.textContent='Share unavailable';
   return;
 }
 try{if(navigator.share){await navigator.share({title:game.title,text:line,url:url.href});return}
   await navigator.clipboard.writeText(url.href);btn.textContent='Link copied';
 }catch(e){if(e.name!=='AbortError')btn.textContent='Link unavailable'}
}
function card(game){
 const source=node('article','','card');source.style.setProperty('--bright',game.color);
 source.append(node('div',game.icon,'art'),node('span',game.genre.toUpperCase(),'tag'),node('h2',game.title),node('p',game.description));
 const actions=node('div','','card-actions');
 const saveBtn=button(data.favorites.includes(game.id)?'★ Saved':'☆ Save',()=>toggle(game.id));
 saveBtn.dataset.save=game.id;
 saveBtn.setAttribute('aria-pressed',String(data.favorites.includes(game.id)));
 const shareBtn=button('Share',()=>share(game,shareBtn));
 actions.append(button('Play',()=>play(game),'primary'),saveBtn,shareBtn);source.append(actions);return source;
}
function gameGrid(list){const g=node('div','','game-grid');if(!list.length)g.append(node('p','No games found. Try another search or category.','lede'));else g.append(...list.map(card));return g}
function render(){
 $('#identity').textContent=data.name?data.name.toUpperCase()+' · PREVIEW':'LOCAL PREVIEW';
 content.replaceChildren();stories.replaceChildren();
 stories.hidden=tab!=='home';
 if(tab==='home'){
  const g=library.find(x=>!data.plays[x.id])||library[0];
  stories.append(button('✦ Challenge: '+g.title,()=>play(g)),button('★ '+coins()+' demo coins',()=>route('profile')),button('◈ Explore four genres',()=>route('discover')));
  const rated=Object.keys(data.prefs).length>0;
  content.append(node('h1',rated?'For you.':'Find your next game.'),node('p',rated?'Ranked by what you play and save on this device. Scroll for more.':'Scroll the feed. Tap Play to start instantly.','lede'));
  const box=node('div','','feed');const ordered=[...library].sort((a,b)=>(data.prefs[b.genre]||0)-(data.prefs[a.genre]||0));
  if(rated&&ordered.indexOf(g)>2) {ordered.splice(ordered.indexOf(g),1);ordered.splice(2,0,g)}
  box.append(...ordered.map(card));content.append(box);
 }else if(tab==='discover'){
  content.append(node('h1','Discover.'));
  const bar=node('div','','row'), cats=['All',...new Set(library.map(g=>g.genre))];
  const search=node('input','','field');search.placeholder='Search arcade';search.type='search';search.setAttribute('aria-label','Search games');search.value=filter;
  const list=node('section'), sort=node('select','','field');sort.setAttribute('aria-label','Sort games');
  for(const [value,title] of [['listed','Catalog order'],['recommended','Recommended for you'],['most-played','Most played on this device'],['newest','Newest catalog entries']]){
   const o=node('option',title);o.value=value;sort.append(o)
  }
  sort.value=order;
  const filters=()=>{const games=library.filter(g=>(genre==='All'||g.genre===genre)&&(g.title+' '+g.description+' '+g.genre).toLowerCase().includes(filter));
   if(order==='recommended')games.sort((a,b)=>(data.prefs[b.genre]||0)-(data.prefs[a.genre]||0));
   if(order==='most-played')games.sort((a,b)=>(data.plays[b.id]||0)-(data.plays[a.id]||0));
   if(order==='newest')games.reverse();
   list.replaceChildren(gameGrid(games));
  };
  sort.onchange=()=>{order=sort.value;filters()};
  cats.forEach(x=>{const b=button(x,()=>{genre=x;bar.querySelectorAll('button').forEach(y=>y.setAttribute('aria-pressed',String(y===b)));filters()});b.setAttribute('aria-pressed',String(genre===x));bar.append(b)});
  search.addEventListener('input',()=>{filter=search.value.toLowerCase().trim();filters()});filters();content.append(search,bar,sort,list);
 }else if(tab==='saved'){
  content.append(node('h1','My games.'),node('p','Pick up a favorite and try to beat your best.','lede'));
  const favorites=library.filter(g=>data.favorites.includes(g.id));
  content.append(favorites.length?gameGrid(favorites):panel('Nothing saved yet','Tap the star on a game to save it here.'));
 }else{
  content.append(node('h1','Profile.'));
  const account=panel('Local player','This build stores previews and progress on-device. It does not create a Firebase account.');
  const username=node('input','','field');username.placeholder='Display name';username.setAttribute('aria-label','Display name');username.maxLength=24;username.value=data.name;
  account.append(username,button('Save name',()=>{data.name=username.value.trim();save();render()}));
  const rewards=panel('Milestones',coins()+' demo coins · '+Object.keys(data.plays).length+' games tried');
  data.ledger.slice(0,12).forEach(row=>rewards.append(node('p','+'+row.coins+' · '+row.label)));
  const scores=panel('Personal bests');Object.entries(data.best).sort((a,b)=>b[1]-a[1]).slice(0,8).forEach(([id,score])=>scores.append(node('p',(library.find(g=>g.id===id)?.title||id)+' · '+score)));
  const builder=panel('Creator Studio','Offline demo: '+data.creator.replace('_',' ')+'. Review actions here are demo-only.');
  if(data.creator==='not_applied'){const why=node('textarea','','field');why.placeholder='What would you like to build?';why.setAttribute('aria-label','Creator application');why.maxLength=200;
   builder.append(why,button('Send demo application',()=>{if(!why.value.trim()){why.focus();return}data.application=why.value.trim();data.creator='pending';save();render()}))}
  if(data.creator==='pending')builder.append(button('Approve in demo',()=>{data.creator='approved';save();render()}),button('Reject in demo',()=>{data.creator='rejected';save();render()}));
  if(data.creator==='rejected')builder.append(button('Reset demo application',()=>{data.creator='not_applied';save();render()}));
  if(data.creator==='approved'){const link=node('a','Open Creator Studio');link.href='index.html';builder.append(link)}
  for(const d of data.submissions)builder.append(node('p','Draft '+d.rev+' · '+d.status),...(d.status==='Submitted'?[button('Review demo draft '+d.rev,()=>{d.status='Under Review';save();render()})]:d.status==='Under Review'?[button('Approve demo draft '+d.rev,()=>{d.status='Approved';save();render()}),button('Reject demo draft '+d.rev,()=>{d.status='Rejected';save();render()})]:[]));
  const social=panel('Challenge a friend','Use Share on any game. In this preview, friends, chat, calls, and shared draft permissions are not connected.');
  
  if(location.protocol==='https:'&&location.hostname!=='appassets.androidplatform.net'||location.port==='5000'){
   const link=node('a','Open Kiro Club online');link.href='/club.html';social.append(link);
  }
  content.append(account,rewards,scores,builder,social);
 }
}
function play(game){
 if(game.community){location.assign('index.html?preview='+encodeURIComponent(JSON.stringify(game.rules)));return}
 if(game.genre==='Runner'){location.assign('index.html?game='+encodeURIComponent(game.id));return}
 if(window.KiroConsole&&window.KiroEngines&&window.KiroEngines.has(game.id)){
  current=game;serial++;appPaused=false;
  data.plays[game.id]=(data.plays[game.id]||0)+1;data.prefs[game.genre]=(data.prefs[game.genre]||0)+1;save();
  $('#player').hidden=false;
  $('#playing-title').textContent=game.title;$('#points').textContent=0;$('#time').textContent='';
  $('#game-status').textContent='Unverified preview results · no online coins';
  $('#game-actions').hidden=true;
  const s=$('#surface');s.replaceChildren();
  sdk.init({gameId:game.id,session:serial,player:'preview'});
  consolePlayer=window.KiroConsole.create({game,mount:s,sdk,player:'preview',best:data.best[game.id]||0,
   onBest(v){data.best[game.id]=Math.max(data.best[game.id]||0,v);save()},
   onComplete(res){data.best[game.id]=Math.max(data.best[game.id]||0,res.score||0);save();$('#game-status').textContent=(res.win?'Completed. ':'Round over. ')+'Unverified preview result · no online coins'},
   onExit(){$('#leave').click()}});
  consolePlayer.open();
  return;
 }
 current=game; serial++;appPaused=false;
 $('#player').hidden=false;
 $('#playing-title').textContent=game.title;$('#points').textContent=0;$('#time').textContent='';
 $('#game-status').textContent=game.description;
 $('#start-mode').disabled=false;$('#pause-mode').disabled=true;$('#pause-mode').textContent='Pause';$('#restart-mode').disabled=true;
 const s=$('#surface');s.replaceChildren(node('span',game.icon,'art'));
 active=window.ArcadeGames.create(game,s,{
  score(n){$('#points').textContent=n;sdk.emit('score:update',{gameId:game.id,session:serial,score:n})},
  time(n){$('#time').textContent=n+'s'},hint(text){$('#game-status').textContent=text},
  end(res){
    $('#pause-mode').disabled=true;$('#game-status').textContent=(res.win?'You won! ':'Round over. ')+res.detail;
    if(res.score>(data.best[game.id]||0))data.best[game.id]=res.score;
    if(res.win&&!data.won.includes(game.id)){data.won.push(game.id);award('win:'+game.id,'First win: '+game.title,3)}
    save();sdk.emit('session:end',{gameId:game.id,session:serial,score:res.score,win:res.win});
  }
 });
}
$('#start-mode').onclick=()=>{if(!active)return;active.start();record(current);sdk.emit('session:start',{gameId:current.id,session:serial,score:0});$('#start-mode').disabled=true;$('#pause-mode').disabled=false;$('#restart-mode').disabled=false};
$('#pause-mode').onclick=()=>{if(!active||$('#pause-mode').disabled)return;appPaused=active.pause();$('#pause-mode').textContent=appPaused?'Resume':'Pause';sdk.emit(appPaused?'session:pause':'session:resume',{gameId:current.id,session:serial})};
$('#restart-mode').onclick=()=>{if(!current)return;active?.destroy();play(current);$('#start-mode').click()};
$('#leave').onclick=()=>{consolePlayer?.destroy();consolePlayer=null;active?.destroy();active=null;current=null;$('#player').hidden=true;$('#game-actions').hidden=false;render()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(active||consolePlayer))$('#leave').click()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active&&!appPaused&&!$('#pause-mode').disabled)$('#pause-mode').click()});
render();const id=new URLSearchParams(location.hash.slice(1)).get('play');if(id){const game=library.find(x=>x.id===id);if(game)play(game)}
if(location.hostname!=='appassets.androidplatform.net'&&location.protocol.startsWith('http')){
 fetch('/api/online/public-catalog',{signal:AbortSignal.timeout(4500)}).then(r=>r.ok?r.json():null).then(data=>{
  const names={neon:'Neon',forest:'Forest',sunset:'Sunset',ice:'Ice'};
  const list=(data?.games||[]).filter(item=>/^[0-9a-f]{36}$/.test(item.id)&&names[item.config?.theme]);
  list.forEach((item,i)=>library.push({id:item.id,title:names[item.config.theme]+' Creator Run '+(i+1),genre:'Runner',icon:'✦',color:'#744580',description:'An approved game from the Creator Studio.',community:true,rules:item.config}));
  if(list.length&&(tab==='home'||tab==='discover'))render();
 }).catch(()=>{});
}
})();
