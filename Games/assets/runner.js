(function(){
'use strict';
const $=s=>document.querySelector(s), c=$('#game'), g=c.getContext('2d'), W=c.width,H=c.height, floor=456;
const themes={
 neon:['#120a2a','#714199','#ffc1fc','#ccff75','#f45daa'],
 forest:['#0b262a','#317c65','#fae8a6','#d5ff7a','#ff9957'],
 sunset:['#351435','#db6559','#ffcf7e','#fff29a','#fd7478'],
 ice:['#111c3d','#387da4','#caf5ff','#bcfff1','#e399f1']
};
const sdk=window.PreviewGameSDK;
const engine=window.RunnerConfig;
const params=new URLSearchParams(location.search);
const selected=params.get('game');
const embedded=params.get('embed')==='1';
const ns=params.get('namespace')||'';
if(embedded)document.documentElement.classList.add('embed-runner');
let publishedPreview=null;
try {if(params.has('preview'))publishedPreview=engine.patchConfig(null,JSON.parse(params.get('preview')))}catch{}
const game=window.ARC_GAMES.find(x=>x.id===selected&&x.genre==='Runner');
const studio=!game&&!publishedPreview;
const title=game?.title||'Kiro Run';
const bestKey='afterglow-best-'+(ns||'legacy')+'-'+(game?.id||'studio');
const snapshot=(action)=>{try{
 const k='afterglow-arcade-v1', value=JSON.parse(localStorage.getItem(k)||'{}');
 action(value);localStorage.setItem(k,JSON.stringify(value));
}catch{}};
function notePlay(){if(!game||embedded)return;snapshot(d=>{
 d.plays=d.plays||{};d.prefs=d.prefs||{};d.ledger=d.ledger||[];
 d.plays[game.id]=(d.plays[game.id]||0)+1;
 d.prefs.Runner=(d.prefs.Runner||0)+1;
 if(Object.keys(d.plays).length>=3&&!d.ledger.some(r=>r.key==='try3'))d.ledger.unshift({key:'try3',coins:5,label:'Played three different games'});
});}
function noteScore(){if(!game||embedded)return;snapshot(d=>{
 d.best=d.best||{};d.ledger=d.ledger||[];d.won=d.won||[];
 d.best[game.id]=Math.max(d.best[game.id]||0,score);
 if(score>=25&&!d.won.includes(game.id)){d.won.push(game.id);d.ledger.unshift({key:'win:'+game.id,coins:3,label:'Reached 25 points: '+game.title})}
});}
if(!studio){
 $('.studio').hidden=true;$('.layout').classList.add('play-only'); $('.tag').textContent='ARCADE';
} else {
 const submit=document.createElement('button');submit.textContent='Submit demo draft';submit.type='button';$('.studio').append(submit);
 submit.onclick=()=>snapshot(d=>{
  if(d.creator!=='approved'){$('#status').textContent='Apply for demo creator access in Profile first.';return}
  d.submissions=d.submissions||[];
  if(d.submissions.some(x=>x.rev===rev)){$('#status').textContent='This draft version is already submitted.';return}
  d.submissions.unshift({rev,status:'Submitted',config:{...cfg}});$('#status').textContent='Draft submitted. Review it from Profile.';
 });
}

let cfg=engine.patchConfig(engine.defaults,game?.rules||publishedPreview), mode='ready', rev=1, elapsed=0, score=0, best=0, raf=0, stamp=0, seq=0, frame=0;
try {best=Number(localStorage.getItem(bestKey))||0} catch {}
let obstacles=[], orbs=[], actor={}, spawn=0, traveled=0, collected=0;
function reset(){elapsed=0;traveled=0;seq=0;score=0;spawn=.85;collected=0;obstacles=[];orbs=[];actor={x:70,y:floor,vy:0,jumps:0};sync()}
function sync(){ $('#score').textContent=score; $('#best').textContent=best; }
function show(next){
 mode=next; $('#overlay').hidden=next==='running'; $('#pause').disabled=next!=='running'&&next!=='paused';
 $('#pause').textContent=next==='paused'?'Resume':'Pause';
 $('#game-title').textContent=next==='over'?'Run complete':next==='paused'?'On a break':title;
 $('#game-hint').textContent=next==='over'?'Score '+score+' · '+collected+' orbs':cfg.jumps===2?'Tap again in midair to double-jump.':'Jump over obstacles. Collect orbs.';
 $('#play').textContent=next==='over'?'Run again':next==='paused'?'Resume run':'Play preview';
}
function emit(type,more={}){
 if(embedded&&window.parent!==window)window.parent.postMessage({source:'afterglow-runner',type,score},location.origin);
 sdk.emit(type,{gameId:game?.id||'afterglow-runner',session:frame,revision:rev,score,...more})}
function begin(){ reset();frame++;show('running');stamp=0;notePlay();emit('session:start',{config:{...cfg}}); if(matchMedia('(max-width: 675px)').matches) c.scrollIntoView({block:'center',behavior:'instant'}); }
function pause(){if(mode==='running'){show('paused');emit('session:pause')}else if(mode==='paused'){show('running');stamp=0;emit('session:resume')}}
function finish(reason){ if(mode!=='running'&&mode!=='paused')return;best=Math.max(score,best);try{localStorage.setItem(bestKey,String(best))}catch{}noteScore();sync();emit('session:end',{reason,coins:collected});show('over') }
function jump(){if(mode==='running'&&actor.jumps<cfg.jumps){actor.vy=-550;actor.jumps++}}
function step(dt){
 elapsed+=dt;
 let v=cfg.speed+Math.min(85,elapsed*2.1);traveled+=v*dt;
 actor.y+=actor.vy*dt; actor.vy+=1150*dt;
 if(actor.y>=floor){actor.y=floor;actor.vy=0;actor.jumps=0}
 spawn-=dt;
 if(spawn<=0){ const high=26+(seq%3)*8; obstacles.push({x:W+14,h:high,w:26+(seq%2)*9}); orbs.push({x:W+20,y:floor-high-38}); spawn+=cfg.spawnMs/1000;seq++; }
 obstacles.forEach(o=>o.x-=v*dt); orbs.forEach(o=>o.x-=v*dt);
 obstacles=obstacles.filter(o=>o.x>-52);
 orbs=orbs.filter(o=>{if(Math.hypot(o.x-(actor.x+10),o.y-(actor.y-14))<24){collected++;return false}return o.x>-25});
 const newScore=Math.floor(traveled/28)+collected*10;
 if(newScore!==score){score=newScore;sync();emit('score:update',{coins:collected})}
 if(obstacles.some(o=>actor.x+21>o.x+3&&actor.x+4<o.x+o.w-3&&actor.y-2>floor-o.h&&actor.y-24<floor)) finish('collision');
}
function fill(color,x,y,w,h){g.fillStyle=color;g.fillRect(x,y,w,h)}
function shape(color,points){g.fillStyle=color;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.fill()}
function draw(){
 const [sky,haze,orb,player,wall]=themes[cfg.theme];const gradient=g.createLinearGradient(0,0,0,H);gradient.addColorStop(0,sky);gradient.addColorStop(1,haze);fill(gradient,0,0,W,H);
 for(let i=0;i<42;i++){const x=((i*53-traveled*.05)%W+W)%W,y=20+(i*71)%370;g.globalAlpha=.25+(i%4)*.1;fill(orb,x,y,i%5===0?3:1.5,1.5)}g.globalAlpha=1;
 g.save();g.globalAlpha=.72;g.shadowColor=orb;g.shadowBlur=27;g.fillStyle=orb;g.beginPath();g.arc(260,145,38,0,Math.PI*2);g.fill();g.restore();
 for(let layer=0;layer<2;layer++){const gap=43+layer*12,offset=(traveled*(.17+layer*.13))%gap;
  for(let i=-1;i<10;i++){const x=i*gap-offset,ht=18+((i+14)*79+layer*31)%116,base=423+layer*34;
   if(cfg.theme==='forest'||cfg.theme==='ice') shape(layer?'#102634':'#294958',[[x-8,base],[x+gap*.35,base-ht],[x+gap,base]]);
   else {fill(layer?'#291e4d':'#4d386a',x,base-ht,gap-6,ht);g.globalAlpha=.47;for(let j=0;j<Math.floor(ht/20);j++)fill(orb,x+8,base-j*19-15,3,3);g.globalAlpha=1;}
  }
 }
 fill('#160f27',0,floor,W,H-floor);fill(orb,0,floor,W,2);
 g.globalAlpha=.33;for(let i=0;i<11;i++){let x=i*40-traveled%40;fill(orb,x,487,14,2);fill(orb,x+9,518,9,1)}g.globalAlpha=1;
 obstacles.forEach(o=>{shape(wall,[[o.x,floor],[o.x+5,floor-o.h],[o.x+o.w-5,floor-o.h],[o.x+o.w,floor]]);fill(sky,o.x+8,floor-o.h+6,9,4)});
 orbs.forEach(o=>{g.save();g.shadowColor=orb;g.shadowBlur=12;shape(orb,[[o.x,o.y-7],[o.x+6,o.y],[o.x,o.y+7],[o.x-6,o.y]]);g.restore()});
 g.save();g.shadowColor=player;g.shadowBlur=12;fill(player,actor.x,actor.y-24,25,21);g.restore();fill(sky,actor.x+13,actor.y-17,8,5);
 let foot=mode==='running'?Math.floor(elapsed*12)%2*3:0;fill(player,actor.x+2,actor.y-4+foot,6,5);fill(player,actor.x+15,actor.y-2-foot,6,4);
}
function loop(now){if(mode==='running'){if(stamp)step(Math.min(.034,(now-stamp)/1000));stamp=now;} draw();raf=requestAnimationFrame(loop)}
function renderSettings(){
 const wrap=$('#settings');wrap.replaceChildren();
 for(const val of [cfg.theme.toUpperCase(),cfg.speed+' PX/S','1 / '+(cfg.spawnMs/1000).toFixed(2)+'S',cfg.jumps+(cfg.jumps===1?' JUMP':' JUMPS')]){
 const el=document.createElement('span');el.textContent=val;wrap.append(el);
 }
 $('#rev').textContent='DRAFT '+String(rev).padStart(2,'0');
}
let saved;try{saved=JSON.parse(localStorage.getItem('afterglow-draft')||'null')}catch{}
if(studio&&saved){cfg=engine.patchConfig(null,saved.config);rev=Math.max(1,Number(saved.rev)||1)}
async function applyPrompt(e){e.preventDefault();const input=$('#prompt'), button=$('#apply'), status=$('#status');const prompt=input.value.trim();if(!prompt){status.textContent='Write a prompt first.';input.focus();return}button.disabled=true;
 const before={...cfg};let result=engine.interpret(prompt,before), via='On-device';
 try{
   if(location.protocol.startsWith('http')&&location.hostname!=='appassets.androidplatform.net'){
     const meta=await fetch('/api/studio',{signal:AbortSignal.timeout(10000),method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt,current:before})});
     if(meta.ok){const r=await meta.json();result={recognized:r.recognized,config:engine.patchConfig(before,r.config)};via=r.mode==='ai'?'AI':'Rules';}
   }
 }catch{}
 if(!result.recognized){status.textContent='Try a theme, faster or slower obstacles, or double jump.';button.disabled=false;return}
 if(mode==='running'||mode==='paused')finish('draft_updated');cfg=result.config;rev++;
 try{localStorage.setItem('afterglow-draft',JSON.stringify({config:cfg,rev}))}catch{}
 reset();show('ready');renderSettings();
 const diffs=Object.keys(cfg).filter(k=>cfg[k]!==before[k]).map(k=>({theme:'theme',speed:'speed',spawnMs:'obstacle spacing',jumps:'jump limit'})[k]);
 status.textContent=via+' · '+(diffs.length?'Updated '+diffs.join(', ')+'.':'Already at those settings.');
 button.disabled=false;
}
$('#studio').addEventListener('submit',applyPrompt);
document.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>{$('#prompt').value=b.dataset.prompt;$('#studio').requestSubmit()}));
$('#play').addEventListener('click',()=>mode==='paused'?pause():begin()); $('#pause').addEventListener('click',pause);
c.addEventListener('pointerdown',jump);
window.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat&&mode==='running'&&!e.target.closest('textarea,button,input')){e.preventDefault();jump()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='running')pause()});
reset();renderSettings();show('ready');raf=requestAnimationFrame(loop);
if(embedded&&g&&window.parent!==window)window.parent.postMessage({source:'afterglow-runner',type:'runner:ready'},location.origin);
})();
