'use strict';
// One bounded record per signed-in account. Only these display projections may be stored.
window.KiroContentCache=(()=>{
 const prefix='kiro:content:', version=1, maxChars=160000, day=86400000;
 // Leave space for timestamps and JSON framing within the original record cap.
 const budgets={catalog:60000,home:80000,profile:18000,daily:32};
 let active=null, record={};
 let debug=false;
 try{debug=localStorage.getItem('kiro:debug:startup')==='1'}catch{debug=window.KiroDebugStartup===true}
 function trace(kind,event,chars=0,start){
  if(debug)console.debug('Kiro cache',kind,event,chars,start===undefined?0:performance.now()-start);
 }
 const key=()=>prefix+version+':'+active;
 function clear(){
  active=null;record={};
  try{for(const name of Object.keys(localStorage))if(name.startsWith(prefix))localStorage.removeItem(name)}catch{trace('record','clear-failed')}
 }
 function open(uid){
  active=uid;record={};
  try{
   for(const name of Object.keys(localStorage))if(name.startsWith(prefix)&&name!==key())localStorage.removeItem(name);
   const raw=localStorage.getItem(key());
   if(raw&&raw.length<=maxChars){
    const start=debug&&performance.now();
    const parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)){trace('record','malformed');return}
    for(const kind of Object.keys(budgets)){
     const entry=parsed[kind];
     if(!entry)continue;
     if(!valid(kind,entry.value)||!Number.isFinite(entry.time)){trace(kind,'malformed');continue}
     if(JSON.stringify(entry.value).length>budgets[kind]){trace(kind,'oversize');continue}
     record[kind]={time:entry.time,value:entry.value};
    }
    trace('record','parse',raw.length,start);
   }else if(raw)trace('record','oversize',raw.length);
  }catch(error){record={};trace('record',error.name==='SyntaxError'?'malformed':'read-failed')}
 }
 const fields=(row,names)=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).every(k=>names.includes(k));
 const gameFields=['id','ownerUid','creatorUsername','creatorName','title','description','categoryId','genre','icon','color','thumbnailUrl','source','publishedAt','playCount','activeVersionId','runtimeEntry'];
 const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
 const count=value=>Number.isSafeInteger(value)&&value>=0;
 const cursor=value=>value==null||typeof value==='string';
 const optionalText=value=>value==null||typeof value==='string';
 function gameRow(game){
  if(!fields(game,gameFields)||!id(game.id)||!id(game.ownerUid)||!id(game.activeVersionId))return false;
  if(!['title','description','genre','icon','creatorUsername','creatorName'].every(k=>typeof game[k]==='string')||typeof game.color!=='string'||!/^#[0-9a-f]{6}$/i.test(game.color))return false;
  if(!count(game.publishedAt)||!count(game.playCount)||!optionalText(game.categoryId)||!optionalText(game.thumbnailUrl))return false;
  return game.source==='builtin'&&game.runtimeEntry==='bundled-v2:'+game.id||game.source==='creator'&&typeof game.runtimeEntry==='string'&&/^isolated-mog:[a-f0-9]{64}$/.test(game.runtimeEntry);
 }
 function publishedRow(game){
  return fields(game,['id','config','creatorName'])&&id(game.id)&&optionalText(game.creatorName)&&
   fields(game.config,['theme','speed','spawnMs','jumps'])&&['neon','forest','sunset','ice'].includes(game.config.theme)&&
   ['speed','spawnMs','jumps'].every(k=>Number.isFinite(game.config[k]));
 }
 function valid(kind,value){
  if(kind==='daily')return count(value);
  if(!value||typeof value!=='object')return false;
  if(kind==='catalog')return fields(value,['games','nextCursor'])&&Array.isArray(value.games)&&cursor(value.nextCursor)&&value.games.every(gameRow);
  if(!optionalText(value.avatar))return false;
  if(kind==='home')return fields(value,['saved','published','avatar'])&&fields(value.saved,['items','nextCursor'])&&
   cursor(value.saved.nextCursor)&&Array.isArray(value.saved.items)&&value.saved.items.every(id)&&Array.isArray(value.published)&&value.published.every(publishedRow);
  return kind==='profile'&&fields(value,['profile','avatar','followers','following'])&&
   (!Object.hasOwn(value,'followers')||count(value.followers))&&(!Object.hasOwn(value,'following')||count(value.following))&&
   (value.profile==null||fields(value.profile,['name','username','bio'])&&Object.values(value.profile).every(x=>typeof x==='string'));
 }
 function get(kind){
  const entry=record[kind],age=Date.now()-entry?.time;
  if(!entry){trace(kind,'missing');return null}
  if(!(age>=0&&age<day)){trace(kind,'expired');return null}
  trace(kind,age>60000?'stale-hit':'hit');
  return {value:entry.value,age};
 }
 function put(kind,value){
  if(!active||!Object.hasOwn(budgets,kind))return;
  if(!valid(kind,value)){trace(kind,'malformed');drop(kind);return}
  const updated={...record,[kind]:{time:Date.now(),value}};
  try{
   const start=debug&&performance.now();
   const chars=JSON.stringify(value).length;
   if(chars>budgets[kind]){trace(kind,'oversize',chars,start);drop(kind);return}
   const raw=JSON.stringify(updated);
   trace(kind,'serialize',chars,start);
   if(raw.length>maxChars){trace(kind,'oversize',raw.length);drop(kind);return}
   localStorage.setItem(key(),raw);record=updated;
  }catch(error){trace(kind,error.name==='QuotaExceededError'?'quota':'write-failed');drop(kind)}
 }
 function drop(kind){
  trace(kind,'drop');delete record[kind];if(!active)return;
  try{localStorage.setItem(key(),JSON.stringify(record))}catch{trace(kind,'drop-failed')}
 }
 return {open,clear,get,put,drop};
})();
