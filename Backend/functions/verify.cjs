'use strict';
const crypto=require('node:crypto');
const goal=n=>Array.from({length:n*n},(_,i)=>(i+1)%(n*n));
function neighbors(i,n){return [i>=n?i-n:-1,i<n*(n-1)?i+n:-1,i%n>0?i-1:-1,i%n<n-1?i+1:-1].filter(x=>x>=0)}
const swap=(a,i,j)=>{[a[i],a[j]]=[a[j],a[i]]};
function puzzle(n=3,depth=15,rng=crypto.randomInt){
 const tiles=goal(n);let blank=n*n-1,prev=-1;
 for(let i=0;i<depth;i++){const candidates=neighbors(blank,n).filter(x=>x!==prev);const next=candidates[rng(candidates.length)];swap(tiles,blank,next);prev=blank;blank=next;}
 if(tiles.every((v,i)=>v===goal(n)[i]))swap(tiles,blank,neighbors(blank,n)[0]);
 return tiles;
}
function verify(tiles,moves,n=3){
 if(!Array.isArray(tiles)||tiles.length!==n*n||new Set(tiles).size!==n*n||
    tiles.some(x=>!Number.isInteger(x)||x<0||x>=n*n)||!Array.isArray(moves)||moves.length<1||moves.length>200)return false;
 const board=[...tiles];let blank=board.indexOf(0);
 for(const next of moves){if(!Number.isInteger(next)||!neighbors(blank,n).includes(next))return false;swap(board,blank,next);blank=next}
 return board.every((v,i)=>v===goal(n)[i]);
}
module.exports={puzzle,verify,neighbors};
