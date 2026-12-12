import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { doc, collection, setDoc, addDoc, deleteDoc, updateDoc, arrayUnion, onSnapshot, query, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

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
          <section class="dl-watch-search dl-watch-source-card" aria-label="YouTube Music search">
            <div class="dl-watch-source-heading"><span class="dl-watch-source-icon">♫</span><div><b>YouTube Music</b><small>Search songs, artists and albums</small></div></div>
            <form class="dl-watch-search-form" id="dlWatchMusicForm">
              <input id="dlWatchMusicInput" type="search" maxlength="160" placeholder="Search YouTube Music…" autocomplete="off" aria-label="Search YouTube Music">
              <button type="submit" id="dlWatchMusicButton">Search</button>
            </form>
            <div class="dl-watch-search-hint" id="dlWatchMusicHint">Your music searches and results stay in this card.</div>
            <div class="dl-watch-search-results" id="dlWatchMusicResults" aria-live="polite"></div>
          </section>
          <section class="dl-watch-search dl-watch-source-card" aria-label="YouTube video search">
            <div class="dl-watch-source-heading"><span class="dl-watch-source-icon">▶</span><div><b>YouTube</b><small>Search videos and creators</small></div></div>
            <form class="dl-watch-search-form" id="dlWatchVideoForm">
              <input id="dlWatchVideoInput" type="search" maxlength="160" placeholder="Search YouTube videos…" autocomplete="off" aria-label="Search YouTube videos">
              <button type="submit" id="dlWatchVideoButton">Search</button>
            </form>
            <div class="dl-watch-search-hint" id="dlWatchVideoHint">Your YouTube searches and results stay in this card.</div>
            <div class="dl-watch-search-results" id="dlWatchVideoResults" aria-live="polite"></div>
          </section>
          <section class="dl-watch-search dl-watch-source-card dl-watch-link-card" aria-label="Shared Video">
            <div class="dl-watch-source-heading"><span class="dl-watch-source-icon">↗</span><div><b>Shared Video</b><small>Its own card, separate from YouTube and YouTube Music</small></div></div>
            <label class="dl-watch-field-label" for="dlWatchUrl">YOUTUBE LINK</label>
            <input class="dl-watch-url" id="dlWatchUrl" type="url" placeholder="Paste a YouTube link…" autocomplete="url">
            <div class="dl-watch-link-actions">
              <button class="dl-watch-load" id="dlWatchLoad" type="button">▶ Load for everyone</button>
              <button class="dl-watch-load dl-watch-load-personal" id="dlWatchLoadPersonal" type="button">◉ Load for me only</button>
            </div>
          </section>
          <section class="dl-watch-queue dl-watch-favorites" aria-label="My saved Watch playlist">
            <div class="dl-watch-queue-heading"><div><b>♡ MY SAVED PLAYLIST</b><small>Private to your account · available in any voice room</small></div><span id="dlWatchFavoriteCount">0</span></div>
            <div id="dlWatchFavoriteItems" class="dl-watch-queue-items"><p class="dl-watch-queue-empty">Your saved songs and videos will appear here.</p></div>
          </section>
          <section class="dl-watch-queue" aria-label="Shared Watch queue">
            <div class="dl-watch-queue-heading"><div><b>♫ ROOM QUEUE</b><small>Two different members can vote to skip a queue pick</small></div><span id="dlWatchQueueCount">0</span></div>
            <div id="dlWatchQueueItems" class="dl-watch-queue-items"><p class="dl-watch-queue-empty">Join a voice room to see its shared queue.</p></div>
          </section>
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
          <p class="dl-watch-note">Shared Video, YouTube Music, and YouTube each have their own independent card. You can run all three at the same time in this voice channel.</p>
        </aside>
      </div>
    </div>`;
  document.body.append(overlay);

  const $ = s => overlay.querySelector(s.startsWith("#") || s.startsWith(".") ? s : "#" + s);
  const close = $(".dl-watch-close"), input = $("dlWatchUrl"), player = $("dlWatchPlayer");
  const status = $("dlWatchStatus"), messages = $("dlWatchChatMessages");
  const watchSearchStyle = document.createElement("style");
  watchSearchStyle.textContent = `
    .dl-watch-search{margin:12px 0 16px;padding:12px;border:1px solid rgba(150,190,255,.2);border-radius:16px;background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(115,160,235,.055));}
    .dl-watch-source-card{margin:12px 0;padding:13px;border-color:rgba(150,190,255,.24);box-shadow:0 8px 24px rgba(12,35,75,.08)}
    .dl-watch-source-heading{display:flex;align-items:center;gap:10px;margin-bottom:11px}
    .dl-watch-source-heading>div{display:grid;gap:3px;min-width:0}
    .dl-watch-source-heading b{font-size:13px;letter-spacing:.02em}
    .dl-watch-source-heading small{font-size:11px;opacity:.68}
    .dl-watch-source-icon{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:11px;background:rgba(115,165,255,.16);border:1px solid rgba(150,190,255,.22);font-size:17px}
    .dl-watch-search-form{display:flex;gap:7px}
    .dl-watch-search-form input{min-width:0;flex:1;border:1px solid rgba(160,195,255,.24);border-radius:10px;padding:11px;background:rgba(5,12,24,.42);color:inherit;font:inherit}
    .dl-watch-search-form button,.dl-watch-result{border:1px solid rgba(160,195,255,.22);border-radius:10px;background:rgba(105,155,245,.15);color:inherit;cursor:pointer}
    .dl-watch-search-form button{padding:0 14px;font:inherit}
    .dl-watch-link-card .dl-watch-field-label{display:block;margin:2px 0 7px;font-size:10px;letter-spacing:.1em;opacity:.7}
    .dl-watch-link-card .dl-watch-url{width:100%;box-sizing:border-box;border:1px solid rgba(160,195,255,.24);border-radius:10px;padding:11px;background:rgba(5,12,24,.42);color:inherit;font:inherit}
    .dl-watch-link-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:9px}
    .dl-watch-link-actions .dl-watch-load{margin:0;min-width:0;padding:10px 8px;font-size:11px}
    @media(max-width:420px){.dl-watch-link-actions{grid-template-columns:1fr}}
    .dl-watch-search-hint{margin:8px 2px;color:rgba(220,232,250,.7);font-size:12px;line-height:1.45}
    .dl-watch-search-results{display:grid;gap:7px;max-height:250px;overflow:auto}
    .dl-watch-result{display:flex;align-items:center;gap:9px;padding:7px;text-align:left;width:100%;background:rgba(255,255,255,.045)}
    .dl-watch-result-row{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:7px;border:1px solid rgba(150,190,255,.16);border-radius:12px;background:rgba(255,255,255,.035)}
    .dl-watch-result-actions{display:flex;gap:6px;flex-wrap:wrap}
    .dl-watch-result-actions button{flex:1 1 110px;min-width:0;border:1px solid rgba(150,190,255,.22);border-radius:9px;padding:8px 9px;background:rgba(105,155,245,.14);color:inherit;font:inherit;font-size:11px;cursor:pointer}
    .dl-watch-result-actions .dl-watch-result-personal{background:rgba(255,255,255,.07)}
    .dl-watch-result-row button:disabled{opacity:.55;cursor:wait}

    .dl-watch-result img{width:66px;height:46px;object-fit:cover;border-radius:7px;background:rgba(255,255,255,.08);flex:none}
    .dl-watch-result-copy{display:grid;gap:3px;min-width:0}
    .dl-watch-result-copy strong{font-size:12px;line-height:1.35;white-space:normal}
    .dl-watch-result-copy small{font-size:11px;opacity:.68}
    .dl-watch-result:disabled{opacity:.55;cursor:wait}
    .dl-watch-queue{margin:12px 0;padding:12px;border:1px solid rgba(150,190,255,.2);border-radius:16px;background:linear-gradient(145deg,rgba(255,255,255,.07),rgba(115,160,235,.05))}
    .dl-watch-queue-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:9px}
    .dl-watch-queue-heading>div{display:grid;gap:3px}.dl-watch-queue-heading b{font-size:12px;letter-spacing:.08em}.dl-watch-queue-heading small,.dl-watch-queue-empty{font-size:11px;opacity:.68}
    .dl-watch-queue-heading>span{border-radius:20px;padding:3px 8px;background:rgba(110,160,255,.18);font-size:11px}
    .dl-watch-queue-items{display:grid;gap:7px;max-height:280px;overflow:auto}
    .dl-watch-queue-row{display:grid;grid-template-columns:48px minmax(0,1fr) auto;align-items:center;gap:8px;padding:7px;border:1px solid rgba(160,195,255,.13);border-radius:11px;background:rgba(255,255,255,.035)}
    .dl-watch-queue-row img{width:48px;height:36px;object-fit:cover;border-radius:6px}.dl-watch-queue-copy{display:grid;gap:3px;min-width:0}.dl-watch-queue-copy b{font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dl-watch-queue-copy small{font-size:10px;opacity:.65}
    .dl-watch-queue-actions{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}.dl-watch-queue-actions button,.dl-watch-result-queue{border:1px solid rgba(150,190,255,.2);border-radius:8px;padding:6px 8px;background:rgba(100,155,255,.13);color:inherit;font:inherit;font-size:10px;cursor:pointer}
    .dl-watch-result-queue{margin-left:auto;flex:none}.dl-watch-queue-empty{margin:4px 2px}
    .dl-watch-queue-actions button:disabled{opacity:.42;cursor:not-allowed;filter:saturate(.5)}
    @media(max-width:900px){.dl-watch-search-results{max-height:210px}.dl-watch-queue-items{max-height:210px}}
    .dl-watch-recommendations{position:absolute;z-index:2147483000;pointer-events:auto;left:8px;bottom:7px;display:grid;gap:7px;max-width:min(320px,90%);min-width:0}
    .dl-watch-more-button{justify-self:start;border:1px solid rgba(150,190,255,.25);border-radius:9px;padding:7px 11px;background:rgba(105,155,245,.16);color:inherit;font:inherit;font-size:11px;cursor:pointer}
    .dl-watch-more-body{position:absolute;left:0;bottom:38px;display:grid;gap:7px;width:min(300px,82vw);max-height:220px;overflow:auto;padding:9px;border:1px solid rgba(150,190,255,.28);border-radius:12px;background:rgba(8,18,38,.96);box-shadow:0 12px 30px rgba(0,0,0,.35);min-width:0}
    .dl-watch-more-form{display:flex;gap:6px}
    .dl-watch-more-form input{min-width:0;flex:1;border:1px solid rgba(160,195,255,.24);border-radius:9px;padding:8px;background:rgba(5,12,24,.42);color:inherit;font:inherit;font-size:12px}
    .dl-watch-more-form button{border:1px solid rgba(150,190,255,.22);border-radius:9px;padding:0 10px;background:rgba(105,155,245,.16);color:inherit;font:inherit;font-size:11px}
    .dl-watch-more-hint{font-size:10px;opacity:.7}
    .dl-watch-more-results{display:grid;gap:5px;max-height:190px;overflow:auto}
    .dl-watch-more-result{display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:6px;border:1px solid rgba(150,190,255,.16);border-radius:9px;background:rgba(255,255,255,.045);color:inherit;text-align:left;cursor:pointer}
    .dl-watch-more-result img{width:58px;height:40px;object-fit:cover;border-radius:6px;flex:none}
    .dl-watch-more-result span{font-size:11px;line-height:1.3}
    .dl-watch-more-result:disabled,.dl-watch-more-form button:disabled{opacity:.55}
    .dl-watch-source-activity{overflow:hidden;min-width:0;border:1px solid rgba(135,180,255,.3);background:linear-gradient(145deg,rgba(255,255,255,.10),rgba(95,145,235,.09));}
    .dl-watch-source-activity .dl-watch-voice-title{display:flex;align-items:center;gap:8px;min-width:0;}
    .dl-watch-source-activity .dl-watch-voice-title strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .dl-watch-source-activity .dl-watch-video-screen{width:100%;height:auto;min-height:0;aspect-ratio:16/9;background:#050b17;border-radius:10px;overflow:hidden;}
    .dl-watch-source-activity iframe{display:block;width:100%;height:100%;min-height:0;border:0;}
  `;
  document.head.append(watchSearchStyle);

  const chatPanel = $("dlWatchChat");
  chatPanel.hidden = true;
  $(".dl-watch-live-chat-control").after(chatPanel);

  // Stop dashboard swipe/navigation handlers from interpreting taps inside Watch as navigation.
  ["pointerdown","pointerup","touchstart","touchend","touchmove","click"].forEach(type =>
    overlay.addEventListener(type, event => event.stopPropagation(), { passive: type.startsWith("touch") })
  );

  let user = null;
  let queueUnsub = null, queueItems = [], favoriteUnsub = null, favoriteItems = [];
  const queueBox = $("dlWatchQueueItems"), queueCount = $("dlWatchQueueCount");
  const favoriteBox = $("dlWatchFavoriteItems"), favoriteCount = $("dlWatchFavoriteCount");
  const skipCleanupInFlight = new Set();
  let voice = { connected:false, roomId:null, selectedChannel:null };
  let voiceStage = window.diamondActiveVoiceStage || document.querySelector(".created-server-voice-stage");
  let ownTile = null, ownPlayer = null, ownVideoId = null, ownShared = false, ownUrl = "";
  let ownPlaybackPosition = 0, ownPlaybackStartedAt = 0, ownPlaybackAction = "pause";
  let ownControls = null;
  let apiReady = !!window.YT?.Player, apiLoading = false, apiPromise = null, remoteVideosUnsub = null, remoteChatUnsub = null;
  let chatRoom = null, queueRoom = null, syncTimer = null, remoteCards = new Map(), remoteVideoData = new Map(), activeVoiceUids = new Set(), attachedRoomId = null, presenceUnsub = null;
  let activityUnsub = null;
  const activityCards = new Map();
  const activityData = new Map();
  const localActivityIds = new Set();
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

  // Keep the normal desktop Watch card compact, but give it the verified
  // 220×460 layout when the laptop voice stage (not the tile itself) expands.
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
  const laptopExpandedWatchTileStyles = {
    "box-sizing": "border-box",
    "aspect-ratio": "auto",
    "display": "flex",
    "flex": "0 0 220px",
    "width": "220px",
    "min-width": "220px",
    "max-width": "220px",
    "height": "460px",
    "min-height": "460px",
    "max-height": "460px",
    "grid-column": "auto",
    "grid-row": "auto",
    "justify-self": "start",
    "align-self": "start"
  };

  function applyResponsiveWatchTileSizing(tile) {
    if (!tile) return;
    const desktop = window.matchMedia("(min-width: 901px)").matches;
    // Detect the expanded stage from the tile's actual ancestor. This is
    // deliberately independent of the stage ID and works for both voice views.
    const expandedStage = tile.closest(".dl-media-stage-expanded");
    const laptopExpandedStage =
      window.matchMedia("(min-width: 901px) and (max-width: 1440px)").matches &&
      !!expandedStage &&
      !expandedStage.classList.contains("created-server-voice-stage-mobile");

    if (laptopExpandedStage) {
      Object.entries(laptopExpandedWatchTileStyles).forEach(([property, value]) =>
        tile.style.setProperty(property, value, "important")
      );
      return;
    }

    Object.keys(laptopExpandedWatchTileStyles).forEach(property =>
      tile.style.removeProperty(property)
    );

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
    document.querySelectorAll(".dl-watch-voice-tile").forEach(applyResponsiveWatchTileSizing);
  }

  window.addEventListener("diamond-media-expanded-change", syncResponsiveWatchTileSizing);
  window.addEventListener("resize", () => {
    syncResponsiveWatchTileSizing();
    syncOwnControlsForViewport();
  }, { passive: true });

  // Run synchronously when the stage class or Watch tile DOM changes. This
  // prevents a later render pass from leaving the old 293px inline height.
  const watchStageObserver = new MutationObserver(syncResponsiveWatchTileSizing);
  watchStageObserver.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class"]
  });
  syncResponsiveWatchTileSizing();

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
      // Native YouTube controls are shown directly in the iframe on every viewport.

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

  function attachInAppRecommendations(card, sourceType, playSelection, destination = "this activity") {
    if (!card?.tile || card.tile.querySelector(".dl-watch-recommendations")) return;
    const panel=document.createElement("section");
    panel.className="dl-watch-recommendations";
    const toggle=document.createElement("button");
    toggle.type="button"; toggle.className="dl-watch-more-button"; toggle.textContent=sourceType==="music"?"♫ More music":"▶ More videos";
    const body=document.createElement("div"); body.className="dl-watch-more-body"; body.hidden=true;
    const form=document.createElement("form"); form.className="dl-watch-more-form";
    const field=document.createElement("input"); field.type="search"; field.maxLength=160; field.placeholder=sourceType==="music"?"Search more music…":"Search more videos…"; field.setAttribute("aria-label",field.placeholder);
    const submit=document.createElement("button"); submit.type="submit"; submit.textContent="Search";
    const hint=document.createElement("small"); hint.className="dl-watch-more-hint"; hint.textContent=destination==="your own Shared Video card"?"Choose a result to play it in your own Shared Video card. The other member’s video will keep playing.":"Search and play another selection here without leaving Diamond Lounge.";
    const results=document.createElement("div"); results.className="dl-watch-more-results";
    form.append(field,submit); body.append(form,hint,results); panel.append(toggle,body);
    const host=card.screen||card.tile; host.style.position="relative"; host.append(panel);
    panel.style.pointerEvents="auto";
    panel.addEventListener("pointerdown",event=>event.stopPropagation());
    panel.addEventListener("click",event=>event.stopPropagation());
    toggle.addEventListener("click",()=>{body.hidden=!body.hidden; if(!body.hidden)field.focus();});
    form.addEventListener("submit",async event=>{
      event.preventDefault(); const term=field.value.trim(); if(!term)return;
      submit.disabled=true; submit.textContent="Searching…"; hint.textContent="Searching inside Diamond Lounge…"; results.replaceChildren();
      try {
        const items=await searchWatchCatalog(term,sourceType==="music"?"music":"video");
        items.slice(0,8).forEach(item=>{
          const pick=document.createElement("button"); pick.type="button"; pick.className="dl-watch-more-result";
          const img=document.createElement("img"); img.loading="lazy"; img.alt=""; img.src=item.thumbnail||"https://i.ytimg.com/vi/"+item.videoId+"/mqdefault.jpg";
          const title=document.createElement("span"); title.textContent=item.title||"Video";
          pick.append(img,title);
          pick.addEventListener("click",async()=>{
            pick.disabled=true; hint.textContent=destination==="your own Shared Video card"?"Loading into your own Shared Video card…":"Loading inside this activity…";
            try {
              const ok=await playSelection(item);
              hint.textContent=ok?(destination==="your own Shared Video card"?"Playing in your own Shared Video card. The other member’s card is unchanged.":"Playing in Diamond Lounge. You stayed in this activity."):"This video could not be loaded here. Try another result.";
            } finally {pick.disabled=false;}
          });
          results.append(pick);
        });
        if(!items.length)hint.textContent="No matching videos found. Try another search.";
      } catch(error) {console.warn("In-app recommendations failed:",error);hint.textContent="Search is temporarily unavailable. Please try again in a moment.";}
      finally {submit.disabled=false;submit.textContent="Search";}
    });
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
    attachInAppRecommendations(ownTile, "video", item=>loadFromInput(ownShared,"https://www.youtube.com/watch?v="+item.videoId));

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
            autoplay: 0,
            controls: 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
            origin: location.origin
          },
          events: {
            onReady: event => {
              event.target.mute();
              if (startAt > 0) event.target.seekTo(Math.floor(startAt), true);
              // Posting/loading a video must never start playback. Only the
              // viewer's native YouTube Play control may start it.
              event.target.pauseVideo();
              [250, 700, 1400].forEach(delay => setTimeout(() => {
                if (ownPlayer === event.target && ownPlaybackAction === "pause") event.target.pauseVideo();
              }, delay));
              const playerFrame=event.target.getIframe?.();
              if(playerFrame) playerFrame.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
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
      [0, 300, 900].forEach(delay => setTimeout(() => {
        if (frame?.isConnected) send("playVideo");
      }, delay));
    } else {
      // YouTube's IFrame API can miss the first command while its player boots.
      // Reassert pause after initialization so remote cards cannot keep playing.
      [0, 250, 700, 1400].forEach(delay => setTimeout(() => {
        if (frame?.isConnected) send("pauseVideo");
      }, delay));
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
      attachInAppRecommendations(entry,"video",item=>loadFromInput(true,"https://www.youtube.com/watch?v="+item.videoId),"your own Shared Video card");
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
    frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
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
      if (remoteCards.get(uid) === entry && entry.data) applyRemoteFrame(frame, entry.data);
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
      else {
        ownPlayer.pauseVideo();
        const currentPlayer = ownPlayer;
        [250, 700, 1400].forEach(delay => setTimeout(() => {
          if (ownPlayer === currentPlayer && ownPlaybackAction === "pause") currentPlayer.pauseVideo();
        }, delay));
      }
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
  // The launcher is an Open action, not a toggle: reopening controls must never dismiss playback.
  function toggle() { show(); }
  close.addEventListener("click",hide);
  // Close Watch when a member taps anywhere outside the Watch panel.
  // Listen on document capture so this still works if other dashboard
  // handlers stop propagation on the overlay or surrounding layout.
  const closeWatchOnOutsideTap = event => {
    if (overlay.hidden) return;
    // The Watch Activities launcher only opens controls; it must not dismiss the
    // activity panel during pointerdown before its click handler runs.
    if (launchButtons.some(button => button === event.target || button.contains(event.target))) return;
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
    for (const [id,data] of activityData) if(data.uid!==user?.uid && activeVoiceUids.has(data.uid)) renderVoiceActivity(id,data);
    for (const entry of activityCards.values()) if(stage && (entry.uid===user?.uid || activeVoiceUids.has(entry.uid))) stage.append(entry.tile);
    requestAnimationFrame(() => requestAnimationFrame(resizePlayers));
  });

  function roomVideos() { return voice.roomId ? collection(db,"voiceRooms",voice.roomId,"watch","state","videos") : null; }
  function chatCollection() { return voice.roomId ? collection(db,"voiceRooms",voice.roomId,"watch","state","messages") : null; }
  function queueCollection() { return voice.roomId ? collection(db,"voiceRooms",voice.roomId,"watch","state","queue") : null; }
  function favoritesCollection() { return user ? collection(db,"users",user.uid,"watchFavorites") : null; }
  async function saveWatchFavorite(item) {
    if(!user) { setStatus("Sign in to save a personal Watch playlist."); return; }
    if(!/^[A-Za-z0-9_-]{11}$/.test(item?.videoId||"")) return;
    try {
      await setDoc(doc(db,"users",user.uid,"watchFavorites",item.videoId),{
        uid:user.uid, videoId:item.videoId, title:String(item.title||"YouTube video").slice(0,160),
        thumbnail:String(item.thumbnail||"").slice(0,500), savedAt:serverTimestamp()
      });
      setStatus("Saved to your private playlist.");
    } catch(error) { console.error("Watch favorite save failed:",error); setStatus("Could not save this video. Check your account permissions."); }
  }
  function renderWatchFavorites() {
    if(!favoriteBox) return;
    favoriteBox.replaceChildren();
    favoriteCount.textContent=String(favoriteItems.length);
    if(!favoriteItems.length) {
      const empty=document.createElement("p"); empty.className="dl-watch-queue-empty";
      empty.textContent=user?"Your saved songs and videos will appear here.":"Sign in to keep a personal playlist.";
      favoriteBox.append(empty); return;
    }
    favoriteItems.forEach(item=>{
      const row=document.createElement("article"); row.className="dl-watch-queue-row";
      const img=document.createElement("img"); img.loading="lazy"; img.alt="";
      img.src=item.thumbnail||("https://i.ytimg.com/vi/"+item.videoId+"/mqdefault.jpg");
      const copy=document.createElement("div"); copy.className="dl-watch-queue-copy";
      const title=document.createElement("b"); title.textContent=item.title||"YouTube video";
      const meta=document.createElement("small"); meta.textContent="Saved to your playlist";
      copy.append(title,meta);
      const actions=document.createElement("div"); actions.className="dl-watch-queue-actions";
      const play=document.createElement("button"); play.type="button"; play.textContent="▶ Play";
      play.addEventListener("click",async()=>{
        const ok=await loadFromInput(true,"https://www.youtube.com/watch?v="+item.videoId);
        if(ok)setStatus("Playing your saved selection in this voice room.");
      });
      const remove=document.createElement("button"); remove.type="button"; remove.textContent="×"; remove.setAttribute("aria-label","Remove from saved playlist");
      remove.addEventListener("click",async()=>{
        try { await deleteDoc(doc(db,"users",user.uid,"watchFavorites",item.videoId)); }
        catch(error) { console.error(error); setStatus("Could not remove this saved video."); }
      });
      actions.append(play,remove); row.append(img,copy,actions); favoriteBox.append(row);
    });
  }
  function attachFavorites() {
    favoriteUnsub?.(); favoriteUnsub=null; favoriteItems=[]; renderWatchFavorites();
    if(!user) return;
    favoriteUnsub=onSnapshot(query(favoritesCollection(),orderBy("savedAt","desc"),limit(50)),snapshot=>{
      favoriteItems=snapshot.docs.map(item=>({id:item.id,...item.data()})); renderWatchFavorites();
    },error=>{console.warn("Watch favorites listener:",error);setStatus("Your saved playlist could not be loaded.");});
  }
  async function addWatchQueueItem(item) {
    if (!voice.connected || !voice.roomId || !user) { setStatus("Join a voice channel before adding to the room queue."); return; }
    try {
      await addDoc(queueCollection(), {
        uid:user.uid, name:user.displayName||user.email||"Member",
        title:String(item.title||"YouTube video").slice(0,160),
        videoId:item.videoId, thumbnail:String(item.thumbnail||"").slice(0,500),
        votes:[user.uid], skipVotes:[], createdAt:serverTimestamp()
      });
      setStatus("Added to the shared room queue.");
    } catch(error) { console.error("Watch queue add failed:",error); setStatus("Could not add that item. Check Watch permissions."); }
  }
  function renderWatchQueue() {
    if (!queueBox) return;
    queueBox.replaceChildren();
    const sorted=[...queueItems].sort((a,b)=>(b.votes?.length||0)-(a.votes?.length||0));
    queueCount.textContent=String(sorted.length);
    if (!sorted.length) {
      const empty=document.createElement("p"); empty.className="dl-watch-queue-empty";
      empty.textContent=voice.connected?"No songs or videos queued yet. Search above and add one.":"Join a voice room to see its shared queue.";
      queueBox.append(empty); return;
    }
    sorted.forEach(item=>{
      const row=document.createElement("article"); row.className="dl-watch-queue-row";
      const img=document.createElement("img"); img.loading="lazy"; img.alt=""; img.src=item.thumbnail||("https://i.ytimg.com/vi/"+item.videoId+"/mqdefault.jpg");
      const copy=document.createElement("div"); copy.className="dl-watch-queue-copy";
      const title=document.createElement("b"); title.textContent=item.title||"YouTube video";
      const skipVotes=item.skipVotes||[];
      const quorum=2;
      const skipped=skipVotes.length>=quorum;
      if(skipped && !skipCleanupInFlight.has(item.id)) {
        skipCleanupInFlight.add(item.id);
        deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","queue",item.id))
          .catch(error=>{
            if(error.code!=="not-found") console.warn("Watch queue skip cleanup:",error);
          })
          .finally(()=>skipCleanupInFlight.delete(item.id));
      }
      const meta=document.createElement("small");
      meta.textContent=skipped?"Skipped by room vote · "+skipVotes.length+" votes":(item.name||"Member")+" · "+(item.votes?.length||0)+" votes";
      copy.append(title,meta);
      const actions=document.createElement("div"); actions.className="dl-watch-queue-actions";
      const vote=document.createElement("button"); vote.type="button"; vote.textContent=(item.votes||[]).includes(user?.uid)?"♥ Voted":"♡ Vote";
      vote.disabled=(item.votes||[]).includes(user?.uid)||skipped;
      vote.addEventListener("click",async()=>{
        if(!user||skipped)return;
        try { await updateDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","queue",item.id),{votes:arrayUnion(user.uid)}); }
        catch(error){console.error(error);setStatus("Your queue vote could not be saved.");}
      });
      const skip=document.createElement("button"); skip.type="button";
      const alreadySkipped=(skipVotes||[]).includes(user?.uid);
      skip.textContent=skipped?"✓ Skipped":alreadySkipped?"♥ Skip voted":"↷ Skip ("+skipVotes.length+"/"+quorum+")";
      skip.disabled=skipped||alreadySkipped||!voice.connected||!activeVoiceUids.has(user?.uid);
      skip.title=skipped?"The room voted to skip this pick":alreadySkipped?"You already voted to skip this pick":"Two different voice-room members must vote to skip";
      skip.addEventListener("click",async()=>{
        if(!user||skipped||alreadySkipped)return;
        try { await updateDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","queue",item.id),{skipVotes:arrayUnion(user.uid)}); }
        catch(error){console.error(error);setStatus("Your skip vote could not be saved.");}
      });
      const play=document.createElement("button"); play.type="button"; play.textContent="▶ Play"; play.disabled=skipped;
      play.addEventListener("click",async()=>{
        if(skipped)return;
        const ok=await loadFromInput(true,"https://www.youtube.com/watch?v="+item.videoId);
        if(ok)setStatus("Playing your queue selection in your Watch lounge.");
      });
      actions.append(vote,skip,play);
      if(item.uid===user?.uid){
        const remove=document.createElement("button"); remove.type="button"; remove.textContent="×";
        remove.setAttribute("aria-label","Remove your queue item");
        remove.addEventListener("click",async()=>{try{await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","queue",item.id));}catch(error){console.error(error);setStatus("Could not remove your queue item.");}});
        actions.append(remove);
      }
      row.append(img,copy,actions); queueBox.append(row);
    });
  }
  function detachRoom() {
    remoteVideosUnsub?.(); remoteChatUnsub?.(); presenceUnsub?.(); queueUnsub?.(); activityUnsub?.();
    remoteVideosUnsub=remoteChatUnsub=presenceUnsub=queueUnsub=activityUnsub=null;
    queueRoom=null; queueItems=[]; renderWatchQueue();
    remoteVideoData.clear(); activeVoiceUids.clear();
    chatRoom=null; messages.replaceChildren(); clearInterval(syncTimer); syncTimer=null;
    for (const entry of remoteCards.values()) { try { entry.player?.destroy(); } catch {} entry.tile.remove(); }
    remoteCards.clear();
    for (const entry of activityCards.values()) entry.tile.remove();
    activityCards.clear();
    activityData.clear();
    localActivityIds.clear();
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
        // Keep YouTube and YouTube Music activity records when voice state briefly
        // disconnects; presence gating hides inactive members without deleting playback.
      }
      setStatus("Connect to a voice channel to use Watch.");
      return;
    }

    if (previousRoomId && previousRoomId !== nextRoomId && user) {
      deleteDoc(doc(db,"voiceRooms",previousRoomId,"watch","state","videos",user.uid))
        .catch(error => console.warn("Could not remove Watch video after changing voice rooms:",error));
      // Do not delete activity records on room transitions. Voice state can emit a
      // brief disconnected state during navigation/reconnect; deleting here caused
      // YouTube cards to vanish and forced members to deploy them repeatedly.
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
      renderWatchQueue();
      for(const [uid,entry] of remoteCards) if(!fresh.has(uid) || uid===user?.uid) {
        try { entry.player?.destroy(); } catch {}
        entry.tile.remove(); remoteCards.delete(uid);
      }
      for(const [uid,data] of remoteVideoData) {
        if(fresh.has(uid) && uid!==user?.uid && data.videoId) void buildRemotePlayer(uid,data);
      }
      for(const [id,data] of activityData) if(data.uid!==user?.uid && fresh.has(data.uid)) renderVoiceActivity(id,data);
    },error=>console.warn("Watch voice roster:",error));
    activityUnsub=onSnapshot(collection(db,"voiceRooms",nextRoomId,"watch","state","activities"),snapshot=>{
      const live = new Set();
      snapshot.forEach(item=>{
        const data=item.data();
        if (!data.uid || !["music","video"].includes(data.sourceType) || !data.videoId) return;
        live.add(item.id);
        activityData.set(item.id,data);
        if (data.uid === user.uid || activeVoiceUids.has(data.uid)) renderVoiceActivity(item.id,data);
      });
      for (const [id,entry] of activityCards) if ((!live.has(id) && !localActivityIds.has(id)) || (entry.uid !== user.uid && !activeVoiceUids.has(entry.uid))) { entry.tile.remove(); activityCards.delete(id); }
      for (const id of activityData.keys()) if (!live.has(id)) activityData.delete(id);
    },error=>{ console.error("Watch activity listener:",error); setStatus("Could not load YouTube activities. Check voice activity permissions."); });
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
    queueRoom=queueCollection();
    queueUnsub=onSnapshot(query(queueRoom,orderBy("createdAt","asc"),limit(40)),snapshot=>{
      queueItems=snapshot.docs.map(item=>({id:item.id,...item.data()})); renderWatchQueue();
    },error=>{console.warn("Watch queue listener:",error);setStatus("Could not load the shared Watch queue.");});
    setStatus("Connected to "+(voice.selectedChannel||"voice")+" — Watch is ready.");
    clearInterval(syncTimer);
    syncTimer=setInterval(()=>{
      if (ownShared && ownVideoId && ownPlaybackAction === "play") void publishOwnState("play");
    },5000);
  }
  function renderVoiceActivity(id,data) {
    if (!activeVoiceUids.has(data.uid) && data.uid !== user?.uid) return;
    const stage=currentStage(); if (!stage) return;
    let entry=activityCards.get(id);
    const label=data.sourceType === "music" ? "YouTube Music" : "YouTube";
    if (!entry) {
      const card=makeTile(data.name || "Member",false);
      card.tile.classList.add("dl-watch-source-activity","dl-watch-source-"+data.sourceType);
      card.tile.dataset.dlWatchUid=data.uid; card.tile.dataset.dlWatchActivity=data.sourceType;
      card.title.textContent=label+" · "+(data.title || "Now playing");
      card.tile.querySelector(".dl-watch-voice-title small").textContent=data.localOnly?"Only visible to you":"Shared with voice channel";
      card.screen.style.position="relative"; card.screen.style.aspectRatio="16 / 9";
      const frame=document.createElement("iframe"); frame.className="dl-watch-video-host";
      frame.title=label+" shared by "+(data.name || "member"); frame.loading="lazy";
      frame.allow="autoplay; encrypted-media; picture-in-picture; fullscreen"; frame.allowFullscreen=true;
      frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
      frame.referrerPolicy="strict-origin-when-cross-origin";
      const embed=new URL("https://www.youtube.com/embed/"+encodeURIComponent(data.videoId));
      // On mobile, joining/reconnecting must not auto-start another member's
      // previously published YouTube activity. The member who started their own
      // activity keeps normal playback; desktop behavior remains unchanged.
      const shouldAutoplay = data.uid === user?.uid || !isMobileWatchLayout();
      embed.searchParams.set("autoplay",shouldAutoplay ? "1" : "0"); embed.searchParams.set("mute","1"); embed.searchParams.set("controls","1");
      embed.searchParams.set("rel","0"); embed.searchParams.set("playsinline","1"); embed.searchParams.set("enablejsapi","1"); embed.searchParams.set("origin",location.origin);
      frame.src=embed.toString(); card.screen.append(frame);
      entry={...card,uid:data.uid,sourceType:data.sourceType,videoId:data.videoId};
      attachInAppRecommendations(entry,data.sourceType,item=>loadCatalogActivity(data.sourceType,item));
      stage.append(card.tile); applyResponsiveWatchTileSizing(card.tile); activityCards.set(id,entry);
    } else {
      entry.title.textContent=label+" · "+(data.title || "Now playing");
      if (entry.videoId !== data.videoId) {
        entry.videoId=data.videoId;
        const frame=entry.screen.querySelector("iframe");
        if(frame){const url=new URL("https://www.youtube.com/embed/"+encodeURIComponent(data.videoId));const shouldAutoplay=data.uid===user?.uid||!isMobileWatchLayout();url.searchParams.set("autoplay",shouldAutoplay?"1":"0");url.searchParams.set("mute","1");url.searchParams.set("controls","1");url.searchParams.set("playsinline","1");url.searchParams.set("enablejsapi","1");url.searchParams.set("origin",location.origin);frame.src=url.toString();}
      }
      if(entry.tile.parentElement!==stage) stage.append(entry.tile);
    }
  }
  async function loadCatalogActivity(sourceType,item,shared=true) {
    if(!voice.connected||!voice.roomId||!user){setStatus("Join a voice channel first to start this activity.");return false;}
    if(!["music","video"].includes(sourceType)||!/^[A-Za-z0-9_-]{11}$/.test(item?.videoId||""))return false;
    const sharedId=user.uid+"_"+sourceType;
    const localId=user.uid+"_local_"+sourceType;
    const data={uid:user.uid,name:user.displayName||user.email||"Member",sourceType,videoId:item.videoId,title:String(item.title||"Now playing").slice(0,160),action:"play",updatedAt:Date.now(),localOnly:!shared};
    try {
      if(shared){
        localActivityIds.delete(localId);
        const localEntry=activityCards.get(localId);
        if(localEntry){localEntry.tile.remove();activityCards.delete(localId);}
        await setDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","activities",sharedId),data);
        renderVoiceActivity(sharedId,data);
        setStatus((sourceType==="music"?"YouTube Music":"YouTube")+" is playing for everyone in its own card. Your other activity cards stay active.");
      } else {
        localActivityIds.add(localId);
        await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","activities",sharedId)).catch(error=>{
          if(error?.code!=="not-found") throw error;
        });
        const sharedEntry=activityCards.get(sharedId);
        if(sharedEntry){sharedEntry.tile.remove();activityCards.delete(sharedId);}
        renderVoiceActivity(localId,data);
        setStatus((sourceType==="music"?"YouTube Music":"YouTube")+" is playing only for you. Other members will not see this card.");
      }
      return true;
    } catch(error){console.error("Watch activity load failed:",error);setStatus("This activity could not be loaded. Check Firestore voice activity permissions.");return false;}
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

  // Public Invidious instances replace the retired/unreliable Piped endpoints.
  // Each endpoint is tried independently because community instances can rate-limit or go offline.
  const searchInstances = [
    "https://inv.nadeko.net",
    "https://invidious.nerdvpn.de",
    "https://yt.chocolatemoo53.com",
    "https://invidious.tiekoetter.com"
  ];
  function renderWatchSearchResults(items, searchResults, searchHint, sourceType) {
    searchResults.replaceChildren();
    if (!items.length) {
      searchHint.textContent = "No results found. Try a different title or artist.";
      return;
    }
    items.slice(0, 12).forEach(item => {
      if (!/^[A-Za-z0-9_-]{11}$/.test(item.videoId || "")) return;
      const row=document.createElement("div"); row.className="dl-watch-result-row";
      const pick=document.createElement("button"); pick.type="button"; pick.className="dl-watch-result";
      const image=document.createElement("img"); image.loading="lazy"; image.alt="";
      image.src=item.thumbnail||"https://i.ytimg.com/vi/"+item.videoId+"/mqdefault.jpg";
      const copy=document.createElement("span"); copy.className="dl-watch-result-copy";
      const title=document.createElement("strong"); title.textContent=item.title||"YouTube video";
      const meta=document.createElement("small");
      meta.textContent=[item.uploaderName||item.uploader||(sourceType==="music"?"YouTube Music":"YouTube"),item.duration?String(item.duration):""].filter(Boolean).join(" · ");
      copy.append(title,meta); pick.append(image,copy);
      const actions=document.createElement("div"); actions.className="dl-watch-result-actions";
      const personal=document.createElement("button"); personal.type="button"; personal.className="dl-watch-result-personal"; personal.textContent="◉ Load for me";
      const everyone=document.createElement("button"); everyone.type="button"; everyone.textContent="▶ Load for everyone";
      const queue=document.createElement("button"); queue.type="button"; queue.textContent="+ Queue";
      const save=document.createElement("button"); save.type="button"; save.textContent="♡ Save";
      const setBusy=busy=>[pick,personal,everyone,queue,save].forEach(control=>control.disabled=busy);
      const load=async shared=>{
        if(!voice.connected||!voice.roomId||!user){setStatus("Join a voice channel first to play Watch activities.");searchHint.textContent="Join a voice channel first.";return;}
        setBusy(true); searchHint.textContent="Loading "+(item.title||"your selection")+"…";
        try{
          const loaded=await loadCatalogActivity(sourceType,item,shared);
          searchHint.textContent=loaded?(shared?"Playing for everyone in this voice room.":"Playing only for you. Other members will not see this card."):(status.textContent||"This selection could not be played.");
        }finally{setBusy(false);}
      };
      personal.addEventListener("click",()=>void load(false));
      everyone.addEventListener("click",()=>void load(true));
      pick.addEventListener("click",()=>void load(true));
      queue.addEventListener("click",()=>void addWatchQueueItem(item));
      save.addEventListener("click",()=>void saveWatchFavorite(item));
      actions.append(personal,everyone,queue,save); row.append(pick,actions); searchResults.append(row);
    });
  }
  async function searchWatchCatalog(term, sourceType) {
    const queryText = new URLSearchParams({ q: term, type: "video" }).toString();
    let lastError = null;
    for (const base of searchInstances) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(base + "/api/v1/search?" + queryText, {
          signal: controller.signal,
          mode: "cors",
          headers: { "Accept": "application/json" }
        });
        if (!response.ok) throw new Error("YouTube catalog returned HTTP " + response.status);
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("The catalog returned an unexpected response.");
        const items = data
          .filter(item => item && item.type === "video" && item.videoId)
          .map(item => {
            const thumbnails = Array.isArray(item.videoThumbnails) ? item.videoThumbnails : [];
            const thumbnail = thumbnails.find(image => image.quality === "medium")
              || thumbnails.find(image => image.quality === "high")
              || thumbnails[0];
            const seconds = Number(item.lengthSeconds || 0);
            const duration = seconds > 0
              ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
              : "";
            return {
              videoId: item.videoId,
              title: item.title || (sourceType === "music" ? "YouTube Music result" : "YouTube video"),
              uploader: item.author || "",
              uploaderName: item.author || (sourceType === "music" ? "YouTube Music" : "YouTube"),
              duration,
              thumbnail: thumbnail?.url || "https://i.ytimg.com/vi/" + item.videoId + "/mqdefault.jpg"
            };
          });
        if (items.length) return items.slice(0, 20);
        lastError = new Error("No matching videos were returned by this catalog.");
      } catch (error) {
        lastError = error;
        console.warn("Watch catalog endpoint failed:", base, error?.message || error);
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError || new Error("All public YouTube search catalogs are unavailable.");
  }
  function connectCatalogSearch({formId,inputId,buttonId,hintId,resultsId,sourceType}) {
    const form=$(formId), field=$(inputId), button=$(buttonId), hint=$(hintId), results=$(resultsId);
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      const term=field.value.trim();
      if(!term){field.focus();return;}
      button.disabled=true;button.textContent="Searching…";results.replaceChildren();
      hint.textContent="Searching "+(sourceType==="music"?"YouTube Music":"YouTube")+"…";
      try {
        const items=await searchWatchCatalog(term,sourceType);
        renderWatchSearchResults(items,results,hint,sourceType);
        if(items.length)hint.textContent="Choose a result to play it in your voice room.";
      } catch(error) {
        console.warn(sourceType+" search failed:",error);
        hint.textContent="In-app search is temporarily unavailable. Please try again shortly; Diamond Lounge will keep you on this page.";
      } finally {button.disabled=false;button.textContent="Search";}
    });
  }
  connectCatalogSearch({formId:"dlWatchMusicForm",inputId:"dlWatchMusicInput",buttonId:"dlWatchMusicButton",hintId:"dlWatchMusicHint",resultsId:"dlWatchMusicResults",sourceType:"music"});
  connectCatalogSearch({formId:"dlWatchVideoForm",inputId:"dlWatchVideoInput",buttonId:"dlWatchVideoButton",hintId:"dlWatchVideoHint",resultsId:"dlWatchVideoResults",sourceType:"video"});

  async function clearOwnYouTubeActivity() {
    if (!user || !voice.roomId) return;
    const sharedId = user.uid + "_video";
    // A pasted Shared Video link replaces this member's previous YouTube activity.
    // Keep YouTube Music and other members' cards independent.
    for (const id of [sharedId, user.uid + "_local_video"]) {
      const entry = activityCards.get(id);
      if (entry) {
        entry.tile.remove();
        activityCards.delete(id);
      }
      activityData.delete(id);
      localActivityIds.delete(id);
    }
    await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","activities",sharedId))
      .catch(error => {
        if (error?.code !== "not-found") throw error;
      });
  }

  async function loadFromInput(shared, sourceValue = input.value) {
    const id=parseVideo(String(sourceValue || "").trim());
    if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id)) { input.setCustomValidity("Please enter a valid YouTube video link."); input.reportValidity(); return; }
    input.setCustomValidity("");
    if(!voice.connected||!voice.roomId||!user) { setStatus("Join a voice channel first."); return; }
    ownVideoId=id; ownUrl="https://www.youtube.com/watch?v="+id; ownShared=shared;
    ownPlaybackPosition=0; ownPlaybackStartedAt=0; ownPlaybackAction="pause";
    if(!ownTile) mountOwnTile();
    ownTile.title.textContent="Your Watch";
    syncOwnControlsForViewport();
    ownTile.tile.querySelector("small").textContent=shared?"Shared with voice channel":"Only visible to you";
    mountOwnTile();
    const loadButtons = [$("dlWatchLoad"), $("dlWatchLoadPersonal")];
    loadButtons.forEach(button => { button.disabled = true; button.setAttribute("aria-busy", "true"); });
    try {
      await buildOwnPlayer(id,false,0);
      // Replace this member's previous YouTube activity card instead of stacking
      // it beside the newly pasted Shared Video. YouTube Music is unaffected.
      await clearOwnYouTubeActivity();
      if(shared) {
        const published = await publishOwnState("pause");
        if (published) setStatus("Your video is ready and shared with everyone. Press Play when you want to start.");
      } else {
        // Personal playback never creates a shared video document.
        try {
          await deleteDoc(doc(db,"voiceRooms",voice.roomId,"watch","state","videos",user.uid));
        } catch(error) {
          console.warn("Could not clear previous shared video:",error);
          setStatus("Your personal video is playing, but an older shared card could not be removed.");
          return;
        }
        setStatus("Your personal video is ready. Press Play when you want to start.");
      }
      updateOwnControlLabels();
      return true;
    } catch(error) {
      console.error("Watch video load failed:", error);
      setStatus(error?.message || "The video could not be loaded. Please try another YouTube link.");
      return false;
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

  renderWatchQueue();
  renderWatchFavorites();
  window.addEventListener("diamond-voice-state",event=>{ voice=event.detail||{}; attachRoom(); });
  onAuthStateChanged(auth,nextUser=>{ user=nextUser; attachFavorites(); if(voice.connected) attachRoom(); });
})();