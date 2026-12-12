'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {TEMPLATE,createDinoCreatorTemplate}=require('./mog-dino-template.cjs');
const {validateNewPublicationSource}=require('./mog-provider.cjs');

const identity={ownerUid:'creator-A',projectId:'project-A',gameId:'mog-dino-A',versionId:'1'};
const spec={rulesetId:TEMPLATE.rulesetId,rulesetVersion:TEMPLATE.rulesetVersion,title:'Jungle & Dino',
 instructions:'Jump over obstacles and collect the orbs.',art:{background:'#224421',palette:['#ffbb00','#173b15'],sprite:['..0000..','.011110.','00111100','00111100','00111100','00111100','.011110.','..0000..']},
 levels:[{presetId:'district',name:'Hidden grove',instructions:'Time your jumps.'}]};
const fixed=x=>x.slice(x.indexOf('// BEGIN FIXED DINO RUNTIME'),x.indexOf('// END FIXED DINO RUNTIME'));
const sha=x=>createHash('sha256').update(x).digest('hex');
const base=readFileSync(resolve(__dirname,'../../AI-Game-Builder/assets/templates/dino-run.html'));
const runtime=readFileSync(resolve(__dirname,'dino-fixed-runtime.cjs'));

test('creator artifact only changes presentation and uses the identical vetted fixed-tick core',()=>{
 const template=createDinoCreatorTemplate();
 const built=template.build(identity,spec),{registration,artifact}=built;
 assert.equal(built.templateId,TEMPLATE.id);
 assert.equal(registration.status,'not_activated');
 assert.equal(registration.verifierId,'dino-fixed-v1');
 assert.equal(registration.sourceHash,sha(base));
 assert.equal(built.verifierRuntimeHash,sha(runtime));
 assert.equal(built.rewardReady,false);
 assert.equal(artifact.sourceHash,sha(artifact.html));
 assert.notEqual(artifact.sourceHash,registration.sourceHash);
 assert.equal(artifact.byteLength,Buffer.byteLength(artifact.html));
 assert.equal(artifact.html,validateNewPublicationSource(artifact.html));
 assert.equal(fixed(artifact.html),fixed(runtime.toString()));
 assert.match(artifact.html,/<h1>Jungle &amp; Dino<\/h1>/);
 assert.match(artifact.html,/Hidden grove/);
 assert.match(artifact.html,/Time your jumps/);
 assert.match(artifact.html,/const pixels=\["\.\.0000\.\."/);
 assert.match(artifact.html,/#224421/);
 assert.doesNotMatch(artifact.html,/postMessage|verified-run-config|gameHost|localStorage|Math\.random|fetch\(/);
 assert.deepEqual(template.build(identity,spec),built);
 assert.notEqual(template.build({...identity,versionId:'2'},spec).registration.bindingHash,registration.bindingHash);
 assert.notEqual(template.build(identity,{...spec,title:'Swamp'}).artifact.sourceHash,artifact.sourceHash);
});
test('invalid release, unknown rule definitions and injected payload fail closed',()=>{
 const build=createDinoCreatorTemplate().build;
 for(const changes of [{sourceHtml:'<script>score=1000</script>'},{verifierId:'dino-fixed-v1'},{verifiedScore:500},{title:'<script>alert(1)</script>'},{rulesetVersion:'v9'},{levels:[{...spec.levels[0],presetId:'give-coins'}]}])
  assert.throws(()=>build(identity,{...spec,...changes}),{code:'invalid-creator-reward-spec'});
 for(const injection of [{trustedTemplate:Buffer.from(base.toString().replace('Neon District','tampered'))},
  {trustedRuntime:Buffer.from(runtime.toString().replace('MAX_TICKS=90','MAX_TICKS=91'))}])
  assert.throws(()=>createDinoCreatorTemplate(injection),{code:'invalid-creator-dino-template'});
});

test('guided prompts compile into reviewed presentation-only recipes',()=>{
 const {guidedDinoDeclaration,createDinoCreatorTemplate}=require('./mog-dino-template.cjs');
 const recipe=guidedDinoDeclaration('Make a forest dino runner called "Fern Dash"');
 assert.equal(recipe.title,'Fern Dash');
 assert.equal(recipe.levels[0].name,'Forest Trail');
 assert.notEqual(recipe.art.background,guidedDinoDeclaration('Create a neon runner').art.background);
 assert.equal(guidedDinoDeclaration('Build a sunset dinosaur runner!').title,'Sunset Dash');
 for(const prompt of ['Make a forest dino runner with a double jump','Build a water sort game','Make a neon runner called "<iframe>"','Make a sunset runner with unlimited points','',null])assert.equal(guidedDinoDeclaration(prompt),null);
 const output=createDinoCreatorTemplate().build({ownerUid:'creator',projectId:'project',gameId:'mog-demo',versionId:'1'},recipe);
 assert.match(output.artifact.html,/<title>Fern Dash<\/title>/);
 assert.doesNotMatch(output.artifact.html,/kiro:verified-run-finish/);
});
