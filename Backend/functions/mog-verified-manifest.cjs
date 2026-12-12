'use strict';

const {createHash}=require('node:crypto');
const SCHEMA='kiro-mog-verified-spec-v1';
const token=/^[a-z0-9][a-z0-9._-]{0,63}$/;
const firestoreId=/^[A-Za-z0-9_-]{1,128}$/;
const hashPattern=/^[a-f0-9]{64}$/;
const sha256=value=>createHash('sha256').update(value).digest('hex');

function invalid(path){
 const error=new TypeError('Invalid verified creator game '+path);
 error.code='invalid-creator-reward-spec';
 throw error;
}
function object(value,fields,path){
 if(!value||Object.getPrototypeOf(value)!==Object.prototype)invalid(path);
 const keys=Reflect.ownKeys(value);
 if(keys.length!==fields.length||keys.some(key=>!fields.includes(key)))invalid(path);
 for(const key of keys)if(!Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'))invalid(path);
 return value;
}
function pattern(value,rx,path){if(typeof value!=='string'||value.trim()!==value||!rx.test(value))invalid(path);return value;}
function text(value,max,path){
 if(typeof value!=='string'||value.length>max*3||/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value))invalid(path);
 const normalized=value.trim().normalize('NFC');
 if(!normalized||Array.from(normalized).length>max)invalid(path);
 return normalized;
}
function list(value,min,max,path,map){
 if(!Array.isArray(value)||value.length<min||value.length>max||Reflect.ownKeys(value).length!==value.length+1)invalid(path);
 const out=[];
 for(let index=0;index<value.length;index++){
  const item=Object.getOwnPropertyDescriptor(value,String(index));
  if(!item||!Object.hasOwn(item,'value'))invalid(path);
  out.push(map(item.value,index));
 }
 return Object.freeze(out);
}

// Registry entries are release-owned, never assembled from a source upload, a
// prompt, a client request, or a public game document.
function createMogVerifiedResolver(entries=[]){
 const registry=new Map();
 for(const entry of list(entries,0,128,'trusted registry',item=>item)){
  const e=object(entry,['rulesetId','rulesetVersion','verifierId','sourceHash','trustedSource','levelPresets'],'registry entry');
  const rulesetId=pattern(e.rulesetId,token,'registry ruleset');
  const rulesetVersion=pattern(e.rulesetVersion,token,'registry version');
  const verifierId=pattern(e.verifierId,token,'registry verifier');
  const sourceHash=pattern(e.sourceHash,hashPattern,'registry source hash');
  if(!Buffer.isBuffer(e.trustedSource)||e.trustedSource.length<1||e.trustedSource.length>1024*1024||sha256(e.trustedSource)!==sourceHash)invalid('trusted source mismatch');
  const presets=list(e.levelPresets,1,24,'registry presets',x=>pattern(x,token,'registry preset'));
  if(new Set(presets).size!==presets.length)invalid('duplicate registry preset');
  const key=rulesetId+':'+rulesetVersion;
  if(registry.has(key))invalid('duplicate registry ruleset');
  registry.set(key,{verifierId,sourceHash,presets:new Set(presets)});
 }

 function resolve(identity,declaration){
  // Identity must come from a verified MOG transaction, never from client fields.
  const who=object(identity,['ownerUid','projectId','gameId','versionId'],'identity');
  const ownerUid=pattern(who.ownerUid,firestoreId,'owner identity'),projectId=pattern(who.projectId,firestoreId,'project identity');
  const gameId=pattern(who.gameId,firestoreId,'game identity'),versionId=pattern(who.versionId,firestoreId,'game version identity');
  const input=object(declaration,['rulesetId','rulesetVersion','title','instructions','art','levels'],'declaration fields');
  const rulesetId=pattern(input.rulesetId,token,'ruleset'),rulesetVersion=pattern(input.rulesetVersion,token,'ruleset version');
  const vetted=registry.get(rulesetId+':'+rulesetVersion);
  if(!vetted)invalid('ruleset is not vetted');
  const title=text(input.title,80,'title'),instructions=text(input.instructions,450,'instructions');
  const visuals=object(input.art,['background','palette','sprite'],'art fields');
  const color=x=>pattern(x,/^#[a-fA-F0-9]{6}$/,'art colour').toLowerCase();
  const background=color(visuals.background);
  const palette=list(visuals.palette,1,8,'palette',color);
  if(new Set(palette).size!==palette.length)invalid('duplicate palette colour');
  const sprite=list(visuals.sprite,8,8,'sprite',row=>{
   pattern(row,/^[.0-7]{8}$/,'sprite row');
   if([...row].some(c=>c!=='.'&&Number(c)>=palette.length))invalid('sprite palette index');
   return row;
  });
  if(sprite.every(row=>row==='........'))invalid('empty sprite');
  const used=new Set();
  const levels=list(input.levels,1,8,'levels',raw=>{
   const r=object(raw,['presetId','name','instructions'],'level fields');
   const presetId=pattern(r.presetId,token,'level preset');
   if(!vetted.presets.has(presetId)||used.has(presetId))invalid('unavailable or duplicate level preset');
   used.add(presetId);
   return Object.freeze({presetId,name:text(r.name,45,'level name'),instructions:text(r.instructions,200,'level instructions')});
  });
  const spec=Object.freeze({rulesetId,rulesetVersion,title,instructions,art:Object.freeze({background,palette,sprite}),levels});
  // Fixed insertion order and normalization make this stable across retries,
  // even if the caller submits object fields in a different order.
  const record={schema:SCHEMA,ownerUid,projectId,gameId,versionId,verifierId:vetted.verifierId,sourceHash:vetted.sourceHash,
   status:'not_activated',scoreAuthority:'server_replay_required',spec};
  const bindingHash=sha256(SCHEMA+'\n'+JSON.stringify(record));
  return Object.freeze({...record,bindingHash});
 }
 return Object.freeze({resolve});
}
module.exports={SCHEMA,createMogVerifiedResolver};
