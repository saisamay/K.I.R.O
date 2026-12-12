'use strict';
const {deny}=require('./request.cjs');
const {thumbnailUrl}=require('./game-cover.cjs');
const {reviewedReplacement}=require('./reviewed-creator-replacement.cjs');
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const validTime=x=>Number.isSafeInteger(x)&&x>=0;
function cursor(owner,id,time){return Buffer.from(JSON.stringify([owner||null,id,time])).toString('base64url')}
function readCursor(owner,token){
 try{const row=JSON.parse(Buffer.from(token,'base64url').toString('utf8'));if(!Array.isArray(row)||row.length!==3||row[0]!== (owner||null)||!validId(row[1])||!validTime(row[2])||cursor(owner,row[1],row[2])!==token)throw Error();return {id:row[1],time:row[2]};}catch{deny('Invalid catalogue cursor')}
}
function project(doc,version,owner,allowMog=false){
 const g=doc.data(),v=version?.data();
 if(!g||g.status!=='approved'||!validId(g.ownerUid)||!owner||owner.uid!==g.ownerUid||!validId(g.activeVersionId)||!v||v.gameId!==doc.id||String(v.versionNumber)!==g.activeVersionId||!validTime(g.publishedAt))return null;
 const bundled=g.source==='builtin'&&v.runtimeEntry==='bundled-v2:'+doc.id&&v.config?.engine==='v2'&&v.config?.gameId===doc.id;
 const mog=allowMog&&g.source==='creator'&&v.authorUid===g.ownerUid&&v.config?.engine==='mog-html-v1'&&/^[a-f0-9]{64}$/.test(v.config?.publicationId||'')&&/^[a-f0-9]{64}$/.test(v.config?.sourceHash||'')&&v.runtimeEntry==='isolated-mog:'+v.config.publicationId;
 const reviewed=allowMog?reviewedReplacement(g,doc.id,v):null;
 if(!bundled&&!mog&&!reviewed)return null;
 if(typeof g.title!=='string'||typeof g.description!=='string'||typeof g.genre!=='string'||typeof g.icon!=='string'||!/^#[0-9a-f]{6}$/i.test(g.color||''))return null;
 return {id:doc.id,ownerUid:g.ownerUid,creatorUsername:owner.username,creatorName:owner.name,title:g.title,description:g.description,categoryId:g.categoryId,genre:g.genre,icon:g.icon,color:g.color,thumbnailUrl:mog||reviewed?thumbnailUrl(g.thumbnailJpeg):null,source:g.source,publishedAt:g.publishedAt,playCount:Number.isSafeInteger(g.playCount)&&g.playCount>=0?g.playCount:0,activeVersionId:g.activeVersionId,runtimeEntry:v.runtimeEntry,
  ...(reviewed?{reviewedStarter:reviewed}:{}),...(mog&&v.creatorDino?.approval==='server-approved-v1'?{verifiedCreator:true}:{})};
}
function createCatalog(db,directory,idField,clock=Date.now,allowMog=false){
 const col=db.collection('games'), cache=new Map(),pending=new Map();
 async function hydrate(docs){
  const owners=new Map(), refs=[],valid=docs.filter(doc=>{const g=doc.data();return g?.status==='approved'&&validId(g.ownerUid)&&validId(g.activeVersionId)});
  for(const doc of valid){const g=doc.data();refs.push(col.doc(doc.id).collection('versions').doc(g.activeVersionId));if(!owners.has(g.ownerUid))owners.set(g.ownerUid,directory.byId(g.ownerUid));}
  const versions=refs.length?await db.getAll(...refs):[];
  return (await Promise.all(valid.map(async(doc,i)=>project(doc,versions[i],await owners.get(doc.data().ownerUid),allowMog)))).filter(Boolean);
 }
 // Another server instance may have withdrawn a game since this page was cached.
 async function recheckVisibility(result){
  const listed=result.games;
  if(!listed.length)return result;
  const docs=await db.getAll(...listed.map(g=>col.doc(g.id)),{fieldMask:['status','source','ownerUid','activeVersionId']});
  const current=new Map(docs.map(d=>[d.id,d.data()]));
  return {...result,games:result.games.filter(g=>{
   const latest=current.get(g.id);
   return latest?.status==='approved'&&latest.source===g.source&&latest.ownerUid===g.ownerUid&&latest.activeVersionId===g.activeVersionId;
  })};
 }
 async function page({ownerUid,limit=20,cursor:token}={}){
  if(ownerUid!==undefined&&!validId(ownerUid)||!Number.isInteger(limit)||limit<1||limit>25)deny('Invalid catalogue page');
  const key=token?readCursor(ownerUid,token):null;
  const cacheKey=JSON.stringify([ownerUid||null,limit,token||null]),prior=cache.get(cacheKey);
  if(prior&&prior.until>clock())return recheckVisibility(prior.result);
  if(pending.has(cacheKey))return pending.get(cacheKey);
  const task=(async()=>{
   let query=col.where('status','==','approved');if(ownerUid)query=query.where('ownerUid','==',ownerUid);
   query=query.orderBy('publishedAt','desc').orderBy(idField,'desc');if(key)query=query.startAfter(key.time,key.id);
   const docs=(await query.limit(limit+1).get()).docs,selected=docs.slice(0,limit),last=selected.at(-1);
   const result={games:await hydrate(selected),nextCursor:docs.length>limit?cursor(ownerUid,last.id,last.data().publishedAt):null};
   if(pending.get(cacheKey)!==task)return result;
   if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(cacheKey,{until:clock()+30000,result});return result;
  })().finally(()=>{if(pending.get(cacheKey)===task)pending.delete(cacheKey)});
  pending.set(cacheKey,task);return task;
 }
 async function detail(id,knownVersionId){
  if(!validId(id)||knownVersionId!==undefined&&!validId(knownVersionId))deny('Invalid game');
  const ref=col.doc(id);
  if(knownVersionId===undefined){
   const doc=await ref.get();return doc.exists?(await hydrate([doc]))[0]||null:null;
  }
  // A client hint lets Firestore read both documents at once. It is never
  // trusted as the active version or returned without the normal projection.
  const [doc,version]=await db.getAll(ref,ref.collection('versions').doc(knownVersionId));
  const current=doc?.data();
  if(!current||current.status!=='approved')return null;
  if(current.source!=='builtin'||current.activeVersionId!==knownVersionId)return (await hydrate([doc]))[0]||null;
  if(!validId(current.ownerUid))return null;
  return project(doc,version,await directory.byId(current.ownerUid),allowMog);
 }
 async function byIds(ids){if(!Array.isArray(ids)||ids.length<1||ids.length>25||!ids.every(validId))deny('Invalid game IDs');const docs=await db.getAll(...[...new Set(ids)].map(id=>col.doc(id)));return hydrate(docs.filter(doc=>doc.exists));}
 return {page,detail,byIds,invalidate:()=>{cache.clear();pending.clear()}};
}
module.exports={createCatalog,project,cursor,readCursor};
