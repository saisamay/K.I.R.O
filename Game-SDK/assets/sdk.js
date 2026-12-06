(function(){
'use strict';
const gameId='afterglow-runner';
window.PreviewGameSDK=Object.freeze({
  emit(type, detail={}) {
    if(!['session:start','score:update','session:end','session:pause','session:resume'].includes(type)) return;
    const payload={gameId,...detail,type};
    window.dispatchEvent(new CustomEvent('preview-game-event',{detail:payload}));
    if(typeof window.gameHost?.postMessage==='function') window.gameHost.postMessage(JSON.stringify(payload));
  }
});
})();