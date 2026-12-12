'use strict';
const {Script}=require('node:vm');
const {buildGameInstruction}=require('./mog-game-contract.cjs');
const {deny,RequestError}=require('./request.cjs');
const PRICES=Object.freeze({gemini:{generate:50,refine:10,major:25,units:1},'janus-fast':{generate:100,refine:100,major:100,units:5},'janus-pro':{generate:300,refine:300,major:300,units:20}});
function configured(env=process.env){
 const gemini=Boolean(env.MOG_GEMINI_API_KEY&&/^[a-zA-Z0-9.-]{1,80}$/.test(env.MOG_GEMINI_MODEL||'')&&cap('gemini',env)>0);
 const janus=Boolean(env.MOG_JANUS_API_KEY);
 return {gemini,'janus-fast':janus&&cap('janus-fast',env)>=5,'janus-pro':janus&&cap('janus-pro',env)>=20};
}
function fallbackGeminiModel(env){const model=env.MOG_GEMINI_FALLBACK_MODEL??'gemini-3.5-flash-lite';return /^[a-zA-Z0-9.-]{1,80}$/.test(model)&&model!==env.MOG_GEMINI_MODEL?model:null;}
function cap(provider,env){const v=Number(provider==='gemini'?env.MOG_GEMINI_DAILY_CALLS:env.MOG_JANUS_DAILY_CREDITS);return Number.isSafeInteger(v)&&v>0?Math.min(v,1000):0}
function validateSource(value){
 if(typeof value!=='string'||Buffer.byteLength(value)>120000||!/^\s*(?:<!doctype html>\s*)?<html(?:\s[^>]*)?>/i.test(value)||!/<\/html>\s*$/i.test(value)||!/<script(?:\s|>)/i.test(value))deny('Provider did not return a supported HTML game',502);
 // This is a storage check, NOT a security sandbox or playability test.
 return value.trim();
}
function validatePublicationSource(value){
 const html=validateSource(value);
 if(/<(?:script|link|img|audio|video|source|iframe|object|embed|form)\b[^>]*\b(?:src|href|action)\s*=\s*["']?(?:https?:)?\/\//i.test(html))deny('Published games cannot load remote resources',409);
 if(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(/i.test(html))deny('Published games cannot use network APIs',409);
 if(/(?:@import\s+(?:url\()?|url\(\s*)["']?(?:https?:)?\/\//i.test(html))deny('Published games cannot import remote assets',409);
 if(/\bwindow\.open\s*\(/i.test(html))deny('Published games cannot open external windows',409);
 return html;
}
// Advisory source signals only: presence cannot establish behavior at any viewport.
function gameQualityDiagnostics(html){
 if(typeof html!=='string')return {kind:'static-advisory',hints:['Source was unavailable for inspection.'],runtimeVerified:false,verifiedRewards:false};
 const markup=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'');
 const styles=[...markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map(a=>a[1]).join('\n');
 const viewport=[...markup.matchAll(/<meta\b[^>]*>/gi)].some(([tag])=>/\bname\s*=\s*(?:"viewport"|'viewport'|viewport(?=[\s/>]))/i.test(tag)&&/width\s*=\s*device-width/i.test(tag));
 const responsive=/@media\b|@container\b|\b(?:dvh|svh|vmin)\b|\d(?:dvh|svh|vmin)\b|\b(?:clamp|minmax)\s*\(/i.test(styles);
 const controls=/<button\b|<input\b|\brole\s*=\s*["']button["']/i.test(markup);
 const hints=[];
 if(!viewport)hints.push('Add a device-width viewport meta tag.');
 if(!responsive)hints.push('Review layout at small portrait, tablet and short landscape sizes.');
 if(!controls)hints.push('Review keyboard access and provide clearly labelled touch controls.');
 return {kind:'static-advisory',hints,runtimeVerified:false,verifiedRewards:false};
}
function rejectEmbeddedNavigation(html,status){
 const markup=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'');
 if(/<(?:base|iframe|frame|portal|object|embed|form)\b/i.test(markup)||/<meta\b[^>]*\bhttp-equiv\s*=\s*(?:"refresh"|'refresh'|refresh(?=[\s/>]))/i.test(markup))deny('Use a self-contained game without embedded documents, forms, or page redirects',status);
}
function validateGeneratedSource(value){
 let html;
 try{html=validatePublicationSource(value)}
 catch(error){if(error.status===409)deny(error.message,502);throw error;}
 rejectEmbeddedNavigation(html,502);
 const scripts=[...html.replace(/<!--[^]*?-->/g,'').matchAll(/<script\b([^>]*)>([^]*?)<\/script\s*>/gi)];
 const executable=scripts.filter(([,attrs,code])=>!attrs.trim()&&code.trim());
 if(!executable.length||executable.length!==scripts.length)deny('AI output must include self-contained inline game JavaScript',502);
 try{for(const [,,code] of executable)new Script(code)}
 catch{deny('AI output contains invalid JavaScript',502)}
 return html;
}
function validateNewPublicationSource(value){
 try{return validateGeneratedSource(value)}catch(e){if(e?.status===502)deny(e.message,409);throw e;}
}
async function generate(provider,prompt,current,env=process.env,fetcher=fetch){
 if(!configured(env)[provider]||!cap(provider,env))deny('AI provider is not configured',503);
 const instruction=buildGameInstruction(prompt);
 const geminiTimeout=Math.min(28000,Math.max(8000,Number(env.MOG_GEMINI_REQUEST_TIMEOUT_MS)||26000));
 let response;
 try{
  if(provider==='gemini'){
   response=await fetcher('https://generativelanguage.googleapis.com/v1beta/models/'+env.MOG_GEMINI_MODEL+':generateContent',{method:'POST',redirect:'error',signal:AbortSignal.timeout(geminiTimeout),headers:{'x-goog-api-key':env.MOG_GEMINI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:instruction+(current?'\nExisting HTML to refine:\n'+current:'')}]}],generationConfig:{maxOutputTokens:current?12000:8192,...(/^gemini-3\./.test(env.MOG_GEMINI_MODEL)?{thinkingConfig:{thinkingLevel:'LOW',includeThoughts:false}}:{})}})});
  }else{
   response=await fetcher('https://janusengine.com/api/v1/tools/code.game',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+env.MOG_JANUS_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({prompt:instruction,engine:'canvas',model:provider==='janus-pro'?'pro':'fast',...(current?{current_html:current}:{})})});
  }
  if(!response.ok){const status=Number(response.status);const code=Number.isInteger(status)&&status>=400&&status<=599?status:null;const error=new RequestError(providerFailure(code)+(code?' (HTTP '+code+')':''),502);error.providerHttpStatus=code;throw error;}
  const raw=await response.text();if(Buffer.byteLength(raw)>600000)deny('AI response too large',502);const result=JSON.parse(raw);
  if(provider==='gemini'&&result.candidates?.[0]?.finishReason==='MAX_TOKENS')deny('Gemini output was truncated (MAX_TOKENS)',502);
  const html=provider==='gemini'?result.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('').replace(/^\s*```(?:html)?\s*|\s*```\s*$/gi,''):result.html;
  return {html:validateSource(html),model:provider==='gemini'?env.MOG_GEMINI_MODEL:provider};
 }catch(e){if(e.status===502)throw e;if(e.name==='TimeoutError'||e.name==='AbortError'){const err=new RequestError('AI provider timed out',502);err.providerFailureKind='timeout';throw err;}deny('AI provider response could not be processed',502)}
}
function providerFailure(status){
 if(status===400)return 'Provider rejected the generation request';
 if(status===401||status===403)return 'Provider key or access was rejected';
 if(status===402)return 'Provider credits exhausted';
 if(status===404)return 'Provider model or endpoint unavailable';
 if(status===422)return 'Provider declined the prompt';
 if(status===429)return 'Provider rate limit or quota reached';
 if(status===503)return 'Provider overloaded or temporarily unavailable';
 if(status===500)return 'Provider internal error';
 if(status===502||status===504)return 'Provider gateway error';
 if(status===408)return 'Provider request timed out';
 return 'Provider temporarily unavailable';
}
async function probeProviders(env=process.env,fetcher=fetch){
 const probe=async(name,url,headers)=>{
  if(!url)return {status:'not_configured'};
  try{const r=await fetcher(url,{method:'GET',headers,signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)return {status:'error',httpStatus:r.status,detail:providerFailure(r.status)};
   const data=await r.json();
   if(name==='gemini')return {status:'ok',supportsGeneration:Array.isArray(data.supportedGenerationMethods)&&data.supportedGenerationMethods.includes('generateContent')};
   return {status:'ok',credits:Number.isFinite(data.credits)&&data.credits>=0?data.credits:null};
  }catch{return {status:'error',detail:'Connection or response failed'}}
 };
 const gemini=env.MOG_GEMINI_API_KEY&&/^[a-zA-Z0-9.-]{1,80}$/.test(env.MOG_GEMINI_MODEL||'')?'https://generativelanguage.googleapis.com/v1beta/models/'+env.MOG_GEMINI_MODEL:null;
 const [g,j]=await Promise.all([probe('gemini',gemini,{'x-goog-api-key':env.MOG_GEMINI_API_KEY||''}),probe('janus',env.MOG_JANUS_API_KEY?'https://janusengine.com/api/v1/me':null,{Authorization:'Bearer '+(env.MOG_JANUS_API_KEY||'')})]);
 return {gemini:g,janus:j};
}
module.exports={PRICES,configured,cap,fallbackGeminiModel,validateSource,validatePublicationSource,validateGeneratedSource,validateNewPublicationSource,gameQualityDiagnostics,generate,probeProviders};
