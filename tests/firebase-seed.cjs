'use strict';
// Local emulator fixtures only. Refuses to run without an explicit emulator host.
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^(?:127[.]0[.]0[.]1|localhost):8081$/.test(host||''))throw Error('Refusing to seed without the local Firestore emulator');
const project=process.env.GCLOUD_PROJECT||'demo-kiro';
if(project!=='demo-kiro')throw Error('Refusing to seed a non-demo project');
const path=require('node:path');
const requireFn=require('node:module').createRequire(path.resolve(__dirname,'../Backend/functions/package.json'));
const {initializeApp}=requireFn('firebase-admin/app');
const {getFirestore}=requireFn('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project}));
const seed=require('../Backend/database/catalog.seed.json');
const rewardGames={
 'multiplication-master':{categoryId:'puzzle',title:'Multiplication Master',genre:'Puzzle',icon:'×',color:'#3f4f9e'},
 slide:{categoryId:'puzzle',title:'Prism Slide',genre:'Puzzle',icon:'▦',color:'#3f4f9e'}
};
async function ensure(path,row){
 const ref=db.doc(path);
 if(!(await ref.get()).exists)await ref.set(row);
}
(async()=>{
 const published=Date.now();
 for(const [index,game] of seed.games.entries())await ensure('publishedGames/'+game.id,{owner:'local-test',creatorName:'Local fixture',published:published-index,config:game.config});
 for(const [id,meta] of Object.entries(rewardGames))await ensure('games/'+id,{ownerUid:'local-test-owner',...meta,description:'Local fixture',thumbnailUrl:null,isMultiplayer:false,maxPlayers:1,allowRemix:true,status:'approved',playCount:0,activeVersionId:'1',createdAt:published,publishedAt:published,source:'builtin'});
 await ensure('users/local-test-owner',{
  uid:'local-test-owner',username:'kiro_fixture',name:'Kiro Fixture',onboardingComplete:true,accountStatus:'active'
 });
 await ensure('games/multiplication-master/versions/1',{
  gameId:'multiplication-master',versionNumber:1,authorUid:'local-test-owner',
  runtimeEntry:'bundled-v2:multiplication-master',config:{engine:'v2',gameId:'multiplication-master'}
 });
 console.log('Seeded local Firebase emulator fixtures');
})().catch(error=>{console.error(error);process.exitCode=1});
