'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {coverJpeg,thumbnailUrl}=require('./game-cover.cjs');
const {parseRequest}=require('./request.cjs');
const fixture=require('./game-cover.fixture.cjs');

test('strict JPEG bounds and metadata stripping',()=>{
 const buf=Buffer.from(fixture,'base64');
 const text=Buffer.from('test metadata');
 const app=Buffer.concat([Buffer.from([255,225,0,text.length+2]),text]);
 const attached=Buffer.concat([buf.subarray(0,2),app,buf.subarray(2)]).toString('base64');
 assert.equal(coverJpeg(attached),coverJpeg(fixture));
 assert.ok(!Buffer.from(coverJpeg(attached),'base64').includes(text));
 assert.ok(thumbnailUrl(coverJpeg(fixture)).startsWith('data:image/jpeg;base64,'));
 const wrong=Buffer.from(buf);
 let marker=-1;
 for(let i=0;i<wrong.length-1;i++){if(wrong[i]===255&&wrong[i+1]===192){marker=i;break;}}
 assert.ok(marker>0);
 wrong.writeUInt16BE(193,marker+7);
 const unsupported=Buffer.from(buf);unsupported[marker+1]=194;
 for(const input of [wrong.toString('base64'),unsupported.toString('base64'),buf.subarray(0,buf.length-2).toString('base64'),
   Buffer.concat([buf,Buffer.from('trailing')]).toString('base64'),'data:image/jpeg;base64,'+fixture,
   'https://example.invalid/test.jpeg','PHN2Zz4=','A'.repeat(12004),'A'.repeat(17)])assert.throws(()=>coverJpeg(input),{status:400});
 assert.equal(thumbnailUrl('https://example.invalid/test.jpeg'),null);
 assert.equal(thumbnailUrl('data:image/svg+xml,<svg/>'),null);
});

test('only optional bounded cover field is admitted for publication',()=>{
 const b={projectId:'p',version:1,title:'Title',description:'Desc',categoryId:'arcade'};
 const r=body=>({body,get:()=> 'application/json'});
 assert.deepEqual(parseRequest(r(b),'mog-submit'),b);
 assert.equal(parseRequest(r({...b,coverJpeg:fixture}),'mog-submit').coverJpeg,fixture);
 for(const attachment of [{coverUrl:'https://example.invalid/cover.jpg'},{coverJpeg:'A'.repeat(12001)},{coverJpeg:null}]){
  assert.throws(()=>parseRequest(r({...b,...attachment}),'mog-submit'),{status:400});
 }
});
