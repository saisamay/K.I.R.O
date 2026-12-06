(function(root){
'use strict';
const themes=['neon','forest','sunset','ice'];
const defaults=Object.freeze({theme:'neon',speed:220,spawnMs:1450,jumps:1});
const bounds={speed:[145,390],spawnMs:[850,2150],jumps:[1,2]};
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function patchConfig(current, patch){
  const next={};
  for(const name of Object.keys(defaults)){
    const safe=(name==='theme'?themes.includes(current?.[name]):Number.isFinite(current?.[name]))?current[name]:defaults[name];
    if(name==='theme') next.theme=themes.includes(patch?.theme)?patch.theme:safe;
    else next[name]=clamp(Math.round(Number.isFinite(patch?.[name])?patch[name]:safe),...bounds[name]);
  }
  return next;
}
function interpret(prompt,current){
 const p=String(prompt).toLowerCase();
 const c=patchConfig(current,{}), patch={};
 for(const [theme, pattern] of Object.entries({forest:/\b(forest|jungle|woods)\b/,sunset:/\b(sunset|desert|orange)\b/,ice:/\b(ice|snow|winter)\b/,neon:/\b(neon|purple|cyberpunk)\b/})) if(pattern.test(p)) patch.theme=theme;
 if(/\b(single|one|no double)[ -]?(jumps?|jumping)\b/.test(p)) patch.jumps=1;
 else if(/\b(double|two)[ -]?(jumps?|jumping)\b/.test(p)) patch.jumps=2;
 if(/\b(easy|beginner|relaxed)\b/.test(p)) Object.assign(patch,{speed:165,spawnMs:1950});
 if(/\b(hard|harder|expert)\b/.test(p)) Object.assign(patch,{speed:315,spawnMs:1050});
 if(/\b(faster|speed up|quicker)\b/.test(p)) patch.speed=c.speed+55;
 if(/\b(slower|slow down)\b/.test(p)) patch.speed=c.speed-45;
 if(/\b(more frequent|more obstacles|denser)\b/.test(p)) patch.spawnMs=c.spawnMs-240;
 if(/\b(less frequent|fewer obstacles|more space)\b/.test(p)) patch.spawnMs=c.spawnMs+240;
 return {config:patchConfig(c,patch),recognized:Object.keys(patch).length>0};
}
 const api={defaults,bounds,themes,patchConfig,interpret};
 if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.RunnerConfig=api;
})(globalThis);