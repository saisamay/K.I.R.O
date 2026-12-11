'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
const game={id:'sudoku',ownerUid:'owner',creatorUsername:'kiro',creatorName:'Kiro',title:'Sudoku',description:'Puzzle',categoryId:'puzzle',genre:'Puzzle',icon:'S',color:'#3f4f9e',thumbnailUrl:null,source:'builtin',publishedAt:1,playCount:0,activeVersionId:'1',runtimeEntry:'bundled-v2:sudoku'};
test('persist only supported display records, expire bounded content and clear it on account switch',()=>{
 const storage={};
 for(const [name,fn] of Object.entries({setItem:(k,v)=>storage[k]=v,getItem:k=>storage[k]??null,removeItem:k=>delete storage[k]})){
  Object.defineProperty(storage,name,{value:fn});
 }
 let time=10000;
 function boot(){
  const ctx={window:{},localStorage:storage,Date:{now:()=>time}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/content-cache.js'),'utf8'),ctx);
  return ctx.window.KiroContentCache;
 }
 let cache=boot();cache.open('A');cache.put('catalog',{games:[game],nextCursor:null});cache.put('permissions',true);
 cache=boot();cache.open('A');assert.equal(cache.get('catalog').value.games[0].id,'sudoku');assert.equal(cache.get('permissions'),null);
 time+=86400001;assert.equal(cache.get('catalog'),null);
 cache.put('home',{saved:{items:['one']},published:[]});cache.drop('home');assert.equal(cache.get('home'),null);
 cache.put('catalog',{games:[{...game,title:'x'.repeat(160001)}],nextCursor:null});assert.equal(cache.get('catalog'),null);
 cache.put('profile',{avatar:'AA'});cache.open('B');assert.equal(cache.get('profile'),null);
 assert.ok(!Object.keys(storage).some(key=>key.endsWith(':A')));
 cache.put('profile',{avatar:'BB'});cache.clear();assert.equal(Object.keys(storage).length,0);
});

test('oversize catalogue cannot crowd out profile, malformed entries and failed storage stay isolated',()=>{
 const recordKey='kiro:content:1:A',events=[];
 const storage={'kiro:debug:startup':'1'};
 let quota=false,blocked=false;
 Object.defineProperties(storage,{
  getItem:{value:key=>{if(blocked)throw Error();return storage[key]}},
  setItem:{value:(key,value)=>{
   if(quota)throw Object.assign(Error(),{name:'QuotaExceededError'});
   storage[key]=value;
  }},
  removeItem:{value:key=>delete storage[key]}
 });
 const ctx={window:{},localStorage:storage,performance,console:{debug:(_,kind,event)=>events.push(event)}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/content-cache.js'),'utf8'),ctx);
 const cache=ctx.window.KiroContentCache;
 cache.open('A');
 cache.put('catalog',{games:[{...game,title:'x'.repeat(149970)}],nextCursor:null});
 cache.put('profile',{avatar:'x'.repeat(12000)});
 cache.open('A');
 assert.equal(cache.get('profile').value.avatar.length,12000);
 assert.equal(cache.get('catalog'),null);
 cache.put('profile',{avatar:'safe',coins:500,admin:true,token:'forbidden'});
 assert.doesNotMatch(storage[recordKey],/coins|admin|forbidden/);
 storage[recordKey]='{';
 cache.open('A');assert.equal(cache.get('profile'),null);
 storage[recordKey]=JSON.stringify({home:{value:{published:[null],saved:{items:[]}},time:Date.now()}});
 cache.open('A');assert.equal(cache.get('home'),null);
 quota=true;cache.put('profile',{avatar:'test'});assert.equal(cache.get('profile'),null);
 blocked=true;cache.open('B');assert.equal(cache.get('home'),null);
 for(const reason of ['oversize','malformed','quota','read-failed'])assert.ok(events.includes(reason),reason);
});


test('malformed nested projections do not poison unrelated cached content',()=>{
 const storage={};
 Object.defineProperties(storage,{
  getItem:{value:key=>storage[key]??null},setItem:{value:(key,value)=>{storage[key]=value}},removeItem:{value:key=>delete storage[key]}
 });
 const ctx={window:{},localStorage:storage};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/content-cache.js'),'utf8'),ctx);
 const cache=ctx.window.KiroContentCache,key='kiro:content:1:A';
 cache.open('A');cache.put('catalog',{games:[game],nextCursor:null});
 cache.put('profile',{profile:{name:'Player',username:'player',bio:''},avatar:null,followers:0,following:0});
 assert.equal(cache.get('catalog').value.games[0].id,'sudoku');
 const row=JSON.parse(storage[key]);
 row.catalog.value.games[0].title={token:'forbidden'};
 storage[key]=JSON.stringify(row);cache.open('A');
 assert.equal(cache.get('catalog'),null);assert.equal(cache.get('profile').value.followers,0);
 cache.put('home',{saved:{items:['sudoku'],nextCursor:null},published:[{id:'runner',creatorName:'Creator',config:{theme:'neon',speed:220,spawnMs:1450,jumps:1}}],avatar:null});
 assert.equal(cache.get('home').value.published[0].id,'runner');
 cache.put('home',{saved:{items:['sudoku'],nextCursor:{secret:'forbidden'}},published:[]});
 assert.equal(cache.get('home'),null);assert.doesNotMatch(storage[key],/forbidden/);
});
