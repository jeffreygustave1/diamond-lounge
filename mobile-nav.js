/* DIAMOND LOUNGE — reliable mobile column swipe navigation.
   Opens the server rail + channel column with a right swipe from the left edge.
   Closes the drawer with a left swipe while it is open. */
(() => {
  const dashboard = document.querySelector(".dashboard");
  const sidebar = document.getElementById("mobileSidebar");
  if (!dashboard || !sidebar || dashboard.dataset.mobileSwipeReady === "true") return;
  dashboard.dataset.mobileSwipeReady = "true";

  const mobile = () => window.matchMedia("(max-width: 900px)").matches;
  const isOpen = () => dashboard.classList.contains("mobile-nav-open");
  const setOpen = (open) => {
    dashboard.classList.toggle("mobile-nav-open", !!open);
    dashboard.setAttribute("data-mobile-nav-open", String(!!open));
    backdrop.hidden = !open;
    backdrop.setAttribute("aria-hidden", String(!open));
  };

  const backdrop = document.createElement("button");
  backdrop.type = "button";
  backdrop.className = "mobile-sidebar-backdrop";
  backdrop.setAttribute("aria-label", "Close navigation");
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.hidden = true;
  dashboard.appendChild(backdrop);
  backdrop.addEventListener("click", () => setOpen(false));

  let start = null;
  const startX = (event) => {
    if (!mobile() || event.touches.length !== 1) { start = null; return; }
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, open: isOpen(), target: event.target };
  };
  const finishX = (event) => {
    if (!start || !mobile() || !event.changedTouches.length) { start = null; return; }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const origin = start;
    start = null;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    const beganInConversation = !!(origin.target && origin.target.closest && origin.target.closest(".chat-area, .created-server-chat, #dmConversationView, #supportBotView"));
    if (!origin.open && dx > 0 && (origin.x <= 72 || beganInConversation)) setOpen(true);
    else if (origin.open && dx < 0) setOpen(false);
  };

  document.addEventListener("touchstart", startX, { passive: true, capture: true });
  document.addEventListener("touchend", finishX, { passive: true, capture: true });
  document.addEventListener("touchcancel", () => { start = null; }, { passive: true, capture: true });
  window.addEventListener("resize", () => { if (!mobile()) setOpen(false); }, { passive: true });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && isOpen()) setOpen(false);
  });
  // Also make the existing server rail an accessible tap fallback without adding a visible menu button.
  sidebar.addEventListener("click", event => {
    if (!mobile() || !isOpen()) return;
    if (event.target.closest("#channelsSidebar .created-server-channel-button, #channelsSidebar .text-channel, #channelsSidebar .dm-channel-entry")) {
      setOpen(false);
    }
  }, true);
})();
