(function(root,factory){
 'use strict';
 const visuals=factory();
 if(typeof module==='object'&&module.exports)module.exports=visuals;
 else root.KiroStarterVisuals=visuals;
})(globalThis,function(){
 'use strict';

 // Fixed presentation only. These exact source pins are deliberately unchanged
 // from the reviewed starter releases and are not computed from caller assets.
 const releases=Object.freeze({
  'dino-run-starter':'b91b061bd1f3588126b1897b977640ca89b346f9eceae512ca3329a6dd4da1f1',
  'canopy-climb':'b31149c9926790ed2af2fb41d438e4ec194c30563bcb84e2b8c6fabb27a23ba0'
 });

 const dinoStyle=`
 :root{background:#050712;color:#f3f5fc}
 body{background:radial-gradient(ellipse at 72% 1%,#2b1b55 0%,#100e26 38%,#060917 72%);padding-inline:max(8px,env(safe-area-inset-left)) max(8px,env(safe-area-inset-right))}
 main{width:min(100%,900px);gap:clamp(5px,1.2vh,12px)}
 header{gap:8px;padding:5px clamp(6px,2vw,14px);border:1px solid #7773aa68;border-radius:13px;background:linear-gradient(120deg,#292355d9,#141735d9);box-shadow:inset 0 1px #d0c4ff46,0 3px 9px #05071270}
 header>div:first-child{min-width:0}.kicker{color:#9cefff;letter-spacing:.12em;font-size:clamp(8px,2.2vw,11px);margin-bottom:2px}
 h1{color:#fbfaff;font-weight:850;letter-spacing:-.04em;font-size:clamp(18px,4.6vw,32px)}
 .score div{border-color:#9b95db6a;border-radius:10px;background:#090e25c9;box-shadow:inset 0 -2px #04051887}
 .score small{color:#d0cfff;font-size:clamp(7px,1.65vw,10px)}.score output{color:#fff;text-shadow:0 0 10px #78e4ff5e}
 .board{border:1px solid #a3affeac;border-radius:clamp(10px,3vw,20px);background:#111439;box-shadow:0 0 0 2px #3c2d6476,0 9px 24px #030510a6;isolation:isolate}
 canvas{filter:saturate(1.34) hue-rotate(12deg) contrast(1.055)}
 .kiro-dino-trim{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;color:#c4f9ff;opacity:.66}
 .board::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;border-radius:inherit;box-shadow:inset 0 0 0 3px #060b2190,inset 0 0 24px #11093862;background:linear-gradient(128deg,#d5bbff23,transparent 24%,transparent 77%,#69c2ff17)}
 .panel{z-index:2;background:linear-gradient(#1011330a,#0b0d27b9)}
 .panel b{color:#fcfaff;font-size:clamp(24px,6.8vw,48px);text-shadow:0 2px 1px #11122c,0 0 22px #654bf2}
 .panel span{color:#e8f2ff;background:#151730dc;border:1px solid #c2bdff60;border-radius:9px;padding:4px 8px;line-height:1.22}
 footer{gap:6px}
 button{background:linear-gradient(#303557,#1c2543);border-color:#817ec0;color:#f2f1ff;box-shadow:inset 0 1px #aaa8ef65}
 button:first-of-type{background:linear-gradient(176deg,#c5f9ff,#6ed4f3 62%,#63b6eb);border-color:#ccfaff;color:#0d2335;box-shadow:inset 0 1px #efffff,0 3px 0 #275d95}
 button:active{box-shadow:inset 0 1px #aaa8ef42}
 #status{color:#d7d9f4}
 @media(max-height:435px){header{padding-block:3px}.score div{padding:3px 6px}.panel{padding:4px}.panel span{font-size:11px}}
 `;
 const dinoTrim='<svg class="kiro-dino-trim" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M20 120V22h120M860 22h120v98M20 880v98h120m720 0h120v-98" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/><path d="M70 41h100m-90 14h60m650-14h105m-74 14h44M80 959h90m670 0h72M38 130v95m0 575v69m924-740v95m0 575v69" stroke="#c7a8ff" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/></svg>';

 // Palette from Figma 21:712: ink panel, alternating deep teal squares, and
 // blue/coral opposing pieces. Gameplay coordinates and SVG groups remain intact.
 const canopyStyle=`
 :root{background:#081117;color:#f2f8fa;--mist:#c7dbe0;--gold:#ffd197}
 body{background:radial-gradient(ellipse at 50% 2%,#1a4554 0%,#142834 31%,#081117 77%);min-height:100svh}
 main{width:min(100%,565px);gap:8px;padding:8px clamp(7px,3vw,15px)}
 header{gap:6px;padding:5px clamp(5px,2vw,10px);background:#111c25;border:1px solid #3c6470;border-radius:12px;box-shadow:0 4px 10px #0710178c}
 .kicker{color:#a5dbe3;letter-spacing:.1em;font-size:clamp(8px,2.6vw,11px)}
 h1{font-size:clamp(18px,4.45vw,30px);color:#f5fbff;text-shadow:none}
 .mode{gap:4px}
 button{min-height:44px;background:linear-gradient(#263b49,#172a35);border-color:#60828d;border-radius:10px;color:#f5fbff;box-shadow:inset 0 1px #b0dae545}
 button[aria-pressed=true]{background:linear-gradient(#c3f1ff,#78c9e9);border-color:#c2f2ff;color:#103141}
 figure{position:relative;border:1px solid #547987;border-radius:13px;padding:3px;background:linear-gradient(160deg,#273f4d,#111c25 38%,#111821);box-shadow:inset 0 1px #adc4d057,0 8px 17px #040e16ab}
 .board{border-radius:10px;filter:none;overflow:hidden;max-height:min(58svh,510px)}
 .board>rect:first-of-type{fill:#101820;stroke:#568b9c;stroke-opacity:.7}
 .board>circle{fill:#c5e6ec;opacity:.55}.board>path{opacity:.20}
 .board #tiles .tile{stroke:#0d2734;stroke-width:2.05}
 .board #tiles .tile[fill="url(#moss)"]{fill:#2a5262}
 .board #tiles .tile[fill="url(#fern)"]{fill:#203c4b}
 .board #tiles g[data-square="1"] .tile{fill:#176088}
 .board #tiles g[data-square="100"] .tile{fill:#8e6426}
 .board .number{fill:#f2faff;stroke:#102c3d;stroke-width:2.4;font-size:18px}
 .board .number.goal{fill:#ffeab0}
 .board [data-token="1"] circle{fill:#1459d4;stroke:#e3f0ff}
 .board [data-token="2"] circle{fill:#ff6978;stroke:#fff1f4}
 .board [data-token] text{fill:#071826;stroke:#eef9ff;stroke-width:.55;paint-order:stroke}
 .players div{background:#111f2c;border-color:#426779;padding-block:5px}
 .players div[data-active=true]{border-color:#b9e9ff;background:#1c4158}
 .players dt{color:#cde6ee}.players dd{color:#fbfdff}
 .dot{background:#1459d4}.p2 .dot{background:#ff6978}
 .roll{background:linear-gradient(#ffedb0,#ffbf69);border-color:#ffe8a5;color:#241d12;box-shadow:inset 0 1px #fff5c9,0 3px 0 #785229}
 #status{color:#e3f2fa;font-size:.78rem}
 .legend{color:#d4e7eb}.legend strong{color:#b4fac5}
 @media(max-height:640px) and (orientation:portrait){main{gap:5px;padding-block:5px}.board{max-height:47svh}.legend{font-size:.65rem}.players{gap:5px}.controls{gap:5px}}
 @media(max-height:520px) and (orientation:portrait){.board{max-height:42svh}.players div{padding-block:4px}.mode button{padding-inline:5px}}
 @media(orientation:landscape) and (max-height:620px){main{width:min(100%,860px);row-gap:5px;column-gap:12px;padding-block:5px}.board{max-height:100%;height:100%;width:100%}figure{min-height:0}.controls{gap:6px}}
 `;

 function one(html,marker,replacement){
  const i=html.indexOf(marker);
  if(i<0||html.indexOf(marker,i+marker.length)>=0)throw Error('Starter visual anchor changed');
  return html.slice(0,i)+replacement+html.slice(i+marker.length);
 }
 async function decorate(id,raw){
  if(!Object.hasOwn(releases,id)||typeof raw!=='string'||raw.length>120000)throw Error('Starter visuals are unavailable');
  const bytes=new TextEncoder().encode(raw);
  if(bytes.length>120000)throw Error('Starter visuals are unavailable');
  const sha=[...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(sha!==releases[id])throw Error('This starter release does not match its approved visual source');
  // Verified host computes its authoritative source hash on raw before calling
  // here. Inline JS, fixed gameplay, existing viewbox and source files stay intact.
  const type=id==='dino-run-starter'?'dino':'canopy';
  let html=one(raw,'</head>','<style data-kiro-starter-visual="'+type+'">'+(type==='dino'?dinoStyle:canopyStyle)+'</style></head>');
  if(type==='dino'){
   html=one(html,'<p class="kicker">NEON DISTRICT</p>','<p class="kicker">NIGHT CIRCUIT · KIRO ORIGINAL</p>');
   html=one(html,'<b id="banner">Run after dark</b>','<b id="banner">Run the night circuit</b>');
   html=one(html,'</canvas><div class="panel"','</canvas>'+dinoTrim+'<div class="panel"');
  }else html=one(html,'<div class="kicker">Forest expedition</div>','<div class="kicker">CANOPY EXPEDITION · KIRO ORIGINAL</div>');
  return html;
 }
 return Object.freeze({decorate});
});
