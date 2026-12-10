'use strict';
const {deny}=require('./request.cjs');
const PRICES=Object.freeze({gemini:{generate:50,refine:10,major:25,units:1},'janus-fast':{generate:100,refine:100,major:100,units:5},'janus-pro':{generate:300,refine:300,major:300,units:20}});
function configured(env=process.env){
 const gemini=Boolean(env.MOG_GEMINI_API_KEY&&/^[a-zA-Z0-9.-]{1,80}$/.test(env.MOG_GEMINI_MODEL||'')&&Number(env.MOG_GEMINI_DAILY_CALLS)>0);
 const janus=Boolean(env.MOG_JANUS_API_KEY&&Number(env.MOG_JANUS_DAILY_CREDITS)>0);
 return {gemini,'janus-fast':janus,'janus-pro':janus};
}
function cap(provider,env){const v=Number(provider==='gemini'?env.MOG_GEMINI_DAILY_CALLS:env.MOG_JANUS_DAILY_CREDITS);return Number.isSafeInteger(v)&&v>0?Math.min(v,1000):0}
function validateSource(value){
 if(typeof value!=='string'||Buffer.byteLength(value)>120000||!/^\s*(?:<!doctype html>\s*)?<html(?:\s[^>]*)?>/i.test(value)||!/<\/html>\s*$/i.test(value)||!/<script(?:\s|>)/i.test(value))deny('Provider did not return a supported HTML game',502);
 // This is a storage check, NOT a security sandbox or playability test.
 return value.trim();
}
async function generate(provider,prompt,current,env=process.env,fetcher=fetch){
 if(!configured(env)[provider]||!cap(provider,env))deny('AI provider is not configured',503);
 const instruction='Create a complete single-file HTML5 Canvas game with touch and keyboard controls, responsive layout, instructions, restart and win/lose state. Use procedural assets, no external requests, imports, remote assets, personal information or credentials. Return only raw HTML. User game request: '+prompt;
 let response;
 try{
  if(provider==='gemini'){
   response=await fetcher('https://generativelanguage.googleapis.com/v1beta/models/'+env.MOG_GEMINI_MODEL+':generateContent',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),headers:{'x-goog-api-key':env.MOG_GEMINI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:instruction+(current?'\nExisting HTML to refine:\n'+current:'')}]}],generationConfig:{maxOutputTokens:16000}})});
  }else{
   response=await fetcher('https://janusengine.com/api/v1/tools/code.game',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+env.MOG_JANUS_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({prompt:instruction,engine:'canvas',model:provider==='janus-pro'?'pro':'fast',...(current?{current_html:current}:{})})});
  }
  if(!response.ok)deny('AI provider unavailable; coins refunded',502);
  const raw=await response.text();if(Buffer.byteLength(raw)>600000)deny('AI response too large',502);const result=JSON.parse(raw);
  const html=provider==='gemini'?result.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('').replace(/^\s*```(?:html)?\s*|\s*```\s*$/gi,''):result.html;
  return {html:validateSource(html),model:provider==='gemini'?env.MOG_GEMINI_MODEL:provider};
 }catch(e){if(e.status===502)throw e;deny('AI generation failed; coins refunded',502)}
}
module.exports={PRICES,configured,cap,validateSource,generate};
