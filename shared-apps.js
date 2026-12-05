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

 async function checklist(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Shared Checklist")+'<div class="dl-app-panel dl-shared-app"><p>Add tasks for everyone in this voice room. Anyone here can tick a task complete; the person who added it can remove it.</p><div class="dl-shared-add-row"><input id="dlTaskText" maxlength="120" placeholder="Add a task…"><button id="dlTaskAdd" type="button">Add task</button></div><p id="dlTaskStatus" role="status">Syncing room checklist…</p><div id="dlTaskList" class="dl-shared-task-list"></div></div>';
  const ref=collection(db,"voiceRooms",s.r,"apps","checklist","tasks");
  const stopSnap=onSnapshot(query(ref,orderBy("createdAt","asc"),limit(150)),snap=>{
   const list=host()?.querySelector("#dlTaskList");if(!list)return;
   list.innerHTML=snap.docs.map(d=>{const t=d.data();return '<div class="dl-shared-task '+(t.done?"is-done":"")+'"><label><input type="checkbox" data-task-toggle="'+d.id+'" '+(t.done?"checked":"")+'> <span>'+esc(t.text)+'</span></label>'+(t.uid===s.u.uid?'<button type="button" data-task-delete="'+d.id+'" aria-label="Delete task">×</button>':'')+'</div>';}).join("")||'<p class="dl-app-inline-status">No tasks yet. Add the first one!</p>';
   say("dlTaskStatus",snap.size+" shared tasks");
  },e=>say("dlTaskStatus","Checklist sync failed: "+e.message));
  stop=stopSnap;
  host().querySelector("#dlTaskAdd").addEventListener("click",async()=>{const input=host().querySelector("#dlTaskText"),text=input.value.trim();if(!text)return;try{await addDoc(ref,{uid:s.u.uid,text,done:false,createdAt:Date.now()});input.value="";input.focus();}catch(e){say("dlTaskStatus","Could not add task: "+e.message);}});
  host().querySelector("#dlTaskText").addEventListener("keydown",e=>{if(e.key==="Enter")host().querySelector("#dlTaskAdd").click();});
  host().querySelector("#dlTaskList").addEventListener("change",async e=>{const input=e.target.closest("[data-task-toggle]");if(!input)return;try{await updateDoc(doc(ref,input.dataset.taskToggle),{done:input.checked});}catch(err){say("dlTaskStatus","Could not update task: "+err.message);}});
  host().querySelector("#dlTaskList").addEventListener("click",async e=>{const b=e.target.closest("[data-task-delete]");if(!b)return;try{await deleteDoc(doc(ref,b.dataset.taskDelete));}catch(err){say("dlTaskStatus","Could not delete task: "+err.message);}});
 }
 async function dice(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Room Dice")+'<div class="dl-app-panel dl-shared-app"><p>Roll dice and share the results with everyone in this voice room.</p><div class="dl-dice-controls"><label>Dice type<select id="dlDiceSides"><option value="4">D4</option><option value="6" selected>D6</option><option value="8">D8</option><option value="10">D10</option><option value="12">D12</option><option value="20">D20</option><option value="100">D100</option></select></label><label>Number<select id="dlDiceCount"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label><button id="dlDiceRoll" type="button">Roll dice</button></div><p id="dlDiceStatus" role="status">Ready to roll</p><div id="dlDiceHistory" class="dl-dice-history"></div></div>';
  const ref=collection(db,"voiceRooms",s.r,"apps","dice","rolls");
  const stopSnap=onSnapshot(query(ref,orderBy("createdAt","desc"),limit(30)),snap=>{
   const el=host()?.querySelector("#dlDiceHistory");if(!el)return;
   el.innerHTML=snap.docs.map(d=>{const x=d.data();return '<div class="dl-dice-roll"><strong>'+esc(x.name||"Member")+'</strong><span>'+x.results.map(n=>'<b>'+n+'</b>').join(" ")+'</span><small>'+x.results.length+' × D'+x.sides+'</small></div>';}).join("")||'<p class="dl-app-inline-status">No rolls yet. Be the first!</p>';
   say("dlDiceStatus",snap.size+" recent room rolls");
  },e=>say("dlDiceStatus","Dice sync failed: "+e.message));
  stop=stopSnap;
  host().querySelector("#dlDiceRoll").addEventListener("click",async()=>{const sides=Number(host().querySelector("#dlDiceSides").value),count=Number(host().querySelector("#dlDiceCount").value),results=Array.from({length:count},()=>1+Math.floor(Math.random()*sides));try{await addDoc(ref,{uid:s.u.uid,name:s.u.displayName||"Member",sides,results,createdAt:Date.now()});say("dlDiceStatus","You rolled "+results.join(", ")+" on D"+sides+".");}catch(e){say("dlDiceStatus","Roll could not be shared: "+e.message);}});
 }

 async function wordChain(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Room Word Chain")+'<div class="dl-app-panel dl-shared-app"><p>Take turns adding a word that begins with the last letter of the previous word. No repeats—see how long your room can keep the chain alive!</p><div class="dl-wordchain-current" id="dlWordChainCurrent">Loading the room chain…</div><div class="dl-shared-add-row"><input id="dlWordChainInput" maxlength="24" autocomplete="off" placeholder="Enter your word…"><button id="dlWordChainPlay" type="button">Add word</button></div><p id="dlWordChainStatus" role="status">Waiting for the room…</p><div id="dlWordChainHistory" class="dl-wordchain-history"></div></div>';
  const ref=collection(db,"voiceRooms",s.r,"apps","wordchain","words");
  let words=[];
  const stopSnap=onSnapshot(query(ref,orderBy("createdAt","asc"),limit(250)),snap=>{
   words=snap.docs.map(d=>({id:d.id,...d.data()}));
   const current=host()?.querySelector("#dlWordChainCurrent"),history=host()?.querySelector("#dlWordChainHistory");if(!current||!history)return;
   const last=words[words.length-1]?.word||"";
   current.innerHTML=words.length?'<small>Next word must start with</small><strong>'+esc(last.slice(-1).toUpperCase())+'</strong><span>'+words.length+' words in this chain</span>':'<strong>Start the chain!</strong><span>Choose any word with at least two letters</span>';
   history.innerHTML=words.slice().reverse().map((w,i)=>'<div class="dl-wordchain-item"><b>'+esc(words.length-i)+'</b><span>'+esc(w.word)+'</span><small>'+esc(w.name||"Member")+'</small></div>').join("")||'<p class="dl-app-inline-status">The first word is waiting for you.</p>';
   say("dlWordChainStatus",words.length?("Last word: "+last+" · "+(words[words.length-1].name||"Member")):"Ready for the first word");
  },e=>say("dlWordChainStatus","Word chain sync failed: "+e.message));
  stop=stopSnap;
  host().querySelector("#dlWordChainPlay").addEventListener("click",async()=>{
   const input=host().querySelector("#dlWordChainInput"),word=input.value.trim().toLowerCase();
   if(!/^[a-z]{2,24}$/.test(word)){say("dlWordChainStatus","Use 2–24 letters only.");return;}
   if(words.some(w=>String(w.word).toLowerCase()===word)){say("dlWordChainStatus","That word has already been used. Try another!");return;}
   const last=words[words.length-1]?.word||"";
   if(last&&word[0]!==last.slice(-1).toLowerCase()){say("dlWordChainStatus","Your word must start with “"+last.slice(-1).toUpperCase()+"”.");return;}
   try{await addDoc(ref,{uid:s.u.uid,name:s.u.displayName||"Member",word,createdAt:Date.now()});input.value="";input.focus();}
   catch(e){say("dlWordChainStatus","Could not add your word: "+e.message);}
  });
  host().querySelector("#dlWordChainInput").addEventListener("keydown",e=>{if(e.key==="Enter")host().querySelector("#dlWordChainPlay").click();});
 }

 async function roomTimer(){
  const s=session();if(!s)return;stopWatch();
  host().innerHTML=header("Shared Room Timer")+'<div class="dl-app-panel dl-shared-app dl-room-timer"><p>Start one countdown for everyone connected to this voice room. The timer stays synchronized across devices.</p><label class="dl-app-label">Timer name<input id="dlRoomTimerLabel" maxlength="70" placeholder="Break time, game round, meeting…"></label><label class="dl-app-label dl-room-timer-duration">Duration in seconds<input id="dlRoomTimerDuration" type="number" min="1" max="3600" value="300"></label><div class="dl-room-timer-readout" id="dlRoomTimerReadout">05:00</div><div class="dl-app-actions"><button id="dlRoomTimerStart" type="button">Start for everyone</button><button id="dlRoomTimerCancel" type="button">Cancel timer</button></div><p id="dlRoomTimerStatus" role="status">Waiting for a room timer…</p></div>';
  const stateRef=doc(db,"voiceRooms",s.r,"apps","roomtimer","timer","state");
  let state=null,tick=null;
  const render=()=>{
   const readout=host()?.querySelector("#dlRoomTimerReadout");if(!readout)return;
   if(!state||state.status!=="running"){readout.textContent="00:00";return;}
   const remaining=Math.max(0,Math.ceil((state.endsAt-Date.now())/1000));
   readout.textContent=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");
   if(remaining<=0)say("dlRoomTimerStatus","Timer finished · "+(state.label||"Room timer"));
  };
  const stopSnap=onSnapshot(stateRef,snap=>{
   state=snap.exists()?snap.data():null;
   if(state?.status==="running")say("dlRoomTimerStatus",(state.label||"Room timer")+" · started by "+(state.createdBy===s.u.uid?"you":"a room member"));
   else if(state?.status==="cancelled")say("dlRoomTimerStatus","The room timer was cancelled.");
   else say("dlRoomTimerStatus","No active room timer.");
   render();
  },e=>say("dlRoomTimerStatus","Timer sync failed: "+e.message));
  tick=setInterval(render,250);
  stop=()=>{stopSnap();clearInterval(tick);};
  host().querySelector("#dlRoomTimerStart").addEventListener("click",async()=>{
   const seconds=Math.floor(Number(host().querySelector("#dlRoomTimerDuration").value)),label=host().querySelector("#dlRoomTimerLabel").value.trim().slice(0,70)||"Room timer";
   if(!Number.isInteger(seconds)||seconds<1||seconds>3600){say("dlRoomTimerStatus","Choose a duration from 1 to 3,600 seconds.");return;}
   try{await setDoc(stateRef,{label,endsAt:Date.now()+seconds*1000,createdBy:s.u.uid,updatedAt:Date.now(),status:"running"});say("dlRoomTimerStatus","Countdown started for everyone.");}
   catch(e){say("dlRoomTimerStatus","Could not start the room timer: "+e.message);}
  });
  host().querySelector("#dlRoomTimerCancel").addEventListener("click",async()=>{
   try{await setDoc(stateRef,{label:"Room timer",endsAt:Date.now(),createdBy:s.u.uid,updatedAt:Date.now(),status:"cancelled"});say("dlRoomTimerStatus","Timer cancelled.");}
   catch(e){say("dlRoomTimerStatus","Could not cancel the timer: "+e.message);}
  });
 }
 window.addEventListener("diamond-close-shared-app",stopWatch);
 window.addEventListener("diamond-open-shared-app",e=>{if(e.detail==="whiteboard")whiteboard();if(e.detail==="livepoll")livePoll();if(e.detail==="trivia")trivia();if(e.detail==="checklist")checklist();if(e.detail==="dice")dice();if(e.detail==="wordchain")wordChain();if(e.detail==="roomtimer")roomTimer();});
})();