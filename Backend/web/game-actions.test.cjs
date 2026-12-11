'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../../Android-App/app/src/main/assets/scroll.js'),'utf8');
function setup(){
 const buttons=[],calls=[],messages=[];
 class Node{constructor(tag,text='',cls=''){this.tag=tag;this.textContent=text;this.className=cls;this.dataset={};this.attrs={};this.children=[];this.disabled=false;this.style={setProperty(){}}}append(...items){this.children.push(...items)}setAttribute(k,v){this.attrs[k]=v}querySelector(tag){return this.children.find(x=>x.tag===tag)}}
 const ctx={cache:{drop(){}},d:{saved:[],liked:[],counts:{}},auth:{hosted:true},model:{homeReady:true,saved:[]},accessEpoch:1,gameActionLocks:new Map(),document:{createTextNode:text=>new Node('#text',text),querySelectorAll:()=>buttons.filter(b=>b.dataset.actionGame)},built:[],icon:()=>new Node('svg'),el:(...a)=>new Node(...a),b:(t,fn,cls)=>{const n=new Node('button',t,cls);n.click=fn;buttons.push(n);return n},api:async(p,body)=>{calls.push({p,...body});if(ctx.reject)throw Error('offline')},write(){},message:x=>messages.push(x),share:async g=>calls.push({share:g.id})};
 vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('async function toggleSaved('),src.indexOf('function showFeed(){')),ctx);
 return {ctx,calls,messages,buttons};
}
test('all three discovery/player/feed action groups update together; saves use server',async()=>{
 const {ctx,calls}=setup(),g={id:'sudoku',title:'Sudoku',genre:'Puzzle',color:'#123456'};
 const cards=ctx.grid([g],true),feed=ctx.gameActions(g,'reel-actions'),player=ctx.gameActions(g,'kc-play-actions');
 const discover=cards.children[0].children[1],groups=[discover,feed,player];
 assert.ok(groups.every(n=>n.children.map(x=>x.attrs['aria-label']).join(',')==='Like,Save,Share'));
 await discover.children[1].click();assert.deepEqual(calls[0],{p:'saved-set',gameId:'sudoku',saved:true});
 assert.ok(groups.every(n=>n.children[1].attrs['aria-pressed']==='true'));
 await player.children[1].click();assert.equal(calls[1].saved,false);assert.ok(groups.every(n=>n.children[1].attrs['aria-pressed']==='false'));
 await discover.children[0].click();assert.ok(groups.every(n=>n.children[0].attrs['aria-pressed']==='true'));
 await player.children[2].click();assert.deepEqual(calls[2],{share:'sudoku'});
});
test('failed save preserves state and concurrent toggles do not duplicate requests',async()=>{
 const {ctx,calls}=setup(),g={id:'sudoku',title:'Sudoku',genre:'Puzzle'};const n=ctx.gameActions(g,'actions');ctx.reject=true;
 await assert.rejects(n.children[1].click(),/offline/);assert.equal(n.children[1].attrs['aria-pressed'],'false');assert.equal(n.children[1].disabled,false);ctx.reject=false;
 await Promise.all([ctx.toggleSaved(g.id),ctx.toggleSaved(g.id)]);assert.equal(calls.length,2);assert.equal(n.children[1].attrs['aria-pressed'],'true');
});
