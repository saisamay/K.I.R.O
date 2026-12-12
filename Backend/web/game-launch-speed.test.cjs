'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../../Android-App/app/src/main');
const src=fs.readFileSync(path.join(root,'assets/scroll.js'),'utf8');
test('only one verified status request in flight and one within the 45 second reuse window',async()=>{
 let reads=0,t=5000,complete;
 const ctx={user:{uid:'a'},accessEpoch:1,auth:{hosted:true},Date:{now:()=>t},api:()=>{
  reads++;return new Promise(r=>{complete=r});
 }};
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('let verifiedStatusMemo='),src.indexOf('let verifiedStatusMemo=')+src.slice(src.indexOf('let verifiedStatusMemo=')).indexOf('\n}\n')+3),ctx);
 const p=ctx.getVerifiedGameStatus(),same=ctx.getVerifiedGameStatus();
 assert.strictEqual(p,same);assert.equal(reads,1);
 complete({games:[{gameId:'chess'}]});await p;
 assert.equal((await ctx.getVerifiedGameStatus()).games[0].gameId,'chess');
 assert.equal(reads,1);
 t+=45001;
 const fresh=ctx.getVerifiedGameStatus();assert.equal(reads,2);
 ctx.accessEpoch++;ctx.user={uid:'b'};complete({games:[{gameId:'old'}]});
 assert.equal(await fresh,null);
 const next=ctx.getVerifiedGameStatus();assert.equal(reads,3);complete({games:[]});await next;
});
test('Android shell reload is requested without rewriting location or storage',()=>{
 const packets=[],ctx={window:{gameHost:{postMessage:s=>packets.push(JSON.parse(s))}},location:{reload(){assert.fail('native should own its verified entry reload')}}};
 vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('function reloadKiro(){'),src.indexOf('const api=(p,body)')),ctx);
 ctx.reloadKiro();assert.deepEqual(packets,[{type:'shell:reload'}]);
 const kt=fs.readFileSync(path.join(root,'java/com/afterglow/arcade/MainActivity.kt'),'utf8');
 assert.match(kt,/"shell:reload" -> \{\s+if \(isTrustedShell\(sourceOrigin\) && !mogPreviewOpen\) retryShell\(\)/);
});
