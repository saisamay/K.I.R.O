'use strict';
// One bounded record per signed-in account. Only these display projections may be stored.
window.KiroContentCache=(()=>{
 const prefix='kiro:content:', version=1, maxChars=160000, day=86400000;
 const limits={catalog:day,home:day,profile:day,daily:day};
 let active=null, record={};
 const key=()=>prefix+version+':'+active;
 function clear(){
  active=null;record={};
  try{for(const name of Object.keys(localStorage))if(name.startsWith(prefix))localStorage.removeItem(name)}catch{}
 }
 function open(uid){
  active=uid;record={};
  try{
   for(const name of Object.keys(localStorage))if(name.startsWith(prefix)&&name!==key())localStorage.removeItem(name);
   const raw=localStorage.getItem(key());
   if(raw&&raw.length<=maxChars)record=JSON.parse(raw)||{};
  }catch{record={}}
 }
 function valid(kind,value){
  if(kind==='daily')return Number.isSafeInteger(value);
  if(!value||typeof value!=='object')return false;
  if(kind==='catalog')return Array.isArray(value.games);
  if(kind==='home')return Array.isArray(value.saved?.items)&&Array.isArray(value.published);
  return kind==='profile';
 }
 function get(kind){
  const entry=record[kind],age=Date.now()-entry?.time;
  if(!entry||!valid(kind,entry.value)||!(age>=0&&age<limits[kind]))return null;
  return {value:entry.value,age};
 }
 function put(kind,value){
  if(!active||!Object.hasOwn(limits,kind))return;
  if(!valid(kind,value)){drop(kind);return}
  const updated={...record,[kind]:{time:Date.now(),value}};
  try{
   const raw=JSON.stringify(updated);
   if(raw.length>maxChars){drop(kind);return}
   localStorage.setItem(key(),raw);record=updated;
  }catch{drop(kind)}
 }
 function drop(kind){
  delete record[kind];if(!active)return;
  try{localStorage.setItem(key(),JSON.stringify(record))}catch{}
 }
 return {open,clear,get,put,drop};
})();
