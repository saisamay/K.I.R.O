'use strict';
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {resolve}=require('node:path');
const {create2048RewardVerifier}=require('./verified-2048.cjs');
const {createWaterSortRewardVerifier}=require('./verified-water-sort.cjs');

const reviewed=Object.freeze({
 '2048':Object.freeze({verifierId:'2048-classic-v1',sourceHash:'72f53c7d41ef000b1e3392679165e906e62890ae1658575b9a74fa9a7711a26d',make:create2048RewardVerifier}),
 'water-sort':Object.freeze({verifierId:'water-sort-v1',sourceHash:'7e7495f1fbe0bd230897ee9794785dca51381521ec01b1ef0125e283a3542688',make:createWaterSortRewardVerifier})
});

function createPuzzlePair(db,{clock=Date.now,root=resolve(__dirname,'../../Games/assets/engines')}={}){
 const entries={};
 for(const [gameId,definition] of Object.entries(reviewed)){
  const file=resolve(root,gameId,'rules.js');
  let bytes;
  try{bytes=readFileSync(file);}catch(e){if(e.code==='ENOENT')continue;throw e;}
  if(createHash('sha256').update(bytes).digest('hex')!==definition.sourceHash)continue;
  const rules=require(file),impl=definition.make(db,rules,{clock});
  const adapter={
   async issue(uid){
    const round=await impl.issue(uid);
    if(gameId!=='2048')return round;
    // Keep evidence inside the common API body cap, including JSON overhead.
    return {...round,maxActions:Math.min(1500,round.maxActions)};
   },
   verify(uid,sessionId,actions){return impl.verify(uid,sessionId,actions);}
  };
  entries[gameId]={adapter,sourceHash:definition.sourceHash,verifierId:definition.verifierId};
 }
 return entries;
}

module.exports={createPuzzlePair,reviewed};
