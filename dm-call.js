import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { collection, doc, addDoc, onSnapshot, query, where, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

const startVoice=document.getElementById("dmVoiceCall"),startVideo=document.getElementById("dmVideoCall"),notifyButton=document.getElementById("dmCallNotifications"),voicePanel=document.getElementById("voicePanel"),callControls=document.getElementById("dmCallVoiceControls"),callVideos=document.getElementById("dmCallVideos"),status=document.getElementById("dmCallStatus"),remoteVideo=document.getElementById("dmCallRemoteVideo"),localVideo=document.getElementById("dmCallLocalVideo"),mute=document.getElementById("dmCallMute"),cam=document.getElementById("dmCallCamera"),share=document.getElementById("dmCallShare"),hang=document.getElementById("dmCallHangup");
let user=null,contact=null,activeRef=null,pc=null,local=null,screen=null,callListener=null,candidateListener=null,incomingListener=null,muted=false,camera=false,sharing=false,handledIncoming=null,remoteStream=null,ringCtx=null,ringTimer=null,callNotification=null,callStarting=false,ringingRequested=false;
const rtcConfig={iceServers:[{urls:"stun:stun.l.google.com:19302"}]};
function setStatus(t){if(status)status.textContent=t;}
async function unlockCallAudio(){
 try{
  if(!ringCtx)ringCtx=new(window.AudioContext||window.webkitAudioContext)();
  if(ringCtx.state==="suspended")await ringCtx.resume();
  if(ringingRequested&&!ringTimer)startRinging();
  return ringCtx.state==="running";
 }catch(e){console.warn("Could not unlock call audio:",e);return false;}
}
function stopRinging(){ringingRequested=false;if(ringTimer){clearInterval(ringTimer);ringTimer=null;}/* Keep the unlocked AudioContext alive so later incoming calls can ring too. Closing it here breaks every subsequent call because the page's audio-unlock gesture listener runs only once. */if(callNotification){callNotification.close();callNotification=null;}}
function startRinging(){ringingRequested=true;try{if(!ringCtx)ringCtx=new(window.AudioContext||window.webkitAudioContext)();if(ringCtx.state!=="running"){ringCtx.resume().catch(e=>console.warn("Call audio remains locked until a user gesture:",e));}const ring=()=>{if(!ringCtx||ringCtx.state!=="running")return;[440,480].forEach((f,i)=>{const o=ringCtx.createOscillator(),g=ringCtx.createGain();o.frequency.value=f;o.type="sine";g.gain.setValueAtTime(0.0001,ringCtx.currentTime+i*.22);g.gain.exponentialRampToValueAtTime(.09,ringCtx.currentTime+i*.22+.03);g.gain.exponentialRampToValueAtTime(.0001,ringCtx.currentTime+i*.22+.18);o.connect(g);g.connect(ringCtx.destination);o.start(ringCtx.currentTime+i*.22);o.stop(ringCtx.currentTime+i*.22+.2);});};ring();if(!ringTimer)ringTimer=setInterval(ring,2200);}catch(e){console.warn("Ringtone playback blocked",e);}}
async function enableCallNotifications(){
 if(!("Notification" in window)){setStatus("This browser does not support desktop notifications.");alert("This browser does not support desktop notifications.");return false;}
 if(Notification.permission==="granted"){setStatus("Desktop call notifications are enabled.");return true;}
 if(Notification.permission==="denied"){
  const msg="Notifications are blocked in your browser settings. In Edge, click the lock/site controls icon beside the address bar → Permissions for this site → Notifications → Allow. If Notifications isn't shown, open edge://settings/content/notifications, remove diamond-lounge.pages.dev from Block, then return here and reload.";
  setStatus(msg);alert(msg);return false;
 }
 try{const permission=await Notification.requestPermission();if(permission==="granted"){setStatus("Desktop call notifications enabled.");return true;}if(permission==="denied"){setStatus("Notifications were blocked. Allow them in Edge site settings, then reload.");}else{setStatus("Notification permission wasn't granted.");}return permission==="granted";}catch(e){console.warn("Notification permission request failed",e);setStatus("Couldn't request notification permission. Check browser site settings.");return false;}
}
function show(){if(voicePanel){voicePanel.hidden=false;voicePanel.style.pointerEvents="auto";voicePanel.style.position="relative";voicePanel.style.zIndex="12001";}if(callControls){callControls.hidden=false;callControls.style.pointerEvents="auto";}if(callVideos){callVideos.hidden=false;const stage=document.getElementById("remoteVideoGrid");if(stage&&callVideos.parentElement!==stage)stage.append(callVideos);}}
function clearListeners(){callListener?.();callListener=null;candidateListener?.();candidateListener=null;}
function teardown(){callStarting=false;closeIncomingCallPrompt(false);stopRinging();clearListeners();pc?.close();pc=null;local?.getTracks().forEach(t=>t.stop());local=null;screen?.getTracks().forEach(t=>t.stop());screen=null;remoteVideo.srcObject=null;localVideo.srcObject=null;activeRef=null;sharing=false;camera=false;muted=false;remoteStream=null;if(callControls)callControls.hidden=true;if(callVideos)callVideos.hidden=true;if(voicePanel&&!window.diamondVoiceControls?.getState?.().connected)voicePanel.hidden=true;if(mute){const label=mute.querySelector(".voice-control-label");if(label)label.textContent="Mute";else mute.textContent="Mute";}if(cam){const label=cam.querySelector(".voice-control-label");if(label)label.textContent="Camera on";else cam.textContent="Camera on";}if(share){const label=share.querySelector(".voice-control-label");if(label)label.textContent="Share screen";else {const label=share.querySelector(".voice-control-label");if(label)label.textContent="Share screen";else share.textContent="Share screen";}}}
function listenCandidates(ref,name){candidateListener?.();candidateListener=onSnapshot(collection(ref,name),snap=>snap.docChanges().forEach(async change=>{if(change.type==="added"&&pc){try{await pc.addIceCandidate(change.doc.data().candidate);}catch(e){console.warn("DM call ICE candidate:",e);}}}));}
function buildPeer(ref,name){pc=new RTCPeerConnection({iceServers:window.diamondVoiceIceServers||rtcConfig.iceServers});remoteStream=new MediaStream();if(remoteVideo)remoteVideo.srcObject=remoteStream;pc.ontrack=e=>{if(e.track&&!remoteStream.getTracks().some(t=>t.id===e.track.id))remoteStream.addTrack(e.track);};pc.onconnectionstatechange=()=>{const state=pc?.connectionState;if(state)setStatus(state==="connected"?"Connected":state==="failed"?"Connection failed — network relay may be needed":state);};pc.onicecandidate=e=>{if(e.candidate)addDoc(collection(ref,name),{candidate:e.candidate.toJSON()}).catch(console.error);};local?.getTracks().forEach(t=>pc.addTrack(t,local));return pc;}
async function startCall(type){if(callStarting||!user||user.isAnonymous||!contact||activeRef){if(user?.isAnonymous)setStatus("Private calls require a member account. Guests can join server voice channels for up to 30 minutes.");return;}callStarting=true;let stage="device permissions";try{if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){throw new Error("Device access unavailable. Use HTTPS and a supported browser.");}setStatus("Requesting device permissions…");local=await navigator.mediaDevices.getUserMedia({audio:true,video:type==="video"});if(localVideo)localVideo.srcObject=local;camera=type==="video";if(cam){const label=cam.querySelector(".voice-control-label");if(label)label.textContent=camera?"Camera off":"Camera on";else {const label=cam.querySelector(".voice-control-label");if(label)label.textContent=camera?"Camera off":"Camera on";else cam.textContent=camera?"Camera off":"Camera on";}}stage="creating private-call record";activeRef=doc(collection(db,"dmCalls"));const ref=activeRef;await setDoc(ref,{callerUid:user.uid,calleeUid:contact.uid,callerName:user.displayName||"Member",participants:[user.uid,contact.uid],callType:type,status:"ringing",createdAt:serverTimestamp()});stage="setting up WebRTC";show();setStatus("Calling "+(contact.displayName||"member")+"…");buildPeer(ref,"calleeCandidates");if(type==="audio")pc.addTransceiver("video",{direction:"sendrecv"});stage="saving call offer";const offer=await pc.createOffer();await pc.setLocalDescription(offer);await updateDoc(ref,{offer:{type:offer.type,sdp:offer.sdp}});listenCandidates(ref,"callerCandidates");callListener=onSnapshot(ref,s=>{const d=s.data();if(!d)return;if(["ended","declined"].includes(d.status)){setStatus(d.status==="declined"?"Call declined":"Call ended");setTimeout(teardown,1200);}else if(d.answer&&pc&&pc.signalingState==="have-local-offer"){void pc.setRemoteDescription(d.answer).catch(console.error);}});}catch(e){console.error("DM call start:",e);const reason=e?.name==="NotAllowedError"||e?.name==="PermissionDeniedError"?"Browser blocked microphone"+(type==="video"?" or camera":"")+" access. Click the lock/site-controls icon beside the address bar, set Microphone"+(type==="video"?" and Camera":"")+" to Allow, then reload.":e?.name==="NotFoundError"?"No usable "+(type==="video"?"camera or microphone":"microphone")+" was found. Connect a device and retry.":e?.name==="NotReadableError"?"Your microphone or camera is busy in another app. Close other apps or tabs using it and retry.":e?.name==="SecurityError"?"Device access was blocked by browser security. Open the site over HTTPS and allow device permissions.":e?.message||"Unknown device error.";alert("Private call failed ("+stage+"): "+reason);setStatus(reason);teardown();}}
async function acceptCall(ref,data){if(callStarting||!user||user.isAnonymous||activeRef)return;callStarting=true;try{contact={uid:data.callerUid,displayName:data.callerName||"Member"};activeRef=ref;local=await navigator.mediaDevices.getUserMedia({audio:true,video:data.callType==="video"});localVideo.srcObject=local;camera=data.callType==="video";if(cam)cam.textContent=camera?"Camera off":"Camera on";show();setStatus("Joining call…");buildPeer(ref,"callerCandidates");if(data.callType==="audio")pc.addTransceiver("video",{direction:"sendrecv"});await pc.setRemoteDescription(data.offer);listenCandidates(ref,"callerCandidates");const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await updateDoc(ref,{answer:{type:answer.type,sdp:answer.sdp},status:"accepted"});listenCandidates(ref,"calleeCandidates");callListener=onSnapshot(ref,s=>{if(["ended","declined"].includes(s.data()?.status)){setStatus("Call ended");setTimeout(teardown,1000);}});}catch(e){console.error("DM call accept:",e);setStatus("Could not join call");teardown();}}
let incomingPromptElement=null,resolveIncomingPrompt=null;
function closeIncomingCallPrompt(accepted=false){
 const resolve=resolveIncomingPrompt;
 resolveIncomingPrompt=null;
 incomingPromptElement?.remove();
 incomingPromptElement=null;
 resolve?.(accepted);
}
function showIncomingCallPrompt(data){
 closeIncomingCallPrompt(false);
 return new Promise(resolve=>{
  resolveIncomingPrompt=resolve;
  const overlay=document.createElement("div");
  overlay.className="dl-incoming-call-overlay";
  overlay.setAttribute("role","presentation");
  const panel=document.createElement("section");
  panel.className="dl-incoming-call-card";
  panel.setAttribute("role","dialog");
  panel.setAttribute("aria-modal","true");
  panel.setAttribute("aria-labelledby","dlIncomingCallTitle");
  const title=document.createElement("h2");
  title.id="dlIncomingCallTitle";
  title.textContent="Incoming "+(data.callType==="video"?"video":"voice")+" call";
  const detail=document.createElement("p");
  detail.textContent=(data.callerName||"A member")+" is calling you";
  const actions=document.createElement("div");
  actions.className="dl-incoming-call-actions";
  const accept=document.createElement("button");
  accept.type="button";
  accept.className="dl-incoming-call-accept";
  accept.textContent="Accept";
  accept.addEventListener("click",async()=>{
   await unlockCallAudio();
   closeIncomingCallPrompt(true);
  });
  const decline=document.createElement("button");
  decline.type="button";
  decline.className="dl-incoming-call-decline";
  decline.textContent="Decline";
  decline.addEventListener("click",()=>closeIncomingCallPrompt(false));
  actions.append(accept,decline);
  panel.append(title,detail,actions);
  overlay.append(panel);
  overlay.addEventListener("keydown",event=>{
   if(event.key==="Escape"){event.preventDefault();closeIncomingCallPrompt(false);}
  });
  incomingPromptElement=overlay;
  document.body.append(overlay);
  accept.focus({preventScroll:true});
 });
}
async function handleIncoming(snap){const d=snap.data();if(!d||d.status!=="ringing"||handledIncoming===snap.id||activeRef||callStarting)return;handledIncoming=snap.id;startRinging();if("Notification" in window&&Notification.permission==="granted"){try{callNotification=new Notification("DIAMOND LOUNGE — Incoming call",{body:(d.callerName||"A member")+" is calling you ("+d.callType+")",tag:"dm-call-"+snap.id});callNotification.onclick=()=>{window.focus();callNotification?.close();};}catch(e){console.warn(e);}}const ok=await showIncomingCallPrompt(d);stopRinging();if(ok)await acceptCall(snap.ref,d);else{try{await updateDoc(snap.ref,{status:"declined"});}catch(e){console.warn(e);}handledIncoming=null;}}
function subscribeIncoming(){
 incomingListener?.();
 incomingListener=onSnapshot(
  query(collection(db,"dmCalls"),where("calleeUid","==",user.uid)),
  s=>s.docChanges().forEach(change=>{if(change.type==="added"&&change.doc.data()?.status==="ringing")void handleIncoming(change.doc);}),
  error=>{console.error("Incoming DM call listener failed:",error);setStatus("Incoming calls could not connect ("+(error.code||error.message||"unknown Firestore error")+"). Check the call listener/index and refresh.");}
 );
}
document.addEventListener("pointerdown",()=>{void unlockCallAudio();},{once:true,capture:true});
onAuthStateChanged(auth,u=>{
 user=u;
 if(u?.isAnonymous){
  incomingListener?.();incomingListener=null;teardown();
  if(startVoice)startVoice.disabled=true;
  if(startVideo)startVideo.disabled=true;
  setStatus("Private calls require a member account. Guests can join server voice channels for up to 30 minutes.");
 }else if(u){
  if(startVoice)startVoice.disabled=false;
  if(startVideo)startVideo.disabled=false;
  subscribeIncoming();
 }else{
  incomingListener?.();incomingListener=null;teardown();
 }
});
function getContact(){return window.dmCallContactGetter?.()||window.selectedMemberForDM||window.selectedMember||null;}
notifyButton?.addEventListener("click",async()=>{
 const audioReady=await unlockCallAudio();
 const enabled=await enableCallNotifications();
 if(enabled&&audioReady){setStatus("Call alerts enabled: ringtone and desktop notifications.");alert("Call sounds and desktop notifications are enabled while Diamond Lounge is open.");}
 else if(audioReady){setStatus("Call ringtone enabled. Allow browser notifications for alerts when the tab is in the background.");}
});
startVoice?.addEventListener("click",()=>{void enableCallNotifications();contact=getContact();if(!contact){alert("Open a member conversation before calling.");return;}if(!contact.uid){alert("Please reopen the conversation and try again.");return;}void startCall("audio");});
startVideo?.addEventListener("click",()=>{void enableCallNotifications();contact=getContact();if(!contact){alert("Open a member conversation before calling.");return;}if(!contact.uid){alert("Please reopen the conversation and try again.");return;}void startCall("video");});
mute?.addEventListener("click",()=>{muted=!muted;local?.getAudioTracks().forEach(t=>t.enabled=!muted);{const label=mute.querySelector(".voice-control-label");if(label)label.textContent=muted?"Unmute":"Mute";else mute.textContent=muted?"Unmute":"Mute";}});
cam?.addEventListener("click",()=>{if(!local?.getVideoTracks().length&&!sharing){setStatus("No camera track available");return;}camera=!camera;local?.getVideoTracks().forEach(t=>t.enabled=camera);cam.textContent=camera?"Camera off":"Camera on";});
share?.addEventListener("click",async()=>{if(!pc)return;if(sharing){const camTrack=local?.getVideoTracks()[0];const sender=pc.getSenders().find(s=>s.track?.kind==="video");if(sender)await sender.replaceTrack(camera&&camTrack?camTrack:null);screen?.getTracks().forEach(t=>t.stop());screen=null;sharing=false;share.textContent="Share screen";setStatus("Screen sharing stopped");return;}try{screen=await navigator.mediaDevices.getDisplayMedia({video:true});const track=screen.getVideoTracks()[0],sender=pc.getSenders().find(s=>s.track?.kind==="video");if(sender)await sender.replaceTrack(track);else pc.addTrack(track,screen);sharing=true;{const label=share.querySelector(".voice-control-label");if(label)label.textContent="Stop sharing";else share.textContent="Stop sharing";}setStatus("Sharing screen");track.onended=async()=>{const camTrack=local?.getVideoTracks()[0];const videoSender=pc?.getSenders().find(s=>s.track?.kind==="video");if(videoSender)try{await videoSender.replaceTrack(camera&&camTrack?camTrack:null);}catch(e){console.warn("Could not restore camera after screen share",e);}screen?.getTracks().forEach(t=>{if(t.readyState!=="ended")t.stop();});screen=null;sharing=false;if(share)share.textContent="Share screen";setStatus("Screen sharing stopped");};}catch(e){if(e?.name==="NotAllowedError"||e?.name==="AbortError"){setStatus("Screen sharing cancelled");}else{console.error("Screen share failed",e);setStatus("Screen sharing failed");alert("Could not share your screen: "+(e?.message||"Unknown error"));}}});
hang?.addEventListener("click",async()=>{if(activeRef)try{await updateDoc(activeRef,{status:"ended"});}catch(e){console.warn(e);}teardown();});
