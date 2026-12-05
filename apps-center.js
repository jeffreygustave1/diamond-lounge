/* Diamond Lounge Apps — lightweight, free, browser-native activities. */
(() => {
  if (window.__diamondAppsLoaded) return;
  window.__diamondAppsLoaded = true;

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const overlay = document.createElement("div");
  overlay.className = "dl-apps-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <section class="dl-apps-window" role="dialog" aria-modal="true" aria-labelledby="dlAppsTitle">
      <header class="dl-apps-header">
        <div><span class="dl-apps-kicker">DIAMOND LOUNGE</span><h2 id="dlAppsTitle">Apps & activities</h2><p>Little tools and shared-time activities for your lounge</p></div>
        <button type="button" class="dl-apps-close" aria-label="Close apps">×</button>
      </header>
      <div class="dl-apps-body">
        <nav class="dl-apps-nav" aria-label="Apps categories"><button class="active" data-apps-category="all">All apps</button><button data-apps-category="tools">Tools</button><button data-apps-category="games">Games</button><button data-apps-category="media">Media</button></nav>
        <div class="dl-apps-content" id="dlAppsContent"></div>
      </div>
    </section>`;
  document.body.append(overlay);
  const content = overlay.querySelector("#dlAppsContent");
  const catalog = [
    {id:"notes",name:"Quick Notes",desc:"Keep a personal note saved on this device.",icon:"✎",category:"tools",tag:"Private"},
    {id:"calculator",name:"Calculator",desc:"A handy calculator for quick sums.",icon:"＋",category:"tools",tag:"Utility"},
    {id:"timer",name:"Timer & stopwatch",desc:"Run a countdown or stopwatch.",icon:"◷",category:"tools",tag:"Utility"},
    {id:"picker",name:"Random picker",desc:"Pick a name or item from a list.",icon:"◇",category:"games",tag:"Party"},
    {id:"livepoll",name:"Live Room Poll",desc:"Publish a poll and collect votes live in voice.",icon:"☷",category:"games",tag:"Shared activity"},
    {id:"whiteboard",name:"Shared Whiteboard",desc:"Draw together with everyone in your voice room.",icon:"▱",category:"games",tag:"Shared activity"},
    {id:"trivia",name:"Room Trivia",desc:"Play live multiple-choice rounds together.",icon:"?",category:"games",tag:"Multiplayer"},
    {id:"checklist",name:"Shared Checklist",desc:"Build and tick off a room to-do list together.",icon:"☑",category:"games",tag:"Collaborative"},
    {id:"dice",name:"Room Dice",desc:"Roll virtual dice and share the results live.",icon:"⚄",category:"games",tag:"Multiplayer"},
    {id:"wordchain",name:"Room Word Chain",desc:"Keep the word chain going with your voice-room friends.",icon:"↗",category:"games",tag:"Multiplayer"},
    {id:"roomtimer",name:"Shared Room Timer",desc:"Start a countdown everyone in the voice room can see.",icon:"◷",category:"tools",tag:"Synchronized"},
    {id:"poll",name:"Quick poll",desc:"Create a poll and vote on this device.",icon:"☷",category:"games",tag:"Local poll"},
    {id:"soundboard",name:"Soundboard",desc:"Play simple built-in sound effects.",icon:"♫",category:"media",tag:"Audio"},
    {id:"watch",name:"Watch together",desc:"Open YouTube video and music search in Watch.",icon:"▶",category:"media",tag:"Voice activity"}
  ];
  let activeCategory = "all", timerInterval = null, timerRemaining = 0, stopwatchStart = 0, stopwatchElapsed = 0, stopwatchInterval = null;
  const showHome = () => {
    window.dispatchEvent(new Event("diamond-close-shared-app"));
    clearInterval(timerInterval); timerInterval = null;
    clearInterval(stopwatchInterval); stopwatchInterval = null;
    content.innerHTML = `<div class="dl-apps-grid">${catalog.filter(app=>activeCategory==="all"||app.category===activeCategory).map(app=>`
      <button class="dl-app-card" type="button" data-open-app="${app.id}">
        <span class="dl-app-icon">${app.icon}</span><span class="dl-app-card-copy"><strong>${app.name}</strong><small>${app.desc}</small><em>${app.tag}</em></span><span class="dl-app-arrow">↗</span>
      </button>`).join("")}</div><p class="dl-apps-footnote">Shared activities sync with members currently connected to the same voice room. Join voice and sign in to use them.</p>`;
  };
  const backButton = title => `<div class="dl-app-view-head"><button type="button" data-app-back>← All apps</button><h3>${title}</h3></div>`;
  const openApp = id => {
    const app = catalog.find(item=>item.id===id); if (!app) return;
    window.dispatchEvent(new Event("diamond-close-shared-app"));
    if(id==="whiteboard"||id==="livepoll"||id==="trivia"||id==="checklist"||id==="dice"||id==="wordchain"||id==="roomtimer"){window.dispatchEvent(new CustomEvent("diamond-open-shared-app",{detail:id}));return;}
    if (id==="watch") {
      overlay.hidden = true;
      const watch = document.querySelector("[data-watch-launch]");
      if (watch) watch.click();
      else alert("Watch is not available on this page.");
      return;
    }
    if (id==="notes") {
      const saved = localStorage.getItem("diamond-lounge-app-notes") || "";
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel"><p>Your note is saved automatically on this device.</p><textarea id="dlAppNotes" maxlength="12000" placeholder="Write something down…">${escapeHtml(saved)}</textarea><div class="dl-app-inline-status" id="dlAppNotesStatus">Saved locally</div></div>`;
      const area=content.querySelector("#dlAppNotes"), status=content.querySelector("#dlAppNotesStatus");
      area.addEventListener("input",()=>{localStorage.setItem("diamond-lounge-app-notes",area.value);status.textContent="Saved on this device";});
    } else if (id==="calculator") {
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel dl-calc"><output id="dlCalcDisplay" aria-live="polite">0</output><div class="dl-calc-grid">${["C","⌫","÷","×","7","8","9","−","4","5","6","+","1","2","3","=","0",".","(",")"].map(k=>`<button type="button" data-calc-key="${k}">${k}</button>`).join("")}</div></div>`;
    } else if (id==="timer") {
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel dl-timer"><div class="dl-timer-tabs"><button class="active" data-timer-mode="countdown">Countdown</button><button data-timer-mode="stopwatch">Stopwatch</button></div><div class="dl-timer-readout" id="dlTimerReadout">05:00</div><div class="dl-timer-countdown-controls"><label>Minutes <input id="dlTimerMinutes" type="number" min="0" max="999" value="5"></label><label>Seconds <input id="dlTimerSeconds" type="number" min="0" max="59" value="0"></label></div><div class="dl-app-actions"><button type="button" data-timer-start>Start</button><button type="button" data-timer-reset>Reset</button></div><p id="dlTimerStatus" role="status">Ready</p></div>`;
    } else if (id==="picker") {
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel"><p>Enter one item per line. The picker chooses one at random.</p><textarea id="dlPickerItems" placeholder="Alex&#10;Jordan&#10;Taylor"></textarea><div class="dl-app-actions"><button type="button" data-picker-run>Pick for me</button></div><div class="dl-picker-result" id="dlPickerResult" aria-live="polite">Your result will appear here.</div></div>`;
    } else if (id==="poll") {
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel"><label class="dl-app-label">Poll question<input id="dlPollQuestion" maxlength="180" placeholder="What should we do next?"></label><div id="dlPollOptions"><input class="dl-poll-option" maxlength="100" placeholder="Option 1"><input class="dl-poll-option" maxlength="100" placeholder="Option 2"></div><div class="dl-app-actions"><button type="button" data-poll-add>Add option</button><button type="button" data-poll-create>Create poll</button></div><div id="dlPollResult" class="dl-poll-result" aria-live="polite"></div><p class="dl-app-disclaimer">This is a local poll preview on this device; it does not collect votes from other members yet.</p></div>`;
    } else if (id==="soundboard") {
      content.innerHTML = backButton(app.name)+`<div class="dl-app-panel"><p>Tap a sound to play it. Audio is generated locally in your browser.</p><div class="dl-sound-grid">${[["Chime","chime"],["Soft ping","ping"],["Pop","pop"],["Low tone","low"],["Rising tone","rise"],["Applause","applause"]].map(([name,key])=>`<button type="button" data-sound="${key}">♫ <span>${name}</span></button>`).join("")}</div><p class="dl-app-inline-status" id="dlSoundStatus" role="status">Ready</p></div>`;
    }
  };
  const setCategory = category => {
    activeCategory=category;
    overlay.querySelectorAll("[data-apps-category]").forEach(b=>b.classList.toggle("active",b.dataset.appsCategory===category));
    showHome();
  };
  const open = () => { overlay.hidden=false; setCategory("all"); overlay.querySelector(".dl-apps-close").focus(); };
  const close = () => { window.dispatchEvent(new Event("diamond-close-shared-app")); overlay.hidden=true; clearInterval(timerInterval); clearInterval(stopwatchInterval); };
  overlay.addEventListener("click", event => {
    const button=event.target.closest("button"); if(!button)return;
    if(button.classList.contains("dl-apps-close")) return close();
    if(button.dataset.appsCategory) return setCategory(button.dataset.appsCategory);
    if(button.dataset.openApp) return openApp(button.dataset.openApp);
    if(button.hasAttribute("data-app-back")) return showHome();
    if(button.dataset.calcKey) {
      const display=content.querySelector("#dlCalcDisplay"); let value=display.textContent==="Error"?"":display.textContent;
      const key=button.dataset.calcKey;
      if(key==="C") value="";
      else if(key==="⌫") value=value.slice(0,-1);
      else if(key==="=") { try { const tokens=value.replace(/×/g,"*").replace(/÷/g,"/").replace(/−/g,"-"); if(!/^[0-9+*/().\s-]+$/.test(tokens)||!tokens.trim()) throw Error(); const parts=tokens.match(/\d*\.?\d+|[()+\-*/]/g)||[]; if(parts.join("")!==tokens.replace(/\s/g,""))throw Error(); let pos=0; const factor=()=>{const t=parts[pos++];if(t==="+")return factor();if(t==="-")return -factor();if(t==="("){const v=expression();if(parts[pos++]!==")")throw Error();return v;}if(!t||!/^\d*\.?\d+$/.test(t))throw Error();return Number(t);}; const term=()=>{let v=factor();while(parts[pos]==="*"||parts[pos]==="/"){const op=parts[pos++],n=factor();v=op==="*"?v*n:v/n;}return v;}; const expression=()=>{let v=term();while(parts[pos]==="+"||parts[pos]==="-"){const op=parts[pos++],n=term();v=op==="+"?v+n:v-n;}return v;}; const result=expression();if(pos!==parts.length)throw Error();; if(!Number.isFinite(result))throw Error(); value=String(Number(result.toPrecision(12))); } catch { value="Error"; } }
      else value+=({ "×":"*","÷":"/","−":"-" }[key]||key);
      display.textContent=value||"0"; return;
    }
    if(button.hasAttribute("data-timer-mode")) {
      clearInterval(timerInterval); clearInterval(stopwatchInterval); timerInterval=stopwatchInterval=null;
      const mode=button.dataset.timerMode; content.querySelectorAll("[data-timer-mode]").forEach(b=>b.classList.toggle("active",b===button));
      content.querySelector(".dl-timer-countdown-controls").hidden=mode!=="countdown";
      content.querySelector("[data-timer-start]").dataset.mode=mode;
      content.querySelector("#dlTimerReadout").textContent=mode==="countdown"?"05:00":"00:00.0"; return;
    }
    if(button.hasAttribute("data-timer-start")) {
      const readout=content.querySelector("#dlTimerReadout"), status=content.querySelector("#dlTimerStatus"), mode=button.dataset.mode||"countdown";
      if(mode==="countdown") {
        if(timerInterval){clearInterval(timerInterval);timerInterval=null;button.textContent="Resume";return;}
        if(!timerRemaining) timerRemaining=Math.max(0,Math.min(59999,(Number(content.querySelector("#dlTimerMinutes").value)||0)*60+(Number(content.querySelector("#dlTimerSeconds").value)||0)));
        if(!timerRemaining){status.textContent="Set a time first.";return;}
        button.textContent="Pause"; status.textContent="Counting down";
        const render=()=>readout.textContent=String(Math.floor(timerRemaining/60)).padStart(2,"0")+":"+String(timerRemaining%60).padStart(2,"0");
        render(); timerInterval=setInterval(()=>{timerRemaining--;render();if(timerRemaining<=0){clearInterval(timerInterval);timerInterval=null;button.textContent="Start";status.textContent="Time is up!";try{navigator.vibrate?.([180,80,180]);}catch{}}},1000);
      } else {
        if(stopwatchInterval){clearInterval(stopwatchInterval);stopwatchInterval=null;button.textContent="Resume";return;}
        stopwatchStart=Date.now()-stopwatchElapsed; button.textContent="Pause";
        stopwatchInterval=setInterval(()=>{stopwatchElapsed=Date.now()-stopwatchStart;const sec=stopwatchElapsed/1000;readout.textContent=String(Math.floor(sec/60)).padStart(2,"0")+":"+String(Math.floor(sec%60)).padStart(2,"0")+"."+Math.floor(sec%1*10);},100);
      } return;
    }
    if(button.hasAttribute("data-timer-reset")) {clearInterval(timerInterval);clearInterval(stopwatchInterval);timerInterval=stopwatchInterval=null;timerRemaining=0;stopwatchElapsed=0;content.querySelector("#dlTimerReadout").textContent="05:00";content.querySelector("[data-timer-start]").textContent="Start";content.querySelector("#dlTimerStatus").textContent="Ready";return;}
    if(button.hasAttribute("data-picker-run")) {const items=content.querySelector("#dlPickerItems").value.split(/\n/).map(x=>x.trim()).filter(Boolean);content.querySelector("#dlPickerResult").textContent=items.length?items[Math.floor(Math.random()*items.length)]:"Add at least one item first.";return;}
    if(button.hasAttribute("data-poll-add")) {const count=content.querySelectorAll(".dl-poll-option").length;if(count>=8)return;const input=document.createElement("input");input.className="dl-poll-option";input.maxLength=100;input.placeholder="Option "+(count+1);content.querySelector("#dlPollOptions").append(input);return;}
    if(button.hasAttribute("data-poll-create")) {
      const question=content.querySelector("#dlPollQuestion").value.trim(), options=[...content.querySelectorAll(".dl-poll-option")].map(x=>x.value.trim()).filter(Boolean);
      const result=content.querySelector("#dlPollResult");if(!question||options.length<2){result.textContent="Add a question and at least two options.";return;}
      result.innerHTML="<strong>"+escapeHtml(question)+"</strong>"+options.map((option,i)=>`<button type="button" class="dl-poll-vote" data-poll-vote="${i}">${escapeHtml(option)} <span>0 votes</span></button>`).join("");result.dataset.votes=JSON.stringify(options.map(()=>0));return;
    }
    if(button.dataset.pollVote!==undefined) {const result=content.querySelector("#dlPollResult");const votes=JSON.parse(result.dataset.votes||"[]");votes[Number(button.dataset.pollVote)]++;result.dataset.votes=JSON.stringify(votes);result.querySelectorAll("[data-poll-vote]").forEach(b=>b.querySelector("span").textContent=votes[Number(b.dataset.pollVote)]+" votes");return;}
    if(button.dataset.sound) {playSound(button.dataset.sound);content.querySelector("#dlSoundStatus").textContent="Playing "+button.querySelector("span").textContent;return;}
  });
  let audioContext=null;
  function playSound(kind){
    try{
      const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
      audioContext ||= new Ctx(); if(audioContext.state==="suspended")audioContext.resume();
      const now=audioContext.currentTime;
      const notes=kind==="chime"?[660,880]:kind==="ping"?[990]:kind==="pop"?[180]:kind==="low"?[110]:kind==="rise"?[330,440,550,660]:[392,494,587,784];
      notes.forEach((frequency,i)=>{const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.type=kind==="pop"?"triangle":"sine";osc.frequency.setValueAtTime(frequency,now+i*.12);gain.gain.setValueAtTime(.0001,now+i*.12);gain.gain.exponentialRampToValueAtTime(.12,now+i*.12+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+i*.12+.22);osc.connect(gain);gain.connect(audioContext.destination);osc.start(now+i*.12);osc.stop(now+i*.12+.24);});
    }catch{}
  }
  overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!overlay.hidden)close();});
  document.addEventListener("click",event=>{
    const launch=event.target.closest('[data-voice-action="activities"]');
    if(!launch)return;
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();open();
  },true);
  window.diamondOpenApps = open;
  showHome();
})();