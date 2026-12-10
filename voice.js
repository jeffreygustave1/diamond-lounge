import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";

import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDoc,
    onSnapshot,
    query,
    setDoc,
    serverTimestamp,
    updateDoc,
    where
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

/* ==========================================
   SETTINGS
========================================== */

const HEARTBEAT_MS = 10000;
const STALE_AFTER_MS = 90000;
const GUEST_VOICE_LIMIT_MS = 30 * 60 * 1000;
let guestVoiceTimer = null;
let guestSignInPromise = null;

// Presence expiry uses Firestore server timestamps so old participant
// documents do not appear newly online after a page refresh.
function presenceAgeMs(room, member) {
    if (!room || !member?.uid) return Infinity;
    const serverTime = member.heartbeatServerAt?.toMillis?.();
    if (Number.isFinite(serverTime)) return Math.max(0, Date.now() - serverTime);
    const legacyTime = Number(member.heartbeatAt || 0);
    return legacyTime > 0 ? Math.max(0, Date.now() - legacyTime) : Infinity;
}
function isPresenceFresh(room, member) {
    return Boolean(member?.uid) && presenceAgeMs(room, member) < STALE_AFTER_MS;
}

const ICE_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.relay.metered.ca:80" },
    {
        urls: "turn:global.relay.metered.ca:80",
        username: "aa74c4572f5063c393acfe40",
        credential: "NzdXtF8nNR6Nl6Uf"
    },
    {
        urls: "turn:global.relay.metered.ca:80?transport=tcp",
        username: "aa74c4572f5063c393acfe40",
        credential: "NzdXtF8nNR6Nl6Uf"
    },
    {
        urls: "turn:global.relay.metered.ca:443",
        username: "aa74c4572f5063c393acfe40",
        credential: "NzdXtF8nNR6Nl6Uf"
    },
    {
        urls: "turns:global.relay.metered.ca:443?transport=tcp",
        username: "aa74c4572f5063c393acfe40",
        credential: "NzdXtF8nNR6Nl6Uf"
    }
];
// Share the same relay configuration with private DM calls.
window.diamondVoiceIceServers = ICE_SERVERS;

/* ==========================================
   DOM ELEMENTS
========================================== */

const panel = document.getElementById("voicePanel");

const channelItems = [
    ...document.querySelectorAll(".voice-channel")
];

const joinButton = document.getElementById("joinVoiceButton");
const muteButton = document.getElementById("muteToggleBtn");
const cameraButton = document.getElementById("cameraToggleBtn");
const screenButton = document.getElementById("screenToggleBtn");
const leaveButton = document.getElementById("leaveVoiceButton");

const controlsRow = document.getElementById("voiceControls");
const leaveRow = document.getElementById("voiceLeaveRow");

const joinSlots = [
    ...document.querySelectorAll(".voice-join-slot")
];

const countElements = [
    ...document.querySelectorAll("[data-voice-count]")
];

const statusElement = document.getElementById("voiceStatus");
const guestVoiceKickDialog = document.getElementById("guestVoiceKickDialog");
const guestVoiceKickOk = document.getElementById("guestVoiceKickOk");
guestVoiceKickOk?.addEventListener("click", () => {
    try {
        if (user?.uid) localStorage.removeItem(`diamondLoungeGuestVoiceStartedAt:${user.uid}`);
    } catch (error) {
        console.warn("Guest voice timer storage could not be cleared:", error);
    }
    if (guestVoiceKickDialog) guestVoiceKickDialog.hidden = true;
});
const participantsElement = document.getElementById("voiceParticipants");
const countElement = document.getElementById("voiceParticipantCount");


const audioContainer = document.getElementById("remoteAudioContainer");

/* Browser autoplay protection: remote voice tracks often arrive after the
   original Join click has expired. Retry every remote audio element on the
   next real user gesture, while preserving each listener's mute/deafen choice. */
function retryRemoteVoiceAudio() {
    peers.forEach((peer, uid) => {
        const audio = peer.audio;
        if (!audio || !audio.srcObject) return;
        audio.autoplay = true;
        audio.playsInline = true;
        audio.muted = deafened || Boolean(localPeerAudioMuted.get(uid));
        audio.volume = outputVolume * (localPeerAudioVolumes.get(uid) ?? 1);
        if (speakerOutputDeviceId && typeof audio.setSinkId === "function") {
            void audio.setSinkId(speakerOutputDeviceId).catch(error =>
                console.warn("Remote voice output device retry failed:", error)
            );
        }
        if (audio.paused) {
            audio.play().catch(error => {
                console.warn("Remote voice playback is still blocked:", error);
            });
        }
    });
}
document.addEventListener("pointerdown", retryRemoteVoiceAudio, true);
document.addEventListener("keydown", retryRemoteVoiceAudio, true);

const videoGrid = document.getElementById("remoteVideoGrid");
const screenShareStage = document.getElementById("screenShareStage");
const remoteScreenContainer = document.getElementById("remoteScreenContainer");

/* ==========================================
   STATE
========================================== */

let user = null;
let selectedChannel = null;
let roomId = null;
let sessionId = null;

let localStream = null;
let cameraStream = null;
let screenStream = null;
let screenAudioEnabled = false;
let screenAudioContext = null;
let screenAudioMixStream = null;
let screenAudioSources = [];
let localCameraCanvasPreview = null;

let heartbeatTimer = null;

let stopParticipants = null;
let stopCalls = null;

let muted = false;
let cameraOn = false;
let screenOn = false;
let deafened = false;
let raisedHand = false;
let outputVolume = 1;
let speakerOutputDeviceId = "";
let microphoneInputDeviceId = "";
let joining = false;
let activeVoiceProfile = {};
let activeVoiceServerName = "";

const participants = new Map();
const peers = new Map();
// Per-listener playback mute preferences for each remote member; never changes their microphone.
const localPeerAudioMuted = new Map();
const localPeerAudioVolumes = new Map();
const activeRemoteScreenUids = new Set();
const outgoingCalls = new Map();
const incomingCalls = new Map();
const stopCounts = new Map();
const voiceSidebarProfileCache = new Map();

// Small in-memory diagnostic history for tracing presence and call signaling.
// Keeps only recent events and does not write diagnostic data to Firestore.
const voiceDebugEvents = [];
function voiceDebug(event, detail = {}) {
    const entry = {
        at: new Date().toISOString(),
        event,
        roomId,
        uid: user?.uid || null,
        ...detail
    };
    voiceDebugEvents.push(entry);
    if (voiceDebugEvents.length > 80) voiceDebugEvents.shift();
    console.info("[Diamond Voice]", event, detail);
}

/* ==========================================
   LIVE SPEAKER ACTIVITY METERS
   Uses actual microphone/remote WebRTC audio energy.
   The green tile ring is active only while speech is detected.
========================================== */

const voiceActivityMeters = new Map();
let voiceActivityContext = null;
let voiceActivityFrame = 0;

function getVoiceActivityContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!voiceActivityContext || voiceActivityContext.state === "closed") {
        voiceActivityContext = new AudioContextClass();
    }
    if (voiceActivityContext.state === "suspended") {
        void voiceActivityContext.resume().catch(() => {});
    }
    return voiceActivityContext;
}

function stopVoiceActivityMeter(uid) {
    const meter = voiceActivityMeters.get(uid);
    if (!meter) return;
    meter.source?.disconnect();
    meter.analyser?.disconnect();
    voiceActivityMeters.delete(uid);
    window.diamondVoiceTileRoots?.get(uid)?.classList.remove("is-speaking");
}

function startVoiceActivityMeter(uid, stream) {
    if (!uid || !stream?.getAudioTracks?.().some(track => track.readyState === "live")) return;
    stopVoiceActivityMeter(uid);

    const context = getVoiceActivityContext();
    if (!context) return;

    try {
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.35;
        const source = context.createMediaStreamSource(stream);
        source.connect(analyser);
        voiceActivityMeters.set(uid, {
            source,
            analyser,
            samples: new Uint8Array(analyser.fftSize),
            active: false,
            lastSignalAt: 0
        });
        if (!voiceActivityFrame) voiceActivityFrame = requestAnimationFrame(updateVoiceActivityMeters);
    } catch (error) {
        console.warn("Voice activity meter could not start:", uid, error);
    }
}

function updateVoiceActivityMeters() {
    voiceActivityFrame = 0;
    const now = performance.now();

    voiceActivityMeters.forEach((meter, uid) => {
        meter.analyser.getByteTimeDomainData(meter.samples);
        let sum = 0;
        for (let i = 0; i < meter.samples.length; i++) {
            const sample = (meter.samples[i] - 128) / 128;
            sum += sample * sample;
        }
        const rms = Math.sqrt(sum / meter.samples.length);
        const track = [...(uid === user?.uid ? localStream : peers.get(uid)?.audio?.srcObject)?.getAudioTracks?.() || []]
            .find(item => item.readyState === "live");
        const permitted = uid !== user?.uid || !muted;
        const speakingNow = Boolean(track && !track.muted && track.enabled && permitted && rms > 0.035);

        if (speakingNow) meter.lastSignalAt = now;
        const active = speakingNow || (meter.active && now - meter.lastSignalAt < 180);
        meter.active = active;
        const tile = window.diamondVoiceTileRoots?.get(uid);
        if (tile && tile.classList.contains("is-speaking") !== active) {
            tile.classList.toggle("is-speaking", active);
        }
    });

    if (voiceActivityMeters.size) {
        voiceActivityFrame = requestAnimationFrame(updateVoiceActivityMeters);
    }
}

function stopAllVoiceActivityMeters() {
    if (voiceActivityFrame) cancelAnimationFrame(voiceActivityFrame);
    voiceActivityFrame = 0;
    [...voiceActivityMeters.keys()].forEach(stopVoiceActivityMeter);
}


/* ==========================================
   JOIN / LEAVE SOUND TRACKING
========================================== */

let previousVoiceMembers = new Set();
let voiceSnapshotInitialized = false;

/* ==========================================
   GENERAL HELPERS
========================================== */

function publishVoiceUiState() {
    const detail = {
        connected: Boolean(localStream),
        joining,
        muted,
        cameraOn,
        screenOn,
        deafened,
        raisedHand,
        speakerOutputActive: Boolean(speakerOutputDeviceId),
        selectedChannel,
        roomId,
        status: statusElement?.textContent || "",
        serverName: activeVoiceServerName,
        outputVolume,
        microphoneInputDeviceId,
        speakerOutputDeviceId
    };
    window.dispatchEvent(new CustomEvent("diamond-voice-state", { detail }));
}

function setStatus(message) {
    if (statusElement) {
        statusElement.textContent = message;
    }
    publishVoiceUiState();
}

function makeRoomId(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

function setPressed(button, on) {
    if (button) {
        button.setAttribute("aria-pressed", String(on));
    }
}

function setButtonLabel(button, text) {
    const label = button?.querySelector(".voice-control-label");

    if (label) {
        label.textContent = text;
    }
}

const VOICE_COSMETIC_BADGE_SYMBOLS = {
    comet: "☄", starlight: "✦", music: "♫", gamer: "⌘", creator: "✧",
    artist: "❖", explorer: "⌖", builder: "⚒", bookworm: "▤", bloom: "✿",
    frost: "❄", flame: "♨", crown: "♛", moon: "☾", crystal: "◇"
};
function applyVoiceAvatarCosmetics(element, cosmetics) {
    if (!element) return;
    const c = cosmetics && typeof cosmetics === "object" ? cosmetics : {};
    [...element.classList].filter(name =>
        name.startsWith("dl-aura-") || name.startsWith("dl-frame-")
    ).forEach(name => element.classList.remove(name));
    if (["moonlight","starlight","aurora","nebula","ember","frost","rose"].includes(c.aura)) {
        element.classList.add("dl-aura-" + c.aura);
    }
    if (["silver","gold","diamond","aurora","obsidian","rose","celestial","sapphire"].includes(c.frame)) {
        element.classList.add("dl-frame-" + c.frame);
    }
}

function renderVoiceRowMiniMembers(row, members) {
    if (!row) return;
    let strip = row.querySelector(".voice-row-member-avatars");
    const displayedMembers = members;
    const live = displayedMembers.slice(0, 4);
    if (!live.length) {
        strip?.remove();
        row.classList.remove("has-voice-members");
        return;
    }
    if (!strip) {
        strip = document.createElement("div");
        strip.className = "voice-row-member-avatars";
        const head = row.querySelector(".voice-row-head");
        if (head) head.insertAdjacentElement("afterend", strip);
        else row.append(strip);
    }
    strip.replaceChildren();
    row.classList.add("has-voice-members");
    live.forEach(person => {
        const avatar = document.createElement("span");
        avatar.className = "voice-row-member-avatar";
        avatar.textContent = person.isVoiceBot ? "✦" : String(person.name || "M").trim().slice(0, 1).toUpperCase();
        avatar.title = person.name || "Member";
        strip.append(avatar);
        if (person.isVoiceBot) {
            avatar.style.background = "#1d4ed8";
            avatar.style.color = "#ffffff";
            return;
        }
        let profilePromise = voiceSidebarProfileCache.get(person.uid);
        if (!profilePromise) {
            profilePromise = getDoc(doc(db, "users", person.uid))
                .then(snapshot => snapshot.exists() ? snapshot.data() : {})
                .catch(() => ({}));
            voiceSidebarProfileCache.set(person.uid, profilePromise);
        }
        profilePromise.then(profile => {
            if (!avatar.isConnected) return;
            if (typeof profile.picture === "string" && profile.picture) {
                avatar.replaceChildren();
                const image = document.createElement("img");
                image.src = profile.picture;
                image.alt = "";
                avatar.append(image);
            } else {
                const colors = {
                    gold: ["#c7a96b", "#1a1610", "G"],
                    silver: ["#c9ccd2", "#191a1d", "S"],
                    emerald: ["#4f8a63", "#eef7f0", "E"],
                    ruby: ["#a5535a", "#fbeeee", "R"],
                    royal: ["#5a5fa5", "#eeeffb", "V"],
                    diamond: ["#2b2924", "#e1c98f", "✦"]
                };
                const preset = colors[profile.avatar] || colors.diamond;
                avatar.style.background = preset[0];
                avatar.style.color = preset[1];
                avatar.textContent = preset[2];
            }
            applyVoiceAvatarCosmetics(avatar, profile.cosmetics);
            const cosmeticBadges = Array.isArray(profile.cosmetics?.badges)
                ? profile.cosmetics.badges.filter(id => VOICE_COSMETIC_BADGE_SYMBOLS[id]).slice(0, 3)
                : [];
            if (cosmeticBadges.length) {
                avatar.title = (profile.displayName || person.name || "Member") + " · " + cosmeticBadges.join(", ");
            }
        });
    });
    if (displayedMembers.length > live.length) {
        const extra = document.createElement("span");
        extra.className = "voice-row-member-extra";
        extra.textContent = "+" + (displayedMembers.length - live.length);
        strip.append(extra);
    }
}

/* ==========================================
   VOICE CHANNEL COUNTS
========================================== */

function watchChannelCounts() {
    countElements.forEach((element) => {
        const name = element.dataset.voiceCount;

        if (!name) return;

        const room = makeRoomId(name);

        stopCounts.get(room)?.();
        stopCounts.delete(room);

        const unsubscribe = onSnapshot(
            collection(db, "voiceRooms", room, "participants"),

            (snapshot) => {
                const liveMembers = snapshot.docs
                    .map(entry => entry.data())
                    .filter(member => isPresenceFresh(room, member))
                .sort((a, b) => presenceAgeMs(room, a) - presenceAgeMs(room, b));
                const live = liveMembers.length;
                const displayedCount = live > 0 ? live + 1 : 0;

                element.textContent =
                    displayedCount === 0
                        ? "No one in voice"
                        : displayedCount === 1
                            ? "1 in voice"
                            : `${displayedCount} in voice`;

                element.classList.toggle("has-people", displayedCount > 0);
                renderVoiceRowMiniMembers(element.closest(".voice-row"), liveMembers);
            },

            (error) => {
                console.error("Voice count listener failed:", error);
                element.textContent = "No one in voice";
            }
        );

        stopCounts.set(room, unsubscribe);
    });
}

/* ==========================================
   PARTICIPANT LIST
========================================== */

function renderParticipants() {
    if (!participantsElement) return;

    const online = [...participants.values()]
        .filter((person) => presenceAgeMs(roomId, person) < STALE_AFTER_MS)
        .sort((a, b) => a.name.localeCompare(b.name));
    const displayedMembers = online;

    participantsElement.replaceChildren();

    if (countElement) {
        countElement.textContent = String(displayedMembers.length);
    }

    if (!displayedMembers.length) {
        const empty = document.createElement("li");

        empty.className = "voice-empty";
        empty.textContent = "No one is here yet.";

        participantsElement.appendChild(empty);
        return;
    }

    displayedMembers.forEach((person) => {
        const item = document.createElement("li");
        item.className = "voice-participant";

        const dot = document.createElement("i");
        dot.className = "voice-speaking-indicator";

        const label = document.createElement("span");
        label.textContent =
            `${person.name}${person.uid === user?.uid ? " (you)" : ""}`;
        const cosmetics = person.cosmetics && typeof person.cosmetics === "object" ? person.cosmetics : {};
        if (["champagne","silverline","aurora","sapphire","rosegold","obsidian","emerald","violet"].includes(cosmetics.nameplate)) {
            label.classList.add("dl-nameplate-" + cosmetics.nameplate);
        }
        const cosmeticRail = document.createElement("span");
        cosmeticRail.className = "dl-cosmetic-badge-rail";
        (Array.isArray(cosmetics.badges) ? cosmetics.badges : []).slice(0, 3).forEach(id => {
            const symbol = VOICE_COSMETIC_BADGE_SYMBOLS[id];
            if (!symbol) return;
            const chip = document.createElement("span");
            chip.className = "dl-cosmetic-badge-chip";
            chip.textContent = symbol;
            chip.title = id;
            cosmeticRail.append(chip);
        });

        const badges = document.createElement("em");
        badges.className = "voice-badges";

        if (person.cameraOn) {
            badges.textContent += "📷";
        }

        if (person.screenOn) {
            badges.textContent += "🖥️";
        }

        item.append(dot, label, cosmeticRail, badges);
        participantsElement.appendChild(item);
    });
}

/* ==========================================
   REMOTE VIDEO
========================================== */

function getVoiceScreenTileHost() {
    const active = window.diamondActiveVoiceStage;
    return active?.isConnected ? active : (document.querySelector(".created-server-voice-stage") || remoteScreenContainer);
}

function retryRemoteVideoPlayback(video, tile) {
    if (!video) return;
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.setAttribute("autoplay", "");
    video.setAttribute("playsinline", "");
    const attempt = () => {
        if (!video.isConnected || tile?.hidden || !video.srcObject) return;
        const tracks = video.srcObject.getVideoTracks?.() || [];
        if (!tracks.some(track => track.readyState === "live" && !track.muted)) return;
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.paused) return;
        video.play().catch(error => {
            if (error?.name !== "AbortError") console.warn("Screen-share playback retry:", error);
        });
    };
    requestAnimationFrame(() => requestAnimationFrame(attempt));
    video.addEventListener("loadeddata", attempt, { once: true });
    video.addEventListener("canplay", attempt, { once: true });
    setTimeout(attempt, 180);
    setTimeout(attempt, 650);
}

function ensureScreenShareExpandControl(tile) {
    if (!tile || tile.querySelector(".dl-screen-share-expand")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dl-screen-share-expand";
    button.textContent = "Expand";
    button.setAttribute("aria-label", "Expand shared screen");
    button.addEventListener("click", () => {
        const expanded = tile.classList.toggle("dl-screen-share-expanded");
        button.textContent = expanded ? "Minimize" : "Expand";
        button.setAttribute("aria-label", expanded ? "Minimize shared screen" : "Expand shared screen");
    });
    tile.append(button);
}

// Shared transparent per-card controls used by voice, camera, screen-share and Watch cards.
window.diamondAttachCardMenu = function(tile, options = {}) {
    if (!tile) return null;
    const previousMenu = tile.querySelector(":scope > .dl-card-menu");
    previousMenu?._panel?.remove();
    previousMenu?.remove();
    const root = document.createElement("div");
    root.className = "dl-card-menu";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "dl-card-menu-trigger";
    trigger.textContent = "⋯";
    trigger.setAttribute("aria-label", "Card options");
    trigger.title = "Card options";
    const panel = document.createElement("div");
    panel.className = "dl-card-menu-panel";
    panel.hidden = true;
    panel.setAttribute("role", "menu");
    root._panel = panel;
    const close = () => { panel.hidden = true; panel.remove(); root.classList.remove("is-open"); trigger.setAttribute("aria-expanded", "false"); };
    const addAction = (label, handler, className = "") => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = ("dl-card-menu-action " + className).trim();
        const resolveLabel = () => typeof label === "function" ? label() : label;
        button.textContent = resolveLabel();
        button.refreshLabel = () => { button.textContent = resolveLabel(); };
        button.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            handler?.();
            close();
        });
        panel.append(button);
        return button;
    };
    const addSlider = (label, initial, onChange, suffix = "%", max = 150) => {
        const wrap = document.createElement("label");
        wrap.className = "dl-card-menu-slider";
        const heading = document.createElement("span");
        const name = document.createElement("span");
        name.textContent = label;
        const value = document.createElement("output");
        value.textContent = Math.round(initial) + suffix;
        heading.append(name, value);
        const input = document.createElement("input");
        input.type = "range";
        input.min = "0";
        input.max = String(max);
        input.step = "1";
        input.value = String(Math.max(0, Math.min(max, Number(initial) || 0)));
        input.addEventListener("input", () => {
            value.textContent = input.value + suffix;
            onChange?.(Number(input.value));
        });
        wrap.append(heading, input);
        panel.append(wrap);
        return input;
    };

    if (options.onMuteChange) {
        let muteAction;
        const refreshMute = () => {
            const muted = Boolean(options.getMuted?.());
            if (muteAction) muteAction.textContent = muted ? "Unmute audio" : "Mute audio";
        };
        muteAction = addAction(Boolean(options.getMuted?.()) ? "Unmute audio" : "Mute audio", () => {
            options.onMuteChange(!Boolean(options.getMuted?.()));
            refreshMute();
        }, "is-audio");
        root.refreshMute = refreshMute;
    } else if (options.muteUnavailable) {
        const note = document.createElement("p");
        note.className = "dl-card-menu-note";
        note.textContent = options.muteUnavailable;
        panel.append(note);
    }

    (options.extraActions || []).forEach(action => {
        if (action && typeof action.handler === "function") {
            addAction(action.label || "More options", action.handler, action.className || "");
        }
    });
    root.refreshActions = () => panel.querySelectorAll(".dl-card-menu-action").forEach(button => button.refreshLabel?.());

    const targets = () => {
        const result = typeof options.brightnessTargets === "function" ? options.brightnessTargets() : options.brightnessTargets;
        return (Array.isArray(result) ? result : [result]).filter(Boolean);
    };
    addSlider("Brightness", options.brightness ?? 100, value => {
        targets().forEach(element => element.style.filter = "brightness(" + (value / 100) + ")");
        tile.dataset.dlCardBrightness = String(value);
    });
    if (options.onVolumeChange) {
        addSlider("Member volume", options.volume ?? 100, value => options.onVolumeChange(value), "%", 100);
    } else if (options.volumeUnavailable) {
        const note = document.createElement("p");
        note.className = "dl-card-menu-note";
        note.textContent = options.volumeUnavailable;
        panel.append(note);
    }
    if (tile.matches(".created-server-voice-tile")) {
        addAction(
            () => tile.classList.contains("dl-media-expanded") ? "Minimize member card" : "Expand member card",
            () => {
                // Keep the menu action functional even if the shared media module
                // has not finished initializing on a mobile Safari page restore.
                if (typeof window.diamondToggleMediaExpanded === "function") {
                    window.diamondToggleMediaExpanded(tile);
                    return;
                }
                const stage = tile.closest("#loungeVoiceStage, .created-server-voice-stage, .created-server-voice-stage-mobile");
                if (!stage) return;
                const expanding = !tile.classList.contains("dl-media-expanded");
                stage.querySelectorAll(".created-server-voice-tile.dl-media-expanded").forEach(other => {
                    other.classList.remove("dl-media-expanded");
                    other.setAttribute("aria-expanded", "false");
                    other.style.removeProperty("order");
                });
                tile.classList.toggle("dl-media-expanded", expanding);
                tile.setAttribute("aria-expanded", String(expanding));
                Array.from(stage.children).forEach(child => {
                    child.style.setProperty("order", expanding && child === tile ? "-100" : "0", "important");
                });
                if (!expanding) Array.from(stage.children).forEach(child => child.style.removeProperty("order"));
                stage.scrollTo?.({ top: 0, behavior: "smooth" });
            }
        );
    }
    addAction("Focus this card", () => tile.classList.toggle("dl-card-focused"));
    addAction("Focus active speaker", () => {
        const stage = tile.closest("#loungeVoiceStage, .created-server-voice-stage, .dl-watch-voice-grid") || document;
        const speaker = stage.querySelector(".is-speaking");
        if (speaker) {
            document.querySelectorAll(".dl-card-focused").forEach(card => card.classList.remove("dl-card-focused"));
            speaker.classList.add("dl-card-focused");
            speaker.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "nearest" });
        } else {
            tile.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
    });
    addAction(() => window.diamondVoiceControls?.getState?.()?.deafened ? "Restore all voice audio" : "Deafen all voice audio", () => {
        const state = window.diamondVoiceControls?.getState?.();
        if (state?.connected && !state.deafened) window.diamondVoiceControls?.toggleDeafen?.();
        else if (state?.connected && state.deafened) window.diamondVoiceControls?.toggleDeafen?.();
    }, "is-audio");
    addAction("Bring card into view", () => tile.scrollIntoView?.({ behavior: "smooth", block: "center", inline: "nearest" }));
    addAction(() => tile.classList.contains("dl-card-pinned") ? "Unpin card" : "Pin card to top", () => {
        const pinned = tile.classList.toggle("dl-card-pinned");
        tile.style.order = pinned ? "-1" : "";
        tile.dataset.dlCardPinned = String(pinned);
    });
    const memberId = tile.dataset.peerUid || tile.dataset.uid || tile.dataset.memberUid;
    if (memberId) {
        addAction("Copy member ID", () => {
            if (navigator.clipboard?.writeText) navigator.clipboard.writeText(memberId).catch(() => {});
            else {
                const field = document.createElement("textarea");
                field.value = memberId;
                field.style.position = "fixed";
                field.style.opacity = "0";
                document.body.append(field);
                field.select();
                try { document.execCommand("copy"); } catch (_) {}
                field.remove();
            }
        });
    }
    if (memberId && memberId !== user?.uid) {
        const voiceMember = participants.get(memberId);
        const memberForActions = {
            uid: memberId,
            displayName: voiceMember?.name || tile.dataset.memberName || tile.dataset.displayName || "Diamond Lounge member",
            fullName: voiceMember?.name || tile.dataset.memberName || tile.dataset.displayName || "Diamond Lounge member"
        };
        addAction("View member profile", () => {
            if (typeof window.diamondOpenMemberProfile === "function") {
                window.diamondOpenMemberProfile(memberForActions);
            } else {
                console.warn("[Diamond Voice] Member profile action is not available yet.");
            }
        });
        addAction("Send direct message", () => {
            if (typeof window.diamondOpenMemberConversation === "function") {
                void window.diamondOpenMemberConversation(memberForActions);
            } else {
                console.warn("[Diamond Voice] Direct message action is not available yet.");
            }
        });
    }
    const cardVideo = () => tile.querySelector("video:not([hidden])");
    if (document.fullscreenEnabled) {
        addAction("Open fullscreen", () => {
            if (document.fullscreenElement === tile) document.exitFullscreen?.();
            else tile.requestFullscreen?.().catch?.(() => {});
        });
    }
    if (document.pictureInPictureEnabled && cardVideo()) {
        addAction("Pop out video", () => {
            const video = cardVideo();
            if (!video) return;
            if (document.pictureInPictureElement === video) document.exitPictureInPicture?.();
            else video.requestPictureInPicture?.().catch?.(() => {});
        });
    }
    addAction(() => tile.classList.contains("dl-card-video-hidden") ? "Show video" : "Hide video locally", () => {
        const hidden = tile.classList.toggle("dl-card-video-hidden");
        tile.querySelectorAll("video, iframe").forEach(media => {
            if (media.closest(".dl-card-menu-panel")) return;
            media.style.visibility = hidden ? "hidden" : "";
        });
    });
    addAction("Reset adjustments", () => {
        targets().forEach(element => element.style.removeProperty("filter"));
        tile.dataset.dlCardBrightness = "100";
        const sliders = panel.querySelectorAll('input[type="range"]');
        sliders.forEach((slider, index) => {
            slider.value = "100";
            const output = slider.parentElement?.querySelector("output");
            if (output) output.textContent = "100%";
            if (index === 0) targets().forEach(element => element.style.removeProperty("filter"));
            else options.onVolumeChange?.(100);
        });
    });

    trigger.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const opening = panel.hidden;
        document.querySelectorAll(".dl-card-menu.is-open").forEach(menu => {
            if (menu !== root) {
                menu.classList.remove("is-open");
                const menuPanel = menu._panel || menu.querySelector(".dl-card-menu-panel");
                if (menuPanel) { menuPanel.hidden = true; menuPanel.remove(); }
                menu.querySelector(".dl-card-menu-trigger")?.setAttribute("aria-expanded", "false");
            }
        });
        panel.hidden = !opening;
        root.classList.toggle("is-open", opening);
        trigger.setAttribute("aria-expanded", String(opening));
        if (opening) {
            root.refreshMute?.();
            root.refreshActions?.();
            // Render outside transformed app/card ancestors and use document coordinates.
            if (panel.parentElement !== document.documentElement) document.documentElement.append(panel);
            panel.style.setProperty("position", "absolute", "important");
            const rect = trigger.getBoundingClientRect();
            const panelRect = panel.getBoundingClientRect();
            const panelHeight = Math.min(panel.scrollHeight || 260, window.innerHeight - 16);
            const left = Math.max(8, Math.min(window.innerWidth - panelRect.width - 8, rect.right - panelRect.width));
            let top = rect.top - panelHeight - 8;
            if (top < 8) top = rect.bottom + 8;
            top = Math.max(8, Math.min(window.innerHeight - panelHeight - 8, top));
            panel.style.left = (left + window.scrollX) + "px";
            panel.style.top = (top + window.scrollY) + "px";
        }
    });
    panel.addEventListener("click", event => event.stopPropagation());
    if (!window.__diamondCardMenuDismissBound) {
        window.__diamondCardMenuDismissBound = true;
        document.addEventListener("pointerdown", event => {
                if (event.target.closest?.(".dl-card-menu") || event.target.closest?.(".dl-card-menu-panel")) return;
            document.querySelectorAll(".dl-card-menu.is-open").forEach(menu => {
                menu.classList.remove("is-open");
                const menuPanel = menu._panel || menu.querySelector(".dl-card-menu-panel");
                if (menuPanel) menuPanel.hidden = true;
                menu.querySelector(".dl-card-menu-trigger")?.setAttribute("aria-expanded", "false");
            });
        });
        document.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            document.querySelectorAll(".dl-card-menu.is-open").forEach(menu => {
                menu.classList.remove("is-open");
                const menuPanel = menu._panel || menu.querySelector(".dl-card-menu-panel");
                if (menuPanel) menuPanel.hidden = true;
                menu.querySelector(".dl-card-menu-trigger")?.setAttribute("aria-expanded", "false");
            });
        });
    }
    root.append(trigger);
    tile.append(root);
    // Render the popup at document level so card transforms, overflow and stacking
    // contexts can never paint over it (including while reopening a muted member menu).
    panel.style.setProperty("position", "absolute", "important");
    document.documentElement.append(panel);
    return { root, panel, trigger, close };
};

function ensureLocalMediaMuteControl(tile, uid) {
    if (!tile || !uid || uid === user?.uid || tile.querySelector(":scope > .dl-card-menu")) return;
    window.diamondAttachCardMenu?.(tile, {
        brightnessTargets: () => [tile.querySelector("video")],
        getMuted: () => Boolean(localPeerAudioMuted.get(uid)),
        onMuteChange: nextMuted => {
            localPeerAudioMuted.set(uid, nextMuted);
            const remoteAudio = peers.get(uid)?.audio;
            if (remoteAudio) remoteAudio.muted = deafened || nextMuted;
            document.querySelectorAll(`.created-server-voice-tile[data-uid="${CSS.escape(uid)}"] .dl-card-menu`).forEach(menu => menu.refreshMute?.());
        },
        volume: Math.round((localPeerAudioVolumes.get(uid) ?? 1) * 100),
        onVolumeChange: value => {
            localPeerAudioVolumes.set(uid, value / 100);
            const audio = peers.get(uid)?.audio;
            if (audio) audio.volume = outputVolume * (value / 100);
        }
    });
}

function attachRemoteVideo(uid, label, stream, kind = "camera") {
    if (!stream) return;
    const callTile = kind === "camera" ? window.diamondVoiceTileRoots?.get(uid) : null;
    // Camera feeds belong inside their owner's member card. Never fall back
    // to the full-stage video grid, which can make a webcam cover the call.
    const destination = kind === "screen" ? getVoiceScreenTileHost() : callTile;
    if (!destination) return null;
    const tileId = "tile-" + kind + "-" + uid;
    let tile = document.getElementById(tileId);
    if (!tile) {
        tile = document.createElement("figure");
        tile.id = tileId;
        tile.dataset.peerUid = uid;
        tile.className = kind === "screen"
            ? "remote-video-tile remote-video-screen created-server-screen-share-tile"
            : "remote-video-tile remote-video-camera created-server-embedded-video";
        tile.hidden = true;
        const video = document.createElement("video");
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.style.objectFit = kind === "screen" ? "contain" : "cover";
        const caption = document.createElement("figcaption");
        caption.textContent = label + " — " + (kind === "screen" ? "Screen" : "Camera");
        tile.append(video, caption);
        destination.appendChild(tile);
        if (kind === "screen" && uid !== user?.uid) ensureLocalMediaMuteControl(tile, uid);
        if (callTile) callTile.classList.add("has-camera");
    } else if (tile.parentElement !== destination) {
        destination.appendChild(tile);
    }
    if (kind === "screen" && uid !== user?.uid) ensureLocalMediaMuteControl(tile, uid);
    if (kind === "camera" && callTile) {
        tile.classList.add("created-server-embedded-video");
        tile.classList.remove("remote-video-camera");
        callTile.classList.add("has-camera");
    }
    const video = tile.querySelector("video");
    if (video) {
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.style.display = "block";
        video.style.width = "100%";
        video.style.height = "100%";
        if (video.srcObject !== stream) video.srcObject = stream;
        const liveVideoTrack = stream.getVideoTracks().some(track => track.readyState === "live" && !track.muted);
        if (liveVideoTrack) {
            tile.hidden = false;
            retryRemoteVideoPlayback(video, tile);
        } else {
            // Remote ontrack commonly fires before the receiver unmutes.
            // Wait for the track's onunmute handler instead of calling play()
            // against a muted stream (which causes AbortError on Safari).
            tile.hidden = true;
        }
    }
    return tile;
}

function refreshScreenShareStageVisibility() {
    const active = Boolean(screenOn || activeRemoteScreenUids.size);
    if (screenShareStage) screenShareStage.hidden = true;
    window.dispatchEvent(new CustomEvent("diamond-screen-share-layout", {
        detail: { active, local: screenOn, remoteCount: activeRemoteScreenUids.size }
    }));
}

function syncLocalScreenPreview() {
    let tile = document.getElementById("local-screen-share-preview");
    if (!screenOn || !screenStream) {
        tile?.remove();
        refreshScreenShareStageVisibility();
        return;
    }
    const destination = getVoiceScreenTileHost();
    if (!destination) return;
    if (!tile) {
        tile = document.createElement("figure");
        tile.id = "local-screen-share-preview";
        tile.className = "remote-video-tile remote-video-screen created-server-screen-share-tile created-server-local-screen";
        const video = document.createElement("video");
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.style.objectFit = "contain";
        const caption = document.createElement("figcaption");
        caption.textContent = "Your screen";
        tile.append(video, caption);
    }
    // The local screen preview is self-owned: no per-member mute control, but it
    // still receives the same transparent card menu and brightness adjustment.
    tile.querySelectorAll(".dl-member-video-mute").forEach(button => button.remove());
    if (tile.parentElement !== destination) destination.appendChild(tile);
    const video = tile.querySelector("video");
    if (!tile.querySelector(":scope > .dl-card-menu")) {
        window.diamondAttachCardMenu?.(tile, {
            brightnessTargets: () => [video],
            volumeUnavailable: "Your microphone level is controlled by the voice controls."
        });
    }
    if (video && video.srcObject !== screenStream) {
        video.srcObject = screenStream;
        video.play().catch(error => console.warn("Local screen preview playback failed:", error));
    }
    refreshScreenShareStageVisibility();
}

function stopLocalVoiceCameraCanvasPreview() {
    const active = localCameraCanvasPreview;
    if (!active) return;

    localCameraCanvasPreview = null;
    active.stopped = true;
    if (active.rafId) cancelAnimationFrame(active.rafId);
    active.canvas.remove();
}

function syncLocalVoiceCameraPreview() {
    const callTile = user?.uid ? window.diamondVoiceTileRoots?.get(user.uid) : null;
    if (!callTile) {
        stopLocalVoiceCameraCanvasPreview();
        return;
    }

    const existing = callTile.querySelector("#local-voice-camera-preview");

    if (!cameraOn || !cameraStream) {
        stopLocalVoiceCameraCanvasPreview();
        existing?.remove();

        // A stopped local camera must never leave the member tile in video mode.
        const embedded = callTile.querySelector(".created-server-embedded-video");
        const embeddedTrackLive = embedded?.querySelector("video")?.srcObject
            ?.getVideoTracks?.().some(track => track.readyState === "live" && !track.muted);
        if (!embeddedTrackLive) {
            embedded?.remove();
            callTile.classList.remove("has-camera");
        }
        return;
    }

    const track = cameraStream.getVideoTracks()[0];
    if (!track || track.readyState !== "live") return;

    // Edge desktop can capture real camera frames while its MediaStream-backed
    // video elements remain at readyState 0. Draw those same frames to a canvas.
    // Keep the existing video-element path on mobile and unsupported browsers.
    const useCanvasPreview =
        window.matchMedia("(min-width: 901px)").matches &&
        typeof ImageCapture === "function";

    if (useCanvasPreview) {
        const active = localCameraCanvasPreview;
        if (
            active &&
            active.track === track &&
            active.canvas.isConnected &&
            active.canvas.parentElement === callTile
        ) {
            callTile.classList.add("has-camera");
            return;
        }

        stopLocalVoiceCameraCanvasPreview();
        existing?.remove();

        const canvas = document.createElement("canvas");
        canvas.id = "local-voice-camera-preview";
        canvas.className = "created-server-local-camera";
        canvas.setAttribute("aria-label", "Your camera preview");
        canvas.width = Math.max(1, Number(track.getSettings?.().width) || 640);
        canvas.height = Math.max(1, Number(track.getSettings?.().height) || 480);

        const context = canvas.getContext("2d", { alpha: false });
        if (!context) {
            console.warn("Local camera canvas could not create a 2D context.");
            return;
        }

        const state = {
            canvas,
            context,
            track,
            capture: new ImageCapture(track),
            rafId: 0,
            stopped: false,
            errorLogged: false
        };

        localCameraCanvasPreview = state;
        callTile.append(canvas);
        callTile.classList.add("has-camera");

        const drawNextFrame = async () => {
            if (state.stopped) return;

            if (
                !canvas.isConnected ||
                canvas.parentElement !== callTile ||
                track.readyState !== "live" ||
                cameraStream?.getVideoTracks?.()[0] !== track
            ) {
                if (localCameraCanvasPreview === state) {
                    stopLocalVoiceCameraCanvasPreview();
                }
                return;
            }

            try {
                const frame = await state.capture.grabFrame();

                if (state.stopped || !canvas.isConnected) {
                    frame.close?.();
                    return;
                }

                if (canvas.width !== frame.width || canvas.height !== frame.height) {
                    canvas.width = frame.width;
                    canvas.height = frame.height;
                }

                context.drawImage(frame, 0, 0, canvas.width, canvas.height);
                frame.close?.();
            } catch (error) {
                if (!state.stopped && !state.errorLogged) {
                    state.errorLogged = true;
                    console.warn("Local camera canvas frame capture failed:", error);
                }
            }

            if (!state.stopped) {
                state.rafId = requestAnimationFrame(drawNextFrame);
            }
        };

        state.rafId = requestAnimationFrame(drawNextFrame);
        return;
    }

    stopLocalVoiceCameraCanvasPreview();
    const current = callTile.querySelector("#local-voice-camera-preview");
    current?.remove();

    const video = document.createElement("video");
    video.id = "local-voice-camera-preview";
    video.className = "created-server-local-camera";
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.srcObject = cameraStream;
    callTile.append(video);
    callTile.classList.add("has-camera");
    video.play().catch(() => {});
}

/* ==========================================
   PEER CONNECTION CLEANUP
========================================== */

function closePeer(uid) {
    const peer = peers.get(uid);

    if (!peer) {
        voiceDebug("peer-close-skipped", { peerUid: uid, reason: "peer-not-found" });
        return;
    }
    voiceDebug("peer-closing", {
        peerUid: uid,
        connectionState: peer.pc.connectionState,
        iceConnectionState: peer.pc.iceConnectionState
    });

    peers.delete(uid);
    stopVoiceActivityMeter(uid);

    peer.unsubCall?.();
    peer.unsubCandidates?.();

    peer.pc.ontrack = null;
    peer.pc.onicecandidate = null;
    peer.pc.onconnectionstatechange = null;

    peer.pc.close();

    peer.audio?.remove();

    const cameraTile = document.getElementById("tile-camera-" + uid);
    const cameraRoot = cameraTile?.parentElement;
    cameraTile?.remove();
    cameraRoot?.classList.remove("has-camera");
    document.getElementById("tile-screen-" + uid)?.remove();
    activeRemoteScreenUids.delete(uid);
    refreshScreenShareStageVisibility();

    if (outgoingCalls.get(uid) === peer.callRef) {
        outgoingCalls.delete(uid);
    }
}

function closeAllPeers() {
    [...peers.keys()].forEach(closePeer);
}

/* ==========================================
   PEER CONNECTION CREATION
========================================== */

function makePeer(person, callRef, isOfferer = true) {
    const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS
    });

    const peer = {
        pc,
        callRef,
        audio: null,

        unsubCall: null,
        unsubCandidates: null,

        candidateIds: new Set(),
        waitingCandidates: [],

        videoTransceivers: [],
        videoSenders: {},
        audioSender: null
    };

    peers.set(person.uid, peer);
    voiceDebug("peer-created", {
        peerUid: person.uid,
        peerName: person.name,
        offerer: isOfferer,
        callPath: callRef.path
    });

    // Keep microphone and optional shared-system audio on one negotiated sender.
    const microphoneTrack = localStream?.getAudioTracks()[0];
    if (microphoneTrack) {
        peer.audioSender = pc.addTrack(microphoneTrack, localStream);
        const mixedTrack = screenAudioMixStream?.getAudioTracks?.()[0];
        if (mixedTrack) {
            void peer.audioSender.replaceTrack(mixedTrack);
            peer.audioSender.setStreams?.(screenAudioMixStream);
        }
    }

    // The offerer reserves the camera and screen m-lines.
    // The answerer MUST reuse the transceivers created by the incoming offer;
    // creating new ones here leaves its senders attached to unnegotiated m-lines.
    if (isOfferer) {
        const cameraTrack = cameraStream?.getVideoTracks()[0];

        const cameraTransceiver = cameraTrack
            ? pc.addTransceiver(cameraTrack, {
                direction: "sendrecv",
                streams: [cameraStream]
            })
            : pc.addTransceiver("video", {
                direction: "sendrecv"
            });

        const screenTrack = screenStream?.getVideoTracks()[0];

        const screenTransceiver = screenTrack
            ? pc.addTransceiver(screenTrack, {
                direction: "sendrecv",
                streams: [screenStream]
            })
            : pc.addTransceiver("video", {
                direction: "sendrecv"
            });

        peer.videoTransceivers = [
            cameraTransceiver,
            screenTransceiver
        ];

        peer.videoSenders = {
            camera: cameraTransceiver.sender,
            screen: screenTransceiver.sender
        };
    }

    /* ======================================
       INCOMING MEDIA
    ====================================== */

    pc.ontrack = (event) => {
        console.log("REMOTE TRACK RECEIVED:", {
            kind: event.track.kind,
            id: event.track.id,
            muted: event.track.muted,
            transceiverMid: event.transceiver.mid,
            transceiverIndex: peer.videoTransceivers.indexOf(event.transceiver)
        });

        if (event.track.kind === "video") {
            // ontrack can fire while an answerer is still applying the offer,
            // before answerIncomingCall() assigns peer.videoTransceivers.
            // Resolve the camera/screen slot from the negotiated video m-line
            // order as a fallback so the first video is always camera and
            // the second is always screen on both sides.
            let videoIndex =
                peer.videoTransceivers.indexOf(event.transceiver);

            if (videoIndex < 0) {
                const negotiatedVideo = peer.pc.getTransceivers()
                    .filter(transceiver =>
                        transceiver.mid !== null &&
                        transceiver.receiver.track.kind === "video"
                    )
                    .sort((a, b) => Number(a.mid) - Number(b.mid));

                videoIndex = negotiatedVideo.indexOf(event.transceiver);
            }

            const kind = videoIndex === 1 ? "screen" : "camera";

            // Safari can deliver a streamless ontrack event, or expose an
            // event stream that does not contain this transceiver's track.
            // Always attach a stream that definitely contains the received track.
            const stream = event.streams.find(candidate =>
                candidate.getTracks().some(track => track.id === event.track.id)
            ) || new MediaStream([event.track]);

            if (kind === "camera") peer.remoteCameraStream = stream;
            attachRemoteVideo(
                person.uid,
                person.name,
                stream,
                kind
            );

            const tile = document.getElementById(
                `tile-${kind}-${person.uid}`
            );
            const remoteVideo = tile?.querySelector("video");
            // attachRemoteVideo assigns srcObject and initiates playback once.
            // Avoid a second srcObject load which interrupts play() with AbortError.
            if (remoteVideo) {
                remoteVideo.autoplay = true;
                remoteVideo.playsInline = true;
                remoteVideo.muted = true;
            }
            if (tile) tile.hidden = event.track.muted;

            event.track.onunmute = () => {
                const currentTile = kind === "camera"
                    ? attachRemoteVideo(person.uid, person.name, stream, "camera")
                    : document.getElementById(`tile-screen-${person.uid}`);
                const currentVideo = currentTile?.querySelector("video");
                if (currentTile) currentTile.hidden = false;
                if (currentVideo) retryRemoteVideoPlayback(currentVideo, currentTile);
                if (kind === "camera") currentTile?.parentElement?.classList.add("has-camera");
                if (kind === "screen") {
                    activeRemoteScreenUids.add(person.uid);
                    refreshScreenShareStageVisibility();
                }
            };

            event.track.onmute = () => {
                const currentTile = document.getElementById(`tile-${kind}-${person.uid}`);
                if (currentTile) currentTile.hidden = true;
                if (kind === "camera" && !currentTile?.parentElement?.querySelector("#local-voice-camera-preview")) {
                    currentTile?.parentElement?.classList.remove("has-camera");
                }
                if (kind === "screen") {
                    activeRemoteScreenUids.delete(person.uid);
                    refreshScreenShareStageVisibility();
                }
            };

            event.track.onended = () => {
                if (kind === "camera") {
                    // The remote sender stopped its webcam. Remove the stale
                    // last-frame video and restore the member's profile avatar.
                    const endedTile = document.getElementById(`tile-camera-${person.uid}`);
                    const memberTile = window.diamondVoiceTileRoots?.get(person.uid)
                        || endedTile?.parentElement;
                    if (endedTile) {
                        const media = endedTile.querySelector("video");
                        if (media) {
                            media.pause?.();
                            media.srcObject = null;
                        }
                        endedTile.remove();
                    }
                    if (memberTile && !memberTile.querySelector("#local-voice-camera-preview")) {
                        memberTile.classList.remove("has-camera");
                    }
                }
                if (kind === "screen") {
                    activeRemoteScreenUids.delete(person.uid);
                    const endedTile = document.getElementById(`tile-screen-${person.uid}`);
                    endedTile?.remove();
                    refreshScreenShareStageVisibility();
                }
            };

            if (!event.track.muted && tile) {
                tile.hidden = false;
                retryRemoteVideoPlayback(remoteVideo, tile);
                if (kind === "camera") tile.parentElement?.classList.add("has-camera");
                if (kind === "screen") {
                    activeRemoteScreenUids.add(person.uid);
                    refreshScreenShareStageVisibility();
                }
            }

            return;
        }

        if (!peer.audio) {
            peer.audio = document.createElement("audio");

            peer.audio.autoplay = true;
            peer.audio.playsInline = true;
            peer.audio.dataset.peer = person.uid;
            peer.audio.muted = deafened || Boolean(localPeerAudioMuted.get(person.uid));
            peer.audio.volume = outputVolume * (localPeerAudioVolumes.get(person.uid) ?? 1);
            if (speakerOutputDeviceId && typeof peer.audio.setSinkId === "function") {
                void peer.audio.setSinkId(speakerOutputDeviceId).catch(error => console.warn("Speaker output could not be applied to a new voice stream:", error));
            }

            audioContainer?.appendChild(peer.audio);
        }

        const audioStream = event.streams[0] ||
            new MediaStream([event.track]);

        peer.audio.srcObject = audioStream;
        startVoiceActivityMeter(person.uid, audioStream);

        peer.audio.play().catch((error) => {
            console.warn("Remote voice autoplay blocked; waiting for user interaction:", {
                peerUid: person.uid,
                errorName: error?.name || "Error",
                readyState: peer.audio?.readyState,
                trackState: event.track.readyState
            });
            setStatus("Voice connected. Click anywhere in Diamond Lounge to enable incoming audio.");
        });
    };

    /* ======================================
       OUTGOING ICE CANDIDATES
    ====================================== */

    pc.onicecandidate = async (event) => {
        if (!event.candidate || !user) return;

        try {
            await addDoc(
                collection(callRef, "candidates"),
                {
                    uid: user.uid,
                    candidate: event.candidate.toJSON()
                }
            );
        } catch (error) {
            console.error("ICE candidate write failed:", error);
        }
    };

    /* ======================================
       CONNECTION STATUS
    ====================================== */

    pc.oniceconnectionstatechange = () => {
        console.info("[Diamond Lounge] ICE state:", person.name, pc.iceConnectionState);
    };
    pc.onicegatheringstatechange = () => {
        console.info("[Diamond Lounge] ICE gathering:", person.name, pc.iceGatheringState);
    };
    pc.onconnectionstatechange = () => {
        console.info("[Diamond Lounge] Peer connection state:", person.name, pc.connectionState);
        if (pc.connectionState === "connected") {
            setStatus(`Voice connected to ${person.name}`);
        }

        if (pc.connectionState === "failed") {
            setStatus(
                "Voice connection failed. This network may need a TURN server."
            );
        }

        if (["failed", "closed"].includes(pc.connectionState)) {
            closePeer(person.uid);
        }
    };

    // IMPORTANT:
    // Do not start the candidate listener here.
    // The outgoing call document must exist first.
    return peer;
}

/* ==========================================
   LISTEN FOR REMOTE ICE CANDIDATES
========================================== */

function watchPeerCandidates(peer, person) {
    peer.unsubCandidates?.();

    peer.unsubCandidates = onSnapshot(
        collection(peer.callRef, "candidates"),

        (snapshot) => {
            snapshot.docChanges().forEach(async (change) => {
                if (
                    change.type !== "added" ||
                    peer.candidateIds.has(change.doc.id)
                ) {
                    return;
                }

                peer.candidateIds.add(change.doc.id);

                const data = change.doc.data();

                // Ignore candidates created by this user.
                if (
                    data.uid === user?.uid ||
                    !data.candidate
                ) {
                    return;
                }

                const candidate = new RTCIceCandidate(
                    data.candidate
                );

                // Queue candidates until the remote description exists.
                if (!peer.pc.remoteDescription) {
                    peer.waitingCandidates.push(candidate);
                    return;
                }

                try {
                    await peer.pc.addIceCandidate(candidate);
                } catch (error) {
                    console.warn(
                        "Could not add ICE candidate:",
                        error
                    );
                }
            });
        },

        (error) => {
            console.error(
                `Candidate listener failed for ${person.name}:`,
                error
            );
        }
    );
}

/* ==========================================
   APPLY WAITING ICE CANDIDATES
========================================== */

async function addWaitingCandidates(peer) {
    for (const candidate of peer.waitingCandidates.splice(0)) {
        try {
            await peer.pc.addIceCandidate(candidate);
        } catch (error) {
            console.warn(
                "Could not add queued ICE candidate:",
                error
            );
        }
    }
}

/* ==========================================
   START OUTGOING CALL
========================================== */

async function startOutgoingCall(person) {
    if (!user || !localStream || !roomId) {
        voiceDebug("outgoing-call-skipped", { peerUid: person?.uid || null, reason: "missing-user-stream-or-room" });
        return;
    }

    if (peers.has(person.uid)) return;
    if (person.uid === user.uid) return;

    // Only one side creates the call.
    if (user.uid.localeCompare(person.uid) <= 0) {
        voiceDebug("outgoing-call-skipped", { peerUid: person.uid, reason: "remote-side-is-offerer" });
        return;
    }

    voiceDebug("outgoing-call-start", {
        peerUid: person.uid,
        peerSessionId: person.sessionId
    });

    const callRef = doc(
        collection(doc(db, "voiceRooms", roomId), "calls")
    );

    const peer = makePeer(person, callRef, true);

    outgoingCalls.set(person.uid, callRef);

    try {
        // Create the parent call document FIRST.
        await setDoc(callRef, {
            callerUid: user.uid,
            callerSessionId: sessionId,

            calleeUid: person.uid,
            calleeSessionId: person.sessionId,

            offer: null,
            answer: null,

            createdAt: Date.now()
        });

        voiceDebug("outgoing-call-document-created", { peerUid: person.uid, callPath: callRef.path });

        // Start listening only after the call document exists.
        watchPeerCandidates(peer, person);

        const offer = await peer.pc.createOffer();

        await peer.pc.setLocalDescription(offer);

        await updateDoc(callRef, {
            offer: {
                type: offer.type,
                sdp: offer.sdp
            }
        });
        voiceDebug("outgoing-offer-written", { peerUid: person.uid, callPath: callRef.path });

        peer.unsubCall = onSnapshot(
            callRef,

            async (snapshot) => {
                if (!snapshot.exists()) {
                    closePeer(person.uid);
                    return;
                }

                const answer = snapshot.data().answer;

                if (answer && !peer.pc.remoteDescription) {
                    try {
                        await peer.pc.setRemoteDescription(
                            new RTCSessionDescription(answer)
                        );

                        await addWaitingCandidates(peer);
                    } catch (error) {
                        console.error(
                            "Could not apply answer:",
                            error
                        );

                        closePeer(person.uid);
                    }
                }
            },

            (error) => {
                console.error(
                    "Call answer listener failed:",
                    error
                );
            }
        );

    } catch (error) {
        voiceDebug("outgoing-call-error", {
            peerUid: person.uid,
            code: error?.code || null,
            message: error?.message || String(error)
        });
        console.error("Could not start voice call:", error);

        closePeer(person.uid);

        setStatus(
            "Could not start voice. Check Firebase rules."
        );
    }
}

/* ==========================================
   ANSWER INCOMING CALL
========================================== */

async function answerIncomingCall(callSnapshot) {
    const data = callSnapshot.data();

    const caller = participants.get(data.callerUid);

    if (!localStream || !caller) {
        // Ignore stale call records silently; Firestore can replay them on snapshots.
        return;
    }

    if (caller.sessionId !== data.callerSessionId) {
        return;
    }
    if (data.calleeSessionId !== sessionId) {
        return;
    }

    if (!data.offer || peers.has(data.callerUid)) {
        return;
    }
    voiceDebug("incoming-call-answer-start", { callId: callSnapshot.id, callerUid: data.callerUid });

    const peer = makePeer(caller, callSnapshot.ref, false);

    try {
        // The incoming call document already exists.
        watchPeerCandidates(peer, caller);

        await peer.pc.setRemoteDescription(
            new RTCSessionDescription(data.offer)
        );

        // setRemoteDescription(offer) creates the answerer's negotiated
        // transceivers. Reuse those exact senders for camera and screen.
        const negotiatedVideo = peer.pc.getTransceivers()
            .filter(transceiver =>
                transceiver.mid !== null &&
                transceiver.receiver.track.kind === "video"
            )
            .sort((a, b) => Number(a.mid) - Number(b.mid));

        if (negotiatedVideo.length !== 2) {
            throw new Error(
                `Expected 2 negotiated video transceivers; found ${negotiatedVideo.length}.`
            );
        }

        peer.videoTransceivers = negotiatedVideo;
        peer.videoSenders = {
            camera: negotiatedVideo[0].sender,
            screen: negotiatedVideo[1].sender
        };

        // Both participants may send on the negotiated video m-lines.
        negotiatedVideo.forEach(transceiver => {
            transceiver.direction = "sendrecv";
        });

        // If camera or screen sharing was already active before this peer
        // arrived, attach its current track to the negotiated sender now.
        const cameraTrack = cameraStream?.getVideoTracks()[0] || null;
        const screenTrack = screenStream?.getVideoTracks()[0] || null;

        await Promise.all([
            negotiatedVideo[0].sender.replaceTrack(cameraTrack),
            negotiatedVideo[1].sender.replaceTrack(screenTrack)
        ]);

        if (cameraTrack && cameraStream) {
            negotiatedVideo[0].sender.setStreams?.(cameraStream);
        }
        if (screenTrack && screenStream) {
            negotiatedVideo[1].sender.setStreams?.(screenStream);
        }

        await addWaitingCandidates(peer);

        const answer = await peer.pc.createAnswer();

        await peer.pc.setLocalDescription(answer);

        await updateDoc(callSnapshot.ref, {
            answer: {
                type: answer.type,
                sdp: answer.sdp
            }
        });
        voiceDebug("incoming-answer-written", { callId: callSnapshot.id, callerUid: data.callerUid });

    } catch (error) {
        voiceDebug("incoming-call-error", {
            callId: callSnapshot.id,
            callerUid: data.callerUid,
            code: error?.code || null,
            message: error?.message || String(error)
        });
        console.error("Could not answer voice call:", error);

        closePeer(data.callerUid);
    }
}

function processIncomingCalls() {
    incomingCalls.forEach((snapshot) => {
        void answerIncomingCall(snapshot);
    });
}

/* ==========================================
   WATCH VOICE PARTICIPANTS
   JOIN / LEAVE SOUND DETECTION
========================================== */

function watchParticipants() {
    if (!roomId) return;

    stopParticipants?.();
    stopParticipants = null;

    participants.clear();

    // Reset sound detection when changing voice rooms.
    previousVoiceMembers.clear();
    voiceSnapshotInitialized = false;

    renderParticipants();

    stopParticipants = onSnapshot(
        collection(db, "voiceRooms", roomId, "participants"),

        (snapshot) => {
            const fresh = new Map();
            voiceDebug("participants-snapshot", {
                documentCount: snapshot.size,
                fromCache: snapshot.metadata.fromCache
            });

            snapshot.forEach((entry) => {
                const data = entry.data();

                const heartbeatAt = Number(
                    data.heartbeatAt || 0
                );

                if (!data.uid || !data.name) return;

                if (presenceAgeMs(roomId, data) >= STALE_AFTER_MS) {
                    return;
                }

                fresh.set(data.uid, {
                    uid: data.uid,
                    name: data.name,
                    sessionId: data.sessionId,
                    heartbeatAt,

                    cameraOn: Boolean(data.cameraOn),
                    screenOn: Boolean(data.screenOn)
                });
            });

            voiceDebug("participants-processed", {
                freshParticipantCount: fresh.size,
                remoteParticipantCount: [...fresh.keys()].filter(uid => uid !== user?.uid).length,
                participants: [...fresh.values()].map(person => ({
                    uid: person.uid,
                    name: person.name,
                    sessionId: person.sessionId
                }))
            });

            const currentVoiceMembers = new Set(fresh.keys());

            // Ignore the first snapshot to prevent false sounds.
            if (voiceSnapshotInitialized) {

                // Detect new members.
                currentVoiceMembers.forEach((uid) => {
                    if (
                        !previousVoiceMembers.has(uid) &&
                        uid !== user?.uid
                    ) {
                        playVoicePresenceSound("join");
                    }
                });

                // Detect members who left.
                previousVoiceMembers.forEach((uid) => {
                    if (
                        !currentVoiceMembers.has(uid) &&
                        uid !== user?.uid
                    ) {
                        playVoicePresenceSound("leave");
                    }
                });
            }

            // Store the current room membership.
            previousVoiceMembers = currentVoiceMembers;
            voiceSnapshotInitialized = true;

            participants.clear();

            fresh.forEach((value, key) => {
                participants.set(key, value);
            });

            renderParticipants();
            // Keep the active call stage in sync with the authoritative voice roster.
            window.dispatchEvent(new CustomEvent("diamond-voice-members-updated", {
                detail: { roomId, members: [...participants.values()] }
            }));

            // Remove connections for people who left.
            [...peers.keys()].forEach((uid) => {
                if (!participants.has(uid)) {
                    closePeer(uid);
                }
            });

            if (localStream) {
                participants.forEach((person) => {
                    if (person.uid !== user?.uid) {
                        void startOutgoingCall(person);
                    }
                });

                processIncomingCalls();
            }
        },

        (error) => {
            voiceDebug("participants-listener-error", {
                code: error?.code || null,
                message: error?.message || String(error)
            });
            console.error(
                "Voice presence listener failed:",
                error
            );

            setStatus("Could not read voice members.");
        }
    );
}

/* ==========================================
   WATCH INCOMING CALLS
========================================== */

function watchIncomingCalls() {
    if (!roomId || !user) return;

    stopCalls?.();
    stopCalls = null;

    stopCalls = onSnapshot(
        query(
            collection(db, "voiceRooms", roomId, "calls"),
            where("calleeUid", "==", user.uid)
        ),

        (snapshot) => {
            voiceDebug("incoming-calls-snapshot", {
                documentCount: snapshot.size,
                changes: snapshot.docChanges().map(change => ({
                    type: change.type,
                    callId: change.doc.id,
                    callerUid: change.doc.data()?.callerUid || null
                })),
                fromCache: snapshot.metadata.fromCache
            });
            snapshot.docChanges().forEach((change) => {
                if (change.type === "removed") {
                    incomingCalls.delete(change.doc.id);

                    const callerUid =
                        change.doc.data()?.callerUid;

                    if (callerUid) {
                        closePeer(callerUid);
                    }

                } else {
                    incomingCalls.set(
                        change.doc.id,
                        change.doc
                    );
                }
            });

            processIncomingCalls();
        },

        (error) => {
            voiceDebug("incoming-calls-listener-error", {
                code: error?.code || null,
                message: error?.message || String(error)
            });
            console.error(
                "Voice call listener failed:",
                error
            );

            setStatus(
                "Voice signaling was denied by Firebase."
            );
        }
    );
}

/* ==========================================
   UPDATE PARTICIPANT FLAGS
========================================== */

async function refreshPresenceFlags() {
    if (!roomId || !user || !localStream) return;
    try {
        await setDoc(
            doc(db, "voiceRooms", roomId, "participants", user.uid),
            {
                uid: user.uid,
                name: String(activeVoiceProfile.displayName || user.displayName || (user.isAnonymous ? "Guest" : "Member")).slice(0, 80),
                sessionId,
                heartbeatAt: Date.now(),
                heartbeatServerAt: serverTimestamp(),
                cameraOn,
                screenOn,
                muted,
                deafened,
                raisedHand,
                badges: Array.isArray(activeVoiceProfile.badges) ? activeVoiceProfile.badges.slice(0, 4) : [],
                cosmetics: activeVoiceProfile.cosmetics || { aura: "none", frame: "none", nameplate: "classic", badges: [], backdrop: "midnight" }
            },
            { merge: true }
        );
    } catch (error) {
        console.warn("Presence flags could not be updated:", error);
    }
}

/* ==========================================
   CHANGE CAMERA / SCREEN VIDEO TRACKS
========================================== */

async function replaceVideoTrack(kind, track) {
    const updates = [];

    peers.forEach((peer, uid) => {
        const sender = peer.videoSenders?.[kind];

        if (!sender) {
            console.warn(`No negotiated ${kind} sender for voice peer:`, uid);
            return;
        }

        updates.push((async () => {
            await sender.replaceTrack(track || null);

            // Safari benefits from explicitly associating the replacement
            // track with its MediaStream for remote stream delivery.
            const stream = kind === "camera" ? cameraStream : screenStream;
            if (track && stream) {
                sender.setStreams?.(stream);
            }
        })().catch(error => {
            console.error(`Could not update ${kind} track for ${uid}:`, error);
            throw error;
        }));
    });

    await Promise.all(updates);
}
/* ==========================================
   CAMERA
========================================== */

async function toggleCamera() {
    if (!localStream) return;

    if (cameraOn) {
        cameraOn = false;

        const oldStream = cameraStream;
        cameraStream = null;

        oldStream?.getTracks().forEach((track) => {
            track.stop();
        });

        await replaceVideoTrack("camera", null);
        syncLocalVoiceCameraPreview();

        setPressed(cameraButton, false);
        setButtonLabel(cameraButton, "Camera");

        setStatus("Camera off");

        await refreshPresenceFlags();
        return;
    }

    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: true
        });

        const track = cameraStream.getVideoTracks()[0];
        if (!track) throw new Error("The camera did not provide a video track.");
        track.addEventListener("ended", () => {
            // Also recover the local avatar if the browser/device ends the
            // camera track outside the Watch toggle (permission/device change).
            if (cameraStream?.getVideoTracks().includes(track)) {
                cameraOn = false;
                cameraStream = null;
                syncLocalVoiceCameraPreview();
                setPressed(cameraButton, false);
                setButtonLabel(cameraButton, "Camera");
                void refreshPresenceFlags();
                window.dispatchEvent(new CustomEvent("diamond-voice-state", {
                    detail: window.diamondVoiceControls?.getState?.() || {}
                }));
            }
        }, { once: true });

        await replaceVideoTrack("camera", track);

        cameraOn = true;
        syncLocalVoiceCameraPreview();

        setPressed(cameraButton, true);
        setButtonLabel(cameraButton, "Camera on");

        setStatus("Camera on");

        await refreshPresenceFlags();

    } catch (error) {
        console.error("Camera permission failed:", error);

        cameraStream?.getTracks().forEach((track) => {
            track.stop();
        });

        cameraStream = null;
        cameraOn = false;

        setPressed(cameraButton, false);
        setButtonLabel(cameraButton, "Camera");

        setStatus(`Camera started locally, but video sending failed: ${error.name || "Error"}${error.message ? " — " + error.message : ""}`);
    }
}

/* ==========================================
   STOP SCREEN SHARING
========================================== */

async function rebuildScreenAudioMix() {
    screenAudioSources.forEach(source => { try { source.disconnect(); } catch (_) {} });
    screenAudioSources = [];
    const oldContext = screenAudioContext;
    screenAudioContext = null;
    screenAudioMixStream = null;
    if (oldContext && oldContext.state !== "closed") {
        try { await oldContext.close(); } catch (_) {}
    }
    const microphoneTrack = localStream?.getAudioTracks?.()[0];
    const sharedAudioTrack = screenStream?.getAudioTracks?.()[0];
    if (!screenAudioEnabled || !microphoneTrack || !sharedAudioTrack || sharedAudioTrack.readyState !== "live") {
        await Promise.all([...peers.values()].map(peer =>
            peer.audioSender?.replaceTrack(microphoneTrack || null).then(() => {
                if (localStream) peer.audioSender.setStreams?.(localStream);
            }).catch(error => console.warn("Could not restore microphone audio:", error))
        ));
        return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
        setStatus("This browser cannot mix screen audio with your microphone.");
        return;
    }
    const context = new AudioContextClass();
    screenAudioContext = context;
    const destination = context.createMediaStreamDestination();
    const micSource = context.createMediaStreamSource(new MediaStream([microphoneTrack]));
    const screenSource = context.createMediaStreamSource(new MediaStream([sharedAudioTrack]));
    micSource.connect(destination);
    screenSource.connect(destination);
    screenAudioSources = [micSource, screenSource];
    screenAudioMixStream = destination.stream;
    const mixedTrack = screenAudioMixStream.getAudioTracks()[0];
    await Promise.all([...peers.values()].map(peer =>
        peer.audioSender?.replaceTrack(mixedTrack).then(() => {
            peer.audioSender.setStreams?.(screenAudioMixStream);
        }).catch(error => console.warn("Could not enable shared screen audio:", error))
    ));
    await context.resume().catch(() => {});
}

function closeScreenShareMenu(menu = document.getElementById("diamondScreenShareMenu")) {
    if (!menu) return;
    if (menu._diamondDismiss) {
        document.removeEventListener("pointerdown", menu._diamondDismiss, true);
    }
    menu.remove();
}

function showScreenShareMenu(trigger = screenButton) {
    // Prefer the visible Voice Connected dock on desktop. On mobile, that dock
    // can be hidden while the call overlay is active, so anchor to the actual
    // tapped Screen button instead of silently refusing to open the menu.
    const triggerElement = trigger instanceof HTMLElement ? trigger : null;
    const connectedPanel = document.getElementById("mainVoiceConnectionPanel");
    const dockAnchor = triggerElement?.closest("#mainVoiceConnectionPanel") || connectedPanel;
    const dockIsVisible = Boolean(dockAnchor && !dockAnchor.hidden && dockAnchor.getClientRects().length);
    const triggerIsVisible = Boolean(triggerElement && triggerElement.getClientRects().length);
    const anchor = dockIsVisible ? dockAnchor : (triggerIsVisible ? triggerElement : null);
    if (!anchor) {
        setStatus("Screen sharing controls are unavailable in this view.");
        return;
    }
    const anchorRect = anchor.getBoundingClientRect();
    if (!anchorRect.width || !anchorRect.height) return;
    closeScreenShareMenu();
    const menu = document.createElement("div");
    menu.id = "diamondScreenShareMenu";
    menu._diamondTrigger = trigger instanceof HTMLElement ? trigger : null;
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", screenOn ? "Screen share options" : "Screen sharing options");
    Object.assign(menu.style, {
        position: "fixed", zIndex: "10050", minWidth: "220px", padding: "12px",
        border: "1px solid rgba(199,169,107,.34)", borderRadius: "15px",
        background: "linear-gradient(145deg, rgba(199,169,107,.13), rgba(29,30,35,.30))",
        color: "var(--gold-bright, #e1c98f)",
        boxShadow: "0 8px 22px rgba(0,0,0,.12), inset 0 1px 0 rgba(225,201,143,.05)",
        backdropFilter: "blur(2px) saturate(125%)",
        WebkitBackdropFilter: "blur(2px) saturate(125%)",
        display: "grid", gap: "10px", fontSize: "13px"
    });
    const styleButton = button => Object.assign(button.style, {
        width: "100%", padding: "10px 12px", border: "1px solid rgba(199,169,107,.25)",
        borderRadius: "11px",
        background: "linear-gradient(135deg, rgba(199,169,107,.10), rgba(29,30,35,.22))",
        color: "var(--gold-bright, #e1c98f)",
        boxShadow: "inset 0 1px 0 rgba(225,201,143,.04)",
        fontFamily: "inherit", fontSize: "13px", fontWeight: "600", textAlign: "left", cursor: "pointer"
    });
    const addAction = (label, action, danger = false) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        styleButton(button);
        if (danger) {
            button.style.background = "linear-gradient(135deg, rgba(199,169,107,.15), rgba(29,30,35,.24))";
            button.style.color = "var(--gold-bright, #e1c98f)";
        }
        button.addEventListener("click", async () => {
            closeScreenShareMenu(menu);
            await action();
        });
        menu.append(button);
    };
    if (screenOn) {
        addAction("Change screen", () => startScreenShare(true));
        const hasSharedAudioTrack = Boolean(screenStream?.getAudioTracks?.().some(track => track.readyState === "live"));
        const audioIsBeingShared = screenAudioEnabled && hasSharedAudioTrack;
        addAction(audioIsBeingShared ? "Unshare audio" : "Share audio", async () => {
            if (audioIsBeingShared) {
                screenAudioEnabled = false;
                await rebuildScreenAudioMix();
                setStatus("Screen audio unshared; your microphone remains on");
                return;
            }
            screenAudioEnabled = true;
            if (hasSharedAudioTrack) {
                await rebuildScreenAudioMix();
                setStatus("Screen audio shared");
                return;
            }
            // The existing capture was started without system audio. Request a
            // fresh display capture with audio enabled; browsers require this
            // permission at getDisplayMedia time and cannot add it afterward.
            await startScreenShare(true);
            const audioNowAvailable = Boolean(screenStream?.getAudioTracks?.().some(track => track.readyState === "live"));
            if (!audioNowAvailable) {
                screenAudioEnabled = false;
                await rebuildScreenAudioMix();
                setStatus("This screen source did not provide shareable audio");
            }
        });
        addAction("End stream", stopScreenShare, true);
    } else {
        const label = document.createElement("label");
        Object.assign(label.style, { display: "flex", alignItems: "center", gap: "9px", padding: "4px 2px", cursor: "pointer", fontWeight: "600" });
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.style.accentColor = "var(--gold, #c7a96b)";
        checkbox.checked = screenAudioEnabled;
        checkbox.addEventListener("change", () => { screenAudioEnabled = checkbox.checked; });
        const copy = document.createElement("span");
        copy.textContent = "Share audio";
        label.append(checkbox, copy);
        menu.append(label);
        addAction("Share screen", () => startScreenShare(false));
    }
    Object.assign(menu.style, { visibility: "hidden", left: "0px", top: "0px" });
    document.body.append(menu);
    // Measure after attachment and center over the dock. Keep the menu above
    // the dock; if space is tight, make its contents scroll instead of
    // clamping it into an unrelated corner.
    const menuRect = menu.getBoundingClientRect();
    const edge = 8;
    const left = Math.max(edge, Math.min(
        anchorRect.left + (anchorRect.width - menuRect.width) / 2,
        window.innerWidth - menuRect.width - edge
    ));
    const top = Math.max(edge, anchorRect.top - menuRect.height - 10);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.style.maxHeight = Math.max(120, anchorRect.top - edge - 10) + "px";
    menu.style.overflowY = "auto";
    menu.style.visibility = "visible";
    const dismiss = event => {
        const clickedTrigger = menu._diamondTrigger &&
            (event.target === menu._diamondTrigger || menu._diamondTrigger.contains(event.target));
        if (!menu.contains(event.target) && !clickedTrigger) {
            closeScreenShareMenu(menu);
        }
    };
    menu._diamondDismiss = dismiss;
    document.addEventListener("pointerdown", dismiss, true);
    menu.addEventListener("keydown", event => {
        if (event.key === "Escape") closeScreenShareMenu(menu);
    });
}


async function stopScreenShare() {
    if (!screenOn) return;
    screenOn = false;
    const oldStream = screenStream;
    screenStream = null;
    oldStream?.getTracks().forEach(track => track.stop());
    await replaceVideoTrack("screen", null);
    await rebuildScreenAudioMix();
    syncLocalScreenPreview();
    setPressed(screenButton, false);
    setButtonLabel(screenButton, "Screen");
    setStatus("Screen share stopped");
    await refreshPresenceFlags();
}

async function startScreenShare(replacing = false) {
    if (!localStream) return;
    if (!navigator.mediaDevices?.getDisplayMedia) {
        setStatus("Screen sharing is not supported by this browser.");
        return;
    }
    let nextStream = null;
    try {
        nextStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30, max: 60 } },
            audio: screenAudioEnabled,
            ...(screenAudioEnabled ? { systemAudio: "include", surfaceSwitching: "include" } : {})
        });
        const nextTrack = nextStream.getVideoTracks()[0];
        if (!nextTrack) throw new Error("No screen video track was created.");
        const previousStream = screenStream;
        const wasScreenOn = screenOn;
        screenStream = nextStream;
        screenOn = true;
        nextTrack.addEventListener("ended", () => {
            if (screenStream === nextStream && screenOn) void stopScreenShare();
        }, { once: true });
        nextStream.getAudioTracks().forEach(audioTrack => {
            audioTrack.addEventListener("ended", () => {
                if (screenStream === nextStream && screenOn) void rebuildScreenAudioMix();
            }, { once: true });
        });
        try {
            await replaceVideoTrack("screen", nextTrack);
        } catch (replaceError) {
            screenStream = previousStream || null;
            screenOn = wasScreenOn;
            nextStream.getTracks().forEach(track => track.stop());
            throw replaceError;
        }
        previousStream?.getTracks().forEach(track => track.stop());
        await rebuildScreenAudioMix();
        syncLocalScreenPreview();
        setPressed(screenButton, true);
        setButtonLabel(screenButton, "Sharing");
        setStatus(screenAudioEnabled && nextStream.getAudioTracks().length
            ? "Sharing your screen with audio"
            : screenAudioEnabled
                ? "Screen shared; this source did not provide audio"
                : "Sharing your screen");
        await refreshPresenceFlags();
    } catch (error) {
        console.error("Screen share failed:", error);
        if (nextStream && nextStream !== screenStream) nextStream.getTracks().forEach(track => track.stop());
        if (!replacing && !screenOn) {
            screenStream = null;
            screenOn = false;
            syncLocalScreenPreview();
            setPressed(screenButton, false);
            setButtonLabel(screenButton, "Screen");
        }
        setStatus(error.name === "NotAllowedError"
            ? "Screen share was cancelled."
            : "Could not start or change screen sharing.");
    }
}

async function toggleScreen(trigger) {
    if (!localStream) return;
    const button = trigger instanceof Event
        ? (trigger.currentTarget instanceof HTMLElement ? trigger.currentTarget : screenButton)
        : (trigger instanceof HTMLElement ? trigger : screenButton);
    const existingMenu = document.getElementById("diamondScreenShareMenu");
    if (existingMenu) {
        closeScreenShareMenu(existingMenu);
        return;
    }
    showScreenShareMenu(button);
}

/* ==========================================
   JOIN VOICE
========================================== */

async function joinVoice() {
    if (localStream || joining) return;

    if (!selectedChannel || !roomId) {
        setStatus("Click a voice lounge first.");
        return;
    }

    // Always prefer the live Firebase identity. The dashboard and voice
    // modules have separate auth observers, so a guest can otherwise reach
    // this click handler before the voice observer has caught up.
    const liveAuthUser = auth.currentUser;
    if (liveAuthUser && (!user || user.uid !== liveAuthUser.uid)) user = liveAuthUser;

    // Guests receive a Firebase anonymous session automatically. This grants
    // only the authenticated voice-presence identity; chat/DM permissions
    // remain restricted by the existing member-account checks.
    if (!user) {
        setStatus("Preparing guest voice access...");
        try {
            if (!guestSignInPromise) {
                guestSignInPromise = signInAnonymously(auth).then(credential => {
                    user = credential.user;
                    watchChannelCounts();
                    return user;
                }).finally(() => { guestSignInPromise = null; });
            }
            await guestSignInPromise;
        } catch (error) {
            console.error("Guest voice sign-in failed:", error);
            setStatus("Guest voice access could not start. Please try again.");
            return;
        }
    }

    if (localStream || joining) return;

    if (user?.isAnonymous) {
        try {
            const startedAt = Number(localStorage.getItem(`diamondLoungeGuestVoiceStartedAt:${user.uid}`));
            if (startedAt > 0 && Date.now() - startedAt >= GUEST_VOICE_LIMIT_MS) {
                setStatus("Your 30-minute guest voice session has ended. Press OK to rejoin.");
                if (guestVoiceKickDialog) guestVoiceKickDialog.hidden = false;
                return;
            }
        } catch (error) {
            console.warn("Guest voice timer storage could not be read:", error);
        }
    }

    if (!navigator.mediaDevices?.getUserMedia) {
        setStatus(
            "Microphone access requires HTTPS and a supported browser."
        );

        return;
    }

    joining = true;

    if (joinButton) {
        joinButton.disabled = true;
    }

    setStatus("Requesting microphone permission...");

    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: microphoneInputDeviceId ? { deviceId: { exact: microphoneInputDeviceId } } : true
        });
        const initialMicrophoneTrack = localStream.getAudioTracks()[0];
        microphoneInputDeviceId = initialMicrophoneTrack?.getSettings?.().deviceId || microphoneInputDeviceId || "";
        startVoiceActivityMeter(user.uid, localStream);

        if (!localStream.getAudioTracks().length) {
            const micError = new Error("No microphone audio track was returned.");
            micError.name = "NotFoundError";
            throw micError;
        }

        sessionId =
            globalThis.crypto?.randomUUID?.() ||
            `${Date.now()}-${Math.random().toString(36).slice(2)}`;

        muted = false;
        cameraOn = false;
        screenOn = false;
        deafened = false;
        raisedHand = false;
        activeVoiceProfile = {};
        activeRemoteScreenUids.clear();
        syncLocalScreenPreview();
        // Anonymous guests do not have a normal member profile document.
        // Skip that lookup entirely and use a rules-valid, read-only guest
        // presentation so profile setup cannot block voice presence creation.
        activeVoiceProfile = user?.isAnonymous ? {
            displayName: "Guest",
            cosmetics: {
                aura: "none",
                frame: "none",
                nameplate: "classic",
                badges: [],
                backdrop: "midnight"
            }
        } : {};
        if (!user?.isAnonymous) {
            try {
                const profileSnapshot = await getDoc(doc(db, "users", user.uid));
                activeVoiceProfile = profileSnapshot.exists() ? profileSnapshot.data() : {};
            } catch (profileError) {
                console.warn("Voice profile could not be loaded:", profileError);
            }
        }

        if (controlsRow) {
            controlsRow.hidden = false;
        }

        if (leaveRow) {
            leaveRow.hidden = false;
        }

        [
            muteButton,
            cameraButton,
            screenButton,
            leaveButton
        ].forEach((button) => {
            if (button) button.disabled = false;
        });

        setPressed(muteButton, false);
        setPressed(cameraButton, false);
        setPressed(screenButton, false);

        setButtonLabel(muteButton, "Mute");
        setButtonLabel(cameraButton, "Camera");
        setButtonLabel(screenButton, "Screen");

        const presenceRef = doc(
            db,
            "voiceRooms",
            roomId,
            "participants",
            user.uid
        );

        // Mobile Safari can suspend/close a page without running the normal
        // leaveVoice() cleanup. Before making this member fresh in the room,
        // clear any Watch playback they left behind in Firestore. Playback must
        // always be started deliberately after joining, never restored on rejoin.
        const staleWatchState = [
            deleteDoc(doc(db, "voiceRooms", roomId, "watch", "state", "videos", user.uid)),
            deleteDoc(doc(db, "voiceRooms", roomId, "watch", "state", "activities", user.uid + "_video")),
            deleteDoc(doc(db, "voiceRooms", roomId, "watch", "state", "activities", user.uid + "_music"))
        ];
        await Promise.allSettled(staleWatchState);

        const heartbeat = () => {
            return setDoc(presenceRef, {
                uid: user.uid,

                name: String(activeVoiceProfile.displayName || user.displayName || (user.isAnonymous ? "Guest" : "Member")).slice(0, 80),

                sessionId,
                heartbeatAt: Date.now(),
                heartbeatServerAt: serverTimestamp(),

                cameraOn,
                screenOn,
                muted,
                deafened,
                raisedHand,
                badges: Array.isArray(activeVoiceProfile.badges) ? activeVoiceProfile.badges.slice(0, 4) : [],
                cosmetics: activeVoiceProfile.cosmetics || { aura: "none", frame: "none", nameplate: "classic", badges: [], backdrop: "midnight" }
            });
        };

        await heartbeat();

        // Refresh after microphone + presence are ready so call negotiation
        // does not wait for a later heartbeat to discover participants.
        watchParticipants();

        heartbeatTimer = setInterval(() => {
            if (localStream) {
                heartbeat().catch((error) => {
                    console.warn(
                        "Presence refresh failed:",
                        error
                    );
                });
            }
        }, HEARTBEAT_MS);

        watchIncomingCalls();

        setStatus(`Connected to ${selectedChannel}`);
        if (user?.isAnonymous) {
            clearTimeout(guestVoiceTimer);
            const timerKey = `diamondLoungeGuestVoiceStartedAt:${user.uid}`;
            let startedAt = Date.now();
            try {
                startedAt = Number(localStorage.getItem(timerKey)) || startedAt;
                localStorage.setItem(timerKey, String(startedAt));
            } catch (error) {
                console.warn("Guest voice timer could not persist across reloads:", error);
            }
            const remainingMs = Math.max(0, GUEST_VOICE_LIMIT_MS - (Date.now() - startedAt));
            guestVoiceTimer = setTimeout(() => {
                void endGuestVoiceSession();
            }, remainingMs);
        }

    } catch (error) {
        console.error("Unable to join voice:", error);

        localStream?.getTracks().forEach((track) => {
            track.stop();
        });

        localStream = null;

        [
            muteButton,
            cameraButton,
            screenButton,
            leaveButton
        ].forEach((button) => {
            if (button) button.disabled = true;
        });

        if (controlsRow) controlsRow.hidden = true;
        if (leaveRow) leaveRow.hidden = true;

        const micFailureMessage = {
            NotAllowedError: "Microphone permission was blocked. Allow microphone access in your browser settings.",
            SecurityError: "Microphone access is blocked by browser security settings.",
            NotFoundError: "No microphone was detected. Connect or select a microphone.",
            NotReadableError: "Your microphone is busy or unavailable. Close other apps using it and try again.",
            AbortError: "Microphone startup was interrupted. Please try again."
        }[error.name] || "Could not join voice. Check microphone access, your connection, and Firebase rules.";
        setStatus(micFailureMessage);

    } finally {
        joining = false;

        if (joinButton) {
            joinButton.disabled = false;
        }
        publishVoiceUiState();
    }
}

async function endGuestVoiceSession() {
    if (!user?.isAnonymous || !localStream) return;
    await leaveVoice();
    setStatus("Guest voice session ended after 30 minutes. Create an account to enjoy uninterrupted voice chat.");
    if (guestVoiceKickDialog) {
        guestVoiceKickDialog.hidden = false;
        guestVoiceKickOk?.focus();
    } else {
        alert("Your guest voice session ended after 30 minutes. You may rejoin, and the 30-minute limit will apply again. Create an account for uninterrupted voice chat.");
    }
}

/* ==========================================
   LEAVE VOICE
========================================== */

async function leaveVoice(knownUid = user?.uid) {
    clearTimeout(guestVoiceTimer); guestVoiceTimer=null;
    try {
        if (user?.isAnonymous) localStorage.removeItem(`diamondLoungeGuestVoiceStartedAt:${user.uid}`);
    } catch (error) {
        console.warn("Guest voice timer could not be cleared:", error);
    }
    const oldRoom = roomId;
    const oldUid = knownUid;

    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
    }

    heartbeatTimer = null;

    stopCalls?.();
    stopCalls = null;

    stopParticipants?.();
    stopParticipants = null;

    localStream?.getTracks().forEach((track) => {
        track.stop();
    });

    cameraStream?.getTracks().forEach((track) => {
        track.stop();
    });

    screenStream?.getTracks().forEach((track) => {
        track.stop();
    });

    stopAllVoiceActivityMeters();
    screenAudioSources.forEach(source => { try { source.disconnect(); } catch (_) {} });
    screenAudioSources = [];
    if (screenAudioContext && screenAudioContext.state !== "closed") {
        void screenAudioContext.close().catch(() => {});
    }
    screenAudioContext = null;
    screenAudioMixStream = null;
    screenAudioEnabled = false;
    document.getElementById("diamondScreenShareMenu")?.remove();
    localStream = null;
    cameraStream = null;
    screenStream = null;

    closeAllPeers();

    incomingCalls.clear();
    participants.clear();

    previousVoiceMembers.clear();
    voiceSnapshotInitialized = false;

    videoGrid?.replaceChildren();
    audioContainer?.replaceChildren();
    remoteScreenContainer?.replaceChildren();

    muted = false;
    cameraOn = false;
    screenOn = false;
    deafened = false;
    raisedHand = false;
    activeVoiceProfile = {};
    activeVoiceServerName = "";
    activeRemoteScreenUids.clear();
    syncLocalVoiceCameraPreview();
    syncLocalScreenPreview();

    [
        muteButton,
        cameraButton,
        screenButton,
        leaveButton
    ].forEach((button) => {
        if (button) button.disabled = true;
    });

    if (controlsRow) {
        controlsRow.hidden = true;
    }

    if (leaveRow) {
        leaveRow.hidden = true;
    }

    setButtonLabel(muteButton, "Mute");
    setButtonLabel(cameraButton, "Camera");
    setButtonLabel(screenButton, "Screen");

    setPressed(muteButton, false);
    setPressed(cameraButton, false);
    setPressed(screenButton, false);

    renderParticipants();

    await Promise.allSettled(
        [...outgoingCalls.values()].map((callRef) => {
            return deleteDoc(callRef);
        })
    );

    outgoingCalls.clear();

    if (oldRoom && oldUid) {
        // Remove this member's Watch playback records when they explicitly leave
        // voice. Otherwise old YouTube/YouTube Music activities remain in Firestore
        // and can autoplay again when the same member returns to the room.
        const watchRoom = ["voiceRooms", oldRoom, "watch", "state"];
        const cleanup = await Promise.allSettled([
            deleteDoc(doc(db, ...watchRoom, "videos", oldUid)),
            deleteDoc(doc(db, ...watchRoom, "activities", oldUid + "_video")),
            deleteDoc(doc(db, ...watchRoom, "activities", oldUid + "_music")),
            deleteDoc(doc(db, "voiceRooms", oldRoom, "participants", oldUid))
        ]);
        cleanup.forEach((result, index) => {
            if (result.status === "rejected" && result.reason?.code !== "not-found") {
                console.warn("Voice leave cleanup item failed:", index, result.reason);
            }
        });
    }

    setStatus(
        selectedChannel
            ? `Left ${selectedChannel}`
            : "Not connected"
    );
}

/* ==========================================
   MUTE / UNMUTE
========================================== */

function toggleMute() {
    if (!localStream) return;

    muted = !muted;

    localStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
    });

    setButtonLabel(
        muteButton,
        muted ? "Unmute" : "Mute"
    );

    setPressed(muteButton, muted);

    setStatus(
        `${muted ? "Muted in" : "Connected to"} ${selectedChannel}`
    );
    void refreshPresenceFlags();
}

function toggleDeafen() {
    if (!localStream) return;
    deafened = !deafened;
    peers.forEach((peer, uid) => {
        if (peer.audio) peer.audio.muted = deafened || Boolean(localPeerAudioMuted.get(uid));
    });
    if (!deafened) retryRemoteVoiceAudio();
    setStatus(deafened ? "Audio muted for you" : "Voice connected to " + selectedChannel);
    void refreshPresenceFlags();
}

function toggleRaiseHand() {
    if (!localStream) return;
    raisedHand = !raisedHand;
    setStatus(raisedHand ? "You raised your hand" : "You lowered your hand");
    void refreshPresenceFlags();
}

function setOutputVolume(value) {
    outputVolume = Math.max(0, Math.min(1, Number(value) || 0));
    peers.forEach((peer, uid) => {
        if (peer.audio) peer.audio.volume = outputVolume * (localPeerAudioVolumes.get(uid) ?? 1);
    });
    audioContainer?.querySelectorAll("audio").forEach(audio => {
        const uid = audio.dataset.peer;
        audio.volume = outputVolume * (localPeerAudioVolumes.get(uid) ?? 1);
    });
    publishVoiceUiState();
}

async function getAudioDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return { inputs: [], outputs: [], supportsOutputSelection: false, microphoneInputDeviceId, speakerOutputDeviceId };
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
        inputs: devices.filter(device => device.kind === "audioinput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || ("Microphone " + (index + 1)) })),
        outputs: devices.filter(device => device.kind === "audiooutput").map((device, index) => ({ deviceId: device.deviceId, label: device.label || (index === 0 ? "Default speaker" : ("Speaker " + (index + 1))) })),
        supportsOutputSelection: typeof document.createElement("audio").setSinkId === "function",
        supportsOutputPermissionPicker: typeof navigator.mediaDevices?.selectAudioOutput === "function",
        microphoneInputDeviceId, speakerOutputDeviceId
    };
}

async function selectMicrophoneDevice(deviceId) {
    if (!localStream || !navigator.mediaDevices?.getUserMedia) throw new Error("Join a voice channel before changing your microphone.");
    if (!deviceId) return false;
    const nextStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
    const nextTrack = nextStream.getAudioTracks()[0];
    if (!nextTrack) { nextStream.getTracks().forEach(track => track.stop()); throw new Error("The selected microphone did not provide an audio track."); }
    const previousTrack = localStream.getAudioTracks()[0] || null;
    try {
        // Preserve the member's mute choice when replacing the live microphone.
        nextTrack.enabled = !muted;
        if (previousTrack) localStream.removeTrack(previousTrack);
        localStream.addTrack(nextTrack);
        microphoneInputDeviceId = nextTrack.getSettings?.().deviceId || deviceId;
        if (screenAudioEnabled && screenAudioMixStream && screenStream?.getAudioTracks?.().length) await rebuildScreenAudioMix();
        else await Promise.all([...peers.values()].map(async peer => { if (!peer.audioSender) return; await peer.audioSender.replaceTrack(nextTrack); peer.audioSender.setStreams?.(localStream); }));
        previousTrack?.stop();
        startVoiceActivityMeter(user?.uid, localStream);
        publishVoiceUiState();
        return true;
    } catch (error) {
        localStream.removeTrack(nextTrack);
        if (previousTrack && previousTrack.readyState === "live") localStream.addTrack(previousTrack);
        nextTrack.stop();
        throw error;
    } finally { nextStream.getTracks().filter(track => track !== nextTrack).forEach(track => track.stop()); }
}

async function selectSpeakerDevice(deviceId) {
    const audioElements = [...(audioContainer?.querySelectorAll("audio") || [])];
    if (typeof document.createElement("audio").setSinkId !== "function") return null;
    const results = await Promise.allSettled(audioElements.map(audio => audio.setSinkId(deviceId || "default")));
    if (results.some(result => result.status === "rejected")) throw (results.find(result => result.status === "rejected")?.reason || new Error("The speaker could not be selected."));
    speakerOutputDeviceId = deviceId || "";
    publishVoiceUiState();
    return true;
}

async function requestSpeakerDeviceAccess() {
    if (typeof navigator.mediaDevices?.selectAudioOutput !== "function") return null;
    const device = await navigator.mediaDevices.selectAudioOutput();
    if (!device?.deviceId) return false;
    await selectSpeakerDevice(device.deviceId);
    return true;
}

async function toggleSpeakerOutput() {
    const audioElements = [...(audioContainer?.querySelectorAll("audio") || [])];
    const audioProbe = document.createElement("audio");
    const supportsSinkSelection = typeof audioProbe.setSinkId === "function";
    const supportsOutputPicker = typeof navigator.mediaDevices?.selectAudioOutput === "function";
    // WebKit on iPhone/iPad does not expose output-device selection to websites.
    // Do not fake a successful toggle when the browser cannot route WebRTC audio.
    if (!supportsSinkSelection || !supportsOutputPicker) return null;
    try {
        if (speakerOutputDeviceId) {
            const results = await Promise.allSettled(audioElements.map(audio => audio.setSinkId("default")));
            if (results.some(result => result.status === "rejected")) {
                throw new Error("Could not restore the default audio output on every voice stream.");
            }
            speakerOutputDeviceId = "";
            publishVoiceUiState();
            return false;
        }
        // Must be called from the member's tap so the browser can display its native
        // output-device picker. Apply the selected device to every remote voice stream.
        const device = await navigator.mediaDevices.selectAudioOutput();
        if (!device?.deviceId) return false;
        const results = await Promise.allSettled(audioElements.map(audio => audio.setSinkId(device.deviceId)));
        if (results.some(result => result.status === "rejected")) {
            throw new Error("The selected output could not be applied to every voice stream.");
        }
        speakerOutputDeviceId = device.deviceId;
        publishVoiceUiState();
        return true;
    } catch (error) {
        console.warn("Speaker output selection failed:", error);
        return null;
    }
}

/* ==========================================
   VOICE CHANNEL SELECTION — DELEGATED CLICK HANDLER
========================================== */

document.addEventListener("click", async (event) => {
    const channel = event.target instanceof Element ? event.target.closest(".voice-channel[data-voice-name]") : null;
    if (!channel || event.target.closest("#voicePanel")) return;
    if (!channelItems.includes(channel)) return;

    event.preventDefault();
    const nextName = channel.dataset.voiceName || channel.textContent.trim();
    const nextRoom = makeRoomId(nextName);

    if (joining) return;
    if (localStream && nextRoom === roomId) {
        activeVoiceServerName = "VIP-LOUNGE";
        window.diamondOpenPrimaryVoiceCall?.(nextName, nextRoom);
        watchParticipants();
        return;
    }

    if (localStream && nextRoom !== roomId) await leaveVoice();

    channelItems.forEach(item => {
        const active = item === channel;
        item.classList.toggle("active", active);
        item.setAttribute("aria-expanded", String(active));
    });
    joinSlots.forEach(slot => { slot.hidden = true; });

    selectedChannel = nextName;
    roomId = nextRoom;
    activeVoiceServerName = "VIP-LOUNGE";
    window.diamondOpenPrimaryVoiceCall?.(nextName, nextRoom);

    const ownRow = channel.closest(".voice-row");
    if (panel && ownRow && panel.parentElement !== ownRow) ownRow.appendChild(panel);
    if (panel) panel.hidden = true;

    watchParticipants();
    await joinVoice();
}, true);

/* ==========================================
   VOICE BUTTON EVENTS
========================================== */

leaveButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    void leaveVoice();
});

muteButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMute();
});

cameraButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    void toggleCamera();
});

screenButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    void toggleScreen(event);
});

/* ==========================================
   AUTHENTICATION
========================================== */

onAuthStateChanged(auth, (nextUser) => {
    const previousUser = user;

    user = nextUser;

    if (!nextUser) {
        stopCounts.forEach((stop) => stop());
        stopCounts.clear();

        if (localStream) {
            void leaveVoice(previousUser?.uid);
        }

        return;
    }

    // If the account changes, leave the old voice session.
    if (
        previousUser &&
        previousUser.uid !== nextUser.uid &&
        localStream
    ) {
        void leaveVoice(previousUser.uid);
    }

    watchChannelCounts();

    if (selectedChannel) {
        watchParticipants();
    }
});

/* ==========================================
   GLOBAL LEAVE FUNCTION
========================================== */

window.leaveVoiceChat = leaveVoice;
window.diamondVoiceControls = {
    getState: () => ({
        connected: Boolean(localStream),
        joining,
        muted,
        cameraOn,
        screenOn,
        deafened,
        raisedHand,
        selectedChannel,
        roomId,
        status: statusElement?.textContent || "",
        serverName: activeVoiceServerName,
        outputVolume
    }),
    getDiagnostics: () => ({
        userUid: user?.uid || null,
        sessionId,
        roomId,
        participants: [...participants.values()].map(person => ({
            uid: person.uid,
            name: person.name,
            sessionId: person.sessionId,
            cameraOn: person.cameraOn,
            screenOn: person.screenOn,
            heartbeatAgeMs: presenceAgeMs(roomId, person)
        })),
        debugEvents: [...voiceDebugEvents],
        incomingCallCount: incomingCalls.size,
        outgoingCallCount: outgoingCalls.size,
        peers: [...peers.entries()].map(([uid, peer]) => ({
            uid,
            name: participants.get(uid)?.name || null,
            connectionState: peer.pc.connectionState,
            iceConnectionState: peer.pc.iceConnectionState,
            signalingState: peer.pc.signalingState,
            remoteDescription: Boolean(peer.pc.remoteDescription),
            localDescription: Boolean(peer.pc.localDescription),
            senders: peer.pc.getSenders().map(sender => ({
                kind: sender.track?.kind || null,
                trackState: sender.track?.readyState || null,
                trackEnabled: sender.track?.enabled ?? null
            })),
            receivers: peer.pc.getReceivers().map(receiver => ({
                kind: receiver.track.kind,
                trackState: receiver.track.readyState,
                trackMuted: receiver.track.muted
            }))
        }))
    }),
    toggleMute,
    toggleCamera,
    toggleScreen,
    toggleDeafen,
    toggleRaiseHand,
    toggleSpeakerOutput,
    getAudioDevices,
    selectMicrophoneDevice,
    selectSpeakerDevice,
    requestSpeakerDeviceAccess,
    showSpeakerOutputHelp: () => { const message = "This browser does not allow Diamond Lounge to switch speaker output directly. On iPhone or iPad, use Control Center or the audio output button in the system media controls to choose Speaker or another device."; setStatus(message); window.alert(message); },
    refreshProfile: async () => {
        if (!user) return;
        try {
            const snapshot = await getDoc(doc(db, "users", user.uid));
            activeVoiceProfile = snapshot.exists() ? snapshot.data() : {};
            await refreshPresenceFlags();
        } catch (error) {
            console.warn("Live voice profile refresh failed:", error);
        }
    },
    leave: () => leaveVoice(),
    setOutputVolume
};

/* ==========================================
   PAGE CLEANUP
========================================== */

window.addEventListener("pagehide", () => {
    stopCounts.forEach((stop) => stop());
    stopCounts.clear();

    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
    }

    localStream?.getTracks().forEach((track) => {
        track.stop();
    });

    cameraStream?.getTracks().forEach((track) => {
        track.stop();
    });

    screenStream?.getTracks().forEach((track) => {
        track.stop();
    });

    closeAllPeers();
});

// ==================================================
// DIAMOND LOUNGE — VOICE JOIN / LEAVE SOUND ENGINE
// ==================================================

let voiceSoundAudioContext = null;
function getVoiceSoundContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    voiceSoundAudioContext ??= new AudioContextClass();
    return voiceSoundAudioContext;
}
function resumeVoiceSoundFromGesture() {
    const ctx = getVoiceSoundContext();
    if (ctx?.state === "suspended") void ctx.resume().catch(() => {});
}
document.addEventListener("pointerdown", resumeVoiceSoundFromGesture);
document.addEventListener("keydown", resumeVoiceSoundFromGesture);
import { playVoicePresenceSound } from "./voice-sounds.js?v=1";

window.diamondTestVoicePresenceSound = (type = 'join') => playVoicePresenceSound(type);
window.diamondWatchCreatedVoiceSidebarRoom = (customRoomId, strip) => {
    const profileCache = new Map();
    const unsubscribe = onSnapshot(
        collection(db, "voiceRooms", customRoomId, "participants"),
        snapshot => {
            const members = snapshot.docs
                .map(entry => entry.data())
                .filter(member => isPresenceFresh(customRoomId, member))
                .sort((a, b) => presenceAgeMs(customRoomId, a) - presenceAgeMs(customRoomId, b));

            strip.replaceChildren();
            if (!members.length) {
                strip.hidden = true;
                return;
            }
            strip.hidden = false;
            const displayedMembers = members;

            displayedMembers.slice(0, 8).forEach(member => {
                const card = document.createElement("div");
                card.className = "created-server-voice-sidebar-card";
                card.dataset.uid = member.uid;

                const avatar = document.createElement("span");
                avatar.className = "created-server-voice-sidebar-member";
                avatar.textContent = String(member.name || "M").trim().slice(0, 1).toUpperCase();
                avatar.title = member.name || "Member";

                const label = document.createElement("span");
                label.className = "created-server-voice-sidebar-name";
                label.textContent = member.name || "Member";
                card.append(avatar, label);
                strip.append(card);

                if (member.isVoiceBot) {
                    avatar.textContent = "✦";
                    avatar.title = "Diamond Lounge Bot";
                    label.textContent = "Diamond Lounge Bot";
                    avatar.style.background = "#1d4ed8";
                    avatar.style.color = "#ffffff";
                    return;
                }

                let promise = profileCache.get(member.uid);
                if (!promise) {
                    promise = getDoc(doc(db, "users", member.uid))
                        .then(profile => profile.exists() ? profile.data() : {})
                        .catch(() => ({}));
                    profileCache.set(member.uid, promise);
                }
                promise.then(profile => {
                    if (!card.isConnected) return;
                    const displayName = profile.displayName || member.name || "Member";
                    label.textContent = displayName;
                    avatar.title = displayName;
                    if (typeof profile.picture === "string" && profile.picture) {
                        avatar.replaceChildren();
                        const image = document.createElement("img");
                        image.src = profile.picture;
                        image.alt = "";
                        avatar.append(image);
                    } else {
                        const styles = {
                            diamond: ["#2b2924", "#e1c98f", "✦"],
                            gold: ["#c7a96b", "#1a1610", "G"],
                            silver: ["#c9ccd2", "#191a1d", "S"],
                            emerald: ["#4f8a63", "#eef7f0", "E"],
                            ruby: ["#a5535a", "#fbeeee", "R"],
                            royal: ["#5a5fa5", "#eeeffb", "V"]
                        };
                        const style = styles[profile.avatar] || styles.diamond;
                        avatar.style.background = style[0];
                        avatar.style.color = style[1];
                        avatar.textContent = style[2];
                    }
                    applyVoiceAvatarCosmetics(avatar, profile.cosmetics);
                });
            });

            if (displayedMembers.length > 8) {
                const extra = document.createElement("span");
                extra.className = "voice-row-member-extra";
                extra.textContent = "+" + (displayedMembers.length - 8);
                strip.append(extra);
            }
        },
        error => {
            console.warn("Voice sidebar member listener failed:", error);
            strip.replaceChildren();
            strip.hidden = true;
        }
    );
    return () => unsubscribe();
};

/* CREATED-SERVER VOICE BRIDGE */
window.diamondJoinCreatedVoiceRoom = async (label, customRoomId, serverName = "") => {
    if (!customRoomId || !label) return;

    // Reopening the currently connected voice channel should not drop/rejoin.
    if (localStream && roomId === customRoomId) {
        selectedChannel = label;
        activeVoiceServerName = serverName || "";
        setStatus("Connected to " + label);
        watchParticipants();
        return;
    }

    // Moving between voice channels is seamless: leave the old room, then
    // immediately start connecting to the newly selected room.
    if (localStream) await leaveVoice();

    selectedChannel = label;
    roomId = customRoomId;
    activeVoiceServerName = serverName || "";
    setStatus("Connecting to " + label + "...");
    watchParticipants();
    await joinVoice();
};
window.diamondLeaveVoice=()=>leaveVoice();
window.diamondWatchCreatedVoiceRoom = (customRoomId, stage, audience, context = {}) => {
    const profileCache = new Map();
    const roleCache = new Map();
    const tileCache = new Map();
    const tileRoots = new Map();
    const cameraOffTimers = new Map();
    const cardColors = ["#26343f", "#17191d", "#dfc5ad", "#4b74b6", "#3a3544", "#315044"];
    let previousMemberIds = new Set();
    let initializedMembershipSounds = false;
    let latestSnapshotMembers = [];
    // Diagnostic overlay removed: never expose internal voice/debug data in the live UI.
    const updateVoiceDebugPanel = () => {};
    const rosterEvent = (event) => {
        if (event.detail?.roomId !== customRoomId) return;
        renderStageMembers(event.detail.members || []);
    };

    const avatarPresets = {
        diamond: { background: "linear-gradient(145deg,#2b2924,#141416)", color: "#e1c98f", glyph: "✦", tile: "#26343f" },
        gold: { background: "linear-gradient(145deg,#c7a96b,#8b7040)", color: "#1a1610", glyph: "G", tile: "#dfc5ad" },
        silver: { background: "linear-gradient(145deg,#c9ccd2,#8d9198)", color: "#191a1d", glyph: "S", tile: "#30343b" },
        emerald: { background: "linear-gradient(145deg,#4f8a63,#2c5740)", color: "#eef7f0", glyph: "E", tile: "#315044" },
        ruby: { background: "linear-gradient(145deg,#a5535a,#6f2f36)", color: "#fbeeee", glyph: "R", tile: "#55373e" },
        royal: { background: "linear-gradient(145deg,#5a5fa5,#33376f)", color: "#eeeffb", glyph: "V", tile: "#4b74b6" }
    };

    // Mobile layout is enforced at the point cards enter the live stage.
    // This deliberately uses inline !important declarations so legacy desktop,
    // expanded-media, and older mobile grid rules cannot position cards on top
    // of one another. Desktop is never modified.
    const applyMobileVoiceFlow = () => {
        if (window.innerWidth > 900 || !stage?.isConnected) return;
        const call = stage.closest(".created-server-voice-call");
        if (call) {
            call.style.setProperty("display", "flex", "important");
            call.style.setProperty("flex-direction", "column", "important");
            call.style.setProperty("height", "100%", "important");
            call.style.setProperty("min-height", "0", "important");
            call.style.setProperty("max-height", "100%", "important");
            call.style.setProperty("overflow", "hidden", "important");
        }
        stage.style.setProperty("display", "flex", "important");
        stage.style.setProperty("position", "relative", "important");
        stage.style.setProperty("inset", "auto", "important");
        stage.style.setProperty("transform", "none", "important");
        stage.style.setProperty("translate", "none", "important");
        stage.style.setProperty("flex-direction", "column", "important");
        stage.style.setProperty("flex-wrap", "nowrap", "important");
        stage.style.setProperty("align-items", "stretch", "important");
        stage.style.setProperty("justify-content", "flex-start", "important");
        stage.style.setProperty("gap", "14px", "important");
        stage.style.setProperty("width", "100%", "important");
        stage.style.setProperty("height", "auto", "important");
        stage.style.setProperty("max-height", "68dvh", "important");
        stage.style.setProperty("min-height", "0", "important");
        stage.style.setProperty("overflow-x", "hidden", "important");
        stage.style.setProperty("overflow-y", "auto", "important");
        stage.style.setProperty("padding", "8px 4px 120px", "important");
        stage.style.setProperty("box-sizing", "border-box", "important");
        stage.style.setProperty("-webkit-overflow-scrolling", "touch", "important");
        stage.querySelectorAll(":scope > .created-server-voice-tile, :scope > .dl-watch-voice-tile, :scope > .created-server-screen-share-tile").forEach(card => {
            card.style.setProperty("position", "relative", "important");
            card.style.setProperty("inset", "auto", "important");
            card.style.setProperty("top", "auto", "important");
            card.style.setProperty("right", "auto", "important");
            card.style.setProperty("bottom", "auto", "important");
            card.style.setProperty("left", "auto", "important");
            card.style.setProperty("transform", "none", "important");
            card.style.setProperty("translate", "none", "important");
            card.style.setProperty("float", "none", "important");
            card.style.setProperty("order", "0", "important");
            card.style.setProperty("align-self", "stretch", "important");
            card.style.setProperty("flex", "0 0 auto", "important");
            card.style.setProperty("flex-shrink", "0", "important");
            card.style.setProperty("width", "100%", "important");
            card.style.setProperty("min-width", "0", "important");
            card.style.setProperty("max-width", "100%", "important");
            card.style.setProperty("height", card.classList.contains("dl-media-expanded") ? "min(54dvh, 560px)" : (card.classList.contains("dl-watch-voice-tile") ? "auto" : "min(88vw, 420px)"), "important");
            card.style.setProperty("min-height", "0", "important");
            card.style.setProperty("max-height", "none", "important");
            card.style.setProperty("aspect-ratio", card.classList.contains("dl-media-expanded") ? "auto" : (card.classList.contains("dl-watch-voice-tile") ? "16 / 9" : "1 / 1"), "important");
            card.style.setProperty("margin", "0", "important");
            card.style.setProperty("grid-column", "auto", "important");
            card.style.setProperty("grid-row", "auto", "important");
            card.style.setProperty("z-index", "auto", "important");
            card.style.setProperty("box-sizing", "border-box", "important");
        });
        const mediaLayer = stage.querySelector(":scope > .created-server-voice-remote-media");
        if (mediaLayer) mediaLayer.style.setProperty("display", "none", "important");
    };
    const mobileVoiceLayoutObserver = new MutationObserver(applyMobileVoiceFlow);
    mobileVoiceLayoutObserver.observe(stage, { childList: true });
    window.addEventListener("resize", applyMobileVoiceFlow, { passive: true });
    applyMobileVoiceFlow();

    window.diamondVoiceTileRoots = tileRoots;
    window.diamondActiveVoiceStage = stage;
    window.dispatchEvent(new CustomEvent("diamond-voice-stage", { detail: { stage } }));

    function makeTile(member) {
        const tile = document.createElement("article");
        tile.className = "created-server-voice-tile";
        tile.dataset.uid = member.uid;

        const avatar = document.createElement("div");
        avatar.className = "created-server-voice-avatar";
        avatar.textContent = String(member.name || "Member").trim().slice(0, 1).toUpperCase();

        const footer = document.createElement("div");
        footer.className = "created-server-voice-tile-footer";

        const identity = document.createElement("div");
        identity.className = "created-server-voice-identity";

        const name = document.createElement("span");
        name.className = "created-server-voice-name-pill";
        name.textContent = member.name || "Member";

        const identityStack = document.createElement("div");
        identityStack.className = "created-server-voice-identity-stack";

        const badges = document.createElement("div");
        badges.className = "created-server-voice-badges";

        const voiceTags = document.createElement("div");
        voiceTags.className = "created-server-voice-tags";

        identityStack.append(name, voiceTags);
        identity.append(identityStack, badges);

        const indicators = document.createElement("div");
        indicators.className = "created-server-voice-indicators";

        footer.append(identity, indicators);

        tile.append(avatar, footer);
        if (member.uid === user?.uid) tile.classList.add("is-self");
        window.diamondAttachCardMenu?.(tile, member.uid === user?.uid ? {
            brightnessTargets: () => [avatar, tile.querySelector(".created-server-embedded-video video")],
            volumeUnavailable: "Your own microphone level is controlled by the voice controls.",
            extraActions: [
                { label: () => muted ? "Unmute my microphone" : "Mute my microphone", handler: () => toggleMute(), className: "is-audio" },
                { label: () => cameraOn ? "Turn my camera off" : "Turn my camera on", handler: () => void toggleCamera() },
                { label: () => raisedHand ? "Lower my hand" : "Raise my hand", handler: () => toggleRaiseHand() }
            ]
        } : {
            brightnessTargets: () => [avatar, tile.querySelector(".created-server-embedded-video video")],
            getMuted: () => Boolean(localPeerAudioMuted.get(member.uid)),
            onMuteChange: nextMuted => {
                localPeerAudioMuted.set(member.uid, nextMuted);
                const remoteAudio = peers.get(member.uid)?.audio;
                if (remoteAudio) remoteAudio.muted = deafened || nextMuted;
                tile.querySelector(".dl-card-menu")?.refreshMute?.();
                document.getElementById("tile-screen-" + member.uid)?.querySelector(".dl-card-menu")?.refreshMute?.();
            },
            volume: Math.round((localPeerAudioVolumes.get(member.uid) ?? 1) * 100),
            onVolumeChange: value => {
                localPeerAudioVolumes.set(member.uid, value / 100);
                const audio = peers.get(member.uid)?.audio;
                if (audio) audio.volume = outputVolume * (value / 100);
            }
        });
        // On touch devices, reveal this member's card menu only after the card is tapped.
        tile.addEventListener("click", event => {
            if (!window.matchMedia("(max-width: 900px)").matches) return;
            if (event.target.closest(".dl-card-menu, button, a, input, select, textarea")) return;
            document.querySelectorAll(".created-server-voice-tile.dl-card-menu-visible").forEach(other => {
                if (other !== tile) other.classList.remove("dl-card-menu-visible");
            });
            tile.classList.toggle("dl-card-menu-visible");
        });
        tileCache.set(member.uid, { tile, avatar, name, badges, voiceTags, indicators });
        tileRoots.set(member.uid, tile);
        return tile;
    }

    function renderProfile(member, profile) {
        const parts = tileCache.get(member.uid);
        if (!parts || !parts.tile.isConnected) return;

        const name = profile.displayName || member.name || "Member";
        parts.name.textContent = name;

        const preset = avatarPresets[profile.avatar] || avatarPresets.diamond;
        const picture = typeof profile.picture === "string" ? profile.picture : "";
        const uidText = String(member.uid || name);
        const uidHash = [...uidText].reduce((value, character) => value + character.charCodeAt(0), 0);
        const fallbackTone = cardColors[uidHash % cardColors.length];

        parts.tile.style.setProperty(
            "--voice-card-background",
            profile.avatar && profile.avatar !== "diamond" ? preset.tile : fallbackTone
        );
        [...parts.tile.classList].filter(className => className.startsWith("dl-backdrop-"))
            .forEach(className => parts.tile.classList.remove(className));
        [...parts.name.classList].filter(className => className.startsWith("dl-nameplate-"))
            .forEach(className => parts.name.classList.remove(className));
        parts.avatar.replaceChildren();
        [...parts.avatar.classList].filter(className =>
            className.startsWith("dl-aura-") || className.startsWith("dl-frame-")
        ).forEach(className => parts.avatar.classList.remove(className));

        // The official DIAMOND Lounge bot and anonymous Guest use the
        // animated brand mark instead of a letter or a personal profile photo.
        const isDiamondBrandCard =
            member.uid === "diamond-lounge-member-bot" ||
            String(name).trim().toLowerCase() === "guest";
        if (isDiamondBrandCard) {
            const image = document.createElement("img");
            image.src = "/diamond.gif";
            image.alt = "DIAMOND";
            image.className = "created-server-voice-avatar-image dl-voice-brand-avatar";
            parts.avatar.append(image);
            parts.avatar.classList.add("is-diamond-brand-avatar");
        } else if (picture) {
            const image = document.createElement("img");
            image.src = picture;
            image.alt = name + " avatar";
            image.className = "created-server-voice-avatar-image";
            parts.avatar.append(image);
            parts.avatar.classList.remove("is-diamond-brand-avatar");
        } else {
            parts.avatar.textContent = preset.glyph;
            parts.avatar.style.background = preset.background;
            parts.avatar.style.color = preset.color;
            parts.avatar.classList.remove("is-diamond-brand-avatar");
        }

        const cosmetics = profile.cosmetics && typeof profile.cosmetics === "object" ? profile.cosmetics : {};
        applyVoiceAvatarCosmetics(parts.avatar, cosmetics);
        if (["champagne","silverline","aurora","sapphire","rosegold","obsidian","emerald","violet"].includes(cosmetics.nameplate)) {
            parts.name.classList.add("dl-nameplate-" + cosmetics.nameplate);
        }
        if (["ice","royal","rose","aurora","emerald"].includes(cosmetics.backdrop)) {
            parts.tile.classList.add("dl-backdrop-" + cosmetics.backdrop);
        }

        parts.badges.replaceChildren();
        parts.voiceTags.replaceChildren();
        const labels = Array.isArray(member.badges)
            ? member.badges
            : (Array.isArray(profile.badges) ? profile.badges : []);
        labels.slice(0, 4).forEach(label => {
            const badge = document.createElement("span");
            badge.className = "created-server-voice-badge";
            const tagText = String(label).trim().slice(0, 24);
            if (tagText) {
                const segments = tagText.split("|");
                segments.forEach((segment, index) => {
                    if (index) {
                        badge.append(document.createTextNode("|"));
                        const breakPoint = document.createElement("wbr");
                        badge.append(breakPoint);
                    }
                    if (segment) badge.append(document.createTextNode(segment));
                });
                parts.voiceTags.append(badge);
            }
        });
        (Array.isArray(cosmetics.badges) ? cosmetics.badges : []).slice(0, 3).forEach(id => {
            const symbol = VOICE_COSMETIC_BADGE_SYMBOLS[id];
            if (!symbol) return;
            const badge = document.createElement("span");
            badge.className = "created-server-voice-badge dl-voice-cosmetic-badge";
            badge.textContent = symbol;
            badge.title = id;
            parts.badges.append(badge);
        });

        if (context.serverId && member.uid) {
            let rolePromise = roleCache.get(member.uid);
            if (!rolePromise) {
                rolePromise = getDoc(doc(db, "servers", context.serverId, "members", member.uid))
                    .then(snapshot => snapshot.exists() ? snapshot.data() : {})
                    .catch(() => ({}));
                roleCache.set(member.uid, rolePromise);
            }
            rolePromise.then(memberRecord => {
                if (!parts.tile.isConnected) return;
                const roleIds = Array.isArray(memberRecord.roleIds) ? memberRecord.roleIds : [];
                const roleLabel = roleIds.includes("owner") ? "Owner" : roleIds.includes("admin") ? "Admin" : "";
                parts.badges.querySelector('[data-server-role="true"]')?.remove();
                if (roleLabel) {
                    const roleBadge = document.createElement("span");
                    roleBadge.className = "created-server-voice-badge is-role";
                    roleBadge.dataset.serverRole = "true";
                    roleBadge.textContent = roleLabel;
                    parts.badges.prepend(roleBadge);
                }
            });
        }
    }

    function renderStageMembers(rosterMembers) {
        const merged = new Map(latestSnapshotMembers.map(member => [member.uid, member]));
        rosterMembers.forEach(member => {
            if (member?.uid) merged.set(member.uid, { ...merged.get(member.uid), ...member });
        });
        const liveMembers = [...merged.values()].filter(member =>
            member.uid && presenceAgeMs(customRoomId, member) < STALE_AFTER_MS
        );
        const activeIds = new Set(liveMembers.map(member => member.uid));
        [...tileCache.keys()].forEach(uid => {
            if (!activeIds.has(uid)) {
                tileCache.get(uid)?.tile.remove();
                tileCache.delete(uid);
                tileRoots.delete(uid);
            }
        });
        stage.querySelector(".created-server-voice-empty")?.remove();
        liveMembers.forEach(member => updateTile(member));

    }

    function updateTile(member) {
        let parts = tileCache.get(member.uid);
        if (!parts) {
            makeTile(member);
            parts = tileCache.get(member.uid);
        }

        parts.name.textContent = member.name || "Member";
        parts.tile.classList.toggle("is-self", member.uid === user?.uid);
        parts.tile.classList.toggle("is-muted", Boolean(member.muted));
        parts.tile.classList.toggle("has-raised-hand", Boolean(member.raisedHand));
        parts.tile.querySelector(".dl-card-menu")?.refreshMute?.();

        // Presence is authoritative for camera state. Some browsers do not
        // reliably emit a remote track "mute" event after replaceTrack(null),
        // which can leave the last video frame covering the saved avatar.
        const cameraTile = document.getElementById("tile-camera-" + member.uid);
        if (member.cameraOn) {
            const pendingOff = cameraOffTimers.get(member.uid);
            if (pendingOff) clearTimeout(pendingOff);
            cameraOffTimers.delete(member.uid);
        } else {
            // Track delivery and Firestore presence arrive on separate async
            // paths. Briefly debounce camera-off so an older presence snapshot
            // cannot delete a newly received camera before the camera-on snapshot.
            const pendingOff = cameraOffTimers.get(member.uid);
            if (pendingOff) clearTimeout(pendingOff);
            const timer = setTimeout(() => {
                cameraOffTimers.delete(member.uid);
                if (participants.get(member.uid)?.cameraOn) return;
                const staleTile = document.getElementById("tile-camera-" + member.uid);
                const media = staleTile?.querySelector("video");
                if (media) {
                    media.pause?.();
                    media.srcObject = null;
                }
                staleTile?.remove();
                const currentRoot = tileRoots.get(member.uid);
                if (currentRoot && !currentRoot.querySelector("#local-voice-camera-preview")) {
                    currentRoot.classList.remove("has-camera");
                }
            }, 1200);
            cameraOffTimers.set(member.uid, timer);
        }

        parts.indicators.replaceChildren();
        if (member.muted) {
            const icon = document.createElement("span");
            icon.className = "created-server-voice-indicator is-muted";
            icon.textContent = "⊘";
            icon.title = "Muted";
            parts.indicators.append(icon);
        }
        if (member.cameraOn) {
            const icon = document.createElement("span");
            icon.className = "created-server-voice-indicator";
            icon.textContent = "▣";
            icon.title = "Camera on";
            parts.indicators.append(icon);
        }
        if (member.screenOn) {
            const icon = document.createElement("span");
            icon.className = "created-server-voice-indicator";
            icon.textContent = "▤";
            icon.title = "Sharing screen";
            parts.indicators.append(icon);
        }
        if (member.raisedHand) {
            const hand = document.createElement("span");
            hand.className = "created-server-voice-hand";
            hand.textContent = "✋";
            hand.title = "Raised hand";
            parts.indicators.append(hand);
        }

        stage.append(parts.tile);
        // A remote webcam track can arrive before its member card is rendered.
        // Re-attach it here once the owning card exists; never use the stage overlay.
        const remotePeer = peers.get(member.uid);
        if (remotePeer?.remoteCameraStream) {
            attachRemoteVideo(member.uid, member.name || "Member", remotePeer.remoteCameraStream, "camera");
        }
        // Only mount a camera tile while Firestore presence says the camera is on.
        // This prevents the member refresh loop from undoing the camera-off cleanup.
        const earlyCamera = member.cameraOn
            ? document.getElementById("tile-camera-" + member.uid)
            : null;
        if (earlyCamera) {
            if (earlyCamera.parentElement !== parts.tile) parts.tile.append(earlyCamera);
            earlyCamera.classList.add("created-server-embedded-video");
            earlyCamera.classList.remove("remote-video-camera");
            parts.tile.classList.add("has-camera");
        } else if (!member.cameraOn) {
            parts.tile.classList.remove("has-camera");
        }
        if (member.uid === user?.uid && cameraOn && cameraStream) {
            syncLocalVoiceCameraPreview();
        }

        let promise = profileCache.get(member.uid);
        if (!promise) {
            promise = getDoc(doc(db, "users", member.uid))
                .then(snapshot => snapshot.exists() ? snapshot.data() : {})
                .catch(error => {
                    console.warn("Voice profile unavailable:", error);
                    return {};
                });
            profileCache.set(member.uid, promise);
        }
        promise.then(profile => renderProfile(member, profile));
    }

    const unsubscribe = onSnapshot(
        collection(db, "voiceRooms", customRoomId, "participants"),
        snapshot => {
            const rawMembers = snapshot.docs.map(entry => ({
                ...entry.data(),
                _voiceDocId: entry.id
            }));
            const liveMembers = rawMembers.filter(member =>
                member.uid && isPresenceFresh(customRoomId, member)
            );

            latestSnapshotMembers = liveMembers;

            // Keep the mobile call header count tied to the live Firestore
            // participant roster for this exact voice room.
            const mobileVoiceCount = stage
                .closest(".dl-mobile-voice-call")
                ?.querySelector(".dl-mobile-voice-status strong");
            if (mobileVoiceCount) {
                mobileVoiceCount.textContent = String(liveMembers.length);
            }

            updateVoiceDebugPanel({
                snapshotDocs: rawMembers.length,
                liveSnapshotMembers: liveMembers.length,
                snapshotNames: rawMembers.map(member => ({
                    name: member.name || "Member",
                    heartbeatAgeSeconds: Math.round(presenceAgeMs(customRoomId, member) / 1000),
                    isLive: presenceAgeMs(customRoomId, member) < STALE_AFTER_MS,
                    isSelf: member.uid === user?.uid
                })),
                renderedTiles: stage.querySelectorAll(".created-server-voice-tile").length,
                stage: (() => { const s = getComputedStyle(stage); const r = stage.getBoundingClientRect(); return { display:s.display, visibility:s.visibility, opacity:s.opacity, width:Math.round(r.width), height:Math.round(r.height) }; })()
            });
            const activeIds = new Set(liveMembers.map(member => member.uid));
            if (initializedMembershipSounds) {
                activeIds.forEach(uid => { if (!previousMemberIds.has(uid) && uid !== user?.uid) playVoicePresenceSound("join"); });
                previousMemberIds.forEach(uid => { if (!activeIds.has(uid) && uid !== user?.uid) playVoicePresenceSound("leave"); });
            }
            previousMemberIds = activeIds;
            initializedMembershipSounds = true;
            [...tileCache.keys()].forEach(uid => {
                if (!activeIds.has(uid)) {
                    tileCache.get(uid)?.tile.remove();
                    tileCache.delete(uid);
                    tileRoots.delete(uid);
                }
            });

            if (audience) audience.replaceChildren();
            renderStageMembers([...participants.values()]);
            if (audience) audience.hidden = true;
        },
        error => {
            updateVoiceDebugPanel({ firestoreError: error?.code || error?.message || String(error), room: customRoomId });
            console.error("Created-server voice presence failed:", error);
            stage.replaceChildren();
            const message = document.createElement("div");
            message.className = "created-server-voice-empty";
            message.textContent = "Voice members could not be loaded.";
            stage.append(message);
            if (audience) audience.replaceChildren();
        }
    );

    window.addEventListener("diamond-voice-members-updated", rosterEvent);
    // Immediately render any roster records already received by the primary listener.
    renderStageMembers([...participants.values()]);

    return () => {
        mobileVoiceLayoutObserver.disconnect();
        window.removeEventListener("resize", applyMobileVoiceFlow);
        window.removeEventListener("diamond-voice-members-updated", rosterEvent);
        unsubscribe();
        tileCache.forEach(parts => parts.tile.remove());
        tileCache.clear();
        tileRoots.clear();
        if (window.diamondVoiceTileRoots === tileRoots) {
            window.diamondVoiceTileRoots = new Map();
        }
        if (window.diamondActiveVoiceStage === stage) {
            window.diamondActiveVoiceStage = null;
            window.dispatchEvent(new CustomEvent("diamond-voice-stage", { detail: { stage: null } }));
        }
    };
};

