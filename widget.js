/* Squadron chat widget — https://squadron.tel/widget.js
 *
 *   <script src="https://squadron.tel/widget.js" data-key="sq_live_..." data-agent="alex" data-color="#0051d4"></script>
 *
 * Self-contained: it renders inside a shadow root (so the host page's CSS cannot touch it),
 * sets no cookies, and sends only the visitor's typed message, a random session id and
 * your publishable key to squadron.tel/api/chat. It never reads the host page.
 *
 * Optional: data-icon="headset" shows a small, quiet call-centre headset button (white on #1D6192 unless
 * data-color says otherwise). When the key's account has bug reports turned on, the chat also offers
 * "Report a bug" and "Capture screen": the visitor sees their screenshot before anything is sent, and the report
 * carries the page address (without anything after ? or #), browser, window size and recent page errors.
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

  // The last few page errors, so a bug report says what broke without the visitor having to look it up.
  var pageErrors = [];
  function noteError(m) {
    m = String(m || '').slice(0, 300);
    if (!m) return;
    pageErrors.push(m);
    if (pageErrors.length > 5) pageErrors.shift();
  }
  window.addEventListener('error', function (e) {
    noteError((e && e.message ? e.message : 'Error') + (e && e.filename ? ' (' + String(e.filename).replace(/[?#].*$/, '') + ':' + (e.lineno || 0) + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    noteError('Unhandled rejection: ' + (r && r.message ? r.message : String(r)));
  });

  var api, bugApi;
  try { var base = new URL(script.src, location.href).origin; api = base + '/api/chat'; bugApi = base + '/api/bug'; } catch (e) { return; }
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
    '.launcher.sub{right:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:44px;height:44px;opacity:.92;box-shadow:0 1px 6px rgba(0,0,0,.3)}',
    '.launcher.sub:hover,.launcher.sub:focus-visible{opacity:1}',
    '.launcher.sub svg{width:24px;height:24px}',
    '.panel.sub{right:16px;bottom:calc(70px + env(safe-area-inset-bottom))}',
    '.tools{display:none;gap:8px;padding:8px 12px 0;background:#fff;border-top:1px solid #e1e1de}',
    '.tools.on{display:flex}',
    '.tool,.btn2{flex:1;border:1px solid #8d8d8a;background:#fff;color:#151515;border-radius:9px;padding:8px 6px;font-size:13px;font-weight:600;cursor:pointer}',
    '.tool:hover,.btn2:hover{background:#f1f1ef}',
    '.tool:focus-visible,.btn2:focus-visible,.bug textarea:focus-visible,.bug input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}',
    '.bug{display:none;flex:1;flex-direction:column;overflow-y:auto;padding:14px;gap:12px;background:#fff}',
    '.panel.bugview .bug{display:flex}.panel.bugview .log,.panel.bugview .tools,.panel.bugview .foot{display:none}',
    '.bug label{display:block;font-size:13px;font-weight:700;color:#151515;margin-bottom:4px}',
    '.bug textarea,.bug input[type=email]{width:100%;border:1px solid #8d8d8a;border-radius:10px;padding:10px 12px;font-size:16px;color:#151515;background:#fff;font-family:inherit}',
    '.bug textarea{min-height:92px;resize:vertical}',
    '.bug .shot img{display:block;max-width:100%;border:1px solid #e1e1de;border-radius:8px;margin-bottom:8px}',
    '.bug .note{font-size:12px;line-height:1.45;color:#4a4a48;margin:0}',
    '.bug .btns{display:flex;gap:8px;flex-wrap:wrap}',
    '.bug .status{font-size:13px;line-height:1.45;color:#151515;margin:0}',
    '.bug .status.err{color:#a40e1a;font-weight:600}',
    '.bug .status a{color:#151515;font-weight:700}',
    '.hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;overflow:hidden}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    '@media (max-width:480px){.panel{right:8px;left:8px;bottom:calc(84px + env(safe-area-inset-bottom));width:auto;max-width:none;height:calc(100vh - 100px)}.panel.sub{right:8px;bottom:calc(68px + env(safe-area-inset-bottom))}}',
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
    var headset = script.getAttribute('data-icon') === 'headset';
    if (headset) {
      // Call-centre headset: band, two ear cups and a microphone boom.
      launcher.className = 'launcher sub';
      launcher.setAttribute('aria-label', 'Open support chat and bug report');
      launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13v-1.5a7 7 0 0 1 14 0V13"/><rect x="3" y="12.5" width="3.6" height="6" rx="1.6" fill="currentColor"/><rect x="17.4" y="12.5" width="3.6" height="6" rx="1.6" fill="currentColor"/><path d="M19.2 18.5v.4c0 1.6-1.4 2.8-3.2 2.8h-2"/><rect x="10.4" y="20.4" width="3.6" height="2.6" rx="1.3" fill="currentColor" stroke="none"/></svg>';
    } else {
      launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
    }

    var panel = el('section', 'panel' + (headset ? ' sub' : ''));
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

    // ---- Bug report (only when the account has it turned on) ----
    var tools = el('div', 'tools');
    var bugBtn = el('button', 'tool', 'Report a bug');
    var capBtn = el('button', 'tool', 'Capture screen');
    bugBtn.type = capBtn.type = 'button';
    tools.appendChild(bugBtn);
    tools.appendChild(capBtn);

    var bug = el('form', 'bug');
    bug.noValidate = true;
    bug.setAttribute('aria-label', 'Report a bug');
    var dWrap = el('div');
    var dLab = el('label', null, 'What went wrong?');
    var desc = document.createElement('textarea');
    desc.id = 'sq-bug-desc';
    dLab.setAttribute('for', desc.id);
    desc.maxLength = 2000;
    desc.placeholder = 'What you did, what you expected and what happened instead.';
    dWrap.appendChild(dLab);
    dWrap.appendChild(desc);
    var eWrap = el('div');
    var eLab = el('label', null, 'Your email (optional, only if you want a reply)');
    var mail = document.createElement('input');
    mail.type = 'email';
    mail.id = 'sq-bug-mail';
    mail.autocomplete = 'email';
    mail.maxLength = 200;
    eLab.setAttribute('for', mail.id);
    eWrap.appendChild(eLab);
    eWrap.appendChild(mail);
    var hp = document.createElement('input'); // hidden trap field: people never fill it in
    hp.type = 'text';
    hp.tabIndex = -1;
    hp.autocomplete = 'off';
    hp.setAttribute('aria-hidden', 'true');
    hp.className = 'hp';
    var shotBox = el('div', 'shot');
    var shotBtns = el('div', 'btns');
    var grabBtn = el('button', 'btn2', 'Capture screen');
    var attachBtn = el('button', 'btn2', 'Attach an image');
    var removeBtn = el('button', 'btn2', 'Remove screenshot');
    grabBtn.type = attachBtn.type = removeBtn.type = 'button';
    var fileIn = document.createElement('input');
    fileIn.type = 'file';
    fileIn.accept = 'image/*';
    fileIn.style.display = 'none';
    shotBtns.appendChild(grabBtn);
    shotBtns.appendChild(attachBtn);
    shotBtns.appendChild(removeBtn);
    var note = el('p', 'note', 'Sent with this report: the page address (without anything after ? or #), your browser and window size, and any recent page errors. A screenshot is added only if you capture or attach one, and you see it here first. Please leave out passwords and card numbers.');
    var status = el('p', 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    var bugBtns = el('div', 'btns');
    var sendBug = el('button', 'send', 'Send report');
    sendBug.type = 'submit';
    sendBug.style.padding = '10px 16px';
    var backBtn = el('button', 'btn2', 'Back to chat');
    backBtn.type = 'button';
    bugBtns.appendChild(sendBug);
    bugBtns.appendChild(backBtn);
    [dWrap, eWrap, hp, shotBox, shotBtns, fileIn, note, status, bugBtns].forEach(function (n) { bug.appendChild(n); });

    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(tools);
    panel.appendChild(foot);
    panel.appendChild(bug);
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

    // ---- Screenshot: Capture screen (where the browser allows it) or attach an image ----
    var shotData = null, openedAt = 0;
    var canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

    // Scales to at most 1600 px wide and lowers quality until the image fits what the server accepts.
    function toJpeg(src, w, h) {
      var scale = Math.min(1, 1600 / w), q = [0.82, 0.7, 0.55, 0.45], out = '';
      for (var i = 0; i < q.length; i++) {
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q[i]);
        if (out.length <= 1400000) return out;
        scale *= 0.8;
      }
      return out;
    }

    function grabScreen() {
      return new Promise(function (resolve, reject) {
        var md = navigator.mediaDevices;
        if (!md || !md.getDisplayMedia) { reject(new Error('unsupported')); return; }
        md.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' }).then(function (stream) {
          var v = document.createElement('video');
          v.muted = true;
          v.playsInline = true;
          v.srcObject = stream;
          var done = false;
          function finish(err, url) {
            if (done) return;
            done = true;
            stream.getTracks().forEach(function (t) { t.stop(); });
            v.srcObject = null;
            host.style.visibility = '';
            if (err) reject(err); else resolve(url);
          }
          v.onloadedmetadata = function () {
            v.play().then(function () {
              host.style.visibility = 'hidden'; // keep the chat itself out of the picture
              setTimeout(function () {
                try { finish(null, toJpeg(v, v.videoWidth, v.videoHeight)); } catch (e) { finish(e); }
              }, 400);
            }, finish);
          };
          setTimeout(function () { finish(new Error('timeout')); }, 20000);
        }, reject);
      });
    }

    function imageFromFile(file) {
      return new Promise(function (resolve, reject) {
        if (!file || !/^image\//.test(file.type)) { reject(new Error('notimage')); return; }
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          try { resolve(toJpeg(img, img.naturalWidth, img.naturalHeight)); } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('notimage')); };
        img.src = url;
      });
    }

    function setStatus(text, isErr) {
      status.textContent = text || '';
      status.className = 'status' + (isErr ? ' err' : '');
    }

    function paintShot() {
      shotBox.textContent = '';
      if (shotData) {
        var im = document.createElement('img');
        im.src = shotData;
        im.alt = 'Preview of the screenshot that will be sent with your report';
        shotBox.appendChild(im);
      }
      grabBtn.style.display = canCapture ? '' : 'none';
      attachBtn.style.display = '';
      grabBtn.textContent = shotData ? 'Capture again' : 'Capture screen';
      removeBtn.style.display = shotData ? '' : 'none';
    }

    function openBug() {
      panel.classList.add('bugview');
      if (!openedAt) openedAt = Date.now();
      setStatus('');
      paintShot();
      desc.focus();
    }
    function closeBug() {
      panel.classList.remove('bugview');
      input.focus();
    }

    function doCapture() {
      setStatus('Choose "This tab" (or your screen) in the browser prompt, then share it.');
      grabScreen().then(function (url) {
        shotData = url.length > 1800000 ? null : url;
        openBug();
        setStatus(shotData ? 'Screenshot added. Check it below before you send.' : 'That screenshot is too large. Try again on a smaller window.', !shotData);
      }, function (e) {
        openBug();
        setStatus(e && e.name === 'NotAllowedError' ? 'No screenshot was taken. You can try again, attach an image, or send the report without one.' : 'Your browser could not capture the screen here. You can attach an image or send the report without one.', true);
      });
    }

    function mailtoFor(r) {
      var e = (cfg.handoff && cfg.handoff.email) || '';
      if (!e) return null;
      var body = 'What went wrong:\n' + r.description.slice(0, 1000) + '\n\nPage: ' + r.page + '\nBrowser: ' + r.ua + '\nWindow: ' + r.viewport + (r.errors.length ? '\nRecent page errors:\n- ' + r.errors.join('\n- ') : '');
      return 'mailto:' + e + '?subject=' + encodeURIComponent('Bug report: ' + r.page.replace(/^https?:\/\//, '').slice(0, 80)) + '&body=' + encodeURIComponent(body.slice(0, 1800));
    }

    function submitBug() {
      var d = desc.value.trim();
      if (d.length < 5) { setStatus('Tell us what went wrong. A few words is enough.', true); desc.focus(); return; }
      var r = {
        key: key,
        description: d,
        email: mail.value.trim(),
        page: location.origin + location.pathname,
        ua: (navigator.userAgent || '').slice(0, 300),
        viewport: window.innerWidth + 'x' + window.innerHeight + ' @' + (window.devicePixelRatio || 1) + 'x',
        lang: navigator.language || '',
        errors: pageErrors.slice(),
        screenshot: shotData || undefined,
        website: hp.value
      };
      sendBug.disabled = true;
      setStatus('Sending...');
      fetch(bugApi, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) }).then(function (x) {
        return x.json().then(function (j) { return { ok: x.ok, j: j }; });
      }).then(function (x) {
        if (!x.ok) { setStatus((x.j && x.j.error) || 'Sorry, the report could not be sent.', true); return; }
        desc.value = '';
        shotData = null;
        paintShot();
        status.textContent = '';
        status.className = 'status';
        var m = mailtoFor(r);
        if (x.j.stored) {
          setStatus('Thank you. Your report (' + x.j.id + ') was received and saved. A person will read it.');
        } else {
          setStatus('Your report reached us, but it is not saved anywhere yet, so please also email it so it is not lost.');
          if (m) { var a = el('a', null, ' Email this report'); a.href = m; status.appendChild(a); }
        }
      }).catch(function () {
        setStatus("Sorry, the report could not be sent just now. Please email it instead.", true);
        var m = mailtoFor(r);
        if (m) { var a = el('a', null, ' Email this report'); a.href = m; status.appendChild(a); }
      }).then(function () { sendBug.disabled = false; });
    }

    function setOpen(open) {
      panel.classList.toggle('open', open);
      launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { greet(); input.focus(); } else { launcher.focus(); }
    }

    if (cfg.bugs) {
      tools.classList.add('on');
      capBtn.style.display = canCapture ? '' : 'none';
      bugBtn.addEventListener('click', openBug);
      capBtn.addEventListener('click', doCapture);
      grabBtn.addEventListener('click', doCapture);
      attachBtn.addEventListener('click', function () { fileIn.click(); });
      fileIn.addEventListener('change', function () {
        var f = fileIn.files && fileIn.files[0];
        fileIn.value = '';
        if (!f) return;
        imageFromFile(f).then(function (url) {
          shotData = url.length > 1800000 ? null : url;
          paintShot();
          setStatus(shotData ? 'Image added. Check it below before you send.' : 'That image is too large. Try a smaller one.', !shotData);
        }, function () { setStatus('That file could not be read as an image.', true); });
      });
      removeBtn.addEventListener('click', function () { shotData = null; paintShot(); setStatus('Screenshot removed.'); });
      backBtn.addEventListener('click', closeBug);
      bug.addEventListener('submit', function (e) { e.preventDefault(); submitBug(); });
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
