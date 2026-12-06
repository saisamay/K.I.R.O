(function(){
'use strict';
const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function create(game, surface, handlers){
 const rules=game.rules, genre=game.genre;
 let running=false,paused=false,done=false, score=0,t=0,last=null,raf=0, frame=null;
 const q=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 const readout=(msg)=>handlers.hint(msg);
 const set=(value)=>{score=Math.max(0,value);handlers.score(score)};
 const finish=(win,detail)=>{if(done)return;done=true;running=false;cancelAnimationFrame(raf);handlers.end({win,score,detail})};
 const grid=(count,cols,press)=>{const root=q('div');root.className='cells';root.style.setProperty('--cols',cols);surface.replaceChildren(root);
  return Array.from({length:count},(_,i)=>{const b=q('button','·');b.type='button';b.setAttribute('aria-label','Cell '+(i+1));b.onclick=()=>{if(running&&!paused)press(i)};root.append(b);return b});
 };
 function canvas(){const n=q('canvas');n.width=340;n.height=410;surface.replaceChildren(n);return [n,n.getContext('2d')]}
 const loop=now=>{if(!running||paused)return;const dt=last===null?0:Math.min(.05,(now-last)/1000);last=now;t+=dt;
   if(rules.seconds){const remaining=Math.ceil(rules.seconds-t);handlers.time(Math.max(0,remaining));if(remaining<=0){finish(false,'Time is up.');return}}
   if(frame)frame(dt);if(running&&!paused)raf=requestAnimationFrame(loop);
 };
 function start(){
 if(running||done)return;running=true;
 if(genre==='Memory'){
   const deck=shuffle([...rules.symbols,...rules.symbols]), matched=new Set();let opened=-1,mismatch=-1,hideAt=0;
   const b=grid(deck.length,4,i=>{if(matched.has(i)||opened===i||mismatch>=0)return;b[i].textContent=deck[i];
    if(opened===-1){opened=i;return}
    if(deck[opened]===deck[i]){for(const k of [opened,i]){matched.add(k);b[k].classList.add('done');b[k].disabled=true}opened=-1;set(matched.size/2*10);if(matched.size===deck.length)finish(true,'Every pair matched.')}
    else{mismatch=i;hideAt=t+.65}
   });
   frame=()=>{if(mismatch>=0&&t>=hideAt){b[mismatch].textContent='·';b[opened].textContent='·';mismatch=-1;opened=-1}};readout('Turn over two tiles. Match every pair.');
 }else if(genre==='Sequence'){
   const seq=[Math.floor(Math.random()*rules.cells)];let state='show',at=t+.3,index=0,chosen=0,lit=-1;
   const colors=['◆','●','▲','■','✧','✿'];const b=grid(rules.cells,rules.cells===4?2:3,i=>{if(state!=='play')return;
     if(seq[chosen]!==i){finish(false,'That pad was out of order.');return}
     chosen++;
     if(chosen===seq.length){set(chosen*10);if(chosen===rules.goal){finish(true,'Sequence complete.');return} seq.push(Math.floor(Math.random()*rules.cells));chosen=0;index=0;at=t+.6;state='show';readout('Watch the next pattern.')}
   });
   b.forEach((el,i)=>el.textContent=colors[i]);
   frame=()=>{if(state!=='show'||t<at)return;
    if(lit!==-1){b[lit].classList.remove('hot');lit=-1;index++;at=t+.16;return}
    if(index===seq.length){state='play';readout('Your turn: repeat the pattern.');return}
    lit=seq[index];b[lit].classList.add('hot');at=t+rules.flash/1000;
   };readout('Watch the highlighted pads.');
 }else if(genre==='Reaction'){
   let hot=-1,due=0,hits=0,misses=0;
   const b=grid(rules.cells,3,i=>{if(hot<0)return;if(i===hot){hot=-1;hits++;set(hits*10);if(hits===rules.goal){finish(true,'Target reached.');return}due=t}
    else if(rules.decoys&&++misses>=3)finish(false,'Three decoys tapped.');
   });
   frame=()=>{if(t<due)return;const old=hot;do{hot=Math.floor(Math.random()*rules.cells)}while(hot===old);due=t+rules.shift/1000;
    b.forEach((el,i)=>{el.classList.toggle('hot',i===hot);el.textContent=i===hot?(rules.decoys?'⚡':'✹'):(rules.decoys?'◌':'·')});
   };readout(rules.decoys?'Tap ⚡ only. Three decoys end the round.':'Tap the glowing fireflies.');
 }else if(genre==='Puzzle'){
   const n=rules.size;let tiles=Array.from({length:n*n},(_,i)=>(i+1)%(n*n)), blank=n*n-1,lastBlank=-1;
   const neighbors=i=>[i>=n?i-n:-1,i<n*(n-1)?i+n:-1,i%n>0?i-1:-1,i%n<n-1?i+1:-1].filter(x=>x>=0);
   const move=i=>{[tiles[i],tiles[blank]]=[tiles[blank],tiles[i]];blank=i};
   for(let i=0;i<rules.shuffle;i++){const options=neighbors(blank).filter(x=>x!==lastBlank);lastBlank=blank;move(options[Math.floor(Math.random()*options.length)])}
   if(tiles.every((x,i)=>x===(i+1)%(n*n)))move(neighbors(blank)[0]);
   const b=grid(n*n,n,i=>{if(!neighbors(blank).includes(i))return;move(i);draw();const solved=tiles.filter((x,j)=>x===(j+1)%(n*n)).length;set(solved*5);if(solved===tiles.length)finish(true,'Circuit rebuilt.')});
   function draw(){b.forEach((el,i)=>{el.textContent=tiles[i]||'·';el.classList.toggle('done',tiles[i]!==0&&tiles[i]===i+1);el.disabled=i===blank;el.setAttribute('aria-label',tiles[i]?'Tile '+tiles[i]:'Blank')})}
   draw();readout('Tap a tile next to the blank to slide it into place.');
 }else if(genre==='Timing'){
   const [c,g]=canvas();let phase=0,center=.5,delay=0,hits=0;const stop=q('button','Stop signal');stop.className='beam';surface.append(stop);
   stop.onclick=()=>{if(!running||paused||t<delay)return;const zone=Math.max(.09,rules.zone-hits*.013);
     if(Math.abs(phase-center)<=zone/2){hits++;set(hits*10);if(hits===rules.goal){finish(true,'All locks opened.');return}readout('Direct hit. Keep going.')}
     else{readout('Miss. Try the next pass.')}delay=t+.35;
   };
   frame=()=>{phase=1-Math.abs(1-(t*rules.speed)%2);center=rules.moving?.5+Math.sin(t*1.6)*.22:.5;
     const zone=Math.max(.09,rules.zone-hits*.013);
     g.fillStyle='#211634';g.fillRect(0,0,340,410);
     g.strokeStyle='#56496b';for(let i=0;i<10;i++){g.beginPath();g.arc(170,185,20+i*15,0,Math.PI*2);g.stroke()}
     g.fillStyle='#574470';g.fillRect(25,177,290,18);g.fillStyle='#c8ff6a';g.fillRect(25+(center-zone/2)*290,177,zone*290,18);
     g.fillStyle='#fff';g.fillRect(24+phase*290,166,5,40);
   };readout('Use Stop signal when the white line crosses the green zone.');
 }else if(genre==='Catch'){
   const [c,g]=canvas();c.style.touchAction='none';let x=170,due=0,items=[],caught=0,strikes=0,count=0;
   const move=e=>{if(!running||paused)return;const rect=c.getBoundingClientRect();x=Math.min(313,Math.max(27,(e.clientX-rect.left)/rect.width*340))};
   c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);move(e)});c.addEventListener('pointermove',move);
   const keys=e=>{if(running&&!paused&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();x=Math.min(313,Math.max(27,x+(e.key==='ArrowLeft'?-24:24)))}};
   window.addEventListener('keydown',keys);cleanup=()=>window.removeEventListener('keydown',keys);
   frame=dt=>{if(t>=due){due=t+rules.rate;items.push({x:30+Math.random()*280,y:-14,thorn:rules.hazard&&count++%4===3})}
    for(const item of items)item.y+=dt*(135+caught*3);
    items=items.filter(item=>{if(item.y>=362&&item.y<392&&Math.abs(item.x-x)<32){if(item.thorn){strikes++;if(strikes>=3)finish(false,'Three thorns hit the basket.')}else{caught++;set(caught*10);if(caught===rules.goal)finish(true,'Collection complete.')}return false}return item.y<420});
    g.fillStyle=rules.theme==='forest'?'#163b34':'#28193f';g.fillRect(0,0,340,410);
    for(let i=0;i<55;i++){g.fillStyle='#e6caff66';g.fillRect(i*47%340,i*79%410,2,2)}
    g.fillStyle='#c8ff6a';g.fillRect(x-28,375,56,8);g.fillRect(x-23,383,46,12);
    for(const item of items){g.fillStyle=item.thorn?'#ff738f':'#ffe795';g.beginPath();g.arc(item.x,item.y,item.thorn?10:7,0,Math.PI*2);g.fill();}
   };readout(rules.hazard?'Drag the basket. Catch moonfruit; avoid pink thorns.':'Drag the basket or use arrow keys. Catch falling comets.');
 }
 raf=requestAnimationFrame(loop);
 }
 let cleanup=()=>{};
 return {start,pause(){if(!running)return false;paused=!paused;cancelAnimationFrame(raf);if(!paused){last=null;raf=requestAnimationFrame(loop)}return paused},destroy(){running=false;cancelAnimationFrame(raf);cleanup();surface.replaceChildren()}};
}
globalThis.ArcadeGames={create};
})();
