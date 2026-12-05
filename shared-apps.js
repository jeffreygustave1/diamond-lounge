import { auth, db } from "./firebase.js";
import { collection, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp, doc, setDoc, getDocs, deleteDoc } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
(() => {
 if(window.__diamondSharedAppsLoaded)return;window.__diamondSharedAppsLoaded=true;
 let voiceState={};window.addEventListener("diamond-voice-state",e=>voiceState=e.detail||{});
 const host=()=>document.getElementById("dlAppsContent"), room=()=>{const s=window.diamondVoiceControls?.getState?.()||voiceState;return s?.connected&&s?.roomId?String(s.roomId):"";};
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const say=(id,t)=>{const el=host()?.querySelector("#"+id);if(el)el.textContent=t;};
 let stop=null;
 function session(){const u=auth.currentUser,r=room();if(!u||u.isAnonymous){alert("Sign in with a member account to use shared activities.");return null;}if(!r){alert("Join a voice channel first. Shared activities work inside your current voice room.");return null;}return {u,r};}
 function stopWatch(){if(stop){stop();stop=null;}}
 function header(name){return '<div class="dl-app-view-head"><button type="button" data-app-back>← All apps</button><h3>'+name+'</h3></div>';}
 async function whiteboard(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Shared Whiteboard")+'<div class="dl-app-panel dl-shared-app"><p>Draw together with everyone in this voice room. Updates appear live.</p><div class="dl-whiteboard-toolbar"><label>Ink <input id="dlBoardColor" type="color" value="#277bc4"></label><button id="dlBoardClear" type="button">Clear board</button></div><canvas id="dlSharedBoard" width="1200" height="650"></canvas><p id="dlBoardStatus" role="status">Connecting…</p></div>';
  const canvas=host().querySelector("#dlSharedBoard"),ctx=canvas.getContext("2d"),ref=collection(db,"voiceRooms",s.r,"apps","whiteboard","strokes");let strokes=[],drawing=false,start=null;
  const draw=()=>{ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);for(const st of strokes){if(!st.points?.length)continue;ctx.beginPath();ctx.strokeStyle=st.color;ctx.lineWidth=st.width||4;ctx.lineCap="round";ctx.lineJoin="round";st.points.forEach((p,i)=>{const x=p[0]*canvas.width,y=p[1]*canvas.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});if(st.points.length===1)ctx.lineTo(st.points[0][0]*canvas.width+.1,st.points[0][1]*canvas.height+.1);ctx.stroke();}};
  const stopSnap=onSnapshot(query(ref,orderBy("createdAt","asc"),limit(350)),snap=>{strokes=snap.docs.map(d=>({id:d.id,...d.data()}));draw();say("dlBoardStatus","Live · "+strokes.length+" strokes");},err=>say("dlBoardStatus","Sync error: "+err.message));
  const point=e=>{const r=canvas.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))];};
  canvas.addEventListener("pointerdown",e=>{drawing=true;start=point(e);canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener("pointerup",async e=>{if(!drawing)return;drawing=false;const end=point(e);try{await addDoc(ref,{uid:s.u.uid,color:host().querySelector("#dlBoardColor").value,width:4,points:[start,end],createdAt:serverTimestamp()});}catch(err){say("dlBoardStatus","Drawing failed: "+err.message);}});
  canvas.addEventListener("pointercancel",()=>drawing=false);
  host().querySelector("#dlBoardClear").addEventListener("click",async()=>{try{const snap=await getDocs(ref);await Promise.all(snap.docs.map(d=>deleteDoc(d.ref)));say("dlBoardStatus","Board cleared for everyone.");}catch(err){say("dlBoardStatus","Clear failed: "+err.message);}});
  stop=stopSnap;
 }
 async function livePoll(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Live Room Poll")+'<div class="dl-app-panel dl-shared-app"><p>Polls and votes sync with members in this voice room.</p><label class="dl-app-label">Question<input id="dlLivePollQuestion" maxlength="160" placeholder="What should we do next?"></label><div id="dlLivePollOptions"><input class="dl-poll-option" maxlength="90" placeholder="Option 1"><input class="dl-poll-option" maxlength="90" placeholder="Option 2"></div><div class="dl-app-actions"><button id="dlLivePollAdd" type="button">Add option</button><button id="dlLivePollCreate" type="button">Publish poll</button></div><p id="dlLivePollStatus" role="status">Connecting…</p><div id="dlLivePollCurrent" class="dl-poll-result"></div></div>';
  const pollRef=doc(db,"voiceRooms",s.r,"apps","poll"),votesRef=collection(db,"voiceRooms",s.r,"apps","poll","votes");let poll=null,votes=[],mine=null;
  const render=()=>{const el=host()?.querySelector("#dlLivePollCurrent");if(!el)return;if(!poll){el.textContent="No active poll yet.";return;}const counts=(poll.options||[]).map((_,i)=>votes.filter(v=>v.optionIndex===i).length);el.innerHTML="<strong>"+esc(poll.question)+"</strong>"+poll.options.map((o,i)=>'<button class="dl-poll-vote" type="button" data-live-vote="'+i+'" '+(mine!==null?"disabled":"")+'>'+esc(o)+" <span>"+counts[i]+" votes</span></button>").join("")+"<small>"+votes.length+" votes · "+(mine!==null?"You voted":"Choose an option")+"</small>";};
  const a=onSnapshot(pollRef,snap=>{poll=snap.exists()?snap.data():null;say("dlLivePollStatus",poll?"Live poll synced":"No poll published yet.");render();},err=>say("dlLivePollStatus","Poll sync error: "+err.message));
  const b=onSnapshot(votesRef,snap=>{votes=snap.docs.map(d=>d.data());mine=votes.find(v=>v.uid===s.u.uid)?.optionIndex??null;render();},err=>say("dlLivePollStatus","Vote sync error: "+err.message));
  stop=()=>{a();b();};
  host().querySelector("#dlLivePollAdd").addEventListener("click",()=>{const box=host().querySelector("#dlLivePollOptions");if(box.children.length>=6)return;const input=document.createElement("input");input.className="dl-poll-option";input.maxLength=90;input.placeholder="Option "+(box.children.length+1);box.append(input);});
  host().querySelector("#dlLivePollCreate").addEventListener("click",async()=>{const q=host().querySelector("#dlLivePollQuestion").value.trim(),opts=[...host().querySelectorAll("#dlLivePollOptions input")].map(x=>x.value.trim()).filter(Boolean);if(!q||opts.length<2){say("dlLivePollStatus","Enter a question and at least two options.");return;}try{await setDoc(pollRef,{question:q,options:opts,createdBy:s.u.uid,createdAt:Date.now(),nonce:crypto.randomUUID()});say("dlLivePollStatus","Poll published to this voice room.");}catch(e){say("dlLivePollStatus","Publish failed: "+e.message);}});
  host().querySelector("#dlLivePollCurrent").addEventListener("click",async e=>{const btn=e.target.closest("[data-live-vote]");if(!btn||mine!==null)return;try{await setDoc(doc(votesRef,s.u.uid),{uid:s.u.uid,optionIndex:Number(btn.dataset.liveVote),createdAt:Date.now()});}catch(err){say("dlLivePollStatus","Vote failed: "+err.message);}});
 }
 async function trivia(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Room Trivia")+'<div class="dl-app-panel dl-shared-app"><p>Play a quick multiple-choice round with everyone in this voice room.</p><div class="dl-app-actions"><button id="dlTriviaNew" type="button">Start a new question</button></div><p id="dlTriviaStatus" role="status">Looking for the latest round…</p><div id="dlTriviaQuestion" class="dl-poll-result"></div><div id="dlTriviaScores"></div></div>';
  const rounds=collection(db,"voiceRooms",s.r,"apps","trivia","rounds");
  const latest=query(rounds,orderBy("createdAt","desc"),limit(1));let stopAnswers=null,answerDocs=[],roundId=null,round=null;
  const questions=[
   {q:"Which planet is known as the Red Planet?",a:["Venus","Mars","Jupiter","Mercury"],c:1},
   {q:"How many sides does a hexagon have?",a:["Five","Six","Seven","Eight"],c:1},
   {q:"Which ocean is the largest?",a:["Atlantic","Indian","Arctic","Pacific"],c:3},
   {q:"What is the chemical symbol for gold?",a:["Ag","Au","Gd","Go"],c:1},
   {q:"Which animal is the tallest in the world?",a:["Elephant","Giraffe","Ostrich","Camel"],c:1},
   {q:"How many minutes are in two hours?",a:["100","110","120","140"],c:2}
  ];
  const stopRound=onSnapshot(latest,snap=>{const d=snap.docs[0];if(!d){round=null;roundId=null;show();return;}if(d.id!==roundId){if(stopAnswers)stopAnswers();roundId=d.id;round=d.data();answerDocs=[];stopAnswers=onSnapshot(collection(db,"voiceRooms",s.r,"apps","trivia","rounds",roundId,"answers"),a=>{answerDocs=a.docs.map(x=>x.data());show();},err=>say("dlTriviaStatus","Score sync failed: "+err.message));}else round=d.data();show();},err=>say("dlTriviaStatus","Trivia sync failed: "+err.message));
  stop=()=>{stopRound();stopAnswers?.();};
  function show(){const qel=host()?.querySelector("#dlTriviaQuestion"),scores=host()?.querySelector("#dlTriviaScores");if(!qel||!scores)return;if(!round){qel.textContent="No round yet. Start one!";scores.textContent="";return;}const mine=answerDocs.find(a=>a.uid===s.u.uid);qel.innerHTML="<strong>"+esc(round.question)+"</strong>"+round.options.map((o,i)=>'<button class="dl-poll-vote" type="button" data-trivia-answer="'+i+'" '+(mine?"disabled":"")+'>'+esc(o)+"</button>").join("")+(mine?"<small>Your answer: "+esc(round.options[mine.optionIndex])+"</small>":"<small>Choose one answer</small>");const correct=answerDocs.filter(a=>a.optionIndex===round.correctIndex).length;scores.textContent=answerDocs.length+" answered · "+correct+" correct";}
  host().querySelector("#dlTriviaNew").addEventListener("click",async()=>{const q=questions[Math.floor(Math.random()*questions.length)];try{const id=String(Date.now())+"-"+Math.random().toString(36).slice(2,7);await setDoc(doc(db,"voiceRooms",s.r,"apps","trivia","rounds",id),{question:q.q,options:q.a,correctIndex:q.c,createdBy:s.u.uid,createdAt:Date.now()});say("dlTriviaStatus","New question shared with the room.");}catch(e){say("dlTriviaStatus","Could not start trivia: "+e.message);}});
  host().querySelector("#dlTriviaQuestion").addEventListener("click",async e=>{const b=e.target.closest("[data-trivia-answer]");if(!b||answerDocs.some(a=>a.uid===s.u.uid)||!roundId)return;try{await setDoc(doc(db,"voiceRooms",s.r,"apps","trivia","rounds",roundId,"answers",s.u.uid),{uid:s.u.uid,optionIndex:Number(b.dataset.triviaAnswer),createdAt:Date.now()});}catch(err){say("dlTriviaStatus","Answer failed: "+err.message);}});
 }
 window.addEventListener("diamond-open-shared-app",e=>{if(e.detail==="whiteboard")whiteboard();if(e.detail==="livepoll")livePoll();if(e.detail==="trivia")trivia();});
})();