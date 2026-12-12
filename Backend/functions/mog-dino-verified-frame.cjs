'use strict';
const {createHash}=require('node:crypto');
const {TEMPLATE,createDinoCreatorTemplate}=require('./mog-dino-template.cjs');
const {validateNewPublicationSource}=require('./mog-provider.cjs');

const FRAME_VERSION='creator-dino-frame-v1';
const CSP_SCRIPT='sha256-kZrmjmYYfm08oUfFhs0epuOjq90bCYYqF/3CL2h7Hpg=';
const sha=(x,encoding='hex')=>createHash('sha256').update(x).digest(encoding);
function replace(value,old,next){
 const pos=value.indexOf(old);
 if(pos<0||value.indexOf(old,pos+old.length)>=0)throw Error('Creator Dino template shape changed');
 return value.slice(0,pos)+next+value.slice(pos+old.length);
}
const inline=text=>[...text.matchAll(/<script>([\s\S]*?)<\/script>/g)];
function scriptCsp(html){
 const scripts=inline(html);
 if(scripts.length!==1)throw Error('Expected one creator Dino runtime');
 return 'sha256-'+sha(scripts[0][1],'base64');
}
const bridge=`
const viewData=by('creator-runtime-data').dataset;
const creatorArt={background:viewData.sky,pixels:viewData.pixels.split(','),inks:viewData.inks.split(',')};
const scopedParent=(()=>{try{const u=new URL(document.baseURI);return /^https?:$/.test(u.protocol)?u.origin:null}catch{return null}})();
const idPattern=/^[A-Za-z0-9_-]{1,128}$/,digestPattern=/^[a-f0-9]{64}$/;
let configuredRound=null,activeProof=null,submitted=false;
window.addEventListener('message',event=>{
 if(!scopedParent||event.origin!==scopedParent||event.source!==parent||parent===window)return;
 const packet=event.data;
 if(packet?.type==='kiro:verified-run-result'&&submitted){
  if(typeof packet.error==='string')say('The verified result was not confirmed.');
  else if(Number.isSafeInteger(packet.result?.points)&&packet.result.points>=0)say('The verified result was confirmed.');
  return;
 }
 const q=packet?.challenge;
 if(packet?.type!=='kiro:verified-run-config'||creatorRun||running||configuredRound||!q||
    q.gameId!==viewData.game||q.versionId!==viewData.version||q.bindingHash!==viewData.binding||
    q.verifierId!=='dino-fixed-v1'||q.tickRate!==fixedDino.HZ||q.maxTicks!==fixedDino.MAX_TICKS||
    !idPattern.test(q.sessionId||'')||!digestPattern.test(q.sourceHash||'')||q.sourceHash!==packet.approvedSourceHash||
    !Number.isSafeInteger(q.seed)||q.seed<0||q.seed>0xffffffff||
    !Number.isSafeInteger(q.expiresAt)||q.expiresAt<=Date.now())return;
 configuredRound={seed:q.seed,expiresAt:q.expiresAt};
 buttons.action.textContent='Start verified run';say('Verified round ready. Press Start to play.');
});
`;

function createVerifiedDinoCreatorFrame({practice=createDinoCreatorTemplate()}={}){
 function build(identity,declaration){
  const base=practice.build(identity,declaration);
  const {registration}=base,{background,palette,sprite}=registration.spec.art;
  // All dynamic values are from the narrow manifest, not script strings. Keep
  // metadata outside the script so every compiled document uses one CSP hash.
  const dataset='<meta id="creator-runtime-data" data-game="'+registration.gameId+'" data-version="'+registration.versionId+
   '" data-binding="'+registration.bindingHash+'" data-sky="'+background+'" data-pixels="'+sprite.join(',')+
   '" data-inks="'+palette.join(',')+'">';
  let html=replace(base.artifact.html,'</head>',dataset+'</head>');
  html=replace(html,'[[0,'+JSON.stringify(background)+']','[[0,creatorArt.background]');
  html=replace(html,'const pixels='+JSON.stringify(sprite)+',inks='+JSON.stringify(palette)+';',
   'const pixels=creatorArt.pixels,inks=creatorArt.inks;');
  html=replace(html,'let creatorRun=null,queuedJump=false,accumulator=0;',
   'let creatorRun=null,queuedJump=false,accumulator=0;'+bridge);
  html=replace(html,'const jump=queuedJump&&creatorRun.snapshot().p===0;queuedJump=false;\n   const state=creatorRun.step(jump);',
   'const jump=queuedJump&&creatorRun.snapshot().p===0&&(!activeProof||activeProof.length<120);queuedJump=false;\n   const state=creatorRun.step(jump);if(jump&&activeProof)activeProof.push(state.tick);');
  html=replace(html,"say('Practice result only. No verified points or coins.');",`if(activeProof){
   submitted=true;buttons.action.disabled=true;say('Waiting for verified replay.');
   parent.postMessage({type:'kiro:verified-run-finish',proof:{endTick:result.tick,jumps:activeProof}},scopedParent);
 }else say('Practice result only. No verified points or coins.');`);
  html=replace(html,'creatorRun=fixedDino.createDinoSimulation('+TEMPLATE.previewSeed+');',
   'const challenge=configuredRound&&configuredRound.expiresAt>Date.now()?configuredRound:null;\n configuredRound=null;activeProof=challenge?[]:null;creatorRun=fixedDino.createDinoSimulation(challenge?challenge.seed:'+TEMPLATE.previewSeed+');');
  const csp=scriptCsp(html);
  if(csp!==CSP_SCRIPT)throw Error('Creator Dino inline script changed: '+csp);
  const document=validateNewPublicationSource(html);
  return Object.freeze({...base,frameVersion:FRAME_VERSION,scriptCsp:csp,artifact:Object.freeze({
   mediaType:'text/html; charset=utf-8',html:document,sourceHash:sha(document),byteLength:Buffer.byteLength(document)
  })});
 }
 return Object.freeze({build});
}
module.exports={FRAME_VERSION,CSP_SCRIPT,scriptCsp,createVerifiedDinoCreatorFrame};
