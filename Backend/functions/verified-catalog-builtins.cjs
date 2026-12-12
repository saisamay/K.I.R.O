'use strict';
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {sourceHash}=require('./verified-starter-service.cjs');
const {createPuzzlePair}=require('./verified-puzzle-pair.cjs');
const {createSnakeVerifier}=require('./verified-snake.cjs');
const {createMatchThreeRewardVerifier}=require('./verified-match-three.cjs');
const {createColorFlowRewardVerifier}=require('./verified-color-flow.cjs');
const {createConnectFourSessionVerifier}=require('./verified-connect-four-session.cjs');
const {createTicTacToeVerifier}=require('./verified-tic-tac-toe.cjs');
const {createMultiplicationVerifier}=require('./verified-multiplication.cjs');
const {createBlockPuzzleRewardVerifier}=require('./verified-block-puzzle.cjs');
const {createTowerStackVerifier}=require('./verified-tower-stack.cjs');
const {createChessRewardVerifier}=require('./verified-chess.cjs');
const {createHiddenObjectsRewardVerifier}=require('./verified-hidden-objects.cjs');
const {createBubbleShooterRewardVerifier}=require('./verified-bubble-shooter.cjs');
const {createWordConnectVerifier}=require('./verified-word-connect.cjs');

const manifest=Object.freeze({
 'hidden-objects':{file:'engine.js',verifierId:'hidden-objects-v1',sourceHash:'d553dcaa133c3e0999c9a6f5495d52e2a35bf3a2be5f89d53e06a1e5a87ade85'},
 'bubble-shooter':{file:'rules.js',verifierId:'bubble-shooter-v1',sourceHash:'3f470a7c1176ca8993387cd6983f53d428db79a10ec574a854eeac4e295f8212'},
 chess:{file:'rules.js',verifierId:'chess-solo-v1',sourceHash:'83fea0787d4638102a55a26921dd0bb3d26d1f07297fc4d87237ddc6f1a186cc'},
 'block-puzzle':{file:'rules.js',verifierId:'block-puzzle-v1',sourceHash:'25b4b26ca88101b66aed389ac5b35a6722d7072b78850edffc5ca4d804ace13c'},
 'tower-stack':{file:'engine.js',verifierId:'tower-stack-v1',sourceHash:'554538841054d20342c82b57912ec9a5ea0e097edede8a0dcd9fda862b0c7ede'},
 'multiplication-master':{file:'rules.js',verifierId:'multiplication-master-v1',sourceHash:'e6d5b85b0973a59675a09148bb9daa25a49b4df3de9b02b13f58687dc71168cd'},
 'tic-tac-toe':{file:'rules.js',verifierId:'tic-tac-toe-v1',sourceHash:'e7fc1616db20441ff2be7c06cdc21d38256bede8c46692e86e223d293dd00a5f'},
 'connect-four':{file:'rules.js',verifierId:'connect-four-seeded-v1',sourceHash:'ec0aa751885bd465fb282e1163a42aa82b8c8be8e9a2879c007f3fbead2d31fa'},
 'color-flow':{file:'rules.js',verifierId:'color-flow-v1',sourceHash:'5f1cd0b0eef920e787e029fef0b4a9cd47e5408a9932e8f943194ba180c459ac'},
 'match-three':{file:'rules.js',verifierId:'match-three-v1',sourceHash:'f724729d69edf19d5fc4671232aa1c3f2b118249f69ebe83cb326c18ee897c32'},
 snake:{file:'engine.js',verifierId:'snake-arcade-v1',sourceHash:'eddbf067ae0fef0698e5699fb207cac0a939e7741689bd1126022f3ad6e3a9bc'},
 'word-connect':{file:'rules.js',verifierId:'word-connect-v1',sourceHash:'d7b756d811b0db1c34d6b2b023ff2e0b37facc1982017180d0b371710fec7a89'}
});
function createVerifiedBuiltins(db,{clock=Date.now,root=resolve(__dirname,'../../Games/assets/engines')}={}){
 const entries=createPuzzlePair(db,{clock,root});
 for(const [id,m] of Object.entries(manifest)){
  const file=resolve(root,id,m.file);
  let bytes;
  try{bytes=readFileSync(file);}catch(e){if(e.code==='ENOENT')continue;throw e;}
  if(sourceHash(bytes)!==m.sourceHash)continue;
  let adapter;
  if(id==='snake'){
   const impl=createSnakeVerifier(db,{clock});
   adapter={issue:async uid=>{const round=await impl.issue(uid,'normal');return {...round,maxTurns:Math.min(1000,round.maxTurns)};},
    verify:(uid,s,actions)=>impl.verify(uid,s,{ticks:actions[0],turns:actions.slice(1)})};
  }else if(id==='chess'){
   adapter=createChessRewardVerifier(db,{clock});
  }else if(id==='connect-four'){
   const impl=createConnectFourSessionVerifier(db,{clock,enforceCatalog:true});
   adapter={issue:uid=>impl.issue(uid),verify:(uid,s,actions)=>impl.verify(uid,s,{columns:actions})};
  }else{
   const make={'color-flow':createColorFlowRewardVerifier,'match-three':createMatchThreeRewardVerifier,
    'word-connect':createWordConnectVerifier,'tic-tac-toe':createTicTacToeVerifier,'multiplication-master':createMultiplicationVerifier,'block-puzzle':createBlockPuzzleRewardVerifier,'tower-stack':createTowerStackVerifier,'hidden-objects':createHiddenObjectsRewardVerifier,'bubble-shooter':createBubbleShooterRewardVerifier}[id];
   adapter=make(db,require(file),{clock});
  }
  if(id==='tower-stack'){const issue=adapter.issue;adapter={...adapter,issue:async uid=>({level:1,...await issue(uid)})};}
  entries[id]={adapter,sourceHash:m.sourceHash,verifierId:m.verifierId};
 }
 return entries;
}
module.exports={createVerifiedBuiltins,manifest};
