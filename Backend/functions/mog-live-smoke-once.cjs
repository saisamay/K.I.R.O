'use strict';
// One-off owner-requested diagnostic. Never prints keys, prompts, response bodies or source.
// This is a provider-only test, not an authenticated app or wallet test.
const {validateSource}=require('./mog-provider.cjs');
const vm=require('node:vm');
async function main(){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='feat/mog-provider-smoke-20261210'){console.log('MOG_SMOKE skipped outside dedicated preview');return}
 const key=process.env.MOG_GEMINI_API_KEY;
 const primary=process.env.MOG_GEMINI_MODEL;
 const alternate=process.env.MOG_GEMINI_FALLBACK_MODEL||'gemini-3.5-flash-lite';
 if(!key||!primary){console.log('MOG_SMOKE missing configuration at build time');return}
 const prompt='Create a compact complete self-contained HTML5 Snakes and Ladders game for two local players, 100 squares, dice, turns, snakes and ladders, win and restart, touch buttons. Use inline CSS and JavaScript only. No external resources. Return raw HTML only, under 7000 characters if possible.';
 async function check(model){
  if(!/^[a-zA-Z0-9.-]{1,80}$/.test(model))return {status:'invalid_model'};
  const start=Date.now();const result={model};
  try{
   const url='https://generativelanguage.googleapis.com/v1beta/models/'+model;
   const headers={'x-goog-api-key':key,'Content-Type':'application/json'};
   const meta=await fetch(url,{headers,signal:AbortSignal.timeout(12000),redirect:'error'});
   result.metadataHttp=meta.status;
   if(!meta.ok)return {...result,status:'metadata_failed',ms:Date.now()-start};
   const gen=Date.now();
   const response=await fetch(url+':generateContent',{method:'POST',headers,signal:AbortSignal.timeout(90000),redirect:'error',body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:8192,thinkingConfig:{thinkingLevel:'LOW',includeThoughts:false}}})});
   result.http=response.status;result.headersMs=Date.now()-gen;
   if(!response.ok)return {...result,status:'http_error',ms:Date.now()-start};
   const data=await response.json();result.finish=String(data.candidates?.[0]?.finishReason||'none').slice(0,30);
   const raw=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('').replace(/^\s*```(?:html)?\s*|\s*```\s*$/gi,'');
   try{const html=validateSource(raw);const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];if(!scripts.length)throw Error('no script');for(const s of scripts)new vm.Script(s[1]);result.bytes=Buffer.byteLength(html);result.scripts=scripts.length;result.status='generated_html_and_js_syntax_pass'}catch{result.status='invalid_or_incomplete_html_or_js'}
   return {...result,ms:Date.now()-start};
  }catch(e){return {...result,status:e.name==='TimeoutError'||e.name==='AbortError'?'timeout':'connection_or_response_error',ms:Date.now()-start}}
 }
 // At most two operator-authorized Gemini calls; no wallet or Firestore writes.
 for(const model of [...new Set([primary,alternate])])console.log('MOG_SMOKE '+JSON.stringify(await check(model)));
}
main().catch(()=>{console.log('MOG_SMOKE diagnostic failed safely');process.exitCode=1});
