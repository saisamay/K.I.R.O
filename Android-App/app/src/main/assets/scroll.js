'use strict';
(()=>{
const $=s=>document.querySelector(s), auth=window.KiroAuth, screen=$('#screen'), userDialog=$('#game-dialog'), engine=window.RunnerConfig, sdk=window.PreviewGameSDK;
const legacy=window.ARC_GAMES||[];
const built=window.ARC_GAMES_V2||legacy;
const lookup=id=>games.find(g=>g.id===id)||legacy.find(g=>g.id===id)||null;
let authPane=null, accessEpoch=0,homePromise=null,authBusy=false;
const loginMetrics={};window.KiroLoginMetrics=loginMetrics;
function measure(name,start){loginMetrics[name]=Math.round(performance.now()-start)}
const mfaChoice=new Set();
let games=[...built], user=null, verificationPane=null, d=null, route='home', authMode='login', selected='solo', group='', model=null, pending=null, liveView=0, playActive, playData, seq=0, playLeft=false, feedPos=0;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;if(cls)x.className=cls;return x};
const b=(text,fn,cls)=>{const x=el('button',text,cls);x.type='button';x.onclick=async()=>{try{await fn()}catch(e){message(e.message,true)}};return x};
const a=(text,url)=>{const x=el('a',text,'link');x.href=url;return x};
const defaults=()=>({saved:[],liked:[],counts:{},played:{},best:{},coins:0,wins:[],drafts:{},made:[],groups:[],creator:'not_applied'});
const backing=()=> 'afterglow:profile:v2:'+user.uid;
const write=()=>{if(!user||!d)return;try{localStorage.setItem(backing(),JSON.stringify(auth.hosted?{liked:d.liked,counts:d.counts,played:d.played,best:d.best,wins:d.wins}:d))}catch{status('This device could not save your progress.')}};
function status(text=''){const bar=$('#app-status');bar.textContent=text;bar.hidden=!text}
function restore(){
 try{
  const raw=JSON.parse(localStorage.getItem(backing())||'{}'), clean=defaults();
  const allowed=auth.hosted?new Set(['liked','counts','played','best','wins']):null;
  for(const [k,v] of Object.entries(clean)){
   if(allowed&&!allowed.has(k))continue;
   const val=raw?.[k];
   if(Array.isArray(v)?Array.isArray(val):v!==null&&typeof v==='object'?val&&typeof val==='object'&&!Array.isArray(val):typeof v===typeof val)clean[k]=val;
  }
  if(!auth.hosted&&Array.isArray(raw?.ledger))clean.ledger=raw.ledger;
  return clean;
 }catch{return defaults()}
}
const api=(p,body)=>auth.api(p,body);
const message=(text,err=false)=>{const n=$('#notice');if(n){n.textContent=text;n.classList.toggle('error',err)}};
const gameName=cfg=>({neon:'Neon',forest:'Forest',ice:'Ice',sunset:'Sunset'}[cfg?.theme]||'Creator')+' Run';
function wrap(...items){const n=el('div','','wrap');n.append(...items);screen.replaceChildren(n);return n}
function control(kind,label){const x=el(kind);x.setAttribute('aria-label',label);return x}
const routes=new Set(['home','discover','saved','profile','mog','inbox']);
const pageStack=[];
const pagePositions=new Map();
let nativeNavigation=false;
function capturePage(){
 const scroll=route==='home'?($('.game-feed')?.scrollTop??feedPos):screen.scrollTop;
 return {route,scroll};
}
function showPage(next,position=0){
 route=next;
 if(next==='home')feedPos=position;
 screen.scrollTop=0;
 render();
 if(next!=='home')screen.scrollTop=position;
}
function notifyNative(){
 if(nativeNavigation){try{window.gameHost.postMessage(JSON.stringify({type:'shell:route',route:user&&!userDialog.open?route:''}));}catch{nativeNavigation=false;document.documentElement.classList.remove('kiro-native')}}
}
window.KiroEnableNativeNavigation=()=>{
 if(typeof window.gameHost?.postMessage!=='function')return;
 nativeNavigation=true;document.documentElement.classList.add('kiro-native');notifyNative();
};
window.KiroNavigate=next=>{
 if(['home','discover','saved','profile'].includes(next)&&!userDialog.open)go(next);
};
window.KiroBack=()=>{
 if(userDialog.open)return closeGame();
 if(!user){
  if(authMode==='signup'){authMode='login';authForm();return true}
  return false;
 }
 const previous=pageStack.pop();
 if(!previous)return false;
 const here=capturePage();pagePositions.set(here.route,here.scroll);
 showPage(previous.route,previous.scroll);
 return true;
};
function visibility(){
 notifyNative();
 $('#login').hidden=Boolean(user);$('#shell').hidden=!user;
 $('#auth-mode').textContent=auth.hosted?'Sign in with your Kiro account.':'Offline preview account. Use a test password, not one you use elsewhere.';
}
function authForm(){
 $('#login-title').textContent=authMode==='signup'?'Create your account':'Log in';
 $('#auth-submit').textContent=authMode==='signup'?'Sign up':'Log in';
 $('#auth-toggle').textContent=authMode==='signup'?'Back to login':'Create account';
 const show=authMode==='signup',showName=show&&!auth.hosted;$('#name-label').hidden=!showName;$('#account-name').hidden=!showName;$('#account-name').required=showName;
 $('#password').autocomplete=show?'new-password':'current-password';
 $('#auth-error').textContent='';
 $('#auth-reset').hidden=show||!auth.hosted;
}
$('#auth-reset').onclick=async()=>{
 const email=$('#email');
 if(!email.value.trim()||!email.checkValidity()){email.focus();$('#auth-error').textContent='Enter your email address first.';return}
 try{await auth.reset(email.value);$('#auth-error').textContent='If that address has a Kiro account, check its inbox for a reset link.'}
 catch(e){$('#auth-error').textContent=e.message}
};
$('#auth-toggle').onclick=()=>{authMode=authMode==='signup'?'login':'signup';authForm()};
$('#auth-form').onsubmit=async e=>{
 e.preventDefault();if(authBusy)return;authBusy=true;const start=performance.now();Object.keys(loginMetrics).forEach(k=>delete loginMetrics[k]);const submit=$('#auth-submit'),toggle=$('#auth-toggle'),reset=$('#auth-reset');submit.disabled=toggle.disabled=reset.disabled=true;submit.textContent=authMode==='signup'?'Creating account…':'Signing in…';$('#auth-error').textContent='';
 try{const next=await auth.open(authMode,$('#email').value,$('#password').value,$('#account-name').value);measure('firebaseMs',start);$('#password').value='';await access(next)}
 catch(err){ const s=err.code||'';$('#auth-error').textContent=s.includes('invalid-credential')?'Email or password is incorrect.':s.includes('email-already')?'This email is already registered.':err.message; }
 finally{authBusy=false;submit.disabled=toggle.disabled=reset.disabled=false;submit.textContent=authMode==='signup'?'Sign up':'Log in'}
};
function clearVerificationPane(){
 if(authPane){authPane.remove();authPane=null;$('#auth-form').hidden=false;}

 if(!verificationPane)return;
 verificationPane.dispose();verificationPane.element.remove();verificationPane=null;
 $('#auth-form').hidden=false;$('#login').setAttribute('aria-labelledby','login-title');
}
function verifyEmailPane(account){
 const login=$('#login'), form=$('#auth-form');
 login.hidden=false;$('#shell').hidden=true;form.hidden=true;form.style.display='none';
 login.setAttribute('aria-labelledby','verify-title');
 verificationPane=window.KiroEmailVerificationUI.mount({
  titleId:'verify-title',email:account.email,initialStatus:account.verificationSent,
  async check(){const next=await auth.checkVerification();if(!next||next.verified){await access(next);return true}return false},
  resend:()=>auth.resendVerification(),change:async()=>{await auth.close();await access(null)}
 });
 login.append(verificationPane.element);
}
function gate(title,description){
 clearVerificationPane();
 const form=$('#auth-form');form.hidden=true;form.style.display='none';$('#login').hidden=false;$('#shell').hidden=true;
 const pane=el('section','','auth-gate');authPane=pane;pane.append(el('p','Kiro','wordmark'),el('h1',title),el('p',description));$('#login').append(pane);
 const feedback=el('p');feedback.setAttribute('role','status');
 const input=(label,type='text',max=60)=>{const x=control('input',label);x.type=type;x.maxLength=max;x.placeholder=label;pane.append(el('p',label),x);return x};
 const action=(label,fn)=>{const btn=el('button',label,'brand-button');btn.type='button';btn.onclick=async()=>{if(authPane!==pane)return;const buttons=[...pane.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);feedback.textContent='';try{await fn()}catch(e){if(authPane===pane)feedback.textContent=e.message||'Try again.'}finally{buttons.forEach(x=>x.disabled=false)}};pane.append(btn);return btn};
 const cancel=()=>action('Sign out / change account',async()=>{await auth.cancelTotp();await auth.close();await access(null)});
 pane.append(feedback);return {pane,input,action,cancel,feedback};
}
function challengeGate(next){
 const g=gate('Two-factor verification','Enter the six-digit code from your authenticator app.');
 const select=control('select','Authenticator');for(const f of next.factors){const o=el('option',f.name);o.value=f.uid;select.append(o)}g.pane.append(select);
 const code=g.input('Authenticator code','text',6);code.inputMode='numeric';code.autocomplete='one-time-code';
 g.action('Verify and log in',async()=>{const started=performance.now();const result=await auth.resolveTotp(select.value,code.value.trim());measure('totpMs',started);code.value='';await access(result)});g.cancel();
}
function enrollGate(next){
 const g=gate('Secure your account','Optional: use an authenticator app for two-factor authentication.');
 const password=g.input('Confirm password','password',100);password.autocomplete='current-password';
 g.action('Set up authenticator',async()=>{let data;try{data=await auth.beginTotp(password.value)}finally{password.value=''}
  if(authPane!==g.pane)return;
  const setup=gate('Connect authenticator','In Microsoft Authenticator, tap + → Other account, then scan this QR code. Use the new Kiro entry, not an existing Microsoft account.');
  const qr=window.qrcode(0,'M');qr.addData(data.uri,'Byte');qr.make();
  const image=el('img');image.alt='Scan this private Kiro authenticator setup code';image.className='totp-qr';image.src=qr.createDataURL(5,20);setup.pane.append(image);
  const manual=el('details');manual.append(el('summary','Setting up on the same phone? Enter key manually'));const secret=el('code',data.key);secret.style.overflowWrap='anywhere';manual.append(secret);setup.pane.append(manual);
  setup.pane.append(el('p','Keep this setup key private. Enable automatic date and time on your phone. Use a fresh six-digit code from the new Kiro entry.'));
  if(Number.isFinite(Date.parse(data.deadline)))setup.pane.append(el('p','Setup expires at '+new Date(data.deadline).toLocaleTimeString()+'. Start again if expired.'));
  const code=setup.input('Authenticator code','text',6);code.inputMode='numeric';code.autocomplete='one-time-code';
  setup.action('Verify and enable',async()=>{const result=await auth.finishTotp(code.value.replace(/\s/g,''));code.value='';secret.textContent='';image.removeAttribute('src');mfaChoice.add(result.uid);await access(result)});
  setup.action('Generate new QR code',async()=>{await auth.cancelTotp();secret.textContent='';image.removeAttribute('src');enrollGate(next)});setup.cancel();
 });
 g.action('Skip for now',async()=>{await auth.cancelTotp();mfaChoice.add(next.uid);await access(next)});g.cancel();
}
function profileGate(next){
 const g=gate('Complete your profile','Choose a unique username and enter your personal details.');
 const first=g.input('First name'),last=g.input('Last name'),username=g.input('Username','text',24),bio=g.input('Bio (optional)','text',300);
 username.autocomplete='username';first.autocomplete='given-name';last.autocomplete='family-name';
 g.action('Create profile',async()=>{await auth.api('onboarding-complete',{firstName:first.value.trim(),lastName:last.value.trim(),username:username.value.trim(),bio:bio.value.trim()});await access(next)});g.cancel();
}
function connectionGate(next){
 const g=gate('Connection unavailable','We could not verify your account with the Kiro backend. Your account and data have not been deleted.');
 g.action('Retry',()=>access(next));g.cancel();
}
async function access(next){
 const started=performance.now(),epoch=++accessEpoch, prior=user?.uid;homePromise=null; if(auth.hosted&&prior&&prior!==next?.uid){try{localStorage.removeItem('afterglow:profile:v2:'+prior)}catch{}} if(!next)mfaChoice.clear();
 clearVerificationPane();$('#auth-form').style.removeProperty('display');
 gateReset();user=null;model=null;d=null;pending=null;screen.replaceChildren();$('#shell').hidden=true;$('#login').hidden=false;notifyNative();
 if(auth.hosted&&next?.challenge){challengeGate(next);return}
 if(auth.hosted&&next&&!next.verified){status();verifyEmailPane(next);return}
 if(auth.hosted&&next){
  const checkStarted=performance.now();$('#auth-error').textContent='Checking your account…';
  let state;try{state=await auth.api('onboarding-status',{})}catch{if(epoch===accessEpoch)connectionGate(next);return}
  if(epoch!==accessEpoch)return;measure('accountCheckMs',checkStarted);
  if(!state.complete){if(!next.totp&&!mfaChoice.has(next.uid)){enrollGate(next);return}profileGate(next);return}
  next={...next,name:state.profile.name};
  model={uid:next.uid,profile:state.profile,homeReady:false,mineReady:false,mine:[],cursors:{},loading:{},failed:{},saved:[],friends:[],groups:[],ledger:[]};
 }
 user=next;
 if(!user){visibility();authMode='login';authForm();return}
 d=restore();status();
 if(epoch!==accessEpoch)return;
 visibility();go('home');measure('verifiedToHomeMs',started);
 if(auth.hosted){status('Syncing your games…');loadHome().catch(()=>{});}else openSharedGame();
}
function openSharedGame(){const id=new URLSearchParams(location.hash.slice(1)).get('play');const g=lookup(id);if(g){history.replaceState(null,'',location.pathname+location.search);launch(g)}}
function gateReset(){ pageStack.length=0;pagePositions.clear();route='home';selected='solo';group='';feedPos=0;games=[...built]; if(userDialog.open)closeGame();}
const accountSections=['saved','friends','groups','ledger'];
const sectionPage=(section,cursor)=>api('account-page',{section,limit:20,...(cursor?{cursor}:{})});
function redrawAfterSync(){if(!user||userDialog.open||authPane)return;if(route==='home')feedPos=$('.game-feed')?.scrollTop??feedPos;render()}
function applyHome(current,result){
 Object.assign(current,{uid:result.uid,profile:result.profile,admin:result.admin,creator:result.creator,homeReady:true});
 current.saved=result.saved.items;current.cursors.saved=result.saved.nextCursor;
 d.saved=[...current.saved];write();
 games=[...built,...result.published.map(row=>fromGame(row.config,row.id,row.creatorName||'Community'))];
}
async function loadHome(){
 if(homePromise)return homePromise;
 const current=model,epoch=accessEpoch,started=performance.now();if(!current||!user)return;
 current.loading.home=true;delete current.failed.home;
 const task=(async()=>{try{
  const result=await api('home-data',{});if(model!==current||epoch!==accessEpoch||result.uid!==user?.uid)return;
  applyHome(current,result);measure('homeSyncMs',started);status();redrawAfterSync();if(route==='home'&&!userDialog.open)openSharedGame();
 }catch(error){if(model===current&&epoch===accessEpoch){current.failed.home=true;status('Game sync failed. Open My Games or Profile to retry.');redrawAfterSync()}throw error}
 finally{current.loading.home=false;if(homePromise===task)homePromise=null}})();
 homePromise=task;return task;
}
function loadMine(){
 const current=model;if(!current?.homeReady||current.mineReady||current.loading.mine||current.failed.mine)return;
 current.loading.mine=true;const epoch=accessEpoch;
 api('my-games').then(result=>{if(model===current&&epoch===accessEpoch){current.mine=result.games||[];current.mineReady=true}},()=>{if(model===current&&epoch===accessEpoch)current.failed.mine=true}).finally(()=>{current.loading.mine=false;if(model===current&&route==='profile'&&!authPane)redrawAfterSync()});
}
function loadingScreen(label,failed,retry){
 const panel=wrap(el('h1',label),el('p',failed?'Could not load your account data. Try again.':'Loading your online data…','fine'));
 if(failed)panel.append(b('Retry',retry,'brand-button'));
 if(route==='profile')panel.append(b('Log out',async()=>{await auth.close();await access(null)}));
}
async function refresh(){
 if(homePromise)await homePromise.catch(()=>{});
 if(!user)return;
 const uid=user.uid, epoch=accessEpoch;
 const [me,mine,published,saved]=await Promise.all([api('me',{compact:true}),api('my-games'),api('published'),sectionPage('saved')]);
 if(user?.uid!==uid||epoch!==accessEpoch)return;
 model={...me,homeReady:true,mineReady:true,mine:mine.games||[],cursors:{saved:saved.nextCursor},loading:{},failed:{}};
 accountSections.forEach(section=>{model[section]=section==='saved'?saved.items:[]});
 d.saved=[...model.saved];write();
 games=[...built,...(published.games||[]).map(row=>fromGame(row.config,row.id,row.creatorName||'Community'))];
}
async function loadAccountPage(section){
 const current=model, cursor=current?.cursors?.[section];if(!current||cursor===null||current.loading[section])return false;
 current.loading[section]=true;delete current.failed[section];let result;
 try{result=await sectionPage(section,cursor)}catch(error){current.failed[section]=true;throw error}finally{delete current.loading[section]}
 if(model!==current||current.cursors[section]!==cursor)return false;
 const seen=new Set(current[section].map(x=>x?.id??x));
 const newItems=result.items.filter(x=>!seen.has(x?.id??x));
 current[section].push(...newItems);current.cursors[section]=result.nextCursor;
 if(section==='saved'){d.saved=[...new Set([...d.saved,...newItems])];write()}
 return true;
}
function accountMore(section,label,redraw){
 return model&&(model.cursors[section]||model.failed[section])?b(label,async()=>{if(await loadAccountPage(section))redraw()}):null;
}
function hydrateAccountSection(section,expectedRoute){
 const current=model;if(!current||current.cursors[section]!==undefined||current.loading[section]||current.failed[section])return;
 const redraw=()=>{if(model===current&&route===expectedRoute)render()};
 loadAccountPage(section).then(redraw,redraw);
}
function fromGame(cfg,id,name){return {id,title:gameName(cfg),genre:'Runner',icon:'✦',color:'#433588',description:'Built with Make Your Own Game',rules:cfg,creator:name,custom:true}}
function go(next){
 if(!user||!routes.has(next))return;
 const here=capturePage();
 if(next===here.route){
  showPage(next,here.scroll);return;
 }
 pagePositions.set(here.route,here.scroll);
 pageStack.push(here);
 if(pageStack.length>28)pageStack.shift();
 showPage(next,pagePositions.get(next)||0);
}
document.querySelectorAll('[data-route]').forEach(x=>x.onclick=()=>go(x.dataset.route));
$('#inbox').onclick=()=>go('inbox');
function render(){
 notifyNative();
 document.querySelectorAll('[data-route]').forEach(x=>x.dataset.route===route?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
 $('#screen-name').textContent=({home:'Game Scroll',discover:'Discover',saved:'My Games',mog:'Make Your Own Game',profile:'Profile',inbox:'Friends & chat'})[route]||'';
 const view=++liveView;
 try{
 if(auth.hosted&&['saved','profile','mog','discover'].includes(route)&&!model?.homeReady){loadingScreen('Loading Kiro',model?.failed.home,()=>loadHome());return}
 if(auth.hosted&&route==='profile'&&!model.mineReady){loadMine();loadingScreen('Your profile',model.failed.mine,()=>{delete model.failed.mine;render()});return}
 if(route==='home')showFeed();
 else if(route==='saved')showSaved();
 else if(route==='discover')showDiscover();
 else if(route==='profile')showProfile();
 else if(route==='mog')showMog();
 else {showExtras();const x=screen.firstChild; if(auth.hosted)x.append(a('Open inbox, groups, meetings & rewards','club.html?from=scroll'));else x.append(el('p','Friends, messaging, and real group collaboration are available in the connected Firebase build.'))}
 if(pending&&view===liveView)message(pending);pending=null;
 }catch(err){
  const recovery=wrap(el('h1','Kiro could not open this screen'),el('p','Try reloading. Your account and saved games will not be cleared.'));
  recovery.append(b('Reload Kiro',()=>location.reload(),'brand-button'));
  console.error('Kiro render failed',err?.name||'Error');
 }
}
function ranked(){return [...games].sort((l,r)=>(d.counts[r.genre]||0)-(d.counts[l.genre]||0));}
async function toggleSaved(id){if(auth.hosted&&!model?.homeReady)throw Error('Saved games are still syncing.');const current=d,epoch=accessEpoch,saved=!d.saved.includes(id);if(auth.hosted)await api('saved-set',{gameId:id,saved});if(epoch!==accessEpoch||d!==current)return;d.saved=saved?[...new Set([...d.saved,id])]:d.saved.filter(x=>x!==id);write()}
function flip(xs,id){return xs.includes(id)?xs.filter(x=>x!==id):[...xs,id]}
function tile(game){const t=b('',()=>launch(game),'tile');t.setAttribute('aria-label',game.title);t.style.setProperty('--tone',game.color);t.append(el('span',game.icon),document.createTextNode(game.title));return t}
function grid(list){const g=el('div','','grid');g.append(...list.map(tile));return g}
function showFeed(){
 const root=el('section','','game-feed');root.setAttribute('aria-label','Vertical Game Scroll');root.tabIndex=0;screen.replaceChildren(root);
 for(const g of ranked()){
  const row=el('article','','reel');row.style.setProperty('--tone',g.color);row.dataset.game=g.id;
  const play=b('Play game',()=>launch(g),'brand-button');
  const art=el('div',g.icon,'reel-art');art.setAttribute('aria-hidden','true');row.append(art);
  const label=el('div','','reel-meta');label.append(el('small','@'+(g.creator||'kiro')+' · '+g.genre),el('h2',g.title),el('p',g.description),play);
  const controls=el('div','','reel-actions');
  function toggle(key,label,icon){const x=b('',async()=>{
   if(key==='saved')await toggleSaved(g.id);else d[key]=flip(d[key],g.id);
   if(key==='liked')d.counts[g.genre]=Math.max(0,(d.counts[g.genre]||0)+(d[key].includes(g.id)?1:-1));
   write();x.setAttribute('aria-pressed',String(d[key].includes(g.id)));
  });
   x.append(el('strong',icon),document.createTextNode(label));x.setAttribute('aria-label',label);x.setAttribute('aria-pressed',String(d[key].includes(g.id)));if(key==='saved'&&auth.hosted&&!model?.homeReady)x.disabled=true;return x;
  }
  const send=b('',()=>share(g));send.setAttribute('aria-label','Share');send.append(el('strong','↗'),document.createTextNode('Share'));
  controls.append(toggle('liked','Like','♡'),toggle('saved','Save','▱'),send);row.append(label,controls);root.append(row);
 }
 root.scrollTop=feedPos;
 root.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();root.scrollBy({top:e.key==='ArrowDown'?root.clientHeight:-root.clientHeight,behavior:'smooth'});}});
}
async function share(g){
 const shareURL=new URL(location.href);shareURL.hash='play='+encodeURIComponent(g.id);
 if(location.hostname==='appassets.androidplatform.net'&&!g.custom&&window.gameHost?.postMessage){
   window.gameHost.postMessage(JSON.stringify({type:'share:game',gameId:g.id}));return;
 }
 if(navigator.share){try{await navigator.share({title:g.title,url:shareURL.href});return}catch(e){if(e.name==='AbortError')return}}
 if(navigator.clipboard&&location.hostname!=='appassets.androidplatform.net'){await navigator.clipboard.writeText(shareURL.href);return;}
 if(window.gameHost?.postMessage&&!g.custom)window.gameHost.postMessage(JSON.stringify({type:'share:game',gameId:g.id}));
}
function showExtras(){
 const root=wrap(el('h1','Friends & challenges'),el('p','Friend challenges and quick ways to play. No posts.'));
 const strip=el('div','','home-strip');
 const story=b('',()=>go('mog'));story.append(el('span','+','orb'),document.createTextNode('Your game'));strip.append(story);
 for(const g of built.slice(0,5)){
  const x=b('',()=>launch(g));x.append(el('span',g.icon,'orb'),document.createTextNode(g.title));strip.append(x);
 }
 root.append(strip,b('Open Game Scroll',()=>go('home'),'brand-button'),el('h2','Recommended for you'),grid(ranked().slice(0,9)));
 if(auth.hosted){const version=liveView;api('stories').then(r=>{
  if(version!==liveView||!r.stories?.length)return;
  const group=el('div','','row');group.append(el('h2','Friends’ challenges'));
  for(const s of r.stories){const g=games.find(g=>g.id===s.gameId);if(g)group.append(b(s.text||g.title,()=>launch(g)))}
  root.insertBefore(group,root.children[3]);
 }).catch(()=>{});}
}
function showDiscover(){
 const q=control('input','Search games');q.type='search';q.placeholder='Search games';const cats=control('select','Game category');
 for(const c of ['All genres',...new Set(games.map(g=>g.genre))])cats.append(el('option',c));
 const body=el('div');const refresh=()=>{
  const list=ranked().filter(g=>(cats.selectedIndex===0||g.genre===cats.value)&&(g.title+' '+g.genre+' '+g.description).toLowerCase().includes(q.value.trim().toLowerCase()));
  if(!list.length){body.replaceChildren(el('p','No games match.'));return}
  if(q.value.trim()||cats.selectedIndex){body.replaceChildren(grid(list));return}
  const popular=[...list].filter(g=>d.played[g.id]).sort((a,b)=>d.played[b.id]-d.played[a.id]);
  const recent=list.filter(g=>g.custom);
  body.replaceChildren(el('h2','Recommended for you'),grid(list.slice(0,5)),
    el('h2','Most played on this device'),popular.length?grid(popular.slice(0,5)):el('p','Your most-played games will appear here.'),
    el('h2','Recently published'),recent.length?grid(recent.slice(0,5)):el('p','No community games published yet.'),
    el('h2','All games'),grid(list));
 };
 q.oninput=refresh;cats.onchange=refresh;wrap(el('h1','Discover'),q,cats,body);refresh();
}
function showSaved(){
 const root=wrap(el('h1','My Games'),el('p','Pick up a saved game or remove it from your collection.'));const notice=el('p');notice.id='notice';notice.setAttribute('role','status');root.append(notice);
 const entries=d.saved.map(lookup).filter(Boolean);
 if(!entries.length)root.append(el('p','No games shown.'),b('Browse games',()=>go('home')));
 for(const g of entries){const row=el('div','','row');row.append(tile(g),b('Remove '+g.title,()=>{return toggleSaved(g.id).then(showSaved)}));root.append(row)}
 const more=accountMore('saved','Load more saved games',showSaved);if(more)root.append(more);
}
function profileSource(){return auth.hosted? (model?.mine||[]):d.made;}
function showProfile(){
 hydrateAccountSection('friends','profile');hydrateAccountSection('ledger','profile');
 const name=model?.profile?.name||user.name||'Player', made=profileSource();
 const root=wrap(el('h1',name));const head=el('div','','profile-head'),avatar=el('div',name.charAt(0).toUpperCase(),'avatar');
 const info=el('div');const stats=el('div','','triad');
 for(const [n,t] of [[made.length,'Games'],[model?.friends?.filter(x=>x.status==='accepted').length||0,'Friends'],[model?.profile?.coins??d.coins,auth.hosted?'Coins':'Demo coins']]){const s=el('div');s.append(el('strong',String(n)),document.createTextNode(t));stats.append(s);if(t==='Friends'&&model){if(model.cursors.friends)s.querySelector('strong').textContent=String(n)+'+';else if(model.cursors.friends===undefined)s.querySelector('strong').textContent='…';const more=accountMore('friends','Load more friends',showProfile);if(more)s.append(more)}}
 info.append(stats,el('p',auth.hosted?'Creator profile':'Local preview profile'));head.append(avatar,info);root.append(head);
 const tab=el('div','','profile-mode'),section=el('section');
 const gamesTab=b('▦  Games',()=>renderSection('games')), savedTab=b('▱  Saved',()=>renderSection('saved'));
 const notice=el('p','','fine');notice.id='notice';tab.append(gamesTab,savedTab);
 const actions=el('div','','row');actions.append(b('Make Your Own Game',()=>go('mog'),'brand-button'),b('Log out',async()=>{await auth.close();await access(null)}));
 if(auth.hosted){if(user.totp)actions.append(el('p','Authenticator enabled'));else actions.append(b('Enable two-factor authentication',()=>enrollGate(user),'brand-button'));}
 const activity=el('section');
 activity.append(el('h2','Activity & progress'),el('p','Games played: '+Object.keys(d.played).length),
  el('p','Creator status: '+(model?.creator||d.creator).replace('_',' ')));
 for(const g of [...new Map([...games,...legacy].map(g=>[g.id,g])).values()].filter(g=>d.played[g.id]))activity.append(el('p',g.title+' · best '+(d.best[g.id]||0)+(d.wins.includes(g.id)?' · milestone complete':'')));
 const ledger=el('section');ledger.append(el('h2','Coin history'));
 const entries=auth.hosted?(model?.ledger||[]):(d.ledger||[]);
 if(!entries.length)ledger.append(el('p',model?.loading?.ledger?'Loading rewards…':'No rewards shown.'));
 for(const event of entries)ledger.append(el('p','+'+event.coins+' coins · '+event.reason));
 const ledgerMore=accountMore('ledger','Load more coin history',showProfile);if(ledgerMore)ledger.append(ledgerMore);
 root.append(tab,section,activity,ledger,actions,notice);
 function renderSection(tabName){
  gamesTab.setAttribute('aria-pressed',String(tabName==='games'));savedTab.setAttribute('aria-pressed',String(tabName==='saved'));
  if(tabName==='saved'){const saved=games.filter(g=>d.saved.includes(g.id));section.replaceChildren(saved.length?grid(saved):el('p','No games saved yet.'));const more=accountMore('saved','Load more saved games',()=>renderSection('saved'));if(more)section.append(more);return}
  if(!made.length){
   const first=el('div','','first-game');first.append(el('h2','Create your first game'),el('p','Describe an idea and turn it into a game. Make it solo or with a group.'),b('Start MOG',()=>go('mog'),'brand-button'));section.replaceChildren(first);return;
  }
  const madeGrid=grid(made.map((g,i)=>fromGame(g.config,g.id||('mine-'+i),name)));
  madeGrid.setAttribute('aria-label','Games developed by '+name);
  section.replaceChildren(madeGrid);
 }
 renderSection('games');
}
function choice(name,value,holder){
 const x=b(name,()=>{selected=value;render()});x.setAttribute('aria-pressed',String(selected===value));holder.append(x);
}
function showMog(){
 const root=wrap(b('‹ Profile',()=>{if(!window.KiroBack())go('profile')}),el('h1','Make Your Own Game'),el('p','Start with a prompt, test the result, then refine it.'));
 const notice=el('p','','fine');notice.id='notice';notice.setAttribute('role','status');root.append(notice);
 const level=auth.hosted?(model?.creator||'not_applied'):d.creator;
 if(level!=='approved'){
  if(level==='pending'){
   root.append(el('p',auth.hosted?'Your creator application is under review.':'Your preview creator application is pending.'));
   if(auth.hosted)root.append(b('Check status',async()=>{await refresh();render()}));
   else root.append(b('Approve in demo',()=>{d.creator='approved';write();render()}));
   return;
  }
  const note=control('textarea','Creator application');note.placeholder='What would you like to build?';note.maxLength=400;
  root.append(note,b('Apply for creator access',async()=>{
   if(!note.value.trim())throw Error('Describe what you want to create.');
   if(auth.hosted){await api('apply-creator',{note:note.value});await refresh()}else{d.creator='pending';write()}render();
  }));return;
 }
 const selector=el('div','','choice');choice('Solo', 'solo',selector);choice('Group','group',selector);root.append(selector);
 let workspace='solo', selectedGroup=null;
 if(selected==='group'){
  hydrateAccountSection('groups','mog');
  const groups=auth.hosted?(model?.groups||[]):d.groups;
  const chooser=control('select','MOG group');chooser.append(el('option','Choose a group'));chooser.firstChild.value='';
  groups.forEach(g=>{const o=el('option',g.title);o.value=g.id;chooser.append(o)});chooser.value=group;
  chooser.onchange=()=>{group=chooser.value;render()};root.append(chooser);const more=accountMore('groups','Load more groups',render);if(more)root.append(more);
  const name=control('input','New group name');name.placeholder='New group name';name.maxLength=45;root.append(name);
  let codes=null;
  if(auth.hosted){codes=control('input','Friend codes');codes.placeholder='Accepted friend codes, comma separated';root.append(codes);}
  else root.append(el('p','Offline groups are local drafts only. Sign in to a connected build to collaborate.','fine'));
  root.append(b('Create group',async()=>{
   const title=name.value.trim();if(!title)throw Error('Enter a group name.');
   if(auth.hosted){const members=codes.value.split(',').map(x=>x.trim()).filter(Boolean);if(!members.length)throw Error('Add at least one accepted friend code.');const result=await api('group-create',{title,members});group=result.id;await refresh()}
   else {group=crypto.randomUUID();d.groups.push({id:group,title});write();}render();
  }));
  selectedGroup=groups.find(g=>g.id===group);if(!selectedGroup)return;workspace=selectedGroup.id;
 }
 const draft=auth.hosted?(selectedGroup||model?.profile||{}):(d.drafts[workspace]||{}), config=draft.config;
 const box=el('div','','mog-form');const prompt=control('textarea','Game prompt');prompt.maxLength=400;prompt.placeholder='Make a neon runner with double jumps';
 const create=b(config?'Refine game':'Generate game',async()=>{
  if(!prompt.value.trim())throw Error('Write a prompt first.');
  create.disabled=true;
  try{
   if(auth.hosted){const result=await api('draft-generate',{prompt:prompt.value,revision:draft.revision||0,...(selectedGroup?{groupId:workspace}:{})});if(!result.recognized)throw Error('Try changing the theme, jump count, speed, or obstacle spacing.');await refresh();}
   else{
    let r=engine.interpret(prompt.value,config||engine.defaults);
    if(location.hostname!=='appassets.androidplatform.net'){try{const answer=await fetch('/api/studio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt.value,current:config||engine.defaults})});if(answer.ok)r=await answer.json();}catch{}}
    if(!r.recognized)throw Error('Try changing the theme, jump count, speed, or obstacle spacing.');
    d.drafts[workspace]={config:engine.patchConfig(engine.defaults,r.config),revision:(draft.revision||0)+1};write();
   }
   pending='Saved the new version.';render();
  }catch(e){if(auth.hosted&&/Draft changed/.test(e.message)){await refresh();pending='A collaborator saved a newer version. The newest draft is loaded.';render()}else throw e}
  finally{create.disabled=false}
 },'brand-button');
 box.append(prompt,create);root.append(box);
 if(config){
  const card=el('section','','work-card');card.append(el('h3',gameName(config)),el('p','Revision '+draft.revision+' · '+config.speed+' speed · '+config.jumps+' jump(s)'));
  const row=el('div','','row');
  row.append(b('Play preview',()=>launch(fromGame(config,'mine-'+workspace,user.name))));
  row.append(b('Submit for review',async()=>{
   if(auth.hosted){await api('draft-submit',selectedGroup?{groupId:workspace}:{});message('Submitted. Approved games appear on your profile.');}
   else {if(draft.submitted)throw Error('This revision is already submitted.');draft.submitted=true;write();pending='Submitted for demo review.';render();}
  }));
  if(!auth.hosted&&draft.submitted)row.append(b('Approve in demo',()=>{
   const id='draft-'+workspace+'-'+draft.revision;
   if(!d.made.some(g=>g.id===id)){d.made.unshift({id,config,group:workspace!=='solo'});write();}
   go('profile');
  }));
  if(auth.hosted&&selectedGroup)row.append(b('Refresh shared draft',async()=>{await refresh();render()}));
  const sources=el('details');sources.append(el('summary','Generated game files'));
  sources.addEventListener('toggle',()=>{
   if(!sources.open||sources.children.length>1)return;
   const files=window.KiroRunnerSource.compileRunner(config);
   for(const [name,code] of Object.entries(files)){
    const block=el('pre',code,'source-code');block.tabIndex=0;
    const bytes=new Blob([code],{type:'text/plain;charset=utf-8'});
    const link=a('Download '+name,URL.createObjectURL(bytes));link.download=name;
    link.addEventListener('click',()=>setTimeout(()=>{URL.revokeObjectURL(link.href);link.href=URL.createObjectURL(bytes)},1000));
    sources.append(el('h4',name),link,block);
   }
  });
  card.append(row,sources);root.append(card);
 }
}
function markComplete(game,score,level=1){
 sdk.saveProgress({score:Math.max(0,Math.floor(score)),level});
 sdk.emit('level:complete',{gameId:game.id,score,level});
 sdk.emit('achievement:earned',{gameId:game.id,achievement:'first-completion',level});
 if(!auth.hosted||game.id==='slide')sdk.emit('reward:eligible',{gameId:game.id,level});
}
function creditDemo(game){
 if(d.wins.includes(game.id))return;
 d.wins.push(game.id);
 if(auth.hosted)return;
 const coins=game.genre==='Runner'?4:3;
 d.coins+=coins;d.ledger=[{coins,reason:game.title+' milestone',time:Date.now()},...(d.ledger||[])];
}
function record(g){d.played[g.id]=(d.played[g.id]||0)+1;d.counts[g.genre]=(d.counts[g.genre]||0)+1;write()}
function prism(stage,game,launchSeq){
 const status=$('#game-state'),levels=el('div','','row'), board=el('div','','cells');stage.append(levels,board);
 let attempt=0;
 const still=n=>userDialog.open&&launchSeq===seq&&attempt===n;
 for(const level of [1,2,3]){
  const begin=b('Level '+level,async()=>{
   const n=++attempt;board.replaceChildren();status.textContent='Loading verified puzzle…';
   try{
    const p=await api('puzzle-start',{level});if(!still(n))return;
    const tiles=[...p.tiles],moves=[];let blank=tiles.indexOf(0),finished=false;
    record(game);sdk.emit('session:start',{gameId:game.id,session:launchSeq,level});
    status.textContent='Slide one adjacent tile at a time. Only the server can award coins.';
    const draw=()=>board.replaceChildren(...tiles.map((tile,i)=>{
     const key=b(String(tile||'·'),async()=>{
      if(finished||Math.abs(i%3-blank%3)+Math.abs(Math.floor(i/3)-Math.floor(blank/3))!==1)return;
      [tiles[i],tiles[blank]]=[tiles[blank],tiles[i]];blank=i;moves.push(i);
      const solved=tiles.every((value,j)=>value===(j+1)%9);
      if(!solved){draw();return}
      finished=true;draw();status.textContent='Checking your run…';
      try{
       const {reward}=await api('puzzle-claim',{level,session:p.session,moves});
       if(!still(n))return;
       d.best[game.id]=Math.max(d.best[game.id]||0,level);creditDemo(game);markComplete(game,level,level);write();
       sdk.emit('session:end',{gameId:game.id,session:launchSeq,score:level,win:true});
       await refresh();
       if(still(n))status.textContent=reward?'Verified! You earned '+reward+' coins.':'Already rewarded for this level.';
       else if(route==='profile'&&!userDialog.open)render();
      }catch(e){if(still(n))status.textContent=e.message}
     });key.disabled=finished||!tile;return key;
    }));draw();
   }catch(e){if(still(n))status.textContent=e.message}
  });levels.append(begin);
 }
 status.textContent='Choose a level to play for verified coins.';
}
let returnFocus=null, runnerTimeout=0, runnerReady=false, v2Console=null;
function playerError(game, text){
 clearTimeout(runnerTimeout);
 $('#game-state').textContent=text;
 $('#stage').replaceChildren(b('Retry game',()=>launch(game),'brand-button'));
 $('#game-controls').hidden=true;
}
function closeGame(restoreFocus=true){
 if(!userDialog.open)return false;
 clearTimeout(runnerTimeout);
 userDialog.removeAttribute('open');
 $('#shell').inert=false;
 if(playData)sdk.emit('session:exit',{gameId:playData.id,session:seq});
 v2Console?.destroy();v2Console=null;
 playActive?.destroy();playActive=null;playData=null;$('#stage').replaceChildren();
 notifyNative();
 const trigger=returnFocus;returnFocus=null;
 if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
 if(restoreFocus&&auth.hosted&&model?.homeReady&&route==='home'&&$('.game-feed button[aria-label="Save"]:disabled'))redrawAfterSync();
 return true;
}
window.KiroCloseGame=()=>closeGame();
function launch(g){
  const trigger=userDialog.open?returnFocus:document.activeElement;
  if(userDialog.open)closeGame(false);
  returnFocus=trigger;playData=g;playLeft=false;runnerReady=false;seq++;
  sdk.init({gameId:g.id,session:seq,player:user.uid});
  $('#playing').textContent=g.title;$('#game-state').textContent=g.description;$('#stage').replaceChildren();
  $('#game-score').textContent='';$('#pause-game').disabled=true;$('#pause-game').textContent='Pause';$('#reset-game').disabled=true;
  $('#run-game').disabled=false;const verified=auth.hosted&&g.id==='slide';$('#game-controls').hidden=g.genre==='Runner'||verified;
  // Android WebView can paint the native dialog backdrop without painting its top-layer contents.
  // Use a fixed, regular document layer and manage the focus/background lock explicitly.
  userDialog.setAttribute('open','');$('#shell').inert=true;
  notifyNative();$('#close-game').focus({preventScroll:true});
  try{
  if(verified)prism($('#stage'),g,seq);
  else if(g.genre==='Runner'){
    const frame=el('iframe');frame.title=g.title;
    frame.src='index.html?embed=1&namespace='+encodeURIComponent(user.uid)+(g.custom?'&preview='+encodeURIComponent(JSON.stringify(g.rules)):'&game='+encodeURIComponent(g.id));
    $('#game-state').textContent='Loading game…';
    const launchSeq=seq;
    frame.setAttribute('data-loading','');$('#stage').append(frame);
    runnerTimeout=setTimeout(()=>{
      if(userDialog.open&&seq===launchSeq&&!runnerReady)playerError(g,'The game did not finish loading. Please retry.');
    },8000);
  }else if(window.KiroConsole&&window.KiroEngines&&window.KiroEngines.has(g.id)){
    $('#game-controls').hidden=true;
    $('#game-state').textContent='Unverified preview results · no online coins';
    record(g);
    v2Console=window.KiroConsole.create({game:g,mount:$('#stage'),sdk,player:user.uid,best:d.best[g.id]||0,
      onBest(value){d.best[g.id]=Math.max(d.best[g.id]||0,value);write()},
      onComplete(result){d.best[g.id]=Math.max(d.best[g.id]||0,result.score||0);write();$('#game-state').textContent=(result.win?'Completed. ':'Round over. ')+'Unverified preview result · no online coins';},
      onExit(){closeGame()}});
    v2Console.open();
  }else playActive=window.ArcadeGames.create(g,$('#stage'),{
    score(value){$('#game-score').textContent='Score '+value;sdk.emit('score:update',{gameId:g.id,session:seq,score:value})},
    time(value){$('#game-state').textContent='Time left: '+value+'s'},
    hint(value){$('#game-state').textContent=value},
    end(result){$('#pause-game').disabled=true;$('#game-state').textContent=(result.win?'You won! ':'Round over. ')+result.detail;d.best[g.id]=Math.max(d.best[g.id]||0,result.score);
      if(result.win){if(!d.wins.includes(g.id))markComplete(g,result.score);creditDemo(g)}write();sdk.emit('session:end',{...result,gameId:g.id,session:seq});}
  });
  }catch(err){
    console.error('Kiro playback could not open',err?.name||'Error');
    playerError(g,'Could not load this game. Please retry.');
  }
}
$('#run-game').onclick=()=>{
 if(!playActive)return;
 try{playActive.start();record(playData);$('#run-game').disabled=true;$('#pause-game').disabled=false;$('#reset-game').disabled=false;sdk.emit('session:start',{gameId:playData.id,session:seq,score:0})}
 catch{playActive?.destroy();playActive=null;playerError(playData,'Could not start this game. Please retry.')}
};
$('#pause-game').onclick=()=>{if(!playActive)return;playLeft=playActive.pause();$('#pause-game').textContent=playLeft?'Resume':'Pause';sdk.emit(playLeft?'session:pause':'session:resume',{gameId:playData.id,session:seq})};
window.addEventListener('message',e=>{
 const iframe=$('#stage iframe');
 if(e.origin!==location.origin||!iframe||e.source!==iframe.contentWindow||e.data?.source!=='afterglow-runner'||!playData||!userDialog.open)return;
 if(e.data.type==='runner:ready'){
   runnerReady=true;clearTimeout(runnerTimeout);iframe.removeAttribute('data-loading');
   $('#game-state').textContent='Tap Play preview, then tap the game to jump.';
   return;
 }
 if(!runnerReady)return;
 if(e.data.type==='session:start'){record(playData);return}
 if(e.data.type!=='session:end')return;
 const n=e.data.score;if(!Number.isFinite(n)||n<0||n>100000)return;
 d.best[playData.id]=Math.max(d.best[playData.id]||0,n);
 if(n>=25){if(!d.wins.includes(playData.id))markComplete(playData,n);creditDemo(playData)}write();
});
$('#reset-game').onclick=()=>{const game=playData;if(!game)return;launch(game);$('#run-game').click()};
$('#close-game').onclick=()=>closeGame();
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&userDialog.open){e.preventDefault();closeGame()}
});
authForm();visibility();
if(auth.hosted){authBusy=true;$('#auth-submit').disabled=true;$('#auth-toggle').disabled=true;$('#auth-reset').disabled=true;$('#auth-error').textContent='Restoring your session…';}
window.addEventListener('pageshow',e=>{if(auth.hosted&&e.persisted)auth.init().then(access).catch(()=>access(null))});
auth.init().then(access).catch(e=>{$('#auth-error').textContent=e.message}).finally(()=>{authBusy=false;$('#auth-submit').disabled=false;$('#auth-toggle').disabled=false;$('#auth-reset').disabled=false});
})();
