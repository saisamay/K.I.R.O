'use strict';
const SECTIONS=Object.freeze(['friends','groups','saved','ledger','followers','following']);
const idOK=id=>typeof id==='string'&&/^[0-9A-Za-z_-]{1,128}$/.test(id);
const timeOK=t=>Number.isSafeInteger(t)&&t>=0;
const needsTime=section=>section==='saved'||section==='ledger';
function encodeCursor(section,id,time){
 if(!SECTIONS.includes(section)||!idOK(id)||(needsTime(section)&&!timeOK(time)))throw Error('Unsupported pagination key');
 return Buffer.from(JSON.stringify(needsTime(section)?[section,id,time]:[section,id])).toString('base64url');
}
function decodeCursor(section,token){
 if(!SECTIONS.includes(section)||typeof token!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(token))return null;
 try{
  const row=JSON.parse(Buffer.from(token,'base64url').toString('utf8'));
  if(!Array.isArray(row)||row.length!==(needsTime(section)?3:2)||row[0]!==section)return null;
  if(encodeCursor(section,row[1],row[2])!==token)return null;
  return {id:row[1],time:row[2]};
 }catch{return null;}
}
async function readPage(base,{section,limit=25,cursor},idField){
 const timed=needsTime(section),key=cursor&&decodeCursor(section,cursor);
 let query=timed?base.orderBy('time','desc').orderBy(idField,'desc'):base.orderBy(idField,'asc');
 if(key)query=timed?query.startAfter(key.time,key.id):query.startAfter(key.id);
 const rows=(await query.limit(limit+1).get()).docs;
 const docs=rows.slice(0,limit),last=docs.at(-1);
 return {docs,nextCursor:rows.length>limit?encodeCursor(section,last.id,timed?last.get('time'):undefined):null};
}
module.exports={SECTIONS,encodeCursor,decodeCursor,readPage};
