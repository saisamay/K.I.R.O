'use strict';

const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {createMogVerifiedResolver}=require('./mog-verified-manifest.cjs');
const {validateNewPublicationSource}=require('./mog-provider.cjs');

const TEMPLATE=Object.freeze({
 id:'dino-fixed-creator-v1',rulesetId:'dino-run-starter',rulesetVersion:'v1',verifierId:'dino-fixed-v1',
 templateHash:'b91b061bd1f3588126b1897b977640ca89b346f9eceae512ca3329a6dd4da1f1',
 runtimeHash:'beb1b544159181d1b4a607cd8d6a7fc5f3c1ee82e94dee81499332ff24bf1dcc',
 levelPresets:Object.freeze(['district']),previewSeed:0x6d0b1a22
});
// This guided prompt accepts only presentation changes. Every result uses the
// same reviewed simulation and reward rules as the catalog runner.
const SPRITES=Object.freeze({
 neon:['..0000..','.000001.','.000000.','..0000..','..000...','..00000.','..0..0..','.00..00.'],
 forest:['...000..','..00010.','0100000.','..0000..','.0000...','0000000.','..0.0...','.00.00..'],
 sunset:['...000..','..00010.','..00000.','...000..','110000..','.000000.','..0..0..','..00.00.']
});
const THEMES=Object.freeze({
 neon:{title:'Neon Dash',level:'Neon District',inks:['#101632','#45ffe2','#ffdb64']},
 forest:{title:'Forest Dash',level:'Forest Trail',inks:['#081e1e','#8ae58f','#ffc672']},
 sunset:{title:'Sunset Dash',level:'Sunset Circuit',inks:['#31153c','#ff9b74','#ffe0a1']}
});
function guidedDinoDeclaration(prompt){
 const m=typeof prompt==='string'&&prompt.trim().match(/^(?:make|create|build) (?:me )?(?:a |an )?(neon|forest|sunset) (?:dino |dinosaur )?(?:runner|run)(?: (?:called|named) "([\p{L}\p{N}][\p{L}\p{N} .!?&'_-]{0,69})"|[.!])?$/iu);
 if(!m)return null;
 const key=m[1].toLowerCase(),theme=THEMES[key],title=m[2]?.trim()||theme.title;
 return {rulesetId:TEMPLATE.rulesetId,rulesetVersion:TEMPLATE.rulesetVersion,title,
  instructions:'Tap Jump to clear barriers and collect energy orbs.',
  art:{background:theme.inks[0],palette:theme.inks.slice(1),sprite:[...SPRITES[key]]},
  levels:[{presetId:'district',name:theme.level,instructions:'Time each jump as you approach a barrier.'}]};
}
const maxSource=120000;
const hash=x=>createHash('sha256').update(x).digest('hex');
const esc=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function bad(message){
 const error=new Error('Dino creator template: '+message);
 error.code='invalid-creator-dino-template';
 throw error;
}

function replaceOnce(value,anchor,replacement){
 const pos=value.indexOf(anchor);
 if(pos<0||value.indexOf(anchor,pos+anchor.length)>=0)bad('release template anchor changed');
 return value.slice(0,pos)+replacement+value.slice(pos+anchor.length);
}
function fixedBlock(source){
 const a=source.indexOf('// BEGIN FIXED DINO RUNTIME'),z=source.indexOf('// END FIXED DINO RUNTIME');
 if(a<0||z<=a||source.indexOf('// BEGIN FIXED DINO RUNTIME',a+1)>=0||source.indexOf('// END FIXED DINO RUNTIME',z+1)>=0)bad('fixed runtime boundaries changed');
 return source.slice(a,z);
}

const practiceController=`
let creatorRun=null,queuedJump=false,accumulator=0;
function finish(result){
 over=true;running=false;best=Math.max(best,result.score);by('best').textContent=best;
 by('panel').hidden=false;by('banner').textContent='Run complete';by('caption').textContent=result.score+' points · '+result.orbs+' energy orbs';
 buttons.action.textContent='Try again';buttons.hold.disabled=true;say('Practice result only. No verified points or coins.');
}
function frame(now){
 const dt=Math.min(.045,Math.max(0,(now-(stamp||now))/1000));stamp=now;
 if(running&&!paused){
  accumulator+=dt*fixedDino.HZ;
  while(accumulator>=1){
   accumulator--;
   const jump=queuedJump&&creatorRun.snapshot().p===0;queuedJump=false;
   const state=creatorRun.step(jump);
   if(state.finish){finish(state);break;}
  }
  const state=creatorRun.renderSnapshot();
  travel=state.travel/1000000;p=state.p/1000000;orbs=state.orbs;score=state.score;
  spawns=state.props.map(o=>({x:o.x/1000000,kind:o.orb?'orb':'barrier'}));
  by('score').textContent=score;draw();
 }
 requestAnimationFrame(frame);
}
function start(){
 creatorRun=fixedDino.createDinoSimulation(${TEMPLATE.previewSeed});
 queuedJump=false;accumulator=0;travel=0;score=0;orbs=0;spawns=[];p=0;over=false;paused=false;running=true;
 by('score').textContent='0';by('panel').hidden=true;buttons.action.textContent='Jump';buttons.hold.textContent='Pause';buttons.hold.disabled=false;
 say('Jump over the next barrier.');draw();
}
function action(){
 if(!running||over){start();return;}
 if(!paused&&creatorRun.snapshot().p===0){queuedJump=true;say('Jumping.');}
}
`;

const creatorCSS=`
header>div:first-child{min-width:0}
header h1,.kicker{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.panel #caption{display:block;max-height:clamp(37px,24dvh,120px);overflow:auto;overscroll-behavior:contain;pointer-events:auto;overflow-wrap:anywhere}
.panel #banner{font-size:clamp(18px,4.5vw,32px)}
`;

function buildHtml(source,spec){
 const level=spec.levels[0],{background,palette,sprite}=spec.art;
 let html=replaceOnce(source,'<title>Dino Run: Neon District</title>','<title>'+esc(spec.title)+'</title>');
 html=replaceOnce(html,'<p class="kicker">NEON DISTRICT</p><h1>Dino Run</h1>',
  '<p class="kicker">'+esc(level.name)+'</p><h1>'+esc(spec.title)+'</h1>');
 html=replaceOnce(html,'<span id="caption">Jump over barriers and collect energy orbs.</span>',
  '<span id="caption" tabindex="0">'+esc(spec.instructions+' '+level.instructions)+'</span>');
 html=replaceOnce(html,'<b id="banner">Run after dark</b>','<b id="banner">Ready to run</b>');
 html=replaceOnce(html,'</style></head>',creatorCSS+'</style></head>');
 html=replaceOnce(html,"[[0,'#07102c']", '[[0,'+JSON.stringify(background)+']');
 const torso=html.indexOf(' const torso=color('),end=html.indexOf(' c.restore();c.restore();',torso);
 if(torso<0||end<=torso)bad('character visual anchor changed');
 // Only re-render the actor: the simulation and its drawing coordinates stay fixed.
 html=html.slice(0,torso)+` const pixels=${JSON.stringify(sprite)},inks=${JSON.stringify(palette)};
 for(let row=0;row<8;row++)for(let col=0;col<8;col++){
  const ink=pixels[row][col];if(ink!=='.')rect(-24+col*6,-51+row*6+Math.min(0,bob*.18),6,6,inks[Number(ink)]);
 }
`+html.slice(end);
 const control=html.indexOf('// A sandboxed srcdoc'),pause=html.indexOf('function pause(){',control);
 if(control<0||pause<=control)bad('starter controller anchor changed');
 // Remove the shipped starter-specific reward bridge and practice controller.
 // The replacement is a fixed-tick preview with no authority, proof or host bridge.
 html=html.slice(0,control)+practiceController+html.slice(pause);
 if(Buffer.byteLength(html)>maxSource||fixedBlock(html)!==fixedBlock(source))bad('compiled source changed fixed rules or exceeded the source limit');
 return validateNewPublicationSource(html);
}

function loadDinoAsset(dirs){
 for(const dir of dirs){
  try{return readFileSync(resolve(dir,'dino-run.html'));}
  catch(e){if(e.code!=='ENOENT')throw e;}
 }
 bad('reviewed starter file unavailable');
}

function createDinoCreatorTemplate({templateDirs=[
 resolve(__dirname,'../../AI-Game-Builder/assets/templates'),resolve(__dirname,'../public/templates')
],trustedTemplate, trustedRuntime}={}){
 // Test/deployment injection here is server composition only; do not pass request values.
 const source=trustedTemplate??loadDinoAsset(templateDirs);
 const runtime=trustedRuntime??readFileSync(resolve(__dirname,'dino-fixed-runtime.cjs'));
 if(!Buffer.isBuffer(source)||!Buffer.isBuffer(runtime)||hash(source)!==TEMPLATE.templateHash||hash(runtime)!==TEMPLATE.runtimeHash)bad('unapproved release bytes');
 const html=source.toString('utf8');
 if(fixedBlock(html)!==fixedBlock(runtime.toString('utf8')))bad('starter and replay runtime do not match');
 const registrar=createMogVerifiedResolver([{
  rulesetId:TEMPLATE.rulesetId,rulesetVersion:TEMPLATE.rulesetVersion,verifierId:TEMPLATE.verifierId,
  sourceHash:TEMPLATE.templateHash,trustedSource:source,levelPresets:[...TEMPLATE.levelPresets]
 }]);
 function build(identity,declaration){
  const registration=registrar.resolve(identity,declaration),document=buildHtml(html,registration.spec),artifactHash=hash(document);
  return Object.freeze({templateId:TEMPLATE.id,registration,artifact:Object.freeze({
   mediaType:'text/html; charset=utf-8',html:document,sourceHash:artifactHash,byteLength:Buffer.byteLength(document)
  }),verifierRuntimeHash:TEMPLATE.runtimeHash,rewardReady:false});
 }
 return Object.freeze({build});
}
module.exports={TEMPLATE,createDinoCreatorTemplate,guidedDinoDeclaration};
