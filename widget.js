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
 * The account (config) may set theme "island90s": the Island accounts-menu look (chrome bevels, neon cyan and
 * pink, gradient title bar, grid paper) with Island's own animated GIFs from island.contact/sg. Other accounts
 * keep the plain look. Visitors who prefer reduced motion get no GIFs.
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

  // ---- Island 90s theme (config theme: "island90s") ----
  // Same look as the Island account menu (island.contact/account.js): dark glass, chrome bevels, neon cyan and
  // hot pink, a gradient title bar, grid paper, system fonts only. GIFs are Island's own (island.contact/sg).
  var ISL = 'https://island.contact/sg/';
  // The avatar travels inside this file, so it cannot fail to load (av0.gif, the turning globe).
  var AV0 = 'data:image/gif;base64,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';
  var UI = 'Verdana,Tahoma,"Trebuchet MS",Arial,sans-serif';
  var MONO = '"Courier New",Courier,monospace';
  var DISP = 'Impact,"Arial Black",Haettenschweiler,"Arial Narrow Bold",sans-serif';
  var still = false;
  try { still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  var BLUE = 'linear-gradient(180deg,#5560e8 0%,#2a31b0 48%,#151a7a 52%,#2d36c8 100%)';
  var SILVER = 'linear-gradient(180deg,#fafcff 0%,#cdd5ec 48%,#9aa5c8 52%,#dde3f5 100%)';
  var CYAN = 'linear-gradient(180deg,#e6feff 0%,#7aeeff 48%,#00bfe8 52%,#8ff3ff 100%)';
  var PURPLE = 'linear-gradient(180deg,#3b4199 0%,#232873 48%,#12154a 52%,#2a3090 100%)';
  var INSET = '#3a3f66 #9aa2f0 #9aa2f0 #3a3f66';
  var THEME_CSS = [
    '.t90 *{font-family:$UI}',
    // launcher: the chrome button of the Island bar
    '.t90 .launcher,.t90 .launcher.sub{width:auto;height:34px;padding:0 11px 0 8px;gap:7px;border-radius:0;opacity:1;background:' + BLUE + ';color:#fff;border:1px solid;border-color:#b9c0ff #05061a #05061a #b9c0ff;box-shadow:0 0 0 1px #000,0 0 10px rgba(0,240,255,.5);font:800 11px/1 $UI;text-shadow:1px 1px 0 #000}',
    '.t90 .launcher:hover,.t90 .launcher.sub:hover{background:' + CYAN + ';color:#031024;text-shadow:none;box-shadow:0 0 0 1px #000,0 0 14px rgba(0,240,255,.95)}',
    '.t90 .launcher[aria-expanded="true"]{background:linear-gradient(180deg,#0c0f45,#171c70);border-color:#05061a #b9c0ff #b9c0ff #05061a;color:#7dfcff;text-shadow:1px 1px 0 #000}',
    '.t90 .launcher svg,.t90 .launcher.sub svg{width:18px;height:18px;flex:none}',
    '.t90 .launcher .lbl{letter-spacing:.14em;text-transform:uppercase}',
    '.t90 .launcher .lv{position:absolute;top:-8px;right:-8px;width:14px;height:14px;image-rendering:pixelated;border:1px solid #000;box-shadow:0 0 6px rgba(255,43,214,.8);pointer-events:none}',
    '.t90 .launcher:focus-visible,.t90 .send:focus-visible,.t90 .chip:focus-visible,.t90 .close:focus-visible,.t90 .tool:focus-visible,.t90 .btn2:focus-visible,.t90 a:focus-visible,.t90 input:focus-visible,.t90 textarea:focus-visible{outline:2px solid #ff2bd6;outline-offset:1px;box-shadow:0 0 10px rgba(255,43,214,.6)}',
    // the window
    '.t90 .panel{width:392px;max-height:calc(100vh - 90px);background:#05061a;color:#e9f1ff;border:2px solid;border-color:#eef2ff #3a3f66 #3a3f66 #eef2ff;border-radius:0;box-shadow:0 0 0 1px #000,0 0 26px rgba(0,240,255,.35),0 16px 40px rgba(0,0,0,.65);font:400 13px/1.45 $UI;text-align:left}',
    '.t90 .panel.sub{bottom:calc(62px + env(safe-area-inset-bottom))}',
    '.t90 .head{display:block;padding:0;background:none;color:#fff}',
    '.t90 .tb{display:flex;align-items:center;gap:8px;height:28px;padding:0 4px 0 8px;background:linear-gradient(90deg,#14004f 0%,#5a14d8 45%,#00b8ff 100%);border-bottom:1px solid #000}',
    '.t90 .tbi{color:#ffd23f;text-shadow:0 0 6px #ffd23f;font:700 12px/1 $UI}',
    '.t90 .tbt{flex:1;color:#fff;font:400 15px/1 $DISP;letter-spacing:.14em;text-transform:uppercase;text-shadow:1px 1px 0 #000,0 0 8px rgba(0,240,255,.8)}',
    '.t90 .close{width:20px;height:20px;padding:0;background:linear-gradient(180deg,#fff,#c4cde6 50%,#9aa5c8 52%,#dfe5f5);color:#0a0d2e;border:1px solid;border-color:#fff #3a3f66 #3a3f66 #fff;border-radius:0;box-shadow:0 0 0 1px #000;font:900 14px/16px $UI;cursor:pointer}',
    '.t90 .close:hover{background:linear-gradient(180deg,#ffd0f6,#ff7be9 50%,#e000b8 52%,#ff9be9);color:#fff}',
    '.t90 .top{position:relative;display:flex;align-items:center;gap:13px;padding:12px 14px 11px 18px;color:#fff;background:linear-gradient(180deg,#1a1f7a 0%,#0c0f45 60%,#070927 100%);box-shadow:0 1px 14px rgba(0,240,255,.45)}',
    '.t90 .top::before{content:"";position:absolute;left:0;top:0;right:0;bottom:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.05) 0 1px,transparent 1px 3px);pointer-events:none}',
    '.t90 .top::after{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:#ff2bd6;box-shadow:0 0 10px #ff2bd6}',
    '.t90 .top>*{position:relative;z-index:1}',
    '.t90 .top .who{min-width:0;flex:1}',
    '.t90 .nme{padding:1px 2px 0 0;font:400 25px/1.15 $DISP;letter-spacing:.05em;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff;background:linear-gradient(180deg,#fff 0%,#e8f6ff 40%,#5ec8ff 50%,#c9f1ff 62%,#fff 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 1px 0 #000) drop-shadow(0 0 6px rgba(0,240,255,.55))}',
    '.t90 .st{margin-top:3px;font:12px/1.4 $MONO;color:#7dfcff;text-shadow:0 0 6px rgba(0,240,255,.8);word-break:break-word}.t90 .st::before{content:"> ";color:#ff2bd6;text-shadow:0 0 6px #ff2bd6}',
    '.t90 .rb{height:10px;border-top:1px solid #000;border-bottom:2px solid #00f0ff;background-color:#000;background-image:linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);background-size:480px 8px;background-repeat:repeat-x;image-rendering:pixelated}.t90 .rb img{display:block;width:100%;height:100%}',
    // avatars
    '.t90 .av{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:0;background:#5a14d8;color:#fff;font:400 18px/1 $DISP;text-shadow:1px 1px 0 rgba(0,0,0,.6);border:2px solid;border-color:#3a3f66 #eef2ff #eef2ff #3a3f66;box-shadow:0 0 0 1px #000,0 0 8px rgba(0,240,255,.5);overflow:hidden}',
    '.t90 .av img{display:block;width:100%;height:100%;image-rendering:pixelated}',
    '.t90 .av::after{content:"";position:absolute;left:0;right:0;top:0;height:48%;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,.04));pointer-events:none}',
    '.t90 .av.big{width:68px;height:68px;font-size:34px}',
    // the conversation, on grid paper
    '.t90 .log{padding:12px;gap:10px;background-color:#070a28;background-image:linear-gradient(rgba(0,240,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(0,240,255,.06) 1px,transparent 1px);background-size:18px 18px;scrollbar-width:thin;scrollbar-color:#00c8ff #0a0d2e}',
    '.t90 .log::-webkit-scrollbar{width:14px}.t90 .log::-webkit-scrollbar-track{background:repeating-conic-gradient(#0a0d2e 0 25%,#171c5a 0 50%) 0 0/4px 4px}.t90 .log::-webkit-scrollbar-thumb{background:linear-gradient(90deg,#fafcff,#9aa5c8);border:1px solid;border-color:#fff #3a3f66 #3a3f66 #fff}',
    '.t90 .stk{display:block;flex:none;align-self:center;width:120px;height:60px;image-rendering:pixelated;border:1px solid #000;box-shadow:0 0 10px rgba(255,43,214,.5)}',
    '.t90 .brow{display:flex;align-items:flex-start;gap:8px;align-self:flex-start;max-width:96%}',
    '.t90 .m{border-radius:0;font:13px/1.45 $UI}',
    '.t90 .m.bot{max-width:none;flex:0 1 auto;min-width:0;background:#02031a;color:#e9f1ff;border:2px solid;border-color:' + INSET + '}',
    '.t90 .m.me{background:' + BLUE + ';color:#fff;border:1px solid;border-color:#b9c0ff #05061a #05061a #b9c0ff;box-shadow:0 0 0 1px #000;text-shadow:1px 1px 0 #000}',
    '.t90 .m a{color:#4de8ff;text-decoration:none}.t90 .m a:hover{text-decoration:underline;text-shadow:0 0 6px rgba(0,240,255,.7)}.t90 .m.me a{color:#fff;text-decoration:underline}',
    '.t90 .m strong{color:#00f0ff;text-shadow:0 0 6px rgba(0,240,255,.5)}.t90 .m.me strong{color:#fff;text-shadow:none}',
    '.t90 .chip{border:1px solid;border-color:#9aa2f0 #05061a #05061a #9aa2f0;border-radius:0;background:' + PURPLE + ';color:#d5dcff;box-shadow:0 0 0 1px #000;padding:6px 10px 5px;font:800 10.5px/1.2 $UI;letter-spacing:.08em;text-transform:uppercase}',
    '.t90 .chip:hover{background:linear-gradient(180deg,#8a5cff 0%,#5a2fd0 48%,#2e1585 52%,#6a3ee8 100%);color:#fff;box-shadow:0 0 0 1px #000,0 0 10px rgba(138,31,255,.9)}',
    '.t90 .dots{padding:2px 4px;font:12px/1.4 $MONO;letter-spacing:.1em;text-transform:uppercase;color:#7dfcff;text-shadow:0 0 6px rgba(0,240,255,.8)}',
    // tools, input and footer
    '.t90 .tools{padding:8px 12px;background:#02031a;border-top:2px solid #7a1fff;box-shadow:0 -1px 12px rgba(122,31,255,.45)}',
    '.t90 .tool,.t90 .btn2{border:1px solid;border-color:#fff #3a3f66 #3a3f66 #fff;border-radius:0;background:' + SILVER + ';color:#0a0d2e;box-shadow:0 0 0 1px #000;padding:6px 8px 5px;font:800 10.5px/1.2 $UI;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}',
    '.t90 .tool:hover,.t90 .btn2:hover{background:' + CYAN + ';color:#031024;box-shadow:0 0 0 1px #000,0 0 10px rgba(0,240,255,.85)}',
    '.t90 .tool:active,.t90 .btn2:active,.t90 .send:active{border-color:#3a3f66 #fff #fff #3a3f66}',
    '.t90 .btn2.q{border-color:#9aa2f0 #05061a #05061a #9aa2f0;background:' + PURPLE + ';color:#d5dcff}.t90 .btn2.q:hover{background:linear-gradient(180deg,#8a5cff 0%,#5a2fd0 48%,#2e1585 52%,#6a3ee8 100%);color:#fff;box-shadow:0 0 0 1px #000,0 0 10px rgba(138,31,255,.9)}',
    '.t90 .foot{padding:8px 12px 10px;background:#02031a;border-top:0;color:#8f9bc4}',
    '.t90 .tools:not(.on)+.foot{border-top:2px solid #7a1fff;box-shadow:0 -1px 12px rgba(122,31,255,.45)}',
    '.t90 .row input,.t90 .bug textarea,.t90 .bug input[type=email]{border:2px solid;border-color:' + INSET + ';border-radius:0;background:#02031a;color:#7dfcff;font:16px/1.3 $MONO;caret-color:#ff2bd6;color-scheme:dark}',
    '.t90 input::placeholder,.t90 textarea::placeholder{color:#5560a0}',
    '.t90 .send{border:1px solid;border-color:#fff #3a3f66 #3a3f66 #fff;border-radius:0;background:' + SILVER + ';color:#0a0d2e;box-shadow:0 0 0 1px #000;padding:0 14px;font:800 11px/1.2 $UI;letter-spacing:.08em;text-transform:uppercase}',
    '.t90 .send:hover:not([disabled]){background:' + CYAN + ';color:#031024;box-shadow:0 0 0 1px #000,0 0 10px rgba(0,240,255,.85)}',
    '.t90 .meta{color:#8f9bc4;font:10.5px/1.4 $UI;letter-spacing:.03em}.t90 .meta a{color:#4de8ff;font-weight:600;text-decoration:none}.t90 .meta a:hover{text-decoration:underline;text-shadow:0 0 6px rgba(0,240,255,.7)}',
    '.t90 .meta>span:first-child{flex:none;white-space:nowrap}',
    '.t90 .meta .mg{display:inline-block;width:24px;height:18px;margin-right:5px;vertical-align:middle;image-rendering:pixelated}',
    // the bug report page
    '.t90 .bug{padding:0 0 14px;gap:12px;color:#e9f1ff;background-color:#070a28;background-image:linear-gradient(rgba(0,240,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(0,240,255,.06) 1px,transparent 1px);background-size:18px 18px}',
    '.t90 .bug>*:not(h3){margin-left:14px;margin-right:14px}',
    '.t90 h3{margin:0;padding:5px 14px 4px;background:linear-gradient(90deg,#ff2bd6 0%,#8a1fff 55%,#1b1f6b 100%);border-top:1px solid rgba(255,255,255,.55);border-bottom:1px solid #000;color:#fff;font:800 10.5px/1.3 $UI;letter-spacing:.16em;text-transform:uppercase;text-shadow:1px 1px 0 #000}',
    '.t90 .bug label{font:800 10px/1.3 $UI;letter-spacing:.14em;text-transform:uppercase;color:#7dfcff}',
    '.t90 .bug .shot img{border:2px solid;border-color:' + INSET + ';border-radius:0}',
    '.t90 .bug .note{padding:8px 10px;background:linear-gradient(90deg,#3a2f00,#1d1800);border-left:4px solid #ffc400;color:#ffe27a;font:12px/1.4 $MONO}',
    '.t90 .bug .status{color:#7dfcff;font:12px/1.4 $MONO;text-shadow:0 0 6px rgba(0,240,255,.6)}.t90 .bug .status:empty{display:none}',
    '.t90 .bug .status.err{padding:8px 10px;background:linear-gradient(90deg,#3a0010,#1d0008);border-left:4px solid #ff2b5e;color:#ff9fb3;font-weight:700;text-shadow:none}',
    '.t90 .bug .status a{color:#4de8ff}',
    '.t90 .bug .stk{margin-left:auto;margin-right:auto}',
    '@media (max-width:520px){.t90 .launcher .lbl{display:none}.t90 .launcher,.t90 .launcher.sub{padding:0 9px}}',
    '@media (max-width:480px){.t90 .panel{width:auto}.t90 .nme{font-size:21px}}',
    '@media (prefers-reduced-motion:no-preference){.t90 .dots::after{content:"\\2588";margin-left:4px;color:#ff2bd6;animation:iblink 1s steps(2,start) infinite}@keyframes iblink{to{visibility:hidden}}}'
  ].join('').replace(/\$UI/g, UI).replace(/\$MONO/g, MONO).replace(/\$DISP/g, DISP);

  // An Island GIF (decorative: empty alt, removed if it cannot be loaded, never loaded for reduced motion).
  function gif(name, cls) {
    var i = document.createElement('img');
    i.alt = '';
    i.decoding = 'async';
    if (cls) i.className = cls;
    i.onerror = function () { if (i.parentNode) i.parentNode.removeChild(i); };
    i.src = ISL + name;
    return i;
  }

  // Adds a decorative GIF to a parent, unless the visitor prefers reduced motion.
  function addGif(parent, name, cls, before) {
    if (still) return null;
    var i = gif(name, cls);
    parent.insertBefore(i, before || null);
    return i;
  }

  // The square, bevelled avatar: a coloured initial first, replaced by the animated GIF once it has loaded.
  function avatar(size) {
    var w = el('span', 'av' + (size ? ' ' + size : ''));
    w.setAttribute('aria-hidden', 'true');
    w.textContent = 'I';
    if (!still) {
      var im = new Image();
      im.alt = '';
      im.decoding = 'async';
      im.onload = function () { w.textContent = ''; w.appendChild(im); };
      im.src = AV0;
    }
    return w;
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
    var t90 = cfg.theme === 'island90s';
    var style = el('style', null, CSS + (t90 ? THEME_CSS : ''));
    root.appendChild(style);
    var wrap = el('div', t90 ? 't90' : '');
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

    if (t90) {
      launcher.appendChild(el('span', 'lbl', 'Support'));
      addGif(launcher, 'live.gif', 'lv');
    }

    var panel = el('section', 'panel' + (headset ? ' sub' : ''));
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat with ' + agent);
    var head = el('div', 'head');
    var who = el('div', 'who');
    who.appendChild(el('div', t90 ? 'nme' : 'n', agent));
    if (title) who.appendChild(el('div', t90 ? 'st' : 't', title));
    var close = el('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close chat');
    if (t90) {
      // Title bar, name block and rainbow rule, like the Island account window.
      var tb = el('div', 'tb');
      var tbi = el('span', 'tbi', '\u25C6');
      tbi.setAttribute('aria-hidden', 'true');
      tb.appendChild(tbi);
      tb.appendChild(el('span', 'tbt', 'Support chat'));
      tb.appendChild(close);
      var top = el('div', 'top');
      top.appendChild(avatar('big'));
      top.appendChild(who);
      var rb = el('div', 'rb');
      rb.setAttribute('aria-hidden', 'true');
      addGif(rb, 'rainbow.gif');
      head.appendChild(tb);
      head.appendChild(top);
      head.appendChild(rb);
    } else {
      head.appendChild(who);
      head.appendChild(close);
    }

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
      if (t90) addGif(left, 'mail.gif', 'mg');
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
    if (t90) {
      var bh = el('h3', null, 'Report a bug');
      bug.appendChild(bh);
      addGif(bug, 'st-help.gif', 'stk');
    }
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
      if (t90 && who === 'bot') {
        var brow = el('div', 'brow');
        brow.appendChild(avatar());
        brow.appendChild(m);
        log.appendChild(brow);
      } else {
        log.appendChild(m);
      }
      transcript.push({ who: who, text: m.textContent });
      updateHandoff();
      log.scrollTop = log.scrollHeight;
      return m;
    }

    function greet() {
      if (greeted) return;
      greeted = true;
      if (t90) addGif(log, 'st-welcome.gif', 'stk');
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
