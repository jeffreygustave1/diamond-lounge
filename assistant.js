const button = document.getElementById("diamondAssistantButton");
const panel = document.getElementById("diamondAssistantPanel");
const closeButton = document.getElementById("diamondAssistantClose");
const listenButton = document.getElementById("diamondAssistantListen");
const stopButton = document.getElementById("diamondAssistantStop");
const statusNode = document.getElementById("diamondAssistantStatus");
const textForm = document.getElementById("diamondAssistantTextForm");
const textInput = document.getElementById("diamondAssistantText");
const wakeWordToggle = document.getElementById("diamondAssistantWakeWord");
const languageSelect = document.getElementById("diamondAssistantLanguage");
const frame = document.getElementById("diamondAssistantListeningFrame");
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

let recognition = null;
let listening = false;
let mode = "push";
let wakeArmed = false;
let lastCommandAt = 0;

function setStatus(message, active = false) {
    if (statusNode) {
        statusNode.textContent = message;
        statusNode.classList.toggle("is-active", active);
    }
    button?.classList.toggle("is-listening", active);
    if (listenButton) listenButton.disabled = active;
    if (stopButton) stopButton.disabled = !active;
    updateListeningFrame(active);
}

function updateListeningFrame(active) {
    if (!frame) return;
    if (!active) {
        frame.hidden = true;
        return;
    }
    const rail = document.querySelector(".servers");
    const main = document.querySelector(".dashboard > main");
    const members = document.getElementById("communitySidebar");
    const left = rail?.getBoundingClientRect();
    const right = members?.getBoundingClientRect();
    const mainRect = main?.getBoundingClientRect();
    const end = right?.width ? right.left : mainRect?.right || window.innerWidth;
    const start = left?.left ?? 0;
    frame.style.left = Math.max(2, start + 3) + "px";
    frame.style.top = "5px";
    frame.style.width = Math.max(0, end - start - 6) + "px";
    frame.style.height = Math.max(0, window.innerHeight - 10) + "px";
    frame.hidden = false;
}

function openPanel() {
    if (!panel) return;
    panel.hidden = false;
    button?.setAttribute("aria-expanded", "true");
    positionPanel();
}
function closePanel() {
    if (!panel) return;
    panel.hidden = true;
    button?.setAttribute("aria-expanded", "false");
}
function positionPanel() {
    if (!panel || panel.hidden || !button) return;
    const rect = button.getBoundingClientRect();
    const width = panel.getBoundingClientRect().width;
    const left = Math.min(Math.max(8, rect.right + 10), window.innerWidth - width - 8);
    const top = Math.min(Math.max(8, rect.top), window.innerHeight - panel.offsetHeight - 8);
    panel.style.left = left + "px";
    panel.style.top = top + "px";
}
function setMode(next) {
    mode = next;
    panel?.querySelectorAll("[data-assistant-mode]").forEach(item => {
        item.classList.toggle("is-selected", item.dataset.assistantMode === mode);
    });
    setStatus(mode === "handsfree"
        ? "Wake-word mode selected. Start listening, then say “Hey DIAMOND”. Keep this page open; background listening is not reliable."
        : mode === "text"
            ? "Text mode selected. Type a command below."
            : "Push-to-talk selected. Press Start listening before speaking.");
}

function minimizeCards() {
    const selectors = ".dl-screen-share-expanded, .dl-card-focused, .dl-card-pinned, .dl-watch-card-expanded, .social-card-expanded";
    const candidates = [...document.querySelectorAll(selectors)];
    let changed = 0;
    candidates.forEach(card => {
        const toggle = [...card.querySelectorAll('button[aria-label],button[title]')]
            .find(button => /minimize|collapse/i.test((button.getAttribute("aria-label") || "") + " " + (button.title || "")));
        if (toggle) {
            toggle.click();
            changed++;
        } else {
            const before = card.classList.contains("dl-screen-share-expanded") ||
                card.classList.contains("dl-card-focused") ||
                card.classList.contains("dl-card-pinned") ||
                card.classList.contains("dl-watch-card-expanded") ||
                card.classList.contains("social-card-expanded");
            card.classList.remove("dl-screen-share-expanded", "dl-card-focused", "dl-card-pinned", "dl-watch-card-expanded", "social-card-expanded");
            if (before) changed++;
        }
    });
    const expanded = [...document.querySelectorAll('[aria-expanded="true"]')].filter(el =>
        !el.closest(selectors) && /card|screen|share|watch/i.test((el.getAttribute("aria-label") || "") + " " + (el.title || ""))
    );
    expanded.forEach(el => { el.click(); changed++; });
    return changed;
}

function expandScreenShare() {
    const screenCard = document.querySelector(
        "#remoteScreenStage video, #remoteScreenStage .screen-share-card, .remote-screen-stage video, .dl-screen-share-card, .created-server-screen-share-tile, .remote-video-screen, .created-server-voice-stage .screen-share-tile"
    );
    if (!screenCard) return false;
    const tile = screenCard.closest(".dl-screen-share-tile, .screen-share-card, .remote-screen-tile, .voice-screen-card, .created-server-voice-stage") || screenCard;
    if (tile.classList.contains("dl-screen-share-expanded")) return true;
    const expand = tile.querySelector('[aria-label*="Expand"],[title*="Expand"],.dl-screen-share-expand');
    if (expand) expand.click();
    else tile.classList.add("dl-screen-share-expanded");
    return true;
}

function sendChatMessage(message) {
    const input = document.getElementById("messageInput");
    const form = document.getElementById("messageForm");
    if (!input || !form || !message.trim()) return "I can’t find an active lounge message box. Open a text channel first.";
    if (!window.confirm('DIAMOND is about to send this message:\n\n' + message + '\n\nSend it?')) return "Message cancelled.";
    input.value = message.trim().slice(0, 2000);
    form.requestSubmit();
    return "Sending your message.";
}

function setMemberVolume(name, level) {
    const target = String(name || "").trim().toLocaleLowerCase();
    const candidates = [...document.querySelectorAll("[data-uid], [data-peer-uid], [data-member-uid]")];
    const matches = candidates.map(card => {
        const labels = [...card.querySelectorAll(".created-server-voice-name-pill, .voice-member-name, .member-name, [data-member-name]")];
        const exact = labels.some(label => label.textContent.trim().toLocaleLowerCase() === target);
        return { card, exact, size: card.getBoundingClientRect().width * card.getBoundingClientRect().height };
    }).filter(item => item.exact && item.card.querySelector(".dl-card-menu-trigger"));
    matches.sort((x, y) => x.size - y.size);
    const match = matches[0];
    if (!match) return "I couldn’t find “" + name + "” in the current voice cards. Make sure they’re in this voice lounge.";
    const menu = match.card.querySelector(".dl-card-menu");
    const trigger = menu?.querySelector(".dl-card-menu-trigger");
    if (!menu || !trigger) return "I found “" + name + "”, but their audio controls aren’t available right now.";
    if (menu._panel?.hidden !== false) trigger.click();
    const panel = menu._panel || menu.querySelector(".dl-card-menu-panel");
    const slider = [...(panel?.querySelectorAll("label.dl-card-menu-slider") || [])]
        .find(label => /member volume/i.test(label.textContent))?.querySelector('input[type="range"]');
    if (!slider) {
        trigger.click();
        return "I found “" + name + "”, but their volume slider isn’t available.";
    }
    slider.value = String(Math.max(0, Math.min(10, Number(level))) * 10);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    trigger.click();
    return "Set " + name + "’s volume to " + level + " out of 10.";
}

function runCommand(raw) {
    const command = String(raw || "").trim().replace(/[.!?]+$/, "");
    if (!command) return;
    const normalized = command.toLowerCase();
    if (/^(hey\s+)?diamond\b[, ]*/i.test(command)) {
        const at = command.toLowerCase().indexOf("diamond");
        return runCommand(command.slice(at + 7).replace(/^\s*[, ]*/, ""));
    }
    if (/^(minimi[sz]e|collapse|hide) (all )?(the )?(cards|tiles)$/.test(normalized) ||
        /minimi[sz]e all cards/.test(normalized)) {
        const count = minimizeCards();
        setStatus(count ? "Done — I minimized the expanded cards." : "I couldn’t find any expanded cards to minimize.", listening);
        return;
    }
    if (/^(expand|open|enlarge) (the )?(screen|screen sharing|screen share)$/.test(normalized) ||
        /expand screen sharing/.test(normalized)) {
        setStatus(expandScreenShare() ? "Opening the shared screen." : "I don’t see an active screen share to expand.", listening);
        return;
    }
    const sendMatch = command.match(/^(?:send (?:a )?message(?: saying)?|message(?: saying)?)\s+(.+)$/i);
    if (sendMatch) {
        setStatus(sendChatMessage(sendMatch[1]), listening);
        return;
    }
    const volumeMatch = command.match(/^(?:set )?(?:volume\s+(\d{1,2})\s+for\s+(.+)|(.+?)(?:'s)?\s+volume(?:\s+to)?\s+(\d{1,2}))$/i);
    if (volumeMatch) {
        const member = (volumeMatch[2] || volumeMatch[3] || "").trim();
        const level = Number(volumeMatch[1] || volumeMatch[4]);
        setStatus(setMemberVolume(member, level), listening);
        return;
    }
    setStatus("I heard: “" + command + "”. I don’t have an action for that command yet.", listening);
}

function stopListening(message = "Listening stopped.") {
    listening = false;
    wakeArmed = false;
    try { recognition?.stop(); } catch {}
    setStatus(message, false);
}
function startListening() {
    if (!SpeechRecognition) {
        setStatus("Speech recognition isn’t available in this browser. Use Text mode or try a supported desktop browser.");
        return;
    }
    if (listening) return;
    try {
        recognition = new SpeechRecognition();
        recognition.continuous = mode === "handsfree";
        recognition.interimResults = false;
        recognition.lang = languageSelect?.value || "en-US";
        recognition.onstart = () => {
            listening = true;
            setStatus(mode === "handsfree" ? "Listening for “Hey DIAMOND”…" : "Listening… speak your command.", true);
        };
        recognition.onresult = event => {
            for (let index = event.resultIndex; index < event.results.length; index++) {
                if (!event.results[index].isFinal) continue;
                const heard = event.results[index][0].transcript.trim();
                if (!heard) continue;
                if (mode === "handsfree" && wakeWordToggle?.checked) {
                    const match = heard.match(/hey\s+diamond\b[,: ]*(.*)$/i);
                    if (match) {
                        const remainder = match[1].trim();
                        if (remainder) runCommand(remainder);
                        else {
                            wakeArmed = true;
                            setStatus("I’m listening. What would you like me to do?", true);
                        }
                    } else if (wakeArmed) {
                        wakeArmed = false;
                        runCommand(heard);
                    }
                } else {
                    runCommand(heard);
                    if (mode === "push") stopListening("Command received.");
                }
            }
        };
        recognition.onerror = event => {
            const message = event.error === "not-allowed"
                ? "Microphone permission was blocked. Allow microphone access in your browser settings."
                : event.error === "no-speech"
                    ? "I didn’t hear anything. Try again or use Text mode."
                    : "Speech recognition stopped (" + event.error + "). You can use Text mode.";
            setStatus(message, false);
            listening = false;
        };
        recognition.onend = () => {
            if (listening && mode === "handsfree") {
                listening = false;
                window.setTimeout(() => {
                    if (!panel?.hidden && mode === "handsfree") startListening();
                }, 350);
            } else {
                listening = false;
                button?.classList.remove("is-listening");
                if (frame) frame.hidden = true;
                if (stopButton) stopButton.disabled = true;
                if (listenButton) listenButton.disabled = false;
            }
        };
        recognition.start();
    } catch (error) {
        setStatus("Could not start listening. Check microphone permission or use Text mode.");
        console.warn("DIAMOND assistant speech recognition:", error);
    }
}

button?.addEventListener("click", () => panel?.hidden ? openPanel() : closePanel());
const micTestButton = document.getElementById("diamondAssistantMicTest");
micTestButton?.addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("This browser does not expose microphone permission checks. Try a current version of Chrome or Edge, or use Text mode.");
        return;
    }
    micTestButton.disabled = true;
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
        setStatus("Microphone permission is working. Press Start listening to give DIAMOND a command.");
    } catch (error) {
        setStatus(error?.name === "NotAllowedError"
            ? "Microphone access is blocked. Allow it in your browser’s site settings, then try again."
            : "Microphone check failed. Check that a microphone is connected, or use Text mode.");
    } finally {
        micTestButton.disabled = false;
    }
});
closeButton?.addEventListener("click", closePanel);
panel?.querySelectorAll("[data-assistant-mode]").forEach(item => item.addEventListener("click", () => setMode(item.dataset.assistantMode)));
listenButton?.addEventListener("click", startListening);
stopButton?.addEventListener("click", () => stopListening());
textForm?.addEventListener("submit", event => {
    event.preventDefault();
    const value = textInput?.value.trim();
    if (!value) return;
    runCommand(value);
    textInput.value = "";
});
window.addEventListener("resize", () => {
    if (listening) updateListeningFrame(true);
    positionPanel();
});
window.addEventListener("scroll", positionPanel, true);
document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        stopListening("Listening stopped.");
        closePanel();
    }
});
panel?.querySelector('[data-assistant-mode="push"]')?.classList.add("is-selected");


let diamondPendingMessage=null;
function diamondSpeak(message){setStatus(message,listening);if("speechSynthesis"in window){speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(message);utterance.lang=languageSelect?.value||"en-US";speechSynthesis.speak(utterance);}const log=document.getElementById("diamondAssistantConversation");if(log){const p=document.createElement("p");p.className="dl-ai-line dl-ai-reply";p.textContent=message;log.append(p);log.scrollTop=log.scrollHeight;}}
function diamondRunCommand(raw){let c=String(raw||"").trim().replace(/[.!?]+$/,"");if(!c)return;const n=c.toLowerCase();
if(diamondPendingMessage){if(diamondPendingMessage.step==="who"){diamondPendingMessage.name=c;diamondPendingMessage.step="what";diamondSpeak("Okay. What would you like me to say to "+c+"?");return;}if(diamondPendingMessage.step==="what"){diamondPendingMessage.text=c;diamondPendingMessage.step="confirm";diamondSpeak("Here’s the message for "+diamondPendingMessage.name+": "+c+". Say yes to confirm or no to cancel.");return;}if(diamondPendingMessage.step==="confirm"){if(/^(yes|send|confirm|do it)$/i.test(n)){diamondPendingMessage=null;diamondSpeak("I’m sorry — private-message sending is not connected to me yet, so I have not sent anything. Open the member’s DM and send it there for now.");return;}if(/^(no|cancel|stop)$/i.test(n)){diamondPendingMessage=null;diamondSpeak("Cancelled. Nothing was sent.");return;}diamondSpeak("Please say yes to confirm or no to cancel.");return;}}
if(/^(hey\s+)?diamond\b[, ]*/i.test(c))c=c.replace(/^(hey\s+)?diamond\b[, ]*/i,"").trim();
if(/^(what time is it|time|tell me the time)$/i.test(c)){diamondSpeak("It’s "+new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date())+".");return;}
if(/^(how are you|how are you doing today|how's it going|what's up)$/i.test(c)){diamondSpeak("I’m doing great, thanks for asking. I’m ready to help you around Diamond Lounge. What are we working on?");return;}
if(/^(hello|hi|hey|good morning|good afternoon|good evening)$/i.test(c)){diamondSpeak("Hey! I’m DIAMOND. Good to hear from you. What can I help with?");return;}
if(/^(help|commands|what can you do|show commands)$/i.test(c)){diamondSpeak("Try: what time is it; how are you; minimize all cards; expand screen sharing; send a message; set a member’s volume to 7; or clear assistant conversation.");return;}
if(/^(send (a )?message|message someone|dm someone|send a dm)$/i.test(c)){diamondPendingMessage={step:"who"};diamondSpeak("Absolutely. Who would you like to message?");return;}
if(/^(clear|erase) (the )?(assistant )?(conversation|chat)$/i.test(c)){document.getElementById("diamondAssistantConversation")?.replaceChildren();diamondSpeak("Fresh start. What’s up?");return;}
const vol=c.match(/^(?:set )?(?:volume\s+(\d{1,2})\s+for\s+(.+)|(.+?)(?:'s)?\s+volume(?:\s+to)?\s+(\d{1,2}))$/i);if(vol){const name=(vol[2]||vol[3]||"").trim(),level=Number(vol[1]||vol[4]);const cards=[...document.querySelectorAll("[data-uid],[data-peer-uid],[data-member-uid]")];const card=cards.find(x=>[...x.querySelectorAll(".created-server-voice-name-pill,.voice-member-name,.member-name,[data-member-name]")].some(y=>y.textContent.trim().toLowerCase()===name));const trigger=card?.querySelector(".dl-card-menu-trigger");if(!trigger){diamondSpeak("I can’t find "+name+" in the current voice controls.");return;}trigger.click();const slider=[...(card.querySelector(".dl-card-menu-panel")?.querySelectorAll('input[type="range"]')||[])].find(x=>/volume/i.test(x.closest("label")?.textContent||""));if(!slider){trigger.click();diamondSpeak("I found "+name+", but their individual volume slider isn’t available.");return;}slider.value=String(Math.max(0,Math.min(10,level))*10);slider.dispatchEvent(new Event("input",{bubbles:true}));trigger.click();diamondSpeak("Set "+name+"’s volume to "+level+" out of 10.");return;}
if(/^(minimi[sz]e|collapse|hide) (all )?(the )?(cards|tiles)$/i.test(c)){const count=minimizeCards();diamondSpeak(count?"Done — minimized "+count+" expanded card(s).":"I couldn’t find any expanded cards.");return;}
if(/^(expand|open|enlarge) (the )?(screen|screen sharing|screen share)$/i.test(c)){diamondSpeak(expandScreenShare()?"Opening the shared screen.":"I don’t see an active screen share.");return;}
const msg=c.match(/^(?:send (?:a )?message(?: saying)?|message(?: saying)?)\s+(.+)$/i);if(msg){diamondSpeak(sendChatMessage(msg[1]));return;}
diamondSpeak("I heard: "+c+". I don’t have that action connected yet. Say help to hear what I can do.");}
function runCommand(raw){const log=document.getElementById("diamondAssistantConversation");if(log){const p=document.createElement("p");p.className="dl-ai-line dl-ai-user";p.textContent=String(raw);log.append(p);}diamondRunCommand(raw);}

document.querySelectorAll("[data-ai-light]").forEach(option=>option.addEventListener("click",()=>{const color=option.dataset.aiLight,status=document.getElementById("diamondAssistantLightStatus"),dot=document.querySelector(".dl-ai-assistant-dot");if(color!=="green"){if(status)status.textContent=color.toUpperCase()+" is a premium preview. Secure purchase and entitlement verification are not connected yet, so this color has not been applied.";return;}if(dot){dot.style.background="#42d98a";dot.style.boxShadow="0 0 12px rgba(66,217,138,.9)";}if(status)status.textContent="Current indicator: Green · Free";}));
