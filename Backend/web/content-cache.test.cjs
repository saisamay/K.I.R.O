'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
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
 let cache=boot();cache.open('A');cache.put('catalog',{games:['sudoku']});cache.put('permissions',true);
 cache=boot();cache.open('A');assert.equal(cache.get('catalog').value.games[0],'sudoku');assert.equal(cache.get('permissions'),null);
 time+=86400001;assert.equal(cache.get('catalog'),null);
 cache.put('home',{saved:{items:['one']},published:[]});cache.drop('home');assert.equal(cache.get('home'),null);
 cache.put('catalog',{games:['x'.repeat(160001)]});assert.equal(cache.get('catalog'),null);
 cache.put('profile',{avatar:'AA'});cache.open('B');assert.equal(cache.get('profile'),null);
 assert.ok(!Object.keys(storage).some(key=>key.endsWith(':A')));
 cache.put('profile',{avatar:'BB'});cache.clear();assert.equal(Object.keys(storage).length,0);
});
