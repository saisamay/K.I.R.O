'use strict';

window.createKiroCallController = function ({
 api, element, button, icon, avatar, gameDialog, shell, available, loadSdk,
 getAccount, getEpoch, canRouteAudio, onHistoryChanged, isCallScreen=()=>false
}) {
 const labels = {
  contacting:'Contacting…', ringing:'Ringing…', incoming:'Incoming call',
  accepting:'Accepting…', connecting:'Connecting…', connected:'Connected',
  reconnecting:'Reconnecting…', declined:'Call declined', cancelled:'Call cancelled',
  missed:'Missed call', unanswered:'No one joined', failed:'Call could not connect', ended:'Call ended'
 };
 const terminal = new Set(['declined','cancelled','missed','unanswered','ended']);
 let session=null, panel=null, activeRoom=null, microphone=null, mediaPromise=null, timer=null, poll=null;
 let serial=0, phase='idle', minimized=false, speaker=false, busy=false, detail='', trigger=null;
 let connectedAt=0, backendMediaAttempts=0, nextMediaCheck=0, localMediaReady=false, nativeRinging=false, cameraBusy=false;
 let nativeRingtone=false, androidForegroundSignal=false, nativeAudioActive=false, ringContext=null, ringTimer=null;
 let lastDismissed=null, startOperation=null;
 const localTracks=new Map(), remoteTracks=new Map();
 const args=s=>({userId:s.peerUid,callId:s.id});
 const isCurrent=(id,room)=>id===serial&&(!room||activeRoom===room);
 const mediaActive=()=>!!activeRoom||!!microphone;
 function bridge(type,data={}) {
  window.gameHost?.postMessage(JSON.stringify({type,...data}));
 }
 function clockText(ms) {
  const seconds=Math.max(0,Math.floor(ms/1000));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 }
 function stopRing() {
  if(nativeRinging){bridge('call:ringtone',{enabled:false});nativeRinging=false;}
  clearInterval(ringTimer);ringTimer=null;
  if(ringContext){ringContext.close().catch(()=>{});ringContext=null;}
 }
 function startRing() {
  if(nativeRingtone){if(!nativeRinging){bridge('call:ringtone',{enabled:true});nativeRinging=true;}return;}
  const Audio=window.AudioContext;
  if(!Audio||ringContext||document.hidden)return;
  const context=new Audio();ringContext=context;
  const pulse=()=>{
   if(context.state!=='running')return;
   for(const offset of [0,.24]){
    const wave=context.createOscillator(),volume=context.createGain(),time=context.currentTime+offset;
    wave.frequency.value=460;volume.gain.setValueAtTime(.07,time);
    volume.gain.exponentialRampToValueAtTime(.001,time+.18);
    wave.connect(volume).connect(context.destination);wave.start(time);wave.stop(time+.19);
   }
  };
  context.resume().then(()=>{if(ringContext!==context)return;pulse();ringTimer=setInterval(pulse,1800);}).catch(()=>{});
 }
 function stopMedia() {
  stopRing();clearInterval(timer);timer=null;cameraBusy=false;
  if(nativeAudioActive){nativeAudioActive=false;bridge('call:audio-session',{active:false});}
  else if(speaker)bridge('call:audio-route',{speaker:false});
  speaker=false;
  const room=activeRoom;activeRoom=null;
  microphone?.stop();microphone=null;
  remoteTracks.clear();localTracks.clear();
  room?.disconnect().catch(()=>{});
  panel?.stage.replaceChildren();
  mediaPromise=null;localMediaReady=false;
 }
 function close() {
  serial++;
  if(session?.id&&!terminal.has(phase))lastDismissed=session.id;
  stopMedia();session=null;phase='idle';detail='';minimized=false;connectedAt=0;busy=false;
  panel?.root.remove();panel=null;
  place();
  if(trigger?.isConnected&&!trigger.closest('[inert]'))trigger.focus({preventScroll:true});
  trigger=null;startOperation=null;
 }
 function place() {
  const expanded=!!panel&&!minimized;
  const sheet=document.querySelector('.kiro-sheet[open]');
  shell.inert=expanded||!gameDialog.hidden||!!sheet;
  gameDialog.inert=expanded||!!sheet;
  if(sheet)sheet.inert=expanded;
  if(panel){panel.root.inert=!!sheet&&minimized;panel.root.classList.toggle('call-sheet-behind',!!sheet&&minimized);}
  const dockedInGame=!!panel&&minimized&&!gameDialog.hidden;
  gameDialog.classList.toggle('call-dock-visible',dockedInGame);
  document.body.classList.toggle('kiro-call-docked-in-game',dockedInGame);
 }
 function control(label,symbol,action,style='',pressed) {
  const node=button('',action,'call-control '+style);
  node.append(icon(symbol),element('span',label));
  if(pressed!==undefined)node.setAttribute('aria-pressed',String(pressed));
  return node;
 }
 function notice(text='',code='') {
  detail=text;
  if(panel){
   panel.detail.textContent=text;
   panel.detail.hidden=!text;
   if(code)panel.root.dataset.mediaStage=code;
  }
 }
 function setPhase(next) {
  if(!session)return;
  const changed=phase!==next;
  phase=next;
  if(next==='incoming')startRing();else stopRing();
  if(changed)notice();
  render();
 }
 function back() {
  if(!panel||minimized)return false;
  if(terminal.has(phase)){close();return true;}
  minimize();return true;
 }
 function minimize() {
  if(!panel||terminal.has(phase))return;
  minimized=true;render();panel.controls.querySelector('button')?.focus({preventScroll:true});
 }
 function expand() {
  minimized=false;render();panel.title.focus({preventScroll:true});
 }
 function ensurePanel() {
  if(panel)return;
  const root=element('section','','kiro-call'),top=element('header','','call-header');
  const title=element('h2','','call-heading');title.id='kiro-call-title';title.tabIndex=-1;
  const tag=element('p','Kiro Connect','call-brand');
  const stage=element('div','','call-stage'),identity=element('div','','call-identity');
  const name=element('h3','','call-name'),status=element('p','','call-status'),duration=element('time','','call-duration'),warning=element('p','','call-detail');
  status.setAttribute('role','status');warning.setAttribute('role','status');
  const controls=element('footer','','call-controls');
  const dock=element('div','','call-dock-controls');
  identity.append(name,status,duration,warning);root.append(top,title,tag,stage,identity,controls,dock);document.body.append(root);
  panel={root,top,title,stage,identity,name,status,duration,detail:warning,controls,dock};
  root.setAttribute('aria-labelledby',title.id);
  root.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&back()){e.preventDefault();return;}
   if(e.key!=='Tab'||minimized)return;
   const buttons=[...root.querySelectorAll('button:not([disabled])')].filter(n=>n.getClientRects().length);
   if(!buttons.length)return;
   if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===title)){e.preventDefault();buttons.at(-1).focus();}
   else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}
  });
 }
 function updateDuration() {
  if(!panel)return;
  const end=session?.endedAt||Date.now();
  panel.duration.hidden=!connectedAt;
  if(connectedAt)panel.duration.textContent=clockText(end-connectedAt);
 }
 function render() {
  if(!session)return;
  const fresh=!panel;
  ensurePanel();
  const {root,top,title,name,identity,status,controls,dock,detail:warning}=panel;
  const video=session.type==='video',isTerminal=terminal.has(phase),room=activeRoom;
  const focused=document.activeElement,focusedLabel=focused?.closest?.('.kiro-call')?focused.textContent:null;
  if(isTerminal)minimized=false;
  root.classList.toggle('call-minimized',minimized);
  root.classList.toggle('call-has-video',[...remoteTracks.values()].some(t=>t.kind==='video'&&t.node&&!t.muted));
  root.classList.toggle('call-has-local-video',[...localTracks.values()].some(t=>t.kind==='video'&&t.node&&!t.muted));
  root.dataset.phase=phase;root.setAttribute('role',minimized?'region':'dialog');
  if(minimized)root.removeAttribute('aria-modal');else root.setAttribute('aria-modal','true');
  title.textContent=video?'Video call':'Voice call';
  name.textContent=session.peer?.name||session.peerName||'Kiro friend';
  if(!identity.firstElementChild.classList.contains('call-avatar')||identity.dataset.avatar!==(session.peer?.avatar||'')||identity.dataset.name!==name.textContent){
   const image=avatar(name.textContent,session.peer?.avatar);
   image.classList.add('call-avatar');
   if(identity.firstElementChild.classList.contains('call-avatar'))identity.firstElementChild.remove();
   identity.prepend(image);identity.dataset.avatar=session.peer?.avatar||'';identity.dataset.name=name.textContent;
  }
  status.textContent=phase==='incoming'?(video?'Incoming video call':'Incoming voice call'):labels[phase];
  if(phase==='connected'&&video&&!root.classList.contains('call-has-video'))status.textContent='Connected · Remote camera off or unavailable';
  warning.textContent=detail;warning.hidden=!detail;
  updateDuration();
  top.replaceChildren();controls.replaceChildren();dock.replaceChildren();
  if(!isTerminal)top.append(control('Minimize','down',minimize,'call-top-action'));
  if(isTerminal){
   controls.append(control('Close','close',close));
   if(['unanswered','missed','declined','ended'].includes(phase)){
    controls.append(control('Call again','phone',()=>{
     const old=session,peer=old.peer||{uid:old.peerUid,name:old.peerName};
     close();return start(peer,old.type);
    },'call-primary'));
   }
  }else if(phase==='incoming'){
   controls.append(control('Decline','hangup',()=>accept(false),'call-danger'),control('Accept','phone',()=>accept(true),'call-primary'));
  }else if(phase==='accepting'){
   controls.append(control('End','hangup',()=>end(),'call-danger'));
  }else if(phase==='contacting'||phase==='ringing'){
   controls.append(control('Cancel','hangup',()=>end(),'call-danger'));
  }else if(phase==='failed'){
   controls.append(control('Retry','activity',retry,'call-primary'),control('End','hangup',()=>end(true),'call-danger'));
  }else{
   if(room&&localMediaReady){
    const muted=!room.localParticipant.isMicrophoneEnabled;
    if(video){
     const camera=room.localParticipant.isCameraEnabled;
     const cam=control(camera?'Camera off':'Camera on','video',toggleCamera,'',camera);
     cam.disabled=cameraBusy;controls.append(cam);
     if(camera)controls.append(control('Switch camera','refresh',switchCamera));
    }
    controls.append(control(muted?'Unmute':'Mute','mic',toggleMic,'',muted));
    if(canRouteAudio())controls.append(control(speaker?'Speaker off':'Speaker on','speaker',toggleSpeaker,'',speaker));
    if(!room.canPlaybackAudio)controls.append(control('Enable audio','speaker',enableAudio,'call-primary'));
   }
   controls.append(control('End','hangup',()=>end(),'call-danger'));
  }
  dock.append(control('Expand','up',expand,'call-dock-expand'));
  if(phase==='incoming')dock.append(control('Accept','phone',()=>accept(true),'call-primary'),control('Decline','hangup',()=>accept(false),'call-danger'));
  else {
   if(phase==='connected'&&room)dock.append(control(room.localParticipant.isMicrophoneEnabled?'Mute':'Unmute','mic',toggleMic));
   dock.append(control('End','hangup',()=>end(),'call-danger'));
  }
  place();
  if(fresh&&!minimized)title.focus({preventScroll:true});
  else if(focusedLabel&&!focused?.isConnected){
   const target=[...(minimized?dock:root).querySelectorAll('button')].find(n=>n.textContent===focusedLabel&&n.getClientRects().length);
   if(target)target.focus({preventScroll:true});
  }
 }
 async function resolveAvatar(call,revision) {
  const peer=call.peer;
  if(peer?.avatar)return;
  try{
   const result=await api('profile-overview',{userId:call.peerUid});
   if(!isCurrent(revision)||session?.id!==call.id)return;
   session.peer={uid:call.peerUid,name:result.profile?.name||peer?.name||call.peerName,avatar:result.avatar};
   render();
  }catch{}
 }
 function update(call,terminalCall) {
  if(!call){
   if(terminalCall?.id&&terminalCall.id===session?.id&&!['ringing','active'].includes(terminalCall.status)&&!terminal.has(phase))finish(terminalCall);
   return;
  }
  if(call.id===lastDismissed||terminal.has(phase)&&call.id===session?.id)return;
  if(call.id!==session?.id){
   if(startOperation&&phase==='contacting')return;
   if(session)close();
   serial++;trigger=document.activeElement;session=call;connectedAt=0;backendMediaAttempts=0;nextMediaCheck=0;
   if(call.status==='ringing'&&call.incoming)setPhase('incoming');
   else if(call.status==='ringing')setPhase(call.ringingAt?'ringing':'contacting');
   else {setPhase('failed');notice('This call is already open. Retry here to connect.','resume');}
   resolveAvatar(call,serial);return;
  }
  const peer=session.peer;
  session={...session,...call,peer};
  if(call.status==='active'){
   if(['contacting','ringing','incoming','accepting'].includes(phase))join();
  }else if(call.status==='ringing'&&!call.incoming&&['contacting','ringing'].includes(phase))setPhase(call.ringingAt?'ringing':'contacting');
 }
 function finish(call,override) {
  serial++;stopMedia();busy=false;backendMediaAttempts=0;nextMediaCheck=0;
  session={...session,...call};minimized=false;
  if(session.connectedAt)connectedAt=session.connectedAt;
  lastDismissed=session.id;
  const reason=session.endReason;
  const next=override||(reason==='decline'?'declined':reason==='cancelled'?'cancelled':
   reason==='failed'||reason==='relationship_changed'?'ended':
   session.status==='missed'?(session.incoming?'missed':'unanswered'):
   reason==='expired'&&!connectedAt?'unanswered':'ended');
  setPhase(next);onHistoryChanged();
 }
 async function requestStart() {
  if(!startOperation||busy)return;
  const operation=startOperation,revision=serial;
  busy=true;setPhase('contacting');
  try{
   const result=await api('call-start',operation);
   if(!isCurrent(revision)){
    if(result.call?.id&&['ringing','active'].includes(result.call.status)){
     lastDismissed=result.call.id;await api('call-end',args(result.call)).catch(()=>{});
    }
    return;
   }
   if(!result.call?.id)throw Error('The call could not be created.');
   const peer=session.peer;
   startOperation=null;session={...result.call,peer};
   if(!['ringing','active'].includes(session.status)){finish(session);return;}
   if(!peer?.avatar)resolveAvatar(session,revision);
   onHistoryChanged();
   if(session.status==='active')join();else setPhase(session.ringingAt?'ringing':'contacting');
  }catch(e){
   if(isCurrent(revision)){setPhase('failed');notice(e.message||'Unable to contact your friend. Try again.','call-start');}
  }finally{if(isCurrent(revision))busy=false;}
 }
 async function start(peer,type) {
  const reason=available();if(reason)throw Error(reason);
  if(session&&!terminal.has(phase))throw Error('Finish the current call first.');
  if(session)close();
  trigger=document.activeElement;serial++;connectedAt=0;backendMediaAttempts=0;nextMediaCheck=0;
  session={type,peerUid:peer.uid,peerName:peer.name,peer,incoming:false};
  startOperation={userId:peer.uid,type,operationId:crypto.randomUUID()};
  return requestStart();
 }
 async function accept(yes) {
  if(phase!=='incoming'||busy||!session)return;
  const call=session,revision=serial;
  busy=true;setPhase('accepting');
  try{
   const result=await api('call-answer',{...args(call),accept:yes});
   if(!isCurrent(revision))return;
   if(yes&&result.call?.status==='active'){
    session={...session,...result.call};join();
   }else if(!yes){lastDismissed=call.id;close();onHistoryChanged();}
   else finish(result.call||call);
  }catch(e){
   if(isCurrent(revision)){setPhase('incoming');notice(e.message,'call-answer');}
  }finally{if(isCurrent(revision))busy=false;}
 }
 async function end(failed=false) {
  if(!session||terminal.has(phase))return;
  const old=session,wasConnecting=!!startOperation&&!old.id;
  finish({...old,endedAt:Date.now()},['contacting','ringing','incoming'].includes(phase)?'cancelled':'ended');
  if(wasConnecting){startOperation=null;return;}
  if(!old.id)return;
  const shown=session;
  try{
   const result=await api('call-end',{...args(old),...(failed?{failed:true}:{})});
   if(session===shown&&result.call){session={...shown,...result.call};updateDuration();}
   onHistoryChanged();
  }catch{if(session===shown)notice('Media stopped. Call status could not sync.','call-end');}
 }
 function mediaFailure(error,device) {
  if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error?.name))return 'Access to the '+device+' was denied. Allow it in device settings, then retry.';
  if(['NotFoundError','DevicesNotFoundError'].includes(error?.name))return 'No '+device+' was found on this device.';
  if(['NotReadableError','TrackStartError','AbortError'].includes(error?.name))return 'The '+device+' could not start. Close other apps using it, then retry.';
  return 'Could not start the '+device+'. Try again.';
 }
 function checkBackendMedia() {
  if(!session?.id||!connectedAt||session.connectedAt||backendMediaAttempts>=3||Date.now()<nextMediaCheck)return;
  const current=serial;
  backendMediaAttempts++;nextMediaCheck=Date.now()+3500;
  api('call-media-ready',args(session)).then(result=>{
   if(!isCurrent(current)||!result.connectedAt)return;
   session.connectedAt=result.connectedAt;
  }).catch(()=>{});
 }
 function mediaState(room,revision) {
  if(!isCurrent(revision,room)||!localMediaReady)return;
  if(room.state==='reconnecting'){setPhase('reconnecting');return;}
  if(room.state!=='connected')return;
  if(phase==='reconnecting')setPhase('connecting');
  if(!room.remoteParticipants.size){
   if(phase==='connected')setPhase('connecting');
   notice('Waiting for your friend to connect.','remote-participant');return;
  }
  if(!remoteTracks.size){notice('Waiting for media from your friend.','remote-media');return;}
  if(!connectedAt)connectedAt=Date.now();
  if(!timer){timer=setInterval(()=>{updateDuration();checkBackendMedia();},1000);checkBackendMedia();}
  setPhase('connected');
 }
 function attach(track,publication,local=false) {
  if(!panel||!track||local&&track.kind!=='video')return;
  const tracks=local?localTracks:remoteTracks;
  if(tracks.has(track))return;
  const node=track.attach();
  node.autoplay=true;node.playsInline=true;node.muted=local;
  node.className=local?'call-local-track':'call-remote-track';
  node.setAttribute('aria-label',local?'Your camera':'Remote '+track.kind);
  tracks.set(track,{node,kind:track.kind,muted:publication?.isMuted===true});
  panel.stage.append(node);
  render();
 }
 function detach(track,local=false) {
  const tracks=local?localTracks:remoteTracks;
  if(!tracks.delete(track))return;
  track.detach().forEach(node=>node.remove());
  render();
 }
 function onTrackMuted(publication,muted) {
  for(const tracks of [remoteTracks,localTracks]){
   const entry=tracks.get(publication.track);
   if(entry){entry.muted=muted;entry.node.classList.toggle('call-track-muted',muted);}
  }
  render();
 }
 function join() {
  if(!session?.id||session.status!=='active'||mediaPromise||activeRoom)return;
  const revision=serial,call=session;
  setPhase('connecting');
  mediaPromise=(async()=>{
   let track=null,room=null,stage='permission';
   try{
    notice('Waiting for microphone permission…','microphone-request');
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
    track=stream.getAudioTracks()[0];if(!track)throw Error('No microphone was acquired.');
    if(!isCurrent(revision))return;
    if(document.hidden){setPhase('failed');notice('Return to the call and retry the microphone.','background');return;}
    microphone=track;
    if(androidForegroundSignal&&canRouteAudio()){nativeAudioActive=true;bridge('call:audio-session',{active:true});}
    stage='sdk';notice('Loading calling…','sdk');
    const lk=await loadSdk();if(!isCurrent(revision))return;
    stage='token';notice('Authorizing media…','token');
    const ticket=await api('call-token',args(call));if(!isCurrent(revision))return;
    stage='connection';notice('Connecting to your friend…','room');
    room=new lk.Room({adaptiveStream:true,dynacast:true});activeRoom=room;
    const event=lk.RoomEvent;
    const guarded=fn=>(...values)=>{if(isCurrent(revision,room))fn(...values);};
    room.on(event.TrackSubscribed,guarded((t,p)=>{attach(t,p);mediaState(room,revision);}))
     .on(event.TrackUnsubscribed,guarded(t=>{detach(t);mediaState(room,revision);}))
     .on(event.LocalTrackPublished,guarded(p=>attach(p.track,p,true)))
     .on(event.LocalTrackUnpublished,guarded(p=>detach(p.track,true)))
     .on(event.TrackMuted,guarded(p=>onTrackMuted(p,true)))
     .on(event.TrackUnmuted,guarded(p=>onTrackMuted(p,false)))
     .on(event.ParticipantConnected,guarded(()=>mediaState(room,revision)))
     .on(event.ParticipantDisconnected,guarded(()=>mediaState(room,revision)))
     .on(event.AudioPlaybackStatusChanged,guarded(render))
     .on(event.Reconnecting,guarded(()=>setPhase('reconnecting')))
     .on(event.Reconnected,guarded(()=>mediaState(room,revision)))
     .on(event.Disconnected,guarded(()=>{
      stopMedia();setPhase('failed');notice('The media connection closed. Retry to reconnect.','disconnected');
     }));
    await room.connect(ticket.url,ticket.token);if(!isCurrent(revision,room))return;
    stage='publication';notice('Enabling your microphone…','microphone-publish');
    await room.localParticipant.publishTrack(track,{source:lk.Track.Source.Microphone});
    if(!isCurrent(revision,room))return;
    // The controller retains the native track as an additional cleanup guard.
    track=null;localMediaReady=true;
    room.startAudio().catch(()=>{if(isCurrent(revision,room))render();});
    mediaState(room,revision);render();
   }catch(e){
    if(isCurrent(revision)){
     stopMedia();setPhase('failed');
     notice(stage==='permission'?mediaFailure(e,'microphone'):stage==='sdk'?'Calling could not load. Try again.':
      stage==='token'?'Call authorization failed. Retry if the call is still active.':stage==='publication'?'Your microphone could not be sent. Try again.':
      'The call could not connect. Check your network and try again.',stage);
    }
   }finally{
    track?.stop();
    if(isCurrent(revision))mediaPromise=null;
   }
  })();
 }
 function retry() {if(startOperation)return requestStart();return join();}
 async function toggleMic() {
  const room=activeRoom;
  if(!room||!localMediaReady)return;
  try{await room.localParticipant.setMicrophoneEnabled(!room.localParticipant.isMicrophoneEnabled);if(activeRoom===room)render();}
  catch{if(activeRoom===room)notice('Could not change your microphone. Try again.','microphone-toggle');}
 }
 async function toggleCamera() {
  const room=activeRoom;
  if(!room||session?.type!=='video'||cameraBusy)return;
  cameraBusy=true;notice();render();
  try{await room.localParticipant.setCameraEnabled(!room.localParticipant.isCameraEnabled);}
  catch(e){if(activeRoom===room)notice(mediaFailure(e,'camera')+' You can continue with audio.','camera-permission');}
  finally{if(activeRoom===room){cameraBusy=false;render();}}
 }
 async function switchCamera() {
  const room=activeRoom,track=room?.localParticipant.getTrackPublication('camera')?.track;
  if(!track||cameraBusy)return;
  cameraBusy=true;notice();render();
  try{const facing=track.mediaStreamTrack.getSettings().facingMode;await track.restartTrack({facingMode:{exact:facing==='environment'?'user':'environment'}});}
  catch{if(activeRoom===room)notice('The other camera is unavailable.','camera-switch');}
  finally{if(activeRoom===room){cameraBusy=false;render();}}
 }
 function toggleSpeaker() {bridge('call:audio-route',{speaker:!speaker});}
 function updateSpeaker(enabled) {if(session&&activeRoom){speaker=enabled===true;render();}}
 async function enableAudio(){try{await activeRoom?.startAudio();render();}catch{notice('Audio playback is still blocked. Check your device volume and retry.','audio-playback');}}
 let resumePoll=null;
 function startPolling(epoch){
  clearTimeout(poll);
  let pending=false,misses=0;
  const tick=async()=>{
   if(epoch!==getEpoch()||!getAccount()||pending||document.hidden)return;
   pending=true;
   try{
    if(!available()&&!busy){
     const current=serial,result=await api('call-current',{});
     if(epoch===getEpoch()&&isCurrent(current)&&!busy)update(result.call,result.terminal);
     misses=0;
    }
   }catch{misses=Math.min(3,misses+1)}finally{
    pending=false;
    if(epoch===getEpoch()&&!document.hidden){
     const active=session&&!terminal.has(phase);
     const delay=active?5500:isCallScreen()?6500:Math.min(30000,11000+misses*6500);
     poll=setTimeout(tick,delay);
    }
   }
  };
  resumePoll=()=>{clearTimeout(poll);misses=0;if(!pending)tick()};
  poll=setTimeout(tick,400);
 }
 function clear(){resumePoll=null;clearTimeout(poll);poll=null;close();lastDismissed=null;}
 function background(){if(mediaActive()||mediaPromise||cameraBusy&&session)end();else stopRing();}
 function setNativeLifecycle(){nativeRingtone=true;androidForegroundSignal=true;}
 function nativeStopped(){background();}
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(poll);if(!androidForegroundSignal)background()}
  else {resumePoll?.();if(phase==='incoming')startRing()}
 });
 window.addEventListener('pagehide',clear);
 return {start,back,place,clear,startPolling,updateSpeaker,setNativeLifecycle,nativeStopped,isBusy:()=>!!session&&!terminal.has(phase)};
};
