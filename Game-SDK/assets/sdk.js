(function(){
'use strict';
const gameId='afterglow-runner';
const events=new Set(['session:init','session:start','score:update','session:end','session:pause','session:resume','session:exit','level:complete','achievement:earned','reward:eligible']);
let context=null;
const scope=value=>typeof value==='string'&&/^[a-z0-9_:-]{1,128}$/i.test(value);
const progressKey=()=>context?.player?'kiro:sdk:progress:'+context.player+':'+context.gameId:null;
window.PreviewGameSDK=Object.freeze({
  init({gameId,session,player}) {
    if(!scope(gameId)||(!scope(String(session))))return null;
    context=Object.freeze({gameId,session,player:scope(player)?player:null});
    this.emit('session:init',{gameId,session});return this.session();
  },
  session(){return context?{gameId:context.gameId,session:context.session,signedIn:!!context.player}:null;},
  saveProgress({score=0,level=0}={}){
    const key=progressKey();
    if(!key||!Number.isSafeInteger(score)||score<0||score>1000000||!Number.isSafeInteger(level)||level<0||level>10000)return false;
    try{localStorage.setItem(key,JSON.stringify({score,level}));return true}catch{return false}
  },
  loadProgress(){const key=progressKey();if(!key)return null;try{return JSON.parse(localStorage.getItem(key))}catch{return null}},
  emit(type, detail={}) {
    if(!events.has(type)) return;
    const payload={gameId:context?.gameId||gameId,session:context?.session,...detail,type};
    window.dispatchEvent(new CustomEvent('preview-game-event',{detail:payload}));
    if(typeof window.gameHost?.postMessage==='function') window.gameHost.postMessage(JSON.stringify(payload));
  }
});
})();