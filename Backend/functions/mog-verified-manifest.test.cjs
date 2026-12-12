'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createMogVerifiedResolver}=require('./mog-verified-manifest.cjs');
const TRUSTED=Buffer.from('test fixture: exact paired game/simulation release bytes');
const sourceHash=createHash('sha256').update(TRUSTED).digest('hex');
const adapter={rulesetId:'dino',rulesetVersion:'v1',verifierId:'dino-fixed-v1',sourceHash,trustedSource:TRUSTED,levelPresets:['practice-track','mountain']};
const identity={ownerUid:'owner-1',projectId:'project-1',gameId:'mog-example',versionId:'3'};
const spec={rulesetId:'dino',rulesetVersion:'v1',title:'  Forest Dash  ',instructions:'Tap to jump and watch the obstacles.',
 art:{background:'#234ABC',palette:['#FFFFFF','#ee8812'],sprite:['..0000..','.011110.','00111100','00111100','00111100','00111100','.011110.','..0000..']},
 levels:[{presetId:'practice-track',name:'First track',instructions:'Jump past fallen branches.'}]};
const bad=(fn)=>assert.throws(fn,{code:'invalid-creator-reward-spec'});

test('compile produces deterministic, inert, version-bound data and never activates rewards',()=>{
 const r=createMogVerifiedResolver([adapter]);
 const out=r.resolve(identity,spec);
 assert.equal(out.spec.title,'Forest Dash');
 assert.equal(out.spec.art.background,'#234abc');
 assert.equal(out.sourceHash,sourceHash);
 assert.equal(out.verifierId,'dino-fixed-v1');
 assert.equal(out.status,'not_activated');
 assert.equal(out.scoreAuthority,'server_replay_required');
 assert.match(out.bindingHash,/^[a-f0-9]{64}$/);
 assert.ok(Object.isFrozen(out.spec.art.sprite));
 const reverse=Object.fromEntries(Object.entries(spec).reverse());
 assert.equal(r.resolve(identity,reverse).bindingHash,out.bindingHash);
 assert.equal(r.resolve(identity,JSON.parse(JSON.stringify(out)).spec).bindingHash,out.bindingHash);
 for(const change of [{versionId:'4'},{gameId:'other-game'},{ownerUid:'owner-2'},{projectId:'project-2'}])
  assert.notEqual(r.resolve({...identity,...change},spec).bindingHash,out.bindingHash);
 assert.notEqual(r.resolve(identity,{...spec,title:'New title'}).bindingHash,out.bindingHash);
 assert.notEqual(r.resolve(identity,{...spec,levels:[{...spec.levels[0],presetId:'mountain'}]}).bindingHash,out.bindingHash);
});

test('refuses client claims, identity, raw scripts, unknown versions and arbitrary levels',()=>{
 const r=createMogVerifiedResolver([adapter]);
 for(const change of [{verified:true},{points:1000000},{verifierId:'dino-fixed-v1'},{sourceHash},{sourceHtml:'<script>...</script>'},{ownerUid:'other'},{runtimeUrl:'https://example.invalid/'},{rulesetVersion:'v2'},{title:'<img src=x>'},{instructions:'hide\u202enotice'}])
  bad(()=>r.resolve(identity,{...spec,...change}));
 for(const levels of [[{...spec.levels[0],presetId:'unknown'}],[{...spec.levels[0],score:500}],[spec.levels[0],spec.levels[0]],[],Array(2)])
  bad(()=>r.resolve(identity,{...spec,levels}));
 for(const art of [{...spec.art,url:'data:image/svg+xml,oops'},{...spec.art,background:'red'},{...spec.art,palette:['#123456']},{...spec.art,sprite:Array(8).fill('........')}])
  bad(()=>r.resolve(identity,{...spec,art}));
 bad(()=>r.resolve({...identity,admin:true},spec));
 bad(()=>r.resolve({...identity,versionId:'3\n'},spec));
 bad(()=>createMogVerifiedResolver().resolve(identity,spec));
 const getter=Object.defineProperty({...spec},'title',{get(){assert.fail('Getter read');}});
 bad(()=>r.resolve(identity,getter));
});

test('registry requires real matching pinned bytes and exact unique identifiers',()=>{
 bad(()=>createMogVerifiedResolver([{...adapter,sourceHash:'0'.repeat(64)}]));
 bad(()=>createMogVerifiedResolver([{...adapter,trustedSource:Buffer.from('different runtime')}]));
 bad(()=>createMogVerifiedResolver([{...adapter,levelPresets:['one','one']}]));
 bad(()=>createMogVerifiedResolver([adapter,adapter]));
});
