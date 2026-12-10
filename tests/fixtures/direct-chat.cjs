'use strict';
const assert=require('node:assert/strict');
const {createDirectMessages,cursor,token}=require('../../Backend/functions/direct-messages.cjs');
const {pairKey}=require('../../Backend/functions/friendships.cjs');
const {createCalls,config}=require('../../Backend/functions/calls.cjs');
function setup({clock,env,fetcher}={}){
 let now=10000;const rows=new Map(),clone=x=>x===undefined?undefined:structuredClone(x);
 for(const uid of ['alice','bob','eve'])rows.set('users/'+uid,{uid,name:uid,username:uid,accountStatus:'active',onboardingComplete:true});
 const pair=pairKey('alice','bob');rows.set('friendships/'+pair,{members:['alice','bob'],from:'alice',to:'bob',status:'accepted'});
 const snap=key=>({id:key.split('/').at(-1),exists:rows.has(key),data:()=>clone(rows.get(key))});
 const doc=key=>({key,get:async()=>snap(key),collection:n=>col(key+'/'+n)});
 function col(path){
  const query=(filters=[],orders=[],start=null,limit=Infinity)=>({doc:id=>doc(path+'/'+id),where:(field,op,val)=>query([...filters,[field,op,val]],orders,start,limit),orderBy:(field,dir)=>query(filters,[...orders,[field,dir]],start,limit),startAfter:(...v)=>query(filters,orders,v,limit),limit:n=>query(filters,orders,start,n),get:async()=>{
   const val=(d,k)=>k==='__name__'?d.id:d.data()[k],cmp=(a,b)=>a<b?-1:a>b?1:0,sort=(a,b)=>{for(const [k,dir] of orders){const z=cmp(val(a,k),val(b,k))*(dir==='desc'?-1:1);if(z)return z}return 0};
   let ds=[...rows.keys()].filter(k=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1).map(snap).filter(d=>filters.every(([k,op,v])=>op==='array-contains'?val(d,k)?.includes(v):val(d,k)===v)).sort(sort);
   if(start)ds=ds.filter(d=>{for(let i=0;i<orders.length;i++){const [k,dir]=orders[i],z=cmp(val(d,k),start[i])*(dir==='desc'?-1:1);if(z)return z>0}return false});return {docs:ds.slice(0,limit)};
  }});return query();
 }
 let tail=Promise.resolve();const db={collection:col,getAll:async(...refs)=>refs.map(r=>snap(r.key)),runTransaction(fn){const run=tail.then(async()=>{const changes=[];let written=false;const t={get:async r=>{assert(!written);return snap(r.key)},create:(r,v)=>{written=true;changes.push(()=>{assert(!rows.has(r.key));rows.set(r.key,clone(v))})},set:(r,v,opt)=>{written=true;changes.push(()=>rows.set(r.key,opt?.merge?{...rows.get(r.key),...clone(v)}:clone(v)))}};const out=await fn(t);changes.forEach(f=>f());return out});tail=run.catch(()=>{});return run}};
 const dm=createDirectMessages(db,{detail:async id=>id==='sudoku'?{title:'Sudoku'}:null},'__name__',clock||(()=>now));
 const closed=[],calls=createCalls(db,{clock:clock||(()=>now),env:env||{LIVEKIT_URL:'wss://demo.livekit.cloud',LIVEKIT_API_KEY:'test-key',LIVEKIT_API_SECRET:'test-secret'},fetcher:fetcher|| (async(url,o)=>{if(url.endsWith('ListParticipants'))return {ok:true,json:async()=>({participants:[]})};closed.push(JSON.parse(o.body).room);return {ok:true}})});
 return {rows,db,dm,pair,calls,closed,advance:(ms=1000)=>now+=ms};
}
module.exports={setup};
