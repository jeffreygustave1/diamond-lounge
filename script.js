import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";

import {
    addDoc,
    arrayUnion,
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    limit,
    limitToLast,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    runTransaction,
    updateDoc,
    where
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

// ==================================================
// DIAMOND LOUNGE — MAIN ELEMENTS
// ==================================================

const messagesElement = document.getElementById("messages");
const input = document.getElementById("messageInput");
const messageForm = document.getElementById("messageForm");
const sendButton = document.getElementById("sendMessageButton");
const activeChannelName = document.getElementById("activeChannelName");
const activeChannelDescription = document.getElementById("activeChannelDescription");
const textChannelButtons = [...document.querySelectorAll(".text-channel")];

const dashboard = document.querySelector(".dashboard");

const dmHomeButton = document.getElementById("dmHomeButton");
const mainServerButton = document.getElementById("mainServerButton");
const logoutButton = document.getElementById("logoutButton");
const loungeSidebar = document.getElementById("loungeSidebar");
const dmSidebar = document.getElementById("dmSidebar");
const emptyView = document.getElementById("emptyView");
const serverView = document.getElementById("serverView");
const serverViewName = document.getElementById("serverViewName");
const serverViewVisibility = document.getElementById("serverViewVisibility");
const serverWelcomeName = document.getElementById("serverWelcomeName");
const loungeView = document.getElementById("loungeView");
const dmHomeView = document.getElementById("dmHomeView");
const dmConversationView = document.getElementById("dmConversationView");

// Keep private conversations inside the main chat column, not as a BODY sibling.
const dmMainChatArea = document.querySelector(".chat-area");
if (dmConversationView && dmMainChatArea && dmConversationView.parentElement !== dmMainChatArea) {
    dmMainChatArea.appendChild(dmConversationView);
}
const communitySidebar = document.getElementById("communitySidebar");

const memberSearch = document.getElementById("memberSearch");
const dmMemberList = document.getElementById("dmMemberList");
const dmMemberSuggestions = document.getElementById("dmMemberSuggestions");
let dmSuggestionActiveIndex = -1;
const dmContactName = document.getElementById("dmContactName");
const dmMessages = document.getElementById("dmMessages");
const dmMessageForm = document.getElementById("dmMessageForm");
const dmMessageInput = document.getElementById("dmMessageInput");
const dmSendButton = document.getElementById("dmSendButton");
const dmStatus = document.getElementById("dmStatus");

const discoverServersButton = document.getElementById("discoverServersButton");
const createServerButton = document.getElementById("createServerButton");
const serverModal = document.getElementById("serverModal");
const closeServerModalButton = document.getElementById("closeServerModal");
const cancelServerCreation = document.getElementById("cancelServerCreation");
const createServerForm = document.getElementById("createServerForm");
const createdServers = document.getElementById("createdServers");
const serverNameInput = document.getElementById("serverName");
const serverVisibilityInput = document.getElementById("serverVisibility");
const serverCreateStatus = document.getElementById("serverCreateStatus");

// Profile elements
const profileName = document.getElementById("profileName");
const currentUserElement = document.getElementById("currentUser");
const profileButton = document.getElementById("profileButton");
const profileModal = document.getElementById("profileModal");
const closeProfileModalButton = document.getElementById("closeProfileModal");
const cancelProfileEdit = document.getElementById("cancelProfileEdit");
const profileForm = document.getElementById("profileForm");
const profileDisplayName = document.getElementById("profileDisplayName");
const profileBadgesInput = document.getElementById("profileBadgesInput");
const toggleVoiceTagsEditor = document.getElementById("toggleVoiceTagsEditor");
toggleVoiceTagsEditor?.addEventListener("click", () => {
    if (!profileBadgesInput) return;
    const opening = profileBadgesInput.hidden;
    profileBadgesInput.hidden = !opening;
    toggleVoiceTagsEditor.setAttribute("aria-expanded", String(opening));
    const marker = toggleVoiceTagsEditor.querySelector("span");
    if (marker) marker.textContent = opening ? "－" : "＋";
    if (opening) profileBadgesInput.focus();
});
const profileStatus = document.getElementById("profileStatus");
const profilePreviewImage = document.getElementById("profilePreviewImage");
const myProfilePicture = document.getElementById("myProfilePicture");
const profileUploadInput = document.getElementById("profileUploadInput");
const profileCrop = document.getElementById("profileCrop");
const cropImage = document.getElementById("cropImage");
const cropZoom = document.getElementById("cropZoom");
const profileChoiceButtons = [...document.querySelectorAll(".profile-choice")];

const BRAND_DIAMOND_OPTIONS = ["gold", "silver", "pink"];
function applyBrandDiamond(key, announce = false) {
    const selected = BRAND_DIAMOND_OPTIONS.includes(key) ? key : "gold";
    try { localStorage.setItem("diamond-lounge-brand-diamond", selected); } catch {}
    // This preference affects ONLY the installable home-screen app icon.
    // Never replace or recolor any diamond/logo inside the website itself.
    const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
    if (appleIcon) appleIcon.href = selected === "gold" ? "/diamond-home-icon.svg?v=2" : `/diamond-app-icon-${selected}.png?v=1`;
    const manifest = document.querySelector('link[rel="manifest"]');
    if (manifest) manifest.href = selected === "gold" ? "/site.webmanifest?v=4" : `/site.webmanifest-${selected}.json?v=1`;
    document.querySelectorAll(".dl-brand-diamond-choice").forEach(button => {
        const active = button.dataset.brandDiamond === selected;
        button.classList.toggle("selected", active);
        button.setAttribute("aria-pressed", String(active));
    });
    const status = document.getElementById("dlBrandDiamondStatus");
    if (status && announce) status.textContent = `${selected === "gold" ? "Gold Brilliant" : selected === "silver" ? "Silver Princess" : "Pink Heart"} selected for your home-screen app icon. Your website appearance is unchanged. Remove and re-add the home-screen shortcut to refresh its icon.`;
}
document.querySelectorAll(".dl-brand-diamond-choice").forEach(button => {
    button.addEventListener("click", () => applyBrandDiamond(button.dataset.brandDiamond, true));
});
applyBrandDiamond((() => { try { return localStorage.getItem("diamond-lounge-brand-diamond"); } catch { return "gold"; } })());

// Prevent decorative workspace gems from intercepting clicks.
document.querySelectorAll(".workspace-gem").forEach((gem) => {
    gem.style.setProperty("pointer-events", "none", "important");
});

// ==================================================
// APPLICATION STATE
// ==================================================

const channelDescriptions = {
    general: "A little space to share what matters.",
    announcements: "Important Diamond Lounge news and updates.",
    streaming: "Share streams, clips, schedules, and creator updates."
};

let currentUser = null;
let currentUserHistoryStartMs = 0;
const isGuestAccount = () => Boolean(currentUser?.isAnonymous);
function syncGuestMessageAccess() {
    const guest = isGuestAccount();
    if (input) {
        input.disabled = guest;
        input.placeholder = guest ? "Create an account to send messages..." : "Write something to the lounge…";
    }
    if (sendButton) sendButton.disabled = guest;
    // Guests may join voice, but server creation is reserved for member accounts.
    if (createServerButton) createServerButton.hidden = guest;
    if (guest && serverModal && !serverModal.hidden) closeServerModal();
    if (dmMessageInput) {
        dmMessageInput.disabled = guest;
        dmMessageInput.placeholder = guest ? "Create an account to send private messages..." : "Message privately...";
    }
    if (dmSendButton) dmSendButton.disabled = guest;
    if (createdServerMessageInput) {
        createdServerMessageInput.disabled = guest;
        createdServerMessageInput.placeholder = guest ? "Create an account to send messages..." : "Message this channel...";
    }
    if (createdServerSendButton) createdServerSendButton.disabled = guest;
    if (guest) {
        if (dmStatus) dmStatus.textContent = "Create an account to send private messages.";
        if (createdServerMessageStatus) createdServerMessageStatus.textContent = "Create an account to send messages in server channels.";
    }
}
let activeTextChannel = null;
let activeCreatedServerId = null;
let activeCreatedServerRecord = null;
let activeCreatedServerOwnerUid = null;
let currentServerCanManageChannels = false;

let stopMessagesListener = null;
let stopMembersListener = null;
let stopDirectMessagesListener = null;
// ==================================================
// CREATED SERVER CHANNEL STATE
// ==================================================

let stopServerChannelsListener = null;
let stopJoinRequestsListener = null;
let stopVoiceInviteListener = null;
let pendingVoiceInvites = [];
let pendingServerJoinRequests = [];
let stopCreatedServerMessagesListener = null;

let activeCreatedServerChannelId = null;
let activeCreatedServerChannelType = "text";
let createdServerChannels = [];
let createdServerVoicePresenceStop = null;
let createdServerSidebarVoiceStops = new Map();
let pendingInviteServer = null;
let pendingInviteChannelId = null;
let pendingInviteChannelName = null;
let pendingInviteChannelType = null;
let pendingDefaultVoiceInvite = null;
let activeCreatedServerVoiceChannel = null;
let lastCreatedServerTextChannel = null;
let primaryVoiceChannelName = null;
let primaryVoiceRoomId = null;
let primaryVoicePresenceStop = null;
let voiceReturnTarget = null;
let pendingVoiceReturnTarget = null;
let voiceMediaParkingLot = null;
let parkedCreatedServerVoiceCall = null;

function getVoiceMediaParkingLot() {
    if (voiceMediaParkingLot?.isConnected) return voiceMediaParkingLot;
    voiceMediaParkingLot = document.getElementById("diamondVoiceMediaParking");
    if (!voiceMediaParkingLot) {
        voiceMediaParkingLot = document.createElement("div");
        voiceMediaParkingLot.id = "diamondVoiceMediaParking";
        voiceMediaParkingLot.style.cssText = "position:fixed!important;left:-12000px!important;top:0!important;width:1280px!important;height:720px!important;opacity:.001!important;pointer-events:none!important;z-index:-1!important;overflow:visible!important;";
        document.body.append(voiceMediaParkingLot);
    }
    return voiceMediaParkingLot;
}

function parkVoiceMediaNode(node) {
    if (!node) return;
    const lot = getVoiceMediaParkingLot();
    node.dataset.dlVoiceMediaParked = "true";
    node.style.setProperty("width", "1280px", "important");
    node.style.setProperty("height", "720px", "important");
    node.style.setProperty("min-width", "1280px", "important");
    node.style.setProperty("min-height", "720px", "important");
    lot.append(node);
}

function restoreVoiceMediaNode(node, parent) {
    if (!node || !parent) return;
    parent.append(node);
    delete node.dataset.dlVoiceMediaParked;
    ["width", "height", "min-width", "min-height"].forEach(property => node.style.removeProperty(property));
}

function parkCreatedServerVoiceCall() {
    const state = window.diamondVoiceControls?.getState?.() || {};
    if (!state.connected || voiceReturnTarget?.type !== "created") return;
    const call = createdServerMessages?.querySelector(".created-server-voice-call");
    if (!call) return;
    parkedCreatedServerVoiceCall = call;
    parkVoiceMediaNode(call);
}
let createdServerRemoteMediaLayer = null;
let remoteVideoGridHomeParent = null;
let remoteScreenStageHomeParent = null;


const createdServerTextChannels = document.getElementById("createdServerTextChannels");
// Text and voice channels share one category-aware Discord-style channel tree.
const createdServerVoiceChannels = createdServerTextChannels;
const addServerChannelButton = document.getElementById("addServerChannelButton");
const createdServerActiveChannel = document.getElementById("createdServerActiveChannel");
const createdServerChannelSymbol = document.getElementById("createdServerChannelSymbol");
const createdServerMessages = document.getElementById("createdServerMessages");
const createdServerMessageForm = document.getElementById("createdServerMessageForm");
const createdServerMessageInput = document.getElementById("createdServerMessageInput");
const createdServerSendButton = document.getElementById("createdServerSendButton");
const createdServerMessageStatus = document.getElementById("createdServerMessageStatus");

let members = [];
let dmFriendUids = new Set();
let dmIncomingFriendRequests = [];
let dmIncomingDmRequests = [];
let dmGlobalFriendRequests = [];
let dmInboxFriendRequests = [];
let dmOutgoingFriendUids = new Set();

function syncDmIncomingFriendRequests() {
    const merged = new Map();
    [...dmGlobalFriendRequests, ...dmInboxFriendRequests].forEach(request => {
        if (!request?.senderUid || !request?.recipientUid) return;
        // The legacy shared document uses a pair ID, while the recipient inbox
        // document uses senderUid. Deduplicate by the actual member pair so the
        // same request never renders twice or inflates the Contacts badge.
        const id = getConversationId(request.senderUid, request.recipientUid);
        merged.set(id, { ...request, id });
    });
    dmIncomingFriendRequests = [...merged.values()];
    dmIncomingFriendRequests.forEach(request => {
        dmPinnedContactUids.add(request.senderUid);
        persistDmPinnedContacts();
        pinDmContact(request.senderUid);
    });
}
let dmPinnedContactUids = new Set();
const dmContactProfileFetches = new Set();

function persistDmPinnedContacts() {
    if (!currentUser?.uid) return;
    try {
        localStorage.setItem(`diamond-dm-pinned:${currentUser.uid}`, JSON.stringify([...dmPinnedContactUids]));
    } catch (error) { console.warn("Could not persist DM contacts:", error); }
}

function pinDmContact(uid) {
    if (!uid || !currentUser?.uid || uid === currentUser.uid) return;
    dmPinnedContactUids.add(uid);
    persistDmPinnedContacts();
    // Store the contact on the account, not only in this browser's localStorage.
    // This makes pending requests and explicitly opened DMs survive refreshes/devices.
    setDoc(doc(db, "dmContacts", currentUser.uid, "members", uid), {
        ownerUid: currentUser.uid,
        memberUid: uid,
        updatedAt: serverTimestamp()
    }, { merge: true }).catch(error => {
        console.error("Could not sync DM contact to account:", uid, error);
        if (dmStatus) {
            dmStatus.textContent = "Contact sync failed (" + (error.code || error.message || "unknown error") + ").";
            dmStatus.classList.add("error");
        }
    });
}

function unpinDmContact(uid) {
    if (!uid || !currentUser?.uid) return;
    dmPinnedContactUids.delete(uid);
    persistDmPinnedContacts();
    deleteDoc(doc(db, "dmContacts", currentUser.uid, "members", uid)).catch(error => {
        console.warn("Could not remove synced DM contact:", uid, error);
    });
}
let dmConversationUids = new Set();
let dmConversationMessageUids = new Set();
let dmConversationDirectoryVersion = 0;
let dmSendInFlight = false;
let dmHiddenUids = new Set();
let dmBlockedUids = new Set();
let selectedMember = null;
let currentConversationId = null;
let serverContextMenu = null;
let serverLongPressTimer = null;
let suppressServerClick = false;

let currentAvatar = "diamond";
let selectedAvatar = "diamond";
let uploadedPicture = "";
let selectedUploadedPicture = "";
const DIAMOND_LOUNGE_OWNER_UID = "NlOxj6tdInP9SMKcYIUtz1MeZ2z2";
const DIAMOND_LOUNGE_OWNER_EMAIL = "jeffreygustave1@gmail.com";
function isDiamondLoungeOwner() {
    const user = auth.currentUser || currentUser;
    return Boolean(user && user.uid === DIAMOND_LOUNGE_OWNER_UID &&
        String(user.email || "").toLowerCase() === DIAMOND_LOUNGE_OWNER_EMAIL &&
        user.emailVerified === true && Array.isArray(user.providerData) &&
        user.providerData.some(provider => provider.providerId === "google.com"));
}
let customizationCollectionEntitled = false;
let premiumCategoryEntitlements = {};
let aiVoiceEntitlements = { feminine:false, masculine:false };
const PREMIUM_CATEGORY_FIELDS = { aura:"profileAuras", frame:"avatarFrames", nameplate:"nameplateStyles", badges:"profileBadges", backdrop:"profileBackdrops", voiceTheme:"profileBackdrops" };
function hasCustomizationCollectionAccess() {
    return isDiamondLoungeOwner() || customizationCollectionEntitled;
}
function hasPremiumCategoryAccess(category) {
    return isDiamondLoungeOwner() || customizationCollectionEntitled || premiumCategoryEntitlements[PREMIUM_CATEGORY_FIELDS[category]] === true;
}
function premiumCategorySku(category) {
    return ({ aura:"profile-auras", frame:"avatar-frames", nameplate:"nameplate-styles", badges:"profile-badges", backdrop:"profile-backdrops", voiceTheme:"profile-backdrops" })[category];
}

// Each cosmetic category has its own entitlement; the complete collection unlocks all categories.
const PROFILE_COSMETIC_CATALOG = {
    aura: [
        { id: "none", label: "Natural", swatch: "linear-gradient(135deg,#34363d,#17191e)" },
        { id: "moonlight", label: "Moonlight", swatch: "linear-gradient(135deg,#d5e5ff,#667ca8)" },
        { id: "starlight", label: "Starlight", swatch: "linear-gradient(135deg,#fff0b9,#d69d48)" },
        { id: "aurora", label: "Aurora", swatch: "linear-gradient(135deg,#6df4d2,#687ce7)" },
        { id: "nebula", label: "Nebula", swatch: "linear-gradient(135deg,#d48bff,#5268d8)" },
        { id: "ember", label: "Ember", swatch: "linear-gradient(135deg,#ffbf74,#d44c4c)" },
        { id: "frost", label: "Frost", swatch: "linear-gradient(135deg,#e2fbff,#78c9e7)" },
        { id: "rose", label: "Rose", swatch: "linear-gradient(135deg,#ffd1df,#b85f90)" }
    ],
    frame: [
        { id: "none", label: "No frame", swatch: "linear-gradient(135deg,#34363d,#17191e)" },
        { id: "silver", label: "Silver", swatch: "linear-gradient(135deg,#f0f4fa,#8e9aa9)" },
        { id: "gold", label: "Gold", swatch: "linear-gradient(135deg,#ffe6a0,#a87932)" },
        { id: "diamond", label: "Diamond", swatch: "linear-gradient(135deg,#e8ffff,#68cbd8)" },
        { id: "aurora", label: "Aurora", swatch: "linear-gradient(135deg,#74f4cf,#5a75e9)" },
        { id: "obsidian", label: "Obsidian", swatch: "linear-gradient(135deg,#777b8a,#171820)" },
        { id: "rose", label: "Rose gold", swatch: "linear-gradient(135deg,#ffd0c0,#a85e68)" },
        { id: "celestial", label: "Celestial", swatch: "linear-gradient(135deg,#fff2c8,#9a88e8)" },
        { id: "sapphire", label: "Sapphire", swatch: "linear-gradient(135deg,#8ec9ff,#344da8)" }
    ],
    nameplate: [
        { id: "classic", label: "Classic", swatch: "linear-gradient(135deg,#e8e8eb,#aeb3bb)" },
        { id: "champagne", label: "Champagne", swatch: "linear-gradient(135deg,#fff0c7,#c49b57)" },
        { id: "silverline", label: "Silverline", swatch: "linear-gradient(135deg,#f2f7ff,#8d9bae)" },
        { id: "aurora", label: "Aurora", swatch: "linear-gradient(135deg,#7df5d6,#9d83f5)" },
        { id: "sapphire", label: "Sapphire", swatch: "linear-gradient(135deg,#9fd6ff,#5378d8)" },
        { id: "rosegold", label: "Rose gold", swatch: "linear-gradient(135deg,#ffe0d7,#cc7e8c)" },
        { id: "obsidian", label: "Obsidian", swatch: "linear-gradient(135deg,#e3d9c6,#7f756a)" },
        { id: "emerald", label: "Emerald", swatch: "linear-gradient(135deg,#b5f4c9,#4c9d74)" },
        { id: "violet", label: "Violet", swatch: "linear-gradient(135deg,#e1cbff,#9872de)" }
    ],
    badges: [
        { id: "comet", label: "Comet", symbol: "☄", swatch: "linear-gradient(135deg,#ffdfaa,#d17942)" },
        { id: "starlight", label: "Starlight", symbol: "✦", swatch: "linear-gradient(135deg,#fff0b9,#d59b48)" },
        { id: "music", label: "Music lover", symbol: "♫", swatch: "linear-gradient(135deg,#c9b8ff,#7667c7)" },
        { id: "gamer", label: "Gamer", symbol: "⌘", swatch: "linear-gradient(135deg,#9bd7ff,#4677bb)" },
        { id: "creator", label: "Creator", symbol: "✧", swatch: "linear-gradient(135deg,#ffc5e3,#b65e96)" },
        { id: "artist", label: "Artist", symbol: "❖", swatch: "linear-gradient(135deg,#ffd1b1,#ba784d)" },
        { id: "explorer", label: "Explorer", symbol: "⌖", swatch: "linear-gradient(135deg,#b8e8d6,#4e927b)" },
        { id: "builder", label: "Builder", symbol: "⚒", swatch: "linear-gradient(135deg,#e6d2ad,#90734c)" },
        { id: "bookworm", label: "Bookworm", symbol: "▤", swatch: "linear-gradient(135deg,#c5d2f4,#647aa8)" },
        { id: "bloom", label: "Bloom", symbol: "✿", swatch: "linear-gradient(135deg,#ffd5df,#ca759a)" },
        { id: "frost", label: "Frost", symbol: "❄", swatch: "linear-gradient(135deg,#e4fbff,#71b7d5)" },
        { id: "flame", label: "Flame", symbol: "♨", swatch: "linear-gradient(135deg,#ffd18f,#d65c45)" },
        { id: "crown", label: "Crown", symbol: "♛", swatch: "linear-gradient(135deg,#fff0b9,#b68a36)" },
        { id: "moon", label: "Moon", symbol: "☾", swatch: "linear-gradient(135deg,#d7dcff,#6b75ad)" },
        { id: "crystal", label: "Crystal", symbol: "◇", swatch: "linear-gradient(135deg,#d8ffff,#6ab8bb)" }
    ],
    voiceTheme: [
        { id: "classic", label: "Diamond Lounge", swatch: "linear-gradient(135deg,#e1c98f,#34302a,#111214)" },
        { id: "crystal-blue", label: "Crystal Blue", swatch: "linear-gradient(135deg,#65baff,#04235b,#01081c)" }
    ],
    backdrop: [
        { id: "midnight", label: "Midnight", swatch: "linear-gradient(135deg,#202630,#101318)" },
        { id: "aurora", label: "Aurora", swatch: "linear-gradient(135deg,#193f43,#25254b)" },
        { id: "sapphire", label: "Sapphire", swatch: "linear-gradient(135deg,#1c3457,#141b2d)" },
        { id: "rose", label: "Rose", swatch: "linear-gradient(135deg,#432938,#21191f)" },
        { id: "emerald", label: "Emerald", swatch: "linear-gradient(135deg,#1f4034,#15221e)" },
        { id: "sunset", label: "Sunset", swatch: "linear-gradient(135deg,#52352d,#24202a)" },
        { id: "violet", label: "Violet", swatch: "linear-gradient(135deg,#392d54,#1d1a2c)" },
        { id: "champagne", label: "Champagne", swatch: "linear-gradient(135deg,#4b4030,#211e19)" },
        { id: "spectrum", label: "Spectrum RGB", swatch: "linear-gradient(115deg,#ff2d55,#ff9500,#ffe31a,#34d058,#28c8ff,#7b61ff,#ff2d55)" }
    ]
};

const DEFAULT_PROFILE_COSMETICS = {
    aura: "none",
    frame: "none",
    nameplate: "classic",
    badges: [],
    backdrop: "midnight",
    voiceTheme: "classic"
};
let currentProfileCosmetics = { ...DEFAULT_PROFILE_COSMETICS, badges: [] };
let selectedProfileCosmetics = { ...DEFAULT_PROFILE_COSMETICS, badges: [] };


function normalizeProfileCosmetics(value) {
    const source = value && typeof value === "object" ? value : {};
    const valid = (group, id, fallback) =>
        PROFILE_COSMETIC_CATALOG[group].some(option => option.id === id) ? id : fallback;
    return {
        aura: valid("aura", source.aura, DEFAULT_PROFILE_COSMETICS.aura),
        frame: valid("frame", source.frame, DEFAULT_PROFILE_COSMETICS.frame),
        nameplate: valid("nameplate", source.nameplate, DEFAULT_PROFILE_COSMETICS.nameplate),
        backdrop: valid("backdrop", source.backdrop, DEFAULT_PROFILE_COSMETICS.backdrop),
        voiceTheme: valid("voiceTheme", source.voiceTheme, DEFAULT_PROFILE_COSMETICS.voiceTheme),
        badges: Array.isArray(source.badges)
            ? [...new Set(source.badges.filter(id => PROFILE_COSMETIC_CATALOG.badges.some(option => option.id === id)))].slice(0, 3)
            : []
    };
}
function cosmeticClassNames(cosmetics) {
    const c = normalizeProfileCosmetics(cosmetics);
    return [
        c.aura !== "none" ? "dl-aura-" + c.aura : "",
        c.frame !== "none" ? "dl-frame-" + c.frame : "",
        c.nameplate !== "classic" ? "dl-nameplate-" + c.nameplate : "",
        c.backdrop !== "midnight" ? "dl-backdrop-" + c.backdrop : ""
    ].filter(Boolean);
}
function applyProfileCosmetics() {
    const c = normalizeProfileCosmetics(currentProfileCosmetics);
    const avatarTargets = [
        myProfilePicture,
    ].filter(Boolean);
    avatarTargets.forEach(element => {
        [...element.classList].filter(name =>
            name.startsWith("dl-aura-") || name.startsWith("dl-frame-")
        ).forEach(name => element.classList.remove(name));
        cosmeticClassNames(c).filter(name => name.startsWith("dl-aura-") || name.startsWith("dl-frame-"))
            .forEach(name => element.classList.add(name));
    });

    const nameTargets = [
        profileName,
        currentUserElement?.querySelector("span"),
        document.getElementById("mainVoiceUserName"),
        document.getElementById("createdServerVoiceUserName")
    ].filter(Boolean);
    nameTargets.forEach(element => {
        [...element.classList].filter(name => name.startsWith("dl-nameplate-"))
            .forEach(name => element.classList.remove(name));
        const nameplateClass = cosmeticClassNames(c).find(name => name.startsWith("dl-nameplate-"));
        if (nameplateClass) element.classList.add(nameplateClass);
    });

    const backdropTargets = [
        document.querySelector(".profile-card"),
        ...document.querySelectorAll(".created-server-voice-user-row")
    ].filter(Boolean);
    backdropTargets.forEach(element => {
        [...element.classList].filter(name => name.startsWith("dl-backdrop-"))
            .forEach(name => element.classList.remove(name));
        if (c.backdrop !== "midnight") element.classList.add("dl-backdrop-" + c.backdrop);
    });
    const ownProfileCard = document.querySelector(".profile-card");
    if (ownProfileCard && isDiamondLoungeOwner()) ownProfileCard.classList.add("dl-backdrop-spectrum");

    document.querySelectorAll(".dl-mobile-voice-panel").forEach(panel => {
        [...panel.classList].filter(name => name.startsWith("dl-voice-theme-")).forEach(name => panel.classList.remove(name));
        if (c.voiceTheme !== "classic") panel.classList.add("dl-voice-theme-" + c.voiceTheme);
    });
    renderCosmeticBadgeRail(document.getElementById("profileCosmeticBadges"), c.badges);
    renderCosmeticBadgeRail(document.getElementById("currentUserCosmeticBadges"), c.badges);
    renderCosmeticBadgeRail(document.getElementById("mainVoiceUserCosmeticBadges"), c.badges);
    renderCosmeticBadgeRail(document.getElementById("createdServerVoiceUserCosmeticBadges"), c.badges);
}
function applyProfileCosmeticsToPreview() {
    const preview = document.querySelector(".profile-modal-preview");
    if (preview) {
        [...preview.classList].filter(name =>
            name.startsWith("dl-aura-") || name.startsWith("dl-frame-")
        ).forEach(name => preview.classList.remove(name));
        cosmeticClassNames(selectedProfileCosmetics)
            .filter(name => name.startsWith("dl-aura-") || name.startsWith("dl-frame-"))
            .forEach(name => preview.classList.add(name));
    }

    const c = normalizeProfileCosmetics(selectedProfileCosmetics);
    const shopCard = document.getElementById("dlShopPreviewCard");
    const shopAvatar = document.getElementById("dlShopPreviewAvatar");
    const shopName = document.getElementById("dlShopPreviewName");
    const shopImage = document.getElementById("dlShopPreviewImage");
    const shopStatus = document.getElementById("dlShopPreviewStatus");
    [shopCard, shopAvatar, shopName].filter(Boolean).forEach(element => {
        [...element.classList].filter(name =>
            name.startsWith("dl-aura-") || name.startsWith("dl-frame-") ||
            name.startsWith("dl-nameplate-") || name.startsWith("dl-backdrop-") || name.startsWith("dl-voice-theme-")
        ).forEach(name => element.classList.remove(name));
    });
    if (shopCard && c.backdrop !== "midnight") shopCard.classList.add("dl-backdrop-" + c.backdrop);
    if (shopCard && c.voiceTheme !== "classic") shopCard.classList.add("dl-voice-theme-" + c.voiceTheme);
    if (shopAvatar) {
        if (c.aura !== "none") shopAvatar.classList.add("dl-aura-" + c.aura);
        if (c.frame !== "none") shopAvatar.classList.add("dl-frame-" + c.frame);
    }
    if (shopName && c.nameplate !== "classic") shopName.classList.add("dl-nameplate-" + c.nameplate);
    if (shopImage) shopImage.src = document.getElementById("profilePreviewImage")?.src || "diamond.gif";
    if (shopName) shopName.textContent = profileName?.textContent?.trim() || currentUser?.displayName || "💎 Fancy🤍";
    renderCosmeticBadgeRail(document.getElementById("dlShopPreviewBadges"), c.badges);
    if (shopStatus) {
        const locked = Object.keys(PREMIUM_CATEGORY_FIELDS).some(group =>
            !hasPremiumCategoryAccess(group) &&
            (group === "badges"
                ? JSON.stringify(c.badges) !== JSON.stringify(currentProfileCosmetics.badges)
                : c[group] !== currentProfileCosmetics[group])
        );
        shopStatus.textContent = locked ? "Preview only · category locked" : "Previewing your selected styles";
    }
}
function renderCosmeticBadgeRail(container, badgeIds) {
    if (!container) return;
    container.replaceChildren();
    (Array.isArray(badgeIds) ? badgeIds : []).slice(0, 3).forEach(id => {
        const option = PROFILE_COSMETIC_CATALOG.badges.find(item => item.id === id);
        if (!option) return;
        const chip = document.createElement("span");
        chip.className = "dl-cosmetic-badge-chip";
        chip.textContent = option.symbol;
        chip.title = option.label;
        chip.setAttribute("aria-label", option.label);
        container.append(chip);
    });
}
function renderCosmeticPicker(containerId, group) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.replaceChildren();
    const isBadgeGroup = group === "badges";
    PROFILE_COSMETIC_CATALOG[group].forEach(option => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "dl-cosmetic-option";
        const canUseCollection = hasPremiumCategoryAccess(group);
        button.disabled = false;
        button.classList.toggle("is-locked", !canUseCollection);
        const chosen = isBadgeGroup
            ? selectedProfileCosmetics.badges.includes(option.id)
            : selectedProfileCosmetics[group] === option.id;
        button.classList.toggle("selected", chosen);
        button.setAttribute("aria-pressed", chosen ? "true" : "false");
        button.title = canUseCollection ? option.label : "Preview " + option.label + " — unlock this category to save";
        if (!canUseCollection) button.setAttribute("aria-label", "Preview " + option.label + "; locked until category purchase");

        const swatch = document.createElement("span");
        swatch.className = "dl-cosmetic-swatch";
        if (isBadgeGroup) {
            swatch.classList.add("is-symbol");
            swatch.textContent = option.symbol;
        } else {
            swatch.style.background = option.swatch;
        }
        const label = document.createElement("span");
        label.className = "dl-cosmetic-option-label";
        label.textContent = option.label + (canUseCollection ? "" : " · Preview");
        button.append(swatch, label);

        button.addEventListener("click", () => {
            if (isBadgeGroup) {
                const next = selectedProfileCosmetics.badges.filter(id => id !== option.id);
                if (next.length === selectedProfileCosmetics.badges.length) {
                    if (next.length >= 3) {
                        const note = document.getElementById("dlStorePaymentNote");
                        if (note) note.textContent = "Choose up to three profile badges at a time.";
                        return;
                    }
                    next.push(option.id);
                }
                selectedProfileCosmetics.badges = next;
            } else {
                selectedProfileCosmetics[group] = option.id;
            }
            renderCosmeticPickers();
            applyProfileCosmeticsToPreview();
            const note = document.getElementById("dlStorePaymentNote");
            const shopStatus = document.getElementById("dlShopPreviewStatus");
            const unlocked = hasPremiumCategoryAccess(group);
            if (note) note.textContent = unlocked
                ? "Preview updated. Click Save profile below to keep your selected styles."
                : "Preview only: " + group + " is locked. Unlock this category to save the style.";
            if (shopStatus) shopStatus.textContent = unlocked
                ? "Previewing " + option.label
                : "Previewing " + option.label + " · purchase required to save";
        });
        container.append(button);
    });
}
function renderCosmeticPickers() {
    renderCosmeticPicker("dlAuraOptions", "aura");
    renderCosmeticPicker("dlFrameOptions", "frame");
    renderCosmeticPicker("dlNameplateOptions", "nameplate");
    renderCosmeticPicker("dlProfileBadgeOptions", "badges");
    renderCosmeticPicker("dlBackdropOptions", "backdrop");
    renderCosmeticPicker("dlVoiceThemeOptions", "voiceTheme");
}
function syncCustomizationShopOwnerState() {
    const owner = isDiamondLoungeOwner();
    const entitled = hasCustomizationCollectionAccess();
    const heading = document.querySelector(".dl-store-heading p");
    if (heading) heading.textContent = owner
        ? "Owner benefit active: your verified Google account has free access to every customization item, including Silver GIFs."
        : entitled
            ? "Your full collection is unlocked. Silver GIFs remain separate."
            : "Unlock only the categories you want for $1.99 each, or get the complete collection for $4.99. Every category is independent; Silver GIFs remain separate.";
    document.querySelectorAll(".dl-store-item[data-premium-category]").forEach(card => {
        const category = card.dataset.premiumCategory;
        const unlocked = hasPremiumCategoryAccess(category);
        const lock = card.querySelector(".dl-store-lock");
        const buy = card.querySelector("[data-premium-buy]");
        if (lock) lock.textContent = owner ? "✦ OWNER ACCESS · FREE" : unlocked ? "✦ UNLOCKED" : "🔒 INDEPENDENT CATEGORY · $1.99";
        if (buy) { buy.disabled = owner || unlocked; buy.textContent = owner ? "✦ Owner access · Free" : unlocked ? "✓ Unlocked" : "Unlock category · $1.99"; }
    });
    const collectionButton = document.getElementById("dlBuyCustomizationCollection");
    if (collectionButton) {
        collectionButton.textContent = owner ? "✦ Owner access · Free" : entitled ? "✓ Collection unlocked" : "Unlock everything · $4.99";
        collectionButton.disabled = owner || entitled;
        collectionButton.setAttribute("aria-label", owner ? "Owner has free access to the customization collection" : entitled ? "Customization collection already unlocked" : "Purchase the complete customization collection");
    }
    const silverBadge = document.querySelector('.dl-store-item.silver .dl-store-lock');
    const silverButton = document.querySelector('[data-cosmetic="silver-gif"]');
    if (silverBadge) silverBadge.textContent = owner ? "✦ OWNER ACCESS · FREE" : "✦ SILVER EXCLUSIVE";
    if (silverButton) {
        silverButton.textContent = owner ? "Included · Free" : silverGifEntitled ? "Unlocked · Choose GIF" : "View Silver";
        silverButton.setAttribute("aria-label", owner ? "Silver GIF pack included free for the owner" : silverGifEntitled ? "Silver GIF pack unlocked" : "View Silver GIF pack details");
    }
    const note = document.getElementById("dlStorePaymentNote");
    if (note) note.textContent = owner ? "Owner access verified. Every customization category is free." : entitled ? "Your complete collection is unlocked." : "Preview every style before buying. Each category can be purchased separately for $1.99, or the complete collection is $4.99. Silver GIFs remain separate.";
}
let silverGifEntitled = false;
let pendingGifFile = null;
let currentProfileBadges = [];
let rawPicture = "";
let cropScale = 1;
let cropX = 0;
let cropY = 0;
let dragging = false;
let dragStartX = 0;
let dragStartY = 0;

function normalizeServerName(name) {
    return String(name || "")
        .trim()
        .normalize("NFKC")
        .toLocaleLowerCase("en-US");
}

const SERVER_PERMISSION_OPTIONS = [
    ["manageChannels", "Manage channels"],
    ["manageEvents", "Manage events"],
    ["manageInvites", "Manage invites"],
    ["manageMessages", "Manage messages"]
];

async function currentServerHasPermission(permission) {
    if (!currentUser || !activeCreatedServerId) return false;
    if (activeCreatedServerOwnerUid === currentUser.uid) return true;
    try {
        const membership = await getDoc(doc(
            db, "servers", activeCreatedServerId, "members", currentUser.uid
        ));
        if (!membership.exists()) return false;
        const permissions = membership.data().permissions;
        return Array.isArray(permissions) &&
            (permissions.includes("*") || permissions.includes(permission));
    } catch (error) {
        console.warn("Server permission check failed:", error);
        return false;
    }
}

async function refreshServerMemberPermissions(serverId) {
    const serverSnapshot = await getDoc(doc(db, "servers", serverId));
    if (!serverSnapshot.exists()) return;
    const roleSnapshot = await getDocs(collection(db, "servers", serverId, "roles"));
    const roles = new Map(roleSnapshot.docs.map(entry => [
        entry.id, Array.isArray(entry.data().permissions) ? entry.data().permissions : []
    ]));
    const memberUids = serverSnapshot.data().memberUids || [];
    await Promise.all(memberUids.map(async uid => {
        const memberRef = doc(db, "servers", serverId, "members", uid);
        const memberSnapshot = await getDoc(memberRef);
        if (!memberSnapshot.exists()) return;
        const storedRoleIds = memberSnapshot.data().roleIds;
        const roleIds = Array.isArray(storedRoleIds)
            ? storedRoleIds
            : (uid === serverSnapshot.data().ownerUid ? ["owner"] : ["member"]);
        const effective = new Set(["viewChannels", "sendMessages", "connectVoice", "speak"]);
        roleIds.forEach(roleId => (roles.get(roleId) || []).forEach(permission => effective.add(permission)));
        if (uid === serverSnapshot.data().ownerUid) effective.add("*");
        await updateDoc(memberRef, { roleIds, permissions: [...effective] });
    }));
}

// ==================================================
// MOBILE NAVIGATION
// ==================================================

// Mobile created-server navigation is placed into the second column (channel sidebar).
const createdServerPanel = document.querySelector(".created-server-channel-panel");
const createdServerPanelHome = createdServerPanel?.parentElement;
const createdServerPanelMarker = document.createComment("created-server-panel-home");
if (createdServerPanel) createdServerPanelHome?.insertBefore(createdServerPanelMarker, createdServerPanel);
function syncCreatedServerPanelLayout() {
    if (!createdServerPanel || !createdServerPanelMarker.parentNode) return;
    if (window.matchMedia("(max-width: 900px)").matches && serverView && !serverView.hidden) {
        const destination = document.getElementById("channelsSidebar");
        if (destination && createdServerPanel.parentElement !== destination) destination.appendChild(createdServerPanel);
    } else if (createdServerPanel.parentElement !== createdServerPanelMarker.parentNode) {
        createdServerPanelMarker.parentNode.insertBefore(createdServerPanel, createdServerPanelMarker.nextSibling);
    }
}
window.addEventListener("resize", syncCreatedServerPanelLayout);

function setMobileSidebar(open) {
    if (!dashboard) return;
    const isMobile = window.matchMedia("(max-width: 900px)").matches;
    const shouldOpen = Boolean(open && isMobile);
    dashboard.classList.toggle("mobile-nav-open", shouldOpen);
    if (open) syncCreatedServerPanelLayout();
}

// When the mobile drawer is open, tapping anywhere outside the two-column
// sidebar closes it. The tap is consumed so it cannot activate controls behind
// the drawer; the current voice view/player remains mounted and uninterrupted.
document.addEventListener("click", (event) => {
    if (!window.matchMedia("(max-width: 900px)").matches ||
        !dashboard?.classList.contains("mobile-nav-open")) return;
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    // Watch is a body-level overlay; its controls must not close the mobile drawer.
    // Member action menus are rendered at the document level; taps inside
    // them must reach their own buttons instead of closing the mobile drawer.
    if (target?.closest("#mobileSidebar, .dl-watch-overlay, .dl-dm-member-menu, #defaultServerActionMenu")) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    setMobileSidebar(false);
}, true);

// MOBILE ONLY: navigation is gesture-only. A right swipe from chat reveals the
// two-column channel drawer; selecting a channel closes it. Left swipes do nothing.
(() => {
    const mobileQuery = window.matchMedia("(max-width: 900px)");
    let startX = 0, startY = 0, tracking = false, horizontal = false;
    document.addEventListener("touchstart", (event) => {
        const origin = event.target instanceof Element ? event.target : event.target?.parentElement;
        if (!mobileQuery.matches || event.touches.length !== 1 ||
            origin?.closest(".dl-watch-overlay") ||
            dashboard?.classList.contains("mobile-nav-open") ||
            !origin?.closest(".chat-area")) {
            tracking = false;
            horizontal = false;
            return;
        }
        const touch = event.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        tracking = true;
        horizontal = false;
    }, { passive: true, capture: true });
    document.addEventListener("touchmove", (event) => {
        if (!tracking || !mobileQuery.matches || event.touches.length !== 1) return;
        const touch = event.touches[0];
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            horizontal = true;
            if (event.cancelable) event.preventDefault();
        } else if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx)) {
            tracking = false;
        }
    }, { passive: false, capture: true });
    document.addEventListener("touchend", (event) => {
        if (tracking && horizontal && mobileQuery.matches) {
            const touch = event.changedTouches[0];
            const dx = touch.clientX - startX;
            if (dx > 60) setMobileSidebar(true);
        }
        tracking = false;
        horizontal = false;
    }, { passive: true, capture: true });
    document.addEventListener("touchcancel", () => {
        tracking = false;
        horizontal = false;
    }, { passive: true, capture: true });
})();
// ==================================================
// VIEW AND LISTENER MANAGEMENT
// ==================================================

function stopPublicMessages() {
    stopMessagesListener?.();
    stopMessagesListener = null;
}

function stopDirectMessages() {
    stopDirectMessagesListener?.();
    stopDirectMessagesListener = null;
}

function stopMemberListener() {
    stopMembersListener?.();
    stopMembersListener = null;
}
function stopCreatedServerChannels() {
    restoreCreatedServerVoiceMedia();
    activeCreatedServerVoiceChannel = null;
    createdServerSidebarVoiceStops.forEach(stop => stop?.());
    createdServerSidebarVoiceStops.clear();
    stopServerChannelsListener?.();
    stopServerChannelsListener = null;
    stopJoinRequestsListener?.();
    stopJoinRequestsListener = null;
    pendingServerJoinRequests = [];

    stopCreatedServerMessagesListener?.();
    stopCreatedServerMessagesListener = null;

    createdServerVoicePresenceStop?.();
    createdServerVoicePresenceStop = null;

    activeCreatedServerChannelId = null;
    activeCreatedServerChannelType = "text";
    createdServerChannels = [];
    activeCreatedServerOwnerUid = null;
    currentServerCanManageChannels = false;
}

function hideMainViews() {
    if (emptyView) emptyView.hidden = true;
    if (serverView) serverView.hidden = true;
    if (loungeView) loungeView.hidden = true;
    if (dmHomeView) dmHomeView.hidden = true;
    if (dmConversationView) dmConversationView.hidden = true;
    const supportBotView = document.getElementById("supportBotView");
    if (supportBotView) supportBotView.hidden = true;
}

function clearServerSelections() {
    document.querySelectorAll(".server-icon").forEach((icon) => {
        icon.classList.remove("selected");
        icon.setAttribute("aria-pressed", "false");
    });
}

function showLoungeSidebar() {
    placeProfileCardInVisibleSidebar(false);
    const channelsSidebar = document.getElementById("channelsSidebar");
    if (channelsSidebar) channelsSidebar.hidden = false;
    if (dmSidebar) dmSidebar.hidden = true;
    if (loungeSidebar) loungeSidebar.hidden = false;

    if (dmHomeButton) {
        dmHomeButton.classList.remove("selected");
        dmHomeButton.setAttribute("aria-pressed", "false");
    }

    if (mainServerButton) {
        mainServerButton.classList.add("selected");
        mainServerButton.setAttribute("aria-pressed", "true");
    }

    document.body.classList.remove("dm-mode");
}

function showEmptyView() {
    stopPublicMessages();

    activeTextChannel = null;
    activeCreatedServerId = null;
    activeCreatedServerOwnerUid = null;
    currentServerCanManageChannels = false;

    hideMainViews();

    if (emptyView) emptyView.hidden = false;
    if (communitySidebar) communitySidebar.hidden = true;

    textChannelButtons.forEach((button) => {
        button.classList.remove("selected");
        button.setAttribute("aria-pressed", "false");
    });
    updateCreatedServerVoiceUI();
}

// ==================================================
// TEXT CHANNELS
// ==================================================

function openTextChannel(channelName) {
    if (!currentUser || !channelName) return;
    setMobileSidebar(false);
    const returningFromPrimaryVoice = Boolean(primaryVoiceChannelName);
    if (returningFromPrimaryVoice) closePrimaryVoiceCallView();

    // Release created-server channel listeners when returning to VIP-LOUNGE.
    stopCreatedServerChannels();

    stopDirectMessages();

    activeCreatedServerId = null;
    showLoungeSidebar();
    hideMainViews();
    // Restore the created-server panel to its own view so VIP-LOUNGE keeps its independent sidebar.
    syncCreatedServerPanelLayout();

    if (loungeView) loungeView.hidden = false;
    if (communitySidebar) communitySidebar.hidden = false;

    activeTextChannel = channelName;

    if (activeChannelName) {
        activeChannelName.textContent = channelName;
    }

    if (activeChannelDescription) {
        activeChannelDescription.textContent =
            channelDescriptions[channelName] || `Welcome to #${channelName}.`;
    }

    if (input) {
        input.placeholder = `Message #${channelName}`;
    }

    textChannelButtons.forEach((button) => {
        const selected = button.dataset.channel === channelName;

        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
    });

    clearServerSelections();

    loadMessages(channelName);
    // Selection closes the navigation drawer on small screens.
}

textChannelButtons.forEach((button) => {
    button.setAttribute("aria-pressed", "false");

    button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openTextChannel(button.dataset.channel);
    });
});

window.openTextChannel = openTextChannel;

// ==================================================
// AUTHENTICATION AND USER PROFILE SETUP
// ==================================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        const destination = window.location.pathname + window.location.search + window.location.hash;
        const loginUrl = new URL("/login.html", window.location.origin);
        loginUrl.searchParams.set("redirect", destination);
        window.location.replace(loginUrl.toString());
        return;
    }

    currentUser = user;
    document.body.classList.toggle("dl-diamond-owner", isDiamondLoungeOwner());
    syncGuestMessageAccess();

    const displayName = (user.displayName || "Member").slice(0, 30);

    if (profileName) {
        profileName.textContent = displayName;
    }

    const currentName = currentUserElement?.querySelector("span");

    if (currentName) {
        currentName.textContent = displayName;
    }

    // Start the contact and friend-request listeners independently of profile
    // bookkeeping. A denied lastSeenAt/welcome transaction must never prevent
    // incoming requests from being received or rendered.
    loadMembers();

    try {
        await ensureUserProfile();
    } catch (error) {
        console.error("Profile setup failed (contact sync continues):", error);
        if (profileStatus) {
            profileStatus.textContent = "Profile bookkeeping could not sync (" + (error.code || "permission-denied") + "). Your contacts and friend requests will continue loading.";
        }
    }

    await loadProfile();
    await loadServerIcons();
    await consumeServerInviteFromUrl();

    // Start members in the default VIP-LOUNGE server and its general channel.
    stopCreatedServerChannels();
    stopPublicMessages();
    stopDirectMessages();

    activeTextChannel = null;
    activeCreatedServerId = null;
    selectedMember = null;
    currentConversationId = null;

    if (pendingInviteServer) {
        const invitedServer = pendingInviteServer;
        pendingInviteServer = null;
        openServer(invitedServer);
    } else if (pendingDefaultVoiceInvite) {
        const voiceInvite = pendingDefaultVoiceInvite;
        pendingDefaultVoiceInvite = null;
        openPrimaryVoiceCall(
            voiceInvite.channelName,
            voiceInvite.roomId
        );
    } else {
        openTextChannel("general");
    }
});

async function consumeServerInviteFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const routeMatch = window.location.pathname.match(/^\/(?:i|invite)\/([A-Za-z0-9_-]+)\/?$/);
    const inviteCode = routeMatch?.[1] || params.get("invite");
    const serverIdFromQuery = params.get("serverInvite");
    if (!inviteCode || !currentUser) return;

    let serverId = serverIdFromQuery;
    let shortInviteData = null;
    if (!serverId) {
        const shortInvite = await getDoc(doc(db, "inviteCodes", inviteCode));
        if (shortInvite.exists()) {
            shortInviteData = shortInvite.data();
            serverId = shortInviteData.serverId || null;
        }
    }
    if (serverId === "default" && shortInviteData) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("invite");
        window.history.replaceState({}, "", cleanUrl.toString());
        const channelName = shortInviteData.channelName || "general";
        if (shortInviteData.channelType === "voice") {
            const roomId = channelName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
            // Defer navigation until the auth/bootstrap handler finishes. Otherwise
            // its default General-channel navigation immediately overwrites this target.
            pendingDefaultVoiceInvite = { channelName, roomId };
        } else {
            pendingDefaultVoiceInvite = null;
            pendingInviteChannelId = null;
            pendingInviteChannelName = channelName;
            pendingInviteChannelType = "text";
        }
        return;
    }
    if (!serverId) { alert("This invite is invalid or has expired."); return; }

    const inviteRef = doc(db, "servers", serverId, "invites", inviteCode);
    const serverRef = doc(db, "servers", serverId);
    const joinRequestRef = doc(db, "servers", serverId, "joinRequests", currentUser.uid);
    try {
        const [inviteSnapshot, serverSnapshot] = await Promise.all([
            getDoc(inviteRef),
            getDoc(serverRef)
        ]);
        if (!inviteSnapshot.exists() && !shortInviteData) {
            alert("This server invite is invalid or has expired.");
            return;
        }
        if (!serverSnapshot.exists()) {
            alert("The invited server no longer exists.");
            return;
        }

        const serverData = serverSnapshot.data();
        const banSnapshot = await getDoc(doc(db, "servers", serverId, "bans", currentUser.uid));
        if (banSnapshot.exists()) {
            alert("You are banned from this server and cannot rejoin.");
            return;
        }
        const memberUids = serverData.memberUids || [];
        const url = new URL(window.location.href);
        ["serverInvite", "invite", "inviteChannel", "serverInvite"].forEach(key => url.searchParams.delete(key));
        window.history.replaceState({}, "", url.toString());

        if (memberUids.includes(currentUser.uid)) {
            pendingInviteServer = {
                id: serverId,
                name: serverData.name || "Server",
                visibility: serverData.visibility || "private",
                ownerUid: serverData.ownerUid || ""
            };
            const inviteData = shortInviteData || inviteSnapshot.data() || {};
            pendingInviteChannelId = inviteData.channelId || params.get("inviteChannel") || null;
            pendingInviteChannelName = inviteData.channelName || null;
            pendingInviteChannelType = inviteData.channelType || null;
            pendingDefaultVoiceInvite = null;
            alert("You're already a member of " + (serverData.name || "this server") + ".");
            return;
        }

        const existingRequest = await getDoc(joinRequestRef);
        if (!existingRequest.exists()) {
            await setDoc(joinRequestRef, {
                uid: currentUser.uid,
                inviteCode,
                displayName: (currentUser.displayName || currentUser.email?.split("@")[0] || "Member").slice(0, 80),
                createdAt: serverTimestamp()
            });
        }

        alert("Your request to join " + (serverData.name || "this server") + " has been sent. The server owner must approve it before you can enter.");
    } catch (error) {
        console.error("Invite join flow failed:", error);
        try { await deleteDoc(joinRequestRef); } catch {}
        alert(error.code === "permission-denied"
            ? "Firebase blocked this join. Publish the latest Firestore rules and try the invite again."
            : "Unable to join using this invite.");
    }
}

async function ensureUserProfile() {
    if (!currentUser || isGuestAccount()) return;
    const userRef = doc(db, "users", currentUser.uid);
    const firstWelcomeRef = doc(db, "messages", "welcome-" + currentUser.uid);
    const displayName = (currentUser.displayName || currentUser.email?.split("@")[0] || "Member").slice(0, 30);
    const returnWelcomeId = "welcome-back-" + currentUser.uid + "-" + Date.now();
    const ninetyDays = 90 * 24 * 60 * 60 * 1000;

    await runTransaction(db, async transaction => {
        const [snapshot, firstWelcomeSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(firstWelcomeRef)
        ]);

        if (!snapshot.exists()) {
            transaction.set(userRef, {
                uid: currentUser.uid, displayName,
                createdAt: serverTimestamp(), lastSeenAt: serverTimestamp(),
                lastWelcomeAt: serverTimestamp()
            });
            transaction.set(firstWelcomeRef, {
                uid: currentUser.uid, username: "Diamond Lounge", channelId: "general",
                text: "Welcome @" + displayName + " to Diamond Lounge! We're glad you're here. Make yourself at home and say hello.",
                timestamp: serverTimestamp()
            });
            return;
        }

        const data = snapshot.data() || {};
        const lastSeenMs = typeof data.lastSeenAt?.toMillis === "function" ? data.lastSeenAt.toMillis() : 0;
        const returningAfterLongAbsence = lastSeenMs > 0 && Date.now() - lastSeenMs >= ninetyDays;
        // The welcome document is the idempotency marker. A profile may have been
        // created earlier by signup before the welcome post succeeded, so lastSeenAt
        // alone must never suppress a member's first welcome.
        const needsFirstWelcome = !firstWelcomeSnapshot.exists();
        const updates = { lastSeenAt: serverTimestamp() };
        if (returningAfterLongAbsence || needsFirstWelcome) updates.lastWelcomeAt = serverTimestamp();
        transaction.update(userRef, updates);

        if (needsFirstWelcome) {
            transaction.set(firstWelcomeRef, {
                uid: currentUser.uid, username: "Diamond Lounge", channelId: "general",
                text: "Welcome @" + displayName + " to Diamond Lounge! We're glad you're here. Make yourself at home and say hello.",
                timestamp: serverTimestamp()
            });
        } else if (returningAfterLongAbsence) {
            transaction.set(doc(db, "messages", returnWelcomeId), {
                uid: currentUser.uid, username: "Diamond Lounge", channelId: "general",
                text: "Welcome back @" + displayName + "! It's been a while. We're happy to see you again. 💎",
                timestamp: serverTimestamp()
            });
        }
    });

    // Existing profiles keep their original account-created timestamp; only genuinely
    // new profiles receive a new timestamp above. This becomes the public-channel history cutoff.
    try {
        const profileSnapshot = await getDoc(userRef);
        const createdAt = profileSnapshot.exists() ? profileSnapshot.data()?.createdAt : null;
        currentUserHistoryStartMs = typeof createdAt?.toMillis === "function" ? createdAt.toMillis() : 0;
    } catch (error) {
        console.warn("Could not read member history start; showing available history:", error);
        currentUserHistoryStartMs = 0;
    }
}

function addChatPinControl(message, data, messageRef, scope) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dl-message-reply-button dl-message-pin-button";
    button.textContent = data.pinned === true ? "Unpin" : "Pin";
    button.setAttribute("aria-label", data.pinned === true ? "Unpin message for new members" : "Pin message for new members");
    button.addEventListener("click", async () => {
        button.disabled = true;
        try {
            await updateDoc(messageRef, {
                pinned: data.pinned !== true,
                pinnedBy: currentUser.uid,
                pinnedAt: data.pinned === true ? null : serverTimestamp()
            });
        } catch (error) {
            console.error("Message pin update failed:", error);
            alert(error.code === "permission-denied"
                ? "Only the channel owner can pin messages."
                : "The message could not be updated.");
            button.disabled = false;
        }
    });
    message.appendChild(button);
}

function appendRichMessageText(container, value, welcomeMemberUid = null) {
    const text = String(value || "");

    // Welcome messages store the recipient's UID on the message document.
    // Use it to make the @mention clickable, including emoji in display names.
    if (welcomeMemberUid && /^(?:Welcome|Welcome back) @/u.test(text)) {
        const mention = text.match(/@.+?(?= to Diamond Lounge|!)/u);
        if (mention) {
            const start = text.indexOf(mention[0]);
            if (start > 0) container.append(document.createTextNode(text.slice(0, start)));
            container.append(makeClickableMemberName(welcomeMemberUid, mention[0]));
            const end = start + mention[0].length;
            if (end < text.length) container.append(document.createTextNode(text.slice(end)));
            return;
        }
    }

    const tokenPattern = /(\[\[dl-(?:gift|sticker)\|[^\]]+\]\]|https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s<>"']*)?|@[\p{L}\p{N}_.-]{1,30})/giu;
    let cursor = 0;
    for (const match of text.matchAll(tokenPattern)) {
        const token = match[0];
        const start = match.index ?? 0;
        if (start > cursor) container.append(document.createTextNode(text.slice(cursor, start)));
        if (token.startsWith("[[dl-gift|") || token.startsWith("[[dl-sticker|")) {
            const parts = token.slice(2,-2).split("|");
            const kind = parts[0];
            const art = document.createElement("span");
            art.className = kind === "dl-gift" ? "dl-message-gift" : "dl-message-sticker";
            const emojiArt = document.createElement("span");
            emojiArt.className = "dl-message-gift-art";
            emojiArt.textContent = parts[1] || "💎";
            const copy = document.createElement("span");
            copy.className = "dl-message-gift-copy";
            const title = document.createElement("strong");
            title.textContent = parts[2] || (kind === "dl-gift" ? "A gift" : "Sticker");
            copy.append(title);
            if (kind === "dl-gift") {
                const detail = document.createElement("small");
                try { detail.textContent = decodeURIComponent(parts[3] || "A little something for you"); }
                catch { detail.textContent = "A little something for you"; }
                copy.append(detail);
            }
            art.append(emojiArt,copy);
            container.append(art);
            cursor = start + token.length;
            continue;
        }
        const isUrl = /^(?:https?:\/\/|www\.)/i.test(token)
            || /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/|$)/i.test(token);
        if (isUrl) {
            const cleanUrl = token.replace(/[),.!?]+$/g, "");
            const trailing = token.slice(cleanUrl.length);
            try {
                const url = new URL(/^https?:\/\//i.test(cleanUrl) ? cleanUrl : "https://" + cleanUrl);
                if (url.protocol === "http:" || url.protocol === "https:") {
                    const isCommonsGif = url.hostname === "upload.wikimedia.org"
                        && /\.gif$/i.test(url.pathname);
                    const link = document.createElement("a");
                    link.className = isCommonsGif ? "dl-message-gif-link" : "dl-message-link";
                    link.href = url.href;
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    if (isCommonsGif) {
                        const preview = document.createElement("img");
                        preview.className = "dl-message-gif";
                        preview.src = url.href;
                        preview.alt = "Shared GIF";
                        preview.loading = "lazy";
                        link.append(preview);
                    } else {
                        link.textContent = cleanUrl;
                    }
                    container.append(link);
                } else container.append(document.createTextNode(cleanUrl));
            } catch {
                container.append(document.createTextNode(cleanUrl));
            }
            if (trailing) container.append(document.createTextNode(trailing));
        } else {
            const mention = document.createElement("span");
            mention.className = "dl-message-mention";
            mention.textContent = token;
            container.append(mention);
        }
        cursor = start + token.length;
    }
    if (cursor < text.length) container.append(document.createTextNode(text.slice(cursor)));
}

// ==================================================
// Make member names in conversations open Discord-style member actions.
function makeClickableMemberName(uid, displayName, systemName = false) {
    const label = String(displayName || "Member");
    if (!uid || systemName || uid === currentUser?.uid) {
        const plain = document.createElement("strong");
        plain.textContent = label;
        return plain;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dl-clickable-member-name";
    button.textContent = label;
    button.setAttribute("aria-label", "Member options for " + label);
    button.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        let member = members.find(entry => entry.uid === uid);
        if (!member) {
            try {
                const snapshot = await getDoc(doc(db, "users", uid));
                const profile = snapshot.exists() ? snapshot.data() : {};
                member = { uid, displayName: String(profile.displayName || label) };
                if (snapshot.exists() && !members.some(entry => entry.uid === uid)) members.push(member);
            } catch (error) {
                console.error("Could not load clicked member:", error);
                member = { uid, displayName: label };
            }
        }
        const rect = button.getBoundingClientRect();
        openDmMemberMenu(member, rect.left, rect.bottom);
    });
    return button;
}

// PUBLIC MESSAGES
// ==================================================

let activeChatReply = null;

function setChatReply(scope, target) {
    if (!currentUser || isGuestAccount()) return;
    const form = scope === "public"
        ? messageForm
        : document.getElementById("createdServerMessageForm");
    const field = scope === "public"
        ? input
        : document.getElementById("createdServerMessageInput");
    if (!form || !field) return;
    activeChatReply = { scope, target };
    let banner = form.querySelector(".dl-reply-composer");
    if (!banner) {
        banner = document.createElement("div");
        banner.className = "dl-reply-composer";
        banner.setAttribute("role", "status");
        form.insertBefore(banner, field);
    }
    banner.replaceChildren();
    const label = document.createElement("span");
    label.className = "dl-reply-composer-label";
    label.textContent = "Replying to " + (target.username || "Member");
    const excerpt = document.createElement("span");
    excerpt.className = "dl-reply-composer-excerpt";
    excerpt.textContent = (target.text || "").slice(0, 180);
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "dl-reply-cancel";
    cancel.setAttribute("aria-label", "Cancel reply");
    cancel.textContent = "×";
    cancel.addEventListener("click", () => clearChatReply(scope));
    banner.append(label, excerpt, cancel);
    field.focus();
}

function clearChatReply(scope) {
    if (scope && activeChatReply?.scope !== scope) return;
    const activeScope = activeChatReply?.scope;
    activeChatReply = null;
    const form = activeScope === "public"
        ? messageForm
        : document.getElementById("createdServerMessageForm");
    form?.querySelector(".dl-reply-composer")?.remove();
}

function addChatReplyControl(message, data, messageId, scope) {
    const reply = data.replyTo;
    if (reply && typeof reply === "object") {
        const quote = document.createElement("div");
        quote.className = "dl-message-reply-quote";
        const quoteAuthor = document.createElement("strong");
        quoteAuthor.textContent = reply.username || "Member";
        const quoteText = document.createElement("span");
        quoteText.textContent = (reply.text || "").slice(0, 180);
        quote.append(quoteAuthor, quoteText);
        message.appendChild(quote);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dl-message-reply-button";
    button.textContent = "Reply";
    button.setAttribute("aria-label", "Reply to " + (data.username || "Member") + "'s message");
    button.addEventListener("click", () => setChatReply(scope, {
        id: messageId,
        uid: data.uid || "",
        username: (data.username || data.displayName || "Member").slice(0, 80),
        text: (data.text || "").slice(0, 180)
    }));
    message.appendChild(button);
}

function loadMessages(channelName) {
    if (!messagesElement || !channelName) return;

    stopPublicMessages();
    messagesElement.textContent = "Loading messages...";

    // Filter by channel using Firestore's automatic single-field index.
    // Sort and cap locally so this channel listener does not depend on a
    // composite channelId + timestamp index being built in Firebase.
    const messagesQuery = query(
        collection(db, "messages"),
        where("channelId", "==", channelName)
    );

    stopMessagesListener = onSnapshot(
        messagesQuery,
        (snapshot) => {
            if (activeTextChannel !== channelName) return;

            messagesElement.replaceChildren();

            if (snapshot.empty) {
                const empty = document.createElement("p");
                empty.className = "channel-empty";
                empty.textContent = `This is the beginning of #${channelName}.`;
                messagesElement.appendChild(empty);
                return;
            }

            const channelEntries = [];
            snapshot.forEach((entry) => {
                const data = entry.data();
                const timestamp = data.timestamp?.toMillis?.() ?? 0;
                const isOwnWelcome = entry.id === "welcome-" + currentUser?.uid;
                // Older messages are hidden only for newly registered accounts.
                // Owner-pinned messages and the member's own welcome remain visible.
                if (currentUserHistoryStartMs > 0 && timestamp > 0 &&
                    timestamp < currentUserHistoryStartMs && data.pinned !== true && !isOwnWelcome) return;
                channelEntries.push(entry);
            });
            channelEntries.sort((a, b) => {
                const aTime = a.data().timestamp?.toMillis?.() ?? 0;
                const bTime = b.data().timestamp?.toMillis?.() ?? 0;
                return aTime - bTime;
            });
            const recentEntries = channelEntries.slice(-100);
            const pinnedOlderEntries = currentUserHistoryStartMs > 0
                ? channelEntries.filter(entry => entry.data().pinned === true &&
                    (entry.data().timestamp?.toMillis?.() ?? 0) < currentUserHistoryStartMs)
                : [];
            const entriesToRender = [...new Map([...pinnedOlderEntries, ...recentEntries].map(entry => [entry.id, entry])).values()]
                .sort((a, b) => (a.data().timestamp?.toMillis?.() ?? 0) - (b.data().timestamp?.toMillis?.() ?? 0));
            if (!entriesToRender.length) {
                const empty = document.createElement("p");
                empty.className = "channel-empty";
                empty.textContent = `This is the beginning of #${channelName}.`;
                messagesElement.appendChild(empty);
                return;
            }
            entriesToRender.forEach((entry) => {
                const data = entry.data();

                const message = document.createElement("article");
                message.className = "message";

                // Welcome posts remain system announcements; member names are clickable.
                const isSystemWelcome = entry.id.startsWith("welcome-");
                const authorName = isSystemWelcome ? "Diamond Lounge" : (data.username || "Member");
                const author = makeClickableMemberName(data.uid, authorName, isSystemWelcome);
                message.append(author, document.createTextNode(": "));
                appendRichMessageText(message, data.text || "", isSystemWelcome ? data.uid : null);
                if (!isSystemWelcome) addChatReplyControl(message, data, entry.id, "public");
                if (!isSystemWelcome && isDiamondLoungeOwner()) addChatPinControl(message, data, entry.ref, "public");

                messagesElement.appendChild(message);
            });

            messagesElement.scrollTop = messagesElement.scrollHeight;
        },
        (error) => {
            console.error("Channel listener failed:", error);

            messagesElement.textContent =
                error.code === "failed-precondition"
                    ? "This channel requires a Firestore index."
                    : error.code === "permission-denied"
                        ? "Firestore denied channel access. Publish the updated rules."
                        : "Messages could not load.";
        }
    );
}

function handleDiamondBotCommand(rawCommand) {
    const command = rawCommand.trim().toLowerCase().replace(/\\s+/g, " ");
    if (!command.startsWith("/diamond")) return false;

    const parts = command.split(" ");
    const action = parts[1] || "help";
    const replies = {
        help: "Commands: /diamond help · /diamond status · /diamond join · /diamond leave · /diamond play · /diamond stop",
        status: "Command system is active. Voice runtime is not connected yet, so DIAMOND BOT is not currently in a voice channel.",
        join: "Voice joining is not available yet. The real-time voice bot runtime still needs to be connected; no fake participant will be shown.",
        leave: "DIAMOND BOT is not connected to a voice channel.",
        play: "Playback is unavailable until the real DIAMOND BOT voice runtime is connected.",
        stop: "There is no DIAMOND BOT audio session running."
    };
    const reply = replies[action] || "I don't recognize that command. Try /diamond help.";
    const message = document.createElement("article");
    message.className = "message diamond-bot-command-reply";
    const author = document.createElement("strong");
    author.textContent = "💎 DIAMOND BOT";
    const body = document.createElement("span");
    body.textContent = ": " + reply;
    message.append(author, body);
    messagesElement?.appendChild(message);
    if (messagesElement) messagesElement.scrollTop = messagesElement.scrollHeight;
    input.value = "";
    clearChatReply("public");
    input.focus();
    return true;
}

async function sendMessage() {
    if (!currentUser || isGuestAccount() || !input || !sendButton || !activeTextChannel) return;

    const text = input.value.trim();
    if (!text) return;
    if (handleDiamondBotCommand(text)) return;

    sendButton.disabled = true;

    try {
        await addDoc(collection(db, "messages"), {
            uid: currentUser.uid,
            username: (currentUser.displayName || "Member").slice(0, 30),
            channelId: activeTextChannel,
            text: text.slice(0, 2000),
            ...(activeChatReply?.scope === "public" ? { replyTo: activeChatReply.target } : {}),
            timestamp: serverTimestamp()
        });

        input.value = "";
        clearChatReply("public");
        input.focus();
    } catch (error) {
        console.error("Message send failed:", error);

        alert(
            error.code === "permission-denied"
                ? "Firestore denied this message. Publish the updated rules."
                : "Message could not be sent."
        );
    } finally {
        sendButton.disabled = false;
    }
}

messageForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendMessage();
});

// ==================================================
// DIRECT MESSAGES
// ==================================================

function showDirectMessages() {
    if (!currentUser) return;
    placeProfileCardInVisibleSidebar(false);
    const channelsSidebar = document.getElementById("channelsSidebar");
    if (channelsSidebar) channelsSidebar.hidden = false;

    // Prevent server listeners from lingering while viewing DMs.
    stopCreatedServerChannels();

    stopPublicMessages();
    stopDirectMessages();

    activeTextChannel = null;
    activeCreatedServerId = null;
    selectedMember = null;
    currentConversationId = null;

    if (loungeSidebar) loungeSidebar.hidden = true;
    if (dmSidebar) dmSidebar.hidden = false;

    hideMainViews();
    // Restore the original second-column layout for Direct Messages after created-server navigation was moved.
    syncCreatedServerPanelLayout();

    if (dmHomeView) dmHomeView.hidden = false;
    if (communitySidebar) communitySidebar.hidden = true;

    if (dmHomeButton) {
        dmHomeButton.classList.add("selected");
        dmHomeButton.setAttribute("aria-pressed", "true");
    }

    if (mainServerButton) {
        mainServerButton.classList.remove("selected");
        mainServerButton.setAttribute("aria-pressed", "false");
    }

    clearServerSelections();

    document.body.classList.add("dm-mode");

    if (memberSearch) {
        memberSearch.value = "";
        renderMembers();
    }
    updateCreatedServerVoiceUI();
}

dmHomeButton?.addEventListener("click", (event) => {
    event.preventDefault();

    const inDirectMessages =
        (dmHomeView && !dmHomeView.hidden) ||
        (dmConversationView && !dmConversationView.hidden);

    if (inDirectMessages) {
        showLoungeSidebar();
        showEmptyView();
    } else {
        showDirectMessages();
    }

    // Do not close the navigation drawer when switching between DM and servers.
});

const defaultServerLauncher = document.getElementById("defaultServerLauncher");
const defaultServerActionMenu = document.getElementById("defaultServerActionMenu");
const defaultServerOpenButton = document.getElementById("defaultServerOpenButton");
// Portal the floating actions to <body> so transformed/overflow-clipped
// server headers cannot trap them behind the lounge header.
if (defaultServerActionMenu && defaultServerActionMenu.parentElement !== document.body) {
    document.body.appendChild(defaultServerActionMenu);
}
function closeDefaultServerMenu() {
    if (defaultServerActionMenu) defaultServerActionMenu.hidden = true;
    mainServerButton?.setAttribute("aria-expanded", "false");
}
function positionDefaultServerMenu() {
    if (!defaultServerActionMenu || defaultServerActionMenu.hidden || !mainServerButton) return;
    const rect = mainServerButton.getBoundingClientRect();
    defaultServerActionMenu.style.left = Math.min(rect.right + 7, window.innerWidth - 112) + "px";
    defaultServerActionMenu.style.top = Math.max(8, Math.min(rect.top - 8, window.innerHeight - 112)) + "px";
}
mainServerButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const opening = Boolean(defaultServerActionMenu?.hidden);
    if (defaultServerActionMenu) defaultServerActionMenu.hidden = !opening;
    mainServerButton.setAttribute("aria-expanded", String(opening));
    if (opening) positionDefaultServerMenu();
});
// Handle radial actions in the capture phase. This makes the choice reliable
// even when the floating menu has been portaled out of its original sidebar.
document.addEventListener("click", event => {
    const action = event.target instanceof Element
        ? event.target.closest("#defaultServerOpenButton, #diamondAssistantButton")
        : null;
    if (!action) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    closeDefaultServerMenu();

    if (action.id === "defaultServerOpenButton") {
        window.openTextChannel?.("general");
        mainServerButton?.classList.add("selected");
        mainServerButton?.setAttribute("aria-pressed", "true");
        return;
    }

    // Open directly rather than toggling the assistant button's click state.
    window.openDiamondAssistant?.();
}, true);
document.addEventListener("click", (event) => {
    if (!defaultServerActionMenu?.hidden &&
        !defaultServerLauncher?.contains(event.target) &&
        !defaultServerActionMenu?.contains(event.target)) closeDefaultServerMenu();
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDefaultServerMenu();
});
window.addEventListener("resize", positionDefaultServerMenu);
window.addEventListener("scroll", positionDefaultServerMenu, true);

function loadMembers() {
    if (!dmMemberList || !currentUser) return;
    stopMemberListener();
    dmConversationUids = new Set();
    dmConversationMessageUids = new Set();
    try {
        const saved = JSON.parse(localStorage.getItem(`diamond-dm-pinned:${currentUser.uid}`) || "[]");
        dmPinnedContactUids = new Set(Array.isArray(saved) ? saved.filter(uid => typeof uid === "string" && uid) : []);
    } catch { dmPinnedContactUids = new Set(); }
    dmConversationDirectoryVersion++;
    const stops = [];
    stopVoiceInviteListener?.();
    stopVoiceInviteListener = onSnapshot(
        query(collection(db, "voiceInvites"), where("recipientUid", "==", currentUser.uid)),
        snapshot => {
            pendingVoiceInvites = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
            renderVoiceInviteNotifications();
        },
        error => console.error("Voice invitation notifications failed:", error)
    );
    const refresh = () => {
        renderMembers();
        if (memberSearch?.value.trim()) renderDmMemberSuggestions();
    };

    // Account-level contact records are authoritative across browsers/devices.
    // Migrate the prior browser-only contact list once, without re-importing
    // contacts that a member later deliberately clears.
    const legacyPinnedContacts = new Set(dmPinnedContactUids);
    let legacyContactsMigrated = false;
    stops.push(onSnapshot(collection(db, "dmContacts", currentUser.uid, "members"), snapshot => {
        const accountContacts = new Set(snapshot.docs.map(entry => entry.id));
        if (!legacyContactsMigrated) {
            legacyContactsMigrated = true;
            legacyPinnedContacts.forEach(uid => {
                if (uid && !accountContacts.has(uid)) {
                    setDoc(doc(db, "dmContacts", currentUser.uid, "members", uid), {
                        ownerUid: currentUser.uid,
                        memberUid: uid,
                        updatedAt: serverTimestamp()
                    }, { merge: true }).catch(error => console.warn("Legacy contact migration failed:", uid, error));
                    accountContacts.add(uid);
                }
            });
            legacyPinnedContacts.clear();
        }
        dmPinnedContactUids = new Set([...dmPinnedContactUids, ...accountContacts]);
        persistDmPinnedContacts();
        refresh();
    }, error => {
        console.error("Account DM contacts failed:", error);
        if (dmStatus) {
            dmStatus.textContent = "Your saved contacts could not sync (" + (error.code || "permission error") + ").";
            dmStatus.classList.add("error");
        }
    }));
    const applyMemberDirectory = snapshot => {
        members = [];
        snapshot.forEach(entry => {
            const data = entry.data() || {};
            const uid = String(data.uid || entry.id || "");
            const displayName = String(data.displayName || data.fullName || data.username || data.name || "").trim();
            if (uid && displayName) {
                members.push({
                    uid, displayName,
                    fullName: String(data.fullName || data.name || displayName),
                    username: String(data.username || data.handle || ""),
                    email: String(data.email || ""),
                    photoURL: String(data.picture || data.photoURL || data.photoUrl || data.avatarURL || data.avatarUrl || data.profilePictureUrl || data.profileImageUrl || data.avatar || "")
                });
            }
        });
        // Keep the signed-in member in autocomplete. Prefer the Firestore
        // profile (which contains the app display name), then Auth as fallback.
        const ownProfile = members.find(member => member.uid === currentUser.uid);
        members = members.filter(member => member.uid !== currentUser.uid);
        const ownDisplayName = String(
            ownProfile?.displayName ||
            currentUser.displayName ||
            document.getElementById("profileName")?.textContent ||
            document.getElementById("profileDisplayName")?.value ||
            ""
        ).trim();
        if (ownDisplayName) {
            members.push({
                ...(ownProfile || {}),
                uid: currentUser.uid,
                displayName: ownDisplayName,
                fullName: ownProfile?.fullName || ownDisplayName,
                username: ownProfile?.username || ownDisplayName,
                email: ownProfile?.email || String(currentUser.email || ""),
                photoURL: ownProfile?.photoURL || String(currentUser.photoURL || "")
            });
        }
        members.sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }));
        refresh();
    };

    // Seed autocomplete with a one-time read immediately; the live listener below
    // then keeps the directory current. This also avoids an empty search cache while
    // the realtime listener is still establishing its first snapshot.
    let liveDirectoryReceived = false;
    getDocs(collection(db, "users")).then(snapshot => {
        if (!liveDirectoryReceived) applyMemberDirectory(snapshot);
    }).catch(error => console.error("Initial member directory read failed:", error));

    // Read the full directory and normalize legacy records as well as current profiles.
    stops.push(onSnapshot(collection(db, "users"), snapshot => {
        liveDirectoryReceived = true;
        applyMemberDirectory(snapshot);
    }, error => {
        console.error("Member directory failed:", error);
        if (!members.length) {
            dmMemberList.textContent = "Member search could not load.";
            if (memberSearch?.value.trim()) renderDmMemberSuggestions();
        }
    }));

    stops.push(onSnapshot(query(collection(db, "friendRequests"), where("recipientUid", "==", currentUser.uid)), snapshot => {
        dmGlobalFriendRequests = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        syncDmIncomingFriendRequests();
        refresh();
    }, error => {
        console.error("Incoming friend requests failed:", error);
        if(dmStatus){dmStatus.textContent="Incoming friend requests failed: "+(error.code||error.message||"unknown Firestore error")+". The request cannot appear until this is fixed.";dmStatus.classList.add("error");}
        refresh();
    }));

    // Recipient-owned inbox is the reliable delivery path; keep the shared
    // collection listener above for legacy requests during migration.
    stops.push(onSnapshot(collection(db, "friendRequestInbox", currentUser.uid, "requests"), snapshot => {
        dmInboxFriendRequests = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        syncDmIncomingFriendRequests();
        refresh();
    }, error => {
        console.error("Recipient friend-request inbox failed:", error);
        if(dmStatus){dmStatus.textContent="Friend request inbox failed: "+(error.code||error.message||"unknown Firestore error")+".";dmStatus.classList.add("error");}
        refresh();
    }));

    stops.push(onSnapshot(query(collection(db, "dmRequests"), where("recipientUid", "==", currentUser.uid)), snapshot => {
        dmIncomingDmRequests = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        refresh();
    }, error => {
        console.error("Incoming DM requests failed:", error);
        if(dmStatus){dmStatus.textContent="DM request inbox failed ("+(error.code||"permission error")+").";dmStatus.classList.add("error");}
        refresh();
    }));

    stops.push(onSnapshot(query(collection(db, "friendRequests"), where("senderUid", "==", currentUser.uid)), snapshot => {
        const serverOutgoing = snapshot.docs.map(entry => entry.data().recipientUid).filter(Boolean);
        // Keep pending requests separate from ordinary pinned DM contacts.
        dmOutgoingFriendUids = new Set(serverOutgoing);
        serverOutgoing.forEach(pinDmContact);
        refresh();
    }, error => {
        console.error("Outgoing friend requests failed:", error);
        if(dmStatus){dmStatus.textContent="Sent friend requests failed: "+(error.code||error.message||"unknown Firestore error")+".";dmStatus.classList.add("error");}
        dmOutgoingFriendUids = new Set();
        refresh();
    }));

    stops.push(onSnapshot(query(collection(db, "friendships"), where("participants", "array-contains", currentUser.uid)), snapshot => {
        dmFriendUids = new Set();
        snapshot.forEach(entry => {
            const other = (entry.data().participants || []).find(uid => uid !== currentUser.uid);
            if (other) dmFriendUids.add(other);
        });
        refresh();
    }, error => console.error("Friend list failed:", error)));

    stops.push(onSnapshot(query(collection(db, "conversations"), where("participantUids", "array-contains", currentUser.uid)), snapshot => {
        // A conversation is an explicit shared contact relationship even before
        // the first message is sent. Derive contacts from the shared record so
        // they appear consistently on desktop and every signed-in device.
        dmConversationUids = new Set();
        snapshot.docs.forEach(entry => {
            const other = (entry.data().participantUids || []).find(uid => uid !== currentUser.uid);
            if (other) dmConversationUids.add(other);
        });
        refresh();
    }, error => console.error("DM contact list failed:", error)));

    stops.push(onSnapshot(collection(db, "dmHidden", currentUser.uid, "members"), snapshot => {
        dmHiddenUids = new Set(snapshot.docs.map(entry => entry.id));
        refresh();
    }, error => console.error("Hidden DM list failed:", error)));

    stops.push(onSnapshot(collection(db, "blocks", currentUser.uid, "members"), snapshot => {
        dmBlockedUids = new Set(snapshot.docs.map(entry => entry.id));
        refresh();
    }, error => console.error("Blocked member list failed:", error)));

    stopMembersListener = () => stops.forEach(stop => stop?.());
}

const dmMemberProfileCache = new Map();
let dmMemberMenu = null;
let dmMemberMenuEscapeHandler = null;
let dmLongPressTimer = null;
let suppressDmClick = false;

function closeDmMemberProfile() {
    document.getElementById("dlDmMemberProfile")?.remove();
}
async function openDmMemberProfile(member) {
    if (!member?.uid) return;
    // Refresh incoming requests before rendering actions so the recipient sees
    // Accept/Decline even if the realtime listener has not delivered its first update.
    if (currentUser && member.uid !== currentUser.uid) {
        try {
            const [incomingSnapshot, inboxSnapshot] = await Promise.all([
                getDocs(query(collection(db, "friendRequests"), where("recipientUid", "==", currentUser.uid))),
                getDocs(collection(db, "friendRequestInbox", currentUser.uid, "requests"))
            ]);
            dmGlobalFriendRequests = incomingSnapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
            dmInboxFriendRequests = inboxSnapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
            syncDmIncomingFriendRequests();
        } catch (error) {
            console.warn("Could not refresh incoming friend requests for profile:", error);
        }
        try {
            const directRequest = await getDoc(doc(db, "friendRequests", getConversationId(currentUser.uid, member.uid)));
            if (directRequest.exists()) {
                const data = directRequest.data() || {};
                if (data.senderUid === member.uid && data.recipientUid === currentUser.uid) {
                    dmIncomingFriendRequests = [...dmIncomingFriendRequests.filter(item => item.senderUid !== member.uid), { id: directRequest.id, ...data }];
                }
            }
        } catch (error) {
            console.warn("Could not read direct friend request:", error);
            if (dmStatus) {
                dmStatus.textContent = "Friend request status could not load (" + (error.code || "permission-denied") + ").";
                dmStatus.classList.add("error");
            }
        }
    }
    closeDmMemberMenu();
    closeDmMemberProfile();
    const overlay = document.createElement("div");
    overlay.id = "dlDmMemberProfile";
    overlay.className = "dl-dm-profile-overlay";
    overlay.setAttribute("role", "presentation");
    const panel = document.createElement("section");
    panel.className = "dl-dm-profile-card";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Member profile");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "dl-dm-profile-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close profile");
    close.addEventListener("click", closeDmMemberProfile);
    const cover = document.createElement("div");
    cover.className = "dl-dm-profile-cover";
    const avatar = document.createElement("div");
    avatar.className = "dl-dm-profile-avatar";
    const name = document.createElement("h2");
    name.textContent = member.fullName || member.displayName || "Member";
    const handle = document.createElement("p");
    handle.className = "dl-dm-profile-handle";
    handle.textContent = member.username ? "@" + member.username.replace(/^@/, "") : "Diamond Lounge member";
    const status = document.createElement("p");
    status.className = "dl-dm-profile-status";
    status.textContent = "Loading profile…";
    const badges = document.createElement("div");
    badges.className = "dl-dm-profile-badges";
    const actions = document.createElement("div");
    actions.className = "dl-dm-profile-actions";
    const isSelf = member.uid === currentUser?.uid;
    const addAction = (label, handler, className = "") => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        if (className) button.className = className;
        button.addEventListener("click", handler);
        actions.appendChild(button);
        return button;
    };
    if (!isSelf) {
        addAction("Message", () => {
            closeDmMemberProfile();
            void requestDmAccess(member);
        }, "primary");
        const incomingRequest = dmIncomingFriendRequests.find(request => request.senderUid === member.uid);
        const pairId = getConversationId(currentUser.uid, member.uid);
        if (incomingRequest) {
            let acceptRequestButton;
            acceptRequestButton = addAction("Accept Friend Request", async () => {
                acceptRequestButton.disabled = true;
                try {
                    await acceptDmFriendRequest(incomingRequest, member.uid);
                    closeDmMemberProfile();
                } catch (error) {
                    console.error("Could not accept friend request:", error);
                    acceptRequestButton.textContent = "Could Not Accept";
                    acceptRequestButton.disabled = false;
                    if (dmStatus) {
                        dmStatus.textContent = "Could not accept friend request (" + (error.code || error.message || "unknown error") + ").";
                        dmStatus.classList.add("error");
                    }
                }
            }, "primary");
            let declineRequestButton;
            declineRequestButton = addAction("Decline Friend Request", async () => {
                declineRequestButton.disabled = true;
                try {
                    await declineDmFriendRequest(incomingRequest, member.uid);
                    closeDmMemberProfile();
                } catch (error) {
                    console.error("Could not decline friend request:", error);
                    declineRequestButton.textContent = "Could Not Decline";
                    declineRequestButton.disabled = false;
                }
            }, "subtle");
        } else {
            const friendButton = addAction(
                dmFriendUids.has(member.uid) ? "Remove Friend" : (dmOutgoingFriendUids.has(member.uid) ? "Cancel Request" : "Add Friend"),
                async () => {
                    friendButton.disabled = true;
                    try {
                        if (dmFriendUids.has(member.uid)) {
                            await deleteDoc(doc(db, "friendships", pairId));
                            dmFriendUids.delete(member.uid);
                            friendButton.textContent = "Add Friend";
                        } else if (dmOutgoingFriendUids.has(member.uid)) {
                            await Promise.all([
                                deleteDoc(doc(db, "friendRequests", pairId)),
                                deleteDoc(doc(db, "friendRequestInbox", member.uid, "requests", currentUser.uid))
                            ]);
                            dmOutgoingFriendUids.delete(member.uid);
                            unpinDmContact(member.uid);
                            friendButton.textContent = "Add Friend";
                        } else {
                            const result = await sendOrAcceptDmFriendRequest(member);
                            if (result === "friends") friendButton.textContent = "Remove Friend";
                            else friendButton.textContent = "Cancel Request";
                        }
                        renderMembers();
                    } catch (error) {
                        console.error("Could not update friendship:", error);
                        friendButton.textContent = "Try Again";
                    } finally {
                        friendButton.disabled = false;
                    }
                });
        }
        const blocked = dmBlockedUids.has(member.uid);
        const blockButton = addAction(blocked ? "Unblock" : "Block", async () => {
            blockButton.disabled = true;
            try {
                const ref = doc(db, "blocks", currentUser.uid, "members", member.uid);
                if (dmBlockedUids.has(member.uid)) {
                    await deleteDoc(ref);
                    dmBlockedUids.delete(member.uid);
                    blockButton.textContent = "Block";
                } else {
                    await setDoc(ref, { uid: currentUser.uid, memberUid: member.uid, createdAt: serverTimestamp() });
                    dmBlockedUids.add(member.uid);
                    blockButton.textContent = "Unblock";
                }
            } catch (error) {
                console.error("Could not update block status:", error);
                blockButton.textContent = "Try Again";
            } finally {
                blockButton.disabled = false;
            }
        }, "subtle");
        addAction("Copy Username", async () => {
            await navigator.clipboard?.writeText(String(member.displayName || member.username || ""));
        }, "subtle");
    } else {
        addAction("Edit Profile", () => {
            closeDmMemberProfile();
            openProfileModal();
        }, "primary");
    }
    panel.append(close, cover, avatar, name, handle, badges, status, actions);
    overlay.appendChild(panel);
    overlay.addEventListener("click", event => {
        if (event.target === overlay) closeDmMemberProfile();
    });
    document.addEventListener("keydown", function onEscape(event) {
        if (event.key === "Escape" && document.getElementById("dlDmMemberProfile") === overlay) {
            closeDmMemberProfile();
            document.removeEventListener("keydown", onEscape);
        }
    });
    document.body.appendChild(overlay);
    close.focus();

    try {
        let data = dmMemberProfileCache.get(member.uid);
        if (!data || typeof data.then === "function") {
            const snapshot = await getDoc(doc(db, "users", member.uid));
            data = snapshot.exists() ? snapshot.data() : {};
            dmMemberProfileCache.set(member.uid, data);
        }
        const photo = getDmMemberPhotoUrl(data, member.photoURL || "");
        if (photo) {
            const image = document.createElement("img");
            image.src = photo;
            image.alt = "Profile picture";
            image.referrerPolicy = "no-referrer";
            avatar.replaceChildren(image);
            avatar.setAttribute("role", "button");
            avatar.setAttribute("tabindex", "0");
            avatar.setAttribute("aria-label", "View full profile picture");
            const viewPhoto = () => {
                const viewer = document.createElement("div");
                viewer.className = "dl-dm-photo-viewer";
                viewer.setAttribute("role", "dialog");
                viewer.setAttribute("aria-label", "Full profile picture");
                const large = document.createElement("img");
                large.src = photo;
                large.alt = "Full profile picture of " + String(data.displayName || member.displayName || "member");
                const closePhoto = document.createElement("button");
                closePhoto.type = "button";
                closePhoto.textContent = "×";
                closePhoto.setAttribute("aria-label", "Close picture");
                closePhoto.addEventListener("click", () => viewer.remove());
                viewer.append(large, closePhoto);
                viewer.addEventListener("click", event => { if (event.target === viewer) viewer.remove(); });
                document.body.appendChild(viewer);
            };
            avatar.addEventListener("click", viewPhoto);
            avatar.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); viewPhoto(); }
            });
            addAction("View Full Picture", viewPhoto, "subtle");
        } else {
            const image = document.createElement("img");
            image.src = "/diamond.gif";
            image.alt = "DIAMOND";
            image.className = "dl-dm-profile-brand-avatar";
            image.draggable = false;
            avatar.replaceChildren(image);
            avatar.classList.add("is-diamond-brand-avatar");
        }
        name.textContent = String(data.fullName || data.displayName || member.fullName || member.displayName || "Member");
        const username = String(data.username || data.handle || member.username || "").trim();
        handle.textContent = username ? "@" + username.replace(/^@/, "") : "Diamond Lounge member";
        const profileBadges = Array.isArray(data.badges) ? data.badges : [];
        profileBadges.slice(0, 4).forEach(value => {
            const badge = document.createElement("span");
            badge.textContent = String(value);
            badges.appendChild(badge);
        });
        status.textContent = data.bio || data.aboutMe || data.about || "Member of Diamond Lounge";
    } catch (error) {
        console.error("Member profile could not be loaded:", error);
        status.textContent = "Profile details are unavailable right now.";
        avatar.textContent = String(member.displayName || "M").trim().slice(0, 1).toUpperCase();
    }
}

function closeDmMemberMenu() {
    dmMemberMenu?.remove();
    dmMemberMenu = null;
    document.removeEventListener("pointerdown", onDmMenuOutside);
    if (dmMemberMenuEscapeHandler) {
        document.removeEventListener("keydown", dmMemberMenuEscapeHandler);
        dmMemberMenuEscapeHandler = null;
    }
}
function onDmMenuOutside(event) {
    if (dmMemberMenu && !dmMemberMenu.contains(event.target)) closeDmMemberMenu();
}
function openDmMemberMenu(member, x, y) {
    closeDmMemberMenu();
    const menu = document.createElement("div");
    menu.className = "dl-dm-member-menu";
    menu.setAttribute("role", "menu");
    const isFriend = dmFriendUids.has(member.uid);
    const hasConversation = dmConversationUids.has(member.uid);
    const isBlocked = dmBlockedUids.has(member.uid);
    const isSelf = member.uid === currentUser?.uid;
    const actions = [
        ["View Profile", "view-profile"],
        ["Copy Username", "copy-username"],
        ["Copy User ID", "copy-user-id"]
    ];
    if (!isSelf) {
        const hasIncomingRequest = dmIncomingFriendRequests.some(request => request.senderUid === member.uid);
        const hasOutgoingRequest = dmOutgoingFriendUids.has(member.uid);
        if (hasIncomingRequest) {
            actions.push(["Accept friend request", "accept-friend-request"]);
            actions.push(["Decline friend request", "decline-friend-request"]);
        } else {
            actions.push([
                isFriend ? "Remove friend" : (hasOutgoingRequest ? "Cancel friend request" : "Add friend"),
                isFriend ? "remove-friend" : (hasOutgoingRequest ? "cancel-friend-request" : "add-friend")
            ]);
        }
        actions.push(["Send DMs", "send-dm"]);
        actions.push([dmHiddenUids.has(member.uid) ? "Stop ignoring" : "Ignore", dmHiddenUids.has(member.uid) ? "unignore" : "ignore"]);
        if (hasConversation) actions.push(["Clear DMs", "clear-dms"]);
        actions.push([isBlocked ? "Unblock" : "Block", isBlocked ? "unblock" : "block"]);
        actions.push(["Report", "report"]);
    }

    actions.forEach(([label, action]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "menuitem");
        button.textContent = label;
        button.addEventListener("click", async () => {
            closeDmMemberMenu();
            try {
                const pairId = getConversationId(currentUser.uid, member.uid);
                if (action === "view-profile") {
                    await openDmMemberProfile(member);
                } else if (action === "copy-username") {
                    await navigator.clipboard?.writeText(String(member.displayName || member.username || member.fullName || ""));
                } else if (action === "copy-user-id") {
                    await navigator.clipboard?.writeText(String(member.uid || ""));
                } else if (action === "accept-friend-request" || action === "decline-friend-request") {
                    const request = dmIncomingFriendRequests.find(item => item.senderUid === member.uid);
                    if (request) {
                        if (action === "accept-friend-request") {
                            await acceptDmFriendRequest(request, member.uid);
                        } else {
                            await declineDmFriendRequest(request, member.uid);
                        }
                        renderMembers();
                        if (dmStatus) dmStatus.textContent = action === "accept-friend-request" ? "Friend request accepted." : "Friend request declined.";
                    }
                } else if (action === "add-friend") {
                    const result = await sendOrAcceptDmFriendRequest(member);
                    if (dmStatus) dmStatus.textContent = result === "friends"
                        ? "You both sent friend requests — you're now friends!"
                        : result === "incoming-pending"
                            ? "This member already sent you a request. Accept it from CONTACTS."
                            : result === "already-sent" ? "Friend request already sent." : "Friend request sent.";
                } else if (action === "remove-friend") {
                    await deleteDoc(doc(db, "friendships", pairId));
                } else if (action === "cancel-friend-request") {
                    await Promise.all([
                        deleteDoc(doc(db, "friendRequests", pairId)),
                        deleteDoc(doc(db, "friendRequestInbox", member.uid, "requests", currentUser.uid))
                    ]);
                    dmOutgoingFriendUids.delete(member.uid);
                    unpinDmContact(member.uid);
                    if (dmStatus) {
                        dmStatus.textContent = "Friend request cancelled.";
                        dmStatus.classList.remove("error");
                    }
                } else if (action === "send-dm") {
                    await deleteDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid)).catch(() => {});
                    dmHiddenUids.delete(member.uid);
                    await requestDmAccess(member);
                    renderMembers();
                } else if (action === "ignore") {
                    await setDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid), {
                        uid: currentUser.uid, memberUid: member.uid, hiddenAt: serverTimestamp()
                    });
                } else if (action === "unignore") {
                    await deleteDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid));
                } else if (action === "clear-dms") {
                    await setDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid), {
                        uid: currentUser.uid, memberUid: member.uid, hiddenAt: serverTimestamp()
                    });
                    unpinDmContact(member.uid);
                } else if (action === "block") {
                    await setDoc(doc(db, "blocks", currentUser.uid, "members", member.uid), {
                        uid: currentUser.uid, memberUid: member.uid, createdAt: serverTimestamp()
                    });
                    if (selectedMember?.uid === member.uid) {
                        stopDirectMessages();
                        if (dmMessages) dmMessages.textContent = "You blocked this member. Unblock them to continue the conversation.";
                        if (dmMessageInput) dmMessageInput.disabled = true;
                        if (dmSendButton) dmSendButton.disabled = true;
                    }
                } else if (action === "unblock") {
                    await deleteDoc(doc(db, "blocks", currentUser.uid, "members", member.uid));
                } else if (action === "report") {
                    const reason = (window.prompt("Why are you reporting this member?") || "").trim();
                    if (reason) await addDoc(collection(db, "memberReports"), {
                        reporterUid: currentUser.uid, reportedUid: member.uid,
                        reason: reason.slice(0, 500), createdAt: serverTimestamp()
                    });
                }
                if (dmStatus) {
                    const successMessages = {
                        "remove-friend": "Friend removed.",
                        "send-dm": "Private conversation opened.",
                        "ignore": "Member ignored and hidden from your Contacts list.",
                        "unignore": "Member is no longer ignored.",
                        "clear-dms": "Conversation hidden from your Direct Messages list.",
                        "block": "Member blocked.",
                        "unblock": "Member unblocked.",
                        "report": "Report submitted for review."
                    };
                    if (successMessages[action]) {
                        dmStatus.textContent = successMessages[action];
                        dmStatus.classList.remove("error");
                    }
                }
                renderMembers();
            } catch (error) {
                console.error("Member action failed:", action, error);
                if (dmStatus) {
                    dmStatus.textContent = error.code === "permission-denied"
                        ? "This action was blocked by account permissions."
                        : "Couldn't complete that member action.";
                    dmStatus.classList.add("error");
                }
            }
        });
        menu.appendChild(button);
    });
    document.body.appendChild(menu);
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + "px";
    dmMemberMenu = menu;
    dmMemberMenuEscapeHandler = event => {
        if (event.key === "Escape") closeDmMemberMenu();
    };
    document.addEventListener("keydown", dmMemberMenuEscapeHandler);
    requestAnimationFrame(() => {
        if (dmMemberMenu === menu) document.addEventListener("pointerdown", onDmMenuOutside);
    });
}
function attachDmMemberMenu(item, member) {
    item.addEventListener("contextmenu", event => {
        event.preventDefault();
        openDmMemberMenu(member, event.clientX, event.clientY);
    });
    item.addEventListener("pointerdown", event => {
        if (event.pointerType !== "touch") return;
        clearTimeout(dmLongPressTimer);
        dmLongPressTimer = setTimeout(() => {
            suppressDmClick = true;
            window.setTimeout(() => { suppressDmClick = false; }, 900);
            openDmMemberMenu(member, event.clientX, event.clientY);
        }, 550);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(type =>
        item.addEventListener(type, () => clearTimeout(dmLongPressTimer))
    );
}

const dmMemberPhotoLookupCache = new Map();

function getDmMemberPhotoUrl(profile = {}, fallback = "") {
    const candidates = [
        profile.picture, profile.photoURL, profile.photoUrl, profile.avatarURL,
        profile.avatarUrl, profile.profilePictureUrl, profile.profileImageUrl,
        profile.profilePicture, profile.profileImage, profile.photo, fallback,
        // "avatar" is usually a preset name (gold/diamond/etc.), so only accept
        // it when it is an actual URL or embedded image.
        (typeof profile.avatar === "string" && /^(https?:|data:image\/|blob:)/i.test(profile.avatar) ? profile.avatar : "")
    ];
    return String(candidates.find(value => typeof value === "string" && /^(https?:|data:image\/|blob:)/i.test(value.trim())) || "").trim();
}

function loadDmMemberPhoto(member, onPhoto) {
    if (!member?.uid || !onPhoto) return;
    const cached = getDmMemberPhotoUrl({}, member.photoURL || "");
    if (cached) { onPhoto(cached); return; }
    let request = dmMemberPhotoLookupCache.get(member.uid);
    if (!request) {
        request = getDoc(doc(db, "users", member.uid))
            .then(snapshot => snapshot.exists() ? snapshot.data() : {})
            .catch(error => { console.warn("Member profile picture lookup failed:", error); return {}; });
        dmMemberPhotoLookupCache.set(member.uid, request);
    }
    request.then(profile => {
        const photo = getDmMemberPhotoUrl(profile, member.photoURL || "");
        if (photo) {
            member.photoURL = photo;
            onPhoto(photo);
        }
    });
}

function setDmAvatarImage(avatar, photoUrl, alt = "") {
    if (!avatar || !photoUrl) return;
    const image = document.createElement("img");
    image.src = photoUrl;
    image.alt = alt;
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => {
        image.remove();
        if (!avatar.textContent.trim()) {
            avatar.textContent = "✦";
        }
    }, { once: true });
    avatar.replaceChildren(image);
}

function renderDmMemberSuggestions() {
    if (!dmMemberSuggestions || !memberSearch) return;
    const searchText = memberSearch.value.trim();
    dmMemberSuggestions.replaceChildren();
    dmSuggestionActiveIndex = -1;
    if (!searchText) {
        dmMemberSuggestions.hidden = true;
        memberSearch.setAttribute("aria-expanded", "false");
        return;
    }

    const normalizeMemberSearch = value => String(value || "")
        .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLocaleLowerCase();
    const terms = normalizeMemberSearch(searchText).split(/\s+/).filter(Boolean);
    const matches = members
        .filter(member => {
            const searchable = normalizeMemberSearch([
                member.displayName, member.username, member.email, member.fullName
            ].join(" "));
            return terms.length > 0 && terms.every(term => searchable.includes(term));
        });

    dmMemberSuggestions.hidden = false;
    memberSearch.setAttribute("aria-expanded", "true");

    if (!matches.length) {
        const empty = document.createElement("li");
        empty.className = "dm-suggestion-empty";
        empty.textContent = "No members found";
        dmMemberSuggestions.appendChild(empty);
    } else {
        matches.forEach((member, index) => {
            const item = document.createElement("li");
            item.setAttribute("role", "option");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "dm-member-suggestion";
            button.setAttribute("aria-selected", "false");
            const avatar = document.createElement("span");
            avatar.className = "dm-suggestion-avatar";
            const avatarUrl = getDmMemberPhotoUrl({}, member.photoURL || "");
            if (avatarUrl) {
                setDmAvatarImage(avatar, avatarUrl);
            } else {
                avatar.textContent = String(member.displayName || "M").trim().slice(0, 1).toUpperCase();
                loadDmMemberPhoto(member, photo => {
                    if (button.isConnected) setDmAvatarImage(avatar, photo, "Profile picture of " + (member.displayName || "member"));
                });
            }
            const copy = document.createElement("span");
            copy.className = "dm-suggestion-copy";
            const name = document.createElement("strong");
            name.textContent = member.fullName || member.displayName || "Member";
            const hint = document.createElement("small");
            const isSelf = member.uid === currentUser?.uid;
            hint.textContent = isSelf ? "Your profile" : (dmFriendUids.has(member.uid) ? "Friend · Open private message" : (dmOutgoingFriendUids.has(member.uid) ? "Friend request sent" : "Diamond Lounge member"));
            button.setAttribute("aria-label", "View profile for " + (member.fullName || member.displayName));
            copy.append(name, hint);
            button.append(avatar, copy);
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                void openDmMemberProfile(member);
            });
            item.appendChild(button);
            if (!isSelf) {
            const options = document.createElement("button");
            options.type = "button";
            options.className = "dm-suggestion-options";
            options.textContent = "⋯";
            options.title = "Member options";
            options.setAttribute("aria-label", "Options for " + member.displayName);
            options.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const rect = options.getBoundingClientRect();
                openDmMemberMenu(member, rect.right, rect.bottom);
            });
            item.appendChild(options);
            attachDmMemberMenu(item, member);
            }
            dmMemberSuggestions.appendChild(item);
        });
    }
    dmMemberSuggestions.hidden = false;
    memberSearch.setAttribute("aria-expanded", "true");
}

function renderIncomingFriendRequests() {
    const host = document.getElementById("dmFriendRequests");
    if (!host) return;
    host.replaceChildren();

    const requests = Array.isArray(dmIncomingFriendRequests) ? dmIncomingFriendRequests : [];
    const dmRequests = Array.isArray(dmIncomingDmRequests) ? dmIncomingDmRequests : [];
    const total = requests.length + dmRequests.length;
    const badge = document.getElementById("dmContactsCount");
    if (badge) { badge.textContent = total > 99 ? "99+" : String(total); badge.hidden = total === 0; }
    host.hidden = host.dataset.open !== "true";
    if (!total) {
        const empty = document.createElement("p");
        empty.className = "dm-empty dl-requests-empty";
        empty.textContent = "No pending friend or message requests.";
        host.appendChild(empty);
        return;
    }

    const heading = document.createElement("h3");
    heading.className = "section-heading";
    heading.textContent = "PENDING REQUESTS (" + total + ")";
    host.appendChild(heading);

    dmRequests.forEach(request => {
        const member = members.find(item => item.uid === request.senderUid) || { uid:request.senderUid, displayName:"Diamond Lounge member", fullName:"Diamond Lounge member", photoURL:"" };
        const row = document.createElement("article"); row.className = "dl-friend-request-row dl-dm-request-row";
        const avatar = document.createElement("span"); avatar.className = "dm-member-avatar dl-friend-request-avatar";
        const photo = getDmMemberPhotoUrl({}, member.photoURL || "");
        if (photo) setDmAvatarImage(avatar, photo); else avatar.textContent = String(member.displayName || "M").trim().slice(0,1).toUpperCase();
        const identity = document.createElement("div"); identity.className = "dl-friend-request-identity";
        const name = document.createElement("strong"); name.textContent = member.fullName || member.displayName || "Diamond Lounge member";
        const detail = document.createElement("small"); detail.textContent = "Wants to send you private messages"; identity.append(name,detail);
        const actions = document.createElement("div"); actions.className = "dl-friend-request-actions";
        const accept = document.createElement("button"); accept.type="button"; accept.className="primary"; accept.textContent="Accept";
        accept.addEventListener("click", async () => {
            accept.disabled=true;
            try {
                const conversationId=getConversationId(currentUser.uid,request.senderUid);
                const conversationRef=doc(db,"conversations",conversationId);
                const existingConversation=await getDoc(conversationRef);
                if(!existingConversation.exists()) await setDoc(conversationRef,{participantUids:[currentUser.uid,request.senderUid].sort(),createdAt:serverTimestamp()});
                await deleteDoc(doc(db,"dmRequests",conversationId));
                dmIncomingDmRequests=dmIncomingDmRequests.filter(item=>item.id!==request.id); renderMembers();
                if(dmStatus){dmStatus.textContent="Private messages are now allowed.";dmStatus.classList.remove("error");}
            } catch(error) { accept.disabled=false; if(dmStatus){dmStatus.textContent="Couldn't accept DM request ("+(error.code||"error")+").";dmStatus.classList.add("error");} }
        });
        const decline=document.createElement("button"); decline.type="button"; decline.textContent="Decline";
        decline.addEventListener("click",async()=>{decline.disabled=true;try{await deleteDoc(doc(db,"dmRequests",request.id));dmIncomingDmRequests=dmIncomingDmRequests.filter(item=>item.id!==request.id);renderMembers();}catch(error){decline.disabled=false;if(dmStatus){dmStatus.textContent="Couldn't decline DM request ("+(error.code||"error")+").";dmStatus.classList.add("error");}}});
        actions.append(accept,decline); row.append(avatar,identity,actions); host.appendChild(row);
    });

    requests.forEach(request => {
        const member = members.find(item => item.uid === request.senderUid) || {
            uid: request.senderUid,
            displayName: "Diamond Lounge member",
            fullName: "Diamond Lounge member",
            photoURL: ""
        };
        const row = document.createElement("article");
        row.className = "dl-friend-request-row";

        const avatar = document.createElement("span");
        avatar.className = "dm-member-avatar dl-friend-request-avatar";
        const avatarUrl = getDmMemberPhotoUrl({}, member.photoURL || "");
        if (avatarUrl) {
            setDmAvatarImage(avatar, avatarUrl);
        } else {
            avatar.textContent = String(member.displayName || "M").trim().slice(0, 1).toUpperCase();
        }

        const identity = document.createElement("div");
        identity.className = "dl-friend-request-identity";
        const name = document.createElement("strong");
        name.textContent = member.fullName || member.displayName || "Diamond Lounge member";
        const detail = document.createElement("small");
        detail.textContent = "Sent you a friend request";
        identity.append(name, detail);

        const actions = document.createElement("div");
        actions.className = "dl-friend-request-actions";
        const view = document.createElement("button");
        view.type = "button";
        view.textContent = "View Profile";
        view.addEventListener("click", () => void openDmMemberProfile(member));

        const accept = document.createElement("button");
        accept.type = "button";
        accept.className = "primary";
        accept.textContent = "Accept";
        accept.addEventListener("click", async () => {
            accept.disabled = true;
            try {
                const pairId = request.id;
                await acceptDmFriendRequest(request, request.senderUid);
                if (dmStatus) {
                    dmStatus.textContent = "Friend request accepted. " + (member.displayName || "This member") + " is now in your contacts.";
                    dmStatus.classList.remove("error");
                }
                renderMembers();
            } catch (error) {
                console.error("Accept friend request failed:", error);
                accept.disabled = false;
                if (dmStatus) {
                    dmStatus.textContent = "Couldn't accept this friend request (" + (error.code || "error") + ").";
                    dmStatus.classList.add("error");
                }
            }
        });

        const decline = document.createElement("button");
        decline.type = "button";
        decline.textContent = "Decline";
        decline.addEventListener("click", async () => {
            decline.disabled = true;
            try {
                await declineDmFriendRequest(request, request.senderUid);
                if (dmStatus) {
                    dmStatus.textContent = "Friend request declined.";
                    dmStatus.classList.remove("error");
                }
                renderMembers();
            } catch (error) {
                console.error("Decline friend request failed:", error);
                decline.disabled = false;
                if (dmStatus) {
                    dmStatus.textContent = "Couldn't decline this friend request (" + (error.code || "error") + ").";
                    dmStatus.classList.add("error");
                }
            }
        });

        actions.append(view, accept, decline);
        row.append(avatar, identity, actions);
        host.appendChild(row);

        // If the member directory snapshot has not arrived yet, hydrate the
        // request card directly from the sender's public profile document.
        if (!members.some(item => item.uid === request.senderUid) && request.senderUid) {
            getDoc(doc(db, "users", request.senderUid)).then(snapshot => {
                if (!snapshot.exists() || !row.isConnected) return;
                const data = snapshot.data();
                name.textContent = String(data.fullName || data.displayName || "Diamond Lounge member");
                const photo = String(data.picture || data.photoURL || data.photoUrl || data.avatarURL || data.avatarUrl || data.profilePictureUrl || data.profileImageUrl || data.avatar || "").trim();
                if (photo) {
                    const image = document.createElement("img");
                    image.src = photo;
                    image.alt = "";
                    image.referrerPolicy = "no-referrer";
                    avatar.replaceChildren(image);
                } else {
                    avatar.textContent = name.textContent.slice(0, 1).toUpperCase();
                }
                member.displayName = String(data.displayName || data.fullName || member.displayName);
                member.fullName = String(data.fullName || data.displayName || member.fullName);
                member.photoURL = photo;
            }).catch(error => console.warn("Friend-request sender profile could not load:", error));
        }
    });
}

function renderMembers() {
    renderIncomingFriendRequests();
    if (!dmMemberList) return;
    dmMemberList.replaceChildren();
    const byUid = new Map(members.map(member => [member.uid, member]));
    const incomingUids = dmIncomingFriendRequests.map(request => request.senderUid).filter(Boolean);
    const dmRequestUids = dmIncomingDmRequests.map(request => request.senderUid).filter(Boolean);
    const contactIds = [...new Set([...dmFriendUids, ...dmConversationUids, ...dmConversationMessageUids, ...incomingUids, ...dmRequestUids, ...dmOutgoingFriendUids])];
    // A locally hidden/cleared DM must never hide a live friendship or pending
    // friend request. Clearing a conversation only hides that DM entry.
    const visibleIds = contactIds.filter(uid =>
        !dmHiddenUids.has(uid) ||
        dmFriendUids.has(uid) ||
        dmIncomingFriendRequests.some(request => request.senderUid === uid) ||
        dmOutgoingFriendUids.has(uid)
    );
    const visible = visibleIds.map(uid => byUid.get(uid) || {
        uid,
        displayName: "Diamond Lounge member",
        fullName: "Diamond Lounge member",
        username: "",
        photoURL: ""
    });

    // Render a stable placeholder immediately, then hydrate the member profile.
    // A delayed or incomplete directory snapshot must never make a saved contact
    // disappear or show the empty-state message.
    visibleIds.forEach(uid => {
        if (byUid.has(uid) || dmContactProfileFetches.has(uid)) return;
        dmContactProfileFetches.add(uid);
        getDoc(doc(db, "users", uid)).then(snapshot => {
            const data = snapshot.exists() ? snapshot.data() || {} : {};
            const displayName = String(data.displayName || data.fullName || data.username || "Member").trim();
            const profile = {
                uid,
                displayName,
                fullName: String(data.fullName || data.displayName || displayName),
                username: String(data.username || data.handle || ""),
                email: String(data.email || ""),
                photoURL: String(data.picture || data.photoURL || data.photoUrl || data.avatarURL || data.avatarUrl || data.profilePictureUrl || data.profileImageUrl || data.avatar || "")
            };
            const existingIndex = members.findIndex(item => item.uid === uid);
            if (existingIndex >= 0) members[existingIndex] = { ...members[existingIndex], ...profile };
            else members.push(profile);
            renderMembers();
            if (memberSearch?.value.trim()) renderDmMemberSuggestions();
        }).catch(error => {
            console.warn("Contact profile hydration failed:", uid, error);
        }).finally(() => dmContactProfileFetches.delete(uid));
    });

    if (!visible.length) {
        const empty = document.createElement("li");
        empty.className = "dm-empty";
        empty.textContent = "No contacts yet. Search for a member above to add them or send a DM.";
        dmMemberList.appendChild(empty);
        return;
    }

    visible.forEach(member => {
        const searchResult = false;
        const item = document.createElement("li");
        item.className = "dm-member-item";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "text-channel dm-channel-entry";
        if (selectedMember?.uid === member.uid) button.classList.add("selected");

        const avatar = document.createElement("span");
        avatar.className = "dm-member-avatar";
        const avatarUrl = getDmMemberPhotoUrl({}, member.photoURL || "");
        if (avatarUrl) {
            setDmAvatarImage(avatar, avatarUrl);
        } else {
            avatar.textContent = String(member.displayName || "M").trim().slice(0, 1).toUpperCase();
        }
        avatar.setAttribute("aria-hidden", "true");
        const name = document.createElement("span");
        name.className = "dm-channel-name";
        name.textContent = member.displayName || "Member";
        const identity = document.createElement("span");
        identity.className = "dm-member-identity";
        identity.append(name);
        const incomingRequest = dmIncomingFriendRequests.find(request => request.senderUid === member.uid);
        const outgoingRequest = dmOutgoingFriendUids.has(member.uid);
        const pendingLabel = document.createElement("small");
        pendingLabel.className = "dm-contact-state";
        if(incomingRequest) pendingLabel.textContent = "Wants to be your friend · Respond";
        else if(outgoingRequest) pendingLabel.textContent = "Friend request sent · Pending";
        else if(dmFriendUids.has(member.uid)) pendingLabel.textContent = "Friend";
        if(pendingLabel.textContent) identity.append(pendingLabel);
        button.append(avatar, identity);
        button.addEventListener("click", () => {
            if (suppressDmClick) { suppressDmClick = false; return; }
            void openConversation(member);
        });
        item.appendChild(button);
        // Desktop right-click and mobile press/hold expose member actions here too.
        attachDmMemberMenu(item, member);

        // Pending friend-request controls live in the long-press/right-click menu,
        // not beside the member name, so the contact row keeps its full width.

        if (searchResult) {
            const gear = document.createElement("button");
            gear.type = "button";
            gear.className = "dm-member-options";
            gear.textContent = "⚙";
            gear.title = "Member options";
            gear.setAttribute("aria-label", "Options for " + member.displayName);
            gear.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const rect = gear.getBoundingClientRect();
                openDmMemberMenu(member, rect.right, rect.bottom);
            });
            item.appendChild(gear);
        }
        attachDmMemberMenu(item, member);
        dmMemberList.appendChild(item);

        const profilePromise = dmMemberPhotoLookupCache.get(member.uid) || getDoc(doc(db, "users", member.uid))
            .then(snapshot => snapshot.exists() ? snapshot.data() : {})
            .catch(() => ({}));
        dmMemberPhotoLookupCache.set(member.uid, profilePromise);
        profilePromise.then(profile => {
            if (!button.isConnected) return;
            const resolvedPhoto = getDmMemberPhotoUrl(profile, member.photoURL || "");
            if (resolvedPhoto) {
                member.photoURL = resolvedPhoto;
                setDmAvatarImage(avatar, resolvedPhoto, "Profile picture of " + (member.displayName || "member"));
            } else {
                const presets = {
                    gold: ["#c7a96b", "#1a1610", "G"], silver: ["#c9ccd2", "#191a1d", "S"],
                    emerald: ["#4f8a63", "#eef7f0", "E"], ruby: ["#a5535a", "#fbeeee", "R"],
                    royal: ["#5a5fa5", "#eeeffb", "V"], diamond: ["#2b2924", "#e1c98f", "✦"]
                };
                const preset = presets[profile.avatar] || presets.diamond;
                avatar.style.background = preset[0];
                avatar.style.color = preset[1];
                avatar.textContent = preset[2];
            }
            cosmeticClassNames(profile.cosmetics).forEach(className => {
                if (className.startsWith("dl-aura-") || className.startsWith("dl-frame-")) avatar.classList.add(className);
                if (className.startsWith("dl-nameplate-")) name.classList.add(className);
            });
            const badges = Array.isArray(profile.cosmetics?.badges) ? profile.cosmetics.badges : [];
            if (badges.length) {
                const rail = document.createElement("span");
                rail.className = "dl-cosmetic-badge-rail";
                badges.slice(0, 3).forEach(id => {
                    const option = PROFILE_COSMETIC_CATALOG.badges.find(entry => entry.id === id);
                    if (!option) return;
                    const chip = document.createElement("span");
                    chip.className = "dl-cosmetic-badge-chip";
                    chip.textContent = option.label || option.name || "✦";
                    chip.title = option.label || option.name || id;
                    rail.append(chip);
                });
                if (rail.childElementCount) identity.append(rail);
            }
        });
    });
}
let dmMemberSearchLookupTimer = null;
memberSearch?.addEventListener("input", () => {
    renderDmMemberSuggestions();
    renderMembers();

    // Debounced directory read keeps autocomplete working if the live listener
    // has not initialized or has gone stale on this page.
    clearTimeout(dmMemberSearchLookupTimer);
    if (!currentUser) return;
    dmMemberSearchLookupTimer = window.setTimeout(async () => {
        try {
            const snapshot = await getDocs(collection(db, "users"));
            const directory = snapshot.docs.map(entry => {
                const data = entry.data() || {};
                const uid = String(data.uid || entry.id || "");
                const displayName = String(data.displayName || data.fullName || data.username || data.name || "").trim();
                return uid && displayName ? {
                    uid, displayName,
                    fullName: String(data.fullName || data.name || ""),
                    username: String(data.username || data.handle || ""),
                    email: String(data.email || "")
                } : null;
            }).filter(Boolean);
            const ownProfile = directory.find(member => member.uid === currentUser.uid);
            members = directory.filter(member => member.uid !== currentUser.uid);
            const ownName = String(
                ownProfile?.displayName ||
                currentUser.displayName ||
                document.getElementById("profileName")?.textContent ||
                document.getElementById("profileDisplayName")?.value ||
                ""
            ).trim();
            if (ownName) members.push({
                ...(ownProfile || {}),
                uid: currentUser.uid,
                displayName: ownName,
                fullName: ownProfile?.fullName || ownName,
                username: ownProfile?.username || ownName,
                email: ownProfile?.email || String(currentUser.email || "")
            });
            renderDmMemberSuggestions();
            renderMembers();
        } catch (error) {
            console.error("DM member autocomplete lookup failed:", error);
        }
    }, 250);
});
function positionDmContactsPopover(host, button) {
    const rect = button.getBoundingClientRect();
    const margin = 12;
    const width = Math.min(360, Math.max(220, window.innerWidth - margin * 2));
    const maxHeight = Math.min(420, Math.floor(window.innerHeight * 0.65));
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    const belowTop = rect.bottom + 8;
    const top = belowTop + maxHeight <= window.innerHeight - margin
        ? belowTop
        : Math.max(margin, rect.top - maxHeight - 8);
    host.style.position = "fixed";
    host.style.left = left + "px";
    host.style.top = top + "px";
    host.style.width = width + "px";
    host.style.maxHeight = maxHeight + "px";
    host.style.overflowY = "auto";
    host.style.zIndex = "15000";
}

function closeDmContactsPopover() {
    const host = document.getElementById("dmFriendRequests");
    const button = document.getElementById("dmContactsButton");
    if (!host || !button || host.dataset.open !== "true") return;
    host.dataset.open = "";
    host.hidden = true;
    button.setAttribute("aria-expanded", "false");
}

document.getElementById("dmContactsButton")?.addEventListener("click", () => {
    const host = document.getElementById("dmFriendRequests");
    const button = document.getElementById("dmContactsButton");
    if (!host || !button) return;
    const opening = host.dataset.open !== "true";
    host.dataset.open = opening ? "true" : "";
    button.setAttribute("aria-expanded", String(opening));
    renderIncomingFriendRequests();
    if (opening && !host.hidden) positionDmContactsPopover(host, button);
});

document.addEventListener("pointerdown", event => {
    if (event.target instanceof Element &&
        !event.target.closest("#dmFriendRequests") &&
        !event.target.closest("#dmContactsButton")) {
        closeDmContactsPopover();
    }
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeDmContactsPopover();
});

memberSearch?.addEventListener("keydown", event => {
    if (!dmMemberSuggestions || dmMemberSuggestions.hidden) return;
    const options = [...dmMemberSuggestions.querySelectorAll(".dm-member-suggestion")];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!options.length) return;
        dmSuggestionActiveIndex = (dmSuggestionActiveIndex + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        options.forEach((option, index) => {
            option.setAttribute("aria-selected", String(index === dmSuggestionActiveIndex));
            option.classList.toggle("active", index === dmSuggestionActiveIndex);
        });
    } else if (event.key === "Enter" && options.length) {
        event.preventDefault();
        options[Math.max(0, dmSuggestionActiveIndex)]?.click();
    } else if (event.key === "Escape") {
        dmMemberSuggestions.hidden = true;
        memberSearch.setAttribute("aria-expanded", "false");
    }
});
document.addEventListener("pointerdown", event => {
    if (event.target instanceof Node && !event.target.closest(".dm-search-wrap") && dmMemberSuggestions) {
        dmMemberSuggestions.hidden = true;
        memberSearch?.setAttribute("aria-expanded", "false");
    }
});

async function acceptDmFriendRequest(request, senderUid) {
    if (!currentUser?.uid || !senderUid || senderUid === currentUser.uid) throw new Error("Invalid friend request.");
    const pairId = getConversationId(currentUser.uid, senderUid);
    const requestRef = doc(db, "friendRequests", pairId);
    const inboxRef = doc(db, "friendRequestInbox", currentUser.uid, "requests", senderUid);
    const friendshipRef = doc(db, "friendships", pairId);

    await runTransaction(db, async transaction => {
        const [requestSnapshot, inboxSnapshot, friendshipSnapshot] = await Promise.all([
            transaction.get(requestRef), transaction.get(inboxRef), transaction.get(friendshipRef)
        ]);
        const data = requestSnapshot.exists() ? requestSnapshot.data() : (inboxSnapshot.exists() ? inboxSnapshot.data() : null);
        if (!data || data.senderUid !== senderUid || data.recipientUid !== currentUser.uid) {
            if (!friendshipSnapshot.exists()) throw new Error("This friend request is no longer available.");
        } else if (!friendshipSnapshot.exists()) {
            transaction.set(friendshipRef, {
                participants: [currentUser.uid, senderUid].sort(),
                initiatedBy: currentUser.uid,
                createdAt: serverTimestamp()
            });
        }
        if (requestSnapshot.exists()) transaction.delete(requestRef);
        if (inboxSnapshot.exists()) transaction.delete(inboxRef);
    });

    dmIncomingFriendRequests = dmIncomingFriendRequests.filter(item => item.senderUid !== senderUid);
    dmGlobalFriendRequests = dmGlobalFriendRequests.filter(item => item.senderUid !== senderUid);
    dmInboxFriendRequests = dmInboxFriendRequests.filter(item => item.senderUid !== senderUid);
    dmFriendUids.add(senderUid);
    dmOutgoingFriendUids.delete(senderUid);
    pinDmContact(senderUid);
    renderMembers();
}

async function declineDmFriendRequest(request, senderUid) {
    if (!currentUser?.uid || !senderUid) throw new Error("Invalid friend request.");
    const pairId = getConversationId(currentUser.uid, senderUid);
    await Promise.all([
        deleteDoc(doc(db, "friendRequests", pairId)),
        deleteDoc(doc(db, "friendRequestInbox", currentUser.uid, "requests", senderUid))
    ]);
    dmIncomingFriendRequests = dmIncomingFriendRequests.filter(item => item.senderUid !== senderUid);
    dmGlobalFriendRequests = dmGlobalFriendRequests.filter(item => item.senderUid !== senderUid);
    dmInboxFriendRequests = dmInboxFriendRequests.filter(item => item.senderUid !== senderUid);
    renderMembers();
}

async function sendOrAcceptDmFriendRequest(member) {
    if (!currentUser || !member?.uid || member.uid === currentUser.uid) throw new Error("Choose another member.");
    if (dmFriendUids.has(member.uid)) return "friends";

    const pairId = getConversationId(currentUser.uid, member.uid);
    const requestRef = doc(db, "friendRequests", pairId);
    const inboxRef = doc(db, "friendRequestInbox", member.uid, "requests", currentUser.uid);
    const friendshipRef = doc(db, "friendships", pairId);
    let outcome = "sent";

    await runTransaction(db, async transaction => {
        const ownInboxRef = doc(db, "friendRequestInbox", currentUser.uid, "requests", member.uid);
        const [requestSnapshot, recipientInboxSnapshot, ownInboxSnapshot, friendshipSnapshot] = await Promise.all([
            transaction.get(requestRef),
            transaction.get(inboxRef),
            transaction.get(ownInboxRef),
            transaction.get(friendshipRef)
        ]);
        if (friendshipSnapshot.exists()) { outcome = "friends"; return; }
        if (requestSnapshot.exists()) {
            const request = requestSnapshot.data() || {};
            if (request.senderUid === currentUser.uid && request.recipientUid === member.uid) {
                if (!recipientInboxSnapshot.exists()) transaction.set(inboxRef, {
                    senderUid: currentUser.uid, recipientUid: member.uid, createdAt: request.createdAt || serverTimestamp()
                });
                outcome = "already-sent";
                return;
            }
            if (request.senderUid === member.uid && request.recipientUid === currentUser.uid) {
                transaction.set(friendshipRef, {
                    participants: [currentUser.uid, member.uid].sort(),
                    initiatedBy: currentUser.uid,
                    createdAt: serverTimestamp()
                });
                transaction.delete(requestRef);
                if (ownInboxSnapshot.exists()) transaction.delete(ownInboxRef);
                outcome = "friends";
                return;
            }
            throw new Error("There is already a different friend request for this pair. Refresh and try again.");
        }
        transaction.set(requestRef, {
            senderUid: currentUser.uid, recipientUid: member.uid, createdAt: serverTimestamp()
        });
        transaction.set(inboxRef, {
            senderUid: currentUser.uid, recipientUid: member.uid, createdAt: serverTimestamp()
        });
        outcome = "sent";
    });

    await deleteDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid)).catch(() => {});
    // Persist the sender's copy of the contact before reporting success. The
    // recipient gets the sender pinned by the recipient-owned inbox listener.
    await setDoc(doc(db, "dmContacts", currentUser.uid, "members", member.uid), {
        ownerUid: currentUser.uid,
        memberUid: member.uid,
        updatedAt: serverTimestamp()
    }, { merge: true });
    pinDmContact(member.uid);
    if (outcome === "friends") {
        dmFriendUids.add(member.uid);
        dmIncomingFriendRequests = dmIncomingFriendRequests.filter(item => item.senderUid !== member.uid);
        dmOutgoingFriendUids.delete(member.uid);
    } else if (outcome !== "friends") {
        dmOutgoingFriendUids.add(member.uid);
    }
    renderMembers();
    return outcome;
}
function getConversationId(firstUid, secondUid) {
    return [firstUid, secondUid].sort().join("_");
}

async function requestDmAccess(member) {
    if (!currentUser?.uid || !member?.uid || member.uid === currentUser.uid) return;
    if (dmFriendUids.has(member.uid) || dmConversationUids.has(member.uid) || dmConversationMessageUids.has(member.uid)) {
        await openConversation(member); return;
    }
    const conversationId=getConversationId(currentUser.uid,member.uid);
    const existing=await getDoc(doc(db,"dmRequests",conversationId));
    if(existing.exists()){
        const data=existing.data()||{};
        if(data.senderUid===currentUser.uid){if(dmStatus)dmStatus.textContent="Your DM request is already waiting for a response.";return;}
        if(data.recipientUid===currentUser.uid){if(dmStatus)dmStatus.textContent="This member has already requested to message you. Open CONTACTS to respond.";return;}
    }
    await setDoc(doc(db,"dmRequests",conversationId),{senderUid:currentUser.uid,recipientUid:member.uid,createdAt:serverTimestamp()});
    if(dmStatus){dmStatus.textContent="Private message request sent. You can message after it is accepted.";dmStatus.classList.remove("error");}
}

async function openConversation(member) {
    if (!currentUser || !member?.uid) return;
    pinDmContact(member.uid);
    setMobileSidebar(false);

    stopDirectMessages();

    activeCreatedServerId = null;
    selectedMember = member;
    window.dmCallContactGetter = () => selectedMember;

    currentConversationId = getConversationId(
        currentUser.uid,
        member.uid
    );

    const openingId = currentConversationId;

    hideMainViews();

    if (dmConversationView) dmConversationView.hidden = false;
    if (communitySidebar) communitySidebar.hidden = true;
    if (dmContactName) dmContactName.textContent = member.displayName;

    renderMembers();
    // Keep the sidebar open when a private conversation is selected.

    if (dmMessages) {
        dmMessages.textContent = "Opening private conversation...";
    }

    try {
        const ownBlock = await getDoc(doc(db, "blocks", currentUser.uid, "members", member.uid));
        if (ownBlock.exists()) {
            if (dmMessages) dmMessages.textContent = "You blocked this member. Unblock them from the member options to send a message.";
            if (dmMessageInput) dmMessageInput.disabled = true;
            if (dmSendButton) dmSendButton.disabled = true;
            return;
        }
        await deleteDoc(doc(db, "dmHidden", currentUser.uid, "members", member.uid)).catch(() => {});
        if (dmMessageInput) dmMessageInput.disabled = isGuestAccount();
        if (dmSendButton) dmSendButton.disabled = isGuestAccount();

        const conversationRef = doc(db, "conversations", openingId);
        await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(conversationRef);
            if (!snapshot.exists()) {
                transaction.set(conversationRef, {
                    participantUids: [currentUser.uid, member.uid],
                    createdAt: serverTimestamp()
                });
                return;
            }
            const participants = snapshot.data().participantUids;
            if (!Array.isArray(participants) ||
                !participants.includes(currentUser.uid) ||
                !participants.includes(member.uid)) {
                throw new Error("This private conversation has invalid participant records.");
            }
        });

        if (currentConversationId === openingId) {
            loadDirectMessages();
        }
    } catch (error) {
        console.error("Private conversation failed:", error);

        if (dmMessages) {
            dmMessages.textContent = error.code === "permission-denied"
                ? "Firebase denied access to this private conversation. Check the published Firestore rules."
                : (error.message || "This private conversation could not be opened.");
        }
        if (dmStatus) {
            dmStatus.textContent = error.code || error.message || "Conversation could not open.";
            dmStatus.classList.add("error");
        }
    }
}

function loadDirectMessages() {
    if (!currentConversationId || !dmMessages) return;

    stopDirectMessages();

    const privateQuery = query(
        collection(db, "conversations", currentConversationId, "messages"),
        orderBy("timestamp", "asc"),
        limitToLast(100)
    );

    stopDirectMessagesListener = onSnapshot(
        privateQuery,
        (snapshot) => {
            dmMessages.replaceChildren();

            if (snapshot.empty) {
                const empty = document.createElement("p");
                empty.className = "dm-empty";
                empty.textContent = "This is the beginning of your conversation.";

                dmMessages.appendChild(empty);
                return;
            }

            snapshot.forEach((entry) => {
                const data = entry.data();

                const message = document.createElement("article");
                message.className = "message dm-message";

                if (data.uid === currentUser?.uid) {
                    message.classList.add("own-message");
                }

                const author = makeClickableMemberName(data.uid, data.username || "Member");
                message.append(author, document.createTextNode(": "));
                appendRichMessageText(message, data.text || "");

                dmMessages.appendChild(message);
            });

            dmMessages.scrollTop = dmMessages.scrollHeight;
        },
        (error) => {
            console.error("Private message listener failed:", {
                code: error?.code || "unknown",
                message: error?.message || String(error),
                conversationId: currentConversationId,
                userId: currentUser?.uid
            });
            const detail = error?.code || error?.message || "unknown error";
            dmMessages.textContent = "Private messages could not load (" + detail + ").";
            if (dmStatus) {
                dmStatus.textContent = "Private message access failed: " + detail;
                dmStatus.classList.add("error");
            }
        }
    );
}

async function sendDirectMessage() {
    if (
        !currentUser ||
        isGuestAccount() ||
        !currentConversationId ||
        !selectedMember ||
        !dmMessageInput ||
        !dmSendButton ||
        dmSendInFlight
    ) return false;

    const text = dmMessageInput.value.trim();
    if (!text) return false;

    dmSendInFlight = true;
    dmSendButton.disabled = true;

    try {
        const blocked = await getDoc(doc(db, "blocks", currentUser.uid, "members", selectedMember.uid));
        if (blocked.exists()) {
            if (dmStatus) {
                dmStatus.textContent = "You blocked this member. Unblock them to continue.";
                dmStatus.classList.add("error");
            }
            return;
        }
        await addDoc(
            collection(db, "conversations", currentConversationId, "messages"),
            {
                uid: currentUser.uid,
                username: (currentUser.displayName || "Member").slice(0, 30),
                text: text.slice(0, 2000),
                ...(activeChatReply?.scope === "server" ? { replyTo: activeChatReply.target } : {}),
                timestamp: serverTimestamp()
            }
        );

        // Promote the conversation into Contacts only after a message really
        // succeeds. This also makes the first sent message appear immediately.
        dmConversationMessageUids.add(selectedMember.uid);
        renderMembers();
        dmMessageInput.value = "";
        if (dmStatus) {
            dmStatus.textContent = "";
            dmStatus.classList.remove("error");
        }
        dmMessageInput.focus();
        return true;
    } catch (error) {
        console.error("Private message send failed:", error);

        if (dmStatus) {
            dmStatus.textContent = error.code === "permission-denied"
                ? "Firebase denied this private message. Check the published Firestore rules."
                : "Your message could not be sent: " + (error.code || error.message || "unknown error");
            dmStatus.classList.add("error");
        }
        return false;
    } finally {
        dmSendInFlight = false;
        dmSendButton.disabled = isGuestAccount() || dmBlockedUids.has(selectedMember?.uid);
    }
}

dmMessageForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendDirectMessage();
});

// Some mobile keyboards emit Enter without reliably triggering implicit form
// submission when the visible submit control is hidden for the compact layout.
dmMessageInput?.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (typeof dmMessageForm?.requestSubmit === "function") {
        dmMessageForm.requestSubmit();
    } else {
        void sendDirectMessage();
    }
});

window.diamondAssistantSendDM = async (memberName, message) => {
    try {
        if (!currentUser || isGuestAccount()) {
            return { ok:false, message:"You must be signed in with a member account to send private messages." };
        }
        const wanted = String(memberName || "").trim().replace(/^@/, "").toLocaleLowerCase();
        const body = String(message || "").trim().slice(0, 2000);
        if (!wanted) return { ok:false, message:"Tell me the member's exact display name or username." };
        if (!body) return { ok:false, message:"The message was empty. Nothing was sent." };
        const found = members.filter(member =>
            member.uid !== currentUser.uid &&
            [member.displayName, member.fullName, member.username]
                .some(value => String(value || "").trim().replace(/^@/, "").toLocaleLowerCase() === wanted)
        );
        if (found.length !== 1) {
            return {
                ok:false,
                message:found.length
                    ? "I found more than one matching member. Please use their exact username."
                    : "I couldn't find that member. Check the spelling and make sure they're a Diamond Lounge member."
            };
        }
        const member = found[0];
        const blocked = await getDoc(doc(db, "blocks", currentUser.uid, "members", member.uid));
        if (blocked.exists()) {
            return { ok:false, message:"You have blocked this member. Unblock them before sending." };
        }
        const conversationId = getConversationId(currentUser.uid, member.uid);
        const conversationRef = doc(db, "conversations", conversationId);
        await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(conversationRef);
            if (!snapshot.exists()) {
                transaction.set(conversationRef, {
                    participantUids: [currentUser.uid, member.uid],
                    createdAt: serverTimestamp()
                });
                return;
            }
            const participants = snapshot.data().participantUids;
            if (!Array.isArray(participants) ||
                !participants.includes(currentUser.uid) ||
                !participants.includes(member.uid)) {
                throw new Error("This private conversation has invalid participant records.");
            }
        });
        await addDoc(collection(db, "conversations", conversationId, "messages"), {
            uid: currentUser.uid,
            username: String(currentUser.displayName || "Member").slice(0, 30),
            text: body,
            timestamp: serverTimestamp()
        });
        await openConversation(member);
        return { ok:true, name:member.displayName || member.username || "the member" };
    } catch (error) {
        console.error("DIAMOND private-message bridge failed:", error);
        return {
            ok:false,
            message:error?.code === "permission-denied"
                ? "Firebase denied this private message. Check the published Firestore rules and make sure neither member has blocked the other."
                : "I couldn't send that private message (" + (error?.code || error?.message || "unknown error") + "). Nothing was sent."
        };
    }
};

// ==================================================
// CREATE SERVER MODAL AND SERVER CREATION
// ==================================================

function openServerModal() {
    if (isGuestAccount()) {
        if (serverCreateStatus) serverCreateStatus.textContent = "Create a member account to create your own server.";
        return;
    }
    if (!serverModal) return;

    serverModal.hidden = false;
    document.body.classList.add("modal-open");

    requestAnimationFrame(() => serverNameInput?.focus());
}

function closeServerModal() {
    if (!serverModal || serverModal.hidden) return;

    serverModal.hidden = true;
    document.body.classList.remove("modal-open");

    createServerForm?.reset();

    if (serverCreateStatus) {
        serverCreateStatus.textContent = "";
    }
}

createServerButton?.addEventListener("click", openServerModal);
closeServerModalButton?.addEventListener("click", closeServerModal);
cancelServerCreation?.addEventListener("click", closeServerModal);

serverModal?.addEventListener("click", (event) => {
    if (event.target === serverModal) {
        closeServerModal();
    }
});

function hasCreatedServerName(name) {
    const wantedName = normalizeServerName(name);

    if (!createdServers || !wantedName) return false;

    return [...createdServers.querySelectorAll(".created-server")].some(
        (button) => normalizeServerName(button.title) === wantedName
    );
}

createServerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || isGuestAccount() || !serverNameInput || !serverVisibilityInput) {
        if (serverCreateStatus) serverCreateStatus.textContent = "Create a member account to create your own server.";
        closeServerModal();
        return;
    }

    const name = serverNameInput.value.trim();
    const normalizedName = normalizeServerName(name);

    if (name.length < 2 || name.length > 40) {
        if (serverCreateStatus) {
            serverCreateStatus.textContent =
                "Server names must be between 2 and 40 characters.";
        }
        return;
    }

    if (normalizedName === "vip-lounge") {
        if (serverCreateStatus) {
            serverCreateStatus.textContent =
                "VIP-LOUNGE is the default community and already exists.";
        }
        return;
    }

    if (hasCreatedServerName(name)) {
        if (serverCreateStatus) {
            serverCreateStatus.textContent =
                "A server with that name is already shown in your sidebar.";
        }
        return;
    }

    const createButton = document.getElementById("confirmCreateServer");

    if (createButton) {
        createButton.disabled = true;
    }

    try {
        
    
    const serverRef = await addDoc(collection(db, "servers"), {
    name,
    nameLower: normalizedName,
    visibility: serverVisibilityInput.value,
    ownerUid: currentUser.uid,
    memberUids: [currentUser.uid],
    createdAt: serverTimestamp()
});

// ================================================
// INITIALIZE SERVER ROLES
// ================================================

const serverId = serverRef.id;

const serverRolesRef = collection(db, "servers", serverId, "roles");

await Promise.all([
    setDoc(doc(serverRolesRef, "owner"), {
        name: "Owner",
        nameLower: "owner",
        permissions: ["*"],
        position: 100,
        managed: true,
        createdAt: serverTimestamp()
    }),

    setDoc(doc(serverRolesRef, "admin"), {
        name: "Admin",
        nameLower: "admin",
        permissions: [
            "viewChannels",
            "sendMessages",
            "connectVoice",
            "speak",
            "manageChannels",
            "manageEvents",
            "manageMessages",
            "manageInvites"
        ],
        position: 80,
        managed: false,
        createdAt: serverTimestamp()
    }),

    setDoc(doc(serverRolesRef, "moderator"), {
        name: "Moderator",
        nameLower: "moderator",
        permissions: [
            "viewChannels",
            "sendMessages",
            "connectVoice",
            "speak",
            "manageMessages"
        ],
        position: 50,
        managed: false,
        createdAt: serverTimestamp()
    }),

    setDoc(doc(serverRolesRef, "member"), {
        name: "Member",
        nameLower: "member",
        permissions: [
            "viewChannels",
            "sendMessages",
            "connectVoice",
            "speak"
        ],
        position: 10,
        managed: false,
        createdAt: serverTimestamp()
    })
]);

// ================================================
// INITIALIZE SERVER OWNER MEMBERSHIP
// ================================================

await setDoc(
    doc(db, "servers", serverId, "members", currentUser.uid),
    {
        uid: currentUser.uid,
        roleIds: ["owner"],
        permissions: ["*"],
        joinedAt: serverTimestamp()
    }
);

        closeServerModal();

        const server = {
            id: serverRef.id,
            name,
            visibility: serverVisibilityInput.value,
            ownerUid: currentUser.uid
        };

        if (createdServers) {
            server.button = makeServerIcon(server);
            createdServers.appendChild(server.button);
        }

        openServer(server);
    } catch (error) {
        console.error("Server creation failed:", error);

        if (serverCreateStatus) {
            serverCreateStatus.textContent =
                error.code === "permission-denied"
                    ? "Firebase rejected this. Check the servers Firestore rule."
                    : "The server could not be created.";
        }
    } finally {
        if (createButton) {
            createButton.disabled = false;
        }
    }
});

// ==================================================
// SERVER DISCOVERY — RECOMMENDED COMMUNITIES + JOIN
// ==================================================

function serverDiscoveryCreatedAt(server) {
    const value = server.createdAt;
    if (value && typeof value.toMillis === "function") return value.toMillis();
    if (value && Number.isFinite(Number(value.seconds))) return Number(value.seconds) * 1000;
    const parsed = value ? new Date(value).getTime() : 0;
    return Number.isFinite(parsed) ? parsed : 0;
}

function sortDiscoveredServers(servers, mode = "recommended") {
    const now = Date.now();
    return [...servers].sort((a, b) => {
        const aCount = Number(a.memberCount) || 0;
        const bCount = Number(b.memberCount) || 0;
        const aAge = serverDiscoveryCreatedAt(a);
        const bAge = serverDiscoveryCreatedAt(b);
        if (mode === "popular") return bCount - aCount || bAge - aAge || String(a.name).localeCompare(String(b.name));
        if (mode === "newest") return bAge - aAge || bCount - aCount || String(a.name).localeCompare(String(b.name));
        // Balanced discovery ranking: established communities get credit for size,
        // while newer communities still surface instead of being buried forever.
        const score = server => {
            const ageDays = serverDiscoveryCreatedAt(server) ? Math.max(0, (now - serverDiscoveryCreatedAt(server)) / 86400000) : 365;
            return Math.log2((Number(server.memberCount) || 0) + 1) * 2.2 + 5 / (1 + ageDays / 14);
        };
        return score(b) - score(a) || bCount - aCount || String(a.name).localeCompare(String(b.name));
    });
}

function renderServerDiscoveryRows(content, servers, searchTerm = "", filter = "recommended", options = {}) {
    const normalized = searchTerm.trim().toLowerCase();
    const visible = sortDiscoveredServers(servers
        .filter(server => filter === "owned" ? server.ownerUid === currentUser?.uid : filter === "private" ? server.visibility === "private" : server.visibility === "public")
        .filter(server => !normalized || String(server.name || "").toLowerCase().includes(normalized)), filter === "private" ? "popular" : filter === "owned" ? "newest" : filter);
    const rows = options.limit ? visible.slice(0, options.limit) : visible;
    const list = document.createElement("div");
    list.className = "dl-discovery-list";
    if (options.title) {
        const heading = sfNode("h3", options.title);
        heading.className = "dl-discovery-section-title";
        content.append(heading);
    }
    if (!rows.length) {
        const empty = sfNode("p", normalized
            ? "No servers match that search. Try another name."
            : filter === "private" ? "No private communities are listed right now." : filter === "owned" ? "You have not created any communities yet." : "No public communities are listed yet. Be the first to create one.");
        empty.className = "dl-discovery-empty";
        list.append(empty);
    }

    rows.forEach(server => {
        const row = document.createElement("article");
        row.className = "dl-discovery-card";
        const avatar = sfNode("span", String(server.name || "S").trim().charAt(0).toUpperCase());
        avatar.className = "dl-discovery-avatar";
        const details = document.createElement("div");
        details.className = "dl-discovery-details";
        const titleLine = document.createElement("div");
        titleLine.className = "dl-discovery-title-line";
        const title = sfNode("strong", server.name || "Community");
        titleLine.append(title);
        const ageDays = serverDiscoveryCreatedAt(server) ? (Date.now() - serverDiscoveryCreatedAt(server)) / 86400000 : Infinity;
        const badgeText = ageDays <= 14 ? "NEW" : (Number(server.memberCount) >= 5 ? "POPULAR" : "");
        if (badgeText) {
            const badge = sfNode("span", badgeText);
            badge.className = "dl-discovery-badge";
            titleLine.append(badge);
        }
        const meta = sfNode("small", (server.visibility === "public" ? "Public community" : "Private · approval required")
            + " · " + (server.memberCount || 0) + " members");
        const owner = sfNode("small", server.ownerName ? "Owner: " + server.ownerName : "Diamond Lounge community");
        details.append(titleLine, meta, owner);
        const action = document.createElement("button");
        action.type = "button";
        action.className = "created-server-feature-action dl-discovery-action";
        let status = server.discoveryStatus || "available";
        if (status === "member" || status === "owner") action.textContent = "Open server";
        else if (status === "pending") action.textContent = "Cancel request";
        else action.textContent = server.visibility === "public" ? "Join server" : "Request to join";
        row.append(avatar, details, action);
        list.append(row);

        action.addEventListener("click", async () => {
            if (!currentUser || isGuestAccount()) {
                alert("Create a member account to join or request access to servers.");
                return;
            }
            action.disabled = true;
            const serverRef = doc(db, "servers", server.id);
            const requestRef = doc(db, "servers", server.id, "joinRequests", currentUser.uid);
            try {
                if (status === "member" || status === "owner") {
                    content.closest("#serverFeatureDialog")?.remove();
                    const button = [...(createdServers?.querySelectorAll(".created-server") || [])]
                        .find(item => item.dataset.serverId === server.id);
                    if (button) button.click();
                    else {
                        const localServer = { ...server, button: makeServerIcon(server) };
                        createdServers?.append(localServer.button);
                        openServer(localServer);
                    }
                    return;
                }
                if (status === "pending") {
                    await deleteDoc(requestRef);
                    status = server.discoveryStatus = "available";
                    action.textContent = server.visibility === "public" ? "Join server" : "Request to join";
                    action.disabled = false;
                    action.dataset.status = "available";
                    return;
                }

                const banSnapshot = await getDoc(doc(db, "servers", server.id, "bans", currentUser.uid));
                if (banSnapshot.exists()) throw new Error("You are banned from this server.");
                const requestMarker = server.visibility === "public" ? "public-discovery" : "private-discovery";
                await setDoc(requestRef, {
                    uid: currentUser.uid,
                    inviteCode: requestMarker,
                    displayName: (currentUser.displayName || currentUser.email?.split("@")[0] || "Member").slice(0, 80),
                    createdAt: serverTimestamp()
                });

                if (server.visibility === "public") {
                    await runTransaction(db, async transaction => {
                        const [serverSnapshot, requestSnapshot, currentBan] = await Promise.all([
                            transaction.get(serverRef),
                            transaction.get(requestRef),
                            transaction.get(doc(db, "servers", server.id, "bans", currentUser.uid))
                        ]);
                        if (!serverSnapshot.exists() || !requestSnapshot.exists()) throw new Error("This server is no longer available.");
                        if (currentBan.exists()) throw new Error("You are banned from this server.");
                        const data = serverSnapshot.data();
                        if (data.visibility !== "public") throw new Error("This server is now private. Send a join request instead.");
                        const members = Array.isArray(data.memberUids) ? data.memberUids : [];
                        if (!members.includes(currentUser.uid)) {
                            transaction.update(serverRef, { memberUids: arrayUnion(currentUser.uid) });
                            transaction.set(doc(db, "servers", server.id, "members", currentUser.uid), {
                                uid: currentUser.uid,
                                displayName: (currentUser.displayName || "Member").slice(0, 80),
                                roleIds: ["member"],
                                permissions: ["viewChannels", "sendMessages", "connectVoice", "speak"],
                                joinedAt: serverTimestamp()
                            });
                        }
                        transaction.delete(requestRef);
                    });
                    status = server.discoveryStatus = "member";
                    action.textContent = "Open server";
                    action.disabled = false;
                    const localServer = { ...server, ownerUid: server.ownerUid, button: makeServerIcon(server) };
                    createdServers?.append(localServer.button);
                    content.closest("#serverFeatureDialog")?.remove();
                    openServer(localServer);
                } else {
                    status = server.discoveryStatus = "pending";
                    action.textContent = "Cancel request";
                    action.disabled = false;
                    const note = sfNode("small", "Request sent. The server owner can approve or decline it.");
                    note.className = "dl-discovery-note";
                    row.append(note);
                }
            } catch (error) {
                console.error("Server discovery action failed:", error);
                try {
                    const marker = await getDoc(requestRef);
                    if (marker.exists() && marker.data().inviteCode === "public-discovery") await deleteDoc(requestRef);
                } catch {}
                alert(error.message || (error.code === "permission-denied"
                    ? "Firestore blocked this action. Check the latest Firestore rules."
                    : "Could not complete that server action."));
                action.disabled = false;
            }
        });
    });
    content.append(list);
}

async function openServerDiscovery() {
    if (!currentUser || isGuestAccount()) {
        alert("Sign in with a member account to discover and join servers.");
        return;
    }
    const content = serverFeatureDialog("Discover servers");
    const modal = document.getElementById("serverFeatureDialog");
    if (modal) modal.dataset.dialogType = "server-discovery";
    content.append(sfNode("p", "Explore public communities, discover popular spaces, and find something new to join."));
    const controls = document.createElement("div");
    controls.className = "dl-discovery-controls";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search communities…";
    search.setAttribute("aria-label", "Search servers");
    const filter = document.createElement("select");
    filter.setAttribute("aria-label", "Sort and filter communities");
    [["recommended","Recommended"],["popular","Most popular"],["newest","New & recent"],["private","Private (request access)"]].forEach(([value,label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        filter.append(option);
    });
    controls.append(search, filter);
    content.append(controls);
    const status = sfNode("p", "Finding communities…");
    status.className = "dl-discovery-status";
    content.append(status);

    try {
        const snapshot = await getDocs(collection(db, "servers"));
        const servers = await Promise.all(snapshot.docs.map(async entry => {
            const data = entry.data();
            const memberUids = Array.isArray(data.memberUids) ? data.memberUids : [];
            let discoveryStatus = data.ownerUid === currentUser.uid ? "owner" : memberUids.includes(currentUser.uid) ? "member" : "available";
            if (discoveryStatus !== "member" && discoveryStatus !== "owner") {
                const request = await getDoc(doc(db, "servers", entry.id, "joinRequests", currentUser.uid));
                if (request.exists()) discoveryStatus = "pending";
            }
            return {
                id: entry.id,
                name: data.name || "Community",
                ownerUid: data.ownerUid || "",
                ownerName: data.ownerName || data.ownerDisplayName || "",
                visibility: data.visibility === "public" ? "public" : "private",
                memberCount: memberUids.length,
                createdAt: data.createdAt || null,
                discoveryStatus
            };
        }));
        status.remove();
        const results = document.createElement("div");
        results.className = "dl-discovery-results";
        content.append(results);
        const render = () => {
            results.replaceChildren();
            const term = search.value.trim();
            if (filter.value === "recommended" && !term) {
                // Keep discovery populated: ranked public servers are suggestions, while every
                // remaining public server stays available in Explore more. Include the owner's
                // own public servers too, and show their private servers in a separate owner-only section.
                const publicServers = servers.filter(server => server.visibility === "public");
                const ranked = sortDiscoveredServers(publicServers, "recommended");
                const featured = ranked.slice(0, 3);
                const featuredIds = new Set(featured.map(server => server.id));
                renderServerDiscoveryRows(results, featured, "", "recommended", { title: "Suggested for you" });
                renderServerDiscoveryRows(results, ranked.filter(server => !featuredIds.has(server.id)), "", "recommended", { title: "Explore more communities" });
                const ownedPrivate = servers.filter(server => server.ownerUid === currentUser?.uid && server.visibility === "private");
                if (ownedPrivate.length) renderServerDiscoveryRows(results, ownedPrivate, "", "owned", { title: "Your private communities" });
            } else {
                renderServerDiscoveryRows(results, servers, term, filter.value, {
                    title: filter.value === "popular" ? "Most popular communities" : filter.value === "newest" ? "New & recent communities" : filter.value === "private" ? "Private communities" : "Search results"
                });
            }
        };
        search.addEventListener("input", render);
        filter.addEventListener("change", render);
        render();
    } catch (error) {
        console.error("Server discovery loading failed:", error);
        status.textContent = error.code === "permission-denied"
            ? "Server discovery is blocked by Firestore rules. Publish the latest Firestore rules and try again."
            : "Could not load server listings. Please try again.";
    }
}

discoverServersButton?.addEventListener("click", openServerDiscovery);

// ==================================================
// CREATED SERVER CHANNELS AND MESSAGES
// ==================================================

function loadCreatedServerChannels(serverId) {
    if (!serverId || !createdServerTextChannels || !createdServerVoiceChannels) {
        return;
    }

    createdServerVoicePresenceStop?.();
    createdServerVoicePresenceStop = null;
    stopServerChannelsListener?.();
    stopServerChannelsListener = null;

    stopCreatedServerMessages();
    activeCreatedServerChannelId = null;
    createdServerChannels = [];

    createdServerTextChannels.replaceChildren();
    createdServerVoiceChannels.replaceChildren();

    if (createdServerMessages) {
        createdServerMessages.textContent = "Loading channels...";
    }

    const channelsRef = collection(db, "servers", serverId, "channels");

    stopServerChannelsListener = onSnapshot(
        query(channelsRef, orderBy("createdAt", "asc")),
        async (snapshot) => {
            if (activeCreatedServerId !== serverId) return;

            createdServerChannels = snapshot.docs.map((entry) => ({
                id: entry.id,
                ...entry.data()
            }));

            if (snapshot.empty) {
                try {
                    await addDoc(channelsRef, {
                        name: "general",
                        nameLower: "general",
                        type: "text",
                        createdBy: currentUser.uid,
                        createdAt: serverTimestamp()
                    });
                } catch (error) {
                    console.error("Default channel creation failed:", error);

                    if (createdServerMessages) {
                        createdServerMessages.textContent =
                            "The default channel could not be created.";
                    }
                }

                return;
            }

            renderCreatedServerChannels();

            if (pendingVoiceReturnTarget?.serverId === serverId) {
                const returnChannel = createdServerChannels.find(channel =>
                    channel.id === pendingVoiceReturnTarget.channelId && channel.type === "voice"
                );
                if (returnChannel) {
                    pendingVoiceReturnTarget = null;
                    openCreatedServerVoiceChannel(returnChannel);
                    return;
                }
            }

            if (pendingInviteChannelId || pendingInviteChannelName) {
                const invitedChannel = createdServerChannels.find(channel =>
                    (pendingInviteChannelId && channel.id === pendingInviteChannelId) ||
                    (!pendingInviteChannelId && pendingInviteChannelName &&
                        String(channel.name || "").trim().toLowerCase() === pendingInviteChannelName.trim().toLowerCase())
                );
                const expectedType = pendingInviteChannelType;
                if (invitedChannel && (!expectedType || invitedChannel.type === expectedType)) {
                    pendingInviteChannelId = null;
                    pendingInviteChannelName = null;
                    pendingInviteChannelType = null;
                    if (invitedChannel.type === "voice") openCreatedServerVoiceChannel(invitedChannel);
                    else if (invitedChannel.type === "text") openCreatedServerChannel(invitedChannel);
                    return;
                }
                // The channel snapshot is complete. Don't silently send an invitee
                // to General when the original destination is missing or mismatched.
                pendingInviteChannelId = null;
                pendingInviteChannelName = null;
                pendingInviteChannelType = null;
                if (createdServerMessages) createdServerMessages.textContent =
                    "The invited channel is no longer available. Choose another channel from the sidebar.";
                return;
            }

            const selectedChannel = createdServerChannels.find(
    (channel) =>
        channel.id === activeCreatedServerChannelId &&
        channel.type === activeCreatedServerChannelType
);

if (selectedChannel) {
                return;
            }

            const firstTextChannel = createdServerChannels.find(
                (channel) => channel.type === "text"
            );

            if (firstTextChannel) {
                openCreatedServerChannel(firstTextChannel);
            } else {
                stopCreatedServerMessages();

                activeCreatedServerChannelId = null;

                if (createdServerActiveChannel) {
                    createdServerActiveChannel.textContent = "No text channels";
                }

                if (createdServerChannelSymbol) {
                    createdServerChannelSymbol.textContent = "#";
                }

                if (createdServerMessages) {
                    createdServerMessages.textContent =
                        "This server has no text channels yet. Create one to start chatting.";
                }

                if (createdServerMessageInput) {
                    createdServerMessageInput.disabled = true;
                }

                if (createdServerSendButton) {
                    createdServerSendButton.disabled = true;
                }
            }
        },
        (error) => {
            // Ignore late errors from a server that is no longer active.
            if (activeCreatedServerId !== serverId) return;
            console.error("Server channels failed to load:", error);

            createdServerTextChannels.textContent =
                "Channels could not load.";

            createdServerVoiceChannels.textContent =
                "Channels could not load.";

            if (createdServerMessages) {
                createdServerMessages.textContent =
                    error.code === "permission-denied"
                        ? "Firebase denied channel access. Check your Firestore rules."
                        : "Channels could not load.";
            }
        }
    );
}

// Desktop channel-row actions use one capture-phase dispatcher so nested channel
// buttons cannot be swallowed by the row's channel-selection click handler.
document.addEventListener("click", event => {
    if (window.matchMedia("(max-width: 900px)").matches) return;
    const target = event.target instanceof Element ? event.target : null;
    const actionButton = target?.closest(
        "#createdServerTextChannels .created-server-text-row-actions button, " +
        "#createdServerTextChannels .created-server-voice-row-actions button"
    );
    if (!actionButton) return;
    const row = actionButton.closest(".created-server-channel-item");
    const channel = createdServerChannels.find(item => item.id === row?.dataset.channelId);
    if (!channel || !activeCreatedServerId) return;

    event.preventDefault();
    event.stopPropagation();
    const label = actionButton.getAttribute("aria-label") || "";
    if (label === "Invite to channel") void serverInviteDialog(channel);
    else if (label === "Open voice channel chat") void openCreatedServerVoiceChat(channel);
    else if (label === "Voice channel settings") void serverVoiceChannelSettings(channel);
}, true);

function renderCreatedServerChannels() {
    if (!createdServerTextChannels) return;
    createdServerSidebarVoiceStops.forEach(stop => stop?.());
    createdServerSidebarVoiceStops.clear();
    createdServerTextChannels.replaceChildren();

    const categories = createdServerChannels.filter(channel => channel.type === "category");
    const channelItems = createdServerChannels.filter(channel =>
        channel.type === "text" || channel.type === "voice"
    );
    const voices = channelItems.filter(channel => channel.type === "voice");
    const canManageChannels = currentServerCanManageChannels ||
        activeCreatedServerOwnerUid === currentUser?.uid;

    function makeChannelRow(channel) {
        const li = document.createElement("li");
        li.className = "created-server-channel-item";
        li.dataset.channelType = channel.type;
        li.dataset.channelId = channel.id;

        const button = document.createElement("button");
        button.type = "button";
        button.className = "created-server-channel-button";

        const symbol = document.createElement("span");
        symbol.className = "created-server-channel-icon";
        symbol.textContent = channel.type === "voice" ? "◖" : "#";

        const name = document.createElement("span");
        name.className = "created-server-channel-name";
        name.textContent = channel.name;

        button.append(symbol, name);
        button.classList.toggle("selected",
            channel.id === activeCreatedServerChannelId &&
            channel.type === activeCreatedServerChannelType);
        button.onclick = () => channel.type === "text"
            ? openCreatedServerChannel(channel)
            : openCreatedServerVoiceChannel(channel);
        const voiceHeader = channel.type === "voice" ? document.createElement("div") : null;
        if (voiceHeader) {
            voiceHeader.className = "created-server-voice-channel-head";
            voiceHeader.append(button);
            li.append(voiceHeader);
        } else {
            li.append(button);
        }

        if (channel.type === "text") {
            const actions = document.createElement("div");
            actions.className = "created-server-text-row-actions";

            const invite = document.createElement("button");
            invite.type = "button";
            invite.title = "Invite to channel";
            invite.setAttribute("aria-label", "Invite to channel");
            invite.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20v-1c0-3 3-5 8-5s8 2 8 5v1H4zM19 8v6m-3-3h6"/></svg>';
            invite.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void serverInviteDialog(channel);
            };

            actions.append(invite);
            li.append(actions);
        }

        if (channel.type === "voice") {
            const sidebarMembers = document.createElement("div");
            sidebarMembers.className = "created-server-voice-sidebar-members";
            sidebarMembers.setAttribute("aria-label", "People in this voice channel");
            li.append(sidebarMembers);

            const actions = document.createElement("div");
            actions.className = "created-server-voice-row-actions";

            const chat = document.createElement("button");
            chat.type = "button";
            chat.title = "Open voice channel chat";
            chat.setAttribute("aria-label", "Open voice channel chat");
            chat.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4V4z"/></svg>';
            chat.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void openCreatedServerVoiceChat(channel);
            };

            const invite = document.createElement("button");
            invite.type = "button";
            invite.title = "Invite to channel";
            invite.setAttribute("aria-label", "Invite to channel");
            invite.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20v-1c0-3 3-5 8-5s8 2 8 5v1H4zM19 8v6m-3-3h6"/></svg>';
            invite.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void serverInviteDialog(channel);
            };

            const settings = document.createElement("button");
            settings.type = "button";
            settings.title = "Voice channel settings";
            settings.setAttribute("aria-label", "Voice channel settings");
            settings.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM19 13.5l2-1.2-1-2.1-2.3.4a6.5 6.5 0 0 0-1.3-1.3l.4-2.3-2.1-1-1.2 2a6.5 6.5 0 0 0-1.8 0l-1.2-2-2.1 1 .4 2.3a6.5 6.5 0 0 0-1.3 1.3l-2.3-.4-1 2.1 2 1.2a6.5 6.5 0 0 0 0 1.8l-2 1.2 1 2.1 2.3-.4a6.5 6.5 0 0 0 1.3 1.3l-.4 2.3 2.1 1 1.2-2a6.5 6.5 0 0 0 1.8 0l1.2 2 2.1-1-.4-2.3a6.5 6.5 0 0 0 1.3-1.3l2.3.4 1-2.1-2-1.2a6.5 6.5 0 0 0 0-1.8z"/></svg>';
            settings.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void serverVoiceChannelSettings(channel);
            };

            actions.append(chat, invite, settings);
            // Keep controls attached to the channel header, never vertically centered
            // across the expanding member list beneath it.
            voiceHeader.append(actions);
        }

        return li;
    }

    function appendCategoryHeading(category) {
        const heading = document.createElement("li");
        heading.className = "created-server-category-heading";
        heading.dataset.categoryId = category.id;

        const collapseState = window.__dlCategoryCollapseState ||= new Map();
        const collapseKey = `${activeCreatedServerId}:${category.id}`;
        // New categories start collapsed after refresh; explicit user choices
        // remain in memory while the current page session is active.
        if (!collapseState.has(collapseKey)) collapseState.set(collapseKey, true);

        const arrow = document.createElement("span");
        arrow.className = "dl-category-collapse-arrow";
        arrow.textContent = "▸";

        const label = document.createElement("span");
        label.className = "created-server-category-label";
        label.textContent = category.name.toUpperCase();

        heading.append(arrow, label);

        // Category management is deliberately owner-only, not moderator-permission based.
        const isServerOwner = Boolean(
            currentUser?.uid &&
            activeCreatedServerOwnerUid &&
            activeCreatedServerOwnerUid === currentUser.uid
        );

        if (isServerOwner) {
            const actions = document.createElement("span");
            actions.className = "created-server-category-actions";

            const add = document.createElement("button");
            add.type = "button";
            add.className = "created-server-category-add";
            add.textContent = "+";
            add.title = `Add a text or voice channel to ${category.name}`;
            add.setAttribute("aria-label", `Add a channel to ${category.name}`);
            add.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void createCreatedServerChannel(null, category.id);
            };

            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "created-server-channel-delete";
            remove.textContent = "×";
            remove.title = "Delete category";
            remove.setAttribute("aria-label", `Delete category ${category.name}`);
            remove.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                void deleteCreatedServerChannel(category);
            };

            actions.append(add, remove);
            heading.append(actions);
        }

        const categoryRows = () => {
            const rows = [];
            let node = heading.nextElementSibling;
            while (node && !node.classList.contains("created-server-category-heading")) {
                if (node.classList.contains("created-server-channel-item")) rows.push(node);
                node = node.nextElementSibling;
            }
            return rows;
        };

        const setCollapsed = collapsed => {
            collapseState.set(collapseKey, collapsed);
            heading.dataset.dlCollapsed = String(collapsed);
            arrow.classList.toggle("expanded", !collapsed);
            categoryRows().forEach(row => {
                row.style.display = collapsed ? "none" : "";
            });
        };

        const initiallyCollapsed = collapseState.get(collapseKey) !== false;
        heading.dataset.dlCollapsed = String(initiallyCollapsed);
        arrow.classList.toggle("expanded", !initiallyCollapsed);

        arrow.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            setCollapsed(heading.dataset.dlCollapsed !== "true");
        });

        // Only the actual server owner receives the category context menu.
        const showCategoryMenu = event => {
            if (
                !currentUser?.uid ||
                !activeCreatedServerOwnerUid ||
                activeCreatedServerOwnerUid !== currentUser.uid
            ) return;

            event.preventDefault();
            event.stopPropagation();

            document.querySelectorAll(".dl-category-preview-menu").forEach(menu => menu.remove());

            const menu = document.createElement("div");
            menu.className = "dl-category-preview-menu";
            menu.setAttribute("role", "menu");

            const closeMenu = () => {
                menu.remove();
                document.removeEventListener("pointerdown", dismissOutside, true);
                document.removeEventListener("keydown", dismissEscape, true);
            };

            const dismissOutside = pointerEvent => {
                if (!menu.contains(pointerEvent.target)) closeMenu();
            };
            const dismissEscape = keyEvent => {
                if (keyEvent.key === "Escape") closeMenu();
            };

            const addItem = (text, action, danger = false) => {
                const item = document.createElement("button");
                item.type = "button";
                item.setAttribute("role", "menuitem");
                item.textContent = text;
                if (danger) item.classList.add("danger");
                item.addEventListener("click", clickEvent => {
                    clickEvent.stopPropagation();
                    closeMenu();
                    action();
                });
                menu.appendChild(item);
            };

            const addDivider = () => {
                const divider = document.createElement("div");
                divider.className = "dl-menu-divider";
                menu.appendChild(divider);
            };

            const allHeadings = () => [
                ...createdServerTextChannels.querySelectorAll(".created-server-category-heading")
            ];

            const setAllCollapsed = collapsed => {
                allHeadings().forEach(otherHeading => {
                    const id = otherHeading.dataset.categoryId;
                    const key = `${activeCreatedServerId}:${id}`;
                    collapseState.set(key, collapsed);
                    otherHeading.dataset.dlCollapsed = String(collapsed);
                    otherHeading.querySelector(".dl-category-collapse-arrow")
                        ?.classList.toggle("expanded", !collapsed);

                    let row = otherHeading.nextElementSibling;
                    while (row && !row.classList.contains("created-server-category-heading")) {
                        if (row.classList.contains("created-server-channel-item")) {
                            row.style.display = collapsed ? "none" : "";
                        }
                        row = row.nextElementSibling;
                    }
                });
            };

            const collapsed = heading.dataset.dlCollapsed === "true";
            addItem(collapsed ? "Expand Category" : "Collapse Category", () => {
                setCollapsed(!collapsed);
            });
            addItem("Collapse All Categories", () => setAllCollapsed(true));
            addItem("Expand All Categories", () => setAllCollapsed(false));

            addDivider();
            addItem("Copy Category ID", () => {
                if (navigator.clipboard?.writeText) navigator.clipboard.writeText(String(category.id)).catch(() => alert("Couldn't copy category ID."));
                else alert("Clipboard access is unavailable in this browser.");
            });
            addItem("Rename Category", async () => {
                const proposed = prompt("Enter a new category name:", category.name);
                if (proposed === null) return;
                const name = proposed.trim();
                if (!name || name.length > 40) { alert("Category names must be between 1 and 40 characters."); return; }
                if (categories.some(item => item.id !== category.id && String(item.name || "").trim().toLowerCase() === name.toLowerCase())) { alert("A category with that name already exists."); return; }
                try {
                    await updateDoc(doc(db, "servers", activeCreatedServerId, "channels", category.id), { name, nameLower: name.toLowerCase() });
                    category.name = name;
                    renderCreatedServerChannels();
                } catch (error) {
                    console.error("Category rename failed:", error);
                    alert(error.code === "permission-denied" ? "You do not have permission to rename this category." : "The category could not be renamed.");
                }
            });
            addItem("Create Channel", () => {
                void createCreatedServerChannel(null, category.id);
            });
            addItem("Delete Category", () => {
                void deleteCreatedServerChannel(category);
            }, true);

            document.body.appendChild(menu);
            const left = Math.max(8, Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8));
            const top = Math.max(8, Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8));
            menu.style.left = `${left}px`;
            menu.style.top = `${top}px`;

            setTimeout(() => {
                document.addEventListener("pointerdown", dismissOutside, true);
                document.addEventListener("keydown", dismissEscape, true);
            }, 0);
        };
        heading.addEventListener("contextmenu", showCategoryMenu);
        let categoryLongPressTimer = null;
        heading.addEventListener("pointerdown", event => {
            if (event.pointerType !== "touch" || !currentUser?.uid || activeCreatedServerOwnerUid !== currentUser.uid) return;
            clearTimeout(categoryLongPressTimer);
            categoryLongPressTimer = setTimeout(() => {
                heading.dataset.dlLongPressed = "true";
                showCategoryMenu({ preventDefault() {}, stopPropagation() {}, clientX: event.clientX, clientY: event.clientY });
            }, 600);
        });
        ["pointerup", "pointercancel", "pointerleave", "pointermove"].forEach(type =>
            heading.addEventListener(type, () => clearTimeout(categoryLongPressTimer))
        );
        heading.addEventListener("click", event => {
            if (heading.dataset.dlLongPressed === "true") {
                event.preventDefault();
                event.stopPropagation();
                delete heading.dataset.dlLongPressed;
            }
        }, true);

        // Preserve the collapsed state when channel snapshots re-render this list.
        createdServerTextChannels.append(heading);
        if (initiallyCollapsed) {
            let row = heading.nextElementSibling;
            while (row && !row.classList.contains("created-server-category-heading")) {
                if (row.classList.contains("created-server-channel-item")) row.style.display = "none";
                row = row.nextElementSibling;
            }
        }
    }
    // Channels without a valid category remain at the top.
    channelItems
        .filter(channel => !channel.parentCategoryId ||
            !categories.some(category => category.id === channel.parentCategoryId))
        .forEach(channel => createdServerTextChannels.append(makeChannelRow(channel)));

    // Each category now contains both # text channels and voice channels.
    categories.forEach(category => {
        appendCategoryHeading(category);
        channelItems
            .filter(channel => channel.parentCategoryId === category.id)
            .forEach(channel => {
                const row = makeChannelRow(channel);
                row.classList.add("is-categorized");
                if (window.__dlCategoryCollapseState?.get(`${activeCreatedServerId}:${category.id}`) === true) {
                    row.style.display = "none";
                }
                createdServerTextChannels.append(row);
            });
    });

    if (activeCreatedServerId) {
        voices.forEach(channel => {
            const row = [...createdServerTextChannels.querySelectorAll(".created-server-channel-item")]
                .find(item => item.dataset.channelId === channel.id);
            const strip = row?.querySelector(".created-server-voice-sidebar-members");
            const stop = strip && window.diamondWatchCreatedVoiceSidebarRoom?.(
                "cs-" + activeCreatedServerId + "-" + channel.id,
                strip
            );
            if (typeof stop === "function") {
                createdServerSidebarVoiceStops.set(channel.id, stop);
            }
        });
    }
}

// DELETE CREATED SERVER CHANNEL
async function deleteCreatedServerChannel(channel) {
    if (!currentUser || !activeCreatedServerId || !channel?.id ||
        !(await currentServerHasPermission("manageChannels"))) {
        alert("You need the Manage Channels role permission to delete channels.");
        return;
    }

    if (!confirm(`Delete the ${channel.type} channel "${channel.name}"?`)) return;
    const serverId = activeCreatedServerId;

    try {
        await deleteDoc(doc(db, "servers", serverId, "channels", channel.id));
        if (activeCreatedServerChannelId === channel.id) {
            stopCreatedServerMessages();
            activeCreatedServerChannelId = null;
            if (createdServerMessages) createdServerMessages.textContent = "Channel deleted.";
        }
    } catch (error) {
        console.error("Channel deletion failed:", error);
        alert(error.code === "permission-denied"
            ? "Firebase denied channel deletion."
            : "The channel could not be deleted.");
    }
}

// ==================================================
// OPEN CREATED SERVER TEXT CHANNEL
// ==================================================

function openCreatedServerChannel(channel) {
    if (!currentUser || !activeCreatedServerId || !channel?.id) return;
    setMobileSidebar(false);

    if (channel.type !== "text") return;

    parkCreatedServerVoiceCall();
    activeCreatedServerVoiceChannel = null;
    restoreCreatedServerVoiceMedia();
    createdServerMessages?.classList.remove("is-voice-call-view");
    document.querySelector(".created-server-chat-header")?.classList.remove("is-voice-header");
    const voiceChatButton = document.getElementById("createdServerHeaderChatButton");
    if (voiceChatButton) voiceChatButton.hidden = true;
    const membersButton = document.querySelector(".created-server-header-members");
    if (membersButton) membersButton.hidden = false;

    createdServerVoicePresenceStop?.();
    createdServerVoicePresenceStop = null;
    stopCreatedServerMessages();

    activeCreatedServerChannelId = channel.id;
    activeCreatedServerChannelType = "text";
    lastCreatedServerTextChannel = { serverId: activeCreatedServerId, channel };

    if (createdServerActiveChannel) {
        createdServerActiveChannel.textContent = channel.name;
    }

    if (createdServerChannelSymbol) {
        createdServerChannelSymbol.textContent = "#";
    }

    if (createdServerMessageInput) {
        createdServerMessageInput.disabled = isGuestAccount();
        createdServerMessageInput.placeholder = isGuestAccount()
            ? "Create an account to send messages..."
            : `Message #${channel.name}`;
    }

    if (createdServerSendButton) {
        createdServerSendButton.disabled = isGuestAccount();
    }
    if (createdServerMessageForm) createdServerMessageForm.hidden = false;
    if (createdServerMessageStatus) createdServerMessageStatus.hidden = false;

    if (createdServerMessageStatus) {
        createdServerMessageStatus.textContent = "";
        createdServerMessageStatus.className = "upload-status";
    }

    renderCreatedServerChannels();

    loadCreatedServerMessages(
        activeCreatedServerId,
        channel.id
    );
}

// ==================================================
// CREATED SERVER MESSAGE LISTENER
// ==================================================

function stopCreatedServerMessages() {
    stopCreatedServerMessagesListener?.();
    stopCreatedServerMessagesListener = null;
}

function loadCreatedServerMessages(serverId, channelId) {
    if (!createdServerMessages || !serverId || !channelId) return;

    stopCreatedServerMessages();

    createdServerMessages.textContent = "Loading messages...";

    const messagesRef = collection(
        db,
        "servers",
        serverId,
        "channels",
        channelId,
        "messages"
    );

    const messagesQuery = query(
        messagesRef,
        orderBy("timestamp", "asc")
    );

    stopCreatedServerMessagesListener = onSnapshot(
        messagesQuery,
        async (snapshot) => {
            let serverHistoryStartMs = currentUserHistoryStartMs;
            try {
                const membershipSnapshot = await getDoc(doc(db, "servers", serverId, "members", currentUser.uid));
                const joinedAt = membershipSnapshot.exists() ? membershipSnapshot.data()?.joinedAt : null;
                if (typeof joinedAt?.toMillis === "function") serverHistoryStartMs = joinedAt.toMillis();
            } catch (error) {
                console.warn("Could not read server join time; using account join time:", error);
            }
            if (
                activeCreatedServerId !== serverId ||
                activeCreatedServerChannelId !== channelId
            ) {
                return;
            }

            createdServerMessages.replaceChildren();

            const visibleEntries = [];
            snapshot.forEach(entry => {
                const data = entry.data();
                const timestamp = data.timestamp?.toMillis?.() ?? 0;
                if (serverHistoryStartMs > 0 && timestamp > 0 &&
                    timestamp < serverHistoryStartMs && data.pinned !== true) return;
                visibleEntries.push(entry);
            });
            if (serverHistoryStartMs > 0) {
                const pinnedOlderEntries = visibleEntries.filter(entry => entry.data().pinned === true &&
                    (entry.data().timestamp?.toMillis?.() ?? 0) < serverHistoryStartMs);
                const recentEntries = visibleEntries.slice(-100);
                const renderEntries = [...new Map([...pinnedOlderEntries, ...recentEntries].map(entry => [entry.id, entry])).values()]
                    .sort((a, b) => (a.data().timestamp?.toMillis?.() ?? 0) - (b.data().timestamp?.toMillis?.() ?? 0));
                visibleEntries.splice(0, visibleEntries.length, ...renderEntries);
            } else if (visibleEntries.length > 100) {
                visibleEntries.splice(0, visibleEntries.length - 100);
            }

            if (!visibleEntries.length) {
                const empty = document.createElement("p");
                empty.className = "channel-empty";
                empty.textContent = "This is the beginning of this channel.";

                createdServerMessages.appendChild(empty);
                return;
            }

            visibleEntries.forEach((entry) => {
                const data = entry.data();

                const message = document.createElement("article");
                message.className = "message";

                if (data.uid === currentUser?.uid) {
                    message.classList.add("own-message");
                }

                const author = makeClickableMemberName(data.uid, data.username || "Member");
                message.append(
                    author,
                    document.createTextNode(": "),
                    document.createTextNode(data.text || "")
                );
                addChatReplyControl(message, data, entry.id, "server");
                if (currentUser?.uid === activeCreatedServerOwnerUid) addChatPinControl(message, data, entry.ref, "server");

                createdServerMessages.appendChild(message);
            });

            createdServerMessages.scrollTop =
                createdServerMessages.scrollHeight;
        },
        (error) => {
            // Prevent a stale listener from replacing the UI after navigation.
            if (
                activeCreatedServerId !== serverId ||
                activeCreatedServerChannelId !== channelId
            ) {
                return;
            }
            console.error("Created server messages failed:", error);

            createdServerMessages.textContent =
                error.code === "permission-denied"
                    ? "Firebase denied access to messages. Check your Firestore rules."
                    : "Messages could not load.";
        }
    );
}

// ==================================================
// SEND CREATED SERVER MESSAGE
// ==================================================

async function sendCreatedServerMessage() {
    if (
        !currentUser ||
        isGuestAccount() ||
        !activeCreatedServerId ||
        !activeCreatedServerChannelId ||
        activeCreatedServerChannelType !== "text" ||
        !createdServerMessageInput ||
        !createdServerSendButton
    ) {
        return;
    }

    const text = createdServerMessageInput.value.trim();

    if (!text) return;

    const serverId = activeCreatedServerId;
    const channelId = activeCreatedServerChannelId;

    createdServerSendButton.disabled = true;

    try {
        const timeoutSnapshot = await getDoc(doc(db, "servers", serverId, "timeouts", currentUser.uid));
        const timeoutUntil = Number(timeoutSnapshot.data()?.timeoutUntil || 0);
        if (timeoutUntil > Date.now()) {
            const minutes = Math.ceil((timeoutUntil - Date.now()) / 60000);
            if (createdServerMessageStatus) {
                createdServerMessageStatus.textContent = "You are timed out in this server. Try again in about " + minutes + " minute(s).";
                createdServerMessageStatus.classList.add("error");
            }
            return;
        }
        await addDoc(
            collection(
                db,
                "servers",
                serverId,
                "channels",
                channelId,
                "messages"
            ),
            {
                uid: currentUser.uid,
                username: (
                    profileName?.textContent ||
                    currentUser.displayName ||
                    "Member"
                ).slice(0, 30),
                text: text.slice(0, 2000),
                timestamp: serverTimestamp()
            }
        );

        if (
            activeCreatedServerId === serverId &&
            activeCreatedServerChannelId === channelId
        ) {
            createdServerMessageInput.value = "";
            clearChatReply("server");
            createdServerMessageInput.focus();
        }
    } catch (error) {
        console.error("Created server message failed:", error);

        if (createdServerMessageStatus) {
            createdServerMessageStatus.textContent =
                error.code === "permission-denied"
                    ? "Firebase denied this message. Check your Firestore rules."
                    : "Your message could not be sent.";

            createdServerMessageStatus.classList.add("error");
        }
    } finally {
        if (activeCreatedServerId === serverId &&
            activeCreatedServerChannelId === channelId) {
            createdServerSendButton.disabled = false;
        }
    }
}

createdServerMessageForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendCreatedServerMessage();
});

// ==================================================
// CREATED SERVER VOICE CHANNEL DISPLAY
// ==================================================

function restoreCreatedServerVoiceMedia() {
    const voiceState = window.diamondVoiceControls?.getState?.() || {};
    // Keep active call media mounted while the member browses other views.
    if (voiceState.connected && voiceReturnTarget) return;
    const main = document.querySelector("main");
    const remoteVideoGrid = document.getElementById("remoteVideoGrid");
    const screenShareStage = document.getElementById("screenShareStage");
    if (main && remoteVideoGrid && remoteVideoGrid.parentElement !== main) {
        main.append(remoteVideoGrid);
    }
    if (main && screenShareStage && screenShareStage.parentElement !== main) {
        main.insertBefore(screenShareStage, document.getElementById("loungeView") || null);
    }
    createdServerRemoteMediaLayer?.remove();
    createdServerRemoteMediaLayer = null;
}

function placeProfileCardInVisibleSidebar(serverViewActive = false) {
    // There is exactly ONE account/profile dock for the whole dashboard.
    // Keep it in the shared sidebar and move only the Voice Connected panel
    // into that dock; never create a second card inside a server view.
    const card = document.querySelector(".profile-card");
    const panel = document.getElementById("mainVoiceConnectionPanel");
    const destination = document.getElementById("mobileSidebar");
    const desktop = window.matchMedia("(min-width: 901px)").matches;

    if (card && destination && card.parentElement !== destination) {
        destination.append(card);
    }
    if (card && panel && panel.parentElement !== card) {
        card.insertBefore(panel, card.firstChild);
    }

    const syncDockWidth = () => {
        if (!card || !desktop) return;
        const rail = document.querySelector(".servers");
        const sidebar = document.getElementById("channelsSidebar");
        const createdSidebar = serverViewActive
            ? document.querySelector("#serverView .created-server-channel-panel")
            : null;
        const edge = Math.max(
            rail?.getBoundingClientRect().right || 0,
            sidebar?.getBoundingClientRect().right || 0,
            createdSidebar?.getBoundingClientRect().right || 0
        );
        if (edge > 0) card.style.setProperty("--dl-profile-dock-width", edge + "px");
    };
    syncDockWidth();
    if (!window.__dlProfileDockResizeBound) {
        window.__dlProfileDockResizeBound = true;
        window.addEventListener("resize", () => {
            const activeCard = document.querySelector(".profile-card");
            if (!activeCard || !window.matchMedia("(min-width: 901px)").matches) return;
            const rail = document.querySelector(".servers");
            const sidebar = document.getElementById("channelsSidebar");
            const createdSidebar = document.querySelector("#serverView:not([hidden]) .created-server-channel-panel");
            const edge = Math.max(
                rail?.getBoundingClientRect().right || 0,
                sidebar?.getBoundingClientRect().right || 0,
                createdSidebar?.getBoundingClientRect().right || 0
            );
            if (edge > 0) activeCard.style.setProperty("--dl-profile-dock-width", edge + "px");
        }, { passive: true });
    }
    if (card) card.classList.toggle("voice-expanded", Boolean(panel && !panel.hidden));
}

function returnToActiveVoiceChat() {
    const state = window.diamondVoiceControls?.getState?.() || {};
    if (!state.connected && !state.joining) return;
    const target = voiceReturnTarget;
    if (!target) return;

    if (target.type === "primary") {
        window.diamondOpenPrimaryVoiceCall?.(target.channelName, target.roomId);
        return;
    }

    if (target.type === "created" && target.server?.id && target.channelId) {
        pendingVoiceReturnTarget = { serverId: target.server.id, channelId: target.channelId };
        openServer(target.server);
    }
}

function updateCreatedServerVoiceUI(state = window.diamondVoiceControls?.getState?.() || {}) {
    const panel = document.getElementById("mainVoiceConnectionPanel");
    const panelState = document.getElementById("mainVoiceConnectionState");
    const panelRoom = document.getElementById("mainVoiceConnectionRoom");
    const profileCard = document.querySelector(".profile-card");
    const connectedOrJoining = Boolean(state.connected || state.joining);

    if (panel) panel.hidden = !connectedOrJoining;
    if (profileCard) profileCard.classList.toggle(
        "voice-expanded",
        Boolean(connectedOrJoining && panel?.parentElement === profileCard)
    );
    if (panelState) panelState.textContent = state.joining && !state.connected ? "Connecting..." : "Voice Connected";
    if (panelRoom) {
        panelRoom.setAttribute("aria-label", "Return to " + (state.selectedChannel || "voice chat"));
        panelRoom.title = "Return to voice chat";
        const room = state.selectedChannel ||
            (activeCreatedServerId ? activeCreatedServerVoiceChannel?.name : primaryVoiceChannelName) ||
            "VOICE CHANNEL";
        const server = state.serverName || (activeCreatedServerId
            ? serverViewName?.textContent?.trim()
            : "VIP-LOUNGE") || "DIAMOND LOUNGE";
        panelRoom.textContent = connectedOrJoining ? room + " / " + server : "";
    }

    document.getElementById("channelsSidebar")?.classList.toggle("has-voice-connection", connectedOrJoining);
    document.querySelector(".created-server-channel-panel")
        ?.classList.toggle("has-voice-connection", connectedOrJoining);

    document.querySelectorAll('[data-voice-action="mute"]').forEach(button => {
        button.setAttribute("aria-pressed", String(Boolean(state.muted)));
        button.title = state.muted ? "Unmute microphone" : "Mute microphone";
        if (button.closest(".dl-mobile-voice-controls") && window.matchMedia("(max-width: 900px)").matches) {
            if (!button.querySelector(".dl-mobile-voice-orb")) {
                button.innerHTML = '<span class="dl-mobile-voice-orb"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg></span><span></span>';
            }
            const label = button.querySelector(":scope > span:last-child");
            if (label) label.textContent = state.muted ? "Unmute" : "Mute";
        } else if (!button.closest(".dl-mobile-voice-controls")) {
            button.textContent = state.muted ? "⊘⌄" : "♩⌄";
        }
    });
    document.querySelectorAll('[data-voice-action="deafen"]').forEach(button => {
        button.setAttribute("aria-pressed", String(Boolean(state.deafened)));
        button.title = state.deafened ? "Turn audio on" : "Deafen";
        if (button.closest(".dl-mobile-voice-controls") && window.matchMedia("(max-width: 900px)").matches) {
            if (!button.querySelector(".dl-mobile-voice-orb")) {
                button.innerHTML = '<span class="dl-mobile-voice-orb"><svg viewBox="0 0 24 24"><path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h3v7H5a2 2 0 0 1-2-2zm18 0h-3v7h1a2 2 0 0 0 2-2z"/></svg></span><span></span>';
            }
            const label = button.querySelector(":scope > span:last-child");
            if (label) label.textContent = state.deafened ? "Undeafen" : "Deafen";
        } else if (!button.closest(".dl-mobile-voice-controls")) {
            button.textContent = state.deafened ? "◉⌄" : "◖⌄";
        }
    });
    document.querySelectorAll('[data-voice-action="camera"]').forEach(button => {
        button.setAttribute("aria-pressed", String(Boolean(state.cameraOn)));
        button.title = state.cameraOn ? "Turn camera off" : "Turn camera on";
    });
    document.querySelectorAll('[data-voice-action="screen"]').forEach(button => {
        button.setAttribute("aria-pressed", String(Boolean(state.screenOn)));
        button.title = state.screenOn ? "Stop sharing screen" : "Share screen";
    });
    document.querySelectorAll(".created-server-voice-join").forEach(button => {
        button.hidden = Boolean(state.connected || state.joining);
        button.disabled = Boolean(state.joining);
        button.textContent = state.joining ? "Connecting..." : "Join Voice";
    });
    document.querySelectorAll(".created-server-voice-leave").forEach(button => {
        button.disabled = !state.connected && !state.joining;
    });
    document.querySelectorAll(".created-server-voice-call-status").forEach(callStatus => {
        callStatus.textContent = state.connected
            ? (state.muted ? "Microphone muted" : "Voice connected")
            : state.joining ? "Connecting to voice..." : "You're not connected yet";
    });
}

window.addEventListener("diamond-voice-state", event => {
    updateCreatedServerVoiceUI(event.detail || {});
});

const mainVoiceConnectionRoom = document.getElementById("mainVoiceConnectionRoom");
mainVoiceConnectionRoom?.addEventListener("click", returnToActiveVoiceChat);


function makeCreatedServerVoiceButton(action, icon, label, className = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = ("created-server-voice-tool " + className).trim();
    button.dataset.voiceAction = action;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = '<span aria-hidden="true">' + icon + '</span><small>' + label + '</small>';
    return button;
}

function openCreatedServerVoiceSettings() {
    const content = serverFeatureDialog("Settings");
    content.classList.add("dl-voice-device-settings");
    content.append(sfNode("p", "Choose the microphone you speak through and the speaker or headphones you hear voice chat from."));

    const makeDeviceControl = (labelText, id) => {
        const wrap = document.createElement("div");
        wrap.className = "dl-voice-device-field";
        const label = sfNode("label", labelText);
        label.htmlFor = id;
        const select = document.createElement("select");
        select.id = id;
        select.className = "dl-voice-device-select";
        select.disabled = true;
        select.append(new Option("Loading devices…", ""));
        wrap.append(label, select);
        content.append(wrap);
        return select;
    };
    const micSelect = makeDeviceControl("Microphone", "dlVoiceMicrophoneDevice");
    const speakerSelect = makeDeviceControl("Speaker", "dlVoiceSpeakerDevice");
    const deviceStatus = sfNode("p", "Loading available audio devices…");
    deviceStatus.className = "dl-voice-device-status";
    content.append(deviceStatus);

    const refreshDevices = async () => {
        const controls = window.diamondVoiceControls;
        if (!controls?.getAudioDevices) { deviceStatus.textContent = "Voice audio controls are still loading. Reopen Settings in a moment."; return; }
        try {
            const devices = await controls.getAudioDevices();
            micSelect.replaceChildren();
            if (!devices.inputs.length) micSelect.append(new Option("No microphone found", ""));
            devices.inputs.forEach(device => micSelect.append(new Option(device.label, device.deviceId)));
            micSelect.disabled = !devices.inputs.length;
            if (devices.microphoneInputDeviceId) micSelect.value = devices.microphoneInputDeviceId;
            else if (micSelect.options.length) micSelect.selectedIndex = 0;

            speakerSelect.replaceChildren();
            speakerSelect.append(new Option("Default speaker", ""));
            devices.outputs.filter(device => device.deviceId).forEach(device => speakerSelect.append(new Option(device.label, device.deviceId)));
            speakerSelect.disabled = !devices.supportsOutputSelection;
            speakerSelect.value = devices.speakerOutputDeviceId || "";
            if (!devices.supportsOutputSelection) {
                deviceStatus.textContent = "This browser manages speaker routing at the system level. On iPhone or iPad, use Control Center or the audio output control to switch speakers or headphones.";
            } else if (!devices.supportsOutputPermissionPicker && devices.outputs.length <= 1) {
                deviceStatus.textContent = "Only the default speaker is available to this browser.";
            } else {
                deviceStatus.textContent = "Device changes apply to your current voice connection.";
            }
        } catch (error) {
            console.warn("Could not list voice devices:", error);
            deviceStatus.textContent = "Could not load audio devices. Check browser permissions and try again.";
        }
    };

    micSelect.addEventListener("change", async () => {
        micSelect.disabled = true;
        deviceStatus.textContent = "Switching microphone…";
        try {
            await window.diamondVoiceControls?.selectMicrophoneDevice?.(micSelect.value);
            deviceStatus.textContent = "Microphone changed successfully.";
        } catch (error) {
            console.warn("Microphone selection failed:", error);
            deviceStatus.textContent = error?.name === "NotAllowedError" ? "Microphone permission was denied. Allow access in your browser settings." : (error?.message || "Could not switch microphone.");
        } finally { micSelect.disabled = false; }
    });

    speakerSelect.addEventListener("change", async () => {
        speakerSelect.disabled = true;
        deviceStatus.textContent = "Switching speaker…";
        try {
            const result = await window.diamondVoiceControls?.selectSpeakerDevice?.(speakerSelect.value);
            if (result === null) { deviceStatus.textContent = "This browser does not support selecting a speaker from the website."; }
            else deviceStatus.textContent = "Speaker changed successfully.";
        } catch (error) {
            console.warn("Speaker selection failed:", error);
            deviceStatus.textContent = error?.message || "Could not switch speaker. The browser may require device permission first.";
        } finally { speakerSelect.disabled = false; }
    });

    const deviceActions = document.createElement("div");
    deviceActions.className = "dl-voice-device-actions";
    const allowSpeaker = document.createElement("button");
    allowSpeaker.type = "button";
    allowSpeaker.className = "created-server-feature-action";
    allowSpeaker.textContent = "Allow speaker device access";
    allowSpeaker.addEventListener("click", async () => {
        try {
            const result = await window.diamondVoiceControls?.requestSpeakerDeviceAccess?.();
            if (result === null) deviceStatus.textContent = "This browser does not provide a speaker device picker.";
            else { deviceStatus.textContent = "Speaker access updated."; await refreshDevices(); }
        } catch (error) { deviceStatus.textContent = error?.message || "Speaker permission was not granted."; }
    });
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "created-server-feature-action";
    refresh.textContent = "Refresh devices";
    refresh.addEventListener("click", refreshDevices);
    deviceActions.append(allowSpeaker, refresh);
    content.append(deviceActions);
    void refreshDevices();

    const volumeLabel = sfNode("label", "Output volume");
    const volume = document.createElement("input");
    volume.type = "range";
    volume.min = "0";
    volume.max = "100";
    volume.value = String(Math.round((window.diamondVoiceControls?.getState?.().outputVolume ?? 1) * 100));
    const value = sfNode("span", volume.value + "%");
    volume.oninput = () => { value.textContent = volume.value + "%"; window.diamondVoiceControls?.setOutputVolume?.(Number(volume.value) / 100); };
    content.append(volumeLabel, volume, value);

    const social = document.createElement("button");
    social.type = "button";
    social.className = "created-server-feature-action dl-settings-social-launch";
    social.textContent = "◎  Social Apps";
    social.addEventListener("click", () => { document.getElementById("serverFeatureDialog")?.remove(); window.dispatchEvent(new CustomEvent("diamond-open-social-apps")); });
    content.append(social);
}
function openCreatedServerVoiceActivities() {
    const content = serverFeatureDialog("Apps & Activities");
    content.append(sfNode("p", "Launch the built-in activities that are available in this voice room."));

    const grid = document.createElement("div");
    grid.className = "created-server-feature-app-grid";

    const addApp = (icon, title, description, action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "created-server-feature-app";
        button.innerHTML = '<span class="created-server-feature-app-icon" aria-hidden="true"></span><span class="created-server-feature-app-copy"><strong></strong><small></small></span><span class="created-server-feature-app-arrow" aria-hidden="true">↗</span>';
        button.querySelector(".created-server-feature-app-icon").textContent = icon;
        button.querySelector("strong").textContent = title;
        button.querySelector("small").textContent = description;
        button.addEventListener("click", action);
        grid.append(button);
    };

    const close = () => document.getElementById("serverFeatureDialog")?.remove();
    addApp("▶", "Watch together", "Search YouTube videos and music or paste a link", () => {
        close();
        const launch = document.querySelector("[data-watch-launch]");
        if (launch) launch.click();
        else window.dispatchEvent(new CustomEvent("diamond-watch-launch"));
    });
    addApp("▤", "Voice channel chat", "Send messages while staying connected", () => {
        close();
        if (activeCreatedServerVoiceChannel) {
            void openCreatedServerVoiceChat(activeCreatedServerVoiceChannel);
        }
    });
    addApp("▣", "Camera", "Turn your camera on or off", () => {
        void window.diamondVoiceControls?.toggleCamera?.();
    });
    addApp("▱", "Screen share", "Share your screen with people in this room", () => {
        void window.diamondVoiceControls?.toggleScreen?.();
    });
    addApp("＋", "Invite people", "Create an invite link for this server", () => {
        if (activeCreatedServerId) serverInviteDialog();
        else if (activeCreatedServerVoiceChannel) openDefaultVoiceInvite(activeCreatedServerVoiceChannel.name, "voice");
    });

    const runVoiceControl = (label, action) => {
        const controls = window.diamondVoiceControls;
        if (!controls?.getState?.().connected) {
            window.alert("Join a voice room first to use " + label + ".");
            return;
        }
        try {
            const result = action(controls);
            if (result && typeof result.catch === "function") {
                result.catch(error => {
                    console.warn(label + " failed:", error);
                    window.alert(label + " could not be started. Check your browser permissions and try again.");
                });
            }
        } catch (error) {
            console.warn(label + " failed:", error);
            window.alert(label + " could not be started. Try again.");
        }
    };

    addApp("🎙", "Microphone", "Mute or unmute your microphone", () => {
        close();
        runVoiceControl("Microphone", controls => controls.toggleMute?.());
    });
    addApp("🔇", "Deafen", "Turn incoming voice audio on or off", () => {
        close();
        runVoiceControl("Deafen", controls => controls.toggleDeafen?.());
    });
    addApp("✋", "Raise hand", "Raise or lower your hand in this room", () => {
        close();
        runVoiceControl("Raise hand", controls => controls.toggleRaiseHand?.());
    });
    addApp("🔊", "Audio output help", "Get help choosing your speaker or headphones", () => {
        close();
        runVoiceControl("Audio output help", controls => controls.showSpeakerOutputHelp?.());
    });

    content.append(grid);
}

function closePrimaryVoiceCallView() {
    const callView = document.getElementById("loungeVoiceCallView");
    if (callView?.querySelector(".created-server-voice-call")) {
        // Park the live call DOM off-screen instead of detaching its YouTube/WebRTC
        // players. Detaching an iframe reloads the shared video on return.
        parkVoiceMediaNode(callView);
    }
    loungeView?.classList.remove("is-voice-call");
    const messages = document.getElementById("messages");
    const messageForm = document.getElementById("messageForm");
    const uploadStatus = document.getElementById("uploadStatus");
    if (messages) messages.hidden = false;
    if (messageForm) messageForm.hidden = false;
    if (uploadStatus) uploadStatus.hidden = false;
    const title = document.querySelector("#loungeView .channel-title");
    if (title?.firstChild?.nodeType === 3) title.firstChild.textContent = "# ";
    document.querySelector("#loungeView .chat-header")?.classList.remove("is-voice-header");
    updateCreatedServerVoiceUI();
}

function addMobileVoiceChrome(call, channelName) {
    // Never inject the mobile-only call overlay or its controls into the desktop voice DOM.
    if (!window.matchMedia("(max-width: 900px)").matches) return;
    if (!call || call.querySelector(".dl-mobile-voice-header")) return;
    call.classList.add("dl-mobile-voice-call");
    const header = document.createElement("div");
    header.className = "dl-mobile-voice-header";
    header.innerHTML = '<span class="dl-mobile-voice-gem" aria-hidden="true"><img src="/diamond.gif" alt=""></span><button type="button" class="dl-mobile-voice-room" aria-label="Voice channel menu"><span></span><b>⌄</b></button><span class="dl-mobile-voice-status"><i></i>Voice Chat • <strong>0</strong> in call</span><div class="dl-mobile-voice-menu" hidden role="menu"><div class="dl-mobile-voice-menu-grip" aria-label="Move voice menu"><span>Voice channel</span><button type="button" class="dl-mobile-voice-menu-close" aria-label="Close menu">×</button></div><button type="button" data-mobile-voice-menu="camera" role="menuitem" aria-pressed="false">📷 Turn on webcam</button><button type="button" data-mobile-voice-menu="screen" role="menuitem" aria-pressed="false">▣ Start screen sharing</button><button type="button" data-mobile-voice-menu="channels" role="menuitem">Browse channels</button><button type="button" data-mobile-voice-menu="chat" role="menuitem">Open channel chat</button><button type="button" data-mobile-voice-menu="invite" role="menuitem">Invite People</button><button type="button" data-mobile-voice-menu="settings" role="menuitem">Voice settings</button><button type="button" data-mobile-voice-menu="speaker" role="menuitem" aria-label="Choose speaker output" title="Choose speaker output" aria-pressed="false">🔊</button><button type="button" data-mobile-voice-menu="watch" role="menuitem">◇ Shared Video / Watch</button></div>';
    const mobileDiamondImg = header.querySelector(".dl-mobile-voice-gem img");
    if (mobileDiamondImg) {
        mobileDiamondImg.style.setProperty("transform", "scale(6)", "important");
    }
    header.querySelector(".dl-mobile-voice-room span").textContent = channelName || "Voice channel";
    const controls = document.createElement("div");
    controls.className = "dl-mobile-voice-controls";
    controls.innerHTML = '<button type="button" data-voice-action="mute" aria-label="Mute or unmute microphone" title="Microphone"><span class="dl-mobile-voice-orb"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg></span><span>Mute</span></button><button type="button" data-voice-action="camera" aria-label="Turn camera on or off" title="Camera"><span class="dl-mobile-voice-orb"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg></span><span>Camera</span></button><button type="button" class="is-danger" data-voice-action="leave" aria-label="Disconnect from voice" title="Leave"><span class="dl-mobile-voice-orb"><svg viewBox="0 0 24 24"><path d="M4 15c4-4 12-4 16 0l-2 4-4-2v-3h-4v3l-4 2z"/></svg></span><span>Leave</span></button>';
    const panel = document.createElement("section");
    panel.className = "dl-mobile-voice-panel";
    const voiceTheme = normalizeProfileCosmetics(currentProfileCosmetics).voiceTheme;
    if (voiceTheme !== "classic") panel.classList.add("dl-voice-theme-" + voiceTheme);
    panel.append(header, controls);
    call.append(panel);
    const menu = header.querySelector(".dl-mobile-voice-menu");
    // Portal the mobile menu to body so transformed/overflow-hidden voice containers
    // cannot trap it. This code runs only on mobile (guarded above).
    menu.classList.add("dl-mobile-voice-menu-overlay");
    document.body.appendChild(menu);
    const toggleMenu = event => {
        event.stopPropagation();
        const opening = menu.hidden;
        menu.hidden = !opening;
        if (!opening) return;
        const voiceState = window.diamondVoiceControls?.getState?.() || {};
        const cameraItem = menu.querySelector('[data-mobile-voice-menu="camera"]');
        const screenItem = menu.querySelector('[data-mobile-voice-menu="screen"]');
        if (cameraItem) {
            cameraItem.textContent = voiceState.cameraOn ? "📷 Turn off webcam" : "📷 Turn on webcam";
            cameraItem.setAttribute("aria-pressed", String(Boolean(voiceState.cameraOn)));
        }
        if (screenItem) {
            screenItem.textContent = voiceState.screenOn ? "▣ Stop screen sharing" : "▣ Start screen sharing";
            screenItem.setAttribute("aria-pressed", String(Boolean(voiceState.screenOn)));
        }
        const trigger = event.currentTarget;
        const rect = trigger.getBoundingClientRect();
        const width = Math.min(276, window.innerWidth - 32);
        menu.style.setProperty("position", "fixed", "important");
        menu.style.setProperty("width", width + "px", "important");
        const left = Math.max(16, Math.min(window.innerWidth - width - 16, rect.right - width));
        menu.style.setProperty("left", left + "px", "important");
        const menuHeight = menu.getBoundingClientRect().height;
        const top = Math.max(8, rect.top - menuHeight - 6);
        menu.style.setProperty("top", top + "px", "important");
        menu.style.setProperty("right", "auto", "important");
        menu.style.setProperty("bottom", "auto", "important");
        menu.style.setProperty("z-index", "2147483000", "important");
    };
    header.querySelector(".dl-mobile-voice-room").addEventListener("click", toggleMenu);
    menu.querySelector(".dl-mobile-voice-menu-close")?.addEventListener("click", event => {
        event.stopPropagation();
        menu.hidden = true;
    });
    const grip = menu.querySelector(".dl-mobile-voice-menu-grip");
    if (grip && !grip.dataset.dragReady) {
        grip.dataset.dragReady = "1";
        let drag = null;
        grip.addEventListener("pointerdown", event => {
            if (event.target.closest("button")) return;
            const rect = menu.getBoundingClientRect();
            drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
            menu.style.position = "fixed";
            menu.style.left = rect.left + "px";
            menu.style.top = rect.top + "px";
            menu.style.right = "auto";
            menu.style.bottom = "auto";
            grip.setPointerCapture?.(event.pointerId);
            event.preventDefault();
        });
        grip.addEventListener("pointermove", event => {
            if (!drag) return;
            const maxLeft = Math.max(8, window.innerWidth - menu.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - menu.offsetHeight - 8);
            menu.style.left = Math.max(8, Math.min(maxLeft, event.clientX - drag.x)) + "px";
            menu.style.top = Math.max(8, Math.min(maxTop, event.clientY - drag.y)) + "px";
        });
        const stopDrag = () => { drag = null; };
        grip.addEventListener("pointerup", stopDrag);
        grip.addEventListener("pointercancel", stopDrag);
        grip.addEventListener("lostpointercapture", stopDrag);
    }
    menu.addEventListener("click", event => {
        const item = event.target.closest("[data-mobile-voice-menu]");
        if (!item) return;
        menu.hidden = true;
        const action = item.dataset.mobileVoiceMenu;
        if (action === "channels") setMobileSidebar(true);
        if (action === "chat") {
            if (activeCreatedServerVoiceChannel) void openCreatedServerVoiceChat(activeCreatedServerVoiceChannel);
            else if (primaryVoiceChannelName) openDefaultVoiceChat(primaryVoiceChannelName);
        }
        if (action === "invite") {
            if (activeCreatedServerVoiceChannel) void serverInviteDialog(activeCreatedServerVoiceChannel);
            else openDefaultVoiceInvite();
        }
        if (action === "settings") openCreatedServerVoiceSettings();
        if (action === "camera") void window.diamondVoiceControls?.toggleCamera?.();
        if (action === "screen") void window.diamondVoiceControls?.toggleScreen?.();
        if (action === "speaker") {
            const speakerItem = menu.querySelector('[data-mobile-voice-menu="speaker"]');
            void (async () => {
                const enabled = await window.diamondVoiceControls?.toggleSpeakerOutput?.();
                if (enabled === null || enabled === undefined) {
                    window.diamondVoiceControls?.showSpeakerOutputHelp?.();
                    return;
                }
                speakerItem?.setAttribute("aria-pressed", String(enabled));
                if (speakerItem) {
                    speakerItem.textContent = enabled ? "🔊" : "🔈";
                    speakerItem.setAttribute("aria-label", enabled ? "Speaker output selected" : "Choose speaker output");
                    speakerItem.title = enabled ? "Speaker output selected" : "Choose speaker output";
                }
            })();
        }
        if (action === "watch") window.dispatchEvent(new CustomEvent("diamond-watch-open"));
    });
    // Any tap in the call area, including directly on a member tile/video,
    // toggles the mobile voice controls. The only excluded surface is the
    // three-dot card menu; tapping the controls themselves must not dismiss them.
    const toggleVoiceChrome = event => {
        const target = event?.target instanceof Element ? event.target : event?.target?.parentElement;
        if (target?.closest?.(".dl-card-menu, .dl-mobile-voice-controls, .dl-mobile-voice-menu-overlay")) return;
        call.classList.toggle("dl-auto-hide-ui");
    };
    call.addEventListener("pointerdown", toggleVoiceChrome, true);

}

function openPrimaryVoiceCall(channelName, roomId) {
    if (!channelName || !roomId) return;
    const callView = document.getElementById("loungeVoiceCallView");
    const reusablePrimaryCall = callView?.querySelector(
        ".created-server-voice-call[data-channel-id='" + CSS.escape(roomId) + "']"
    );
    voiceReturnTarget = { type: "primary", channelName, roomId };
    createdServerVoicePresenceStop?.();
    createdServerVoicePresenceStop = null;
    activeCreatedServerVoiceChannel = null;
    if (!reusablePrimaryCall) {
        primaryVoicePresenceStop?.();
        primaryVoicePresenceStop = null;
        restoreCreatedServerVoiceMedia();
    }
    primaryVoiceChannelName = channelName;
    primaryVoiceRoomId = roomId;

    stopDirectMessages();
    activeCreatedServerId = null;
    activeCreatedServerOwnerUid = null;
    currentServerCanManageChannels = false;
    showLoungeSidebar();
    hideMainViews();
    if (loungeView) loungeView.hidden = false;
    if (serverView) serverView.hidden = true;
    if (communitySidebar) communitySidebar.hidden = false;
    clearServerSelections();
    mainServerButton?.classList.add("selected");
    mainServerButton?.setAttribute("aria-pressed", "true");
    setMobileSidebar(false);
    const messages = document.getElementById("messages");
    const messageForm = document.getElementById("messageForm");
    const uploadStatus = document.getElementById("uploadStatus");
    if (messages) messages.hidden = true;
    if (messageForm) messageForm.hidden = true;
    if (uploadStatus) uploadStatus.hidden = true;
    if (activeChannelName) activeChannelName.textContent = channelName;
    if (activeChannelDescription) activeChannelDescription.textContent = "Voice channel";

    const title = document.querySelector("#loungeView .channel-title");
    if (title?.firstChild?.nodeType === 3) title.firstChild.textContent = "◖ ";
    document.querySelector("#loungeView .chat-header")?.classList.add("is-voice-header");

    if (!callView) return;
    if (reusablePrimaryCall) {
        if (callView.parentElement !== loungeView) restoreVoiceMediaNode(callView, loungeView);
        callView.hidden = false;
        loungeView?.classList.add("is-voice-call");
        updateCreatedServerVoiceUI();
        return;
    }
    if (callView.parentElement !== loungeView) restoreVoiceMediaNode(callView, loungeView);
    callView.replaceChildren();
    callView.hidden = false;
    loungeView?.classList.add("is-voice-call");

    const call = document.createElement("div");
    call.className = "created-server-voice-call";
    call.dataset.channelId = roomId;

    const stage = document.createElement("div");
    stage.className = "created-server-voice-stage";
    stage.id = "loungeVoiceStage";
    stage.setAttribute("aria-label", "People in voice");

    const audience = document.createElement("div");
    audience.className = "created-server-audience";
    audience.hidden = true;

    const mediaLayer = document.createElement("div");
    mediaLayer.className = "created-server-voice-remote-media";
    createdServerRemoteMediaLayer = mediaLayer;
    const remoteVideoGrid = document.getElementById("remoteVideoGrid");
    const screenShareStage = document.getElementById("screenShareStage");
    const main = document.querySelector("main");
    if (remoteVideoGrid && remoteVideoGrid.parentElement !== mediaLayer) {
        remoteVideoGridHomeParent = remoteVideoGrid.parentElement || main;
        mediaLayer.append(remoteVideoGrid);
    }
    if (screenShareStage && screenShareStage.parentElement !== mediaLayer) {
        remoteScreenStageHomeParent = screenShareStage.parentElement || main;
        mediaLayer.append(screenShareStage);
    }

    const status = document.createElement("div");
    status.className = "created-server-voice-call-status";
    status.id = "loungeVoiceCallStatus";
    status.textContent = "You're not connected yet";

    // Voice actions are consolidated into the persistent sidebar Voice Connected dock.
    stage.append(mediaLayer);
    call.append(stage, audience, status);
    addMobileVoiceChrome(call, channelName);
    callView.append(call);
    syncDiscordScreenShareLayout();

    primaryVoicePresenceStop = window.diamondWatchCreatedVoiceRoom?.(roomId, stage, audience, {}) || null;
    updateCreatedServerVoiceUI();
}

window.diamondOpenPrimaryVoiceCall = openPrimaryVoiceCall;
window.diamondClosePrimaryVoiceCall = closePrimaryVoiceCallView;

function syncDiscordScreenShareLayout() {
    // Every publisher owns a separate screen tile (tile-screen-<uid>).
    // Keep the call and media layer state in sync with visible incoming shares.
    document.querySelectorAll(".created-server-screen-share-tile").forEach(tile => {
        tile.classList.add("remote-video-screen", "dl-screen-share-card");
        tile.classList.toggle("dl-screen-share-active", !tile.hidden);
    });
    document.querySelectorAll(".created-server-voice-call").forEach(call => {
        const visibleScreens = call.querySelectorAll(".created-server-screen-share-tile:not([hidden])");
        const hasScreens = visibleScreens.length > 0;
        call.classList.toggle("has-multiple-screen-shares", visibleScreens.length > 1);
        call.classList.toggle("has-screen-shares", hasScreens);
        call.classList.toggle("is-screen-sharing", hasScreens);
        call.querySelectorAll(".created-server-voice-remote-media").forEach(layer => {
            layer.classList.toggle("has-screen-share", hasScreens);
        });
    });
}

const discordScreenShareObserver = new MutationObserver(syncDiscordScreenShareLayout);
const screenStageForLayout = document.getElementById("screenShareStage");
const screenContainerForLayout = document.getElementById("remoteScreenContainer");
if (screenStageForLayout) {
    discordScreenShareObserver.observe(screenStageForLayout, {
        attributes: true,
        attributeFilter: ["hidden"],
        childList: true,
        subtree: true
    });
}
if (screenContainerForLayout) {
    discordScreenShareObserver.observe(screenContainerForLayout, {
        attributes: true,
        attributeFilter: ["hidden"],
        childList: true,
        subtree: true
    });
}
window.addEventListener("diamond-screen-share-layout", syncDiscordScreenShareLayout);


document.addEventListener("click", event => {
    const button = event.target.closest("[data-voice-action]");
    if (!button) return;
    const action = button.dataset.voiceAction;
    const controls = window.diamondVoiceControls;
    if (!controls && !["join", "leave"].includes(action)) return;

    switch (action) {
        case "join":
            if (activeCreatedServerVoiceChannel && activeCreatedServerId) {
                void window.diamondJoinCreatedVoiceRoom?.(
                    activeCreatedServerVoiceChannel.name,
                    "cs-" + activeCreatedServerId + "-" + activeCreatedServerVoiceChannel.id,
                    serverViewName?.textContent?.trim() || "Diamond Lounge"
                );
            } else if (primaryVoiceChannelName && primaryVoiceRoomId) {
                void window.diamondJoinCreatedVoiceRoom?.(
                    primaryVoiceChannelName, primaryVoiceRoomId, "VIP-LOUNGE"
                );
            }
            break;
        case "leave":
            void leaveCreatedServerVoiceAndReturn();
            break;
        case "chat":
            if (activeCreatedServerVoiceChannel) void openCreatedServerVoiceChat(activeCreatedServerVoiceChannel);
            else if (primaryVoiceChannelName) openDefaultVoiceChat(primaryVoiceChannelName);
            break;
        case "invite":
            if (activeCreatedServerVoiceChannel) void serverInviteDialog(activeCreatedServerVoiceChannel);
            else openDefaultVoiceInvite();
            break;
        case "mute":
            controls?.toggleMute?.();
            break;
        case "deafen":
            controls?.toggleDeafen?.();
            break;
        case "camera":
            void controls?.toggleCamera?.();
            break;
        case "screen":
            // Pass the actual visible quick-action button through to voice.js.
            // Without this event, the hidden legacy screenToggleBtn is used as
            // the anchor and the menu is clamped into the page's top-left corner.
            void controls?.toggleScreen?.(button);
            break;
        case "hand":
            void controls?.toggleRaiseHand?.();
            break;
        case "activities":
            openCreatedServerVoiceActivities();
            break;
        case "settings":
            openCreatedServerVoiceSettings();
            break;
    }
});

document.getElementById("createdServerVoiceDisconnect")?.addEventListener("click", () => {
    void leaveCreatedServerVoiceAndReturn();
});
document.getElementById("mainVoiceDisconnect")?.addEventListener("click", () => {
    void window.diamondLeaveVoice?.();
});

async function leaveCreatedServerVoiceAndReturn() {
    const mobile = window.matchMedia("(max-width: 900px)").matches;
    const returningFromCreatedServerVoice = mobile &&
        Boolean(activeCreatedServerVoiceChannel && activeCreatedServerId);
    const saved = lastCreatedServerTextChannel;

    await window.diamondLeaveVoice?.();

    // Remove the mobile-only voice chrome after disconnecting.
    // Keep this cleanup strictly mobile so desktop voice UI is untouched.
    if (mobile) {
        document.querySelectorAll(
            ".dl-mobile-voice-header, .dl-mobile-voice-controls, .dl-mobile-voice-menu-overlay"
        ).forEach(element => element.remove());

        document.querySelectorAll(".dl-mobile-voice-call").forEach(call => {
            call.classList.remove("dl-auto-hide-ui", "dl-mobile-voice-call");
        });
    }

    if (!returningFromCreatedServerVoice || !saved ||
        saved.serverId !== activeCreatedServerId ||
        !saved.channel?.id || !createdServerMessages?.classList.contains("is-voice-call-view")) {
        return;
    }

    // Restore the exact text channel the member had open before entering voice.
    openCreatedServerChannel(saved.channel);
}

function openCreatedServerVoiceChannel(channel) {
    if (!channel?.id || !activeCreatedServerId) return;
    voiceReturnTarget = {
        type: "created",
        server: activeCreatedServerRecord,
        channelId: channel.id
    };
    setMobileSidebar(false);
    stopCreatedServerMessages();
    createdServerVoicePresenceStop?.();
    createdServerVoicePresenceStop = null;

    activeCreatedServerVoiceChannel = channel;
    activeCreatedServerChannelId = channel.id;
    activeCreatedServerChannelType = "voice";

    if (createdServerActiveChannel) createdServerActiveChannel.textContent = channel.name;
    if (createdServerChannelSymbol) createdServerChannelSymbol.textContent = "◖";
    if (createdServerMessageInput) {
        createdServerMessageInput.disabled = true;
        createdServerMessageInput.placeholder = "Voice channels use the voice chat panel.";
    }
    if (createdServerSendButton) createdServerSendButton.disabled = true;
    if (createdServerMessageForm) createdServerMessageForm.hidden = true;
    if (createdServerMessageStatus) createdServerMessageStatus.hidden = true;

    const chatHeader = document.querySelector(".created-server-chat-header");
    chatHeader?.classList.add("is-voice-header");
    const chatButton = document.getElementById("createdServerHeaderChatButton");
    const memberButton = document.querySelector(".created-server-header-members");
    if (chatButton) chatButton.hidden = false;
    if (memberButton) memberButton.hidden = true;
    if (chatButton) chatButton.onclick = () => void openCreatedServerVoiceChat(channel);

    renderCreatedServerChannels();

    let reusableCreatedCall = createdServerMessages?.querySelector(
        ".created-server-voice-call[data-channel-id='" + CSS.escape(channel.id) + "']"
    );
    if (!reusableCreatedCall && parkedCreatedServerVoiceCall?.dataset.channelId === channel.id) {
        reusableCreatedCall = parkedCreatedServerVoiceCall;
        restoreVoiceMediaNode(reusableCreatedCall, createdServerMessages);
        parkedCreatedServerVoiceCall = null;
    }
    if (createdServerMessages) {
        if (!reusableCreatedCall) {
            createdServerMessages.replaceChildren();
        }
        createdServerMessages.classList.add("is-voice-call-view");

        if (!reusableCreatedCall) {
        const call = document.createElement("div");
        call.className = "created-server-voice-call";
        call.dataset.channelId = channel.id;

        const stage = document.createElement("div");
        stage.className = "created-server-voice-stage created-server-voice-stage-mobile";
        stage.id = "createdServerVoiceStage";
        stage.setAttribute("aria-label", "People in voice");

        const audience = document.createElement("div");
        audience.className = "created-server-audience";
        audience.hidden = true;

        const mediaLayer = document.createElement("div");
        mediaLayer.className = "created-server-voice-remote-media";
        createdServerRemoteMediaLayer = mediaLayer;

        const remoteVideoGrid = document.getElementById("remoteVideoGrid");
        const screenShareStage = document.getElementById("screenShareStage");
        const main = document.querySelector("main");
        if (remoteVideoGrid && remoteVideoGrid.parentElement !== mediaLayer) {
            remoteVideoGridHomeParent = remoteVideoGrid.parentElement || main;
            mediaLayer.append(remoteVideoGrid);
        }
        if (screenShareStage && screenShareStage.parentElement !== mediaLayer) {
            remoteScreenStageHomeParent = screenShareStage.parentElement || main;
            mediaLayer.append(screenShareStage);
        }

        const status = document.createElement("div");
        status.className = "created-server-voice-call-status";
        status.id = "createdServerVoiceCallStatus";
        status.textContent = "You're not connected yet";

        // Voice actions live in the sidebar connection dock, not a duplicate call toolbar.
        stage.append(mediaLayer);
    call.append(stage, audience, status);
        addMobileVoiceChrome(call, channel.name);
        createdServerMessages.append(call);
        syncDiscordScreenShareLayout();
        }
    }

    createdServerVoicePresenceStop = window.diamondWatchCreatedVoiceRoom?.(
        "cs-" + activeCreatedServerId + "-" + channel.id,
        document.getElementById("createdServerVoiceStage"),
        document.querySelector(".created-server-audience"),
        { serverId: activeCreatedServerId, channelId: channel.id }
) || null;
    updateCreatedServerVoiceUI();

    // Selecting the voice-channel row immediately joins the room.
    void window.diamondJoinCreatedVoiceRoom?.(
        channel.name,
        "cs-" + activeCreatedServerId + "-" + channel.id,
        serverViewName?.textContent?.trim() || "Diamond Lounge"
    );
}

async function createCreatedServerChannel(typeOverride = null, parentCategoryIdOverride = null) {
    if (!currentUser || !activeCreatedServerId) return;
    if (!(await currentServerHasPermission("manageChannels"))) {
        alert("You need the Manage Channels role permission to create channels.");
        return;
    }

    const serverId = activeCreatedServerId;
    let type = typeOverride;

    if (!type) {
        const typeInput = prompt("Create a text or voice channel? Enter text or voice:", "text");
        if (typeInput === null) return;
        type = typeInput.trim().toLowerCase();
    }
    if (!["text", "voice", "category"].includes(type)) {
        alert("Choose text, voice, or category.");
        return;
    }

    const nameInput = prompt(
        type === "category" ? "Enter the category name:" :
        type === "voice" ? "Enter the voice channel name:" :
        "Enter the text channel name:"
    );
    if (nameInput === null) return;

    const name = nameInput.trim();
    if (name.length < 1 || name.length > 40) {
        alert("Names must be between 1 and 40 characters.");
        return;
    }

    const nameLower = name.toLowerCase();
    if (createdServerChannels.some(channel => channel.type === type &&
        String(channel.name || "").trim().toLowerCase() === nameLower)) {
        alert(`A ${type} with that name already exists.`);
        return;
    }

    let parentCategoryId = null;
    if (type === "text" || type === "voice") {
        const availableCategories = createdServerChannels.filter(channel =>
            channel.type === "category"
        );

        if (parentCategoryIdOverride) {
            const selectedCategory = availableCategories.find(category =>
                category.id === parentCategoryIdOverride
            );
            if (!selectedCategory) {
                alert("That category no longer exists. Refresh the server channel list and try again.");
                return;
            }
            parentCategoryId = selectedCategory.id;
        } else if (availableCategories.length) {
            const choices = availableCategories.map((category, index) =>
                `${index + 1}. ${category.name}`
            ).join("\n");
            const answer = prompt(
                `Place this channel under a category by entering its number, or leave blank for no category:\n${choices}`,
                ""
            );
            if (answer === null) return;
            if (answer.trim()) {
                const index = Number(answer) - 1;
                if (!Number.isInteger(index) || index < 0 || index >= availableCategories.length) {
                    alert("Choose a valid category number, or leave it blank.");
                    return;
                }
                parentCategoryId = availableCategories[index].id;
            }
        }
    }

    const buttons = [
        addServerChannelButton,
        document.getElementById("addServerTextChannelButton"),
        document.getElementById("addServerVoiceChannelButton")
    ].filter(Boolean);
    buttons.forEach(button => button.disabled = true);

    try {
        const channelData = {
            name,
            nameLower,
            type,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp()
        };
        if (parentCategoryId) channelData.parentCategoryId = parentCategoryId;

        const channelRef = await addDoc(
            collection(db, "servers", serverId, "channels"),
            channelData
        );

        if (activeCreatedServerId === serverId && type === "text") {
            openCreatedServerChannel({
                id: channelRef.id,
                ...channelData,
                createdAt: null
            });
        }
    } catch (error) {
        console.error("Channel creation failed:", error);
        alert(error.code === "permission-denied"
            ? "Firebase denied channel creation. Check your Firestore rules and the server's Manage Channels permission."
            : "The channel could not be created.");
    } finally {
        buttons.forEach(button => button.disabled = false);
    }
}

addServerChannelButton?.addEventListener("click", () => void createCreatedServerChannel());
document.getElementById("addServerTextChannelButton")?.addEventListener("click", () => void createCreatedServerChannel("text"));
document.getElementById("addServerVoiceChannelButton")?.addEventListener("click", () => void createCreatedServerChannel("voice"));

document.querySelectorAll("[data-server-menu-action]").forEach(button => button.addEventListener("click", () => { const a=button.dataset.serverMenuAction; if(a==="channel")void createCreatedServerChannel(); if(a==="invite")void serverInviteDialog(); if(a==="settings")void serverSettingsDialog(); if(a==="members")void serverMembersDialog(); if(a==="moderation")void serverModerationLogDialog(); if(a==="roles")void serverRolesDialog(); if(a==="category")void createCreatedServerChannel("category"); if(a==="event")void serverEventsDialog(); if(a==="banlist")void serverBanListDialog(); if(a==="timeouts")void serverTimeoutListDialog(); }));

let defaultVoiceChatStop = null;


// Keep guest voice-channel chat guidance inside the Diamond Lounge interface;
// guests may join voice audio, but messaging requires a member account.
document.getElementById("guestVoiceChatNoticeOk")?.addEventListener("click", () => {
    const notice = document.getElementById("guestVoiceChatNotice");
    if (notice) notice.hidden = true;
});

function openDefaultVoiceChat(channelName) {
    if (!currentUser || isGuestAccount()) {
        const notice = document.getElementById("guestVoiceChatNotice");
        const ok = document.getElementById("guestVoiceChatNoticeOk");
        if (notice) {
            notice.hidden = false;
            ok?.focus();
        }
        return;
    }

    defaultVoiceChatStop?.();
    defaultVoiceChatStop = null;

    const content = serverFeatureDialog(channelName + " — Chat");
    content.className = "created-server-feature-content created-server-voice-chat-content";
    const log = document.createElement("div");
    log.className = "created-server-voice-chat-log";
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.textContent = "Loading messages…";
    content.append(log);

    const form = document.createElement("form");
    form.className = "created-server-voice-chat-form";
    const field = document.createElement("input");
    field.type = "text";
    field.placeholder = "Message #" + channelName;
    field.maxLength = 2000;
    field.autocomplete = "off";
    field.required = true;
    const send = sfNode("button", "Send");
    send.type = "submit";
    send.className = "created-server-feature-action";
    form.append(field, send);
    content.append(form);

    const roomId = channelName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const messagesRef = collection(db, "voiceRooms", roomId, "messages");
    const stop = onSnapshot(
        query(messagesRef, orderBy("createdAt", "asc"), limitToLast(80)),
        snapshot => {
            log.replaceChildren();
            if (snapshot.empty) {
                const empty = document.createElement("p");
                empty.className = "channel-empty";
                empty.textContent = "This is the beginning of the " + channelName + " chat.";
                log.append(empty);
                return;
            }
            snapshot.forEach(item => {
                const data = item.data();
                const row = document.createElement("div");
                row.className = "created-server-voice-chat-message";
                const author = sfNode("strong", data.name || "Member");
                const body = sfNode("span", data.text || "");
                row.append(author, body);
                log.append(row);
            });
            log.scrollTop = log.scrollHeight;
        },
        error => {
            console.error("Default voice chat listener failed:", error);
            log.textContent = error.code === "permission-denied"
                ? "Chat access was denied. Please sign in with a member account."
                : "Chat could not be loaded. Please try again.";
        }
    );
    defaultVoiceChatStop = stop;

    const modal = document.getElementById("serverFeatureDialog");
    const close = modal?.querySelector(".created-server-feature-close");
    close?.addEventListener("click", () => {
        stop();
        if (defaultVoiceChatStop === stop) defaultVoiceChatStop = null;
    }, { once: true });
    modal?.addEventListener("click", event => {
        if (event.target === modal) {
            stop();
            if (defaultVoiceChatStop === stop) defaultVoiceChatStop = null;
        }
    }, { once: true });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        const text = field.value.trim();
        if (!text || !currentUser || isGuestAccount()) return;
        send.disabled = true;
        try {
            await addDoc(messagesRef, {
                uid: currentUser.uid,
                name: (currentUser.displayName || currentUser.email?.split("@")[0] || "Member").slice(0, 80),
                text: text.slice(0, 2000),
                createdAt: serverTimestamp()
            });
            field.value = "";
            field.focus();
        } catch (error) {
            console.error("Default voice chat send failed:", error);
            alert(error.code === "permission-denied"
                ? "You need a signed-in member account to send voice chat messages."
                : "Message could not be sent. Please try again.");
        } finally {
            send.disabled = false;
        }
    });
    field.focus();
}

async function createUniqueShortInviteCode(inviteData) {
    const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
    for (let attempt = 0; attempt < 12; attempt++) {
        const characters = [];
        while (characters.length < 8) {
            const random = new Uint8Array(16);
            crypto.getRandomValues(random);
            for (const value of random) {
                // Reject the four values that would introduce modulo bias.
                if (value < 252) characters.push(alphabet[value % alphabet.length]);
                if (characters.length === 8) break;
            }
        }
        const code = characters.join("");
        const inviteRef = doc(db, "inviteCodes", code);
        const created = await runTransaction(db, async transaction => {
            const existing = await transaction.get(inviteRef);
            if (existing.exists()) return false;
            transaction.set(inviteRef, { ...inviteData, code });
            return true;
        });
        if (created) return code;
    }
    throw new Error("Could not reserve a unique invite code. Please try again.");
}

async function openDefaultVoiceInvite(channelName = "general", channelType = "text") {
    if (!currentUser || isGuestAccount()) {
        alert("Sign in with a member account to invite people to VIP-LOUNGE.");
        return;
    }
    defaultVoiceChatStop?.();
    defaultVoiceChatStop = null;
    await serverInviteDialog(
        { id: null, name: String(channelName || "general"), type: channelType === "voice" ? "voice" : "text" },
        { serverId: "default", serverName: "VIP-LOUNGE" }
    );
}

document.addEventListener("click", event => {
    const button = event.target instanceof Element
        ? event.target.closest("[data-default-text-action]")
        : null;
    if (!button || !button.closest(".text-channels")) return;
    event.preventDefault();
    event.stopPropagation();
    if (activeCreatedServerId) return;
    if (button.dataset.defaultTextAction === "invite") {
        const row = button.closest("li");
        const channelButton = row?.querySelector(".text-channel");
        openDefaultVoiceInvite(channelButton?.dataset.channel || "general", "text");
    }
}, true);

document.addEventListener("click", event => {
    const button = event.target instanceof Element
        ? event.target.closest("[data-default-voice-action]")
        : null;
    if (!button || !button.closest(".voice-channel-list")) return;
    event.preventDefault();
    event.stopPropagation();
    if (activeCreatedServerId) return;
    const action = button.dataset.defaultVoiceAction;
    const channelName = button.dataset.voiceName || "General Voice";
    if (action === "chat") openDefaultVoiceChat(channelName);
    if (action === "invite") openDefaultVoiceInvite(channelName, "voice");
}, true);

function startServerJoinRequestsListener(serverId) {
    stopJoinRequestsListener?.();
    stopJoinRequestsListener = null;
    pendingServerJoinRequests = [];
    const button = document.getElementById("serverJoinRequestsButton");
    const isOwner = Boolean(currentUser && activeCreatedServerOwnerUid === currentUser.uid);
    if (button) {
        button.hidden = !isOwner;
        button.textContent = "Join requests";
    }
    if (!isOwner) return;

    const requestsRef = collection(db, "servers", serverId, "joinRequests");
    stopJoinRequestsListener = onSnapshot(requestsRef, snapshot => {
        if (activeCreatedServerId !== serverId) return;
        pendingServerJoinRequests = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
        if (button) {
            button.textContent = pendingServerJoinRequests.length
                ? "Join requests (" + pendingServerJoinRequests.length + ")"
                : "Join requests";
        }
        if (document.getElementById("serverFeatureDialog")?.dataset.dialogType === "join-requests") renderServerJoinRequestsDialog();
    }, error => {
        console.error("Join request listener failed:", error);
        if (button) button.textContent = "Join requests unavailable";
    });
}

function renderServerJoinRequestsDialog() {
    const serverId = activeCreatedServerId;
    if (!serverId || activeCreatedServerOwnerUid !== currentUser?.uid) return;
    const content = serverFeatureDialog("Server join requests");
    const modal = document.getElementById("serverFeatureDialog");
    if (modal) modal.dataset.dialogType = "join-requests";
    const intro = sfNode("p", "Approve a request to add that member to your server. Until approval, they cannot view its channels.");
    content.append(intro);
    if (!pendingServerJoinRequests.length) {
        content.append(sfNode("p", "No pending requests."));
        return;
    }
    pendingServerJoinRequests.forEach(request => {
        const row = document.createElement("div");
        row.className = "created-server-invite-link-area";
        const identity = sfNode("p", request.displayName || ("Member · " + request.uid));
        identity.title = request.uid;
        const approve = sfNode("button", "Approve");
        approve.type = "button";
        approve.className = "created-server-feature-action";
        const decline = sfNode("button", "Decline");
        decline.type = "button";
        decline.className = "created-server-feature-action";
        row.append(identity, approve, decline);
        content.append(row);
        approve.addEventListener("click", async () => {
            approve.disabled = decline.disabled = true;
            try {
                const serverRef = doc(db, "servers", serverId);
                const requestRef = doc(db, "servers", serverId, "joinRequests", request.uid);
                const memberRef = doc(db, "servers", serverId, "members", request.uid);
                await runTransaction(db, async transaction => {
                    const banRef = doc(db, "servers", serverId, "bans", request.uid);
                    const [serverSnapshot, requestSnapshot, banSnapshot] = await Promise.all([
                        transaction.get(serverRef),
                        transaction.get(requestRef),
                        transaction.get(banRef)
                    ]);
                    if (banSnapshot.exists()) {
                        throw new Error("This member is banned and cannot be approved.");
                    }
                    if (!serverSnapshot.exists() || !requestSnapshot.exists()) {
                        throw new Error("This request is no longer pending.");
                    }
                    const serverData = serverSnapshot.data();
                    if (serverData.ownerUid !== currentUser.uid) {
                        throw new Error("Only the server owner can approve requests.");
                    }
                    const memberUids = Array.isArray(serverData.memberUids) ? serverData.memberUids : [];
                    if (!memberUids.includes(request.uid)) {
                        transaction.update(serverRef, { memberUids: arrayUnion(request.uid) });
                    }
                    transaction.set(memberRef, {
                        uid: request.uid,
                        displayName: request.displayName || "Member",
                        roleIds: ["member"],
                        permissions: ["viewChannels", "sendMessages", "connectVoice", "speak"],
                        joinedAt: serverTimestamp()
                    });
                    transaction.delete(requestRef);
                });
            } catch (error) {
                console.error("Join request approval failed:", error);
                alert(error.code === "permission-denied"
                    ? "Approval was blocked by Firestore rules. Publish the updated rules and try again."
                    : (error.message || "Could not approve this request."));
                approve.disabled = decline.disabled = false;
            }
        });
        decline.addEventListener("click", async () => {
            decline.disabled = approve.disabled = true;
            try {
                await deleteDoc(doc(db, "servers", serverId, "joinRequests", request.uid));
            } catch (error) {
                console.error("Join request decline failed:", error);
                alert("Could not decline this request. Please try again.");
                decline.disabled = approve.disabled = false;
            }
        });
    });
}

document.getElementById("serverJoinRequestsButton")?.addEventListener("click", () => {
    if (activeCreatedServerOwnerUid === currentUser?.uid) renderServerJoinRequestsDialog();
});

function serverFeatureDialog(title){let o=document.getElementById("serverFeatureDialog");if(!o){o=document.createElement("div");o.id="serverFeatureDialog";o.className="created-server-feature-backdrop";o.innerHTML='<section class="created-server-feature-modal"><button type="button" class="created-server-feature-close">×</button><h2></h2><div class="created-server-feature-content"></div></section>';document.body.append(o);o.querySelector("button").onclick=()=>o.remove();o.onclick=e=>{if(e.target===o)o.remove();};}o.dataset.dialogType="";o.querySelector("h2").textContent=title;const c=o.querySelector(".created-server-feature-content");c.replaceChildren();return c;}function sfNode(tag,t){const n=document.createElement(tag);n.textContent=t;return n;}
async function serverInviteDialog(channel=null,options={}){
    if(!currentUser||(!options.serverId&&!activeCreatedServerId))return;
    const serverId=options.serverId||activeCreatedServerId;
    const channelId=channel?.id||null;
    const channelName=String(channel?.name||"").trim();
    const channelType=channel?.type==="voice"?"voice":"text";
    const serverName=String(options.serverName||activeCreatedServerRecord?.name||serverViewName?.textContent||"Server").slice(0,80);
    const dialog=serverFeatureDialog(channel
        ? (channelType==="voice" ? "Invite People to "+channelName : "Invite to #"+channelName)
        : "Invite Friends");
    const description=sfNode("p",channel
        ? "Invite friends or other members of this server directly, or copy a channel link to share anywhere."
        : "Choose friends to invite to this server, or share an invite link.");
    dialog.append(description);

    // Discord-style friend picker is available for text and voice channels.
    const memberSection=document.createElement("section");
    memberSection.className="dl-voice-invite-members dl-server-invite-friends";
    const heading=sfNode("strong",channel?"Add members":"Add friends");
    const helper=sfNode("small",channel?"Select friends or other server members, then send the channel invite.":"Select one or more friends, then send the invite.");
    helper.className="dl-server-invite-helper";
    const search=document.createElement("input");
    search.type="search";
    search.placeholder=channel?"Search friends and server members…":"Search your friends…";
    search.autocomplete="off";
    search.setAttribute("aria-label",channel?"Search friends and server members to invite":"Search friends to invite");
    search.className="dl-voice-invite-search";
    const list=document.createElement("div");
    list.className="dl-voice-invite-list";
    list.textContent=channel?"Loading friends and server members…":"Loading your friends…";
    const selectedSummary=sfNode("span","0 selected");
    selectedSummary.className="dl-server-invite-selected";
    const sendInvites=sfNode("button","Send Invite");
    sendInvites.type="button";
    sendInvites.className="created-server-feature-action dl-server-send-invites";
    sendInvites.disabled=true;
    const sendStatus=sfNode("span","");
    sendStatus.className="dl-server-invite-status";
    memberSection.append(heading,helper,search,list,selectedSummary,sendInvites,sendStatus);
    dialog.append(memberSection);

    let eligible=[];
    let fullUrl="";
    const selected=new Set();
    const updateSelection=()=>{
        selectedSummary.textContent=selected.size+" selected";
        sendInvites.textContent=selected.size===1?"Send Invite":"Send Invites";
        sendInvites.disabled=!selected.size||!fullUrl;
    };
    const renderChoices=()=>{
        const term=search.value.trim().toLocaleLowerCase();
        const matches=eligible.filter(member=>!term||[member.displayName,member.fullName,member.username]
            .some(value=>String(value||"").toLocaleLowerCase().includes(term)));
        list.replaceChildren();
        if(!matches.length){
            list.append(sfNode("p",eligible.length?"No matching members.":"No eligible members found."));
            updateSelection();
            return;
        }
        matches.slice(0,80).forEach(member=>{
            const row=document.createElement("label");
            row.className="dl-voice-invite-member dl-server-invite-choice";
            const checkbox=document.createElement("input");
            checkbox.type="checkbox";
            checkbox.checked=selected.has(member.uid);
            checkbox.addEventListener("change",()=>{
                if(checkbox.checked)selected.add(member.uid);
                else selected.delete(member.uid);
                updateSelection();
            });
            const avatar=document.createElement("span");
            avatar.className="dl-voice-invite-avatar";
            const photo=String(member.photoURL||"");
            if(photo){const img=document.createElement("img");img.src=photo;img.alt="";avatar.append(img);}
            else avatar.textContent=String(member.displayName||"M").trim().slice(0,1).toUpperCase();
            const identity=document.createElement("span");
            identity.className="dl-voice-invite-identity";
            identity.append(sfNode("strong",member.displayName||"Member"));
            if(member.username)identity.append(sfNode("small","@"+member.username.replace(/^@/,"")));
            identity.append(sfNode("small",member.inviteKind==="friend"?"Friend":"Server member"));
            row.append(checkbox,avatar,identity);
            list.append(row);
        });
        updateSelection();
    };
    search.addEventListener("input",renderChoices);

    try{
        const friendIds=[...dmFriendUids].filter(uid=>uid&&uid!==currentUser.uid);
        const serverSnapshot=channel?await getDoc(doc(db,"servers",serverId)):null;
        const serverMemberIds=channel&&serverSnapshot?.exists()
            ? (serverSnapshot.data()?.memberUids||[]).filter(uid=>uid&&uid!==currentUser.uid)
            : [];
        const otherMemberIds=channel
            ? serverMemberIds.filter(uid=>!dmFriendUids.has(uid))
            : [];
        const byUid=new Map(members.map(member=>[member.uid,member]));
        const loadInviteMember=async(uid,inviteKind)=>{
            let member=byUid.get(uid);
            if(!member){
                try{
                    const profile=await getDoc(doc(db,"users",uid));
                    const data=profile.exists()?profile.data()||{}:{};
                    member={
                        uid,
                        displayName:String(data.displayName||data.fullName||data.username||"Member"),
                        fullName:String(data.fullName||data.displayName||"Member"),
                        username:String(data.username||data.handle||""),
                        photoURL:String(data.picture||data.photoURL||data.photoUrl||data.avatarURL||data.avatarUrl||data.profilePictureUrl||data.profileImageUrl||data.avatar||"")
                    };
                }catch(error){
                    console.warn("Invite member profile could not load:",uid,error);
                    member={uid,displayName:"Diamond Lounge member",fullName:"Diamond Lounge member",username:"",photoURL:""};
                }
            }
            return {...member,inviteKind};
        };
        eligible=await Promise.all([
            ...friendIds.map(uid=>loadInviteMember(uid,"friend")),
            ...otherMemberIds.map(uid=>loadInviteMember(uid,"server-member"))
        ]);
        eligible.sort((a,b)=>String(a.displayName).localeCompare(String(b.displayName)));
        renderChoices();
    }catch(error){
        console.error("Invite friend list failed:",error);
        list.textContent="Your friends could not be loaded. Please try again.";
    }

    sendInvites.addEventListener("click",async()=>{
        if(!fullUrl||!selected.size)return;
        const recipients=[...selected];
        sendInvites.disabled=true;
        sendStatus.textContent="Sending invites…";
        let sent=0;
        const failures=[];
        for(const uid of recipients){
            const invitee=eligible.find(item=>item.uid===uid);
            if(!invitee){failures.push(uid);continue;}
            try{
                const blocked=await getDoc(doc(db,"blocks",currentUser.uid,"members",uid));
                if(blocked.exists()){failures.push(uid);continue;}
                if(invitee.inviteKind==="server-member"&&channel){
                    await addDoc(collection(db,"voiceInvites"),{
                        serverId,
                        channelId,
                        channelName,
                        channelType,
                        senderUid:currentUser.uid,
                        recipientUid:uid,
                        senderName:(currentUser.displayName||"Member").slice(0,50),
                        serverName,
                        createdAt:serverTimestamp()
                    });
                }else{
                    if(!dmFriendUids.has(uid)){failures.push(uid);continue;}
                    const conversationId=getConversationId(currentUser.uid,uid);
                    const conversationRef=doc(db,"conversations",conversationId);
                    await runTransaction(db,async transaction=>{
                        const snapshot=await transaction.get(conversationRef);
                        if(!snapshot.exists()){
                            transaction.set(conversationRef,{
                                participantUids:[currentUser.uid,uid].sort(),
                                createdAt:serverTimestamp()
                            });
                        }else{
                            const participants=snapshot.data().participantUids;
                            if(!Array.isArray(participants)||!participants.includes(currentUser.uid)||!participants.includes(uid)){
                                throw new Error("Invalid private conversation participants.");
                            }
                        }
                    });
                    await addDoc(collection(db,"conversations",conversationId,"messages"),{
                        uid:currentUser.uid,
                        username:(currentUser.displayName||"Member").slice(0,30),
                        text:"You're invited to join "+serverName+(channelName?" · #"+channelName:"")+". Join here: "+fullUrl,
                        timestamp:serverTimestamp()
                    });
                    pinDmContact(uid);
                }
                sent++;
            }catch(error){
                console.error("Channel invite DM failed:",uid,error);
                failures.push(uid);
            }
        }
        sendStatus.textContent=sent+" invite"+(sent===1?"":"s")+" sent"+(failures.length?" · "+failures.length+" could not be sent.":" successfully.");
        sendInvites.textContent="Send Again";
        sendInvites.disabled=!selected.size;
    });

    const linkHeading=sfNode("strong","Or share an invite link");
    dialog.append(linkHeading);
    const area=document.createElement("div");
    area.className="created-server-invite-link-area";
    area.textContent="Generating your short invite…";
    dialog.append(area);
    try{
        const code=await createUniqueShortInviteCode({
            serverId,channelId,channelName:channelName||null,channelType,
            createdBy:currentUser.uid,createdAt:serverTimestamp()
        });
        if(serverId!=="default"&&activeCreatedServerId!==serverId)return;
        fullUrl=new URL("/i/"+code,location.origin).href;
        const displayUrl=fullUrl.replace(/^https?:\/\//,"");
        area.replaceChildren();
        const input=document.createElement("input");
        input.readOnly=true;input.value=fullUrl;
        input.setAttribute("aria-label","Short channel invite link");input.title=fullUrl;
        const copy=sfNode("button","Copy invite link");copy.className="created-server-feature-action";
        const status=sfNode("span",displayUrl);status.className="created-server-invite-short-url";status.title=fullUrl;
        area.append(status,input,copy);
        copy.onclick=async()=>{try{await navigator.clipboard.writeText(fullUrl);copy.textContent="Copied!";}catch{input.focus();input.select();try{document.execCommand("copy");copy.textContent="Copied!";}catch{copy.textContent="Select link to copy";}}};
        updateSelection();
    }catch(error){
        console.error("Invite creation failed:",error);
        area.replaceChildren();
        area.append(sfNode("p","Invite link failed: "+(error?.code||"unknown error")+" — "+(error?.message||"Please try again.")));
    }
}

function renderVoiceInviteNotifications(){
    let host=document.getElementById("dlVoiceInviteNotifications");
    if(!host){host=document.createElement("aside");host.id="dlVoiceInviteNotifications";host.className="dl-voice-invite-notifications";host.setAttribute("aria-live","polite");document.body.append(host);}
    host.replaceChildren();
    pendingVoiceInvites.forEach(invite=>{
        const card=document.createElement("article");card.className="dl-voice-invite-notice";
        const isVoiceInvite=invite.channelType==="voice";
        const title=sfNode("strong",(invite.senderName||"A member")+" invited you to "+(isVoiceInvite?"voice":"a channel"));
        const detail=sfNode("span",(invite.serverName||"Server")+" · "+(invite.channelName||"Channel"));
        const actions=document.createElement("div");actions.className="dl-voice-invite-notice-actions";
        const join=sfNode("button",isVoiceInvite?"Join Voice":"Open Channel");join.type="button";join.className="created-server-feature-action";
        const dismiss=sfNode("button","Ignore");dismiss.type="button";
        join.addEventListener("click",async()=>{
            join.disabled=dismiss.disabled=true;
            try{
                const serverSnapshot=await getDoc(doc(db,"servers",invite.serverId));
                if(!serverSnapshot.exists())throw new Error("This server is no longer available.");
                const serverData=serverSnapshot.data()||{};
                if(!(serverData.memberUids||[]).includes(currentUser.uid))throw new Error("You are no longer a member of this server.");
                pendingInviteChannelId=invite.channelId;
                pendingInviteChannelName=invite.channelName||null;
                pendingInviteChannelType=invite.channelType||"voice";
                openServer({id:invite.serverId,name:serverData.name||invite.serverName||"Server",ownerUid:serverData.ownerUid||""});
                await deleteDoc(doc(db,"voiceInvites",invite.id));
            }catch(error){join.disabled=dismiss.disabled=false;detail.textContent=error.message||"Could not join this voice channel.";}
        });
        dismiss.addEventListener("click",async()=>{dismiss.disabled=join.disabled=true;try{await deleteDoc(doc(db,"voiceInvites",invite.id));}catch(error){dismiss.disabled=join.disabled=false;console.error("Voice invite dismissal failed:",error);}});
        actions.append(join,dismiss);card.append(title,detail,actions);host.append(card);
    });
    host.hidden=!pendingVoiceInvites.length;
}
async function serverVoiceChannelSettings(channel){if(!currentUser||!activeCreatedServerId)return;const c=serverFeatureDialog("Voice Channel Settings");const label=sfNode("label","Channel name");const input=document.createElement("input");input.value=channel.name||"";input.maxLength=40;c.append(label,input);const save=sfNode("button","Save");save.className="created-server-feature-action";c.append(save);save.onclick=async()=>{try{await updateDoc(doc(db,"servers",activeCreatedServerId,"channels",channel.id),{name:input.value.trim(),nameLower:normalizeServerName(input.value)});channel.name=input.value.trim();renderCreatedServerChannels();if(activeCreatedServerChannelId===channel.id&&createdServerActiveChannel)createdServerActiveChannel.textContent=channel.name;save.textContent="Saved";}catch(e){alert("Channel update failed. Check Firebase rules.");}};if(currentServerCanManageChannels||activeCreatedServerOwnerUid===currentUser.uid){const del=sfNode("button","Delete channel");del.className="created-server-feature-action";del.style.background="#ed4245";c.append(del);del.onclick=()=>{if(confirm("Delete this voice channel?"))void deleteCreatedServerChannel(channel);};}}
async function openCreatedServerVoiceChat(channel) {
    if (!currentUser || isGuestAccount()) {
        const notice = document.getElementById("guestVoiceChatNotice");
        const ok = document.getElementById("guestVoiceChatNoticeOk");
        if (notice) {
            notice.hidden = false;
            ok?.focus();
        }
        return;
    }
    if (!activeCreatedServerId || !channel?.id) return;
    document.getElementById("createdServerVoiceChatPopover")?.remove();
    const serverId = activeCreatedServerId;
    const channelId = channel.id;
    const ref = collection(db, "servers", serverId, "channels", channelId, "messages");

    const popover = document.createElement("section");
    popover.id = "createdServerVoiceChatPopover";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", channel.name + " voice channel chat");
    popover.style.cssText = "position:fixed;z-index:10060;width:min(360px,calc(100vw - 24px));max-height:min(520px,calc(100dvh - 24px));display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid rgba(135,180,255,.38);border-radius:18px;background:rgba(245,249,255,.97);color:#20334d;box-shadow:0 18px 55px rgba(10,28,55,.28);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);";
    const header = document.createElement("header");
    header.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;";
    const title = sfNode("strong", channel.name + " — Voice chat");
    title.style.cssText = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;";
    const close = sfNode("button", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close voice chat");
    close.style.cssText = "flex:none;width:30px;height:30px;border:1px solid rgba(85,145,220,.2);border-radius:9px;background:rgba(210,230,255,.7);color:#20334d;font-size:21px;line-height:1;cursor:pointer;";
    header.append(title, close);
    const log = document.createElement("div");
    log.className = "created-server-voice-chat-log";
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.style.cssText = "min-height:180px;max-height: min(42vh,360px);overflow:auto;display:flex;flex-direction:column;gap:10px;padding:10px;border:1px solid rgba(120,160,210,.16);border-radius:12px;background:rgba(225,237,252,.55);color:#20334d;";
    log.textContent = "Loading messages…";
    const form = document.createElement("form");
    form.className = "created-server-voice-chat-form";
    form.style.cssText = "display:flex;gap:8px;min-width:0;";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Message #" + channel.name;
    input.maxLength = 2000;
    input.autocomplete = "off";
    input.required = true;
    input.style.cssText = "flex:1;min-width:0;padding:10px 12px;border:1px solid rgba(100,150,210,.28);border-radius:10px;background:rgba(255,255,255,.86);color:#20334d;font:inherit;";
    const send = sfNode("button", "Send");
    send.type = "submit";
    send.style.cssText = "padding:0 14px;border:1px solid rgba(90,145,220,.3);border-radius:10px;background:linear-gradient(135deg,#dcecff,#bcd8ff);color:#18304d;font-weight:700;cursor:pointer;";
    form.append(input, send);
    popover.append(header, log, form);
    document.body.append(popover);

    const anchor = document.querySelector('#createdServerTextChannels .created-server-channel-item[data-channel-id="' + CSS.escape(channelId) + '"]');
    const place = () => {
        const width = popover.getBoundingClientRect().width || Math.min(360, window.innerWidth - 24);
        const height = popover.getBoundingClientRect().height || 360;
        const rect = anchor?.getBoundingClientRect();
        let left = rect ? rect.right + 10 : window.innerWidth - width - 16;
        if (left + width > window.innerWidth - 8 && rect && rect.left - width - 10 >= 8) left = rect.left - width - 10;
        if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
        let top = rect ? rect.top : Math.max(8, (window.innerHeight - height) / 2);
        top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
        popover.style.left = left + "px";
        popover.style.top = top + "px";
    };
    place();
    const cleanup = () => {
        unsub();
        document.removeEventListener("pointerdown", outside, true);
        document.removeEventListener("keydown", escape);
        window.removeEventListener("resize", place);
        window.removeEventListener("scroll", place, true);
        popover.remove();
    };
    const outside = event => {
        if (!popover.contains(event.target) && !anchor?.contains(event.target)) cleanup();
    };
    const escape = event => { if (event.key === "Escape") cleanup(); };
    close.addEventListener("click", cleanup);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);

    const unsub = onSnapshot(query(ref, orderBy("timestamp", "asc")), snap => {
        log.replaceChildren();
        if (snap.empty) {
            const empty = sfNode("p", "This is the beginning of the " + channel.name + " voice chat.");
            empty.style.margin = "0";
            log.append(empty);
        }
        snap.forEach(item => {
            const data = item.data();
            const row = document.createElement("div");
            row.className = "created-server-voice-chat-message";
            const name = makeClickableMemberName(data.uid, data.displayName || data.username || "Member");
            const body = sfNode("span", data.text || "");
            body.style.color = "#20334d";
            row.append(name, body);
            log.append(row);
        });
        log.scrollTop = log.scrollHeight;
    }, error => {
        console.error("Voice chat listener failed:", error);
        log.textContent = "Chat could not be loaded. Please try again.";
    });

    form.onsubmit = async event => {
        event.preventDefault();
        const message = input.value.trim();
        if (!message || !currentUser) return;
        send.disabled = true;
        try {
            await addDoc(ref, {
                uid: currentUser.uid,
                displayName: currentUser.displayName || currentUser.email?.split("@")[0] || "Member",
                text: message,
                timestamp: serverTimestamp()
            });
            input.value = "";
            input.focus();
        } catch (error) {
            console.error("Voice chat message failed:", error);
            alert("Message failed to send. Please try again.");
        } finally {
            send.disabled = false;
        }
    };
    input.focus({ preventScroll: true });
}
function cropServerImage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const objectUrl = URL.createObjectURL(file);
        image.onload = () => {
            const overlay = document.createElement("div");
            overlay.className = "dl-server-image-crop-overlay";
            overlay.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(8,12,18,.76);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:grid;place-items:center;padding:18px;";
            const panel = document.createElement("div");
            panel.style.cssText = "width:min(440px,100%);background:#17181c;border:1px solid rgba(199,169,107,.35);border-radius:20px;padding:20px;box-shadow:0 24px 80px #000;display:grid;gap:14px;";
            const title = sfNode("h2","Crop server picture"); title.style.margin="0";
            const canvas=document.createElement("canvas"); canvas.width=320;canvas.height=320;
            canvas.style.cssText="width:min(320px,100%);aspect-ratio:1;border-radius:16px;background:#111;cursor:grab;touch-action:none;justify-self:center;";
            const ctx=canvas.getContext("2d");
            const zoom=document.createElement("input");zoom.type="range";zoom.min="1";zoom.max="3";zoom.step=".01";zoom.value="1";
            const hint=sfNode("small","Drag the image to reposition. Zoom to adjust.");hint.style.color="#aaa";
            const actions=document.createElement("div");actions.style.cssText="display:flex;justify-content:flex-end;gap:10px;";
            const cancel=sfNode("button","Cancel");const apply=sfNode("button","Use crop");
            apply.style.cssText="padding:10px 16px;border-radius:12px;background:#c7a96b;color:#111;border:0;font-weight:700;cursor:pointer;";
            cancel.style.cssText="padding:10px 16px;border-radius:12px;background:#28292e;border:1px solid #444;cursor:pointer;";
            actions.append(cancel,apply);panel.append(title,canvas,hint,sfNode("label","Zoom"),zoom,actions);overlay.append(panel);document.body.append(overlay);
            let factor=1,offsetX=0,offsetY=0,drag=false,lastX=0,lastY=0;
            const base=Math.max(canvas.width/image.width,canvas.height/image.height);
            function draw(){
                ctx.clearRect(0,0,canvas.width,canvas.height);
                const w=image.width*base*factor,h=image.height*base*factor;
                offsetX=Math.min(0,Math.max(canvas.width-w,offsetX));offsetY=Math.min(0,Math.max(canvas.height-h,offsetY));
                ctx.drawImage(image,offsetX,offsetY,w,h);
            }
            factor=1;offsetX=(canvas.width-image.width*base)/2;offsetY=(canvas.height-image.height*base)/2;draw();
            zoom.oninput=()=>{factor=Number(zoom.value);offsetX=(canvas.width-image.width*base*factor)/2;offsetY=(canvas.height-image.height*base*factor)/2;draw();};
            canvas.onpointerdown=e=>{drag=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing";};
            canvas.onpointermove=e=>{if(!drag)return;offsetX+=e.clientX-lastX;offsetY+=e.clientY-lastY;lastX=e.clientX;lastY=e.clientY;draw();};
            canvas.onpointerup=canvas.onpointercancel=()=>{drag=false;canvas.style.cursor="grab";};
            cancel.onclick=()=>{overlay.remove();URL.revokeObjectURL(objectUrl);resolve(null);};
            apply.onclick=()=>canvas.toBlob(blob=>{overlay.remove();URL.revokeObjectURL(objectUrl);blob?resolve(blob):reject(new Error("Crop could not be saved."));},"image/jpeg",0.82);
        };
        image.onerror=()=>{URL.revokeObjectURL(objectUrl);reject(new Error("Image could not be opened."));};
        image.src=objectUrl;
    });
}

async function serverSettingsDialog() {
    if (!activeCreatedServerId || !currentUser) return;
    const serverId = activeCreatedServerId;
    const snapshot = await getDoc(doc(db, "servers", serverId));
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    const content = serverFeatureDialog("Server Settings");
    const nameInput = document.createElement("input");
    nameInput.value = data.name || "";
    nameInput.maxLength = 40;
    nameInput.placeholder = "Server name";
    const iconInput = document.createElement("input");
    iconInput.type = "url";
    iconInput.value = data.iconUrl || "";
    iconInput.placeholder = "Or paste an image URL";
    const iconFile = document.createElement("input");
    iconFile.type = "file";
    iconFile.accept = "image/png,image/jpeg,image/webp,image/gif";
    const iconPreview = document.createElement("img");
    iconPreview.alt = "Server icon preview";
    iconPreview.style.cssText = "width:88px;height:88px;object-fit:cover;border-radius:20px;display:block;background:#222;";
    iconPreview.src = data.iconUrl || "";
    const visibility = document.createElement("select");
    ["private", "public"].forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        visibility.append(option);
    });
    visibility.value = data.visibility || "private";
    let croppedBlob = null;
    let previewUrl = null;
    iconFile.addEventListener("change", async () => {
        const file = iconFile.files?.[0];
        if (!file) return;
        const isAnimatedGif = file.type === "image/gif";
        if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
            alert("Choose an image smaller than 8 MB.");
            iconFile.value = "";
            return;
        }
        if (isAnimatedGif && file.size > 400 * 1024) {
            alert("For a smooth animated server icon, choose a GIF up to 400 KB. This keeps it safely inside the free Firestore document limit.");
            iconFile.value = "";
            return;
        }
        try {
            // Keep GIF bytes untouched: canvas cropping would flatten animation into one frame.
            croppedBlob = isAnimatedGif ? file : await cropServerImage(file);
            if (croppedBlob) {
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                previewUrl = URL.createObjectURL(croppedBlob);
                iconPreview.src = previewUrl;
                iconInput.value = "";
            }
        } catch (error) {
            alert(error.message || "Image could not be prepared.");
        }
    });
    content.append(
        sfNode("label", "Server name"), nameInput,
        sfNode("label", "Server picture"), iconPreview, iconFile,
        sfNode("small", "Upload a picture and crop it, or choose an animated GIF up to 400 KB to preserve its animation."),
        sfNode("label", "Or use an image URL"), iconInput,
        sfNode("label", "Visibility"), visibility
    );
    const save = sfNode("button", "Save changes");
    save.className = "created-server-feature-action";
    content.append(save);
    save.onclick = async () => {
        if (activeCreatedServerOwnerUid !== currentUser.uid) {
            alert("Only the owner can change settings.");
            return;
        }
        const name = nameInput.value.trim();
        let iconUrl = iconInput.value.trim();
        if (name.length < 2 || name.length > 40) {
            alert("Server name must be between 2 and 40 characters.");
            return;
        }
        if (iconUrl && !/^https?:\/\//i.test(iconUrl) && !iconUrl.startsWith("data:image/")) {
            alert("Server icon URL must start with http:// or https://.");
            return;
        }
        save.disabled = true;
        save.textContent = croppedBlob ? "Preparing picture..." : "Saving...";
        try {
            if (croppedBlob) {
                // Store a compact image data URL directly in the server document,
                // avoiding Firebase Storage and its billing requirement.
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(new Error("Picture could not be prepared."));
                    reader.readAsDataURL(croppedBlob);
                });
                if (typeof dataUrl !== "string" || dataUrl.length > 700000) {
                    throw new Error("The cropped picture is too large to save. Try a smaller or simpler image.");
                }
                iconUrl = dataUrl;
            }
            await updateDoc(doc(db, "servers", serverId), {
                name, nameLower: normalizeServerName(name), visibility: visibility.value, iconUrl
            });
            if (serverViewName) serverViewName.textContent = name;
            if (serverWelcomeName) serverWelcomeName.textContent = name;
            const menuName = document.getElementById("createdServerMenuName");
            if (menuName) menuName.textContent = "SERVER MENU";
            await loadServerIcons();
            save.textContent = "Saved";
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        } catch (error) {
            console.error("Server settings save failed:", error);
            alert(error.code === "permission-denied"
                ? "Firebase denied this change. Check the server document Firestore rules."
                : (error.message || "Settings save failed."));
            save.textContent = "Save changes";
        } finally {
            save.disabled = false;
        }
    };
}
async function serverMembersDialog() {
    if (!activeCreatedServerId) return;
    const serverId = activeCreatedServerId;
    const canManageMembers = activeCreatedServerOwnerUid === currentUser?.uid;
    const content = serverFeatureDialog("Server Members");
    content.textContent = "Loading members...";
    try {
        const serverSnapshot = await getDoc(doc(db, "servers", serverId));
        if (!serverSnapshot.exists()) {
            content.textContent = "This server no longer exists.";
            return;
        }
        const memberUids = serverSnapshot.data().memberUids || [];
        const roleSnapshot = await getDocs(collection(db, "servers", serverId, "roles"));
        const roles = roleSnapshot.docs
            .map(entry => ({ id: entry.id, ...entry.data() }))
            .filter(role => role.id !== "owner");
        content.replaceChildren();
        const memberSearch = document.createElement("input");
        memberSearch.type = "search";
        memberSearch.placeholder = "Search server members by name or ID…";
        memberSearch.setAttribute("aria-label", "Search server members");
        const memberSummary = sfNode("small", memberUids.length + " server members");
        memberSummary.style.display = "block";
        memberSummary.style.margin = "6px 0 12px";
        content.append(memberSearch, memberSummary);
        if (canManageMembers) {
            const banListButton = sfNode("button", "View Ban List");
            banListButton.className = "created-server-feature-action";
            banListButton.style.marginBottom = "12px";
            banListButton.onclick = () => serverBanListDialog();
            content.append(banListButton);
            const timeoutListButton = sfNode("button", "View Active Timeouts");
            timeoutListButton.className = "created-server-feature-action";
            timeoutListButton.style.marginBottom = "12px";
            timeoutListButton.style.marginLeft = "8px";
            timeoutListButton.onclick = () => serverTimeoutListDialog();
            content.append(timeoutListButton);
        }
        if (!memberUids.length) {
            content.append(sfNode("p", "No members found."));
            return;
        }

        const exportRows = [];
        const list = document.createElement("div");
        list.style.display = "flex";
        list.style.flexDirection = "column";
        list.style.gap = "10px";
        const removeMemberFromList = (uid, row) => {
            const uidIndex = memberUids.indexOf(uid);
            if (uidIndex >= 0) memberUids.splice(uidIndex, 1);
            const exportIndex = exportRows.findIndex(item => item.uid === uid);
            if (exportIndex >= 0) exportRows.splice(exportIndex, 1);
            row.remove();
            filterMembers();
        };

        for (const uid of memberUids) {
            try {
                const [userSnapshot, memberSnapshot] = await Promise.all([
                    getDoc(doc(db, "users", uid)),
                    getDoc(doc(db, "servers", serverId, "members", uid))
                ]);
                const userData = userSnapshot.exists() ? userSnapshot.data() : {};
                const memberData = memberSnapshot.exists() ? memberSnapshot.data() : {};
                let hasMemberRecord = memberSnapshot.exists();
                const row = document.createElement("section");
                row.style.padding = "12px";
                row.style.borderRadius = "9px";
                row.style.background = "linear-gradient(135deg,rgba(255,255,255,.13),rgba(125,177,220,.07))";
                row.style.border = "1px solid rgba(190,220,255,.18)";
                row.style.backdropFilter = "blur(16px)";
                const heading = sfNode("strong",
                    userData.displayName || userData.name ||
                    (uid === activeCreatedServerOwnerUid ? "Server Owner" : "Member"));
                if (uid === activeCreatedServerOwnerUid) heading.textContent += " · Owner";
                const searchableRoleNames = (Array.isArray(memberData.roleIds) ? memberData.roleIds : []).map(id => roles.find(role => role.id === id)?.name || id);
                exportRows.push({ name: userData.displayName || userData.name || (uid === activeCreatedServerOwnerUid ? "Server Owner" : "Member"), uid, roles: uid === activeCreatedServerOwnerUid ? "Owner" : (searchableRoleNames.join("; ") || "Member"), joinedAt: memberData.joinedAt?.toDate ? memberData.joinedAt.toDate().toISOString() : "" });
                row.dataset.memberUid = uid;
                row.dataset.memberSearch = [userData.displayName, userData.name, uid, ...searchableRoleNames].filter(Boolean).join(" ").toLowerCase();
                row.append(heading);

                if (canManageMembers && uid !== activeCreatedServerOwnerUid) {
                    const roleWrap = document.createElement("div");
                    roleWrap.style.display = "flex";
                    roleWrap.style.flexWrap = "wrap";
                    roleWrap.style.gap = "8px";
                    roleWrap.style.marginTop = "10px";
                    const selectedRoleIds = new Set(Array.isArray(memberData.roleIds) ? memberData.roleIds : ["member"]);
                    const checks = [];
                    roles.forEach(role => {
                        const label = document.createElement("label");
                        label.style.display = "inline-flex";
                        label.style.alignItems = "center";
                        label.style.gap = "5px";
                        const checkbox = document.createElement("input");
                        checkbox.type = "checkbox";
                        checkbox.checked = selectedRoleIds.has(role.id);
                        checkbox.style.width = "auto";
                        label.append(checkbox, document.createTextNode(role.name || role.id));
                        roleWrap.append(label);
                        checks.push({ role, checkbox });
                    });
                    const save = sfNode("button", "Save roles");
                    save.className = "created-server-feature-action";
                    save.style.marginTop = "10px";
                    const status = sfNode("span", "");
                    status.style.marginLeft = "10px";
                    save.onclick = async () => {
                        save.disabled = true;
                        try {
                            const roleIds = checks.filter(item => item.checkbox.checked).map(item => item.role.id);
                            const permissions = new Set(["viewChannels", "sendMessages", "connectVoice", "speak"]);
                            checks.filter(item => item.checkbox.checked).forEach(item => {
                                (Array.isArray(item.role.permissions) ? item.role.permissions : [])
                                    .forEach(permission => permissions.add(permission));
                            });
                            const memberRef = doc(db, "servers", serverId, "members", uid);
                            const roleUpdate = { roleIds, permissions: [...permissions] };
                            if (hasMemberRecord) {
                                await updateDoc(memberRef, roleUpdate);
                            } else {
                                await setDoc(memberRef, {
                                    uid,
                                    displayName: userData.displayName || userData.name || "Member",
                                    ...roleUpdate,
                                    joinedAt: serverTimestamp()
                                });
                                hasMemberRecord = true;
                            }
                            await refreshServerMemberPermissions(serverId);
                            status.textContent = "Saved";
                        } catch (error) {
                            console.error("Member role assignment failed:", error);
                            status.textContent = "Could not save. Publish updated rules.";
                        } finally {
                            save.disabled = false;
                        }
                    };
                    const kick = sfNode("button", "Remove Member");
                    kick.className = "created-server-feature-action";
                    kick.style.marginLeft = "8px";
                    kick.onclick = async () => {
                        const memberName = userData.displayName || userData.name || "this member";
                        if (!confirm(`Remove ${memberName} from this server?`)) return;
                        kick.disabled = true;
                        try {
                            const serverRef = doc(db, "servers", serverId);
                            const latest = await getDoc(serverRef);
                            const nextUids = (latest.data()?.memberUids || []).filter(memberUid => memberUid !== uid);
                            await updateDoc(serverRef, { memberUids: nextUids });
                            await deleteDoc(doc(db, "servers", serverId, "members", uid));
                            try {
                                await addDoc(collection(db, "servers", serverId, "auditLogs"), {
                                    action: "member_removed",
                                    targetUid: uid,
                                    targetName: memberName,
                                    actorUid: currentUser.uid,
                                    actorName: currentUser.displayName || currentUser.email || "Server owner",
                                    createdAt: serverTimestamp()
                                });
                            } catch (auditError) {
                                console.error("Member-removal audit entry could not be saved:", auditError);
                            }
                            removeMemberFromList(uid, row);
                        } catch (error) {
                            console.error("Member removal failed:", error);
                            status.textContent = error.code === "permission-denied" ? "Firebase denied member removal." : "Member could not be removed.";
                            kick.disabled = false;
                        }
                    };
                    const timeout = sfNode("button", "Timeout 10 min");
                    timeout.className = "created-server-feature-action";
                    timeout.style.marginLeft = "8px";
                    timeout.onclick = async () => {
                        const memberName = userData.displayName || userData.name || "this member";
                        if (!confirm("Timeout " + memberName + " for 10 minutes? They will be unable to send messages in this server and its voice chat.")) return;
                        timeout.disabled = true;
                        try {
                            const timeoutUntil = Date.now() + 10 * 60 * 1000;
                            await setDoc(doc(db, "servers", serverId, "timeouts", uid), {
                                uid, displayName: memberName, timedOutBy: currentUser.uid,
                                timeoutUntil, createdAt: serverTimestamp()
                            });
                            await addDoc(collection(db, "servers", serverId, "auditLogs"), {
                                action: "member_timed_out", targetUid: uid, targetName: memberName,
                                actorUid: currentUser.uid, actorName: currentUser.displayName || currentUser.email || "Server owner", createdAt: serverTimestamp()
                            });
                            status.textContent = "Timed out for 10 minutes.";
                            timeout.textContent = "Timeout applied";
                        } catch (error) {
                            console.error("Member timeout failed:", error);
                            status.textContent = error.code === "permission-denied"
                                ? "Timeout denied. Publish the latest Firestore rules."
                                : "Could not apply timeout.";
                            timeout.disabled = false;
                        }
                    };
                    const ban = sfNode("button", "Ban Member");
                    ban.className = "created-server-feature-action";
                    ban.style.marginLeft = "8px";
                    ban.onclick = async () => {
                        const memberName = userData.displayName || userData.name || "this member";
                        if (!confirm(`Ban ${memberName} from this server? They will be removed and blocked from rejoining.`)) return;
                        ban.disabled = true;
                        try {
                            await setDoc(doc(db, "servers", serverId, "bans", uid), {
                                uid, displayName: memberName, bannedBy: currentUser.uid,
                                createdAt: serverTimestamp()
                            });
                            const serverRef = doc(db, "servers", serverId);
                            const latest = await getDoc(serverRef);
                            const nextUids = (latest.data()?.memberUids || []).filter(memberUid => memberUid !== uid);
                            await updateDoc(serverRef, { memberUids: nextUids });
                            await deleteDoc(doc(db, "servers", serverId, "members", uid));
                            await addDoc(collection(db, "servers", serverId, "auditLogs"), {
                                action: "member_banned", targetUid: uid, targetName: memberName,
                                actorUid: currentUser.uid, actorName: currentUser.displayName || currentUser.email || "Server owner", createdAt: serverTimestamp()
                            });
                            removeMemberFromList(uid, row);
                        } catch (error) {
                            console.error("Member ban failed:", error);
                            status.textContent = error.code === "permission-denied"
                                ? "Ban denied. Publish the latest Firestore rules."
                                : "Member could not be banned.";
                            ban.disabled = false;
                        }
                    };
                    row.append(roleWrap, save, status, kick, timeout, ban);
                } else if (uid !== activeCreatedServerOwnerUid) {
                    const assigned = (memberData.roleIds || [])
                        .map(id => roles.find(role => role.id === id)?.name || id);
                    row.append(sfNode("p", assigned.length ? assigned.join(", ") : "Member"));
                }
                list.append(row);
            } catch (memberError) {
                console.warn("Member profile unavailable:", memberError);
                list.append(sfNode("div", uid === activeCreatedServerOwnerUid ? "Server Owner" : "Member"));
            }
        }
        content.append(list);
        if (canManageMembers) {
            const exportButton = sfNode("button", "Export Filtered Members (CSV)");
            exportButton.className = "created-server-feature-action";
            exportButton.style.margin = "10px 0";
            exportButton.onclick = () => {
                const visibleRows = exportRows.filter(item => {
                    const row = [...list.children].find(node => node.dataset.memberUid === item.uid);
                    return row ? !row.hidden : true;
                });
                const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
                const rows = [["Member name", "Member UID", "Roles", "Joined at"]];
                visibleRows.forEach(item => rows.push([item.name, item.uid, item.roles, item.joinedAt]));
                const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
                const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = "diamond-lounge-server-members-" + serverId + ".csv";
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            };
            content.append(exportButton);
        }
        const filterMembers = () => {
            const term = memberSearch.value.trim().toLowerCase();
            let visible = 0;
            [...list.children].forEach(row => {
                const matches = !term || (row.dataset.memberSearch || "").includes(term);
                row.hidden = !matches;
                if (matches) visible++;
            });
            memberSummary.textContent = visible + " of " + memberUids.length + " server members shown.";
        };
        memberSearch.addEventListener("input", filterMembers);
        filterMembers();
    } catch (error) {
        console.error("Server member list failed:", error);
        content.textContent = "Members could not be loaded. Firebase permissions may need updating.";
    }
}

async function serverBanListDialog() {
    if (!activeCreatedServerId || !currentUser) return;
    if (activeCreatedServerOwnerUid !== currentUser.uid) {
        alert("Only the server owner can manage bans.");
        return;
    }
    const serverId = activeCreatedServerId;
    const content = serverFeatureDialog("Server Ban List");
    content.append(sfNode("p", "Banned members cannot rejoin this server until they are unbanned."));
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search banned members by name or ID…";
    searchInput.setAttribute("aria-label", "Search banned members");
    content.append(searchInput);
    const summary = sfNode("small", "Loading ban list…");
    content.append(summary);
    const exportButton = sfNode("button", "Export Filtered Ban List (CSV)");
    exportButton.className = "created-server-feature-action";
    exportButton.disabled = true;
    content.append(exportButton);
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "10px";
    content.append(list);
    try {
        const snapshot = await getDocs(collection(db, "servers", serverId, "bans"));
        if (activeCreatedServerId !== serverId || !content.isConnected) return;
        const records = snapshot.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        const render = () => {
            const term = searchInput.value.trim().toLowerCase();
            const filtered = records.filter(data => !term || [data.displayName, data.uid, data.bannedBy, data.id].join(" ").toLowerCase().includes(term));
            summary.textContent = filtered.length + " of " + records.length + " banned members shown.";
            exportButton.disabled = filtered.length === 0;
            list.replaceChildren();
            if (!filtered.length) {
                list.append(sfNode("p", records.length ? "No banned members match your search." : "No members are currently banned."));
                return;
            }
            filtered.forEach(data => {
                const row = document.createElement("section");
                row.style.padding = "12px";
                row.style.borderRadius = "12px";
                row.style.border = "1px solid rgba(190,220,255,.2)";
                row.style.background = "linear-gradient(135deg,rgba(255,255,255,.12),rgba(125,177,220,.06))";
                const name = sfNode("strong", data.displayName || "Banned member");
                const uid = sfNode("small", "ID: " + data.id);
                uid.style.display = "block";
                uid.style.opacity = ".75";
                const bannedBy = sfNode("small", "Banned by: " + (data.bannedBy || "Unknown moderator"));
                bannedBy.style.display = "block";
                bannedBy.style.opacity = ".8";
                const bannedAt = sfNode("small", data.createdAt?.toDate
                    ? "Banned on: " + data.createdAt.toDate().toLocaleString()
                    : "Ban date unavailable");
                bannedAt.style.display = "block";
                bannedAt.style.opacity = ".8";
                const unban = sfNode("button", "Unban Member");
                unban.className = "created-server-feature-action";
                unban.style.marginTop = "9px";
                unban.onclick = async () => {
                    if (!confirm("Unban " + (data.displayName || "this member") + "? They will be allowed to rejoin.")) return;
                    unban.disabled = true;
                    try {
                        await deleteDoc(doc(db, "servers", serverId, "bans", data.id));
                        try {
                            await addDoc(collection(db, "servers", serverId, "auditLogs"), {
                                action: "member_unbanned",
                                targetUid: data.id,
                                targetName: data.displayName || "Unknown member",
                                actorUid: currentUser.uid,
                                actorName: currentUser.displayName || currentUser.email || "Server owner",
                                createdAt: serverTimestamp()
                            });
                        } catch (auditError) {
                            console.error("Unban audit entry could not be saved:", auditError);
                        }
                        const index = records.findIndex(item => item.id === data.id);
                        if (index >= 0) records.splice(index, 1);
                        render();
                    } catch (error) {
                        console.error("Member unban failed:", error);
                        unban.disabled = false;
                        alert(error.code === "permission-denied"
                            ? "Unban denied. Publish the latest Firestore rules."
                            : "Member could not be unbanned.");
                    }
                };
                row.append(name, uid, bannedBy, bannedAt, unban);
                list.append(row);
            });
        };
        searchInput.addEventListener("input", render);
        exportButton.onclick = () => {
            const term = searchInput.value.trim().toLowerCase();
            const filtered = records.filter(data => !term || [data.displayName, data.uid, data.bannedBy, data.id].join(" ").toLowerCase().includes(term));
            const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
            const rows = [["Member name", "Member UID", "Banned by UID", "Banned at"]];
            filtered.forEach(data => {
                const timestamp = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : "";
                rows.push([data.displayName || "", data.id, data.bannedBy || "", timestamp]);
            });
            const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
            const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "diamond-lounge-ban-list-" + serverId + ".csv";
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        render();
    } catch (error) {
        console.error("Ban list load failed:", error);
        summary.textContent = "";
        list.textContent = error.code === "permission-denied"
            ? "Access denied. Publish the latest Firestore rules."
            : "Ban list could not be loaded.";
    }
}

async function serverTimeoutListDialog() {
    if (!activeCreatedServerId || !currentUser || activeCreatedServerOwnerUid !== currentUser.uid) {
        alert("Only the server owner can manage timeouts.");
        return;
    }
    const serverId = activeCreatedServerId;
    const content = serverFeatureDialog("Server Timeouts");
    content.append(sfNode("p", "Review active timeouts, search members, or clear expired timeout records."));
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search timed-out members by name or ID…";
    searchInput.setAttribute("aria-label", "Search active timeouts");
    content.append(searchInput);
    const summary = sfNode("small", "Loading timeouts…");
    content.append(summary);
    const exportButton = sfNode("button", "Export Filtered Active Timeouts (CSV)");
    exportButton.className = "created-server-feature-action";
    exportButton.disabled = true;
    content.append(exportButton);
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "10px";
    content.append(list);
    try {
        const snapshot = await getDocs(collection(db, "servers", serverId, "timeouts"));
        if (activeCreatedServerId !== serverId || !content.isConnected) return;
        const now = Date.now();
        const active = snapshot.docs
            .filter(entry => Number(entry.data().timeoutUntil || 0) > now)
            .map(entry => ({ id: entry.id, ...entry.data() }));
        const expired = snapshot.docs.filter(entry => Number(entry.data().timeoutUntil || 0) <= now);
        const render = () => {
            const term = searchInput.value.trim().toLowerCase();
            const filtered = active.filter(data => !term || [data.displayName, data.uid, data.id, data.timedOutBy].join(" ").toLowerCase().includes(term));
            summary.textContent = filtered.length + " of " + active.length + " active timeouts shown · " + expired.length + " expired.";
            exportButton.disabled = filtered.length === 0;
            list.replaceChildren();
            if (expired.length) {
                const clearExpired = sfNode("button", "Clear Expired (" + expired.length + ")");
                clearExpired.className = "created-server-feature-action";
                clearExpired.style.marginBottom = "8px";
                clearExpired.onclick = async () => {
                    if (!confirm("Delete " + expired.length + " expired timeout record(s)? This will not affect active timeouts.")) return;
                    clearExpired.disabled = true;
                    try {
                        await Promise.all(expired.map(entry => deleteDoc(doc(db, "servers", serverId, "timeouts", entry.id))));
                        expired.splice(0, expired.length);
                        render();
                    } catch (error) {
                        console.error("Expired timeout cleanup failed:", error);
                        clearExpired.disabled = false;
                        alert(error.code === "permission-denied"
                            ? "Cleanup denied. Publish the latest Firestore rules."
                            : "Expired timeout records could not be cleared.");
                    }
                };
                list.append(clearExpired);
            }
            if (!filtered.length) {
                list.append(sfNode("p", active.length ? "No active timeouts match your search." : "No active timeouts."));
                return;
            }
            filtered.forEach(data => {
                const row = document.createElement("section");
                row.style.padding = "12px";
                row.style.borderRadius = "12px";
                row.style.border = "1px solid rgba(190,220,255,.2)";
                row.style.background = "linear-gradient(135deg,rgba(255,255,255,.12),rgba(125,177,220,.06))";
                const name = sfNode("strong", data.displayName || "Timed-out member");
                const remaining = Math.max(1, Math.ceil((Number(data.timeoutUntil) - Date.now()) / 60000));
                const detail = sfNode("p", remaining + " minute(s) remaining · Ends " + new Date(Number(data.timeoutUntil)).toLocaleString());
                const moderator = sfNode("small", "Issued by: " + (data.timedOutBy || "Unknown moderator"));
                moderator.style.display = "block";
                moderator.style.opacity = ".8";
                const issuedAt = sfNode("small", data.createdAt?.toDate
                    ? "Issued on: " + data.createdAt.toDate().toLocaleString()
                    : "Issue date unavailable");
                issuedAt.style.display = "block";
                issuedAt.style.opacity = ".8";
                const clear = sfNode("button", "End Timeout");
                clear.className = "created-server-feature-action";
                clear.onclick = async () => {
                    if (!confirm("End the timeout for " + (data.displayName || "this member") + " early?")) return;
                    clear.disabled = true;
                    try {
                        await deleteDoc(doc(db, "servers", serverId, "timeouts", data.id));
                        try {
                            await addDoc(collection(db, "servers", serverId, "auditLogs"), {
                                action: "member_timeout_ended",
                                targetUid: data.id,
                                targetName: data.displayName || "Unknown member",
                                actorUid: currentUser.uid,
                                actorName: currentUser.displayName || currentUser.email || "Server owner",
                                createdAt: serverTimestamp()
                            });
                        } catch (auditError) {
                            console.error("Timeout-end audit entry could not be saved:", auditError);
                        }
                        const index = active.findIndex(item => item.id === data.id);
                        if (index >= 0) active.splice(index, 1);
                        render();
                    } catch (error) {
                        console.error("Timeout removal failed:", error);
                        clear.disabled = false;
                        alert(error.code === "permission-denied"
                            ? "Timeout removal denied. Publish the latest Firestore rules."
                            : "Timeout could not be ended.");
                    }
                };
                row.append(name, detail, moderator, issuedAt, clear);
                list.append(row);
            });
        };
        searchInput.addEventListener("input", render);
        exportButton.onclick = () => {
            const term = searchInput.value.trim().toLowerCase();
            const filtered = active.filter(data => !term || [data.displayName, data.uid, data.id, data.timedOutBy].join(" ").toLowerCase().includes(term));
            const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
            const rows = [["Member name", "Member UID", "Timed out by UID", "Issued at", "Timeout ends"]];
            filtered.forEach(data => rows.push([
                data.displayName || "", data.id, data.timedOutBy || "",
                data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : "",
                new Date(Number(data.timeoutUntil)).toISOString()
            ]));
            const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
            const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "diamond-lounge-active-timeouts-" + serverId + ".csv";
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        render();
    } catch (error) {
        console.error("Timeout list load failed:", error);
        summary.textContent = "";
        list.textContent = error.code === "permission-denied"
            ? "Access denied. Publish the latest Firestore rules."
            : "Timeouts could not be loaded.";
    }
}

async function serverModerationLogDialog() {
    if (!activeCreatedServerId || !currentUser) return;
    if (activeCreatedServerOwnerUid !== currentUser.uid) {
        alert("Only the server owner can view the moderation log.");
        return;
    }
    const serverId = activeCreatedServerId;
    const content = serverFeatureDialog("Moderation Log");
    content.append(sfNode("p", "Review, search, and export this server's recent moderation actions."));
    const controls = document.createElement("div");
    controls.style.display = "grid";
    controls.style.gridTemplateColumns = "repeat(auto-fit,minmax(min(100%,180px),1fr))";
    controls.style.gap = "8px";
    controls.style.width = "100%";
    controls.style.minWidth = "0";
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search member or moderator…";
    searchInput.setAttribute("aria-label", "Search moderation log");
    const actionFilter = document.createElement("select");
    actionFilter.setAttribute("aria-label", "Filter moderation actions");
    [["all","All actions"],["member_banned","Bans"],["member_unbanned","Unbans"],["member_removed","Member removals"],["member_timed_out","Timeouts"],["member_timeout_ended","Ended timeouts"]].forEach(([value,label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        actionFilter.append(option);
    });
    controls.append(searchInput, actionFilter);
    content.append(controls);
    const summary = sfNode("small", "Loading moderation history…");
    content.append(summary);
    const exportButton = sfNode("button", "Export Filtered Log (CSV)");
    exportButton.className = "created-server-feature-action";
    exportButton.disabled = true;
    content.append(exportButton);
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "9px";
    content.append(list);
    try {
        const entries = await getDocs(query(
            collection(db, "servers", serverId, "auditLogs"),
            orderBy("createdAt", "desc"),
            limit(50)
        ));
        if (activeCreatedServerId !== serverId || !content.isConnected) return;
        const records = entries.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        const actionLabel = data => data.action === "member_removed" ? "Removed member" : data.action === "member_banned" ? "Banned member"
            : data.action === "member_unbanned" ? "Unbanned member"
            : data.action === "member_timeout_ended" ? "Ended member timeout early"
            : data.action === "member_timed_out" ? "Timed out member (10 minutes)"
            : String(data.action || "Moderation action");
        const render = () => {
            const term = searchInput.value.trim().toLowerCase();
            const action = actionFilter.value;
            const filtered = records.filter(data => {
                if (action !== "all" && data.action !== action) return false;
                const haystack = [data.targetName, data.targetUid, data.actorName, data.actorUid, actionLabel(data)].join(" ").toLowerCase();
                return !term || haystack.includes(term);
            });
            summary.textContent = filtered.length + " of " + records.length + " recent actions shown (maximum 50 loaded).";
            exportButton.disabled = filtered.length === 0;
            list.replaceChildren();
            if (!filtered.length) {
                list.append(sfNode("p", records.length ? "No moderation actions match this filter." : "No moderation actions recorded yet."));
                return;
            }
            filtered.forEach(data => {
                const card = document.createElement("article");
                card.style.padding = "12px";
                card.style.borderRadius = "12px";
                card.style.border = "1px solid rgba(190,220,255,.2)";
                card.style.background = "linear-gradient(135deg,rgba(255,255,255,.12),rgba(125,177,220,.06))";
                const target = data.targetName || data.targetUid || "Unknown member";
                const when = data.createdAt?.toDate ? data.createdAt.toDate().toLocaleString() : "Time unavailable";
                card.append(
                    sfNode("strong", actionLabel(data) + " · " + target),
                    sfNode("p", "By: " + (data.actorName || data.actorUid || "Unknown moderator") + (data.actorName && data.actorUid ? " · " + data.actorUid : "")),
                    sfNode("small", when)
                );
                list.append(card);
            });
        };
        searchInput.addEventListener("input", render);
        actionFilter.addEventListener("change", render);
        exportButton.onclick = () => {
            const term = searchInput.value.trim().toLowerCase();
            const action = actionFilter.value;
            const filtered = records.filter(data => {
                if (action !== "all" && data.action !== action) return false;
                return !term || [data.targetName, data.targetUid, data.actorName, data.actorUid, actionLabel(data)].join(" ").toLowerCase().includes(term);
            });
            const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
            const rows = [["Action", "Target name", "Target UID", "Moderator name", "Moderator UID", "Timestamp"]];
            filtered.forEach(data => {
                const timestamp = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : "";
                rows.push([actionLabel(data), data.targetName || "", data.targetUid || "", data.actorName || "", data.actorUid || "", timestamp]);
            });
            const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
            const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "diamond-lounge-moderation-log-" + serverId + ".csv";
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        render();
    } catch (error) {
        console.error("Moderation log load failed:", error);
        summary.textContent = "";
        list.textContent = error.code === "permission-denied"
            ? "Access denied. Publish the latest Firestore rules to enable owner-only moderation logs."
            : "Moderation log could not be loaded. Please try again.";
    }
}

async function serverRolesDialog() {
    if (!activeCreatedServerId || !currentUser) return;
    if (activeCreatedServerOwnerUid !== currentUser.uid) {
        alert("Only the server owner can manage roles.");
        return;
    }

    const serverId = activeCreatedServerId;
    const content = serverFeatureDialog("Server Roles & Permissions");
    content.append(sfNode("p", "Create roles, choose their permissions, then assign them from Server Members."));

    const nameInput = document.createElement("input");
    nameInput.placeholder = "Role name";
    nameInput.maxLength = 30;
    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = "#c7a96b";
    const permissionsBox = document.createElement("div");
    permissionsBox.style.display = "grid";
    permissionsBox.style.gridTemplateColumns = "repeat(auto-fit,minmax(170px,1fr))";
    permissionsBox.style.gap = "8px";
    const permissionChecks = new Map();
    SERVER_PERMISSION_OPTIONS.forEach(([value, labelText]) => {
        const label = document.createElement("label");
        label.style.display = "flex";
        label.style.alignItems = "center";
        label.style.gap = "7px";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = value;
        checkbox.style.width = "auto";
        label.append(checkbox, document.createTextNode(labelText));
        permissionsBox.append(label);
        permissionChecks.set(value, checkbox);
    });

    const save = sfNode("button", "Create role");
    save.className = "created-server-feature-action";
    const cancel = sfNode("button", "Cancel edit");
    cancel.className = "created-server-feature-action";
    cancel.hidden = true;
    const status = sfNode("span", "");
    let editingRoleId = null;

    const resetForm = () => {
        editingRoleId = null;
        nameInput.value = "";
        colorInput.value = "#c7a96b";
        permissionChecks.forEach(checkbox => checkbox.checked = false);
        save.textContent = "Create role";
        cancel.hidden = true;
    };
    cancel.onclick = resetForm;
    save.onclick = async () => {
        const name = nameInput.value.trim();
        if (name.length < 2 || name.length > 30) {
            alert("Role names must be between 2 and 30 characters.");
            return;
        }
        const permissions = [...permissionChecks.entries()]
            .filter(([, checkbox]) => checkbox.checked)
            .map(([value]) => value);
        save.disabled = true;
        try {
            const roleData = {
                name,
                nameLower: name.toLowerCase(),
                color: colorInput.value,
                permissions,
                managed: false,
                updatedAt: serverTimestamp()
            };
            if (editingRoleId) {
                await updateDoc(doc(db, "servers", serverId, "roles", editingRoleId), roleData);
                status.textContent = "Role updated.";
            } else {
                await addDoc(collection(db, "servers", serverId, "roles"), {
                    ...roleData, createdBy: currentUser.uid, createdAt: serverTimestamp()
                });
                status.textContent = "Role created.";
            }
            await refreshServerMemberPermissions(serverId);
            resetForm();
            await loadRoles();
        } catch (error) {
            console.error("Role save failed:", error);
            status.textContent = error.code === "permission-denied"
                ? "Firebase denied this change. Publish updated rules."
                : "Role could not be saved.";
        } finally {
            save.disabled = false;
        }
    };

    content.append(sfNode("label", "Role name"), nameInput,
        sfNode("label", "Role color"), colorInput,
        sfNode("h3", "Permissions"), permissionsBox, save, cancel, status);
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "8px";
    content.append(sfNode("h3", "Existing roles"));
    const roleSearch = document.createElement("input");
    roleSearch.type = "search";
    roleSearch.placeholder = "Search roles or permissions…";
    roleSearch.setAttribute("aria-label", "Search server roles");
    const roleSummary = sfNode("small", "Loading roles…");
    const exportRoles = sfNode("button", "Export Filtered Roles (CSV)");
    exportRoles.className = "created-server-feature-action";
    exportRoles.disabled = true;
    content.append(roleSearch, roleSummary, exportRoles, list);
    let roleEntries = [];

    async function loadRoles() {
        const snapshot = await getDocs(collection(db, "servers", serverId, "roles"));
        roleEntries = snapshot.docs
            .map(entry => ({ id: entry.id, ...entry.data() }))
            .sort((a, b) => (b.position || 0) - (a.position || 0));
        renderRoles();
    }

    function renderRoles() {
        const term = roleSearch.value.trim().toLowerCase();
        const entries = roleEntries.filter(role => !term || [role.name, role.id, ...(role.permissions || [])].join(" ").toLowerCase().includes(term));
        roleSummary.textContent = entries.length + " of " + roleEntries.length + " roles shown.";
        exportRoles.disabled = entries.length === 0;
        list.replaceChildren();
        entries.forEach(role => {
            const row = document.createElement("div");
            row.style.display = "flex";
            row.style.alignItems = "center";
            row.style.flexWrap = "wrap";
            row.style.gap = "8px";
            row.style.padding = "10px";
            row.style.background = "linear-gradient(135deg,rgba(255,255,255,.13),rgba(125,177,220,.07))";
            row.style.border = "1px solid rgba(190,220,255,.18)";
            row.style.backdropFilter = "blur(16px)";
            row.style.borderRadius = "12px";
            const dot = document.createElement("span");
            dot.style.width = "10px";
            dot.style.height = "10px";
            dot.style.borderRadius = "50%";
            dot.style.background = role.color || "#c7a96b";
            const label = sfNode("strong", role.name || role.id);
            row.append(dot, label, sfNode("span", (role.permissions || []).join(", ") || "No extra permissions"));
            if (role.id !== "owner" && !role.managed) {
                const edit = sfNode("button", "Edit");
                edit.className = "created-server-feature-action";
                edit.onclick = () => {
                    editingRoleId = role.id;
                    nameInput.value = role.name || "";
                    colorInput.value = role.color || "#c7a96b";
                    permissionChecks.forEach((checkbox, permission) => {
                        checkbox.checked = (role.permissions || []).includes(permission);
                    });
                    save.textContent = "Save role";
                    cancel.hidden = false;
                    nameInput.focus();
                };
                const remove = sfNode("button", "Delete");
                remove.className = "created-server-feature-action";
                remove.style.background = "#7c3438";
                remove.onclick = async () => {
                    if (!confirm(`Delete the ${role.name || "selected"} role?`)) return;
                    remove.disabled = true;
                    try {
                        const serverSnapshot = await getDoc(doc(db, "servers", serverId));
                        const uids = serverSnapshot.data()?.memberUids || [];
                        await Promise.all(uids.map(async uid => {
                            const memberRef = doc(db, "servers", serverId, "members", uid);
                            const memberSnapshot = await getDoc(memberRef);
                            if (!memberSnapshot.exists()) return;
                            const memberData = memberSnapshot.data();
                            const roleIds = (memberData.roleIds || []).filter(id => id !== role.id);
                            await updateDoc(memberRef, { roleIds });
                        }));
                        await deleteDoc(doc(db, "servers", serverId, "roles", role.id));
                        await refreshServerMemberPermissions(serverId);
                        if (editingRoleId === role.id) resetForm();
                        await loadRoles();
                    } catch (error) {
                        console.error("Role delete failed:", error);
                        alert("Role could not be deleted. Check the latest Firebase rules.");
                    } finally {
                        remove.disabled = false;
                    }
                };
                row.append(edit, remove);
            } else {
                row.append(sfNode("span", "Built-in owner role"));
            }
            list.append(row);
        });
    }

    roleSearch.addEventListener("input", renderRoles);
    exportRoles.onclick = () => {
        const term = roleSearch.value.trim().toLowerCase();
        const filtered = roleEntries.filter(role => !term || [role.name, role.id, ...(role.permissions || [])].join(" ").toLowerCase().includes(term));
        const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
        const rows = [["Role name", "Role ID", "Color", "Permissions", "Built-in"]];
        filtered.forEach(role => rows.push([role.name || role.id, role.id, role.color || "", (role.permissions || []).join("; "), role.id === "owner" || !!role.managed ? "Yes" : "No"]));
        const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "diamond-lounge-server-roles-" + serverId + ".csv";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    await loadRoles();
}

async function serverEventsDialog() {
    if (!activeCreatedServerId || !currentUser) return;
    const serverId = activeCreatedServerId;
    const canManageEvents = activeCreatedServerOwnerUid === currentUser.uid || await currentServerHasPermission("manageEvents");
    const content = serverFeatureDialog("Server Events");
    content.append(sfNode("p", "Create and view community events."));
    const title = document.createElement("input");
    title.placeholder = "Event name";
    title.maxLength = 80;
    title.required = true;
    const date = document.createElement("input");
    date.type = "datetime-local";
    const details = document.createElement("textarea");
    details.placeholder = "Event details (optional)";
    details.maxLength = 1000;
    details.rows = 3;
    const create = sfNode("button", "Create event");
    create.className = "created-server-feature-action";
    content.append(title, date, details, create);
    const eventSearch = document.createElement("input");
    eventSearch.type = "search";
    eventSearch.placeholder = "Search events by name or details…";
    eventSearch.setAttribute("aria-label", "Search server events");
    const eventSummary = sfNode("small", "Loading events…");
    const exportEvents = sfNode("button", "Export Filtered Events (CSV)");
    exportEvents.className = "created-server-feature-action";
    exportEvents.disabled = true;
    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "8px";
    content.append(sfNode("h3", "Upcoming / recent events"), eventSearch, eventSummary, exportEvents, list);
    const eventRef = collection(db, "servers", serverId, "events");
    let eventRecords = [];
    let editingEventId = null;
    const renderEvents = () => {
        const term = eventSearch.value.trim().toLowerCase();
        const filtered = eventRecords.filter(data =>
            !term || [data.title, data.startsAt, data.details, data.createdBy].join(" ").toLowerCase().includes(term));
        eventSummary.textContent = filtered.length + " of " + eventRecords.length + " recent events shown (maximum 20 loaded).";
        exportEvents.disabled = filtered.length === 0;
        list.replaceChildren();
        if (!filtered.length) {
            list.append(sfNode("p", eventRecords.length ? "No events match your search." : "No events yet."));
            return;
        }
        filtered.forEach(data => {
            const card = document.createElement("article");
            card.style.padding = "12px";
            card.style.border = "1px solid rgba(190,220,255,.2)";
            card.style.background = "linear-gradient(135deg,rgba(255,255,255,.13),rgba(125,177,220,.07))";
            card.style.backdropFilter = "blur(16px)";
            card.style.borderRadius = "12px";
            card.append(sfNode("strong", data.title || "Event"), sfNode("p", data.startsAt || "Time not set"), sfNode("p", data.details || ""));
            if (canManageEvents && data.id) {
                const actions = document.createElement("div");
                actions.style.display = "flex";
                actions.style.flexWrap = "wrap";
                actions.style.gap = "8px";
                const edit = sfNode("button", "Edit event");
                edit.className = "created-server-feature-action";
                edit.onclick = () => {
                    editingEventId = data.id;
                    title.value = data.title || "";
                    date.value = data.startsAt && data.startsAt !== "Time not set" ? data.startsAt : "";
                    details.value = data.details || "";
                    create.textContent = "Save event";
                    title.focus();
                };
                const remove = sfNode("button", "Delete event");
                remove.className = "created-server-feature-action";
                remove.onclick = async () => {
                    if (!confirm("Delete this server event?")) return;
                    remove.disabled = true;
                    try {
                        await deleteDoc(doc(db, "servers", serverId, "events", data.id));
                        if (editingEventId === data.id) {
                            editingEventId = null;
                            title.value = ""; date.value = ""; details.value = "";
                            create.textContent = "Create event";
                        }
                    } catch (error) {
                        console.error("Event deletion failed:", error);
                        alert("Event could not be deleted. Check Firebase permissions.");
                    } finally { remove.disabled = false; }
                };
                actions.append(edit, remove);
                card.append(actions);
            }
            list.append(card);
        });
    };
    eventSearch.addEventListener("input", renderEvents);
    exportEvents.onclick = () => {
        const term = eventSearch.value.trim().toLowerCase();
        const filtered = eventRecords.filter(data =>
            !term || [data.title, data.startsAt, data.details, data.createdBy].join(" ").toLowerCase().includes(term));
        const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
        const rows = [["Event", "Starts at", "Details", "Created by UID"]];
        filtered.forEach(data => rows.push([data.title || "", data.startsAt || "", data.details || "", data.createdBy || ""]));
        const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "diamond-lounge-server-events-" + serverId + ".csv";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const unsub = onSnapshot(query(eventRef, orderBy("createdAt", "desc"), limit(20)), snap => {
        eventRecords = snap.docs.map(entry => ({ id: entry.id, ...entry.data() }));
        renderEvents();
    }, error => { console.error("Event listener failed:", error); eventSummary.textContent = "Events unavailable."; list.textContent = "Firebase permissions may need updating."; });
    create.onclick = async () => {
        if (!canManageEvents) {
            alert("You need the Manage Events role permission to manage events.");
            return;
        }
        const eventName = title.value.trim();
        if (!eventName) { title.focus(); return; }
        create.disabled = true;
        try {
            const eventData = { title: eventName, startsAt: date.value || "Time not set", details: details.value.trim() };
            if (editingEventId) {
                await updateDoc(doc(db, "servers", serverId, "events", editingEventId), eventData);
                editingEventId = null;
                create.textContent = "Create event";
            } else {
                await addDoc(eventRef, { ...eventData, createdBy: currentUser.uid, createdAt: serverTimestamp() });
            }
            title.value = ""; date.value = ""; details.value = "";
        } catch (error) { console.error("Event creation failed:", error); alert("Event creation failed. Firebase permissions may need updating."); }
        finally { create.disabled = false; }
    };
    document.getElementById("serverFeatureDialog")?.querySelector(".created-server-feature-close")?.addEventListener("click", unsub, { once: true });
}

function openServer(server) {
    syncCreatedServerPanelLayout();
    if (!server?.id) return;
    if (primaryVoiceChannelName) closePrimaryVoiceCallView();
    const channelsSidebar = document.getElementById("channelsSidebar");
    // On mobile, this is the drawer's second column and must stay visible
    // while the created-server channel panel is moved into it.
    if (channelsSidebar) channelsSidebar.hidden = !window.matchMedia("(max-width: 900px)").matches;
    placeProfileCardInVisibleSidebar(true);
    parkCreatedServerVoiceCall();
    restoreCreatedServerVoiceMedia();

    stopPublicMessages();
    stopDirectMessages();

    activeTextChannel = null;
    selectedMember = null;
    currentConversationId = null;
    activeCreatedServerId = server.id;
activeCreatedServerRecord = server;
activeCreatedServerOwnerUid = server.ownerUid || null;
currentServerCanManageChannels = activeCreatedServerOwnerUid === currentUser?.uid;
    startServerJoinRequestsListener(server.id);
if (!currentServerCanManageChannels) {
    const permissionServerId = server.id;
    void currentServerHasPermission("manageChannels").then(granted => {
        if (activeCreatedServerId === permissionServerId && granted) {
            currentServerCanManageChannels = true;
            renderCreatedServerChannels();
        }
    });
}
activeCreatedServerChannelId = null;
activeCreatedServerChannelType = "text";

    // Hide the VIP-LOUNGE and DM sidebars.
    if (loungeSidebar) loungeSidebar.hidden = true;
    if (dmSidebar) dmSidebar.hidden = true;
    if (communitySidebar) communitySidebar.hidden = true;

    hideMainViews();

    if (serverView) serverView.hidden = false;
    if (createdServerMessages) {
        createdServerMessages.textContent = "Loading channels…";
        createdServerMessages.classList.remove("is-voice-call-view");
    }
    loadCreatedServerChannels(server.id);
    if (serverViewName) serverViewName.textContent = server.name;
    if (serverWelcomeName) serverWelcomeName.textContent = server.name;
    const menuName = document.getElementById("createdServerMenuName");
    if (menuName) menuName.textContent = "SERVER MENU";
    const identityIcon = document.getElementById("createdServerIdentityIcon");
    if (identityIcon) identityIcon.src = server.iconUrl || "diamond.gif";

    if (serverViewVisibility) {
        serverViewVisibility.textContent =
            server.visibility === "public"
                ? "Public server — anyone can join"
                : "Private server — invite only";
    }

    document.body.classList.remove("dm-mode");

    if (mainServerButton) {
        mainServerButton.classList.remove("selected");
        mainServerButton.setAttribute("aria-pressed", "false");
    }

    if (dmHomeButton) {
        dmHomeButton.classList.remove("selected");
        dmHomeButton.setAttribute("aria-pressed", "false");
    }

    clearServerSelections();

    const serverButton = server.button ||
        [...(createdServers?.querySelectorAll(".created-server") || [])]
            .find(button => button.dataset.serverId === server.id);
    serverButton?.classList.add("selected");
    serverButton?.setAttribute("aria-pressed", "true");

    updateCreatedServerVoiceUI();
    syncCreatedServerPanelLayout();
    // Selecting a server should not dismiss the mobile navigation panel.
}

function closeServerContextMenu() {
    serverContextMenu?.remove();
    serverContextMenu = null;
}

function showServerContextMenu(event, server) {
    if (!server?.id || !currentUser) return;
    event.preventDefault();
    closeServerContextMenu();

    const menu = document.createElement("div");
    menu.className = "server-context-menu dl-context-menu";
    menu.setAttribute("role", "menu");

    const addItem = (label, action, danger = false) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "dl-context-item" + (danger ? " danger" : "");
        item.setAttribute("role", "menuitem");
        item.textContent = label;
        item.addEventListener("click", () => {
            closeServerContextMenu();
            action();
        });
        menu.appendChild(item);
    };

    addItem("Mark as Read", () => openServer(server));
    addItem("Invite People", () => void serverInviteDialog(server));
    addItem("Server Members", () => {
        openServer(server);
        setTimeout(() => void serverMembersDialog(), 150);
    });
    addItem("Server Events", () => {
        openServer(server);
        setTimeout(() => void serverEventsDialog(), 150);
    });
    if (server.ownerUid === currentUser.uid) {
        addItem("Server Roles & Permissions", () => {
            openServer(server);
            setTimeout(() => void serverRolesDialog(), 150);
        });
        addItem("Server Settings", () => {
            openServer(server);
            setTimeout(() => void serverSettingsDialog(), 150);
        });
        addItem("Moderation Log", () => {
            openServer(server);
            setTimeout(() => void serverModerationLogDialog(), 150);
        });
        addItem("Server Ban List", () => {
            openServer(server);
            setTimeout(() => void serverBanListDialog(), 150);
        });
        addItem("Active Timeouts", () => {
            openServer(server);
            setTimeout(() => void serverTimeoutListDialog(), 150);
        });
    }
    if (server.ownerUid === currentUser.uid || currentServerHasPermission("manageChannels")) {
        addItem("Create Text Channel", () => {
            openServer(server);
            setTimeout(() => void createCreatedServerChannel("text"), 150);
        });
        addItem("Create Voice Channel", () => {
            openServer(server);
            setTimeout(() => void createCreatedServerChannel("voice"), 150);
        });
    }
    if (server.ownerUid === currentUser.uid) {
        addItem("Join Requests", () => {
            openServer(server);
            setTimeout(() => renderServerJoinRequestsDialog(), 150);
        });
    }
    addItem("Copy Server ID", () => {
        void navigator.clipboard?.writeText(String(server.id));
    });
    if (server.ownerUid === currentUser.uid) {
        addItem("Delete Server", () => void deleteServer(server), true);
    }

    menu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - 220))}px`;
    menu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - 220))}px`;
    document.body.appendChild(menu);
    serverContextMenu = menu;
    document.addEventListener("click", closeServerContextMenu, { once: true });
}

async function deleteServer(server) {
    if (
        !server?.id ||
        !currentUser ||
        server.ownerUid !== currentUser.uid
    ) return;

    try {
        await deleteDoc(doc(db, "servers", server.id));
        server.button?.remove();

        if (activeCreatedServerId === server.id) {
            activeCreatedServerId = null;

            stopPublicMessages();
            stopDirectMessages();

            showLoungeSidebar();
            showEmptyView();
            clearServerSelections();

            if (mainServerButton) {
                mainServerButton.classList.add("selected");
                mainServerButton.setAttribute("aria-pressed", "true");
            }
        }
    } catch (error) {
        console.error("Server deletion failed:", error);

        alert(
            error.code === "permission-denied"
                ? "Firebase denied deletion. Check the server owner delete rule."
                : "The server could not be deleted. Please try again."
        );
    }
}

function makeServerIcon(server) {
    const icon = document.createElement("button");

    icon.type = "button";
    icon.className = "server-icon created-server";
    icon.title = server.name;
    icon.dataset.serverId = server.id;
    icon.setAttribute("aria-label", `Open ${server.name}`);
    icon.setAttribute("aria-pressed", "false");
    if (typeof server.iconUrl === "string" && server.iconUrl.trim()) {
        const img = document.createElement("img");
        img.src = server.iconUrl;
        img.alt = "";
        img.draggable = false;
        img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;";
        img.addEventListener("error", () => {
            img.remove();
            icon.style.overflow = "visible";
            icon.textContent = server.name.trim().charAt(0).toUpperCase();
        }, { once: true });
        icon.style.overflow = "hidden";
        icon.replaceChildren(img);
    } else {
        icon.textContent = server.name.trim().charAt(0).toUpperCase();
    }

    server.button = icon;

    icon.addEventListener("click", (event) => {
        if (suppressServerClick) {
            event.preventDefault();
            event.stopPropagation();
            suppressServerClick = false;
            return;
        }

        openServer(server);
    });

    // COMPUTER RIGHT-CLICK
    icon.addEventListener("contextmenu", (event) => {
        showServerContextMenu(event, server);
    });

    // MOBILE LONG-PRESS
    icon.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch") return;

        clearTimeout(serverLongPressTimer);
        suppressServerClick = false;

        serverLongPressTimer = setTimeout(() => {
            suppressServerClick = true;

            showServerContextMenu(
                {
                    preventDefault() {},
                    clientX: event.clientX,
                    clientY: event.clientY
                },
                server
            );
        }, 650);
    });

    icon.addEventListener("pointerup", () => {
        clearTimeout(serverLongPressTimer);
    });

    icon.addEventListener("pointercancel", () => {
        clearTimeout(serverLongPressTimer);
    });

    icon.addEventListener("pointerleave", () => {
        clearTimeout(serverLongPressTimer);
    });

    return icon;
}
// Load saved servers while hiding the old THEAGENTS server.
async function loadServerIcons() {
    if (!currentUser || !createdServers) return;

    try {
        const snapshot = await getDocs(
            query(
                collection(db, "servers"),
                where("memberUids", "array-contains", currentUser.uid)
            )
        );

        const savedServers = snapshot.docs
            .map((entry) => {
                const data = entry.data();

                return {
                    id: entry.id,
                    name:
                        typeof data.name === "string" && data.name.trim()
                            ? data.name.trim()
                            : "Server",
                    visibility: data.visibility || "private",
                    iconUrl: typeof data.iconUrl === "string" ? data.iconUrl : "",
                    ownerUid: data.ownerUid || "",
                    createdAt: data.createdAt || null
                };
            })
            .filter((server) => {
                const normalizedName = normalizeServerName(server.name);

                return (
                    normalizedName !== "vip-lounge" &&
                    normalizedName !== normalizeServerName("💎THEAGENTS🤍")
                );
            });

        savedServers.sort((a, b) => {
            const aOwned = a.ownerUid === currentUser.uid ? 1 : 0;
            const bOwned = b.ownerUid === currentUser.uid ? 1 : 0;

            if (aOwned !== bOwned) {
                return bOwned - aOwned;
            }

            const aTime =
                a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;

            const bTime =
                b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;

            return aTime - bTime;
        });

        createdServers.replaceChildren();

        const displayedNames = new Set();

        savedServers.forEach((server) => {
            const normalizedName = normalizeServerName(server.name);

            if (!normalizedName || displayedNames.has(normalizedName)) {
                return;
            }

            displayedNames.add(normalizedName);
            const button = makeServerIcon(server);
            if (activeCreatedServerId === server.id) {
                button.classList.add("selected");
                button.setAttribute("aria-pressed", "true");
            }
            createdServers.appendChild(button);
        });
    } catch (error) {
        console.warn("Saved servers could not be listed:", error);
    }
}

// ==================================================
// LOGOUT
// ==================================================

async function logoutUser() {
    try {
        setMobileSidebar(false);
        closeServerContextMenu();

        stopPublicMessages();
        stopDirectMessages();
        stopMemberListener();

        if (window.leaveVoiceChat) {
            await window.leaveVoiceChat();
        }

        await signOut(auth);
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout failed:", error);
        alert("Unable to log out. Please try again.");
    }
}

logoutButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void logoutUser();
});

// ==================================================
// PROFILE AVATARS AND PROFILE EDITOR
// ==================================================

const AVATAR_STYLES = {
    diamond: {
        background: "linear-gradient(145deg,#2b2924,#141416)",
        color: "#e1c98f",
        glyph: "\u2726"
    },
    gold: {
        background: "linear-gradient(145deg,#c7a96b,#8b7040)",
        color: "#1a1610",
        glyph: "G"
    },
    silver: {
        background: "linear-gradient(145deg,#c9ccd2,#8d9198)",
        color: "#191a1d",
        glyph: "S"
    },
    emerald: {
        background: "linear-gradient(145deg,#4f8a63,#2c5740)",
        color: "#eef7f0",
        glyph: "E"
    },
    ruby: {
        background: "linear-gradient(145deg,#a5535a,#6f2f36)",
        color: "#fbeeee",
        glyph: "R"
    },
    royal: {
        background: "linear-gradient(145deg,#5a5fa5,#33376f)",
        color: "#eeeffb",
        glyph: "V"
    }
};

function avatarStyleFor(key) {
    return AVATAR_STYLES[key] || AVATAR_STYLES.diamond;
}

function applyAvatar(key) {
    currentAvatar = AVATAR_STYLES[key] ? key : "diamond";
    const style = avatarStyleFor(currentAvatar);

    if (uploadedPicture) {
        if (myProfilePicture) {
            myProfilePicture.style.background = "transparent";
            myProfilePicture.style.backgroundImage =
                `url("${uploadedPicture}")`;
            myProfilePicture.style.backgroundSize = "contain";
            myProfilePicture.style.backgroundPosition = "center";
            myProfilePicture.style.backgroundRepeat = "no-repeat";
            myProfilePicture.style.color = "transparent";
            myProfilePicture.textContent = "";
        }

        if (profilePreviewImage) {
            profilePreviewImage.src = uploadedPicture;
            profilePreviewImage.alt = "Your profile picture";
            profilePreviewImage.style.display = "block";
            profilePreviewImage.style.background = "transparent";
            profilePreviewImage.style.objectFit = "contain";
        }

        profileChoiceButtons.forEach((button) => {
            button.classList.remove("selected");
        });

        return;
    }

    if (myProfilePicture) {
        myProfilePicture.style.backgroundImage = "none";
        myProfilePicture.style.background = style.background;
        myProfilePicture.style.color = style.color;
        myProfilePicture.textContent =
            currentAvatar === "diamond" ? "\u2726" : style.glyph;
    }

    if (profilePreviewImage) {
        profilePreviewImage.removeAttribute("src");
        profilePreviewImage.alt = `${currentAvatar} avatar`;
        profilePreviewImage.style.display = "block";
        profilePreviewImage.style.background = style.background;
        profilePreviewImage.style.objectFit = "contain";
    }

    profileChoiceButtons.forEach((button) => {
        button.classList.toggle(
            "selected",
            button.dataset.avatar === currentAvatar
        );
    });
    applyProfileCosmetics();
}

function renderProfileAvatarDraft(key, picture = "") {
    const avatarKey = AVATAR_STYLES[key] ? key : "diamond";
    const style = avatarStyleFor(avatarKey);
    if (profilePreviewImage) {
        if (picture) {
            profilePreviewImage.src = picture;
            profilePreviewImage.alt = "Profile picture preview";
            profilePreviewImage.style.background = "transparent";
            profilePreviewImage.style.objectFit = "contain";
        } else {
            profilePreviewImage.removeAttribute("src");
            profilePreviewImage.alt = avatarKey + " avatar preview";
            profilePreviewImage.style.background = style.background;
            profilePreviewImage.style.objectFit = "contain";
        }
        profilePreviewImage.style.display = "block";
    }
    profileChoiceButtons.forEach(button => button.classList.toggle("selected", !picture && button.dataset.avatar === avatarKey));
}
function addCalendarMonths(date, months) {
    const result = new Date(date);
    const day = result.getDate();
    result.setDate(1);
    result.setMonth(result.getMonth() + months);
    result.setDate(Math.min(day, new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));
    return result;
}

async function loadProfile() {
    if (!currentUser) return;
    let purchasedSilverGif = false;
    let purchasedCustomizationCollection = false;
    let purchasedNameChangePass = false;
    let purchasedCategoryEntitlements = {};
    try {
        const ent = await getDoc(doc(db, "premiumEntitlements", currentUser.uid));
        const data = ent.exists() ? ent.data() : {};
        purchasedSilverGif = data.silverGifPack === true;
        purchasedCustomizationCollection = data.customizationCollection === true;
        purchasedNameChangePass = data.nameChangePass === true;
        purchasedCategoryEntitlements = { profileAuras:data.profileAuras===true, avatarFrames:data.avatarFrames===true, nameplateStyles:data.nameplateStyles===true, profileBadges:data.profileBadges===true, profileBackdrops:data.profileBackdrops===true };
        aiVoiceEntitlements = { feminine:data.aiVoiceFeminine===true, masculine:data.aiVoiceMasculine===true };
    } catch (error) { console.warn("Premium entitlements could not be loaded:", error); }
    customizationCollectionEntitled = purchasedCustomizationCollection;
    window.diamondAssistantVoiceEntitlements = { feminine:isDiamondLoungeOwner()||aiVoiceEntitlements.feminine, masculine:isDiamondLoungeOwner()||aiVoiceEntitlements.masculine };
    premiumCategoryEntitlements = purchasedCategoryEntitlements;
    silverGifEntitled = isDiamondLoungeOwner() || purchasedSilverGif;
    syncCustomizationShopOwnerState();
    const uploadLabel = document.querySelector('label[for="profileUploadInput"]');
    if (uploadLabel) uploadLabel.textContent = silverGifEntitled ? "Upload your own picture or Silver GIF" : "Upload your own picture";

    try {
        const snapshot = await getDoc(doc(db, "users", currentUser.uid));
        const data = snapshot.exists() ? snapshot.data() : {};
        const nameStatus = document.getElementById("dlNameChangeStatus");
        const storedNextFree = data.nextFreeNameChangeAt?.toDate?.() || (data.nextFreeNameChangeAt ? new Date(data.nextFreeNameChangeAt) : null);
        const lastNameChange = data.lastNameChangeAt?.toDate?.() || (data.lastNameChangeAt ? new Date(data.lastNameChangeAt) : null);
        // Apply the 90-day rule to members whose previous record used the old six-month schedule.
        const nextFree = lastNameChange ? addCalendarMonths(lastNameChange, 3) : storedNextFree;
        const ownerNameExempt = isDiamondLoungeOwner();
        const freeNameChangeAvailable = !nextFree || nextFree <= new Date();
        const canChangeDisplayName = ownerNameExempt || freeNameChangeAvailable || purchasedNameChangePass;
        if (profileDisplayName) {
            profileDisplayName.disabled = !canChangeDisplayName;
            profileDisplayName.setAttribute("aria-disabled", String(!canChangeDisplayName));
            profileDisplayName.title = canChangeDisplayName
                ? "Your display name can be changed now."
                : "Display-name changes unlock on " + nextFree.toLocaleDateString() + " or with the $0.86 early-change pass.";
        }
        const buyNamePassButton = document.getElementById("dlBuyNameChangePass");
        if (buyNamePassButton) {
            buyNamePassButton.hidden = ownerNameExempt || purchasedNameChangePass;
            buyNamePassButton.disabled = ownerNameExempt || purchasedNameChangePass;
            if (purchasedNameChangePass) buyNamePassButton.textContent = "Early-change pass · Purchased";
        }
        if (nameStatus) {
            nameStatus.textContent = ownerNameExempt
                ? "Owner access: display-name changes are always unlocked."
                : purchasedNameChangePass
                    ? "Your $0.86 early-change pass is ready. Save your new display name to use it."
                    : freeNameChangeAvailable
                        ? "Your free display-name change is available."
                        : "Display-name changes are locked until " + nextFree.toLocaleDateString() + ". Purchase the $0.86 pass to unlock an instant change.";
        }

        if (typeof data.displayName === "string" && data.displayName) {
            if (profileDisplayName) profileDisplayName.value = data.displayName;
            if (profileName) {
                profileName.textContent = data.displayName;
            }

            const currentName = currentUserElement?.querySelector("span");

            if (currentName) {
                currentName.textContent = data.displayName;
            }
        }

        uploadedPicture =
            typeof data.picture === "string" ? data.picture : "";
        selectedUploadedPicture = uploadedPicture;
        currentProfileBadges = Array.isArray(data.badges)
            ? data.badges.map(value => String(value).trim()).filter(Boolean).slice(0, 4)
            : [];
        currentProfileCosmetics = (hasCustomizationCollectionAccess() || Object.values(premiumCategoryEntitlements).some(Boolean))
            ? normalizeProfileCosmetics(data.cosmetics)
            : normalizeProfileCosmetics({});
        selectedProfileCosmetics = {
            ...currentProfileCosmetics,
            badges: [...currentProfileCosmetics.badges]
        };

        currentAvatar = typeof data.avatar === "string" && AVATAR_STYLES[data.avatar] ? data.avatar : "diamond";
        selectedAvatar = currentAvatar;
        applyAvatar(currentAvatar);
        applyProfileCosmetics();
        renderCosmeticPickers();
    } catch (error) {
        console.warn("Profile could not be read:", error);

        uploadedPicture = "";
        applyAvatar("diamond");
    }
}

function openProfileModal() {
    if (!profileModal || !currentUser) return;

    selectedAvatar = currentAvatar;
    selectedUploadedPicture = uploadedPicture;
    if (profileDisplayName) profileDisplayName.value = String(profileName?.textContent || currentUser?.displayName || "Member").trim();
    pendingGifFile = null;
    rawPicture = "";
    if (profileBadgesInput) {
        profileBadgesInput.value = currentProfileBadges.join(", ");
    }
    selectedProfileCosmetics = {
        ...currentProfileCosmetics,
        badges: [...currentProfileCosmetics.badges]
    };
    renderCosmeticPickers();
    applyProfileCosmeticsToPreview();
    renderProfileAvatarDraft(selectedAvatar, selectedUploadedPicture);

    if (profileStatus) {
        profileStatus.textContent = "";
        profileStatus.className = "";
    }

    rawPicture = "";

    if (profileCrop) {
        profileCrop.hidden = true;
    }

    if (profileUploadInput) {
        profileUploadInput.value = "";
    }

    applyAvatar(currentAvatar);

    profileModal.hidden = false;
    document.body.classList.add("modal-open");

    if (profileBadgesInput) profileBadgesInput.hidden = true;
    toggleVoiceTagsEditor?.setAttribute("aria-expanded", "false");
    const voiceTagsMarker = toggleVoiceTagsEditor?.querySelector("span");
    if (voiceTagsMarker) voiceTagsMarker.textContent = "＋";
}

function closeProfileModal() {
    if (!profileModal || profileModal.hidden) return;

    profileModal.hidden = true;
    document.body.classList.remove("modal-open");
    selectedProfileCosmetics = {
        ...currentProfileCosmetics,
        badges: [...currentProfileCosmetics.badges]
    };
    selectedAvatar = currentAvatar;
    selectedUploadedPicture = uploadedPicture;
    pendingGifFile = null;
    applyAvatar(currentAvatar);
    applyProfileCosmetics();

    if (profileStatus) {
        profileStatus.textContent = "";
    }

    rawPicture = "";

    if (profileCrop) {
        profileCrop.hidden = true;
    }
    selectedAvatar = currentAvatar;
    selectedUploadedPicture = uploadedPicture;
    pendingGifFile = null;
    if (profileUploadInput) profileUploadInput.value = "";
    applyAvatar(currentAvatar);
}

profileButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openProfileModal();
});

closeProfileModalButton?.addEventListener("click", closeProfileModal);
cancelProfileEdit?.addEventListener("click", closeProfileModal);

profileModal?.addEventListener("click", (event) => {
    if (event.target === profileModal) {
        closeProfileModal();
    }
});

// ==================================================
// PROFILE IMAGE CROPPING AND UPLOAD
// ==================================================

function applyCropTransform() {
    if (!cropImage) return;

    cropImage.style.transformOrigin = "center center";
    cropImage.style.transform =
        `translate(${cropX}px, ${cropY}px) scale(${cropScale})`;
}

cropZoom?.addEventListener("input", () => {
    cropScale = Number(cropZoom.value) / 100;
    applyCropTransform();
});

cropImage?.addEventListener("pointerdown", (event) => {
    dragging = true;

    dragStartX = event.clientX - cropX;
    dragStartY = event.clientY - cropY;

    cropImage.setPointerCapture(event.pointerId);
});

cropImage?.addEventListener("pointermove", (event) => {
    if (!dragging) return;

    cropX = event.clientX - dragStartX;
    cropY = event.clientY - dragStartY;

    applyCropTransform();
});

["pointerup", "pointercancel"].forEach((type) => {
    cropImage?.addEventListener(type, () => {
        dragging = false;
    });
});

function renderCroppedPicture() {
    return new Promise((resolve, reject) => {
        if (!rawPicture) {
            resolve("");
            return;
        }

        const image = new Image();

        image.onload = () => {
            const SIZE = 192;
            const FRAME = 160;

            const canvas = document.createElement("canvas");
            canvas.width = SIZE;
            canvas.height = SIZE;

            const ctx = canvas.getContext("2d");

            if (!ctx) {
                reject(new Error("Could not create the image crop."));
                return;
            }

            const ratio = SIZE / FRAME;

            // Fit the entire selected portrait inside the saved square. Using
            // max() cropped tall full-body photos at the top and bottom.
            const baseScale = Math.min(
                FRAME / image.width,
                FRAME / image.height
            );

            const scale = baseScale * cropScale * ratio;
            const drawW = image.width * scale;
            const drawH = image.height * scale;

            const dx = SIZE / 2 - drawW / 2 + cropX * ratio;
            const dy = SIZE / 2 - drawH / 2 + cropY * ratio;

            ctx.drawImage(image, dx, dy, drawW, drawH);

            try {
                resolve(canvas.toDataURL("image/jpeg", 0.82));
            } catch (error) {
                reject(error);
            }
        };

        image.onerror = () => {
            reject(new Error("The selected image could not be loaded."));
        };

        image.src = rawPicture;
    });
}

document.getElementById("resetProfilePicture")?.addEventListener("click", () => {
    selectedUploadedPicture = "";
    rawPicture = "";
    pendingGifFile = null;
    selectedAvatar = "diamond";
    renderProfileAvatarDraft(selectedAvatar, "");
    if (profileUploadInput) profileUploadInput.value = "";
    if (profileCrop) profileCrop.hidden = true;
    if (cropZoom) cropZoom.value = "100";
    cropScale = 1; cropX = 0; cropY = 0;
    if (profileStatus) { profileStatus.textContent = "Diamond avatar selected. Click Save profile to apply it."; profileStatus.className = "success"; }
});

profileChoiceButtons.forEach((button) => {
    button.addEventListener("click", () => {
        selectedUploadedPicture = "";
        rawPicture = "";
        pendingGifFile = null;
        selectedAvatar = button.dataset.avatar;
        renderProfileAvatarDraft(selectedAvatar, "");

        if (profileUploadInput) {
            profileUploadInput.value = "";
        }

        if (profileCrop) {
            profileCrop.hidden = true;
        }

    });
});

profileUploadInput?.addEventListener("change", () => {
    const file = profileUploadInput.files?.[0]; if (!file) return;
    const gif = file.type === "image/gif" || file.name.toLowerCase().endsWith(".gif");
    if (!file.type.startsWith("image/")) { if (profileStatus) { profileStatus.textContent = "Choose an image file."; profileStatus.className = "error"; } profileUploadInput.value = ""; return; }
    if (gif && !silverGifEntitled) { if (profileStatus) { profileStatus.textContent = "GIF profile pictures require the Silver GIF Pack. Purchase it, then refresh."; profileStatus.className = "error"; } profileUploadInput.value = ""; return; }
    if (gif && file.size > 400*1024) { if (profileStatus) { profileStatus.textContent = "GIFs must be 400 KB or smaller. This keeps profile uploads within the free Firestore document size limit."; profileStatus.className = "error"; } profileUploadInput.value = ""; return; }
    if (!gif && file.size > 5*1024*1024) { if (profileStatus) { profileStatus.textContent = "Please choose an image smaller than 5 MB."; profileStatus.className = "error"; } profileUploadInput.value = ""; return; }
    if (gif) { pendingGifFile=file; rawPicture=""; selectedUploadedPicture=""; if(profileCrop)profileCrop.hidden=true; if(profilePreviewImage){profilePreviewImage.src=URL.createObjectURL(file);profilePreviewImage.style.display="block";profilePreviewImage.alt="Selected animated GIF preview";} if(profileStatus){profileStatus.textContent="Silver GIF selected (up to 400 KB). Click Save profile to apply it.";profileStatus.className="success";} return; }
    pendingGifFile=null; const reader=new FileReader();
    reader.onload=()=>{rawPicture=String(reader.result||"");selectedUploadedPicture="";cropScale=1;cropX=0;cropY=0;if(profileCrop)profileCrop.hidden=false;if(cropZoom)cropZoom.value="100";if(cropImage){cropImage.src=rawPicture;cropImage.style.transformOrigin="center center";cropImage.style.transform="translate(0px, 0px) scale(1)";}renderProfileAvatarDraft(selectedAvatar,rawPicture);if(profileStatus){profileStatus.textContent="Drag the image to position it. Adjust zoom, then click Save profile to apply it.";profileStatus.className="success";}};
    reader.onerror=()=>{if(profileStatus){profileStatus.textContent="The image could not be opened.";profileStatus.className="error";}};reader.readAsDataURL(file);
});

// ==================================================
// SAVE PROFILE
// ==================================================

profileForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    const nextName = String(profileDisplayName?.value || "").trim().replace(/\\s+/g, " ").slice(0, 30);
    if (!nextName || nextName.length < 2) {
        if (profileStatus) { profileStatus.textContent = "Choose a display name between 2 and 30 characters."; profileStatus.className = "error"; }
        profileDisplayName?.focus();
        return;
    }
    const nextBadges = (profileBadgesInput?.value || "")
        .split(",")
        .map(value => value.trim().replace(/\s+/g, " "))
        .filter(Boolean)
        .slice(0, 4)
        .map(value => value.slice(0, 24));

    const saveButton = document.getElementById("saveProfileButton");

    if (saveButton) {
        saveButton.disabled = true;
    }

    try {
        let nextPicture = selectedUploadedPicture;
        if (pendingGifFile) {
            if (!silverGifEntitled) throw new Error("Silver GIF Pack entitlement required.");
            nextPicture = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ""));
                reader.onerror = () => reject(new Error("The GIF could not be read."));
                reader.readAsDataURL(pendingGifFile);
            });
            if (!nextPicture.startsWith("data:image/gif;base64,")) {
                throw new Error("The selected file could not be saved as a GIF.");
            }
        } else if (rawPicture) {
            const croppedPicture = await renderCroppedPicture();

            if (!croppedPicture) {
                throw new Error("The selected picture could not be cropped.");
            }

            nextPicture = croppedPicture;
        }

        const maxPictureLength = pendingGifFile ? 600000 : 400000;
        if (nextPicture.length > maxPictureLength) {
            throw new Error(
                pendingGifFile
                    ? "This GIF is too large after encoding. Please choose a GIF smaller than 400 KB."
                    : "The cropped picture is too large. Please choose another image."
            );
        }

        const profileUpdate = {
            uid: currentUser.uid,
            avatar: selectedAvatar,
            picture: nextPicture,
            badges: nextBadges,
            updatedAt: serverTimestamp()
        };
        const normalizedSelection = normalizeProfileCosmetics(selectedProfileCosmetics);
        const cosmeticsToSave = { ...normalizedSelection, badges: [...normalizedSelection.badges] };
        Object.keys(PREMIUM_CATEGORY_FIELDS).forEach(group => {
            if (!hasPremiumCategoryAccess(group)) cosmeticsToSave[group] = currentProfileCosmetics[group];
        });
        const hasAnyCosmeticAccess = hasCustomizationCollectionAccess() ||
            Object.keys(PREMIUM_CATEGORY_FIELDS).some(group => hasPremiumCategoryAccess(group));
        if (hasAnyCosmeticAccess) profileUpdate.cosmetics = normalizeProfileCosmetics(cosmeticsToSave);
        if (nextName !== String(currentUser.displayName || "Member").trim()) {
            const token = await currentUser.getIdToken(true);
            const response = await fetch(PREMIUM_WORKER_URL + "/profile/change-name", {
                method: "POST",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ displayName: nextName })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || "Username change could not be completed.");
            const nameStatus = document.getElementById("dlNameChangeStatus");
            if (nameStatus) nameStatus.textContent = result.nextFreeNameChangeAt
                ? "Name updated. Your next free change is " + new Date(result.nextFreeNameChangeAt).toLocaleDateString() + "."
                : "Name updated. Your next free change is available in three months.";
            await currentUser.reload();
            // Re-read the server-authoritative eligibility and entitlement state.
            // A consumed early-change pass must lock the field again immediately.
            await loadProfile();
        }
        await setDoc(doc(db, "users", currentUser.uid), profileUpdate, { merge: true });

        if (profileName) {
            profileName.textContent = nextName;
        }

        const currentName = currentUserElement?.querySelector("span");

        if (currentName) {
            currentName.textContent = nextName;
        }

        currentProfileBadges = nextBadges;
        currentAvatar = selectedAvatar;
        uploadedPicture = nextPicture;
        selectedUploadedPicture = nextPicture;
        currentProfileCosmetics = hasAnyCosmeticAccess
            ? normalizeProfileCosmetics(cosmeticsToSave)
            : normalizeProfileCosmetics(currentProfileCosmetics);
        selectedProfileCosmetics = {
            ...currentProfileCosmetics,
            badges: [...currentProfileCosmetics.badges]
        };
        pendingGifFile = null; rawPicture = "";
        void window.diamondVoiceControls?.refreshProfile?.();
        applyAvatar(currentAvatar);
        applyProfileCosmetics();

        if (profileStatus) {
            profileStatus.textContent = "Profile saved successfully. Locked styles stayed preview-only.";
            profileStatus.className = "success";
        }

        window.setTimeout(closeProfileModal, 700);
    } catch (error) {
        console.error("Profile save failed:", error);

        if (profileStatus) {
            profileStatus.textContent =
                error.code === "permission-denied"
                    ? "Firestore rejected the profile update. Check your users rules."
                    : error.message || "Your profile could not be saved.";

            profileStatus.className = "error";
        }
    } finally {
        if (saveButton) {
            saveButton.disabled = false;
        }
    }
});

// ==================================================
// KEYBOARD SHORTCUTS AND CLEANUP
// ==================================================

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        setMobileSidebar(false);
        closeServerModal();
        closeProfileModal();
        closeServerContextMenu();
    }
});

window.logout = logoutUser;

// ==================================================
// DIAMOND LOUNGE — SITEWIDE GLASS COMPOSER
// Shared by VIP Lounge, created servers, DMs and Support.
// Native submit buttons remain in the DOM for existing send logic.
// ==================================================
(() => {
    const composerSelectors = [
        "#messageForm",
        "#createdServerMessageForm",
        "#dmMessageForm",
        "#supportBotForm"
    ];
    const emojiCatalog = [
        ["😀","grinning face smile happy"],["😃","grinning face big eyes"],["😄","smiling face open mouth"],["😁","beaming grin"],["😆","laughing squint"],["😅","grin sweat nervous"],["😂","face tears joy laugh"],["🤣","rolling floor laughing"],["🥹","holding back tears touched"],["😊","blush smile"],["😇","angel halo"],["🙂","slight smile"],["🙃","upside down"],["😉","wink"],["😍","heart eyes love"],["🥰","smiling hearts affection"],["😘","blowing kiss"],["😗","kissing face"],["😋","yum delicious"],["😛","tongue"],["😜","wink tongue"],["🤪","zany goofy"],["😎","sunglasses cool"],["🤓","nerd glasses"],["🧐","monocle"],["🤩","star struck"],["🥳","party celebration"],["😏","smirk"],["😒","unamused"],["😔","sad pensive"],["😢","cry"],["😭","loud crying"],["😤","triumph frustrated"],["😡","angry mad"],["🤬","cursing"],["🤯","mind blown"],["😳","flushed shocked"],["🥶","cold freezing"],["🥵","hot sweating"],["😱","scream fear"],["😴","sleep tired"],["🤔","thinking question"],["🫡","salute"],["🤗","hug"],["🤫","shush quiet"],["🤭","hand over mouth"],["🫣","peeking"],["🤥","lying"],["😶","no mouth silent"],["🙄","eye roll"],["😬","grimace awkward"],["🤐","zipper mouth"],["🤧","sneeze"],["🤒","sick fever"],["🤕","injured"],["🥴","woozy"],["😵","dizzy"],["🤠","cowboy"],["👻","ghost"],["💀","skull"],["☠️","skull crossbones"],["👽","alien"],["🤖","robot"],["💩","poop"],["😺","cat smile"],["😻","cat heart eyes"],["🙈","see no evil monkey"],["🙉","hear no evil monkey"],["🙊","speak no evil monkey"],["🐶","dog"],["🐱","cat"],["🦊","fox"],["🐼","panda"],["🐸","frog"],["🦋","butterfly"],["🐢","turtle"],["🌹","rose flower"],["🌻","sunflower"],["🌈","rainbow"],["☀️","sun"],["🌙","moon"],["⭐","star"],["✨","sparkles"],["🔥","fire lit"],["💧","water drop"],["❄️","snowflake"],["⚡","lightning"],["💎","diamond gem"],["💠","diamond shape"],["❤️","red heart love"],["🧡","orange heart"],["💛","yellow heart"],["💚","green heart"],["💙","blue heart"],["💜","purple heart"],["🤍","white heart"],["🖤","black heart"],["🤎","brown heart"],["💔","broken heart"],["💕","two hearts"],["💞","revolving hearts"],["💖","sparkling heart"],["💗","growing heart"],["💘","heart arrow"],["💝","heart ribbon"],["💯","hundred perfect"],["👍","thumbs up like"],["👎","thumbs down dislike"],["👏","clap applause"],["🙌","raised hands"],["🙏","pray please thanks"],["🤝","handshake deal"],["👋","wave hello"],["✌️","peace victory"],["🤞","crossed fingers luck"],["🤟","love you hand"],["👌","ok"],["💪","muscle strong"],["🫶","heart hands"],["👀","eyes look"],["💅","nail polish"],["🧠","brain"],["🎉","party popper"],["🎊","confetti"],["🎈","balloon"],["🎂","birthday cake"],["🎁","gift present"],["🏆","trophy winner"],["🥇","gold medal"],["🎮","video game"],["🎧","headphones music"],["🎵","music note"],["🎤","microphone"],["🎬","movie clapper"],["📸","camera"],["🚀","rocket"],["✈️","airplane"],["🚗","car"],["🏎️","race car"],["⚽","soccer"],["🏀","basketball"],["🎯","target"],["🧩","puzzle"],["📚","books"],["💻","laptop"],["📱","phone"],["☕","coffee"],["🍕","pizza"],["🍔","burger"],["🍟","fries"],["🍩","donut"],["🍓","strawberry"],["🍉","watermelon"],["🍰","cake"],["🥂","cheers"],["🍿","popcorn"],["🧋","bubble tea"],["🛸","UFO"],["🏡","house"],["🌍","earth"],["💰","money bag"],["💸","flying money"],["🔒","lock"],["🔑","key"],["💡","idea light bulb"],["📌","pin"],["✅","check"],["❌","cross"],["⚠️","warning"],["❓","question"],["❗","exclamation"],["♻️","recycle"],["©️","copyright"],["™️","trademark"],["🔔","bell"],["🎀","ribbon"],["👑","crown"],["🕶️","sunglasses"],["🧸","teddy bear"],["🪄","magic wand"],["🪩","disco ball"],["🧿","evil eye"],["🪷","lotus"],["🕊️","dove"],["🦄","unicorn"],["🐬","dolphin"],["🦁","lion"],["🐧","penguin"],["🐻","bear"],["🐰","rabbit"],["🐣","hatching chick"],["🦖","dinosaur"],["🍀","four leaf clover"],["🌸","cherry blossom"],["🌺","hibiscus"],["🌴","palm tree"],["🌊","ocean wave"],["⛅","cloud sun"],["🌧️","rain"],["☃️","snowman"],["🎃","jack o lantern"],["👹","ogre"],["👺","goblin"],["🧛","vampire"],["🧙","mage wizard"],["🧚","fairy"],["🧜","merperson"],["🧞","genie"],["🧟","zombie"]
    ];
    const emojiChoices = emojiCatalog.map(item => item[0]);

    function closeComposerPopovers() {
        document.querySelectorAll(".dl-composer-popover").forEach(popover => popover.remove());
    }

    function showComposerPopover(form, title, content, trigger) {
        closeComposerPopovers();
        const popover = document.createElement("div");
        popover.className = "dl-composer-popover";
        const heading = document.createElement("strong");
        heading.textContent = title;
        popover.append(heading, content);
        document.documentElement.appendChild(popover);

        // Anchor each picker to the exact toolbar button that opened it.
        // A fixed document-level layer avoids offsets from transformed chat columns.
        popover.style.setProperty("position", "fixed", "important");
        popover.style.setProperty("right", "auto", "important");
        popover.style.setProperty("bottom", "auto", "important");
        popover.style.setProperty("width", "min(360px, calc(100vw - 24px))", "important");
        popover.style.setProperty("max-height", "min(62vh, 440px)", "important");
        popover.style.setProperty("overflow-y", "auto", "important");
        popover.style.setProperty("overscroll-behavior", "contain", "important");
        const place = () => {
            if (!popover.isConnected || !trigger?.isConnected) return;
            const rect = trigger.getBoundingClientRect();
            const bounds = popover.getBoundingClientRect();
            const width = bounds.width || Math.min(360, window.innerWidth - 24);
            const height = bounds.height || Math.min(440, window.innerHeight * .62);
            const gap = 8;
            let left = rect.left;
            if (left + width > window.innerWidth - 8) left = rect.right - width;
            left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
            // Pickers always open above their composer button. If space is tight,
            // the popover scrolls internally instead of dropping below the input.
            const top = Math.max(8, rect.top - height - gap);
            popover.style.setProperty("left", left + "px", "important");
            popover.style.setProperty("top", top + "px", "important");
        };
        place();
        popover._diamondAnchor = trigger;
        popover._diamondReposition = place;
        return popover;
    }

    function makeTool(label, title, className) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className || "";
        button.textContent = label;
        button.title = title;
        button.setAttribute("aria-label", title);
        return button;
    }

    function initializeComposer(form) {
        if (!form || form.dataset.dlGlassComposer === "true") return;
        const input = form.querySelector('input[type="text"]');
        const submit = form.querySelector('button[type="submit"]');
        if (!input || !submit) return;

        form.classList.add("dl-discord-composer");
        form.dataset.dlGlassComposer = "true";

        const plus = makeTool("+", "Add an attachment", "dl-composer-left-add");
        const toolbar = document.createElement("div");
        toolbar.className = "dl-composer-tools";

        const gift = makeTool("♔", "Gift options", "dl-composer-gift");
        const gif = makeTool("GIF", "GIF picker", "dl-composer-gif");
        const sticker = makeTool("▣", "Sticker picker", "dl-composer-sticker");
        const emoji = makeTool("☻", "Emoji picker", "dl-composer-emoji");
        toolbar.append(gift, gif, sticker, emoji);

        // Keep the attachment control beside the message field, not in a separate leading slot.
        form.insertBefore(plus, submit);
        form.insertBefore(toolbar, submit);

        plus.addEventListener("click", event => {
            const content = document.createElement("div");
            const upload = document.createElement("button");
            upload.type = "button";
            upload.className = "dl-composer-menu-action";
            upload.textContent = "📎  Upload a file";
            upload.addEventListener("click", () => {
                const picker = document.createElement("input");
                picker.type = "file";
                picker.accept = "image/*,video/*,.pdf,.txt,.zip";
                picker.addEventListener("change", () => {
                    if (picker.files && picker.files[0]) {
                        console.info("Composer attachment selected:", picker.files[0].name);
                        form.dispatchEvent(new CustomEvent("dl:attachment-selected", {
                            bubbles: true,
                            detail: { file: picker.files[0] }
                        }));
                    }
                });
                picker.click();
                closeComposerPopovers();
            });
            content.appendChild(upload);
            showComposerPopover(form, "Add to your message", content, event.currentTarget);
        });

        function insertComposerText(value) {
            const start = input.selectionStart ?? input.value.length;
            const end = input.selectionEnd ?? start;
            input.setRangeText(value, start, end, "end");
            input.focus();
        }

        gift.addEventListener("click", event => {
            const content = document.createElement("div");
            const intro = document.createElement("p");
            intro.className = "dl-composer-picker-note";
            intro.textContent = "Send a free virtual gift as a message. No purchase or payment is required.";
            const note = document.createElement("input");
            note.type = "text";
            note.maxLength = 90;
            note.placeholder = "Add a little note (optional)";
            note.setAttribute("aria-label", "Gift note");
            const grid = document.createElement("div");
            grid.className = "dl-composer-gift-grid";
            const gifts = [
                ["💎","Diamond Heart","A little sparkle for you"],
                ["🌹","Red Rose","Sending you a rose"],
                ["👑","Royal Crown","You deserve the crown"],
                ["🎁","Surprise Box","A surprise just for you"],
                ["🏆","Golden Trophy","You are a champion"],
                ["🧸","Teddy Bear","A warm virtual hug"],
                ["🎂","Birthday Cake","Make a wish"],
                ["✨","Starlight","Keep shining"]
            ];
            gifts.forEach(([character,label,defaultNote]) => {
                const choice = document.createElement("button");
                choice.type = "button";
                choice.className = "dl-composer-gift-choice";
                const art = document.createElement("span");
                art.textContent = character;
                const caption = document.createElement("small");
                caption.textContent = label;
                choice.append(art,caption);
                choice.addEventListener("click", () => {
                    const message = note.value.trim() || defaultNote;
                    insertComposerText("[[dl-gift|" + character + "|" + label + "|" + encodeURIComponent(message) + "]]");
                    closeComposerPopovers();
                });
                grid.append(choice);
            });
            content.append(intro,note,grid);
            showComposerPopover(form, "Send a free gift", content, event.currentTarget);
        });

        gif.addEventListener("click", event => {
            const content = document.createElement("div");
            const searchForm = document.createElement("div");
            searchForm.className = "dl-composer-gif-search";
            const search = document.createElement("input");
            search.type = "search";
            search.placeholder = "Search GIFs...";
            search.value = "reaction";
            search.maxLength = 90;
            search.setAttribute("aria-label", "Search GIFs");
            const searchButton = document.createElement("button");
            searchButton.type = "button";
            searchButton.textContent = "Search";
            searchForm.append(search,searchButton);
            const note = document.createElement("p");
            note.className = "dl-composer-picker-note";
            note.textContent = "Search public animated GIF files. Results are provided by Wikimedia Commons.";
            const results = document.createElement("div");
            results.className = "dl-composer-gif-results";
            const status = document.createElement("p");
            status.className = "dl-composer-picker-note";
            status.textContent = "Enter a search above to find GIFs.";
            content.append(searchForm,note,status,results);
            const popover = showComposerPopover(form, "GIF picker", content, event.currentTarget);
            async function runGifSearch() {
                const term = search.value.trim();
                if (!term) { search.focus(); return; }
                searchButton.disabled = true;
                searchButton.textContent = "Searching…";
                status.textContent = "Searching GIFs…";
                results.replaceChildren();
                try {
                    const params = new URLSearchParams({
                        action: "query",
                        generator: "search",
                        gsrsearch: "filemime:image/gif " + term,
                        gsrnamespace: "6",
                        gsrlimit: "18",
                        prop: "imageinfo",
                        iiprop: "url|mime",
                        iiurlwidth: "280",
                        format: "json",
                        origin: "*"
                    });
                    const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params.toString(), {
                        headers: { "Accept": "application/json" }
                    });
                    if (!response.ok) throw new Error("GIF search returned HTTP " + response.status);
                    const data = await response.json();
                    const pages = Object.values(data.query?.pages || {})
                        .filter(page => page.imageinfo?.[0]?.mime === "image/gif" && page.imageinfo?.[0]?.url)
                        .slice(0,18);
                    if (!pages.length) {
                        status.textContent = "No GIFs found. Try a shorter or different search.";
                        return;
                    }
                    status.textContent = "Choose a GIF to add it to your message.";
                    pages.forEach(page => {
                        const info = page.imageinfo[0];
                        const mediaUrl = info.url;
                        const card = document.createElement("button");
                        card.type = "button";
                        card.className = "dl-composer-gif-result";
                        const image = document.createElement("img");
                        image.loading = "lazy";
                        image.alt = page.title.replace(/^File:/,"");
                        image.src = info.thumburl || mediaUrl;
                        const label = document.createElement("small");
                        label.textContent = page.title.replace(/^File:/,"").replace(/_/g," ");
                        card.append(image,label);
                        card.addEventListener("click", () => {
                            insertComposerText(mediaUrl);
                            closeComposerPopovers();
                        });
                        results.append(card);
                    });
                } catch (error) {
                    console.error("GIF search failed:", error);
                    status.textContent = "GIF search is temporarily unavailable. Please try again.";
                } finally {
                    searchButton.disabled = false;
                    searchButton.textContent = "Search";
                }
            }
            searchButton.addEventListener("click", () => void runGifSearch());
            search.addEventListener("keydown", event => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    void runGifSearch();
                }
            });
            search.focus();
            void runGifSearch();
        });

        sticker.addEventListener("click", event => {
            const content = document.createElement("div");
            const intro = document.createElement("p");
            intro.className = "dl-composer-picker-note";
            intro.textContent = "Choose a Diamond Lounge sticker. Stickers are sent as expressive message cards.";
            const packs = [
                {name:"Diamond Lounge",items:[["💎","Diamond"],["🤍","White Heart"],["✨","Sparkles"],["👑","Royal"],["💠","Crystal"],["🦋","Butterfly"],["🌹","Rose"],["⭐","Starlight"]]},
                {name:"Reactions",items:[["😂","Laughing"],["😭","Crying"],["🔥","Fire"],["👀","Eyes"],["👍","Like"],["🙌","Celebrate"],["😎","Cool"],["🤝","Handshake"]]},
                {name:"Celebrations",items:[["🎉","Party"],["🎂","Birthday"],["🎊","Confetti"],["🏆","Winner"],["🎁","Gift"],["🥳","Party Face"],["🎈","Balloon"],["💯","Perfect"]]}
            ];
            const packTabs = document.createElement("div");
            packTabs.className = "dl-composer-sticker-tabs";
            const grid = document.createElement("div");
            grid.className = "dl-composer-sticker-grid";
            function showPack(pack) {
                grid.replaceChildren();
                pack.items.forEach(([character,label]) => {
                    const choice = document.createElement("button");
                    choice.type = "button";
                    choice.className = "dl-composer-sticker-choice";
                    const art = document.createElement("span");
                    art.textContent = character;
                    const caption = document.createElement("small");
                    caption.textContent = label;
                    choice.append(art,caption);
                    choice.addEventListener("click", () => {
                        insertComposerText("[[dl-sticker|" + character + "|" + label + "]]");
                        closeComposerPopovers();
                    });
                    grid.append(choice);
                });
                packTabs.querySelectorAll("button").forEach(button => {
                    const selected = button.dataset.pack === pack.name;
                    button.classList.toggle("selected",selected);
                    button.setAttribute("aria-pressed",String(selected));
                });
            }
            packs.forEach((pack,index) => {
                const tab = document.createElement("button");
                tab.type = "button";
                tab.textContent = pack.name;
                tab.dataset.pack = pack.name;
                tab.addEventListener("click", () => showPack(pack));
                packTabs.append(tab);
                if (!index) showPack(pack);
            });
            content.append(intro,packTabs,grid);
            showComposerPopover(form, "Sticker packs", content, event.currentTarget);
        });

        emoji.addEventListener("click", event => {
            const content = document.createElement("div");
            const search = document.createElement("input");
            search.type = "search";
            search.className = "dl-composer-emoji-search";
            search.placeholder = "Search emojis…";
            search.setAttribute("aria-label", "Search emojis");
            const count = document.createElement("p");
            count.className = "dl-composer-picker-note";
            const grid = document.createElement("div");
            grid.className = "dl-composer-emoji-grid";
            function renderEmojiResults() {
                const term = search.value.trim().toLowerCase();
                const matches = emojiCatalog.filter(([character,keywords]) =>
                    !term || (character + " " + keywords).toLowerCase().includes(term)
                );
                grid.replaceChildren();
                count.textContent = matches.length ? matches.length + " emojis" : "No matching emojis. Try another search.";
                matches.forEach(([character,keywords]) => {
                    const choice = document.createElement("button");
                    choice.type = "button";
                    choice.textContent = character;
                    choice.title = keywords;
                    choice.setAttribute("aria-label",keywords);
                    choice.addEventListener("click", () => {
                        insertComposerText(character);
                        closeComposerPopovers();
                    });
                    grid.append(choice);
                });
            }
            search.addEventListener("input",renderEmojiResults);
            content.append(search,count,grid);
            showComposerPopover(form, "Emoji", content, event.currentTarget);
            renderEmojiResults();
            search.focus();
        });
    }

    // Initialize every composer, including forms mounted later when a
    // created server, DM, or support conversation is opened.
    const initializeAllComposers = (root = document) => {
        composerSelectors.forEach(selector => {
            if (root.matches?.(selector)) initializeComposer(root);
            root.querySelectorAll?.(selector).forEach(initializeComposer);
        });
    };
    initializeAllComposers();
    const composerObserver = new MutationObserver(records => {
        records.forEach(record => record.addedNodes.forEach(node => {
            if (node.nodeType === Node.ELEMENT_NODE) initializeAllComposers(node);
        }));
    });
    composerObserver.observe(document.documentElement, { childList: true, subtree: true });

    if (!window.__dlComposerOutsideHandler) {
        window.__dlComposerOutsideHandler = event => {
            if (!event.target.closest(".dl-composer-popover") &&
                !event.target.closest(".dl-composer-tools") &&
                !event.target.closest(".dl-composer-left-add")) {
                closeComposerPopovers();
            }
        };
        document.addEventListener("pointerdown", window.__dlComposerOutsideHandler, true);
    }

    console.info("Diamond Lounge sitewide glass composers initialized.");
})();

window.sendMessage = sendMessage;

window.clearChat = () => {
    alert("Shared lounge messages cannot be cleared here.");
};

window.addEventListener("pagehide", () => {
    closeServerContextMenu();

    stopPublicMessages();
    stopDirectMessages();
    stopMemberListener();
});
(function(){
let n=0,shade,spot,card;const tourKey=()=> "diamondLoungeTourSeen_v2_"+(currentUser?.uid||"");
const steps=[["#channelsSidebar .profile-card","Your profile & logout","Edit your profile here. The diamond avatar button is your logout button."],["#mainServerButton","VIP-LOUNGE","This is the default community server. Its text and voice channels are in the sidebar."],["#dmHomeButton","Direct Messages","Click this diamond to open your private messages and member directory."],["#supportBotOpen","Diamond Support","Open Diamond Support whenever you need help."]];
function cleanup(){shade?.remove();spot?.remove();card?.remove();shade=spot=card=null;window.removeEventListener("resize",pos);window.removeEventListener("scroll",pos,true);}
function pos(){if(!spot||!card)return;let t=document.querySelector(steps[n][0]);if(!t){card.style.visibility="hidden";return;}card.style.visibility="visible";let r=t.getBoundingClientRect();spot.style.left=Math.max(4,r.left-6)+"px";spot.style.top=Math.max(4,r.top-6)+"px";spot.style.width=r.width+12+"px";spot.style.height=r.height+12+"px";let w=Math.min(340,innerWidth-24),h=card.offsetHeight||160,l=Math.min(Math.max(12,r.left),innerWidth-w-12),y=r.bottom+14;if(y+h>innerHeight-12)y=Math.max(12,r.top-h-14);card.style.left=l+"px";card.style.top=y+"px";card.style.width=w+"px";}
function finish(){localStorage.setItem(tourKey(),"done");cleanup();}
function step(){let a=steps[n],t=document.querySelector(a[0]);if(!t){n++;if(n>=steps.length){finish();return;}step();return;}t.scrollIntoView({block:"nearest",behavior:"smooth"});card.innerHTML='<div class="dl-tour-eyebrow">DIAMOND LOUNGE TOUR · '+(n+1)+' / '+steps.length+'</div><h3>'+a[1]+'</h3><p>'+a[2]+'</p><div class="dl-tour-actions"><button class="dl-tour-skip">Skip tour</button><button class="dl-tour-next">'+(n===steps.length-1?'Finish':'Next')+'</button></div>';card.querySelector(".dl-tour-skip").onclick=finish;card.querySelector(".dl-tour-next").onclick=()=>{if(n===2&&!document.body.classList.contains("dm-mode"))document.getElementById("dmHomeButton")?.click();n++;if(n>=steps.length)finish();else step();};pos();}
function start(){cleanup();shade=document.createElement("div");shade.className="dl-tour-overlay";spot=document.createElement("div");spot.className="dl-tour-spotlight";card=document.createElement("section");card.className="dl-tour-popover";card.setAttribute("role","dialog");card.setAttribute("aria-modal","true");document.body.append(shade,spot,card);n=0;step();window.addEventListener("resize",pos);window.addEventListener("scroll",pos,true);}
function welcome(){if(!currentUser)return;const created=Date.parse(currentUser.metadata?.creationTime||"");if(!Number.isFinite(created)||Date.now()-created>24*60*60*1000||localStorage.getItem(tourKey()))return;let b=document.createElement("div");b.className="dl-tour-welcome-backdrop";b.innerHTML='<section class="dl-tour-welcome" role="dialog" aria-modal="true"><div class="dl-tour-eyebrow">WELCOME TO DIAMOND LOUNGE</div><h2>Want a quick tour?</h2><p>Learn what the diamonds and main controls do, or explore on your own.</p><div class="dl-tour-welcome-actions"><button class="dl-tour-skip">Explore on my own</button><button class="dl-tour-next">Take a tour</button></div></section>';document.body.append(b);b.querySelector(".dl-tour-skip").onclick=()=>{localStorage.setItem(tourKey(),"skipped");b.remove();};b.querySelector(".dl-tour-next").onclick=()=>{b.remove();start();};}
window.diamondLoungeStartTour=start;window.diamondLoungeResetTour=()=>localStorage.removeItem(tourKey());// Tour welcome is disabled temporarily while interaction-blocking bugs are repaired.
setTimeout(()=>document.querySelectorAll(".dl-tour-welcome-backdrop,.dl-tour-overlay,.dl-tour-spotlight,.dl-tour-popover").forEach(el=>el.remove()),1200);
})();

// Silver cosmetic details first; checkout is an explicit second step for members.
const PREMIUM_WORKER_URL = "https://diamond-lounge-premium.jeffreygustave1.workers.dev";

async function startSilverGifCheckout(button, note) {
    if (!auth.currentUser) {
        if (note) note.textContent = "Please sign in before purchasing premium cosmetics.";
        return;
    }
    if (isDiamondLoungeOwner()) {
        if (note) note.textContent = "The Silver GIF Pack is already included free with your Diamond Lounge owner account.";
        return;
    }
    if (PREMIUM_WORKER_URL.includes("YOUR-CLOUDFLARE-SUBDOMAIN")) {
        if (note) note.textContent = "Checkout is being prepared. The secure Worker must be deployed and its URL configured first.";
        return;
    }

    button.disabled = true;
    button.textContent = "Opening secure checkout…";
    try {
        const token = await auth.currentUser.getIdToken();
        const response = await fetch(PREMIUM_WORKER_URL + "/checkout/silver-gif-pack", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json"
            }
        });
        const data = await response.json();
        if (!response.ok || !data.url) {
            throw new Error(data.error || "Checkout could not be started.");
        }
        window.location.assign(data.url);
    } catch (error) {
        if (note) note.textContent = error.message || "Unable to start checkout.";
        button.disabled = false;
        button.textContent = "Continue to checkout";
    }
}

async function startPremiumCheckout(sku, button, note) {
    const routes = new Set(["customization-collection","profile-auras","avatar-frames","nameplate-styles","profile-badges","profile-backdrops","server-themes","silver-gif-pack","ai-voice-feminine","ai-voice-masculine"]);
    if (!routes.has(sku)) return;
    const current = auth.currentUser;
    if (!current || current.isAnonymous) { if (note) note.textContent = "Sign in with a member account before purchasing."; return; }
    if (sku.startsWith("ai-voice-") && isDiamondLoungeOwner()) { if(note)note.textContent="All AI voice packs are included free with the owner account."; return; }
    if (sku.startsWith("ai-voice-") && aiVoiceEntitlements[sku.endsWith("feminine")?"feminine":"masculine"]) { if(note)note.textContent="This AI voice pack is already unlocked on your account."; return; }
    if (sku === "customization-collection" && hasCustomizationCollectionAccess()) { if (note) note.textContent = "The complete customization collection is already unlocked."; return; }
    const category = Object.keys(PREMIUM_CATEGORY_FIELDS).find(key => premiumCategorySku(key) === sku);
    if (category && hasPremiumCategoryAccess(category)) { if (note) note.textContent = "This category is already unlocked."; return; }
    if (button) { button.disabled = true; button.dataset.checkoutBusy = "true"; button.textContent = "Opening secure checkout…"; }
    try {
        const token = await current.getIdToken(true);
        const response = await fetch(PREMIUM_WORKER_URL + "/checkout/" + sku, { method:"POST", headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"} });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.url || !/^https:\/\/checkout\.stripe\.com\//i.test(data.url)) throw new Error(data.error || "Secure checkout could not be opened. Please try again.");
        window.location.assign(data.url);
    } catch (error) {
        console.error("Diamond Lounge checkout failed:", sku, error);
        if (note) note.textContent = error.message || "Unable to start secure checkout.";
        if (button) { button.disabled = false; delete button.dataset.checkoutBusy; button.textContent = sku === "customization-collection" ? "Try checkout again · $4.99" : sku === "silver-gif-pack" ? "Continue to checkout" : sku.startsWith("ai-voice-") ? "Try voice-pack checkout again" : "Unlock category · $1.99"; }
    }
}
window.diamondAssistantPurchaseVoice = (kind, button, note) => startPremiumCheckout("ai-voice-"+(kind==="masculine"?"masculine":"feminine"),button,note);
function startPremiumCategoryCheckout(category, button) {
    return startPremiumCheckout(premiumCategorySku(category), button, document.getElementById("dlStorePaymentNote"));
}
document.getElementById("dlBuyNameChangePass")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    const note = document.getElementById("dlNameChangeStatus");
    if (!auth.currentUser || auth.currentUser.isAnonymous) {
        if (note) note.textContent = "Sign in with a member account to purchase an early-change pass.";
        return;
    }
    button.disabled = true;
    button.textContent = "Opening secure checkout…";
    try {
        const token = await auth.currentUser.getIdToken(true);
        const response = await fetch(PREMIUM_WORKER_URL + "/checkout/name-change-pass", {
            method: "POST",
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.url) throw new Error(data.error || "Name-change checkout is not configured yet.");
        window.location.assign(data.url);
    } catch (error) {
        if (note) note.textContent = error.message || "Unable to open checkout.";
        button.disabled = false;
        button.textContent = "Early-change pass · $0.86";
    }
});

document.addEventListener("click", event => {
    const button = event.target.closest("[data-premium-checkout], [data-premium-buy]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const sku = button.dataset.premiumCheckout || premiumCategorySku(button.dataset.premiumBuy);
    void startPremiumCheckout(sku, button, document.getElementById("dlStorePaymentNote"));
}, true);

document.querySelector('[data-cosmetic="silver-gif"]')?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    const note = document.getElementById("dlStorePaymentNote");
    const details = document.getElementById("dlSilverDetails");
    if (!details) {
        if (note) note.textContent = "Silver details are unavailable. Please refresh Diamond Lounge.";
        return;
    }

    if (!details.hidden) {
        details.hidden = true;
        button.textContent = isDiamondLoungeOwner() ? "Included · Free" : "View Silver";
        return;
    }

    const owner = isDiamondLoungeOwner();
    details.hidden = false;

    if (owner) {
        details.innerHTML = `
            <div class="dl-silver-details-heading">
                <span class="dl-store-lock">✦ DIAMOND LOUNGE OWNER BENEFIT</span>
                <strong>Silver GIF Pack — Included free</strong>
                <p>Your owner account has free access. No purchase or checkout is required.</p>
            </div>
            <div class="dl-silver-details-copy">
                <strong>Use your free profile GIF</strong>
                <ol>
                    <li>Choose <b>Choose a GIF</b> below.</li>
                    <li>Select a GIF image up to 400 KB.</li>
                    <li>Save your profile to upload and apply it.</li>
                </ol>
                <p><b>Current availability:</b> animated profile GIF upload is implemented. Animated server icons are supported for GIF files up to 400 KB.</p>
            </div>
            <button type="button" class="dl-silver-action" id="dlSilverChooseGif">Choose a GIF</button>
        `;
        details.querySelector("#dlSilverChooseGif")?.addEventListener("click", () => {
            document.getElementById("profileUploadInput")?.click();
        });
        button.textContent = "Hide details";
        if (note) note.textContent = "Owner access confirmed for this account. The Silver GIF Pack is free.";
    } else {
        details.innerHTML = `
            <div class="dl-silver-details-heading">
                <span class="dl-store-lock">✦ SILVER EXCLUSIVE</span>
                <strong>Animated Profile GIF</strong>
                <p>The Silver pack unlocks the animated profile-picture upload after a verified purchase.</p>
            </div>
            <div class="dl-silver-details-copy">
                <strong>How it works</strong>
                <ol>
                    <li>Continue to secure checkout.</li>
                    <li>Complete the purchase.</li>
                    <li>Return to Diamond Lounge and refresh your profile editor.</li>
                    <li>Choose a GIF image up to 400 KB and save your profile.</li>
                </ol>
                <p><b>Current availability:</b> profile GIF uploads are implemented. Animated server icons are supported for GIF files up to 400 KB.</p>
            </div>
            <button type="button" class="dl-silver-action" id="dlSilverCheckout">Continue to checkout</button>
        `;
        details.querySelector("#dlSilverCheckout")?.addEventListener("click", (checkoutEvent) => {
            startSilverGifCheckout(checkoutEvent.currentTarget, note);
        });
        button.textContent = "Hide details";
        if (note) note.textContent = "Review the Silver GIF details before choosing whether to purchase.";
    }
});



// Right-click the CHANNELS heading for owner-only channel creation actions.
document.querySelectorAll(".created-server-channel-heading-unified").forEach(heading => {
    heading.addEventListener("contextmenu", event => {
        if (
            !currentUser?.uid ||
            !activeCreatedServerOwnerUid ||
            activeCreatedServerOwnerUid !== currentUser.uid
        ) return;

        event.preventDefault();
        event.stopPropagation();

        document.querySelectorAll(".dl-created-server-channel-heading-menu").forEach(menu => menu.remove());

        const menu = document.createElement("div");
        menu.className = "dl-category-preview-menu dl-created-server-channel-heading-menu";
        menu.setAttribute("role", "menu");

        const close = () => {
            menu.remove();
            document.removeEventListener("pointerdown", dismiss, true);
            document.removeEventListener("keydown", escape, true);
        };
        const dismiss = e => {
            if (!menu.contains(e.target)) close();
        };
        const escape = e => {
            if (e.key === "Escape") close();
        };

        const addItem = (label, action) => {
            const item = document.createElement("button");
            item.type = "button";
            item.setAttribute("role", "menuitem");
            item.textContent = label;
            item.addEventListener("click", e => {
                e.stopPropagation();
                close();
                action();
            });
            menu.appendChild(item);
        };

        addItem("Create Text Channel", () => void createCreatedServerChannel("text"));
        addItem("Create Voice Channel", () => void createCreatedServerChannel("voice"));

        document.body.appendChild(menu);
        const left = Math.max(8, Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8));
        const top = Math.max(8, Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8));
        menu.style.left = left + "px";
        menu.style.top = top + "px";

        setTimeout(() => {
            document.addEventListener("pointerdown", dismiss, true);
            document.addEventListener("keydown", escape, true);
        }, 0);
    });
});

/* Channel context menus: desktop right-click and mobile long-press. */
function showCreatedServerChannelMenu(event, channelRow) {
  const id = channelRow?.dataset.channelId;
  const type = channelRow?.dataset.channelType;
  const channel = (createdServerChannels || []).find(item => String(item.id) === String(id));
  if (!channel) return;
  closeServerContextMenu();
  const menu = document.createElement("div");
  menu.className = "dl-context-menu";
  menu.setAttribute("role", "menu");
  const add = (label, fn, danger = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dl-context-item" + (danger ? " danger" : "");
    button.textContent = label;
    button.setAttribute("role", "menuitem");
    button.onclick = () => { menu.remove(); fn(); };
    menu.appendChild(button);
  };
  const copyText = value => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(String(value || "")).catch(() => alert("Couldn't copy to clipboard."));
    } else {
      alert("Clipboard access is unavailable in this browser.");
    }
  };
  add("Copy Channel Name", () => copyText(channel.name));
  add("Copy Channel ID", () => copyText(channel.id));
  add(type === "voice" ? "Open Voice Channel" : "Open Channel", () =>
    channelRow.querySelector(".created-server-channel-button")?.click()
  );
  const canManage = Boolean(currentUser?.uid &&
    (activeCreatedServerOwnerUid === currentUser.uid || currentServerCanManageChannels));
  if (canManage) {
    add("Rename Channel", async () => {
      const proposed = prompt("Enter a new channel name:", channel.name);
      if (proposed === null) return;
      const name = proposed.trim();
      if (!name || name.length > 40) {
        alert("Channel names must be between 1 and 40 characters.");
        return;
      }
      if (createdServerChannels.some(item => item.id !== channel.id &&
        item.type === channel.type && String(item.name || "").trim().toLowerCase() === name.toLowerCase())) {
        alert("A channel with that name already exists.");
        return;
      }
      try {
        await updateDoc(doc(db, "servers", activeCreatedServerId, "channels", channel.id), {
          name, nameLower: name.toLowerCase()
        });
        channel.name = name;
        renderCreatedServerChannels();
        if (activeCreatedServerChannelId === channel.id && type === "text" && createdServerActiveChannel) {
          createdServerActiveChannel.textContent = name;
        }
      } catch (error) {
        console.error("Channel rename failed:", error);
        alert(error.code === "permission-denied"
          ? "You don't have permission to rename this channel."
          : "The channel could not be renamed. Please try again.");
      }
    });
    add("Delete Channel", () => void deleteCreatedServerChannel(channel), true);
  }
  document.body.appendChild(menu);
  menu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8)) + "px";
  serverContextMenu = menu;
  setTimeout(() => {
    document.addEventListener("pointerdown", function dismiss(e) {
      if (!menu.contains(e.target)) {
        menu.remove();
        if (serverContextMenu === menu) serverContextMenu = null;
        document.removeEventListener("pointerdown", dismiss, true);
      }
    }, true);
    document.addEventListener("keydown", function escape(e) {
      if (e.key === "Escape") {
        menu.remove();
        if (serverContextMenu === menu) serverContextMenu = null;
        document.removeEventListener("keydown", escape, true);
      }
    }, true);
  }, 0);
}
let createdChannelLongPressTimer = null;
let suppressCreatedChannelClick = false;
document.addEventListener("contextmenu", event => {
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  const serverIcon = target?.closest(".server-icon.created-server");
  const channelRow = target?.closest(".created-server-channel-item");
  const category = target?.closest(".created-server-category-heading");
  if (category) return;
  if (!serverIcon && !channelRow) return;
  event.preventDefault();
  if (serverIcon || !channelRow) return;
  showCreatedServerChannelMenu(event, channelRow);
}, true);
document.addEventListener("pointerdown", event => {
  if (event.pointerType !== "touch") return;
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  const row = target?.closest(".created-server-channel-item");
  if (!row) return;
  clearTimeout(createdChannelLongPressTimer);
  createdChannelLongPressTimer = setTimeout(() => {
    suppressCreatedChannelClick = true;
    showCreatedServerChannelMenu({ clientX: event.clientX, clientY: event.clientY }, row);
  }, 600);
}, true);
["pointerup", "pointercancel", "pointermove"].forEach(type => document.addEventListener(type, () => {
  clearTimeout(createdChannelLongPressTimer);
}, true));
document.addEventListener("click", event => {
  if (!suppressCreatedChannelClick) return;
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  if (target?.closest(".created-server-channel-item")) {
    event.preventDefault();
    event.stopPropagation();
    suppressCreatedChannelClick = false;
  }
}, true);

// Dismiss voice/activity popups when tapping outside their dialog surface.
document.addEventListener("pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    // The cropper is a deliberate child workflow above Server Settings. Interacting
    // with it must not be treated as an outside tap that dismisses the parent modal.
    if (target?.closest(".dl-server-image-crop-overlay")) return;
    const backdrop = document.getElementById("serverFeatureDialog");
    if (backdrop && !backdrop.querySelector(".created-server-feature-modal")?.contains(event.target)) backdrop.remove();
}, true);


/* Shared voice media interactions: single-click/single-tap expansion in the third column. */
(() => {
    const expandedTiles = new Set();

    function mediaTileFrom(target) {
        if (!(target instanceof Element)) return null;
        const tile = target.closest(
            ".remote-video-screen, .dl-watch-voice-tile, .created-server-voice-tile"
        );
        // Desktop screen shares live inside the remote-media stage wrapper.
        // Expand that direct stage child so it participates in the same row
        // and can be swapped with any other expanded tile.
        if (tile?.matches(".remote-video-screen") &&
            window.matchMedia("(min-width: 901px)").matches) {
            return tile.closest(".created-server-voice-remote-media") || tile;
        }
        return tile;
    }

    function stageFrom(tile) {
        return tile?.closest("#loungeVoiceStage, .created-server-voice-stage, .created-server-voice-stage-mobile");
    }

    function setExpanded(tile, expanded) {
        if (!tile) return;
        const stage = stageFrom(tile);
        if (expanded && !stage) return;
        const mobile = window.matchMedia("(max-width: 900px)").matches;
        const stageItem = tile.parentElement?.parentElement === stage ? tile.parentElement : tile;
        if (expanded) {
            document.querySelectorAll(".dl-media-expanded").forEach(other => {
                if (other !== tile) setExpanded(other, false);
            });
            stage.classList.add("dl-media-stage-expanded");
            tile.classList.add("dl-media-expanded");
            tile.setAttribute("aria-expanded", "true");
            expandedTiles.add(tile);
            if (mobile) {
                // Apply dimensions to the actual member card so inherited grid/flex
                // sizing cannot leave it at the minimized height.
                Object.assign(tile.style, {});
                tile.style.setProperty("display", "flex", "important");
                tile.style.setProperty("position", "relative", "important");
                tile.style.setProperty("width", "100%", "important");
                tile.style.setProperty("height", "min(560px, 54dvh)", "important");
                tile.style.setProperty("min-height", "min(440px, 48dvh)", "important");
                tile.style.setProperty("max-height", "min(560px, 54dvh)", "important");
                tile.style.setProperty("flex", "0 0 min(560px, 54dvh)", "important");
                tile.style.setProperty("grid-row", "1", "important");
                tile.style.setProperty("order", "-100", "important");
                stageItem.style.setProperty("order", "-100", "important");
                stageItem.style.setProperty("width", "100%", "important");
                stageItem.style.setProperty("height", "min(560px, 54dvh)", "important");
                stageItem.style.setProperty("min-height", "min(440px, 48dvh)", "important");
                stageItem.style.setProperty("flex", "0 0 min(560px, 54dvh)", "important");
            } else {
                Array.from(stage.children).forEach(child => {
                    child.style.setProperty("order", child === tile ? "-100" : "0", "important");
                });
                tile.querySelector(".dl-media-minimize")?.remove();
            }
            stage.scrollTop = 0;
            stage.scrollLeft = 0;
        } else {
            tile.classList.remove("dl-media-expanded");
            tile.setAttribute("aria-expanded", "false");
            tile.querySelector(".dl-media-minimize")?.remove();
            expandedTiles.delete(tile);
            ["display","position","width","height","min-height","max-height","flex","grid-row","order"].forEach(prop => tile.style.removeProperty(prop));
            if (stageItem && stageItem !== tile) {
                ["width","height","min-height","flex","order"].forEach(prop => stageItem.style.removeProperty(prop));
            }
            if (stage && !stage.querySelector(".dl-media-expanded")) {
                stage.classList.remove("dl-media-stage-expanded");
                Array.from(stage.children).forEach(child => child.style.removeProperty("order"));
            }
        }
        window.dispatchEvent(new CustomEvent("diamond-media-expanded-change"));
        requestAnimationFrame(() => tile.scrollIntoView?.({behavior:"smooth",block:"nearest"}));
    }

    // Shared entry point used by the member-card three-dot menu.
    window.diamondToggleMediaExpanded = tile => {
        if (!tile) return;
        setExpanded(tile, !tile.classList.contains("dl-media-expanded"));
    };

    function handlePointer(event) {
        if (event.button !== 0) return;
        const tile = mediaTileFrom(event.target);
        if (!tile) return;
        // On phones, member cards expand only through their three-dot menu.
        if (window.matchMedia("(max-width: 900px)").matches &&
            tile.matches(".created-server-voice-tile")) return;
        if (event.target.closest("button, a, input, textarea, select")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        setExpanded(tile, !tile.classList.contains("dl-media-expanded"));
    }

    function blockDoubleClick(event) {
        if (!mediaTileFrom(event.target)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    function handleKeydown(event) {
        if (event.key === "Escape") {
            document.querySelectorAll(".dl-media-expanded").forEach(tile => setExpanded(tile, false));
            return;
        }
        if (!["Enter", " "].includes(event.key)) return;
        const tile = mediaTileFrom(event.target);
        if (!tile || event.target.closest("button, a, input, textarea, select")) return;
        // Match touch behavior: mobile member cards use the menu's Expand action.
        if (window.matchMedia("(max-width: 900px)").matches &&
            tile.matches(".created-server-voice-tile")) return;
        event.preventDefault();
        setExpanded(tile, !tile.classList.contains("dl-media-expanded"));
    }

    window.addEventListener("pointerup", handlePointer, true);
    window.addEventListener("dblclick", blockDoubleClick, true);
    window.addEventListener("keydown", handleKeydown, true);

    window.__dlMediaExpandCleanup = () => {
        window.removeEventListener("pointerup", handlePointer, true);
        window.removeEventListener("dblclick", blockDoubleClick, true);
        window.removeEventListener("keydown", handleKeydown, true);
        [...expandedTiles].forEach(tile => setExpanded(tile, false));
        delete window.diamondToggleMediaExpanded;
        delete window.__dlMediaExpandCleanup;
    };
})();

/* Desktop tile geometry is controlled by the desktop-only rules in style.css. */


// Shared entry points for voice and Watch member-card menus.
// These call the same profile and conversation flows used by the Direct Messages UI.
window.diamondOpenMemberProfile = member => openDmMemberProfile(member);
window.diamondOpenMemberConversation = member => openConversation(member);
