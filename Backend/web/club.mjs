import {initializeApp} from '@firebase/app';
import {connectAuthEmulator,createUserWithEmailAndPassword,getAuth,onAuthStateChanged,reload,sendEmailVerification,signInWithEmailAndPassword,signOut} from '@firebase/auth';
import {clientConfig,emulator} from './web-config.js';
const auth=getAuth(initializeApp(clientConfig));
if(emulator)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
const host=document.querySelector('#online'), feedback=document.querySelector('#feedback');
const display=(text)=>{feedback.textContent=text};
const elem=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el};
const panel=(head)=>{const el=elem('section');el.className='panel';el.append(elem('h2',head));return el};
const field=(name,type='text',size=280)=>{const el=elem('input');el.className='field';el.type=type;el.placeholder=name;el.setAttribute('aria-label',name);el.maxLength=size;return el};
const button=(label,fn)=>{const b=elem('button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){display(e.message)}finally{b.disabled=false}};return b};
const link=(label,href)=>{const a=elem('a',label);a.href=href;return a};
const idOnly=(v)=>/^[a-z0-9_-]{1,128}$/i.test(v)?v:'';
async function api(path,body={}){
 const current=auth.currentUser;if(!current)throw Error('Sign in first.');
 if(!current.emailVerified)throw Error('Verify your email before using Kiro.');
 const token=await current.getIdToken();
 const r=await fetch('/api/online/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 const result=await r.json();if(!r.ok)throw Error(result.error||'Try again.');return result;
}
let activeVerifyCard=null, verificationDelivery=null;
function login(){
 const p=panel('Sign in or register'), email=field('Email','email'), password=field('Password','password',60);
 email.autocomplete='email';password.autocomplete='current-password';
 p.append(email,password,button('Sign in',()=>signInWithEmailAndPassword(auth,email.value,password.value)),button('Register',async()=>{const r=await createUserWithEmailAndPassword(auth,email.value,password.value);try{await sendEmailVerification(r.user);verificationDelivery={uid:r.user.uid,sent:true};if(auth.currentUser?.uid===r.user.uid)activeVerifyCard?.sent()}
 catch(e){verificationDelivery={uid:r.user.uid,sent:false};if(auth.currentUser?.uid===r.user.uid)activeVerifyCard?.say('The email couldn’t be sent. Tap “Resend email” to try again.')}}));
 host.replaceChildren(p);display('Use a development account for this prototype.');
}
function getPreview(config){return '/index.html?preview='+encodeURIComponent(JSON.stringify(config))}
function chat(parent, key){
 const box=panel('Conversation'), messages=elem('div'), text=field('Write a message','text',500);
 const load=async()=>{const r=await api('chat-list',key);messages.replaceChildren(...r.messages.map(m=>elem('p',(m.sender===auth.currentUser?.uid?'You':'Friend')+': '+m.text)))};
 box.append(messages,text,button('Send',async()=>{await api('chat-send',{...key,text:text.value});text.value='';await load()}),button('Refresh messages',load),button('Close conversation',()=>box.remove()));
 parent.append(box);load().catch(e=>display(e.message));
}
function meetings(parent,key){
 const box=panel('Schedule a meetup'), title=field('Meeting title'), when=field('Meeting time','datetime-local'), rows=elem('div');
 box.append(elem('p','Times display in your local timezone. Voice and video are not connected in this build.'),title,when,
   button('Schedule',async()=>{const moment=new Date(when.value).getTime();if(!Number.isFinite(moment))throw Error('Choose a date and time.');
     await api('meeting-create',{...key,title:title.value,when:moment});await load();}),rows,button('Close meetings',()=>box.remove()));
 async function load(){
   const {meetings}=await api('meeting-list',key);rows.replaceChildren();
   for(const m of meetings){
    const row=elem('p',m.title+' · '+new Date(m.when).toLocaleString()+' · '+m.attending.length+' going ');
    const attending=m.attending.includes(auth.currentUser?.uid);
    row.append(button(attending?'Leave RSVP':'RSVP',async()=>{await api('meeting-rsvp',{...key,id:m.id,attend:!attending});await load()}));rows.append(row);
   }
 }
 parent.append(box);load().catch(e=>display(e.message));
}
function studio(scope,source,approved){
 const p=panel(scope?'Shared game draft':'Your game draft');
 if(!approved){p.append(elem('p','Creator approval is needed before generating.'));return p}
 let revision=source?.revision||0,config=source?.config;
 const input=field('e.g. Make a sunset runner with double jumps','text',400), state=elem('p');
 const results=elem('div');
 function render(){
  state.textContent='Version '+revision+(config?' · '+config.theme+' · '+config.speed+' px/s':'');
  results.replaceChildren(...(config?[link('Play this draft',getPreview(config))]:[]));
 }
 render();
 const params=scope?{groupId:scope}:{};
 p.append(input,state,results,button('Generate / revise',async()=>{const g=await api('draft-generate',{...params,prompt:input.value,revision});if(!g.recognized){display('Try changing the theme, difficulty, obstacle spacing, or jump count.');return}revision=g.revision;config=g.config;display('Draft generated using '+g.mode+'.');render()}),button('Submit for review',async()=>{await api('draft-submit',params);display('Draft submitted.')}));
 return p;
}
const clubSections=['friends','groups','ledger'];
const clubPage=(section,cursor)=>api('account-page',{section,limit:20,...(cursor?{cursor}:{}),...(section==='friends'?{friendNames:true}:{})});
async function render(previous){
 activeVerifyCard?.dispose();activeVerifyCard=null;
 if(!auth.currentUser){location.replace('/scroll.html');return}
 if(!auth.currentUser.emailVerified){location.replace('/scroll.html');return;}
 if(false){
  const current=auth.currentUser;
  activeVerifyCard=window.KiroEmailVerificationUI.mount({
   titleId:'club-verify-title',email:current.email,initialStatus:verificationDelivery?.uid===current.uid?verificationDelivery.sent:undefined,
   async check(){
    await reload(current);if(auth.currentUser?.uid!==current.uid)return;
    if(!current.emailVerified)return false;
    await current.getIdToken(true);await render();return true;
   },
   resend:()=>sendEmailVerification(current),change:()=>signOut(auth)
  });
  host.replaceChildren(activeVerifyCard.element);display('');return;
 }
 display('Loading your club…');
 const uid=auth.currentUser.uid;
 const onboarding=await api('onboarding-status');if(!onboarding.complete){location.replace('/scroll.html');return;}
 let me=previous;
 if(!me||me.uid!==uid){
  const [compact,...pages]=await Promise.all([api('me',{compact:true}),...clubSections.map(x=>clubPage(x))]);
  me={...compact,cursors:{}};
  clubSections.forEach((x,i)=>{me[x]=pages[i].items;me.cursors[x]=pages[i].nextCursor});
 }
 if(auth.currentUser?.uid!==uid)return;
 const self=panel('Account'), first=field('First name','text',60), last=field('Last name','text',60), bio=field('Bio','text',300);
 function more(section,label,box){
  const cursor=me.cursors[section];if(!cursor)return;
  box.append(button(label,async()=>{
   const page=await clubPage(section,cursor);if(auth.currentUser?.uid!==uid)return;
   const old=new Set(me[section].map(x=>x.id));
   await render({...me,[section]:[...me[section],...page.items.filter(x=>!old.has(x.id))],cursors:{...me.cursors,[section]:page.nextCursor}});
  }));
 }
 first.value=me.profile?.firstName||'';last.value=me.profile?.lastName||'';bio.value=me.profile?.bio||'';
 self.append(elem('p','Your username: @'+me.profile.username),elem('p','Your friend code: '+me.uid),first,last,bio,button('Save profile',async()=>{await api('profile-edit',{firstName:first.value,lastName:last.value,bio:bio.value});await render()}),button('Sign out',async()=>{try{localStorage.removeItem('afterglow:profile:v2:'+uid)}catch{}await signOut(auth);location.replace('/scroll.html')}));
 const social=panel('Followers & following');
 for(const section of ['followers','following']){
  const rows=elem('div'),heading=elem('h3',section==='followers'?'Followers':'Following');
  let cursor=null,started=false;
  const load=button('Load '+section,async()=>{
   const result=await api('follow-page',{section,limit:20,...(cursor?{cursor}:{})});
   if(auth.currentUser?.uid!==uid||!social.isConnected)return;
   if(!started)rows.replaceChildren();
   started=true;
   for(const person of result.items)rows.append(elem('p',person.name+' · @'+person.username));
   cursor=result.nextCursor;
   if(!cursor){if(!rows.childNodes.length)rows.append(elem('p','No '+section+' yet.'));load.remove()}
   else load.textContent='Load more';
  });
  social.append(heading,rows,load);
 }
 const ledger=panel('Verified rewards');ledger.append(elem('p',(me.profile?.coins||0)+' server-verified coins. Offline demo coins are separate.'));
 ledger.append(...me.ledger.map(e=>elem('p','+'+e.coins+' · '+e.reason)),button('Play archived Prism challenge',()=>playPuzzle(ledger)));
 more('ledger','Load more rewards',ledger);
 const connections=panel('Friends & group chat'), code=field('Username or friend code','text',128), groupName=field('New group name');
 const target=elem('div');
 let searchVersion=0;
 code.addEventListener('input',()=>{searchVersion++;target.replaceChildren()});
 connections.append(code,button('Find player',async()=>{
  const query=code.value.trim(),version=++searchVersion;
  target.replaceChildren(elem('p','Searching…'));
  try{
   let r=query.startsWith('@')||/^[a-z0-9_]{3,24}$/i.test(query)?await api('search-username',{username:query}):await api('search',{userId:query});
   if(!r.profile&&!query.startsWith('@')&&idOnly(query)&&query.length<=24)r=await api('search',{userId:query});
   const person=r.profile,peer=person?.uid;
   if(auth.currentUser?.uid!==uid||version!==searchVersion)return;
   if(!person){target.replaceChildren(elem('p','No matching player'));return}
   const label=elem('p',person.name+' · @'+person.username);target.replaceChildren(label);if(person.bio)target.append(elem('p',person.bio));
   if(peer===uid)return;
   const state=await api('follow-status',{userId:peer});
   if(auth.currentUser?.uid!==uid||version!==searchVersion)return;
   let following=state.following;
   const toggle=button(following?'Unfollow':'Follow',async()=>{
    if(auth.currentUser?.uid!==uid||version!==searchVersion)return;
    const result=await api('follow-set',{userId:peer,following:!following});
    if(auth.currentUser?.uid!==uid||version!==searchVersion)return;
    following=result.following;toggle.textContent=following?'Unfollow':'Follow';
    display(following?'Now following '+person.name+'.':'Unfollowed '+person.name+'.');
   });
   target.append(toggle,button('Send friend request',async()=>{if(auth.currentUser?.uid!==uid||version!==searchVersion)return;await api('friend-request',{userId:peer});await render()}));
  }catch(e){if(version===searchVersion)target.replaceChildren(elem('p','Could not load player. Try again.'));throw e}
 }),target);
 const check=[];
 for(const m of me.friends){
  const peer=m.members.find(x=>x!==me.uid), row=elem('p');connections.append(row);
  const peerName=m.peerName||peer;
  row.append(elem('span',peerName),elem('span',' · '+m.status+' '));
  if(m.status==='accepted'){
   const cb=field('Add '+peerName+' to next group','checkbox');cb.value=peer;check.push(cb);
   const label=elem('label','Add to group ');label.append(cb);row.append(button('Message',()=>chat(connections,{userId:peer})),button('Meetups',()=>meetings(connections,{userId:peer})),label,button('Remove friend',async()=>{if(!confirm('Remove this friend?'))return;await api('friend-change',{id:m.id,action:'remove'});await render()}));
  }else if(m.to===me.uid)row.append(button('Accept',async()=>{await api('friend-decision',{id:m.id,accept:true});await render()}),button('Decline',async()=>{await api('friend-decision',{id:m.id});await render()}));
  else if(m.status==='pending')row.append(button('Cancel request',async()=>{await api('friend-change',{id:m.id,action:'cancel'});await render()}));
 }
 more('friends','Load more friends',connections);
 connections.append(groupName,button('Create group',async()=>{await api('group-create',{title:groupName.value,members:check.filter(x=>x.checked).map(x=>x.value)});await render()}));
 const groups=panel('Shared studios');
 for(const g of me.groups){groups.append(elem('h3',g.title),button('Open group chat',()=>chat(groups,{groupId:g.id})),button('Group meetups',()=>meetings(groups,{groupId:g.id})),studio(g.id,g,me.creator==='approved'))}
 more('groups','Load more groups',groups);
 const stories=panel('Friends’ challenges'), caption=field('Challenge caption','text',150), game=elem('select');
 for(const [v,label] of [['afterglow','Kiro Run'],['firefly','Firefly Hunt'],['slide','Prism Slide']]){
  const option=elem('option',label);option.value=v;game.append(option);
 }
 stories.append(game,caption,button('Post 24-hour challenge',async()=>{await api('story-post',{text:caption.value,gameId:game.value});await render()}));
 const latest=await api('stories');for(const s of latest.stories){const p=elem('p',s.text+' ');p.append(link('Play challenge','/arcade.html#play='+idOnly(s.gameId)));stories.append(p)}
 const creator=panel('Creator access');creator.append(elem('p','Status: '+me.creator.replace('_',' ')));
 const detail=await api('creator-status');if(auth.currentUser?.uid!==uid)return;
 if(detail.application?.reviewNotes)creator.append(elem('p','Review feedback: '+detail.application.reviewNotes));
 if(me.creator==='not_applied'||me.creator==='rejected'){
  const note=field('What would you build?','text',400);
  const portfolio=field('Portfolio link (optional)','url',2048);
  creator.append(note,portfolio,button('Apply',async()=>{await api('apply-creator',{note:note.value,...(portfolio.value.trim()?{portfolioUrl:portfolio.value.trim()}:{})});await render()}));
 }
 if(me.creator==='approved')creator.append(studio(null,me.profile,true));
 const published=panel('Community games');
 for(const row of (await api('published')).games)published.append(elem('p',row.config.theme+' runner '),link('Play approved game',getPreview(row.config)));
 host.replaceChildren(self,social,ledger,connections,groups,stories,creator,published);
 if(me.admin){
  const admin=panel('Review queue'), queue=await api('admin-list');
  for(const a of queue.applications){const review=field('Review feedback (optional)','text',400),card=panel('Creator application');card.append(elem('p',a.note));if(a.portfolioUrl)card.append(elem('p','Portfolio: '+a.portfolioUrl));card.append(review,button('Approve creator',async()=>{await api('admin-creator',{userId:a.uid,approve:true,reviewNotes:review.value});await render()}),button('Reject creator',async()=>{await api('admin-creator',{userId:a.uid,approve:false,reviewNotes:review.value});await render()}));admin.append(card);}
  for(const a of queue.drafts){admin.append(elem('p','Draft '+a.revision+' · '+a.status+' '),link('Play draft',getPreview(a.config)));
   const review=async status=>{await api('draft-review',{id:a.id,status});await render()};
   if(a.status==='Submitted')admin.append(button('Begin review',()=>review('Under Review')));
   else admin.append(button('Approve game',()=>review('Approved')),button('Reject game',()=>review('Rejected')));
  }host.append(admin);
 }
 display(emulator?'Connected to Firebase emulators.':'Connected to Firebase.');
}
async function playPuzzle(parent){
 const p=await api('puzzle-start'), tiles=[...p.tiles], moves=[];
 const board=elem('div');board.className='cells';parent.append(board);
 let blank=tiles.indexOf(0);
 const draw=()=>{board.replaceChildren(...tiles.map((n,i)=>{
  const b=button(String(n||'·'),async()=>{
   const valid=Math.abs((i%3)-(blank%3))+Math.abs(Math.floor(i/3)-Math.floor(blank/3))===1;
   if(!valid)return;
   [tiles[i],tiles[blank]]=[tiles[blank],tiles[i]];blank=i;moves.push(i);draw();
   if(tiles.every((t,x)=>t===(x+1)%9)){const r=await api('puzzle-claim',{session:p.session,moves});await render();display(r.retired?'Puzzle solved. Legacy Prism rewards are closed; no coins were awarded.':r.reward?'Verified! You earned 5 coins.':'Already rewarded for this milestone.')}
  });if(!n)b.disabled=true;return b;
 }))};draw();
}
onAuthStateChanged(auth,()=>render().catch(e=>display(e.message)));
