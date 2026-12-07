// DIAMOND BOT — dedicated general-purpose assistant connected to the Diamond Bot API.
(() => {
  if (window.__diamondBotLoungeInstalled) return;
  window.__diamondBotLoungeInstalled = true;
  const API = 'https://diamond-bot-api.jeffreygustave1.workers.dev/api/lounge/chat';
  const history = [];
  let busy = false;
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'diamond-bot-launcher';
  launcher.setAttribute('aria-label', 'Open DIAMOND BOT');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.innerHTML = '<img src="/diamond.gif" alt=""><span>DIAMOND BOT</span>';
  const panel = document.createElement('section');
  panel.className = 'diamond-bot-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'DIAMOND BOT chat');
  panel.innerHTML = '<header class="diamond-bot-head"><div class="diamond-bot-brand"><img src="/diamond.gif" alt=""><div><strong>DIAMOND BOT</strong><small><i></i> Online assistant</small></div></div><button type="button" class="diamond-bot-close" aria-label="Close DIAMOND BOT">×</button></header><div class="diamond-bot-messages" aria-live="polite"><div class="diamond-bot-bubble bot">Hi! I’m DIAMOND BOT. What can I help you with today? 💎</div></div><form class="diamond-bot-form"><input aria-label="Message DIAMOND BOT" maxlength="3500" placeholder="Message DIAMOND BOT…" autocomplete="off"><button type="submit" aria-label="Send message">➤</button></form><footer>Powered by Diamond Bot · Diamond Lounge</footer>';
  document.body.append(launcher, panel);
  const close = panel.querySelector('.diamond-bot-close');
  const form = panel.querySelector('form');
  const input = form.querySelector('input');
  const send = form.querySelector('button');
  const messages = panel.querySelector('.diamond-bot-messages');
  function toggle(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  }
  launcher.addEventListener('click', () => toggle(panel.hidden));
  close.addEventListener('click', () => toggle(false));
  function bubble(text, role) {
    const node = document.createElement('div');
    node.className = 'diamond-bot-bubble ' + (role === 'user' ? 'user' : 'bot');
    node.textContent = text;
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    history.push({ role: 'user', content: text });
    bubble(text, 'user');
    input.value = '';
    busy = true;
    input.disabled = true;
    send.disabled = true;
    const pending = bubble('DIAMOND BOT is thinking…', 'bot');
    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-12) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.reply !== 'string') throw new Error(data.message || 'Diamond Bot could not respond.');
      pending.remove();
      bubble(data.reply, 'bot');
      history.push({ role: 'assistant', content: data.reply });
      if (history.length > 12) history.splice(0, history.length - 12);
    } catch (error) {
      pending.remove();
      bubble(error instanceof Error ? error.message : 'Diamond Bot is temporarily unavailable. Please try again.', 'bot');
      history.pop();
    } finally {
      busy = false;
      input.disabled = false;
      send.disabled = false;
      input.focus();
    }
  });
})();
