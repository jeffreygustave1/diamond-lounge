(() => {
  const backdrop=document.getElementById("landingSupportBackdrop");
  const openButton=document.getElementById("landingSupportOpen");
  const closeButton=document.getElementById("landingSupportClose");
  const messagesEl=document.getElementById("landingSupportMessages");
  const topics=document.getElementById("landingSupportTopics");
  const form=document.getElementById("landingSupportForm");
  const input=document.getElementById("landingSupportInput");
  const sendButton=document.getElementById("landingSupportSend");
  if(!backdrop||!openButton||!messagesEl||!form||!input||!sendButton)return;
  const endpoint="https://diamond-support-ai.jeffreygustave1.workers.dev";
  const history=[];
  let busy=false,started=false,previousFocus=null;
  function addMessage(text,role="assistant"){
    const row=document.createElement("div");row.className="landing-support-message-row"+(role==="user"?" user":"");
    const bubble=document.createElement("div");bubble.className="landing-support-message";bubble.textContent=text;
    row.appendChild(bubble);messagesEl.appendChild(row);messagesEl.scrollTop=messagesEl.scrollHeight;return row;
  }
  function start(){
    if(started)return;started=true;
    addMessage("Welcome to Diamond Lounge. I'm Diamond Support 💎. I can help with signing in, creating an account, password resets, and getting started. What can I help you with?");
  }
  function positionPanel(){
    if(!openButton||!panel)return;
    const rect=openButton.getBoundingClientRect();
    const margin=12;
    const width=Math.min(390,window.innerWidth-margin*2);
    const left=Math.max(margin,Math.min(rect.left,window.innerWidth-width-margin));
    let top=rect.bottom+8;
    const available=window.innerHeight-top-margin;
    if(available<260)top=Math.max(margin,rect.top-Math.min(560,window.innerHeight-margin*2)-8);
    panel.style.position="fixed";
    panel.style.right="auto";
    panel.style.bottom="auto";
    panel.style.left=left+"px";
    panel.style.top=top+"px";
    panel.style.width=width+"px";
    panel.style.maxHeight="calc(100dvh - "+(top+margin)+"px)";
  }
  function open(){
    previousFocus=document.activeElement;backdrop.hidden=false;positionPanel();start();input.focus();
  }
  function close(){
    backdrop.hidden=true;if(previousFocus&&previousFocus.focus)previousFocus.focus();
  }
  async function send(value){
    value=String(value||"").trim();if(!value||busy)return;
    addMessage(value,"user");history.push({role:"user",content:value});input.value="";
    busy=true;sendButton.disabled=true;input.disabled=true;
    const waiting=addMessage("Diamond Support is here with you…");
    try{
      const system="You are Diamond Support, the friendly official help assistant for Diamond Lounge. You are speaking to a visitor who may not have an account or may be unable to sign in. Help with account creation, sign-in, password reset, Google sign-in, guest access, phone verification, browser compatibility, and how to contact support. Give clear, calm, step-by-step help. Never ask for passwords, one-time verification codes, recovery codes, or payment details. Never claim to access, unlock, verify, or change an account. If a problem needs private account investigation, explain that you cannot inspect accounts from this public chat and guide the visitor to the appropriate safe recovery route or to contact the Diamond Lounge owner. Do not suggest paid upgrades; Diamond Lounge is intended to be free to use. Be concise, empathetic, and specific. This visitor is not signed in; do not assume they can access member-only pages.";
      const prior=history.slice(-8,-1).map(m=>({role:m.role,content:m.content.slice(0,1200)}));
      const payload=[{role:"user",content:system},...prior,{role:"user",content:value.slice(0,1500)}];
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:payload.slice(-12),client_time:{captured_at:new Date().toISOString(),time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone||""}})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||("Support service returned HTTP "+response.status));
      waiting.remove();
      const reply=String(data.reply||"I couldn't prepare a reply just now. Please try again.");
      addMessage(reply);history.push({role:"assistant",content:reply});
    }catch(error){
      waiting.remove();addMessage("I'm having trouble reaching Diamond Support right now. Please try again in a moment. "+String(error.message||""));
    }finally{busy=false;sendButton.disabled=false;input.disabled=false;input.focus();}
  }
  openButton.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();open();});
  // Delegated fallback keeps the launcher working if homepage scripts re-render the header.
  document.addEventListener("click",e=>{const trigger=e.target&&e.target.closest?e.target.closest("#landingSupportOpen"):null;if(trigger&&backdrop.hidden){e.preventDefault();open();}});
  window.addEventListener("resize",()=>{if(!backdrop.hidden)positionPanel();});
  window.addEventListener("scroll",()=>{if(!backdrop.hidden)positionPanel();},true);
  closeButton?.addEventListener("click",close);
  document.addEventListener("pointerdown",e=>{if(backdrop.hidden)return;if(!backdrop.querySelector("#landingSupportPanel")?.contains(e.target)&&e.target!==openButton&&!openButton.contains(e.target))close();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!backdrop.hidden)close();});
  form.addEventListener("submit",e=>{e.preventDefault();send(input.value);});
  topics?.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>send(b.textContent)));
})();