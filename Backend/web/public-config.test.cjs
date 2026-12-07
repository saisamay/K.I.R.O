'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {publicConfig}=require('./public-config.cjs');
const valid={apiKey:'publicWebKeyExample987654321',projectId:'kiro-test',appId:'1:1234:web:abcdef',authDomain:'kiro-test.firebaseapp.com',messagingSenderId:'1234'};
test('allows only documented Firebase browser identifiers',()=>assert.deepEqual(publicConfig(JSON.stringify(valid)),valid));
test('rejects extra settings without echoing private text',()=>{
 const privateField='SENSITIVE_TEST_MARKER';
 assert.throws(()=>publicConfig(JSON.stringify({...valid,unexpected:privateField})),e=>/public Web SDK allowlist/.test(e.message)&&!e.message.includes(privateField));
});
test('rejects incomplete and malformed Web SDK config',()=>{
 assert.throws(()=>publicConfig(JSON.stringify({...valid,authDomain:'https://invalid value.test'})),/invalid Web SDK value/);
 assert.throws(()=>publicConfig('{}'),/required Web SDK field/);
 assert.throws(()=>publicConfig('{'),/must be a Firebase Web SDK JSON object/);
});
