'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createPuzzlePair,reviewed}=require('./verified-puzzle-pair.cjs');
const db={collection(){return {doc(){return {}}}}};
test('both shipped exact rules packages register and missing or changed bytes do not',()=>{
 const actual=createPuzzlePair(db);
 assert.deepEqual(Object.keys(actual),['2048','water-sort']);
 for(const [id,r] of Object.entries(actual)){
  assert.equal(r.sourceHash,reviewed[id].sourceHash);
  assert.equal(r.verifierId,reviewed[id].verifierId);
  assert.equal(typeof r.adapter.issue,'function');
  assert.equal(typeof r.adapter.verify,'function');
 }
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'kiro-mismatched-rules-'));
 try{
  fs.mkdirSync(path.join(root,'2048'));
  fs.writeFileSync(path.join(root,'2048','rules.js'),'throw Error("not reviewed");\n');
  assert.deepEqual(createPuzzlePair(db,{root}),{});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
