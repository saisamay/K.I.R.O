'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDirectory}=require('./directory.cjs');
function setup(){
 const row={uid:'a',username:'samay',name:'Samay',bio:'hello',avatarUrl:null,onboardingComplete:true,accountStatus:'active',email:'private@example.com',coins:100,config:{private:true}};
 const rows=new Map([['users/a',row],['uniqueUsernames/samay',{uid:'a'}]]);
 const db={collection:c=>({doc:id=>({get:async()=>({data:()=>rows.get(c+'/'+id)})})})};
 return {rows,dir:createDirectory(db)};
}
test('exact normalized lookup exposes only public fields',async()=>{
 const {dir}=setup();
 assert.deepEqual(await dir.byUsername('@SAMAY'),{uid:'a',username:'samay',name:'Samay',bio:'hello',avatarUrl:null});
 assert.deepEqual(await dir.byId('a'),await dir.byUsername('samay'));
 assert.equal(await dir.byUsername('unknown'),null);
 await assert.rejects(dir.byUsername('a@example.com'),{status:400});
});
test('stale reservation and inactive profiles are not returned',async()=>{
 const {rows,dir}=setup();
 rows.get('users/a').username='other';
 assert.equal(await dir.byUsername('samay'),null);
 rows.get('users/a').accountStatus='suspended';
 assert.equal(await dir.byId('a'),null);
});
