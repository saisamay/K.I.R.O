'use strict';
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {mappings,migrateReviewedCreatorGames}=require('../Backend/functions/reviewed-creator-replacement.cjs');
function argumentsFor(args){
 let target=[],row={},apply=false,project='';
 const keys={'game-id':'gameId','expected-owner':'expectedOwner','expected-version':'expectedVersion',edition:'edition'};
 for(let i=0;i<args.length;i++){
  if(args[i]==='--emulator-apply'){if(apply)throw Error('Repeated apply switch');apply=true;continue;}
  const m=/^--([a-z-]+)(?:=(.+))?$/.exec(args[i]);
  if(!m||(!Object.hasOwn(keys,m[1])&&m[1]!=='project'))throw Error('Unexpected migration argument');
  const value=m[2]??args[++i];
  if(!value||value.startsWith('--'))throw Error('Missing migration argument value');
  if(m[1]==='project'){if(project)throw Error('Repeated project');project=value;continue;}
  if(m[1]==='game-id'&&Object.hasOwn(row,'gameId')){target.push(row);row={};}
  const key=keys[m[1]];
  if(Object.hasOwn(row,key))throw Error('Repeated migration target value');
  row[key]=value;
 }
 if(Object.keys(row).length)target.push(row);
 if(!target.length||target.length>2||target.some(x=>Object.keys(x).length!==4))throw Error('Provide a complete set of game flags for one or two entries');
 return {target,apply,project};
}
async function main(){
 const {target,apply,project}=argumentsFor(process.argv.slice(2));
 if(!/^127\.0\.0\.1:\d{1,5}$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')||!/^demo-[a-z0-9-]{1,21}$/.test(project))throw Error('This executable only runs against a loopback Firestore demo emulator. It cannot write to a deployed database.');
 const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 const db=getFirestore(initializeApp({projectId:project}));
 const result=await migrateReviewedCreatorGames(db,target,{apply,loadReviewedAsset:(edition,file)=>({
  html:readFileSync(resolve(__dirname,'../AI-Game-Builder/assets/templates',file)),
  cover:readFileSync(resolve(__dirname,'../Games/assets/covers',mappings[edition].coverId+'.webp'))
 })});
 console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={argumentsFor};
