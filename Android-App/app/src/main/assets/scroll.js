'use strict';
(()=>{
const $=s=>document.querySelector(s), auth=window.KiroAuth, screen=$('#screen'), userDialog=$('#game-dialog'), engine=window.RunnerConfig, sdk=window.PreviewGameSDK;
const legacy=window.ARC_GAMES||[];
const built=window.ARC_GAMES_V2||legacy;
const savedCatalog=new Map();
const lookup=id=>games.find(g=>g.id===id)||savedCatalog.get(id)||(!auth.hosted?legacy.find(g=>g.id===id):null)||null;
function catalogGame(row){if(row?.source==='creator'&&/^isolated-mog:[a-f0-9]{64}$/.test(row.runtimeEntry||''))return {id:row.id,title:row.title,description:row.description,genre:row.genre,icon:row.icon,color:row.color,categoryId:row.categoryId,creator:row.creatorUsername,ownerUid:row.ownerUid,publishedAt:row.publishedAt,playCount:row.playCount,activeVersionId:row.activeVersionId,canonical:true,mogPublication:row.runtimeEntry.slice('isolated-mog:'.length)};const engine=built.find(g=>g.id===row?.id);if(!engine||row.runtimeEntry!=='bundled-v2:'+row.id||engine.engine!=='v2')return null;return {...engine,title:row.title,description:row.description,genre:row.genre,icon:row.icon,color:row.color,categoryId:row.categoryId,creator:row.creatorUsername,ownerUid:row.ownerUid,publishedAt:row.publishedAt,playCount:row.playCount,activeVersionId:row.activeVersionId,canonical:true};}
const catalogGames=rows=>(rows||[]).map(catalogGame).filter(Boolean);
const mergeGames=(...lists)=>[...new Map(lists.flat().map(g=>[g.id,g])).values()];
const legacyCommunity=rows=>(rows||[]).map(row=>fromGame(row.config,row.id,row.creatorName||'Community'));
async function catalogPage(ownerUid,cursor){return api('catalog-page',{limit:20,...(ownerUid?{ownerUid}:{}),...(cursor?{cursor}:{})});}
let authPane=null, accessEpoch=0,homePromise=null,authBusy=false;
const loginMetrics={};window.KiroLoginMetrics=loginMetrics;
function measure(name,start){loginMetrics[name]=Math.round(performance.now()-start)}
const mfaChoice=new Set();
let games=auth.hosted?[]:[...built], user=null, verificationPane=null, d=null, route='home', authMode='login', selected='solo', group='', model=null, pending=null, liveView=0, playActive, playData, seq=0, playLeft=false, feedPos=0;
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
const message=(text,err=false)=>{const n=userDialog.open?$('#game-action-notice'):$('#notice');if(n){n.textContent=text;n.classList.toggle('error',err)}else status(text)};
const gameName=cfg=>({neon:'Neon',forest:'Forest',ice:'Ice',sunset:'Sunset'}[cfg?.theme]||'Creator')+' Run';
function wrap(...items){const n=el('div','','wrap');n.append(...items);screen.replaceChildren(n);return n}
function control(kind,label){const x=el(kind);x.setAttribute('aria-label',label);return x}
const routes=new Set(['home','discover','saved','profile','mog','inbox']);
const pageStack=[];
const pagePositions=new Map();
let nativeNavigation=false,nativeGameShare=false;
window.KiroEnableNativeGameShare=()=>{nativeGameShare=typeof window.gameHost?.postMessage==='function'};
const gameActionLocks=new Map();
let profilePanel='published',profilePeer=null,profileState=null,profileStateAt=0,profileTicket=0;
function capturePage(){
 const scroll=route==='home'?($('.game-feed')?.scrollTop??feedPos):screen.scrollTop;
 return {route,scroll};
}
function showPage(next,position=0){
 route=next;
 if(next==='home')feedPos=position;
 if(next==='profile'){profileStateAt=0;if(profilePeer){profilePeer=null;profilePanel='published';profileTicket++;}}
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
 if(['home','discover','saved','profile','inbox'].includes(next)&&!userDialog.open)go(next);
};
window.KiroBack=()=>{
 if(socialSheet){closeSocialSheet();return true;}
 if(route==='inbox'&&dmPeer&&!userDialog.open){dmPeer=null;showDirectInbox();return true;}
 if(userDialog.open)return closeGame();
 if(!user){
  if(authMode==='signup'){authMode='login';authForm();return true}
  return false;
 }
 if(route==='profile'&&(profilePeer||profilePanel!=='published')){profilePeer=null;profilePanel='published';profileTicket++;showProfile();return true;}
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
 visibility();go('home');if(auth.hosted)startCallPolling(epoch);measure('verifiedToHomeMs',started);
 if(auth.hosted){status('Syncing your games…');loadHome().catch(()=>{});}else openSharedGame();
}
async function openSharedGame(){const id=new URLSearchParams(location.hash.slice(1)).get('play');if(!id)return;const epoch=accessEpoch;let g=lookup(id);if(auth.hosted&&!g&&/^[A-Za-z0-9_-]{1,128}$/.test(id)){try{g=catalogGame((await api('catalog-detail',{gameId:id})).game)}catch{}}if(epoch!==accessEpoch||!user||route!=='home'||userDialog.open)return;history.replaceState(null,'',location.pathname+location.search);if(g)launch(g);else status('This game is no longer available.');}
function gateReset(){clearCallState();closeSocialSheet();dmPeer=null; profileTicket++;profilePanel='published';profilePeer=null;profileState=null;profileStateAt=0;pageStack.length=0;pagePositions.clear();route='home';selected='solo';group='';feedPos=0;games=auth.hosted?[]:[...built];savedCatalog.clear();gameActionLocks.clear();aiStudioSelection=null;legacyStudio=false; if(userDialog.open)closeGame();}
const accountSections=['saved','friends','groups','ledger'];
const sectionPage=(section,cursor)=>api('account-page',{section,limit:20,...(cursor?{cursor}:{})});
function redrawAfterSync(){if(!user||userDialog.open||authPane)return;if(route==='home')feedPos=$('.game-feed')?.scrollTop??feedPos;render()}
function applyHome(current,result,catalog){
 Object.assign(current,{uid:result.uid,profile:result.profile,admin:result.admin,creator:result.creator,homeReady:true});
 current.saved=result.saved.items;current.cursors.saved=result.saved.nextCursor;
 d.saved=[...current.saved];write();
 current.catalogCursor=catalog.nextCursor;games=mergeGames(legacyCommunity(result.published),catalogGames(catalog.games));
}
async function loadHome(){
 if(homePromise)return homePromise;
 const current=model,epoch=accessEpoch,started=performance.now();if(!current||!user)return;
 current.loading.home=true;delete current.failed.home;
 const task=(async()=>{try{
  const [result,catalog]=await Promise.all([api('home-data',{}),catalogPage()]);if(model!==current||epoch!==accessEpoch||result.uid!==user?.uid)return;
  applyHome(current,result,catalog);measure('homeSyncMs',started);status();redrawAfterSync();if(route==='home'&&!userDialog.open)openSharedGame();
  api('wallet-summary',{}).then(w=>{if(model===current&&epoch===accessEpoch){current.profile.coins=w.coins;if(route==='profile'&&!userDialog.open)showProfile()}}).catch(()=>{});
 }catch(error){if(model===current&&epoch===accessEpoch){current.failed.home=true;status('Game sync failed. Open My Games or Profile to retry.');redrawAfterSync()}throw error}
 finally{current.loading.home=false;if(homePromise===task)homePromise=null}})();
 homePromise=task;return task;
}
function loadMine(){
 const current=model;if(!current?.homeReady||current.mineReady||current.loading.mine||current.failed.mine)return;
 current.loading.mine=true;const epoch=accessEpoch;
 Promise.all([api('my-games'),catalogPage(user.uid)]).then(([result,catalog])=>{if(model===current&&epoch===accessEpoch){current.mine=mergeGames(legacyCommunity(result.games),catalogGames(catalog.games));current.mineCursor=catalog.nextCursor;current.mineReady=true}},()=>{if(model===current&&epoch===accessEpoch)current.failed.mine=true}).finally(()=>{current.loading.mine=false;if(model===current&&route==='profile'&&!authPane)redrawAfterSync()});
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
 const [me,mine,published,saved,catalog,ownCatalog]=await Promise.all([api('me',{compact:true}),api('my-games'),api('published'),sectionPage('saved'),catalogPage(),catalogPage(uid)]);
 if(user?.uid!==uid||epoch!==accessEpoch)return;
 model={...me,homeReady:true,mineReady:true,mine:mergeGames(legacyCommunity(mine.games),catalogGames(ownCatalog.games)),mineCursor:ownCatalog.nextCursor,catalogCursor:catalog.nextCursor,cursors:{saved:saved.nextCursor},loading:{},failed:{}};
 accountSections.forEach(section=>{model[section]=section==='saved'?saved.items:[]});
 d.saved=[...model.saved];write();
 games=mergeGames(legacyCommunity(published.games),catalogGames(catalog.games));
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
 $('#screen-name').textContent=({home:'Game Scroll',discover:'Discover',saved:'My Games',mog:'Make Your Own Game',profile:'Profile',inbox:'Messages'})[route]||'';
 const view=++liveView;
 try{
 if(auth.hosted&&['home','saved','profile','mog','discover'].includes(route)&&!model?.homeReady){loadingScreen('Loading Kiro',model?.failed.home,()=>loadHome());return}
 if(auth.hosted&&route==='profile'&&!model.mineReady){loadMine();loadingScreen('Your profile',model.failed.mine,()=>{delete model.failed.mine;render()});return}
 if(route==='home')showFeed();
 else if(route==='saved')showSaved();
 else if(route==='discover')showDiscover();
 else if(route==='profile')showProfile();
 else if(route==='mog')showMog();
 else if(auth.hosted)showDirectInbox();else {showExtras();screen.firstChild.append(el('p','Friends and messaging are available in the connected Firebase build.'))}
 if(pending&&view===liveView)message(pending);pending=null;
 }catch(err){
  const recovery=wrap(el('h1','Kiro could not open this screen'),el('p','Try reloading. Your account and saved games will not be cleared.'));
  recovery.append(b('Reload Kiro',()=>location.reload(),'brand-button'));
  console.error('Kiro render failed',err?.name||'Error');
 }
}
function ranked(){return [...games].sort((l,r)=>(d.counts[r.genre]||0)-(d.counts[l.genre]||0)||(r.publishedAt||0)-(l.publishedAt||0));}
async function loadMoreCatalog(own=false){const current=model,epoch=accessEpoch,key=own?'mineCursor':'catalogCursor',token=current?.[key];if(!token||current.loading[key])return;current.loading[key]=true;try{const page=await catalogPage(own?user.uid:undefined,token);if(model!==current||epoch!==accessEpoch)return;current[key]=page.nextCursor;if(own)current.mine=mergeGames(current.mine,catalogGames(page.games));else games=mergeGames(games,catalogGames(page.games));redrawAfterSync()}finally{current.loading[key]=false}}
function catalogueMore(own=false){return auth.hosted&&model?.[own?'mineCursor':'catalogCursor']?b('Load more games',()=>loadMoreCatalog(own),'brand-button'):null;}
async function resolveSaved(){const current=model,epoch=accessEpoch,ids=d.saved.filter(id=>!lookup(id)&&!current?.missingSaved?.has(id)).slice(0,25);if(!ids.length||current.loading.savedDetails)return;current.loading.savedDetails=true;try{const page=await api('catalog-by-ids',{gameIds:ids});if(model!==current||epoch!==accessEpoch)return;const found=catalogGames(page.games);for(const g of found)savedCatalog.set(g.id,g);current.missingSaved??=new Set();for(const id of ids)if(!savedCatalog.has(id))current.missingSaved.add(id);redrawAfterSync()}finally{current.loading.savedDetails=false}}

async function toggleSaved(id){if(auth.hosted&&!model?.homeReady)throw Error('Saved games are still syncing.');if(gameActionLocks.has(id))return;const current=d,epoch=accessEpoch,saved=!d.saved.includes(id),lock={};gameActionLocks.set(id,lock);syncGameActions(id);try{if(auth.hosted)await api('saved-set',{gameId:id,saved});if(epoch!==accessEpoch||d!==current)return;d.saved=saved?[...new Set([...d.saved,id])]:d.saved.filter(x=>x!==id);if(model)model.saved=[...d.saved];write()}finally{if(gameActionLocks.get(id)===lock){gameActionLocks.delete(id);syncGameActions(id)}}}
function flip(xs,id){return xs.includes(id)?xs.filter(x=>x!==id):[...xs,id]}
function tile(game){const t=b('',()=>launch(game),'tile');t.setAttribute('aria-label',game.title);t.style.setProperty('--tone',game.color);t.append(el('span',game.icon),document.createTextNode(game.title));return t}
function grid(list,actions=false){const g=el('div','',actions?'grid kc-discover-grid':'grid');g.append(...list.map(game=>{if(!actions)return tile(game);const card=el('article','','kc-discover-card');card.append(tile(game),gameActions(game,'kc-card-actions'));return card}));return g}
function syncGameActions(id){if(!d)return;for(const button of document.querySelectorAll('[data-action-game]')){if(button.dataset.actionGame!==id)continue;const key=button.dataset.actionKey;if(key==='share')continue;const active=d[key].includes(id);button.setAttribute('aria-pressed',String(active));button.disabled=key==='saved'&&(gameActionLocks.has(id)||(auth.hosted&&!model?.homeReady));const icon=button.querySelector('strong');if(icon)icon.textContent=key==='liked'?(active?'♥':'♡'):(active?'▣':'▱');}}
function gameActions(g,cls){const controls=el('div','',cls);controls.setAttribute('role','group');controls.setAttribute('aria-label','Actions for '+g.title);for(const [key,label,icon] of [['liked','Like','♡'],['saved','Save','▱'],['share','Share','↗']]){const x=b('',async()=>{if(key==='share'){await share(g);return}if(key==='saved'){const epoch=accessEpoch;await toggleSaved(g.id);if(epoch===accessEpoch&&d)message(d.saved.includes(g.id)?'Game saved.':'Game removed from saved games.');}else{d.liked=flip(d.liked,g.id);d.counts[g.genre]=Math.max(0,(d.counts[g.genre]||0)+(d.liked.includes(g.id)?1:-1));write();syncGameActions(g.id);}});x.dataset.actionGame=g.id;x.dataset.actionKey=key;x.setAttribute('aria-label',label);x.title=label;x.append(el('strong',key==='liked'&&d.liked.includes(g.id)?'♥':key==='saved'&&d.saved.includes(g.id)?'▣':icon),el('span',label));if(key!=='share')x.setAttribute('aria-pressed',String(d[key].includes(g.id)));if(key==='saved'&&(gameActionLocks.has(g.id)||(auth.hosted&&!model?.homeReady)))x.disabled=true;controls.append(x)}return controls}
function showFeed(){
 const root=el('section','','game-feed');root.setAttribute('aria-label','Vertical Game Scroll');root.tabIndex=0;screen.replaceChildren(root);
 for(const g of ranked()){
  const row=el('article','','reel');row.style.setProperty('--tone',g.color);row.dataset.game=g.id;
  const play=b('Play game',()=>launch(g),'brand-button');
  const art=el('div',g.icon,'reel-art');art.setAttribute('aria-hidden','true');row.append(art);
  const label=el('div','','reel-meta');const creator=g.ownerUid&&auth.hosted?b('@'+g.creator,()=>{go('profile');profilePeer=g.ownerUid===user.uid?null:g.ownerUid;profilePanel='published';showProfile()},'kc-owner-link'):el('small','@'+(g.creator||'kiro'));label.append(creator,el('small',' · '+g.genre),el('h2',g.title),el('p',g.description),play);
  row.append(label,gameActions(g,'reel-actions'));root.append(row);
 }
 const more=catalogueMore();if(more){const tail=el('article','','kc-feed-more');tail.append(more);root.append(tail)}if(!games.length){const empty=el('div','','wrap');empty.append(el('p','No published games are available yet.'),b('Refresh',()=>loadHome()));root.append(empty)}
 root.scrollTop=feedPos;
 root.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();root.scrollBy({top:e.key==='ArrowDown'?root.clientHeight:-root.clientHeight,behavior:'smooth'});}});
}
async function share(g){if(auth.hosted&&g.canonical){showGameShare(g);return;}return externalGameShare(g);}
async function externalGameShare(g){
 const shareURL=new URL(location.pathname,location.origin);shareURL.hash='play='+encodeURIComponent(g.id);
 if(!g.custom&&!g.mogPublication&&window.gameHost?.postMessage&&(location.hostname==='appassets.androidplatform.net'||nativeGameShare)){window.gameHost.postMessage(JSON.stringify({type:'share:game',gameId:g.id}));return;}
 if(navigator.share){try{await navigator.share({title:g.title,url:shareURL.href});return}catch(e){if(e.name==='AbortError')return}}
 if(navigator.clipboard){try{await navigator.clipboard.writeText(shareURL.href);message('Game link copied.');return}catch{}}
 const host=userDialog.open?$('#game-action-notice'):$('#notice');
 if(host){const field=control('input','Shareable game link');field.readOnly=true;field.value=shareURL.href;host.replaceChildren(el('span','Copy this game link:'),field);field.focus();field.select();}else status('Game link: '+shareURL.href);
}
// Foreground media session lives outside route rendering. No generated game receives media or credentials.
let nativeCalls=false,callSession=null,callPanel=null,rtcRoom=null,pendingRtcRoom=null,callBusy=false,callSerial=0,callPoll=null,rtcLibrary=null;
function callUnavailableReason(){
 if(!auth.hosted)return 'Calling requires a connected Kiro account.';
 if((nativeNavigation||typeof window.gameHost?.postMessage==='function')&&!nativeCalls)return 'Install the latest Kiro APK to enable calls.';
 if(!window.isSecureContext)return 'Calling requires a secure HTTPS connection.';
 if(typeof navigator.mediaDevices?.getUserMedia!=='function')return 'Microphone access is unavailable. Update Android System WebView or your browser.';
 return '';
}
const canCall=()=>!callUnavailableReason();
function refreshCallAvailability(){const reason=callUnavailableReason();for(const node of document.querySelectorAll('.dm-call-availability')){node.textContent=reason;node.hidden=!reason;}}
window.KiroEnableNativeCalls=()=>{nativeCalls=true;refreshCallAvailability();};
const callArgs=s=>({userId:s.peerUid,callId:s.id});
function placeCallPanel(){if(callPanel){const target=userDialog.open?userDialog:document.body;if(callPanel.parentNode!==target)target.append(callPanel)}}
function removeCallLocal(){callSerial++;callSession=null;const rooms=new Set([rtcRoom,pendingRtcRoom].filter(Boolean));rtcRoom=null;pendingRtcRoom=null;for(const room of rooms)room.disconnect().catch(()=>{});callPanel?.remove();callPanel=null;callBusy=false;}
function clearCallState(){clearTimeout(callPoll);callPoll=null;removeCallLocal();}
function showCallPanel(s){
 if(!callPanel){callPanel=el('section','','kiro-call-panel');callPanel.setAttribute('aria-label','Current call');callPanel.append(el('div','','kiro-call-title'),el('div','','kiro-call-video'),el('div','','kiro-call-actions'),el('p','','kiro-call-status'));placeCallPanel()}
 callPanel.querySelector('.kiro-call-title').textContent=(s.type==='video'?'Video call · ':'Voice call · ')+s.peerName;
 const actions=callPanel.querySelector('.kiro-call-actions'),note=callPanel.querySelector('.kiro-call-status');actions.replaceChildren();
 if(s.status==='ringing'){
  note.textContent=s.incoming?'Incoming call':'Ringing…';
  if(s.incoming)actions.append(b('Accept',()=>answerCall(true),'brand-button'),b('Decline',()=>answerCall(false)));
  else actions.append(b('Cancel',()=>endCall()));
 }else if(s.status==='active'){
  if(!rtcRoom){note.textContent='Accepted. Join to enable your microphone.';actions.append(b('Join call',joinCall,'brand-button'),b('End',endCall));}
  else {note.textContent=rtcRoom.remoteParticipants.size?'Connected':'Waiting for friend to join';actions.append(b(rtcRoom.localParticipant.isMicrophoneEnabled?'Mute':'Unmute',async()=>{await rtcRoom.localParticipant.setMicrophoneEnabled(!rtcRoom.localParticipant.isMicrophoneEnabled);if(callSession)showCallPanel(callSession)}));
   if(s.type==='video')actions.append(b(rtcRoom.localParticipant.isCameraEnabled?'Camera off':'Camera on',async()=>{await rtcRoom.localParticipant.setCameraEnabled(!rtcRoom.localParticipant.isCameraEnabled);if(callSession)showCallPanel(callSession)}));
   actions.append(b('Audio playback',()=>rtcRoom?.startAudio()),b(callPanel.classList.contains('compact')?'Expand':'Minimize',()=>{callPanel.classList.toggle('compact');showCallPanel(s)}),b('End',endCall,'call-end'));
  }
 }
}
async function updateCall(s){if(!s){if(callSession)removeCallLocal();return}if(callSession&&callSession.id!==s.id)removeCallLocal();const same=callSession?.id===s.id&&callSession?.status===s.status;callSession=s;if(!same||!callPanel)showCallPanel(s);}
async function startCall(peer,type){
 if(!canCall())throw Error(callUnavailableReason());
 if(callSession||callBusy)throw Error('Finish your current call first.');
 callBusy=true;const serial=callSerial,epoch=accessEpoch;
 try{const r=await api('call-start',{userId:peer.uid,type,operationId:crypto.randomUUID()});if(serial===callSerial&&epoch===accessEpoch)await updateCall(r.call)}finally{if(serial===callSerial)callBusy=false}
}
async function answerCall(accept){if(!callSession||callBusy)return;const serial=callSerial,s=callSession;callBusy=true;
 try{const r=await api('call-answer',{...callArgs(s),accept});if(serial!==callSerial)return;if(accept&&r.call.status==='active')await updateCall(r.call);else removeCallLocal()}finally{if(serial===callSerial)callBusy=false}
}
async function endCall(){const s=callSession;removeCallLocal();const serial=callSerial;callBusy=true;try{if(s)await api('call-end',callArgs(s))}catch{message('Media stopped locally. Server call state may remain until expiry.',true)}finally{if(serial===callSerial)callBusy=false}}
function sdkForCall(){if(window.LivekitClient?.Room)return Promise.resolve(window.LivekitClient);if(!rtcLibrary)rtcLibrary=new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.src='livekit-client.umd.js';tag.onload=()=>window.LivekitClient?.Room?resolve(window.LivekitClient):reject(Error('RTC library unavailable'));tag.onerror=()=>reject(Error('RTC library unavailable'));document.head.append(tag)}).catch(e=>{rtcLibrary=null;throw e});return rtcLibrary}
async function joinCall(){
 if(!callSession||callSession.status!=='active'||callBusy||rtcRoom)return;
 const s=callSession,serial=callSerial;callBusy=true;let room=null;
 const note=()=>callPanel?.querySelector('.kiro-call-status');
 try{
  if(!canCall())throw Error('Microphone is unavailable on this build.');
  if(note())note().textContent='Connecting…';
  const LK=await sdkForCall();if(serial!==callSerial)return;
  const ticket=await api('call-token',callArgs(s));if(serial!==callSerial)return;
  room=new LK.Room({adaptiveStream:true,dynacast:true});pendingRtcRoom=room;
  const tracks=callPanel.querySelector('.kiro-call-video');
  const attach=(track,local=false)=>{if(serial!==callSerial||!tracks.isConnected)return;if(local&&track.kind!=='video')return;const node=track.attach();node.autoplay=true;node.playsInline=true;if(local)node.muted=true;tracks.append(node)};
  const detach=track=>track.detach().forEach(n=>n.remove());
  room.on(LK.RoomEvent.TrackSubscribed,track=>attach(track))
   .on(LK.RoomEvent.TrackUnsubscribed,detach)
   .on(LK.RoomEvent.LocalTrackPublished,p=>{if(p.track)attach(p.track,true)})
   .on(LK.RoomEvent.LocalTrackUnpublished,p=>{if(p.track)detach(p.track)})
   .on(LK.RoomEvent.ParticipantConnected,()=>{if(callSession&&rtcRoom===room)showCallPanel(callSession)})
   .on(LK.RoomEvent.ParticipantDisconnected,()=>{if(callSession&&rtcRoom===room)showCallPanel(callSession)})
   .on(LK.RoomEvent.Reconnecting,()=>{if(note())note().textContent='Reconnecting…'})
   .on(LK.RoomEvent.Reconnected,()=>{if(callSession&&rtcRoom===room)showCallPanel(callSession)})
   .on(LK.RoomEvent.Disconnected,()=>{if(rtcRoom===room){rtcRoom=null;tracks.replaceChildren();if(callSession)showCallPanel(callSession)}});
  await room.connect(ticket.url,ticket.token);if(serial!==callSerial){await room.disconnect();return}
  await room.localParticipant.setMicrophoneEnabled(true);
  if(serial!==callSerial){await room.disconnect();return}
  pendingRtcRoom=null;rtcRoom=room;try{await room.startAudio()}catch{}
  showCallPanel(s);
 }catch(e){if(room)await room.disconnect().catch(()=>{});if(serial===callSerial){rtcRoom=null;if(callSession)showCallPanel(callSession);if(note())note().textContent='Unable to join. Check microphone permission and network, then retry.'}}
 finally{if(pendingRtcRoom===room)pendingRtcRoom=null;if(serial===callSerial)callBusy=false}
}
function startCallPolling(epoch){
 clearTimeout(callPoll);const tick=async()=>{
  if(epoch!==accessEpoch||!user||!auth.hosted)return;
  if(callSession&&Date.now()>=callSession.expiresAt&&!callBusy)await endCall();
  if(!document.hidden&&canCall()&&!callBusy){const serial=callSerial;try{const r=await api('call-current',{});if(epoch===accessEpoch&&serial===callSerial&&!callBusy)await updateCall(r.call)}catch{if(rtcRoom&&callPanel)callPanel.querySelector('.kiro-call-status').textContent='Call status unavailable · check connection';}}
  if(epoch===accessEpoch)callPoll=setTimeout(tick,callSession?6000:15000);
 };callPoll=setTimeout(tick,1000);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&rtcRoom)endCall()});
window.addEventListener('pagehide',()=>clearCallState());

let dmPeer=null,socialSheet=null;
const dmTime=ms=>ms?new Date(ms).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
function closeSocialSheet(){if(socialSheet){socialSheet.remove();socialSheet=null;}}
function dmRow(r,onClick){
 const btn=b('',()=>onClick(r),'dm-row');const info=el('div','','dm-person');
 info.append(el('strong',r.peer.name),el('span',r.preview||'@'+r.peer.username,'fine'));btn.append(avatarNode(r.peer.name),info);
 if(r.unread)btn.append(el('span','●','dm-unread'));if(r.lastMessageAt)btn.append(el('small',dmTime(r.lastMessageAt)));return btn;
}
function dmPicker(host,valid,onSelect,{requests=false}={}){
 const rows=el('div','','dm-rows'),note=el('p','','fine'),search=control('input','Search friends');search.placeholder='Search friends';let all=[],cursor=null,busy=false,loaded=false;
 const more=b('Load more',()=>load());more.hidden=true;
 const draw=()=>{const q=search.value.trim().toLowerCase(),match=all.filter(r=>(r.peer.name+' '+r.peer.username).toLowerCase().includes(q)).sort((a,b)=>(b.lastMessageAt||0)-(a.lastMessageAt||0));rows.replaceChildren();
 for(const r of match.filter(x=>x.status==='accepted'))rows.append(dmRow(r,onSelect));
 if(requests){const pending=match.filter(x=>x.status==='pending');if(pending.length)rows.append(el('h3','Requests'));for(const r of pending){const line=el('div','','dm-request');line.append(avatarNode(r.peer.name),el('span','@'+r.peer.username));if(r.received)line.append(b('Accept',async()=>{await api('friend-decision',{id:r.id,accept:true});if(valid()){all=[];cursor=null;await load()}}),b('Decline',async()=>{await api('friend-decision',{id:r.id,accept:false});if(valid()){all=[];cursor=null;await load()}}));else line.append(el('small','Requested'));rows.append(line)}}
 if(!rows.children.length&&loaded)rows.append(el('p',q?'No matching friends.':'No friends yet. Find a player in Profile and add them as a friend.','fine'));};
 const load=async()=>{if(busy||!valid())return;busy=true;more.disabled=true;note.textContent='Loading friends…';try{const r=await api('dm-inbox',cursor?{cursor}:{});if(!valid())return;all=[...new Map([...all,...r.items].map(x=>[x.id,x])).values()];cursor=r.nextCursor;loaded=true;draw();more.hidden=!cursor;note.textContent=''}catch(e){if(valid()){note.textContent=e.message;more.hidden=false;more.textContent='Retry'}}finally{busy=false;more.disabled=false}};
 search.oninput=draw;host.append(search,rows,note,more);load();
}
function showDirectInbox(){
 const epoch=accessEpoch,root=wrap();root.classList.add('dm-inbox');const valid=()=>root.isConnected&&route==='inbox'&&accessEpoch===epoch;
 if(dmPeer){renderDirectThread(root,dmPeer,valid,()=>{dmPeer=null;showDirectInbox()});return;}
 const head=el('div','','dm-heading');head.append(el('h1','Messages'),b('Find friends',()=>{go('profile');profileTab('search')}));root.append(head,el('p','Chat and send games to your accepted friends.','fine'));
 dmPicker(root,valid,r=>{dmPeer=r.peer;showDirectInbox()},{requests:true});
 root.append(b('Legacy groups & meetings',()=>{location.href='club.html?from=scroll'},'subtle'));
}
function renderDirectThread(host,peer,outerValid,onBack){
 const heading=el('div','','dm-heading');heading.append(b('‹',onBack),avatarNode(peer.name),el('div',peer.name+' · @'+peer.username,'dm-person'));
 const callControls=el('div','','dm-call-controls'),availability=el('p','','dm-call-availability fine');availability.setAttribute('role','status');
 for(const [label,type] of [['Voice call','audio'],['Video call','video']]){const action=b(label,async()=>{try{const reason=callUnavailableReason();if(reason)throw Error(reason);await startCall(peer,type);refreshCallAvailability()}catch(e){availability.hidden=false;availability.textContent=e.message}});action.setAttribute('aria-label',label);callControls.append(action);}
 const list=el('div','','dm-thread'),note=el('p','','fine'),form=el('form','','dm-compose'),input=control('input','Message'),send=el('button','Send','brand-button'),older=b('Load older messages',()=>load('before'));older.hidden=true;
 input.placeholder='Message…';input.maxLength=500;send.type='submit';form.append(input,send);host.replaceChildren(heading,callControls,availability,older,list,note,form);refreshCallAvailability();
 const valid=()=>outerValid()&&list.isConnected;
 let first=null,last=null,loading=false,pending=null,seen=new Set(),ordered=[],readId=null;
 const draw=()=>{list.replaceChildren();for(const m of ordered){const mine=m.senderUid===user?.uid,block=el('div','','dm-bubble '+(mine?'mine':'theirs'));if(m.type==='game_card'){block.append(el('small','Shared game'),el('strong',m.bodyText||'Kiro game'),b('Play game',async()=>{const game=catalogGame((await api('catalog-detail',{gameId:m.gameId})).game);if(!valid())return;if(!game)throw Error('Game is no longer available.');launch(game)}));}else block.append(el('div',m.bodyText||''));block.append(el('small',dmTime(m.createdAt),'dm-time'));list.append(block);}};
 const load=async(direction='after')=>{if(loading||!valid()||document.hidden)return;loading=true;try{const request={userId:peer.uid,direction:direction==='after'&&!last?'latest':direction};if(request.direction!=='latest')request.cursor=request.direction==='before'?first:last;if(request.direction!=='latest'&&!request.cursor)return;
  const r=await api('dm-list',request);if(!valid())return;
  const wasBottom=list.scrollHeight-list.scrollTop-list.clientHeight<80,oldHeight=list.scrollHeight;
  for(const m of r.messages)if(!seen.has(m.id)){seen.add(m.id);ordered.push(m)}
  ordered.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));if(r.oldest&&(request.direction==='before'||!first))first=r.oldest;if(r.newest&&request.direction!=='before')last=r.newest;
  if(request.direction!=='after')older.hidden=!r.more;
  if(r.messages.length){draw();if(request.direction==='before')list.scrollTop=list.scrollHeight-oldHeight;else if(wasBottom||request.direction==='latest')list.scrollTop=list.scrollHeight;}
  note.textContent=ordered.length?'':'Start the conversation.';
  const latest=ordered.at(-1);if(latest&&latest.senderUid!==user?.uid&&readId!==latest.id){try{await api('dm-read',{userId:peer.uid,messageId:latest.id});readId=latest.id}catch{}}
 }catch(e){if(valid())note.textContent=e.message}finally{loading=false}};
 form.onsubmit=async e=>{e.preventDefault();if(!valid()||send.disabled||!input.value.trim())return;const text=input.value.trim();if(!pending||pending.text!==text)pending={text,operationId:crypto.randomUUID()};send.disabled=true;input.disabled=true;try{await api('dm-send',{userId:peer.uid,type:'text',...pending});if(valid()){input.value='';pending=null;await load()}}catch(err){if(valid())note.textContent=err.message}finally{send.disabled=false;input.disabled=false}};
 const tick=async()=>{if(!valid())return;if(!document.hidden)await load();if(valid())setTimeout(tick,15000)};load('latest').finally(()=>{if(valid())setTimeout(tick,15000)});
}
function showGameShare(g){
 closeSocialSheet();const epoch=accessEpoch,sheet=el('div','','dm-sheet'),panel=el('section','','dm-sheet-panel');sheet.setAttribute('role','dialog');sheet.setAttribute('aria-label','Share game');const valid=()=>socialSheet===sheet&&sheet.isConnected&&epoch===accessEpoch;
 const head=el('div','','dm-heading');head.append(el('h2','Share '+g.title),b('Close',closeSocialSheet));panel.append(head,el('p','Send to a friend in Kiro','fine'));
 const notice=el('p','','fine');notice.setAttribute('role','status');sheet.append(panel);document.body.append(sheet);socialSheet=sheet;
 const sent=new Map();dmPicker(panel,valid,async r=>{const peer=r.peer.uid;if(sent.get(peer)?.done)return;let item=sent.get(peer);if(!item){item={operationId:crypto.randomUUID(),done:false,busy:false};sent.set(peer,item)}if(item.busy)return;item.busy=true;notice.textContent='Sending to @'+r.peer.username+'…';try{await api('dm-send',{userId:peer,operationId:item.operationId,type:'game_card',gameId:g.id});item.done=true;if(valid())notice.textContent='Sent to @'+r.peer.username;}catch(e){if(valid())notice.textContent=e.message}finally{item.busy=false}});
 panel.append(notice,b('Share outside Kiro',()=>externalGameShare(g)));
}
function openGameChat(){
 if(!userDialog.open)return;const epoch=accessEpoch,launchSeq=seq,body=userDialog.querySelector('.playbody');let host=document.getElementById('kiro-game-chat');
 if(host){host.remove();return;}
 host=el('section','','dm-game-chat');host.id='kiro-game-chat';body.append(host);const valid=()=>host.isConnected&&userDialog.open&&seq===launchSeq&&epoch===accessEpoch;
 const choose=()=>{host.replaceChildren(el('h3','Chat while playing'),b('Hide chat',()=>host.remove()));dmPicker(host,valid,r=>{dmPeer=r.peer;renderDirectThread(host,r.peer,valid,choose)});};
 if(dmPeer)renderDirectThread(host,dmPeer,valid,choose);else choose();
}

function showExtras(){
 const root=wrap(el('h1','Friends & challenges'),el('p','Friend challenges and quick ways to play. No posts.'));
 const strip=el('div','','home-strip');
 const story=b('',()=>go('mog'));story.append(el('span','+','orb'),document.createTextNode('Your game'));strip.append(story);
 for(const g of games.slice(0,5)){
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
  if(!list.length){body.replaceChildren(el('p','No loaded games match.'));const more=catalogueMore();if(more)body.append(more);return}
  if(q.value.trim()||cats.selectedIndex){body.replaceChildren(grid(list,true));const more=catalogueMore();if(more)body.append(more);return}
  const popular=[...list].filter(g=>d.played[g.id]).sort((a,b)=>d.played[b.id]-d.played[a.id]);
  const recent=[...list].sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)).filter(g=>g.publishedAt||g.custom);
  body.replaceChildren(el('h2','Recommended for you'),grid(list.slice(0,5),true),
    el('h2','Most played on this device'),popular.length?grid(popular.slice(0,5),true):el('p','Your most-played games will appear here.'),
    el('h2','Recently published'),recent.length?grid(recent.slice(0,5),true):el('p','No community games published yet.'),
    el('h2','All games'),grid(list,true));const more=catalogueMore();if(more)body.append(more);
 };
 q.oninput=refresh;cats.onchange=refresh;const notice=el('div','','fine');notice.id='notice';notice.setAttribute('role','status');wrap(el('h1','Discover'),q,cats,notice,body);refresh();
}
function showSaved(){
 const root=wrap(el('h1','My Games'),el('p','Pick up a saved game or remove it from your collection.'));const notice=el('p');notice.id='notice';notice.setAttribute('role','status');root.append(notice);
 const entries=d.saved.map(lookup).filter(Boolean);if(auth.hosted)resolveSaved().catch(e=>message(e.message,true));
 if(!entries.length&&!d.saved.length)root.append(el('p','No games saved yet.'),b('Browse games',()=>go('home')));
 if(auth.hosted)for(const id of d.saved.filter(id=>model?.missingSaved?.has(id))){const unavailable=el('div','','row');unavailable.append(el('p','Unavailable or archived game · '+id),b('Remove',()=>toggleSaved(id).then(showSaved)));root.append(unavailable)}
 for(const g of entries){const row=el('div','','row');row.append(tile(g),b('Remove '+g.title,()=>{return toggleSaved(g.id).then(showSaved)}));root.append(row)}
 const more=accountMore('saved','Load more saved games',showSaved);if(more)root.append(more);
}
function profileSource(){return auth.hosted? (model?.mine||[]):d.made;}
function avatarNode(name,jpeg){
 const avatar=el('div',(name||'P').charAt(0).toUpperCase(),'avatar kp-avatar');
 if(typeof jpeg==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg)&&jpeg.length<=12000){
  const img=el('img');img.alt='Profile photo';img.src='data:image/jpeg;base64,'+jpeg;
  img.onerror=()=>avatar.replaceChildren(document.createTextNode((name||'P').charAt(0).toUpperCase()));avatar.replaceChildren(img);
 }
 return avatar;
}
function profileTab(name){if(profilePeer||name==='followers'||name==='following')profileStateAt=0;profilePanel=name;profilePeer=null;profileTicket++;showProfile();}
function profileError(host,error){host.replaceChildren(el('p',error?.message||'Could not load profile. Try again.','error'),b('Back to profile',()=>profileTab('published')));}
async function overview(uid){
 const current=user?.uid,epoch=accessEpoch;
 const data=await api('profile-overview',{userId:uid});
 if(epoch!==accessEpoch||current!==user?.uid)throw Error('Session changed');
 return data;
}
function showProfile(){
 if(!user)return;
 const ticket=++profileTicket,uid=user.uid,epoch=accessEpoch;
 const valid=()=>user?.uid===uid&&epoch===accessEpoch&&route==='profile'&&ticket===profileTicket;
 const root=wrap();root.classList.add('kp-profile');
 const notice=el('p','','fine');notice.id='notice';notice.setAttribute('role','status');
 if(profilePeer){root.append(b('‹ Back to profile',()=>profileTab('published')),el('p','Loading player…','fine'));const host=el('div');root.append(host,notice);
  Promise.all([overview(profilePeer),catalogPage(profilePeer)]).then(([result,catalog])=>{if(!valid())return;root.children[1].remove();renderVisitor(host,result,valid,catalog)},error=>{if(valid())profileError(host,error)});return;
 }
 const name=model?.profile?.name||user.name||'Player',made=profileSource(),own=model?.profile||{};
 const top=el('div','','kp-heading');top.append(el('h1',own.username?'@'+own.username:name),b('Settings',()=>profileTab('settings'),'kp-small'));root.append(top);
 const head=el('div','','profile-head kp-head'),avatar=avatarNode(name,profileState?.avatar),info=el('div');
 const stat=el('div','','kp-stats'),counts={};
 for(const [key,label,value] of [['games','Games',model?.mineCursor?made.length+'+':made.length],['followers','Followers',profileState?.followers],['following','Following',profileState?.following]]){
  const number=el('strong',value===undefined?'—':String(value));counts[key]=number;
  const x=b('',()=>profileTab(key==='games'?'published':key),'kp-stat');x.setAttribute('aria-label',label+(key==='followers'?' — accounts following you':key==='following'?' — accounts you follow':''));x.append(number,el('span',label));stat.append(x);
 }
 info.append(stat);head.append(avatar,info);root.append(head);
 root.append(el('h2',name,'kp-name'),el('p',own.bio||'Add a bio to tell players about yourself.','kp-bio'));
 const badges=el('div','','kp-badges');badges.append(el('span',(model?.creator==='approved'?'Approved creator':'Player'),'kp-chip'),el('span',String(own.coins??d.coins)+' '+(auth.hosted?'coins':'demo coins'),'kp-chip'));root.append(badges);
 const actions=el('div','','kp-actions');
 if(auth.hosted)actions.append(b('Edit profile',()=>profileTab('edit'),'brand-button'),b('Find players',()=>profileTab('search')),b('Wallet · Kiro Coins',()=>profileTab('wallet')));
 else actions.append(b('Local account',()=>profileTab('settings')));
 root.append(actions);
 const tabs=el('div','','profile-mode kp-tabs');
 for(const [key,label] of [['published','Games'],['saved','Saved'],['activity','Activity']]){
  const x=b(label,()=>profileTab(key));x.setAttribute('aria-pressed',String(profilePanel===key));tabs.append(x);
 }
 root.append(tabs);
 const section=el('section','','kp-section');root.append(section,notice);
 const back=()=>profileTab('published');
 if(profilePanel==='edit'&&auth.hosted){
  section.append(el('h2','Edit profile'));const form=el('form','','kp-form');
  const field=(label,key,type='text',max=60)=>{const id='kp-'+key,l=el('label',label),x=control(type==='textarea'?'textarea':'input',label);x.id=id;l.htmlFor=id;if(type!=='textarea')x.type=type;x.maxLength=max;x.value=own[key]||'';form.append(l,x);return x;};
  const username=field('Username','username','text',24),first=field('First name','firstName'),last=field('Last name','lastName'),bio=field('Bio','bio','textarea',300);username.required=first.required=last.required=true;username.autocomplete='username';first.autocomplete='given-name';last.autocomplete='family-name';username.pattern='[a-zA-Z0-9_]{3,24}';
  const save=b('Save changes',async()=>{if(!form.reportValidity())return;save.disabled=true;try{const r=await api('profile-edit',{username:username.value.trim().toLowerCase(),firstName:first.value,lastName:last.value,bio:bio.value});if(!valid())return;Object.assign(model.profile,r.profile);user={...user,name:r.profile.name};profileState=null;profileStateAt=0;back();message('Profile updated.');}finally{save.disabled=false}},'brand-button');
  form.onsubmit=e=>{e.preventDefault();save.click()};form.append(save,b('Cancel',back));section.append(form);
  const photo=el('div','','kp-photo');photo.append(el('h2','Profile photo'),el('p','Choose an image. Kiro crops and compresses it before upload.','fine'));
  const input=control('input','Choose a profile photo');input.type='file';input.accept='image/jpeg,image/png,image/webp';photo.append(input);
  const upload=b('Upload photo',async()=>{const file=input.files?.[0];if(!file)throw Error('Choose a photo first.');upload.disabled=true;try{const jpeg=await photoJPEG(file);const r=await api('profile-avatar-set',{jpeg});if(!valid())return;model.profile.avatarUrl=r.avatarUrl;profileState={...profileState,avatar:jpeg};back();message('Photo saved.');}finally{upload.disabled=false}},'brand-button');
  photo.append(upload,b('Remove photo',async()=>{await api('profile-avatar-set',{jpeg:''});if(!valid())return;model.profile.avatarUrl=null;profileState={...profileState,avatar:null};back();message('Photo removed.')}));section.append(photo);
 }else if(profilePanel==='wallet'&&auth.hosted){
  renderWallet(section,valid);
 }else if(profilePanel==='settings'){
  section.append(el('h2','Account settings'),el('p','Signed in as '+(user.email||'local account'),'kp-account'));
  if(auth.hosted){section.append(el('p',user.verified?'Email verified':'Email verification required','fine'),el('p',user.totp?'Two-factor authentication enabled':'Protect your account with an authenticator app.'),...(!user.totp?[b('Enable two-factor authentication',()=>enrollGate(user),'brand-button')]:[]),b('Send password reset email',async()=>{await auth.reset(user.email);if(valid())message('Password reset email requested. Check your inbox.')}));}
  section.append(b('Log out',async()=>{await auth.close();await access(null)},'kp-danger'),b('Back',back));
 }else if((profilePanel==='followers'||profilePanel==='following')&&auth.hosted){
  section.append(el('h2',profilePanel==='followers'?'Followers':'Following'),el('p',profilePanel==='followers'?'People who follow you.':'People you follow.','fine'));renderFollowPage(section,uid,profilePanel,valid);section.append(b('Back',back));
 }else if(profilePanel==='search'&&auth.hosted){
  section.append(el('h2','Find players'));const form=el('form'),input=control('input','Search username');input.placeholder='Search exact @username';input.maxLength=25;const result=el('div');
  const search=b('Search',async()=>{const query=input.value.trim();if(!query)throw Error('Enter a username.');search.disabled=true;try{const r=await api('search-username',{username:query});if(!valid())return;result.replaceChildren(r.profile?playerRow(r.profile):el('p','No player found.'))}finally{search.disabled=false}},'brand-button');form.onsubmit=e=>{e.preventDefault();search.click()};form.append(input,search);section.append(form,result,b('Back',back));
 }else if(profilePanel==='saved'){
  const saved=d.saved.map(lookup).filter(Boolean);if(auth.hosted)resolveSaved().catch(e=>message(e.message,true));section.append(saved.length?grid(saved):el('p',d.saved.length?'Loading or unavailable saved games.':'No games saved yet.'));if(auth.hosted&&d.saved.some(id=>model?.missingSaved?.has(id)))section.append(b('Manage unavailable saves',()=>go('saved')));const more=accountMore('saved','Load more saved games',showProfile);if(more)section.append(more);
 }else if(profilePanel==='activity'){
  section.append(el('h2','Activity & progress'),el('p','Games played on this device: '+Object.keys(d.played).length),el('p','Creator status: '+(model?.creator||d.creator).replaceAll('_',' ')));
  for(const g of [...new Map([...games,...legacy].map(g=>[g.id,g])).values()].filter(g=>d.played[g.id]))section.append(el('p',g.title+' · local best '+(d.best[g.id]||0)));
  section.append(el('h2','Coin history'));const entries=auth.hosted?(model?.ledger||[]):(d.ledger||[]);
  if(!entries.length)section.append(el('p',model?.loading?.ledger?'Loading rewards…':'No rewards shown.','fine'));
  for(const event of entries)section.append(el('p',(event.coins>=0?'+':'')+event.coins+' coins · '+event.reason));
  if(auth.hosted){hydrateAccountSection('ledger','profile');const more=accountMore('ledger','Load more coin history',showProfile);if(more)section.append(more);}
  section.append(b('Friends & messages',()=>go('inbox')),b('Make your own game',()=>go('mog')));
 }else{
  if(made.length){const tiles=grid(auth.hosted?made:made.map((g,i)=>fromGame(g.config,g.id||('mine-'+i),name)));tiles.setAttribute('aria-label','Published games by '+name);section.append(tiles);}else{const empty=el('div','','first-game');empty.append(el('h2','No published games yet'),el('p','Create your first private AI game. Post your game publicly when ready.'),b('Make a game',()=>go('mog'),'brand-button'));section.append(empty)}const mineMore=catalogueMore(true);if(mineMore)section.append(mineMore);
 }
 if(auth.hosted&&(!profileState?.profile||Date.now()-profileStateAt>30000)&&(profilePanel==='published'||profilePanel==='saved'||profilePanel==='activity'||profilePanel==='settings'||profilePanel==='followers'||profilePanel==='following')){
  overview(uid).then(result=>{if(!valid())return;profileState=result;profileStateAt=Date.now();counts.followers.textContent=String(result.followers);counts.following.textContent=String(result.following);avatar.replaceWith(avatarNode(name,result.avatar));},error=>{if(valid())message('Profile details could not sync. '+error.message,true)});
 }
}
function playerRow(person){
 const row=el('button','','kp-player');row.type='button';row.append(avatarNode(person.name),el('span',person.name+' · @'+person.username));row.onclick=()=>{if(person.uid===user?.uid){profileTab('published');return}profilePeer=person.uid;profilePanel='published';showProfile()};return row;
}
function renderFollowPage(host,uid,section,valid){
 const rows=el('div','','kp-list'),more=el('button','Loading…');more.type='button';more.disabled=true;host.append(rows,more);let cursor,started=false;
 async function load(){more.disabled=true;try{const r=await api('profile-follow-page',{userId:uid,section,limit:20,...(cursor?{cursor}:{})});if(!valid())return;if(!started&&!r.items.length)rows.append(el('p','No accounts yet.','fine'));started=true;rows.append(...r.items.map(playerRow));cursor=r.nextCursor;more.hidden=!cursor;more.textContent='Load more';}catch(e){if(valid()){more.textContent='Retry';message(e.message,true)}}finally{more.disabled=false}}
 more.onclick=load;load();
}
function renderVisitor(host,result,valid,catalog){
 const person=result.profile,head=el('div','','profile-head kp-head'),info=el('div');info.append(el('h1','@'+person.username),el('p',person.name));head.append(avatarNode(person.name,result.avatar),info);host.append(head,el('p',person.bio||'','kp-bio'));
 const stats=el('div','','kp-stats');for(const [key,label] of [['followers','Followers'],['following','Following']]){const x=b('',()=>{list.replaceChildren(el('h2',label),el('p',key==='followers'?'Accounts following @'+person.username:'Accounts @'+person.username+' follows','fine'));renderFollowPage(list,person.uid,key,valid)});x.setAttribute('aria-label',label+' of @'+person.username);x.append(el('strong',String(result[key])),el('span',label));stats.append(x)}host.append(stats);
 const list=el('section'),actions=el('div','','kp-actions'),follow=b(result.isFollowing?'Following · Unfollow':'Follow',async()=>{follow.disabled=true;try{await api('follow-set',{userId:person.uid,following:!result.isFollowing});if(valid()){profileStateAt=0;profileState=null;showProfile();}}finally{follow.disabled=false}},'brand-button');follow.setAttribute('aria-pressed',String(result.isFollowing));actions.append(follow);if(result.followsYou)host.append(el('p','Follows you','kp-chip'));
 const edge=result.friendship;
 if(edge?.status==='pending'){if(edge.received){actions.append(b('Accept friend',async()=>{await api('friend-decision',{id:edge.id,accept:true});if(valid())showProfile()}),b('Decline',async()=>{await api('friend-decision',{id:edge.id,accept:false});if(valid())showProfile()}));}else actions.append(b('Cancel request',async()=>{await api('friend-change',{id:edge.id,action:'cancel'});if(valid())showProfile()}));}
 else if(edge?.status==='accepted')actions.append(b('Message',()=>{dmPeer=person;go('inbox')},'brand-button'),b('Remove friend',async()=>{if(!confirm('Remove this friend?'))return;await api('friend-change',{id:edge.id,action:'remove'});if(valid())showProfile()}));
 else if(!edge)actions.append(b('Add friend',async()=>{await api('friend-request',{userId:person.uid});if(valid())showProfile()}));
 host.append(actions,el('p','Following is separate from friendship. Following a player does not automatically make them a friend.','fine'),list);let published=mergeGames(legacyCommunity(result.games),catalogGames(catalog.games)),next=catalog.nextCursor;const showPublished=()=>{list.replaceChildren(el('h2','Published games'),published.length?grid(published):el('p','No published games yet.','fine'));if(next){const more=b('Load more games',async()=>{more.disabled=true;try{const page=await catalogPage(person.uid,next);if(valid()){published=mergeGames(published,catalogGames(page.games));next=page.nextCursor;showPublished()}}finally{more.disabled=false}});list.append(more)}};showPublished();
}
async function photoJPEG(file){
 if(file.size>8*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP image under 8 MB.');
 const image=await createImageBitmap(file);try{const side=Math.min(image.width,image.height);if(!side)throw Error('Invalid photo.');const canvas=document.createElement('canvas');canvas.width=canvas.height=160;const ctx=canvas.getContext('2d');ctx.fillStyle='#222';ctx.fillRect(0,0,160,160);ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,160,160);for(const quality of [.8,.65,.5,.35,.2]){const value=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(value&&value.length<=12000)return value;}throw Error('Photo is too large. Try a simpler image.');}finally{image.close()}
}
function choice(name,value,holder){
 const x=b(name,()=>{selected=value;render()});x.setAttribute('aria-pressed',String(selected===value));holder.append(x);
}
function renderWallet(host,valid){
 host.replaceChildren(el('h2','Kiro Wallet'),el('p','Loading your wallet…'));
 const load=async()=>{
  const w=await api('wallet-summary',{});if(!valid())return;
  model.profile.coins=w.coins;
  const balance=el('div','','ke-balance');balance.append(el('small','AVAILABLE BALANCE'),el('h1',String(w.coins)+' coins'),el('p','Earn by playing and referring friends. Use coins in AI Studio.','fine'));
  const code=control('input','Your referral code');code.readOnly=true;code.value=w.referralCode;
  const friend=control('input','Friend referral code');friend.maxLength=128;friend.placeholder='Enter a friend’s code';
  const actions=el('div','','row');actions.append(b('Copy my code',async()=>{try{await navigator.clipboard.writeText(code.value);message('Referral code copied.')}catch{code.focus();code.select();message('Select and copy your code.')}}),b('Play & earn',()=>{const g=lookup('multiplication-master');if(g)launch(g);else throw Error('Reward game unavailable.')}),b('Create with AI',()=>go('mog')));
  host.replaceChildren(balance,actions,el('h3','Refer & earn'),el('p','Earn 50 coins when a new verified friend completes a qualifying challenge and has had their account for at least 24 hours. Your friend gets 20.'),code,el('p','Referral status: '+(w.referralStatus||'Not registered'),'fine'));
  if(!w.referralStatus)host.append(friend,b('Register referral',async()=>{await api('referral-register',{code:friend.value.trim()});await load()}));
  if(w.referralStatus==='pending')host.append(b('Check referral qualification',async()=>{const r=await api('referral-qualify',{});if(valid()){await load();message(r.status==='credited'?'Referral reward credited.':'Referral still pending.')}}));
  host.append(el('h3','Earn coins'),el('p','Daily login: +2 · Verified challenge: +1 / +3 / +5'),el('p','Today’s verified game rewards: '+w.gameEarned+' / '+w.policy.gameDaily),el('p','Daily rewards reset at '+new Date(w.dayResetsAt).toLocaleString()),el('p','Qualified referrals: '+(w.referralsTotal??0)+' / '+w.policy.referralsLifetime+' lifetime · '+(w.referralsToday??0)+' / '+w.policy.referralsDaily+' today'),...(w.pendingMog?[el('p','An AI generation reservation is pending. Check AI Studio for its status.','fine')]:[]),el('h3','Buy coins'),el('p','Purchases are not enabled in this test build. No real payments are collected.','fine'),b('Coin history',()=>profileTab('activity')));
 };
 load().catch(e=>{if(valid())host.replaceChildren(el('p',e.message,'error'),b('Retry wallet',()=>renderWallet(host,valid)))});
}
let aiStudioSelection=null,legacyStudio=false,nativeMogPreview=false;
window.KiroEnableNativeMogPreview=enabled=>{nativeMogPreview=enabled===true&&typeof window.gameHost?.postMessage==='function'};
window.KiroMogPreviewReturned=()=>{if(route==='mog'){const n=document.getElementById('mog-preview-status');if(n)n.textContent='Returned to AI Studio. No coins charged for preview.';else message('Returned to AI Studio.')}};
function showAiStudio(root){
 const epoch=accessEpoch,valid=()=>route==='mog'&&accessEpoch===epoch&&root.isConnected;
 const host=el('section','','ke-studio');root.append(host);
 const draw=async()=>{
  host.replaceChildren(el('p','Loading AI Studio…'));
  const recovery=await api('mog-recover',{});
  const [wallet,info,list,owned]=await Promise.all([api('wallet-summary',{}),api('mog-status',{}),api('mog-list',{}),api('mog-submissions',{})]);if(!valid())return;
  const publications=info.publicationEnabled?await api('mog-publications',{}):{games:[]};
  if(!valid())return;
  model.profile.coins=wallet.coins;
  const picked=list.projects.find(x=>x.id===aiStudioSelection)||null;
  const playSource=html=>{if(callSession){message('End the call before opening an isolated AI game in this pilot.',true);return}if(!nativeMogPreview){message('Open Kiro in the updated Android app to use the isolated player.',true);return}window.gameHost.postMessage(JSON.stringify({type:'mog:preview',html}))};
  const receipt=el('section','','ke-receipt');receipt.setAttribute('role','status');receipt.setAttribute('aria-live','polite');
  const last=recovery.operation;
  if(last){const label=last.status==='completed'?'Game version saved':last.status==='refunded'?'Coins refunded':'Generation pending';receipt.append(el('strong',label),el('p',last.status==='completed'?last.cost+' coins spent · version '+last.version+(last.model?' · '+last.model:''):last.status==='refunded'?last.cost+' coins returned · '+(last.failure||'Generation failed')+' · '+(last.provider||'AI')+(last.providerAttempts>1?' · '+last.providerAttempts+' provider attempts':''):last.cost+' coins reserved · check status before retrying.'));if(last.status==='pending')receipt.append(b('Refresh generation status',()=>draw()));if(last.status==='completed'&&!picked)receipt.append(b('Open generated game',()=>{aiStudioSelection=last.projectId;return draw()}));}
  const balance=el('div','','ke-balance');balance.append(el('small','KIRO WALLET'),el('h2',String(wallet.coins)+' coins'),b('Earn coins',()=>{go('profile');profileTab('wallet')}));
  const projects=control('select','AI project');const fresh=el('option','New game');fresh.value='';projects.append(fresh);
  for(const x of list.projects){const o=el('option',x.title+' · v'+x.version);o.value=x.id;projects.append(o)}
  projects.value=picked?.id||'';projects.onchange=()=>{aiStudioSelection=projects.value||null;draw().catch(e=>message(e.message,true))};
  const provider=control('select','AI provider');for(const [id,label] of [['gemini','Gemini · Standard'],['janus-fast','Janus · Fast'],['janus-pro','Janus · Pro']]){const o=el('option',label+(info.providers[id]?'':' (not configured)'));o.value=id;o.disabled=!info.providers[id];provider.append(o)}provider.value=Object.keys(info.providers).find(k=>info.providers[k])||'';
  const mode=control('select','Refinement scope');for(const [id,label] of (picked?[['refine','Small refinement'],['major','Major refinement']]:[['generate','New game']])){const o=el('option',label);o.value=id;mode.append(o)}
  const prompt=control('textarea','AI game prompt');prompt.placeholder=picked?'Describe what to change in this game…':'Describe your game, rules, controls, levels and art style…';prompt.maxLength=2400;prompt.rows=5;
  const cost=el('p','','fine');let busy=false;const generationStatus=el('p','','ke-generation-status');generationStatus.setAttribute('role','status');generationStatus.setAttribute('aria-live','polite');const generate=b(picked?'Refine game':'Generate game',async()=>{
   if(busy)return;
   if(!prompt.value.trim()){generationStatus.textContent='Describe the game first.';prompt.focus();return;}
   const selected=provider.value;if(!info.providers[selected]){generationStatus.textContent='AI provider not configured.';return;}
   const request={operationId:crypto.randomUUID(),provider:selected,mode:mode.value,expectedVersion:picked?.version||0,prompt:prompt.value.trim(),...(picked?{projectId:picked.id}:{})};
   busy=true;quote();projects.disabled=provider.disabled=mode.disabled=prompt.disabled=true;generationStatus.textContent='Generating game… a temporary Gemini server error may be retried once without an extra coin charge. Your reservation is recoverable.';
   try{const result=await api('mog-build',request);if(!valid())return;if(result.status==='completed'){aiStudioSelection=result.projectId;await draw();message('Source generated and stored. Open the version in the isolated Android player.')}else if(result.status==='refunded'){await draw();message('Generation failed. Coins refunded. '+(result.failure||'Provider did not return a playable source document.'),true)}else{await draw();message('Generation pending. Reopen AI Studio to check or recover it.')}}catch(e){if(valid()){generationStatus.textContent=e.message+' · Refresh status before retrying.';generationStatus.classList.add('error');receipt.replaceChildren(b('Refresh generation status',()=>draw()));}}finally{busy=false;if(valid()&&generate.isConnected){projects.disabled=provider.disabled=mode.disabled=prompt.disabled=false;quote()}}
  },'brand-button');
  const quote=()=>{const price=info.prices[provider.value],n=price?.[mode.value],units=price?.units||0,budget=provider.value==='gemini'?info.remaining?.gemini:info.remaining?.janus,blocked=budget!==undefined&&units>budget,attempts=info.attemptsRemaining??6,successes=info.successesRemaining??3,reset=info.resetAt?new Date(info.resetAt).toLocaleString():'';cost.textContent=n===undefined?'No AI provider configured.':n+' coins · balance '+wallet.coins+(n>wallet.coins?' · Insufficient coins':'')+(blocked?' · Provider daily budget exhausted':'')+(attempts&&successes?' · '+attempts+' attempts / '+successes+' successful builds remaining today':(!attempts?' · Daily attempt limit reached':' · Daily successful build limit reached')+(reset?' · resets '+reset:''))+(!info.sourcePilotEnabled?' · AI generation temporarily unavailable':'');generate.disabled=busy||last?.status==='pending'||n===undefined||n>wallet.coins||blocked||!attempts||!successes||!info.sourcePilotEnabled||!info.providers[provider.value];};
  provider.onchange=mode.onchange=quote;quote();
  const submission=owned.submissions.find(x=>x.projectId===picked?.id&&x.version===picked?.version);
  const submissionSection=el('section','','ke-receipt');
  if(picked&&info.publicationEnabled){
   submissionSection.append(el('h3','Publish your game'));
   if(submission?.status==='approved'){
    submissionSection.append(el('strong',submission.title),el('p',submission.description,'fine'),el('p','Published · Public','ke-connected'),el('p','Your game is in the catalogue and on your profile. Playback is isolated and does not award coins.','fine'));
    if(nativeMogPreview)submissionSection.append(b('Play published game · free',async()=>{const p=await api('mog-publication-source',{id:submission.publishedId||submission.id});if(valid())playSource(p.sourceHtml)},'brand-button'));
    submissionSection.append(b('View my profile',()=>go('profile')));
   }else if(submission?.status==='rejected'){
    submissionSection.append(el('p','This previous submission was rejected. Refine the game to create a new version before posting.','fine'));
   }else{
    const title=control('input','Game title'),description=control('textarea','Game description'),category=control('select','Game category'),feedback=el('p','','fine');
    title.maxLength=80;title.placeholder='e.g. Snakes and Ladders';description.maxLength=300;description.rows=3;description.placeholder='Tell players how the game works.';
    const none=el('option','Select a category');none.value='';category.append(none);
    for(const item of info.publicationCategories||[]){const option=el('option',item.name);option.value=item.id;category.append(option)}
    if(submission){title.value=submission.title||'';description.value=submission.description||'';category.value=submission.categoryId||'';}
    feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
    const submit=b('Publish game · 0 coins',async()=>{
     if(!title.value.trim()||!description.value.trim()||!category.value){feedback.textContent='Enter a title, description and category.';return}
     submit.disabled=true;feedback.textContent='Validating and publishing version '+picked.version+'…';
     let result;
     try{result=await api('mog-submit',{projectId:picked.id,version:picked.version,title:title.value.trim(),description:description.value.trim(),categoryId:category.value})}
     catch(e){if(valid()){feedback.textContent=e.message;submit.disabled=false}return}
     if(!valid())return;
     feedback.textContent='Published successfully. No coins charged.';
     // Fetch the newly published record directly, even if another instance has a cached feed.
     try{const latest=catalogGame((await api('catalog-detail',{gameId:result.gameId})).game);if(latest&&valid()){games=mergeGames(games,[latest]);model.mine=mergeGames(model.mine||[],[latest]);}}catch{}
     if(valid())await draw().catch(()=>{feedback.textContent='Published successfully. Reopen Studio to refresh.'});
    },'brand-button');
    const play=b('Play this version · free',async()=>{const v=await api('mog-version',{projectId:picked.id,version:picked.version});if(valid())playSource(v.html)});
    if(!nativeMogPreview)play.disabled=true;
    if(submission)submissionSection.append(el('p','Previously waiting for review. You can now publish directly.','fine'));
    submissionSection.append(el('p','Version '+picked.version+' · Direct public post. No administrator approval or coins required.','fine'),play,el('label','Game title'),title,el('label','Description'),description,el('label','Category'),category,el('p','Visibility: Public','fine'),submit,feedback);
   }
  }else if(!info.publicationEnabled)submissionSection.append(el('p','Public publishing is currently disabled. Your private games remain available.','fine'));
  const communitySection=el('section','','ke-receipt');communitySection.append(el('h3','Community AI games'));
  if(!info.publicationEnabled)communitySection.append(el('p','AI publication is disabled in this environment.','fine'));
  else if(!publications.games.length)communitySection.append(el('p','No published AI games yet.','fine'));
  else for(const g of publications.games){const card=el('div','','work-card');card.append(el('h3',g.title),el('p','@'+g.creatorName+' · version '+g.version,'fine'));if(nativeMogPreview)card.append(b('Play isolated preview · free',async()=>{const p=await api('mog-publication-source',{id:g.id});if(valid())playSource(p.sourceHtml)}));else card.append(el('p','Published AI games require the updated Android isolated player.','fine'));communitySection.append(card);}
  const core=[balance,el('h2','AI Game Studio'),el('p','Generate original HTML5 game source using Gemini or Janus. Every refinement creates an immutable version.'),receipt,projects,provider,...(picked?[mode]:[]),prompt,cost,generate,generationStatus,submissionSection,communitySection];
  host.replaceChildren(...core);
  if(!info.previewEnabled)host.append(el('p',info.sourcePilotEnabled?'Private game creation is available to signed-in users. Generation spends coins; preview is free in the Android isolated player. '+(info.publicationEnabled?'Direct AI publication is enabled in this environment.':'Public publishing is disabled.'):'AI generation is temporarily unavailable. You can still open saved versions.','fine'));
  if(info.sourcePilotEnabled){
   const diagnostic=el('section','','ke-diagnostic'),resultBox=el('div','Not checked yet. No coins are charged.','fine');resultBox.setAttribute('role','status');resultBox.setAttribute('aria-live','polite');
   const check=b('Check AI connections · free',async()=>{
    check.disabled=true;check.textContent='Checking Gemini and Janus…';resultBox.replaceChildren(el('p','Connecting to both providers. No coins charged.'));
    try{const r=await api('mog-diagnostics',{});if(!valid())return;
     const describe=(name,x)=>{const line=el('p',name+': '+(x?.status==='ok'?'Connected':x?.detail||x?.status||'Unknown response'));line.className=x?.status==='ok'?'ke-connected':'error';return line};
     resultBox.replaceChildren(describe('Gemini',r.gemini),describe('Janus',r.janus));
     if(r.gemini?.status==='ok')resultBox.append(el('p','Gemini model metadata: '+(r.gemini.supportsGeneration?'generation supported (live build not tested)':'generation support not confirmed')));
     if(model.admin&&r.janus?.status==='ok')resultBox.append(el('p','Janus provider credits: '+(r.janus.credits??'not reported')));
    }catch(e){if(valid())resultBox.replaceChildren(el('p','Connection check failed: '+e.message,'error'))}
    finally{if(valid()){check.disabled=false;check.textContent='Check AI connections · free'}}
   });diagnostic.append(check,resultBox);host.append(diagnostic);
  }
  if(nativeMogPreview){const previewStatus=el('p','Ready to test offline preview.','fine');previewStatus.id='mog-preview-status';previewStatus.setAttribute('role','status');host.append(b('Test offline preview · free',()=>{
   const html='<!doctype html><html><head><title>Isolation check</title><style>body{background:#211c36;color:white;font:18px system-ui;padding:20px}button{padding:18px;background:#9ed7ff;border:0;border-radius:12px;font-size:20px}li{margin:8px 0}</style></head><body><h1>Offline preview check</h1><p>Tap to score. No coins are awarded.</p><button id="tap">Score: 0</button><ul id="checks"></ul><script>let n=0;document.getElementById("tap").onclick=e=>e.target.textContent="Score: "+ ++n;const report=(name,ok)=>{const li=document.createElement("li");li.textContent=name+": "+(ok?"PASS":"FAIL");document.getElementById("checks").append(li)};report("No Kiro native bridge",typeof window.gameHost==="undefined");report("No account origin",location.origin==="null");try{void window.localStorage.length;report("No accessible storage",false)}catch(e){report("No accessible storage",true)};let reported=false;const finish=ok=>{if(!reported){reported=true;report("Network blocked",ok)}};try{Promise.resolve(fetch("https://example.com/",{credentials:"omit",cache:"no-store"})).then(()=>finish(false),()=>finish(true))}catch(e){finish(true)};setTimeout(()=>{if(!reported){reported=true;report("Network check inconclusive - retry",false)}},8000);</script></body></html>';
   previewStatus.textContent='Opening the offline Android player…';window.gameHost.postMessage(JSON.stringify({type:'mog:preview',html}));
  }),previewStatus);}else host.append(el('p','Offline preview requires the updated Android 9+ APK.','fine'));
  if(picked){const versions=control('select','Source version');for(let n=picked.version;n>=Math.max(1,picked.version-19);n--){const o=el('option','Version '+n);o.value=String(n);versions.append(o)}const source=el('pre','','source-code');host.append(el('h3','Saved game · version '+picked.version),versions,b('Inspect generated source',async()=>{const v=await api('mog-version',{projectId:picked.id,version:Number(versions.value)});if(valid())source.textContent=v.html}),...(nativeMogPreview?[b('Play isolated preview',async()=>{const v=await api('mog-version',{projectId:picked.id,version:Number(versions.value)});if(valid())playSource(v.html)},'brand-button')]:[el('p','Install the updated Android APK (Android 9+) to test isolated preview.','fine')]),source,el('p','AI drafts are private. Source never runs in the Kiro account WebView and never awards coins.','fine'));}
  host.append(el('p',info.publicationEnabled?'AI games publish directly and open only in the isolated Android player. Generated games never award coins.':'Your games are private. Public publishing and AI collaboration are not enabled yet.','fine'));
 };
 draw().catch(e=>{if(valid())host.replaceChildren(el('p',e.message,'error'),b('Retry AI Studio',()=>showMog()))});
}
function verifiedMath(stage,game,launchSeq){
 const state=$('#game-state'),area=el('div','','ke-math'),buttons=el('div','','row');stage.append(buttons,area);
 const valid=()=>userDialog.open&&seq===launchSeq;
 for(const level of ['easy','medium','hard']){
  const start=b(level[0].toUpperCase()+level.slice(1)+' · '+({easy:1,medium:3,hard:5}[level])+' coins',async()=>{
   [...buttons.children].forEach(x=>x.disabled=true);state.textContent='Starting a verified challenge…';
   try{
    const r=await api('math-start',{difficulty:level});if(!valid())return;
    let index=0;const answers=[];const started=Date.now();
    const next=()=>{
     if(!valid())return;const question=r.questions[index],input=control('input','Answer');input.type='number';input.inputMode='numeric';input.min=0;input.max=625;
     const submit=b('Next',async()=>{
      if(input.value.trim()===''||!Number.isInteger(Number(input.value))||Number(input.value)<0||Number(input.value)>625)throw Error('Enter a valid answer.');
      answers.push(Number(input.value));index++;if(index<r.questions.length){next();return}
      area.replaceChildren(el('p','Verifying answers…'));if(Date.now()-started<8500)await new Promise(resolve=>setTimeout(resolve,8500-(Date.now()-started)));if(!valid())return;
      try{const result=await api('math-claim',{sessionId:r.sessionId,answers});if(!valid())return;model.profile.coins=result.coins;state.textContent='Verified · '+(result.correct??10)+'/10 correct · +'+result.reward+' coins';area.replaceChildren(b('Play another challenge',()=>{area.remove();buttons.remove();verifiedMath(stage,game,launchSeq)}))}catch(e){state.textContent=e.message;area.replaceChildren(b('Retry challenge',()=>{area.remove();buttons.remove();verifiedMath(stage,game,launchSeq)}))}
     },'brand-button');area.replaceChildren(el('p','Question '+(index+1)+' of 10'),el('h2',question[0]+' × '+question[1]+' = ?'),input,submit);
    };state.textContent='Answer all ten questions correctly within three minutes. Only verified results earn coins.';next();
   }catch(e){state.textContent=e.message;[...buttons.children].forEach(x=>x.disabled=false)}
  });buttons.append(start)
 }
 state.textContent='Choose a verified challenge. Daily reward limit: 15 coins.';
}

function showMog(legacy=legacyStudio){
 const root=wrap(b('‹ Profile',()=>{if(!window.KiroBack())go('profile')}),el('h1','Make Your Own Game'),el('p','Start with a prompt, test the result, then refine it.'));
 const notice=el('p','','fine');notice.id='notice';notice.setAttribute('role','status');root.append(notice);
 const level=auth.hosted?(model?.creator||'not_applied'):d.creator;
 // Private AI creation is independent of creator publication approval.
 if(auth.hosted&&(!legacy||level!=='approved')){legacyStudio=false;showAiStudio(root);return;}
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
 if(auth.hosted)root.append(b('Back to AI Studio',()=>{legacyStudio=false;showMog(false)}));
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
 if(!auth.hosted)sdk.emit('reward:eligible',{gameId:game.id,level,verified:false});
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
    status.textContent='Slide one adjacent tile at a time. This archived game does not award Kiro Coins.';
    const draw=()=>board.replaceChildren(...tiles.map((tile,i)=>{
     const key=b(String(tile||'·'),async()=>{
      if(finished||Math.abs(i%3-blank%3)+Math.abs(Math.floor(i/3)-Math.floor(blank/3))!==1)return;
      [tiles[i],tiles[blank]]=[tiles[blank],tiles[i]];blank=i;moves.push(i);
      const solved=tiles.every((value,j)=>value===(j+1)%9);
      if(!solved){draw();return}
      finished=true;draw();status.textContent='Checking your run…';
      try{
       await api('puzzle-claim',{level,session:p.session,moves});
       if(!still(n))return;
       d.best[game.id]=Math.max(d.best[game.id]||0,level);creditDemo(game);markComplete(game,level,level);write();
       sdk.emit('session:end',{gameId:game.id,session:launchSeq,score:level,win:true});
       await refresh();
       if(still(n))status.textContent='Puzzle solved. Legacy Prism rewards are closed; no coins were awarded.';
       else if(route==='profile'&&!userDialog.open)render();
      }catch(e){if(still(n))status.textContent=e.message}
     });key.disabled=finished||!tile;return key;
    }));draw();
   }catch(e){if(still(n))status.textContent=e.message}
  });levels.append(begin);
 }
 status.textContent='Choose a level to solve. Legacy Prism rewards are closed; no coins are awarded.';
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
 closeSocialSheet();document.getElementById('kiro-game-chat')?.remove();
 clearTimeout(runnerTimeout);
 userDialog.removeAttribute('open');placeCallPanel();
 $('#shell').inert=false;
 if(playData)sdk.emit('session:exit',{gameId:playData.id,session:seq});
 v2Console?.destroy();v2Console=null;
 playActive?.destroy();playActive=null;playData=null;$('#stage').replaceChildren();$('#game-social-actions').replaceChildren();$('#game-action-notice').replaceChildren();
 notifyNative();
 const trigger=returnFocus;returnFocus=null;
 if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
 if(restoreFocus&&auth.hosted&&model?.homeReady&&route==='home'&&$('.game-feed button[aria-label="Save"]:disabled'))redrawAfterSync();
 return true;
}
window.KiroCloseGame=()=>closeGame();
function launch(g){
  if(g.mogPublication){if(callSession){message('End the call before opening an isolated AI game in this pilot.',true);return}if(!auth.hosted||!nativeMogPreview){status('This game requires the updated Android isolated player.');return}const epoch=accessEpoch,view=liveView;status('Loading approved AI game…');api('mog-publication-source',{id:g.mogPublication}).then(p=>{if(epoch!==accessEpoch||view!==liveView||!user)return;status();window.gameHost.postMessage(JSON.stringify({type:'mog:preview',html:p.sourceHtml}))},e=>{if(epoch===accessEpoch&&view===liveView)status(e.message)});return;}
  if(auth.hosted&&!g.canonical&&!g.custom){status('This game is not in the published catalogue.');return}
  const trigger=userDialog.open?returnFocus:document.activeElement;
  if(userDialog.open)closeGame(false);
  returnFocus=trigger;playData=g;playLeft=false;runnerReady=false;seq++;
  sdk.init({gameId:g.id,session:seq,player:user.uid});
  $('#playing').textContent=g.title;$('#game-state').textContent=g.description+(auth.hosted&&g.id!=='slide'&&g.id!=='multiplication-master'?' · No online coins for this game.':'');$('#stage').replaceChildren();$('#game-action-notice').replaceChildren();$('#game-social-actions').replaceChildren(...(auth.hosted&&!g.canonical&&!lookup(g.id)?[]:[gameActions(g,'kc-play-actions')]));
  if(auth.hosted)$('#game-social-actions').append(b('Chat',()=>openGameChat()));
  $('#game-score').textContent='';$('#pause-game').disabled=true;$('#pause-game').textContent='Pause';$('#reset-game').disabled=true;
  $('#run-game').disabled=false;const verified=auth.hosted&&g.id==='slide';$('#game-controls').hidden=g.genre==='Runner'||verified;
  // Android WebView can paint the native dialog backdrop without painting its top-layer contents.
  // Use a fixed, regular document layer and manage the focus/background lock explicitly.
  userDialog.setAttribute('open','');$('#shell').inert=true;placeCallPanel();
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
    if(auth.hosted&&g.id==='multiplication-master')$('#stage').prepend(b('Verified coin challenge',()=>{v2Console?.destroy();v2Console=null;$('#stage').replaceChildren();verifiedMath($('#stage'),g,seq)},'brand-button'));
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
