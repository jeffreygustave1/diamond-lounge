import {auth,db} from "./firebase.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import {doc,collection,setDoc,deleteDoc,onSnapshot,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
(()=>{
 const apps=[["tiktok","TikTok","♪","https://www.tiktok.com/"],["instagram","Instagram","◎","https://www.instagram.com/"],["youtube","YouTube","▶","https://www.youtube.com/"],["x","X","𝕏","https://x.com/"],["facebook","Facebook","f","https://www.facebook.com/"],["reddit","Reddit","◉","https://www.reddit.com/"],["twitch","Twitch","▣","https://www.twitch.tv/"]];
 const hosts={tiktok:["tiktok.com","www.tiktok.com","vm.tiktok.com","vt.tiktok.com"],instagram:["instagram.com","www.instagram.com"],youtube:["youtube.com","www.youtube.com","youtu.be"],x:["x.com","www.x.com","twitter.com","www.twitter.com"],facebook:["facebook.com","www.facebook.com","m.facebook.com"],reddit:["reddit.com","www.reddit.com","redd.it"],twitch:["twitch.tv","www.twitch.tv"]};
 let user=null,voice={connected:false,roomId:null},personal=new Map(),shared=new Map(),activeUids=new Set(),unsub=[],panel=null,chosen="tiktok",scope="personal",stageObserver=null;
 const app=id=>apps.find(x=>x[0]===id)||apps[0];
 const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
 const valid=url=>{try{const u=new URL(url);return u.protocol==="https:"&&Object.values(hosts).some(a=>a.includes(u.hostname));}catch{return false;}};
 function embed(id,url){try{const u=new URL(url);if(id==="tiktok"){const m=u.pathname.match(/\/video\/(\d+)/);return m?"https://www.tiktok.com/embed/v2/"+m[1]:null;}if(id==="instagram"){const m=u.pathname.match(/\/(p|reel|tv)\/([^/]+)/);return m?"https://www.instagram.com/"+m[1]+"/"+m[2]+"/embed":null;}if(id==="youtube"){const v=u.hostname==="youtu.be"?u.pathname.slice(1):u.searchParams.get("v");return v?"https://www.youtube-nocookie.com/embed/"+v:null;}return null;}catch{return null;}}
 function stop(){unsub.forEach(f=>f());unsub=[];personal.clear();shared.clear();activeUids.clear();}
 function status(t){const n=panel?.querySelector("#dlSocialStatus");if(n)n.textContent=t;}
 function currentStage(){
  const active=window.diamondActiveVoiceStage;
  if(active?.isConnected&&active.getClientRects().length)return active;
  return [...document.querySelectorAll(".created-server-voice-stage-mobile,.created-server-voice-stage")]
   .find(s=>s.isConnected&&s.getClientRects().length&&getComputedStyle(s).visibility!=="hidden")||null;
 }
 function renderStage(){
  const desired=voice.connected&&voice.roomId?[...shared.values()].filter(x=>activeUids.has(x.uid)):[],stage=desired.length?currentStage():null;
  const wanted=new Map(desired.map(x=>[x.uid+"_"+x.platform,x]));
  document.querySelectorAll(".dl-social-stage-tile").forEach(tile=>{
   const item=wanted.get(tile.dataset.socialCardKey);
   if(!stage||!stage.contains(tile)||!item||tile.dataset.socialUrl!==item.url||tile.dataset.socialTitle!==(item.title||""))tile.remove();
  });
  if(!stage)return;
  desired.forEach(item=>{
   const key=item.uid+"_"+item.platform;
   if(stage.querySelector('.dl-social-stage-tile[data-social-card-key="'+CSS.escape(key)+'"]'))return;
   const a=app(item.platform),tile=el("article","created-server-voice-tile dl-social-stage-tile");
   tile.dataset.socialCardKey=key;tile.dataset.socialUrl=item.url;tile.dataset.socialTitle=item.title||"";
   const head=el("div","dl-watch-voice-title"),brand=el("span","",a[2]),title=el("strong","",item.title||a[1]+" post"),owner=el("small","",(item.name||"Member")+" · "+a[1]);
   head.append(brand,title,owner);const screen=el("div","dl-watch-video-screen dl-social-stage-screen");
   const frameUrl=embed(item.platform,item.url);
   if(frameUrl){const frame=el("iframe");frame.src=frameUrl;frame.loading="lazy";frame.title=a[1]+" shared card";frame.allow="autoplay; encrypted-media; picture-in-picture";frame.referrerPolicy="strict-origin-when-cross-origin";frame.allowFullscreen=true;screen.append(frame);}
   else {const link=el("a","dl-social-stage-link","Open "+a[1]+" ↗");link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";screen.append(link);}
   if(item.uid===user?.uid){
    const stop=el("button","dl-social-stage-stop","Stop sharing");stop.type="button";stop.title="Remove this card from the voice room";
    stop.style.cssText="margin:0 0 0 auto;flex:none;border:1px solid rgba(150,190,255,.28);border-radius:9px;padding:5px 9px;background:rgba(10,25,50,.58);color:inherit;font:inherit;font-size:11px;cursor:pointer";
    stop.addEventListener("click",async event=>{
     event.preventDefault();event.stopPropagation();stop.disabled=true;stop.textContent="Stopping…";
     try{await deleteDoc(doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+item.platform));status("Stopped sharing your "+a[1]+" card. Your private saved card is unchanged.");}
     catch(error){console.error("Stop social card:",error);stop.disabled=false;stop.textContent="Stop sharing";status("Could not stop sharing this card. Check room permissions.");}
    });
    head.append(stop);
   }
   tile.append(head,screen);stage.append(tile);
  });
 }
 function render(){
  renderStage();
  const stopAll=panel?.querySelector("#dlSocialStopSharing");
  if(stopAll){const count=[...shared.values()].filter(x=>x.uid===user?.uid).length;stopAll.disabled=!voice.connected||!count;stopAll.textContent=count?"Stop sharing ("+count+")":"Stop sharing";}
  const host=panel?.querySelector("#dlSocialCards");if(!host)return;host.replaceChildren();
  const items=[...personal.values()].map(x=>({...x,mine:true,scope:"personal"})).concat([...shared.values()].filter(x=>activeUids.has(x.uid)).map(x=>({...x,mine:x.uid===user?.uid,scope:"room"})));
  if(!items.length){host.append(el("p","dl-social-empty","No social cards yet. Add a public post or video, then keep it private or share it with your voice room."));return;}
  items.forEach(item=>{const a=app(item.platform),card=el("article","dl-social-card"),head=el("header","dl-social-card-head"),brand=el("span","dl-social-brand",a[2]),copy=el("div","dl-social-card-copy"),name=el("strong","",a[1]),post=el("small","dl-social-post-title",item.title||"Shared post"),by=el("small","",(item.name||"Member")+(item.mine?" · Only you":" · Shared with room"));copy.append(name,post,by);head.append(brand,copy);card.append(head);
   const frameUrl=embed(item.platform,item.url),body=el("div","dl-social-embed");
   if(frameUrl){const frame=el("iframe");frame.src=frameUrl;frame.loading="lazy";frame.title=a[1]+" post";frame.allow="autoplay; encrypted-media; picture-in-picture";frame.referrerPolicy="strict-origin-when-cross-origin";frame.allowFullscreen=true;body.append(frame);}
   else body.append(el("p","", "Preview is not available for this post. Open it on "+a[1]+"."));
   const actions=el("footer","dl-social-card-actions"),link=el("a","", "Open on "+a[1]);link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";actions.append(link);
   if(item.mine){const rm=el("button","",item.scope==="room"?"Stop sharing":"Remove");rm.type="button";rm.onclick=()=>remove(item.platform,item.scope);actions.append(rm);}
   card.append(body,actions);host.append(card);
  });
 }
 function listen(){
  stop();if(!user||user.isAnonymous)return;
  unsub.push(onSnapshot(collection(db,"users",user.uid,"socialCards"),s=>{personal.clear();s.forEach(d=>personal.set(d.id,{...d.data(),platform:d.id,scope:"personal"}));render();},e=>status("Private cards could not load: "+e.message)));
  if(voice.connected&&voice.roomId){unsub.push(onSnapshot(collection(db,"voiceRooms",voice.roomId,"participants"),s=>{activeUids.clear();const now=Date.now();s.forEach(d=>{const p=d.data(),serverMs=p.heartbeatServerAt?.toMillis?.(),age=Math.max(0,Number.isFinite(serverMs)?now-serverMs:now-Number(p.heartbeatAt||0));if(p.uid&&age<90000)activeUids.add(p.uid);});render();}));unsub.push(onSnapshot(collection(db,"voiceRooms",voice.roomId,"socialCards"),s=>{shared.clear();s.forEach(d=>shared.set(d.id,d.data()));render();},e=>status("Room sharing is blocked. Check Firestore rules.")));}
  render();
 }
 async function remove(id,where){try{if(where==="room"&&voice.roomId)await deleteDoc(doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+id));else await deleteDoc(doc(db,"users",user.uid,"socialCards",id));status("Social card removed.");}catch(e){status("Could not remove this card.");}}
 async function stopSharingAll(){
  if(!user||!voice.connected||!voice.roomId){status("Join a voice room first.");return;}
  const own=[...shared.values()].filter(item=>item.uid===user.uid);
  if(!own.length){status("You have no deployed social cards to stop sharing.");return;}
  const button=panel.querySelector("#dlSocialStopSharing");button.disabled=true;button.textContent="Stopping…";
  try{
   for(const item of own)await deleteDoc(doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+item.platform));
   status("Stopped sharing all "+own.length+" of your social cards. Your private saved cards are unchanged.");
  }catch(error){console.error("Stop all social cards:",error);status("Could not stop every card. Please try again.");}
  finally{render();button.disabled=false;}
 }
 async function deployCards(){
  if(!user||user.isAnonymous){status("Sign in with a member account to deploy cards.");return;}
  if(!voice.connected||!voice.roomId){status("Join a voice room first. Deployed cards appear beside member and Watch tiles.");return;}
  if(!personal.size){status("Create a social card first, then deploy it to your voice room.");return;}
  const button=panel.querySelector("#dlSocialDeploy");button.disabled=true;
  try{
   for(const item of personal.values()){
    await setDoc(doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+item.platform),{
     uid:user.uid,name:(user.displayName||user.email?.split("@")[0]||item.name||"Member").slice(0,80),
     platform:item.platform,url:item.url,title:item.title||app(item.platform)[1]+" post",
     updatedAt:Date.now(),createdAt:serverTimestamp()
    });
   }
   status("Deployed "+personal.size+" social card(s) into the voice stage.");
  }catch(e){console.error(e);status("Could not deploy cards. Check room-sharing permissions.");}
  finally{button.disabled=false;}
 }
 async function publish(){
  if(!user||user.isAnonymous){status("Sign in with a member account to use Social Apps.");return;}
  if(scope==="room"&&(!voice.connected||!voice.roomId)){status("Join a voice room before sharing with everyone.");return;}
  const url=panel.querySelector("#dlSocialUrl").value.trim();if(!valid(url)||!hosts[chosen].some(h=>{try{return new URL(url).hostname===h}catch{return false}})){status("Paste a valid HTTPS "+app(chosen)[1]+" link.");return;}
  const title=(panel.querySelector("#dlSocialTitle").value.trim()||app(chosen)[1]+" post").slice(0,120),p=app(chosen),button=panel.querySelector("#dlSocialPublish");button.disabled=true;
  try{
   const ref=scope==="room"?doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+chosen):doc(db,"users",user.uid,"socialCards",chosen);
   await setDoc(ref,{uid:user.uid,name:(user.displayName||user.email?.split("@")[0]||"Member").slice(0,80),platform:chosen,url,title,updatedAt:Date.now(),createdAt:serverTimestamp()});
   if(scope==="room")await deleteDoc(doc(db,"users",user.uid,"socialCards",chosen)).catch(()=>{});else if(voice.roomId)await deleteDoc(doc(db,"voiceRooms",voice.roomId,"socialCards",user.uid+"_"+chosen)).catch(()=>{});
   panel.querySelector("#dlSocialUrl").value="";panel.querySelector("#dlSocialTitle").value="";
   status(scope==="room"?"Shared your "+p[1]+" card with everyone in this voice room.":"Saved your "+p[1]+" card privately.");
  }catch(e){console.error(e);status("Could not save the card. Check Firestore rules.");}finally{button.disabled=false;}
 }
 function select(id){chosen=id;const p=app(id);panel.querySelector("#dlSocialSelected").textContent=p[1];panel.querySelectorAll("[data-social-app]").forEach(b=>b.classList.toggle("active",b.dataset.socialApp===id));panel.querySelector("#dlSocialUrl").placeholder="Paste a "+p[1]+" post or video link…";panel.querySelector("#dlSocialOpenApp").href=p[3];panel.querySelector("#dlSocialUrl").value="";panel.querySelector("#dlSocialTitle").value="";}
 function open(){
  if(!panel){panel=el("section","dl-social-panel");panel.id="dlSocialPanel";panel.innerHTML='<header class="dl-social-top"><div><small>DIAMOND LOUNGE</small><h2>Social Apps</h2><p>Separate cards for every social platform</p></div><button id="dlSocialClose" type="button" aria-label="Close">×</button></header><div class="dl-social-layout"><nav class="dl-social-nav"></nav><main class="dl-social-main"><section class="dl-social-compose"><h3 id="dlSocialSelected">TikTok</h3><p>Paste a public post, reel, video, or stream link.</p><label for="dlSocialUrl">Post or video link</label><input id="dlSocialUrl" type="url" placeholder="https://…"><label for="dlSocialTitle">Card title (optional)</label><input id="dlSocialTitle" maxlength="120" placeholder="Add a title"><div class="dl-social-scope"><button type="button" data-scope="personal" aria-pressed="true">◉ Only me</button><button type="button" data-scope="room" aria-pressed="false">♧ Share with everyone</button></div><a id="dlSocialOpenApp" class="dl-social-open-app" href="https://www.tiktok.com/" target="_blank" rel="noopener noreferrer">Open app / site ↗</a><button id="dlSocialPublish" type="button">Create social card</button><button id="dlSocialDeploy" class="dl-social-deploy" type="button">Deploy cards</button><button id="dlSocialStopSharing" class="dl-social-stop-sharing" type="button" disabled>Stop sharing</button><button id="dlSocialLiveShare" class="dl-social-live-share" type="button">Share live scrolling (screen share)</button><small id="dlSocialStatus" role="status"></small></section><section class="dl-social-cards-section"><h3>Social cards</h3><div id="dlSocialCards" class="dl-social-cards"></div></section><p class="dl-social-disclaimer">For live scrolling, use Share live scrolling and choose a supported screen or browser tab. Diamond Lounge shares the screen you choose; it does not log in to or control your TikTok/Instagram account. On phones, browser screen capture may not be supported, and you may need a supported desktop browser or native screen-broadcast feature.</p></main></div>';document.body.append(panel);
   const nav=panel.querySelector(".dl-social-nav");apps.forEach(p=>{const b=el("button");b.type="button";b.dataset.socialApp=p[0];b.append(el("span","",p[2]),el("strong","",p[1]));b.onclick=()=>select(p[0]);nav.append(b);});
   panel.querySelector("#dlSocialClose").onclick=()=>panel.classList.remove("is-open");panel.querySelector("#dlSocialPublish").onclick=publish;panel.querySelector("#dlSocialDeploy").onclick=deployCards;panel.querySelector("#dlSocialStopSharing").onclick=stopSharingAll;panel.querySelector("#dlSocialLiveShare").onclick=()=>{if(!voice.connected){status("Join a voice room first to share live scrolling.");return;}const control=document.getElementById("screenToggleBtn");if(!control){status("The voice screen-share control is unavailable.");return;}control.click();status("Choose the screen or browser tab showing your social app. Everyone in the voice room will see the shared screen.");};
   panel.querySelectorAll("[data-scope]").forEach(b=>b.onclick=()=>{scope=b.dataset.scope;panel.querySelectorAll("[data-scope]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));status(scope==="room"?"Everyone in this voice room can see this card.":"This card is private to your account.");});
   select(chosen);
  }
  panel.classList.add("is-open");listen();
  if(!stageObserver){stageObserver=new MutationObserver(()=>{if(voice.connected)renderStage();});stageObserver.observe(document.body,{childList:true,subtree:true});}
  status(voice.connected?"Ready to share in this voice room.":"Private cards are available; join voice to share with everyone.");
 }
 window.addEventListener("diamond-open-social-apps",open);
 window.addEventListener("diamond-voice-state",e=>{const d=e.detail||{},changed=voice.roomId!==d.roomId||voice.connected!==Boolean(d.connected);voice={connected:Boolean(d.connected),roomId:d.roomId||null};if(changed&&panel?.classList.contains("is-open"))listen();else renderStage();});
 onAuthStateChanged(auth,u=>{user=u;if(panel?.classList.contains("is-open"))listen();});
})();