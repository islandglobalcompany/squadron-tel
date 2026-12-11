/* Squadron chat widget — https://squadron.tel/widget.js
 *
 *   <script src="https://squadron.tel/widget.js" data-key="sq_live_..." data-agent="alex" data-color="#0051d4"></script>
 *
 * Self-contained: it renders inside a shadow root (so the host page's CSS cannot touch it),
 * sets no cookies, and sends only the visitor's typed message, a random session id and
 * your publishable key to squadron.tel/api/chat. It never reads the host page.
 *
 * Optional: data-open="true" opens the chat on load. A page can ask a question on the visitor's
 * behalf (for example from a help-topic button) with:
 *   window.dispatchEvent(new CustomEvent('squadron:ask', { detail: { text: 'How do I get started?' } }));
 */
(function () {
  'use strict';
  if (window.__squadronWidget) return;
  var script = document.currentScript || document.querySelector('script[src*="/widget.js"][data-key]');
  if (!script) return;
  var key = script.getAttribute('data-key');
  if (!key) { if (window.console) console.warn('[Squadron] data-key is required.'); return; }
  window.__squadronWidget = true;

  var api;
  try { api = new URL(script.src, location.href).origin + '/api/chat'; } catch (e) { return; }
  var accent = /^#[0-9a-f]{6}$/i.test(script.getAttribute('data-color') || '') ? script.getAttribute('data-color') : '#0051d4';

  function ink(hex) { // readable text colour on the accent
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#111111' : '#ffffff';
  }

  var sid = null, storeKey = 'sq_sid_' + key;
  try { sid = sessionStorage.getItem(storeKey); } catch (e) {}

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.launcher{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:var(--accent);color:var(--ink);box-shadow:0 6px 24px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center}',
    '.launcher:focus-visible,.send:focus-visible,.chip:focus-visible,.close:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}',
    '.launcher svg{width:26px;height:26px}',
    '.panel{position:fixed;right:20px;bottom:calc(88px + env(safe-area-inset-bottom));z-index:2147483000;width:372px;max-width:calc(100vw - 24px);height:560px;max-height:calc(100vh - 110px);display:none;flex-direction:column;background:#fff;color:#151515;border:1px solid #d9d9d9;border-radius:14px;box-shadow:0 12px 48px rgba(0,0,0,.28);overflow:hidden}',
    '.panel.open{display:flex}',
    '.head{display:flex;align-items:center;gap:10px;padding:12px 14px;background:var(--accent);color:var(--ink)}',
    '.head .who{flex:1;min-width:0}.head .n{font-weight:700;font-size:15px}.head .t{font-size:12px;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.close{background:transparent;border:0;color:inherit;cursor:pointer;font-size:22px;line-height:1;padding:6px 8px;border-radius:8px}',
    '.log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f7f7f5}',
    '.m{max-width:86%;padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.45;word-wrap:break-word;overflow-wrap:anywhere}',
    '.m.bot{align-self:flex-start;background:#fff;border:1px solid #e1e1de}',
    '.m.me{align-self:flex-end;background:var(--accent);color:var(--ink)}',
    '.m a{color:inherit;text-decoration:underline}',
    '.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}',
    '.chip{border:1px solid var(--accent);color:#151515;background:#fff;border-radius:999px;padding:6px 11px;font-size:13px;cursor:pointer}',
    '.chip:hover{background:#eef2ff}',
    '.dots{align-self:flex-start;color:#6b6b6b;font-size:13px;padding:2px 4px}',
    '.foot{border-top:1px solid #e1e1de;background:#fff;padding:10px 12px}',
    '.row{display:flex;gap:8px}',
    '.row input{flex:1;min-width:0;border:1px solid #b9b9b6;border-radius:10px;padding:10px 12px;font-size:16px;color:#151515;background:#fff}',
    '.send{border:0;border-radius:10px;padding:0 16px;font-weight:700;background:var(--accent);color:var(--ink);cursor:pointer;font-size:14px}',
    '.send[disabled]{opacity:.5;cursor:default}',
    '.meta{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;font-size:11.5px;color:#5a5a58}',
    '.meta a{color:#151515;font-weight:600}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    '@media (max-width:480px){.panel{right:8px;left:8px;bottom:calc(84px + env(safe-area-inset-bottom));width:auto;max-width:none;height:calc(100vh - 100px)}}',
    '@media (prefers-reduced-motion:no-preference){.panel.open{animation:rise .16s ease-out}@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}'
  ].join('');

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Only same-site paths, https links and mailto: links are ever made clickable.
  function safeHref(h) {
    if (/^\/(?!\/)/.test(h)) return h;
    if (/^mailto:[^\s]+$/i.test(h)) return h;
    if (/^https:\/\/[^\s]+$/i.test(h)) return h;
    return null;
  }

  // **bold**, [label](url) and line breaks, built with DOM nodes (never innerHTML).
  function render(into, text) {
    var parts = String(text).split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
    parts.forEach(function (p) {
      if (!p) return;
      var b = /^\*\*([^*]+)\*\*$/.exec(p);
      var l = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
      if (b) { into.appendChild(el('strong', null, b[1])); return; }
      if (l && safeHref(l[2])) {
        var a = el('a', null, l[1]);
        a.href = safeHref(l[2]);
        if (/^https?:/i.test(a.href) && a.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        into.appendChild(a);
        return;
      }
      p.split('\n').forEach(function (line, i) {
        if (i) into.appendChild(document.createElement('br'));
        if (line) into.appendChild(document.createTextNode(line));
      });
    });
  }

  function start(cfg) {
    var host = el('div');
    host.id = 'squadron-widget';
    var root = host.attachShadow({ mode: 'open' });
    var style = el('style', null, CSS);
    root.appendChild(style);
    var wrap = el('div');
    wrap.style.setProperty('--accent', accent);
    wrap.style.setProperty('--ink', ink(accent));
    root.appendChild(wrap);

    var agent = (cfg.agent && cfg.agent.name) || 'Assistant';
    var title = (cfg.agent && cfg.agent.title) || '';

    var launcher = el('button', 'launcher');
    launcher.type = 'button';
    launcher.setAttribute('aria-label', 'Open chat with ' + agent);
    launcher.setAttribute('aria-expanded', 'false');
    launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';

    var panel = el('section', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat with ' + agent);
    var head = el('div', 'head');
    var who = el('div', 'who');
    who.appendChild(el('div', 'n', agent));
    if (title) who.appendChild(el('div', 't', title));
    var close = el('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close chat');
    head.appendChild(who);
    head.appendChild(close);

    var log = el('div', 'log');
    log.setAttribute('role', 'log');
    log.setAttribute('aria-live', 'polite');

    var foot = el('form', 'foot');
    var row = el('div', 'row');
    var input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 500;
    input.autocomplete = 'off';
    input.placeholder = 'Ask a question';
    input.setAttribute('aria-label', 'Your message');
    var send = el('button', 'send', 'Send');
    send.type = 'submit';
    row.appendChild(input);
    row.appendChild(send);
    var meta = el('div', 'meta');
    var left = el('span');
    var h = cfg.handoff || {};
    var person = null;
    if (h.email) {
      person = el('a', null, h.label || 'Talk to a person');
      person.href = 'mailto:' + h.email + (h.subject ? '?subject=' + encodeURIComponent(h.subject) : '');
      left.appendChild(person);
    }
    var right = el('span');
    right.appendChild(document.createTextNode('Automated assistant. No passwords or card numbers. '));
    var by = el('a', null, 'Squadron');
    by.href = 'https://squadron.tel';
    by.target = '_blank';
    by.rel = 'noopener noreferrer';
    right.appendChild(by);
    meta.appendChild(left);
    meta.appendChild(right);
    foot.appendChild(row);
    foot.appendChild(meta);

    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(foot);
    wrap.appendChild(panel);
    wrap.appendChild(launcher);

    var busy = false, greeted = false, transcript = [];

    // "Talk to a person" starts an email that already holds the conversation, so the visitor does not retype it.
    // It is shown in their mail app before anything is sent; nothing is transmitted by the widget itself.
    function updateHandoff() {
      if (!person || !h.email) return;
      var lines = transcript.map(function (t) { return (t.who === 'me' ? 'Me: ' : agent + ': ') + t.text.replace(/\s+/g, ' ').trim(); });
      var convo = lines.join('\n');
      if (convo.length > 1400) convo = '...' + convo.slice(-1400);
      var body = convo && transcript.some(function (t) { return t.who === 'me'; }) ? 'Hi,\n\n(Write what you need here.)\n\n--- My chat with ' + agent + ' ---\n' + convo + '\n' : '';
      person.href = 'mailto:' + h.email + '?subject=' + encodeURIComponent(h.subject || 'Chat question') + (body ? '&body=' + encodeURIComponent(body) : '');
    }

    function add(text, who) {
      var m = el('div', 'm ' + who);
      render(m, text);
      log.appendChild(m);
      transcript.push({ who: who, text: m.textContent });
      updateHandoff();
      log.scrollTop = log.scrollHeight;
      return m;
    }

    function greet() {
      if (greeted) return;
      greeted = true;
      add(cfg.greeting || 'Hi! How can I help?', 'bot');
      transcript.length = 0; // the greeting is not part of what the visitor asked
      updateHandoff();
      if (cfg.suggestions && cfg.suggestions.length) {
        var chips = el('div', 'chips');
        cfg.suggestions.slice(0, 4).forEach(function (s) {
          var c = el('button', 'chip', s);
          c.type = 'button';
          c.addEventListener('click', function () { chips.remove(); ask(s); });
          chips.appendChild(c);
        });
        log.appendChild(chips);
      }
    }

    function ask(text) {
      text = String(text || '').trim();
      if (!text || busy) return;
      busy = true;
      send.disabled = true;
      add(text, 'me');
      var dots = el('div', 'dots', agent + ' is typing…');
      log.appendChild(dots);
      log.scrollTop = log.scrollHeight;
      fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key, message: text, sessionId: sid })
      }).then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, d: d }; });
      }).then(function (x) {
        dots.remove();
        if (x.d && x.d.sessionId) { sid = x.d.sessionId; try { sessionStorage.setItem(storeKey, sid); } catch (e) {} }
        add(x.ok && x.d.reply ? x.d.reply : ((x.d && x.d.error) || 'Sorry, something went wrong.') + (h.email ? ' You can email [' + h.email + '](mailto:' + h.email + ').' : ''), 'bot');
      }).catch(function () {
        dots.remove();
        add("Sorry, I couldn't reach the assistant just now." + (h.email ? ' You can email [' + h.email + '](mailto:' + h.email + ').' : ''), 'bot');
      }).then(function () {
        busy = false;
        send.disabled = false;
        input.focus();
      });
    }

    function setOpen(open) {
      panel.classList.toggle('open', open);
      launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { greet(); input.focus(); } else { launcher.focus(); }
    }

    launcher.addEventListener('click', function () { setOpen(!panel.classList.contains('open')); });
    close.addEventListener('click', function () { setOpen(false); });
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    foot.addEventListener('submit', function (e) { e.preventDefault(); var t = input.value; input.value = ''; ask(t); });

    window.addEventListener('squadron:ask', function (e) {
      var t = e && e.detail && e.detail.text;
      if (typeof t !== 'string' || !t.trim()) return;
      setOpen(true);
      if (log.querySelector('.chips')) log.querySelector('.chips').remove();
      ask(t.slice(0, 500));
    });

    document.body.appendChild(host);
    if (script.getAttribute('data-open') === 'true') setOpen(true);
  }

  function boot() {
    fetch(api + '?key=' + encodeURIComponent(key), { method: 'GET' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) { if (cfg) start(cfg); })
      .catch(function () { /* stay hidden if Squadron is unreachable */ });
  }

  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
