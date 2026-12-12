'use strict';

const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {createVerifiedStarterService,sourceHash}=require('./verified-starter-service.cjs');
const {createCanopyRuntime}=require('./canopy-runtime.cjs');
const {createDinoRewardVerifier}=require('./dino-proof.cjs');
const {deny}=require('./request.cjs');
const {createSudokuRewardVerifier}=require('./verified-sudoku.cjs');
const {createCreatorRewardGate}=require('./creator-reward-pilot.cjs');
const {makeProof}=require('./verified-starter-service.cjs');
const {createVerifiedBuiltins}=require('./verified-catalog-builtins.cjs');
const engineRoots=[resolve(__dirname,'../../Games/assets/engines'),resolve(__dirname,'../public/engines')];
const sudokuSourceHash='9feceedfd9d9bdd53f852ba8f387366cb1113649915d5b8e0f2930f2bfa5ba25';

const approved=Object.freeze({
 'dino-run-starter':Object.freeze({file:'dino-run.html',verifierId:'dino-fixed-v1',sourceHash:'b91b061bd1f3588126b1897b977640ca89b346f9eceae512ca3329a6dd4da1f1'}),
 'canopy-climb':Object.freeze({file:'snakes-ladders.html',verifierId:'canopy-v1',sourceHash:'b31149c9926790ed2af2fb41d438e4ec194c30563bcb84e2b8c6fabb27a23ba0'})
});
function reviewedAssets(dirs){
 const result={};
 for(const [id,item] of Object.entries(approved)){
  for(const dir of dirs){
   let body;
   try{body=readFileSync(resolve(dir,item.file));}catch(e){if(e.code==='ENOENT')continue;throw e;}
   if(body.length<=120000&&sourceHash(body)===item.sourceHash)result[id]=item.sourceHash;
   break;
  }
 }
 return result;
}
function createStarterFactory(env=process.env,dirs=[
 resolve(__dirname,'../../AI-Game-Builder/assets/templates'),resolve(__dirname,'../public/templates')
]){
 const local=env.GCLOUD_PROJECT==='demo-kiro'&&/^127\.0\.0\.1:\d+$/.test(env.FIRESTORE_EMULATOR_HOST||'')&&/^127\.0\.0\.1:\d+$/.test(env.FIREBASE_AUTH_EMULATOR_HOST||'');
 const preview=env.VERCEL_ENV==='preview'&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST;
 const allow=new Set(String(env.KIRO_VERIFIED_STARTER_TEST_UIDS||'').split(',').filter(x=>/^[A-Za-z0-9_-]{1,128}$/.test(x)).slice(0,10));
 const pinned=/^[a-f0-9]{40}$/.test(env.KIRO_VERIFIED_PILOT_BUILD_SHA||'')&&env.VERCEL_GIT_COMMIT_SHA===env.KIRO_VERIFIED_PILOT_BUILD_SHA;
 const active=env.KIRO_VERIFIED_STARTERS==='1'&&(local||preview&&pinned&&allow.size>0);
 const assets=active?reviewedAssets(dirs):{};
 const creatorPermitted=createCreatorRewardGate(env);
 // A separate preview opt-in plus the existing exact tester allowlist is
 // required. Setting any of these variables on production cannot activate play.
 const pilot=active&&(local||preview&&env.KIRO_VERIFIED_ALLOW_PREVIEW==='1');
 let sudokuRules=null;
 if(pilot&&env.KIRO_VERIFIED_SUDOKU==='1'){
  for(const root of engineRoots){
   const file=resolve(root,'sudoku/rules.js');
   let body;
   try{body=readFileSync(file);}catch(error){if(error.code==='ENOENT')continue;throw error;}
   if(sourceHash(body)===sudokuSourceHash)sudokuRules=require(file);
   break;
  }
 }
 return (db,economy,{clock=Date.now}={})=>{
  const dino=assets['dino-run-starter']?createDinoRewardVerifier(db,{
   trustedFirstParty:true,gameId:'dino-run-starter',versionId:'v1',verifierId:approved['dino-run-starter'].verifierId,
   sourceHash:approved['dino-run-starter'].sourceHash
  },{clock}):null;
  const canopy=assets['canopy-climb']?createCanopyRuntime(db,economy,{clock}):null;
  const builtins=sudokuRules?{sudoku:{adapter:createSudokuRewardVerifier(db,sudokuRules,{clock}),sourceHash:sudokuSourceHash,verifierId:'sudoku-v1'}}:{};
  if(pilot&&env.KIRO_VERIFIED_BUILTINS==='1'){
   // Unknown/missing bytes cannot become eligible. Pin the engine root once.
   for(const root of engineRoots){
    const pinned=createVerifiedBuiltins(db,{clock,root});
    if(Object.keys(pinned).length){Object.assign(builtins,pinned);break;}
   }
  }
  const service=createVerifiedStarterService({enabled:active&&Boolean(dino||canopy||Object.keys(builtins).length),dino,canopy,economy,assets,builtins,clock});
  const permitted=uid=>active&&(local||allow.has(uid));
  function guard(fn,uid,b){if(!permitted(uid))deny('Verified play is unavailable for this account',404);return fn(uid,b);}
  let creator;
  const isCreator=id=>typeof id==='string'&&/^mog-[a-f0-9]{64}$/.test(id);
  function creatorFor(uid){
   if(!active||!creatorPermitted(uid))deny('Verified play unavailable for this creator game',404);
   if(!creator)creator=require('./mog-dino-verifier-adapter.cjs').createMogDinoVerifierAdapter(db,{enabled:true,clock});
   return creator;
  }
  function pilotReady(){
   if(!(preview&&pinned&&env.KIRO_VERIFIED_ALLOW_PREVIEW==='1'))return null;
   if(!active||!dino||!canopy||Object.keys(builtins).length!==15||env.KIRO_CREATOR_REWARDS!=='1'||env.MOG_PUBLICATION_ENABLED!=='1')return false;
   try{
    if(!creator)creator=require('./mog-dino-verifier-adapter.cjs').createMogDinoVerifierAdapter(db,{enabled:true,clock});
    return typeof creator.issue==='function'&&typeof creator.verify==='function';
   }catch{return false;}
  }
  return {
   pilotReady,
   status:uid=>permitted(uid)?{...service.status(),verifiedCreator:creatorPermitted(uid)}:{games:[],pointsPerCoin:500,carryAcrossRounds:true,verifiedCreator:false},
   start:async(uid,b)=>isCreator(b.gameId)?{challenge:await creatorFor(uid).issue(uid,b.gameId)}:guard(service.start,uid,b),
   input:(uid,b)=>guard(service.input,uid,b),
   finish:async(uid,b)=>{
    if(!isCreator(b.gameId))return guard(service.finish,uid,b);
    await creatorFor(uid).verify(uid,b.gameId,b.sessionId,makeProof(b.proof));
    return {result:await economy.settleVerifiedPoints(uid,b.sessionId)};
   },
   claimBank:(uid,b)=>guard(service.claimBank,uid,b)
  };
 };
}
module.exports={createStarterFactory,reviewedAssets,approved};
