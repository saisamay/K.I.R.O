'use strict';

// BEGIN FIXED DINO RUNTIME
const HZ=60;
const MAX_TICKS=90*HZ;
const MILLION=1000000;
const DINO_X=220000, HIT_WINDOW=42000;

// Mulberry32 with unsigned integer output; no time, viewport or browser state.
function randomFor(seed){
 let s=seed>>>0;
 return ()=>{
  s=(s+0x6D2B79F5)>>>0;
  let t=s;
  t=Math.imul(t^(t>>>15),t|1);
  t^=t+Math.imul(t^(t>>>7),t|61);
  return (t^(t>>>14))>>>0;
 };
}

// Replay contract: ticks are 1-indexed, jump at tick start if grounded, advance
// travel/physics, then move/check seeded props. Height is millionths of board H,
// prop position millionths of board W. Frames may interpolate, never advance
// the rules. Starter HTML currently uses its own practice-only timing.
function createDinoSimulation(seed){
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Invalid Dino seed');
 const random=randomFor(seed);
 let tick=0,p=0,v=0,travel=0,orbs=0,nextSpawn=84,props=[],finish=null;
 const snapshot=()=>({tick,p,travel,orbs,score:Math.floor(travel/(MILLION*3))+25*orbs,finish});
 function step(jump=false){
  if(finish||typeof jump!=='boolean'||(jump&&(p!==0||v!==0)))throw new RangeError('Invalid Dino tick');
  tick++;
  if(jump)v=16000;
  travel+=Math.floor((110*MILLION+Math.min(125*MILLION,Math.floor(travel*33/1000)))/HZ);
  const pace=Math.floor((290000+Math.min(350000,Math.floor(travel*3/10000)))/HZ);
  if(tick===nextSpawn){
   props.push({x:1120000,orb:random()<1288490189});
   nextSpawn+=67+(random()%36);
  }
  if(p>0||v>0){v-=667;p=Math.max(0,p+v);if(!p)v=0;}
  for(const prop of props){
   prop.x-=pace;
   if(Math.abs(prop.x-DINO_X)>HIT_WINDOW)continue;
   if(prop.orb&&p>70000&&p<310000){prop.x=-MILLION;orbs++;}
   if(!prop.orb&&p<105000){finish='collision';break;}
  }
  props=props.filter(prop=>prop.x>-120000);
  if(!finish&&tick===MAX_TICKS)finish='time-limit';
  return snapshot();
 }
 function renderSnapshot(){return {...snapshot(),props:props.map(({x,orb})=>({x,orb}))};}
 return {step,snapshot,renderSnapshot};
}
// END FIXED DINO RUNTIME

module.exports={HZ,MAX_TICKS,createDinoSimulation};
