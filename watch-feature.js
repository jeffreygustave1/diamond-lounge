import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { doc, collection, setDoc, addDoc, deleteDoc, onSnapshot, query, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

/* Diamond Lounge Watch — independent per-member video cards, shared across desktop/mobile. */
(() => {
  const launchButtons = [...document.querySelectorAll("[data-watch-launch]")];
  if (!launchButtons.length) return;

  const overlay = document.createElement("div");
  overlay.className = "dl-watch-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="dl-watch-shell" role="dialog" aria-modal="true" aria-label="Watch activities">
      <div class="dl-watch-top">
        <div class="dl-watch-brand"><img src="diamond.gif" alt=""><span>DIAMOND LOUNGE · WATCH</span></div>
        <div class="dl-watch-top-actions"><span class="dl-watch-live-label">VOICE ACTIVITY · SYNCED</span><button class="dl-watch-close" type="button" aria-label="Close Watch">×</button></div>
      </div>
      <div class="dl-watch-grid">
        <div class="dl-watch-main">
          <div class="dl-watch-player" id="dlWatchPlayer">
            <div class="dl-watch-empty"><span>◆</span><strong>YOUR WATCH LOUNGE</strong><small>Choose a video to get started</small></div>
            <div class="dl-watch-chat-glass" id="dlWatchChat"><div class="chat-label">LIVE WATCH CHAT</div><div class="dl-watch-chat-messages" id="dlWatchChatMessages"></div><form id="dlWatchChatForm" class="dl-watch-chat-form"><input id="dlWatchChatInput" maxlength="500" placeholder="Message the Watch lounge…" autocomplete="off"><button type="submit">Send</button></form></div>
          </div>
          <div class="dl-watch-video-meta"><div><h2 class="dl-watch-title">Watch together</h2><p class="dl-watch-caption" id="dlWatchStatus">Connect to a voice channel to use Watch.</p></div><button class="dl-watch-theater" id="dlWatchTheater" type="button">Theater mode</button></div>
        </div>
        <aside class="dl-watch-side">
          <h3>WATCH CONTROLS</h3>
          <div class="dl-watch-live-chat-control"><span class="dl-watch-live-pill"><i></i> LIVE</span><button type="button" class="dl-watch-chat-launch">▤ Watch chat</button></div>
          <label class="dl-watch-field-label" for="dlWatchUrl">VIDEO LINK</label>
          <input class="dl-watch-url" id="dlWatchUrl" type="url" placeholder="Paste a YouTube link…">
          <button class="dl-watch-load" id="dlWatchLoad" type="button">▶ Load video for everyone</button>
          <button class="dl-watch-load dl-watch-load-personal" id="dlWatchLoadPersonal" type="button">◉ Load video for me only</button>
          <div class="dl-watch-voice-controls" style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap">
              <button type="button" id="dlWatchMuteVoice" class="dl-watch-load">🎙 Mute microphone</button>
            <button type="button" id="dlWatchDeafenVoice" class="dl-watch-load">🔊 Deafen audio</button>
          </div>
          <div class="dl-watch-option-group">
            <button type="button" id="dlWatchBrowse">⌕ <span><b>Browse YouTube</b><small>Find something to watch</small></span><i>↗</i></button>
            <button type="button" id="dlWatchInvite">♧ <span><b>Invite to Watch</b><small>Copy your video link</small></span><i>⧉</i></button>
            <button type="button" id="dlWatchChatToggle" aria-pressed="true">▤ <span><b>Show chat overlay</b><small>Toggle the glass chat panel</small></span><i>◉</i></button>
            <button type="button" id="dlWatchReload">↻ <span><b>Reload my video</b><small>Restart your current video</small></span><i>↻</i></button>
            <button type="button" id="dlWatchClear">⌫ <span><b>Clear my video</b><small>Remove your video card</small></span><i>×</i></button>
          </div>
          <p class="dl-watch-note">Every member has a separate video card. Shared videos appear for everyone; personal videos appear only to you.</p>
        </aside>
      </div>
    </div>`;
  document.body.append(overlay);

  const $ = s => overlay.querySelector(s.startsWith("#") || s.startsWith(".") ? s : "#" + s);
  const close = $(".dl-watch-close"), input = $("dlWatchUrl"), player = $("dlWatchPlayer");
  const status = $("dlWatchStatus"), messages = $("dlWatchChatMessages");
  const chatPanel = $("dlWatchChat");
  chatPanel.hidden = true;
  $(".dl-watch-live-chat-control").after(chatPanel);

  // Stop dashboard swipe/navigation handlers from interpreting taps inside Watch as navigation.
  ["pointerdown","pointerup","touchstart","touchend","touchmove","click"].forEach(type =>
    overlay.addEventListener(type, event => event.stopPropagation(), { passive: type.startsWith("touch") })
  );

  let user = null;
  let voice = { connected:false, roomId:null, selectedChannel:null };
  let voiceStage = window.diamondActiveVoiceStage || document.querySelector(".created-server-voice-stage");
  let ownTile = null, ownPlayer = null, ownVideoId = null, ownShared = false, ownUrl = "";
  let ownPlaybackPosition = 0, ownPlaybackStartedAt = 0, ownPlaybackAction = "pause";
  let ownControls = null;
  let apiReady = !!window.YT?.Player, apiLoading = false, apiPromise = null, remoteVideosUnsub = null, remoteChatUnsub = null;
  let chatRoom = null, syncTimer = null, remoteCards = new Map(), remoteVideoData = new Map(), activeVoiceUids = new Set(), attachedRoomId = null, presenceUnsub = null;
  const muteButton = $("dlWatchMuteVoice"), deafenButton = $("dlWatchDeafenVoice");

  function setStatus(message) { status.textContent = message; }
  // Custom playback buttons belong to the mobile voice layout only.
  const isMobileWatchLayout = () => window.matchMedia("(max-width: 900px)").matches;
  function syncOwnControlsForViewport() {
    if (ownControls) {
      const mobile = isMobileWatchLayout();
      ownControls.hidden = !mobile || !ownVideoId;
      ownControls.style.setProperty("display", mobile && ownVideoId ? "flex" : "none", "important");
    }
  }
  function parseVideo(raw) {
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || null;
      if (host === "youtube.com" || host.endsWith(".youtube.com")) {
        const videoId = url.searchParams.get("v");
        if (videoId) return videoId;
        const listId = url.searchParams.get("list");
        // YouTube Music/radio mixes use RD + the seed video's 11-character ID.
        // The mix itself is not a standard embeddable playlist, so load its seed video.
        if (listId && /^RD[A-Za-z0-9_-]{11}$/.test(listId)) return listId.slice(2);
        if (url.pathname === "/playlist" || url.pathname === "/watch") return null;
        const parts = url.pathname.split("/").filter(Boolean);
        const marker = parts[0];
        if (["embed", "shorts", "live", "v"].includes(marker)) return parts[1] || null;
        return null;
      }
    } catch {}
    return null;
  }
  function currentStage() {
    const active = window.diamondActiveVoiceStage;
    if (active?.isConnected && active.getClientRects().length) return active;
    const stages = [...document.querySelectorAll(".created-server-voice-stage-mobile,.created-server-voice-stage")];
    return stages.find(stage => stage.isConnected && stage.getClientRects().length && getComputedStyle(stage).visibility !== "hidden")
      || (voiceStage?.isConnected && voiceStage.getClientRects().length ? voiceStage : null);
  }
  function makeTile(name, personal = false) {
    const tile = document.createElement("article");
    tile.className = "created-server-voice-tile dl-watch-voice-tile";
    const heading = document.createElement("div");
    heading.className = "dl-watch-voice-title";
    const icon = document.createElement("span"); icon.textContent = "▶";
    const title = document.createElement("strong"); title.textContent = name || "Member's Watch";
    const sub = document.createElement("small"); sub.textContent = personal ? "Only visible to you" : "Shared with voice channel";
    heading.append(icon, title, sub);
    const screen = document.createElement("div");
    screen.className = "dl-watch-video-screen";
    tile.append(heading, screen);
    return { tile, screen, title, mute: null };
  }

  function postYouTubeCommand(frame, func, args = []) {
    try {
      frame?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "https://www.youtube.com"
      );
    } catch {}
  }

  function attachWatchCardMenu(card, getPlayer, personal = false) {
    if (!card?.tile || typeof window.diamondAttachCardMenu !== "function") return;
    card.muted = card.muted ?? true;
    card.volume = card.volume ?? 100;
    window.diamondAttachCardMenu(card.tile, {
      brightnessTargets: () => [card.screen?.querySelector("iframe"), card.screen].filter(Boolean),
      getMuted: () => Boolean(card.muted),
      onMuteChange: nextMuted => {
        card.muted = nextMuted;
        const player = getPlayer?.();
        try {
          if (nextMuted) player?.mute?.();
          else player?.unMute?.();
        } catch (error) {
          console.warn("Watch card audio could not be changed:", error);
        }
      },
      volume: card.volume,
      onVolumeChange: value => {
        card.volume = value;
        const player = getPlayer?.();
        try { player?.setVolume?.(value); } catch {}
      }
    });
  }

  // Apply the same verified console-preview sizing directly to each desktop
  // Watch tile so later stylesheet rules cannot restore the square card.
  const desktopWatchTileStyles = {
    "aspect-ratio": "auto",
    "height": "293px",
    "min-height": "0",
    "max-height": "293px",
    "align-self": "stretch",
    "justify-self": "stretch",
    "grid-row": "auto",
    "padding": "8px",
    "gap": "6px"
  };

  function applyResponsiveWatchTileSizing(tile) {
    if (!tile) return;
    const desktop = window.matchMedia("(min-width: 901px)").matches;
    if (desktop && tile.classList.contains("dl-media-expanded")) {
      Object.keys(desktopWatchTileStyles).forEach(property => tile.style.removeProperty(property));
      return;
    }
    Object.entries(desktopWatchTileStyles).forEach(([property, value]) => {
      if (desktop) tile.style.setProperty(property, value, "important");
      else tile.style.removeProperty(property);
    });
  }

  function syncResponsiveWatchTileSizing() {
    document.querySelectorAll(
      ".created-server-voice-stage > .dl-watch-voice-tile, " +
      ".created-server-voice-stage-mobile > .dl-watch-voice-tile"
    ).forEach(applyResponsiveWatchTileSizing);
  }

  window.addEventListener("diamond-media-expanded-change", syncResponsiveWatchTileSizing);
  window.addEventListener("resize", () => {
    requestAnimationFrame(syncResponsiveWatchTileSizing);
    syncOwnControlsForViewport();
  }, { passive: true });

  function mountOwnTile() {
    if (!ownTile) {
      ownTile = makeTile("Your Watch", !ownShared);
      ownTile.tile.dataset.dlWatchUid = user?.uid || "self";
      ownTile.screen.append(player);
      ownTile.muted = true;
      ownTile.volume = 100;
      attachWatchCardMenu(ownTile, () => ownPlayer ? {
        mute: () => ownPlayer.mute(),
        unMute: () => ownPlayer.unMute(),
        setVolume: value => ownPlayer.setVolume(value)
      } : null, true);
      ownControls = document.createElement("div");
      ownControls.className = "dl-watch-member-controls";
      ownControls.hidden = true;
      ownControls.innerHTML = `
        <button type="button" data-watch-action="back" aria-label="Back 10 seconds">−10</button>
        <button type="button" data-watch-action="toggle" aria-label="Play or pause video">▶ Play</button>
        <button type="button" data-watch-action="forward" aria-label="Forward 10 seconds">+10</button>
        <button type="button" data-watch-action="sync" aria-label="Sync video for everyone">↻ Sync</button>`;
      ownTile.tile.append(ownControls);
      ownControls.addEventListener("click", handleOwnControl);
      syncOwnControlsForViewport();
    }
    const stage = currentStage();
    if (stage && voice.connected) {
      stage.querySelectorAll(".dl-watch-voice-tile").forEach(tile => {
        if (tile !== ownTile.tile && tile.dataset.dlWatchUid === (user?.uid || "self")) tile.remove();
      });
      if (ownTile.tile.parentElement !== stage) stage.prepend(ownTile.tile);
      applyResponsiveWatchTileSizing(ownTile.tile);
    }
    requestAnimationFrame(() => requestAnimationFrame(resizePlayers));
  }
  function removeOwnTile() {
    if (ownPlayer) { try { ownPlayer.destroy(); } catch {} }
    ownPlayer = null; ownVideoId = null; ownShared = false; ownUrl = "";
    ownPlaybackPosition = 0; ownPlaybackStartedAt = 0; ownPlaybackAction = "pause";
    if (ownTile) ownTile.tile.remove();
    ownTile = null;
    player.querySelectorAll("iframe,#dlWatchYT").forEach(node => node.remove());
    if (!player.querySelector(".dl-watch-empty")) {
      const empty = document.createElement("div");
      empty.className = "dl-watch-empty";
      empty.innerHTML = "<span>◆</span><strong>YOUR WATCH LOUNGE</strong><small>Choose a video to get started</small>";
      player.prepend(empty);
    }
  }
  function resizePlayers() {
    for (const p of [ownPlayer, ...[...remoteCards.values()].map(card => card.player)]) {
      if (!p?.setSize) continue;
      const host = p.getIframe?.()?.parentElement;
      const rect = host?.getBoundingClientRect();
      if (rect?.width) try { p.setSize(Math.floor(rect.width), Math.floor(rect.height || rect.width * 9 / 16)); } catch {}
    }
  }
  function ensureApi() {
    if (window.YT?.Player) { apiReady = true; return Promise.resolve(); }
    if (apiPromise) return apiPromise;
    apiLoading = true;
    apiPromise = new Promise((resolve, reject) => {
      const previousReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        apiReady = true;
        apiLoading = false;
        try { previousReady?.(); } catch {}
        resolve();
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => {
        apiLoading = false;
        apiPromise = null;
        reject(new Error("YouTube's video player could not load. Check your connection or browser content blocker."));
      };
      document.head.append(script);
    });
    return apiPromise;
  }

  async function buildOwnPlayer(id, autoplay = true, startAt = 0) {
    if (!ownTile) mountOwnTile();
    if (ownPlayer) { try { ownPlayer.destroy(); } catch {} ownPlayer = null; }
    player.style.cssText = "position:absolute!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;min-height:0!important;aspect-ratio:auto!important;overflow:hidden!important;background:#05070b!important;border:0!important;border-radius:0!important;padding:0!important;margin:0!important;";
    player.querySelector(".dl-watch-empty")?.remove();
    player.querySelectorAll("iframe,#dlWatchYT").forEach(node => node.remove());

    setStatus("Loading YouTube video…");
    await ensureApi();

    const host = document.createElement("div");
    host.id = "dlWatchYT";
    host.className = "dl-watch-video-host";
    host.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
    player.prepend(host);

    await new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("YouTube is taking too long to load this video. Please try again."));
      }, 18000);

      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (error) reject(error);
        else resolve();
      };

      try {
        ownPlayer = new window.YT.Player(host, {
          width: "100%",
          height: "100%",
          videoId: id,
          playerVars: {
            autoplay: autoplay ? 1 : 0,
            controls: isMobileWatchLayout() ? 0 : 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
            origin: location.origin
          },
          events: {
            onReady: event => {
              event.target.mute();
              if (startAt > 0) event.target.seekTo(Math.floor(startAt), true);
              if (autoplay) event.target.playVideo();
              finish();
              requestAnimationFrame(() => requestAnimationFrame(resizePlayers));
            },
            onError: event => {
              const messages = {
                2: "That YouTube video link is invalid.",
                5: "YouTube could not play this video in the embedded player.",
                100: "This YouTube video was removed or is private.",
                101: "This video owner does not allow embedded playback.",
                150: "This video owner does not allow embedded playback.",
                153: "YouTube could not verify the player origin. Refresh Diamond Lounge and try again."
              };
              const message = messages[event.data] || "YouTube could not load this video (error " + event.data + ").";
              setStatus(message);
              finish(new Error(message));
            }
          }
        });
      } catch (error) {
        finish(error);
      }
    });
  }
  function applyRemoteFrame(frame, data) {
    const base = Math.max(0,Number(data.position || 0));
    const age = data.action === "play" && Number(data.updatedAt) ? Math.max(0,(Date.now()-Number(data.updatedAt))/1000) : 0;
    const target = base + age;
    const send = (func, args = []) => {
      try { frame?.contentWindow?.postMessage(JSON.stringify({ event:"command", func, args }), "https://www.youtube.com"); } catch {}
    };
    if (data.action === "play") {
      send("mute");
      if (Number.isFinite(target) && target > 0) send("seekTo", [target, true]);
      send("playVideo");
    } else {
      send("pauseVideo");
      if (Number.isFinite(target) && target > 0) send("seekTo", [target, true]);
    }
  }
  function buildRemotePlayer(uid, data) {
    if (!activeVoiceUids.has(uid) || uid === user?.uid) return;
    let entry = remoteCards.get(uid);
    if (!entry) {
      const card = makeTile(data.name || "Member's Watch", false);
      card.tile.dataset.dlWatchUid = uid;
      const stage = currentStage();
      if (stage) {
        stage.querySelectorAll(".dl-watch-voice-tile").forEach(tile => {
          if (tile.dataset.dlWatchUid === uid) tile.remove();
        });
        stage.append(card.tile);
        applyResponsiveWatchTileSizing(card.tile);
      }
      entry = { ...card, frame:null, videoId:null, data:null, muted:true, volume:100 };
      attachWatchCardMenu(entry, () => entry.frame ? {
        mute: () => postYouTubeCommand(entry.frame, "mute"),
        unMute: () => postYouTubeCommand(entry.frame, "unMute"),
        setVolume: value => postYouTubeCommand(entry.frame, "setVolume", [value])
      } : null);
      remoteCards.set(uid, entry);
    }
    entry.title.textContent = data.name || "Member's Watch";
    if (entry.videoId === data.videoId && entry.frame) {
      if (entry.data?.action !== data.action || Math.abs(Number(entry.data?.position||0)-Number(data.position||0)) > 3) {
        applyRemoteFrame(entry.frame, data);
      }
      entry.data = data;
      return;
    }
    entry.frame?.remove();
    entry.screen.replaceChildren();
    const frame = document.createElement("iframe");
    frame.className = "dl-watch-video-host";
    frame.title = (data.name || "Member") + " shared video";
    frame.loading = "eager";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    const embed = new URL("https://www.youtube.com/embed/" + encodeURIComponent(data.videoId));
    embed.searchParams.set("autoplay", data.action === "play" ? "1" : "0");
    embed.searchParams.set("mute", "1");
    embed.searchParams.set("controls", isMobileWatchLayout() ? "0" : "1");
    embed.searchParams.set("rel", "0");
    embed.searchParams.set("playsinline", "1");
    embed.searchParams.set("enablejsapi", "1");
    embed.searchParams.set("origin", location.origin);
    const start = Math.max(0, Math.floor(Number(data.position || 0)));
    if (start) embed.searchParams.set("start", String(start));
    frame.src = embed.toString();
    entry.screen.append(frame);
    entry.frame = frame;
    entry.videoId = data.videoId;
    entry.data = data;
    frame.addEventListener("load", () => {
      if (remoteCards.get(uid) === entry && entry.data?.action === "play") applyRemoteFrame(frame, entry.data);
    }, { once:true });
  }
  async function publishOwnState(action) {
    if (!ownShared || !user || !voice.roomId || !ownVideoId) return false;
    const ref = doc(db,"voiceRooms",voice.roomId,"watch","state","videos",user.uid);
    try {
      const position = getOwnPlaybackPosition();
      const updatedAt = Date.now();
      await setDoc(ref,{ videoId:ownVideoId, action, position,
        updatedAt, updatedBy:user.uid, name:user.displayName||user.email||"Member" });
      return true;
    } catch(error) {
      console.error("Watch video sync failed:",error);
      setStatus("Your video loaded, but sharing failed. Check Watch permissions.");
      return false;
    }
  }
  function getOwnPlaybackPosition() {
    if (ownPlaybackAction === "play" && ownPlaybackStartedAt) {
      return Math.max(0,ownPlaybackPosition + (Date.now()-ownPlaybackStartedAt)/1000);
    }
    return Math.max(0,ownPlaybackPosition);
  }
  function updateOwnControlLabels() {
    if (!ownControls) return;
    const toggle = ownControls.querySelector('[data-watch-action="toggle"]');
    if (toggle) toggle.textContent = ownPlaybackAction === "play" ? "Ⅱ Pause" : "▶ Play";
  }
  async function setOwnPlayback(action, position = getOwnPlaybackPosition(), publish = true) {
    ownPlaybackPosition = Math.max(0,Number(position)||0);
    ownPlaybackStartedAt = Date.now();
    ownPlaybackAction = action === "play" ? "play" : "pause";
    if (ownPlayer) {
      ownPlayer.seekTo(ownPlaybackPosition);
      if (ownPlaybackAction === "play") ownPlayer.playVideo();
      else ownPlayer.pauseVideo();
    }
    updateOwnControlLabels();
    if (publish && ownShared) await publishOwnState(ownPlaybackAction);
  }
  async function handleOwnControl(event) {
    const button = event.target.closest("button[data-watch-action]");
    if (!button || !ownVideoId) return;
    const action = button.dataset.watchAction;
    if (action === "toggle") {
      await setOwnPlayback(ownPlaybackAction === "play" ? "pause" : "play");
    } else if (action === "back" || action === "forward") {
      const delta = action === "back" ? -10 : 10;
      await setOwnPlayback(ownPlaybackAction,getOwnPlaybackPosition()+delta);
    } else if (action === "sync") {
      await publishOwnState(ownPlaybackAction);
      setStatus(ownShared ? "Your video is synced for everyone." : "Your personal video is synced locally.");
    }
  }


  function refreshVoiceButtons() {
    const state = window.diamondVoiceControls?.getState?.() || {};
    muteButton.textContent = state.muted ? "🎙 Unmute microphone" : "🎙 Mute microphone";
    muteButton.setAttribute("aria-pressed",String(!!state.muted));
    deafenButton.textContent = state.deafened ? "🔊 Restore audio" : "🔊 Deafen audio";
    deafenButton.setAttribute("aria-pressed",String(!!state.deafened));
  }
  muteButton.addEventListener("click",()=>{ window.diamondVoiceControls?.toggleMute?.(); refreshVoiceButtons(); });
  deafenButton.addEventListener("click",()=>{ window.diamondVoiceControls?.toggleDeafen?.(); refreshVoiceButtons(); });
  window.addEventListener("diamond-voice-state",refreshVoiceButtons);
  refreshVoiceButtons();

  function show() {
    overlay.hidden = false; overlay.classList.add("dl-watch-compact-open");
    launchButtons.forEach(button=>button.setAttribute("aria-expanded","true"));
    requestAnimationFrame(resizePlayers);
  }
  window.addEventListener("diamond-watch-open", show);
  function hide() {
    overlay.hidden = true; overlay.classList.remove("dl-watch-compact-open");
    launchButtons.forEach(button=>button.setAttribute("aria-expanded","false"));
  }
  function toggle() { overlay.hidden ? show() : hide(); }
  close.addEventListener("click",hide);
  // Close Watch when a member taps anywhere outside the Watch panel.
  // Listen on document capture so this still works if other dashboard
  // handlers stop propagation on the overlay or surrounding layout.
  const closeWatchOnOutsideTap = event => {
    if (overlay.hidden) return;
    // On desktop, the Watch Activities launcher is a toggle, not an outside-dismiss target.
    // Let its click handler close an already-open panel. Mobile behavior is unchanged.
    if (window.matchMedia("(min-width: 901px)").matches &&
        launchButtons.some(button => button === event.target || button.contains(event.target))) return;
    const shell = overlay.querySelector(".dl-watch-shell");
    if (shell && !shell.contains(event.target)) hide();
  };
  document.addEventListener("pointerdown", closeWatchOnOutsideTap, true);
  overlay.addEventListener("click",event=>{ if(event.target===overlay) hide(); });
  document.addEventListener("keydown",event=>{ if(event.key==="Escape"&&!overlay.hidden) hide(); });
  launchButtons.forEach(button=>button.addEventListener("click",toggle));
  window.addEventListener("resize",resizePlayers,{passive:true});
  window.addEventListener("diamond-voice-stage",event=>{
    voiceStage=event.detail?.stage||null;
    const stage = currentStage();
    if (ownTile && stage) stage.prepend(ownTile.tile);
    for (const [uid, card] of remoteCards) {
      if (!activeVoiceUids.has(uid)) continue;
      if (stage) stage.append(card.tile);
    }
    requestAnimationFrame(() => requestAnimationFrame(resizePlayers));
  });

  function roomVideos() { return voice.roomId ? collection(db,"voiceRooms",voice.roomId,"watch","state","videos") : null; }
  function chatCollection() { return voice.roomId ? collection(db,"voiceRooms",voice.roomId,"watch","state","messages") : null; }
  function detachRoom() {
    remoteVideosUnsub?.(); remoteChatUnsub?.(); presenceUnsub?.();
    remoteVideosUnsub=remoteChatUnsub=presenceUnsub=null;
    remoteVideoData.clear(); activeVoiceUids.clear();
    chatRoom=null; messages.replaceChildren(); clearInterval(syncTimer); syncTimer=null;
    for (const entry of remoteCards.values()) { try { entry.player?.destroy(); } catch {} entry.tile.remove(); }
    remoteCards.clear();
  }
  function attachRoom() {
    const nextRoomId = voice.connected && voice.roomId && user ? voice.roomId : null;
    const previousRoomId = attachedRoomId;

    // Voice-state updates and view navigation can re-emit the same room.
    // Keep existing Watch players/listeners alive; rebuilding them restarts playback.
    if (nextRoomId && nextRoomId === attachedRoomId) {
      mountOwnTile();
      return;
    }

    detachRoom();
    attachedRoomId = null;

    // Leaving voice must dismiss the overlay so it cannot block dashboard navigation.
    if (!nextRoomId) {
      hide();
      overlay.classList.remove("dl-watch-theater-mode");
      $("dlWatchTheater").textContent = "Theater mode";
      removeOwnTile();
      input.value = "";
      ownShared = false;
      ownVideoId = null;
      ownUrl = "";
      if (previousRoomId && user) {
        deleteDoc(doc(db,"voiceRooms",previousRoomId,"watch","state","videos",user.uid))
          .catch(error => console.warn("Could not remove Watch video after leaving voice:",error));
      }
      setStatus("Connect to a voice channel to use Watch.");
      return;
    }

    if (previousRoomId && previousRoomId !== nextRoomId && user) {
      deleteDoc(doc(db,"voiceRooms",previousRoomId,"watch","state","videos",user.uid))
        .catch(error => console.warn("Could not remove Watch video after changing voice rooms:",error));
    }
    attachedRoomId = nextRoomId;
    // A video document alone does not prove its owner is still in this voice room.
    // Gate remote cards against the authoritative, fresh voice participant roster.
    presenceUnsub=onSnapshot(collection(db,"voiceRooms",nextRoomId,"participants"),snapshot=>{
      const now=Date.now(), fresh=new Set();
      snapshot.forEach(item=>{
        const member=item.data(), serverMs=member.heartbeatServerAt?.toMillis?.();
        // Match voice.js presence handling: tolerate small client/server clock skew.
        const rawAge=Number.isFinite(serverMs) ? now-serverMs : now-Number(member.heartbeatAt||0);
        const age=Math.max(0,rawAge);
        if(member.uid && age<90000) fresh.add(member.uid);
      });
      activeVoiceUids=fresh;
      for(const [uid,entry] of remoteCards) if(!fresh.has(uid) || uid===user?.uid) {
        try { entry.player?.destroy(); } catch {}
        entry.tile.remove(); remoteCards.delete(uid);
      }
      for(const [uid,data] of remoteVideoData) {
        if(fresh.has(uid) && uid!==user?.uid && data.videoId) void buildRemotePlayer(uid,data);
      }
    },error=>console.warn("Watch voice roster:",error));
    remoteVideosUnsub=onSnapshot(roomVideos(),snapshot=>{
      const active = new Set();
      remoteVideoData.clear();
      snapshot.forEach(item=>{
        const data=item.data(); active.add(item.id);
        if(item.id===user.uid) return; // Own playback is rendered once, locally.
        if(data.videoId) remoteVideoData.set(item.id,data);
      });
      for(const [uid,entry] of remoteCards) if(!active.has(uid) || !activeVoiceUids.has(uid)) {
        try { entry.player?.destroy(); } catch {}
        entry.tile.remove(); remoteCards.delete(uid);
      }
      for(const [uid,data] of remoteVideoData) {
        if(activeVoiceUids.has(uid)) void buildRemotePlayer(uid,data);
      }
    },error=>{ console.error("Watch video listener:",error); setStatus("Could not load shared videos."); });
    chatRoom=chatCollection();
    remoteChatUnsub=onSnapshot(query(chatRoom,orderBy("createdAt","asc"),limit(60)),snapshot=>renderChat(snapshot.docs.map(d=>d.data())),error=>console.warn("Watch chat listener:",error));
    setStatus("Connected to "+(voice.selectedChannel||"voice")+" — Watch is ready.");
    clearInterval(syncTimer);
    syncTimer=setInterval(()=>{
      if (ownShared && ownVideoId && ownPlaybackAction === "play") void publishOwnState("play");
    },5000);
  }
  function renderChat(items) {
    messages.replaceChildren();
    items.forEach(message=>{
      const line=document.createElement("p"); line.className="dl-watch-chat-line";
      const name=document.createElement("b"); name.textContent=message.name||"Member";
      const body=document.createElement("span"); body.textContent=" "+(message.text||"");
      line.append(name,body); messages.append(line);
    });
    messages.scrollTop=messages.scrollHeight;
  }
  $("#dlWatchChatForm").addEventListener("submit",async event=>{
    event.preventDefault(); const box=$("#dlWatchChatInput"), text=box.value.trim();
    if(!text||!chatRoom||!user) return;
    box.value="";
    try { await addDoc(chatRoom,{uid:user.uid,name:user.displayName||user.email||"Member",text,createdAt:serverTimestamp()}); }
    catch(error) { setStatus("Chat message could not be sent."); console.error(error); }
  });

  async function loadFromInput(shared) {
    const id=parseVideo(input.value.trim());
    if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id)) { input.setCustomValidity("Please enter a valid YouTube video link."); input.reportValidity(); return; }
    input.setCustomValidity("");
    if(!voice.connected||!voice.roomId||!user) { setStatus("Join a voice channel first."); return; }
    ownVideoId=id; ownUrl="https://www.youtube.com/watch?v="+id; ownShared=shared;
    ownPlaybackPosition=0; ownPlaybackStartedAt=Date.now(); ownPlaybackAction="play";
    if(!ownTile) mountOwnTile();
    ownTile.title.textContent="Your Watch";
    syncOwnControlsForViewport();
    ownTile.tile.querySelector("small").textContent=shared?"Shared with voice channel":"Only visible to you";
    mountOwnTile();
    const loadButtons = [$("dlWatchLoad"), $("dlWatchLoadPersonal")];
    loadButtons.forEach(button => { button.disabled = true; button.setAttribute("aria-busy", "true"); });
    try {
      await buildOwnPlayer(id,true,0);
      if(shared) {
        const published = await publishOwnState("play");
        if (published) setStatus("Your video is playing and shared with everyone in this voice room.");
      } else {
        // Personal playback never creates a shared video document.
        try {
          await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","videos",user.uid));
        } catch(error) {
          console.warn("Could not clear previous shared video:",error);
          setStatus("Your personal video is playing, but an older shared card could not be removed.");
          return;
        }
        setStatus("Your personal video is playing and visible only to you.");
      }
      updateOwnControlLabels();
    } catch(error) {
      console.error("Watch video load failed:", error);
      setStatus(error?.message || "The video could not be loaded. Please try another YouTube link.");
    } finally {
      loadButtons.forEach(button => { button.disabled = false; button.removeAttribute("aria-busy"); });
    }
  }
  $("dlWatchLoad").addEventListener("click",()=>loadFromInput(true));
  $("dlWatchLoadPersonal").addEventListener("click",()=>loadFromInput(false));
  input.addEventListener("keydown",event=>{ if(event.key==="Enter") $("dlWatchLoad").click(); });
  $("dlWatchBrowse").addEventListener("click",()=>window.open("https://www.youtube.com/","_blank","noopener,noreferrer"));
  $("dlWatchInvite").addEventListener("click",async()=>{
    if(!ownUrl) { setStatus("Load your video first."); return; }
    try { await navigator.clipboard.writeText(ownUrl); setStatus("Your video link was copied."); }
    catch { input.value=ownUrl; input.select(); setStatus("Copy the link from the input."); }
  });
  function toggleChat() {
    const visible=chatPanel.hidden; chatPanel.hidden=!visible;
    $("dlWatchChatToggle").setAttribute("aria-pressed",String(visible));
    $("dlWatchChatToggle").querySelector("b").textContent=visible?"Hide chat overlay":"Show chat overlay";
    $(".dl-watch-chat-launch").textContent=visible?"▤ Hide Watch chat":"▤ Watch chat";
  }
  $("dlWatchChatToggle").addEventListener("click",toggleChat);
  $(".dl-watch-chat-launch").addEventListener("click",toggleChat);
  $("dlWatchTheater").addEventListener("click",()=>{
    const active=overlay.classList.toggle("dl-watch-theater-mode");
    $("dlWatchTheater").textContent=active?"Exit theater mode":"Theater mode";
  });
  $("dlWatchReload").addEventListener("click",async()=>{
    if(!ownVideoId) { setStatus("Load your video first."); return; }
    try {
      await buildOwnPlayer(ownVideoId,true,0);
      ownPlaybackPosition=0; ownPlaybackStartedAt=Date.now(); ownPlaybackAction="play";
      updateOwnControlLabels();
      if(ownShared) await publishOwnState("play");
    } catch(error) {
      console.error("Watch video reload failed:", error);
      setStatus(error?.message || "The video could not be reloaded.");
    }
  });
  $("dlWatchClear").addEventListener("click",async()=>{
    if(ownShared&&user&&voice.roomId) try { await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","videos",user.uid)); } catch(error) { console.error(error); }
    removeOwnTile(); ownControls=null; setStatus("Your video card was removed.");
  });

  window.addEventListener("diamond-voice-state",event=>{ voice=event.detail||{}; attachRoom(); });
  onAuthStateChanged(auth,nextUser=>{ user=nextUser; if(voice.connected) attachRoom(); });
})();