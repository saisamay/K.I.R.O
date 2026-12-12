'use strict';

// Dormant first-party Canopy Climb verifier. Never accepts a score, dice,
// coordinates, seed, version or timestamp from client-authored game source.
// Hosted session + CDN identity MUST be checked before this module is called.
const {createHmac,timingSafeEqual}=require('node:crypto');
const RULESET='kiro:canopy-climb:1';
const MAX_TURNS=160;
const MIN_TURN_MS=400;
const MAX_SESSION_MS=45*60*1000;
const LADDERS=Object.freeze({3:18,10:29,21:42,33:51,46:68,62:81,74:94});
const SNAKES=Object.freeze({16:7,36:19,49:31,57:38,73:53,88:66,98:76});
const identifier=(s,max=128)=>typeof s==='string'&&s.length>=1&&s.length<=max&&/^[A-Za-z0-9_-]+$/.test(s);
const hex32=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const epoch=n=>Number.isSafeInteger(n)&&n>=0;

class CanopyProofError extends Error {
 constructor(){super('Canopy Climb proof is invalid or unavailable');this.name='CanopyProofError';}
}
function invalid(){throw new CanopyProofError();}
function sessionScope(session){
 const {id,uid,seed,ruleset,startedAt,expiresAt}=session||{};
 if(!identifier(id)||!identifier(uid)||!hex32(seed)||ruleset!==RULESET||
    !epoch(startedAt)||!epoch(expiresAt)||expiresAt<=startedAt||expiresAt-startedAt>MAX_SESSION_MS)invalid();
 // The server generates a fresh, private cryptographic seed for every run.
 return {key:Buffer.from(seed,'hex'),scope:[RULESET,id,uid,startedAt,expiresAt]};
}
function mac({key,scope},domain,...data){
 return createHmac('sha256',key).update(JSON.stringify([domain,scope,...data])).digest();
}
function roll(state,turn,player){
 // Rejection sampling avoids modulo bias without using Math.random().
 for(let attempt=0;attempt<8;attempt++){
  for(const value of mac(state,'roll',turn,player,attempt))if(value<252)return 1+value%6;
 }
 throw Error('Canopy Climb deterministic dice exhausted its entropy block');
}
function move(position,dice){
 if(!Number.isInteger(position)||position<0||position>100||!Number.isInteger(dice)||dice<1||dice>6)invalid();
 const landed=position+dice;
 if(landed>100)return position;
 return LADDERS[landed]||SNAKES[landed]||landed;
}
function replayCanopy(session,length){
 const state=sessionScope(session);
 if(!Number.isInteger(length)||length<1||length>MAX_TURNS)invalid();
 const positions=[0,0];
 let winner=null;
 for(let index=0;index<length;index++){
  if(winner!==null)invalid(); // No extra turns after an authoritative finish.
  positions[0]=move(positions[0],roll(state,index,0));
  if(positions[0]===100){winner='player';continue;}
  positions[1]=move(positions[1],roll(state,index,1));
  if(positions[1]===100)winner='computer';
 }
 return {winner,turns:length,playerPosition:positions[0],computerPosition:positions[1]};
}
function receipt(state,index,issuedAt){
 return mac(state,'roll-receipt',index,issuedAt).toString('hex');
}

// Use ONLY after atomically recording this exact next turn on the server.
// This signer is not an endpoint or a bearer token. Never accept issuedAt
// from the client and never pre-issue receipts or reveal future dice/seed.
function canopyTurn(session,index,issuedAt){
 const state=sessionScope(session);
 if(!Number.isInteger(index)||index<0||index>=MAX_TURNS||
    !epoch(issuedAt)||issuedAt<session.startedAt||issuedAt>=session.expiresAt||
    !Array.isArray(session.issuedTurns)||session.issuedTurns.length!==index+1||session.issuedTurns[index]!==issuedAt||
    (index>0&&(!epoch(session.issuedTurns[index-1])||issuedAt-session.issuedTurns[index-1]<MIN_TURN_MS)))invalid();
 const before=index?replayCanopy(session,index):{winner:null,playerPosition:0,computerPosition:0};
 if(before.winner!==null)invalid();
 const player=roll(state,index,0),playerPosition=move(before.playerPosition,player);
 const computer=playerPosition===100?null:roll(state,index,1);
 const computerPosition=computer===null?before.computerPosition:move(before.computerPosition,computer);
 const winner=playerPosition===100?'player':computerPosition===100?'computer':null;
 return {dice:{player,computer},receipt:receipt(state,index,issuedAt),result:{winner,turns:index+1,playerPosition,computerPosition}};
}

// issuedTurns is trusted persisted server data. Each timestamp is the
// recording of one online, authenticated roll request for this same session.
// Proof is deliberately opaque: it contains only the session ID and receipts.
// The caller must atomically mark the terminal grant consumed (one run/claim),
// preserve a server-side daily budget, and never grant for a loss/expiry.
function verifyCanopyProof({session,uid,now,proof}={}){
 const state=sessionScope(session);
 if(!epoch(now)||now<session.startedAt||now>=session.expiresAt||uid!==session.uid||
    !proof||typeof proof!=='object'||Array.isArray(proof)||
    Object.keys(proof).some(field=>field!=='sessionId'&&field!=='receipts')||
    proof.sessionId!==session.id||!Array.isArray(proof.receipts)||
    proof.receipts.length<1||proof.receipts.length>MAX_TURNS||!Array.isArray(session.issuedTurns)||
    proof.receipts.length!==session.issuedTurns.length)invalid();
 let previous=session.startedAt;
 for(let i=0;i<proof.receipts.length;i++){
  const given=proof.receipts[i],issuedAt=session.issuedTurns[i];
  if(!epoch(issuedAt)||issuedAt>now||issuedAt>=session.expiresAt||issuedAt-previous<(i?MIN_TURN_MS:0)||!hex32(given))invalid();
  if(!timingSafeEqual(Buffer.from(given,'hex'),Buffer.from(receipt(state,i,issuedAt),'hex')))invalid();
  previous=issuedAt;
 }
 const result=replayCanopy(session,proof.receipts.length);
 if(!result.winner)invalid();
 return result;
}
module.exports={RULESET,MAX_TURNS,MIN_TURN_MS,MAX_SESSION_MS,CanopyProofError,LADDERS,SNAKES,move,replayCanopy,canopyTurn,verifyCanopyProof};
