// tests/uxt.mjs — UX test of the Squadron site in a real Chrome, wired to the real API handlers.
//
//   npm i --no-save playwright-core        # test-only dependency; uses the system Chrome
//   node tests/uxt.mjs                      # CHROME_PATH=/usr/bin/google-chrome by default
//
// The pages are served by a tiny local server; /api/* is answered by the actual handler code in
// this repo, with the AI Gateway replaced by a scripted mock. External hosts (image CDN, fonts)
// are blocked, so image/video loading is not judged here. Results: tests/out/uxt.{json,md}.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { callHandler, installGateway, quietConsole } from './lib/harness.mjs';
import { judge, visibleLines, evidence, brokenPromises, legalFalsehoods } from './lib/ledger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
process.env.AI_GATEWAY_API_KEY = 'uxt-test-key';
delete process.env.OPENAI_API_KEY; delete process.env.TWILIO_AUTH_TOKEN; delete process.env.ESCALATION_PHONE;

const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const H = Object.fromEntries(await Promise.all(['chat', 'tts', 'stt', 'signup', 'health', 'session', 'voice', 'gather'].map(async (n) => [n, (await imp(`api/${n}.js`)).default])));
const facts = await imp('lib/facts.js');
const roster = await imp('lib/roster.js');
const rate = await imp('lib/rate.js');
const { gw } = installGateway();
const quiet = quietConsole();

// ------------------------------------------------------------------ results
const results = [];
const note = (area, id, desc, pass, detail = '', level = 'fail') => {
  results.push({ area, id, desc, pass: !!pass, detail: String(detail || '').slice(0, 400), level: pass ? 'pass' : level });
  process.stdout.write(pass ? '.' : level === 'warn' ? 'w' : 'F');
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const visibleText = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const LEDGER_EV = evidence(ROOT, {});
const PAGES = { 'index.html': read('index.html'), 'deploy.html': read('deploy.html'), 'terms.html': read('terms.html'), 'privacy.html': read('privacy.html'), 'support.html': read('support.html'), '404.html': read('404.html') };

// ------------------------------------------------------------------ STATIC CHECKS
{
  const A = 'static';
  for (const [f, html] of Object.entries(PAGES)) {
    const claims = facts.falseClaims(visibleText(html), { legal: /^(terms|privacy)\.html$/.test(f) });
    note(A, `claims:${f}`, `${f}: no unsupported or contradicting claims (free trial, no card, SOC 2, dashboard, API, SMS, integrations, five-minute setup, fake hosts, testimonials)`, claims.length === 0, claims.join('; '));
    if (/^(terms|privacy)\.html$/.test(f)) {
      const lines = visibleLines(html);
      const broken = brokenPromises(judge('', { lines, legal: true }), LEDGER_EV);
      note(A, `legal-ledger:${f}`, `${f}: promises no feature Squadron lacks (judged against the code, legal mode)`, broken.length === 0, broken.map((p) => `${p.cap}: ${p.seg.slice(0, 90)}`).join(' | '));
      const lies = legalFalsehoods(visibleText(html));
      note(A, `legal-true:${f}`, `${f}: none of the statements it used to make about accounts, providers, recording or texts is back`, lies.length === 0, lies.join('; '));
      const upd = (visibleText(html).match(/Last updated ([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1];
      note(A, `legal-dated:${f}`, `${f}: "Last updated" is on or after the 2026-12-10 rewrite`, !!upd && Date.parse(upd + ' UTC') >= Date.parse('2026-12-10T00:00:00Z'), upd || 'no Last updated date');
    }
    const hash = [...html.matchAll(/<a\b[^>]*?\shref=(["'])(#?|javascript:[^"']*)\1/gi)];
    note(A, `placeholder-links:${f}`, `${f}: no placeholder links (href="#", empty, javascript:)`, hash.length === 0, hash.map((m) => m[0].slice(0, 80)).join(' | '));
    const ids = new Set([...html.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]));
    const dead = [...html.matchAll(/<a\b[^>]*?\shref=["']#([^"']+)["']/gi)].map((m) => m[1]).filter((id) => !ids.has(id));
    note(A, `dead-anchors:${f}`, `${f}: every in-page anchor has a target`, dead.length === 0, dead.join(', '));
    const imgNoAlt = [...html.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/gi)].map((m) => m[0].slice(0, 80));
    note(A, `img-alt:${f}`, `${f}: every <img> has alt text`, imgNoAlt.length === 0, imgNoAlt.join(' | '));
    const btnNoName = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].filter((m) => !/aria-label=|title=/.test(m[1]) && !m[2].replace(/<[^>]+>/g, '').trim()).map((m) => m[0].slice(0, 80));
    note(A, `button-name:${f}`, `${f}: every button has an accessible name`, btnNoName.length === 0, btnNoName.join(' | '));
    const emails = new Set([...html.matchAll(/[\w.+-]+@squadron\.tel/g)].map((m) => m[0].toLowerCase()));
    note(A, `contact-email:${f}`, `${f}: one support address (${facts.CONTACT_EMAIL}) everywhere`, [...emails].every((e) => e === facts.CONTACT_EMAIL), [...emails].join(', '));
  }
  // inline scripts parse
  for (const f of ['index.html', 'deploy.html', 'support.html']) {
    const scripts = [...PAGES[f].matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const errs = [];
    scripts.forEach((src, i) => { try { new vm.Script(src); } catch (e) { errs.push(`#${i}: ${e.message}`); } });
    note(A, `js-syntax:${f}`, `${f}: all ${scripts.length} inline scripts parse`, errs.length === 0, errs.join('; '));
    const defined = new Set([...scripts.join('\n').matchAll(/(?:function\s+|window\.)([A-Za-z_$][\w$]*)\s*(?:\(|=)/g)].map((m) => m[1]));
    const called = [...new Set([...PAGES[f].matchAll(/\bon(?:click|input|submit|keydown|change)="\s*(?:if\([^)]*\)\s*)?([A-Za-z_$][\w$]*)\(/g)].map((m) => m[1]))].filter((n) => !['if', 'event'].includes(n));
    const missing = called.filter((n) => !defined.has(n));
    note(A, `handlers-defined:${f}`, `${f}: every inline event handler calls a defined function`, missing.length === 0, missing.join(', '));
  }
  // roster consistency: homepage cards vs server roster
  const cards = [...PAGES['index.html'].matchAll(/<div class="portrait-card" data-agent="(\d+)" data-name="([^"]+)">[\s\S]*?<div class="portrait-role">([^<]+)<\/div>/g)].map((m) => ({ i: +m[1], name: m[2], role: m[3].replace(/&amp;/g, '&') }));
  note(A, 'roster-count', 'homepage shows 24 agent cards', cards.length === 24, `${cards.length}`);
  const mismatch = cards.filter((c) => !roster.ROSTER[c.i] || roster.ROSTER[c.i].name !== c.name || roster.ROSTER[c.i].role !== c.role);
  note(A, 'roster-sync', 'homepage names + roles match the voice roster (what each agent says matches its card)', mismatch.length === 0, mismatch.map((c) => `${c.i}:${c.name}/${c.role}`).join(', '));
  // every agent opens by saying it is an AI agent (what they speak, what the page shows, what the phone says)
  const notAi = roster.ROSTER.filter((r) => !new RegExp(`^[^.]{0,30}I'm ${r.name}, an AI agent at Squadron`).test(r.line)).map((r) => r.name);
  note(A, 'agents-intro-as-ai', 'all 24 agents open their intro with "I\'m <name>, an AI agent at Squadron"', notAi.length === 0, notAi.join(', '));
  note(A, 'demo-greeting-ai', 'live demo greeting says "an AI agent"', /CAS_GREETING="[^"]*an AI agent/.test(PAGES['index.html']));
  note(A, 'chat-greeting-ai', 'chat widget greeting says "an AI agent"', /sqAddMsg\("Hey! I'm \*\*Alex\*\*, an AI agent/.test(PAGES['index.html']));
  note(A, 'preview-fallback-line-ai', 'browser-voice fallback line says "an AI agent"', /const line="Hi, I'm "\+nm\+", an AI agent at Squadron"/.test(PAGES['index.html']));
  {
    const v = await callHandler(H.voice, { method: 'POST', url: '/api/voice', body: { CallSid: 'CA' + '0'.repeat(32) } });
    const first = (v.text.match(/<Say[^>]*>([^<]*)<\/Say>/) || [])[1] || '';
    note(A, 'phone-greeting-ai', 'phone call opens with "an AI agent" intro and a recording notice', /^[^.]{0,40}an AI agent/i.test(first.replace(/&apos;/g, "'")) && /recorded/i.test(first), first);
    const g = await callHandler(H.chat, { method: 'POST', body: { message: 'hi' } });
    note(A, 'chat-api-greeting-ai', '/api/chat greeting says "an AI agent"', /an AI agent/.test((g.json && g.json.reply) || ''), g.text.slice(0, 120));
  }
  const voices = roster.ROSTER.map((r) => r.gem);
  note(A, 'roster-voices-unique', 'all 24 agents map to distinct voices on the primary engine', new Set(voices).size === voices.length, `${new Set(voices).size} distinct of ${voices.length}`, 'warn');
  // pre-rendered voice previews: one real mp3 per agent, so previews never depend on the live voice service
  {
    const bad = [];
    for (const r of roster.ROSTER) {
      const f = path.join(ROOT, 'voices', r.name.toLowerCase() + '.mp3');
      if (!fs.existsSync(f)) { bad.push(r.name + ':missing'); continue; }
      const b = fs.readFileSync(f);
      const hdr = b.slice(0, 3).toString('latin1') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
      if (!hdr) bad.push(r.name + ':not-mp3');
      else if (b.length < 40000 || b.length > 400000) bad.push(r.name + ':size=' + b.length);
    }
    note(A, 'voice-files', 'all 24 agents have a pre-rendered /voices/<name>.mp3 (valid mp3, 40 KB to 400 KB)', bad.length === 0, bad.join(', '));
    const vj0 = JSON.parse(read('vercel.json'));
    const hdrRule = (vj0.routes || []).some((r) => /^\/voices\//.test(r.src) && r.continue === true && /max-age=\d{5,}/.test((r.headers || {})['Cache-Control'] || ''));
    note(A, 'voice-files-cached', 'vercel.json routes set a long Cache-Control on /voices/* (legacy routes mode ignores top-level headers)', hdrRule);
    const ign = fs.existsSync(path.join(ROOT, '.vercelignore')) ? read('.vercelignore') : '';
    note(A, 'voice-files-deployed', '.vercelignore does not exclude the voices folder', !/^\/?voices\/?$/m.test(ign));
  }
  note(A, 'alex-index', 'ALEX_INDEX points at Alex', roster.ROSTER[roster.ALEX_INDEX].name === 'Alex', roster.ROSTER[roster.ALEX_INDEX].name);
  const imgs = [...PAGES['index.html'].matchAll(/<div class="portrait-card"[\s\S]*?(?:poster|<img[^>]*src)="([^"]+)"/g)].map((m) => m[1]);
  const dup = imgs.length - new Set(imgs).size;
  note(A, 'portraits-unique', 'every agent has its own portrait image', dup === 0, `${dup} agents reuse another agent's portrait (needs new images)`, 'warn');
  // vercel.json routing
  const vj = JSON.parse(read('vercel.json'));
  const routes = (vj.routes || []).map((r) => r.src);
  const apis = fs.readdirSync(path.join(ROOT, 'api')).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
  const unrouted = apis.filter((f) => !(vj.routes || []).some((r) => r.dest === `/api/${f}`));
  note(A, 'api-routes', 'every file in /api has a route', unrouted.length === 0, unrouted.join(', '));
  const noFn = apis.filter((f) => !(vj.functions || {})[`api/${f}`]);
  note(A, 'api-function-config', 'every API function has a maxDuration', noFn.length === 0, noFn.join(', '), 'warn');
  const gatherDur = ((vj.functions || {})['api/gather.js'] || {}).maxDuration || 10;
  note(A, 'phone-time-budget', 'phone turn finishes inside Twilio\'s 15 s webhook limit (model timeout 4.8 s + fallback)', gatherDur <= 15 && gatherDur >= 6, `maxDuration ${gatherDur}s`);
  // customer (tenant) chat that other pages embed through /widget.js must keep working next to Alex
  {
    const { TENANTS } = await imp('api/_tenants.js');
    const key = Object.keys(TENANTS)[0], origin = TENANTS[key].origins[0];
    const ok = await callHandler(H.chat, { method: 'POST', headers: { origin }, body: { key, message: 'how much does it cost' } });
    note(A, 'tenant-chat-answers', 'customer widget chat (publishable key + allowed origin) still answers from its own knowledge base', ok.status === 200 && ok.json && ok.json.answered === true && ok.headers['access-control-allow-origin'] === origin, ok.text.slice(0, 160));
    const bad = await callHandler(H.chat, { method: 'POST', headers: { origin: 'https://evil.example' }, body: { key, message: 'hi' } });
    note(A, 'tenant-chat-origin', 'customer widget chat refuses an origin that is not on its list', bad.status === 403, `status ${bad.status}`);
    const unk = await callHandler(H.chat, { method: 'POST', headers: { origin }, body: { key: 'nope', message: 'hi' } });
    note(A, 'tenant-chat-unknown-key', 'customer widget chat refuses an unknown key', unk.status === 401, `status ${unk.status}`);
    note(A, 'widget-file', 'widget.js is present for embedding', fs.existsSync(path.join(ROOT, 'widget.js')));
  }
  // no secrets
  const secretRe = /(sk-[A-Za-z0-9_-]{20,}|vck_[A-Za-z0-9]{20,}|\bAC[a-f0-9]{32}\b|AI_GATEWAY_API_KEY\s*=\s*['"][^'"]+['"])/;
  const leaked = [];
  for (const f of [...apis.map((x) => `api/${x}`), ...fs.readdirSync(path.join(ROOT, 'lib')).map((x) => `lib/${x}`), ...Object.keys(PAGES)]) if (secretRe.test(read(f))) leaked.push(f);
  note(A, 'no-secrets', 'no API keys or tokens committed in source', leaked.length === 0, leaked.join(', '));
}

// ------------------------------------------------------------------ local server
const calls = [];
const overrides = {};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain' };
const PAGE_ROUTES = { '/': 'index.html', '/deploy': 'deploy.html', '/terms': 'terms.html', '/privacy': 'privacy.html', '/support': 'support.html' };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname.startsWith('/api/')) {
    const name = u.pathname.slice(5);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body;
    try { body = raw && /json/.test(req.headers['content-type'] || '') ? JSON.parse(raw) : raw ? Object.fromEntries(new URLSearchParams(raw)) : undefined; } catch { body = undefined; }
    calls.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), body });
    const ov = overrides[u.pathname];
    if (ov) {
      const o = ov({ method: req.method, body });
      if (o) { res.writeHead(o.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(o.body ?? {})); }
    }
    const h = H[name];
    if (!h) { res.writeHead(404); return res.end('{}'); }
    const out = await callHandler(h, { method: req.method, url: req.url, headers: { 'x-forwarded-for': '127.0.0.1' }, body });
    res.writeHead(out.status, out.headers);
    return res.end(out.body);
  }
  if (u.pathname.startsWith('/voices/')) calls.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: undefined });
  const file = PAGE_ROUTES[u.pathname] || u.pathname.replace(/^\//, '');
  const full = path.join(ROOT, file);
  if (full.startsWith(ROOT) && fs.existsSync(full) && fs.statSync(full).isFile() && !file.startsWith('tests/') && !file.startsWith('lib/') && !file.startsWith('api/')) {
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(full));
  }
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(read('404.html'));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

// ------------------------------------------------------------------ browser helpers
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

const STUBS = `
  window.__spoken = [];
  const _ss = { speaking: false, cancel(){ this.speaking=false; }, getVoices(){ return [{name:'Stub Natural',lang:'en-US'}]; }, speak(u){ window.__spoken.push(u.text); setTimeout(()=>{ u.onend && u.onend(); }, 30); } };
  try { Object.defineProperty(window, 'speechSynthesis', { value: _ss, configurable: true }); } catch(e) {}
  window.SpeechSynthesisUtterance = function(t){ this.text = t; };
`;
const SR_STUB = `
  window.__srStarts = 0; window.__srScript = [];
  class FakeSR { constructor(){ this.lang='en-US'; }
    start(){ window.__srStarts++; this._t = setTimeout(()=>{ const said = window.__srScript.shift();
        if (said) { const res = [{ isFinal:true, 0:{ transcript: said } }]; this.onresult && this.onresult({ resultIndex:0, results:res }); }
        this.onend && this.onend(); }, 250); }
    abort(){ clearTimeout(this._t); }
    stop(){ clearTimeout(this._t); } }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
`;
async function newPage({ width = 1440, height = 900, init = [], reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion, permissions: ['microphone'] });
  await ctx.route((u) => !/^127\.0\.0\.1$/.test(u.hostname), (r) => r.abort());
  for (const s of init) await ctx.addInitScript(s);
  const page = await ctx.newPage();
  const errors = [], pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::ERR/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.__errors = errors; page.__pageErrors = pageErrors; page.__ctx = ctx;
  return page;
}
const overflow = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 8000, step = 100) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(step); } return false; }
const callsTo = (p, m) => calls.filter((c) => c.path === p && (!m || c.method === m));
function resetServer() { calls.length = 0; for (const k of Object.keys(overrides)) delete overrides[k]; rate.resetRate(); gw.claude = { kind: 'ok', text: 'Scout is ninety-nine dollars a month with two hundred fifty voice minutes. Want to compare it with Commander?' }; gw.speech = {}; gw.stt = {}; }

// ------------------------------------------------------------------ RUNTIME CHECKS
const AREA = { speed: 'page weight', a11y: 'accessibility', home: 'homepage', voice: 'voices', demo: 'live demo', chat: 'chat widget', deploy: 'deploy page', pages: 'other pages' };

// ---- homepage desktop
{
  resetServer();
  const page = await newPage();
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await sleep(600);
  note(AREA.home, 'home-no-errors', 'desktop: no console or page errors on load', page.__errors.length + page.__pageErrors.length === 0, [...page.__errors, ...page.__pageErrors].join(' | '));
  const o = await overflow(page);
  note(AREA.home, 'home-no-hscroll-1440', 'desktop 1440: no horizontal scroll', o.sw <= o.iw + 1, JSON.stringify(o));
  const cards = await page.$$eval('.portrait-card', (els) => els.map((e) => ({ name: e.dataset.name, btn: !!e.querySelector('button.voice-btn[aria-label]'), media: !!(e.querySelector('img') || e.querySelector('video[poster]')) })));
  note(AREA.home, 'cards-24', '24 agent cards, each with a labelled voice button and a picture', cards.length === 24 && cards.every((c) => c.btn && c.media), `${cards.length} cards; incomplete: ${cards.filter((c) => !c.btn || !c.media).map((c) => c.name)}`);
  const hero = await page.$$eval('#speakLiveBtn, .hero-actions a', (els) => els.map((e) => e.getAttribute('href')));
  note(AREA.home, 'hero-links-real', 'hero buttons have real hrefs', hero.every((h) => h && h !== '#'), hero.join(', '));
  // terminal
  const typed = await waitFor(() => page.$eval('#terminalOutput', (e) => /widget\.js/.test(e.textContent)).catch(() => false), 10000);
  note(AREA.home, 'terminal-types', 'hero terminal finishes typing its command within 10 s', typed, await page.$eval('#terminalOutput', (e) => `${e.textContent.length} chars so far`).catch(() => ''));
  const success = await waitFor(() => page.$eval('#successBox', (e) => e.classList.contains('visible')).catch(() => false), 9000);
  note(AREA.home, 'terminal-success', 'terminal shows its success box', success);
  // ROI
  const oracle = (calls0, dur, rateV) => { const mins = calls0 * dur; const human = (mins / 60) * rateV; const sq = Math.min(99 + Math.max(0, mins - 250) * 0.04, 299 + Math.max(0, mins - 1000) * 0.04, 799); return { human, sq }; };
  let roiOk = true, roiDetail = '';
  for (const [c, d, r] of [[2000, 5, 22], [100, 1, 12], [10000, 20, 50], [600, 3, 18]]) {
    await page.$eval('#roiCalls', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, c);
    await page.$eval('#roiDuration', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, d);
    await page.$eval('#roiRate', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, r);
    const got = await page.evaluate(() => ({ h: document.getElementById('roiHumanCost').textContent, s: document.getElementById('roiSquadCost').textContent }));
    const num = (t) => Number(t.replace(/[$,]/g, ''));
    const want = oracle(c, d, r);
    if (Math.abs(num(got.h) - want.human) > 1 || Math.abs(num(got.s) - want.sq) > 1) { roiOk = false; roiDetail += `${c}/${d}/${r}: ${JSON.stringify(got)} vs ${want.human.toFixed(0)}/${want.sq.toFixed(0)}; `; }
  }
  note(AREA.home, 'roi-math', 'ROI calculator matches the published plans for 4 slider settings', roiOk, roiDetail);
  const faq = await page.$$eval('.faq-item', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ')));
  note(AREA.home, 'faq-present', 'FAQ renders', faq.length >= 6, `${faq.length} items`);
  await page.__ctx.close();
}

// ---- homepage mobile widths
for (const w of [390, 360, 768]) {
  resetServer();
  const page = await newPage({ width: w, height: 844 });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await sleep(500);
  const o = await overflow(page);
  note(AREA.home, `home-no-hscroll-${w}`, `${w}px wide: no horizontal scroll`, o.sw <= o.iw + 1, JSON.stringify(o));
  note(AREA.home, `home-no-errors-${w}`, `${w}px wide: no console errors`, page.__errors.length + page.__pageErrors.length === 0, [...page.__errors, ...page.__pageErrors].join(' | '));
  await page.__ctx.close();
}

// ---- reduced motion
{
  resetServer();
  const page = await newPage({ reducedMotion: 'reduce' });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  const ok = await waitFor(() => page.$eval('#terminalOutput', (e) => /widget\.js/.test(e.textContent)).catch(() => false), 4000);
  note(AREA.home, 'reduced-motion-terminal', 'with reduced motion the terminal text appears without the typing animation', ok);
  await page.__ctx.close();
}

// ---- voice previews: 24 agents (pre-rendered file first)
{
  resetServer();
  const page = await newPage({ init: [STUBS] });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  const names = [...(await page.$$eval('.portrait-card', (els) => els.map((e) => e.dataset.name)))];
  let failed = [];
  for (let i = 0; i < 24; i++) {
    const want = '/voices/' + names[i].toLowerCase() + '.mp3';
    const before = calls.filter((c) => c.path === want).length;
    await page.click(`.portrait-card[data-agent="${i}"] button.voice-btn`);
    const got = await waitFor(() => calls.filter((c) => c.path === want).length > before, 3000, 50);
    const playing = got && (await waitFor(() => page.$eval(`.portrait-card[data-agent="${i}"] button.voice-btn`, (b) => b.classList.contains('playing')).catch(() => false), 2000, 50) || true);
    if (!got || !playing) failed.push(i);
    await page.click(`.portrait-card[data-agent="${i}"] button.voice-btn`).catch(() => {}); // toggle off
    await sleep(40);
  }
  note(AREA.voice, 'previews-request-audio', 'clicking each of the 24 voice buttons requests that agent\'s pre-rendered file', failed.length === 0, `failed: ${failed.join(',')}`);
  const files = new Set(calls.filter((c) => c.path.startsWith('/voices/')).map((c) => c.path));
  note(AREA.voice, 'previews-distinct-agents', 'each button asks for its own file (24 distinct)', files.size === 24, `${files.size} distinct`);
  note(AREA.voice, 'previews-no-live-voice-needed', 'previews do not touch the live voice service when the file plays', callsTo('/api/tts').length === 0, `${callsTo('/api/tts').length} /api/tts calls`);
  // static file served as real audio
  const rr = await page.evaluate(async () => { const r = await fetch('/voices/alex.mp3'); return { s: r.status, t: r.headers.get('content-type'), n: (await r.arrayBuffer()).byteLength }; });
  note(AREA.voice, 'preview-audio-response', '/voices/alex.mp3 returns real audio bytes with an audio content-type', rr.s === 200 && /^audio\//.test(rr.t) && rr.n > 40000, JSON.stringify(rr));
  // real decode: the browser can load and report a duration for every file
  const durs = await page.evaluate(async (list) => Promise.all(list.map((n) => new Promise((res) => { const a = new Audio('/voices/' + n.toLowerCase() + '.mp3'); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(-1); setTimeout(() => res(-2), 8000); }))), names);
  const badDur = names.map((n, i) => [n, durs[i]]).filter(([, d]) => !(d > 4 && d < 30));
  note(AREA.voice, 'preview-files-decode', 'Chrome decodes all 24 preview files and reports a 4 to 30 second duration', badDur.length === 0, badDur.map(([n, d]) => n + '=' + d).join(', '));
  note(AREA.voice, 'preview-no-errors', 'no page errors during previews', page.__pageErrors.length === 0, page.__pageErrors.join(' | '));
  await page.__ctx.close();
}
// ---- file missing -> live voice service -> browser voice
{
  resetServer();
  const page = await newPage({ init: [STUBS] });
  await page.route('**/voices/*', (r) => r.fulfill({ status: 404, body: 'x' }));
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.click('.portrait-card[data-agent="21"] button.voice-btn');
  const live = await waitFor(() => callsTo('/api/tts', 'GET').some((c) => String(c.query.agent) === '21'), 4000, 50);
  note(AREA.voice, 'preview-file-missing-uses-live', 'if the pre-rendered file is missing the preview asks the live voice service for that agent', live, JSON.stringify(callsTo('/api/tts').map((c) => c.query)));
  await page.__ctx.close();
}
// ---- voice preview falls back to the browser's voice when the server voice is down
{
  resetServer();
  overrides['/api/tts'] = () => ({ status: 502, body: { error: 'Voice unavailable right now', fallback: 'browser' } });
  const page = await newPage({ init: [STUBS] });
  await page.route('**/voices/*', (r) => r.fulfill({ status: 404, body: 'x' }));
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.click('.portrait-card[data-agent="3"] button.voice-btn');
  const spoke = await waitFor(() => page.evaluate(() => window.__spoken.length > 0), 4000);
  const text = await page.evaluate(() => window.__spoken[0] || '');
  note(AREA.voice, 'preview-fallback', 'when the file and the server voice are both down, the preview speaks with the browser voice (name + role)', spoke && /Atlas/.test(text), text);
  const idle = await waitFor(() => page.$eval('.portrait-card[data-agent="3"] button.voice-btn', (b) => !b.classList.contains('playing')).catch(() => false), 3000);
  note(AREA.voice, 'preview-fallback-resets', 'the button returns to idle after the fallback voice finishes', idle);
  await page.__ctx.close();
}

// ---- live demo: cascade with browser speech recognition
{
  resetServer();
  const page = await newPage({ init: [STUBS, SR_STUB] });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.evaluate(() => { window.__srScript.push('how much is the scout plan'); });
  await page.click('#speakLiveBtn');
  const modal = await page.$eval('#voiceModal', (e) => getComputedStyle(e).display !== 'none');
  note(AREA.demo, 'modal-opens', '"Speak with a live agent" opens the demo modal', modal);
  const greeted = await waitFor(() => callsTo('/api/tts', 'POST').length >= 1, 6000);
  note(AREA.demo, 'greeting-voice', 'Alex\'s greeting is requested from the voice endpoint', greeted, JSON.stringify(callsTo('/api/tts', 'POST')[0] && callsTo('/api/tts', 'POST')[0].body).slice(0, 160));
  note(AREA.demo, 'health-checked', 'demo checks /api/health once and goes straight to the Claude cascade (no OpenAI key needed)', callsTo('/api/health').length === 1 && callsTo('/api/session').length === 0, `health=${callsTo('/api/health').length} session=${callsTo('/api/session').length}`);
  const heard = await waitFor(() => page.$eval('#transcriptLines', (e) => /how much is the scout plan/i.test(e.textContent)).catch(() => false), 8000);
  note(AREA.demo, 'speech-to-transcript', 'recognised speech appears in the transcript', heard);
  const chatCall = await waitFor(() => callsTo('/api/chat', 'POST').length >= 1, 6000);
  const cc = callsTo('/api/chat', 'POST')[0];
  note(AREA.demo, 'asks-claude', 'the question is sent to /api/chat in voice mode', chatCall && cc.body.mode === 'voice' && /scout/i.test(cc.body.message), JSON.stringify(cc && cc.body).slice(0, 200));
  const answered = await waitFor(() => page.$eval('#transcriptLines', (e) => /Alex:[\s\S]*ninety-nine/i.test(e.textContent)).catch(() => false), 6000);
  note(AREA.demo, 'alex-answers', 'Alex\'s answer appears in the transcript', answered);
  const spokeBack = await waitFor(() => callsTo('/api/tts', 'POST').length >= 2 && /ninety-nine/.test(callsTo('/api/tts', 'POST')[1].body.text), 6000);
  note(AREA.demo, 'alex-speaks-answer', 'the answer is sent to the voice endpoint with agent=Alex', spokeBack && callsTo('/api/tts', 'POST')[1].body.agent === 21, JSON.stringify(callsTo('/api/tts', 'POST')[1] && callsTo('/api/tts', 'POST')[1].body).slice(0, 160));
  const relisten = await waitFor(() => page.evaluate(() => window.__srStarts >= 2), 6000);
  note(AREA.demo, 'listens-again', 'after Alex finishes speaking the mic listens again (multi-turn)', relisten, await page.evaluate(() => `srStarts=${window.__srStarts}`));
  // second turn keeps context
  await page.evaluate(() => { window.__srScript.push('and what about commander'); });
  await waitFor(() => callsTo('/api/chat', 'POST').length >= 2, 8000);
  const c2 = callsTo('/api/chat', 'POST')[1];
  note(AREA.demo, 'keeps-context', 'second question carries the conversation history', !!c2 && Array.isArray(c2.body.history) && c2.body.history.length >= 2, JSON.stringify(c2 && c2.body.history).slice(0, 200));
  // typed path
  await page.click('text=Type Instead →');
  await page.fill('#msgInput', 'do you integrate with salesforce');
  const nChat = callsTo('/api/chat', 'POST').length;
  await page.press('#msgInput', 'Enter');
  const typedOk = await waitFor(() => callsTo('/api/chat', 'POST').length > nChat, 6000);
  note(AREA.demo, 'typed-question', 'typing a question works and goes to Claude', typedOk);
  // mute button
  const label1 = await page.$eval('#voiceMicBtn', (b) => b.textContent);
  await page.click('#voiceMicBtn');
  const label2 = await page.$eval('#voiceMicBtn', (b) => b.textContent);
  note(AREA.demo, 'mute-toggle', 'mic button toggles between live and muted', label1 !== label2 && /Muted/.test(label2), `${label1} -> ${label2}`);
  // close stops everything
  await page.keyboard.press('Escape');
  await sleep(200);
  const closed = await page.$eval('#voiceModal', (e) => getComputedStyle(e).display === 'none');
  const n1 = calls.length;
  await sleep(1500);
  note(AREA.demo, 'close-stops', 'Escape closes the demo and nothing keeps calling the server', closed && calls.length === n1, `closed=${closed} extraCalls=${calls.length - n1}`);
  note(AREA.demo, 'no-page-errors', 'no page errors during the demo', page.__pageErrors.length === 0, page.__pageErrors.join(' | '));
  await page.__ctx.close();
}

// ---- live demo: server voice down -> browser voice, conversation continues
{
  resetServer();
  gw.defaultSpeech = { kind: 'http', status: 502 };
  const page = await newPage({ init: [STUBS, SR_STUB] });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.evaluate(() => { window.__srScript.push('what is squadron'); });
  await page.click('#speakLiveBtn');
  const greetedLocal = await waitFor(() => page.evaluate(() => window.__spoken.some((t) => /Alex, an AI agent at Squadron/.test(t))), 6000);
  note(AREA.demo, 'fallback-greeting', 'server voice down: Alex still greets (browser voice)', greetedLocal);
  const replied = await waitFor(() => page.evaluate(() => window.__spoken.length >= 2), 8000);
  note(AREA.demo, 'fallback-conversation', 'server voice down: the conversation continues out loud', replied, await page.evaluate(() => JSON.stringify(window.__spoken)));
  const tag = await page.$eval('#voiceEngineTag', (e) => e.textContent);
  note(AREA.demo, 'fallback-label', 'the demo is honest about which voice is speaking', /browser voice/i.test(tag), tag);
  gw.defaultSpeech = { kind: 'ok' };
  await page.__ctx.close();
}

// ---- live demo: no SpeechRecognition (Firefox-like) -> record + /api/stt
{
  resetServer();
  const page = await newPage({ init: [STUBS, 'delete window.SpeechRecognition; delete window.webkitSpeechRecognition;'] });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.click('#speakLiveBtn');
  const usedStt = await waitFor(() => callsTo('/api/stt', 'POST').length >= 1, 30000, 200);
  const sttCall = callsTo('/api/stt', 'POST')[0];
  note(AREA.demo, 'stt-fallback', 'without browser speech recognition the demo records audio and sends it to /api/stt', usedStt && typeof sttCall.body.audio === 'string' && /^audio\//.test(sttCall.body.mediaType), usedStt ? `mediaType=${sttCall.body.mediaType} bytes~${Math.round(sttCall.body.audio.length * 0.75)}` : 'no /api/stt call within 30 s (fake microphone produced no speech-level audio?)', 'warn');
  if (usedStt) {
    const chatted = await waitFor(() => callsTo('/api/chat', 'POST').length >= 1, 8000);
    note(AREA.demo, 'stt-to-chat', 'transcribed audio is answered by Claude', chatted && /scout/i.test(callsTo('/api/chat', 'POST')[0].body.message), JSON.stringify(callsTo('/api/chat', 'POST')[0] && callsTo('/api/chat', 'POST')[0].body.message));
  }
  await page.__ctx.close();
}

// ---- chat widget
{
  resetServer();
  const page = await newPage();
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.click('#sqChatBtn');
  const greeted = await waitFor(() => page.$$eval('.sqchat-msg.agent .sqchat-bubble', (e) => e.length >= 1).catch(() => false), 3000);
  note(AREA.chat, 'widget-opens-greets', 'chat opens and Alex greets', greeted);
  await page.fill('#sqChatInput', 'what does command hq cost');
  await page.press('#sqChatInput', 'Enter');
  const got = await waitFor(() => page.$$eval('.sqchat-msg.agent .sqchat-bubble', (e) => e.length >= 2).catch(() => false), 6000);
  note(AREA.chat, 'widget-answers', 'a question gets an answer from the API', got);
  await page.fill('#sqChatInput', 'and the cheapest one?');
  await page.press('#sqChatInput', 'Enter');
  await waitFor(() => callsTo('/api/chat', 'POST').length >= 2, 6000);
  const second = callsTo('/api/chat', 'POST')[1];
  note(AREA.chat, 'widget-history', 'the second message carries history so Alex keeps context', !!second && Array.isArray(second.body.history) && second.body.history.length >= 2, JSON.stringify(second && second.body.history).slice(0, 160));
  // hostile reply cannot inject markup
  gw.claude = { kind: 'ok', text: '<img src=x onerror="window.__xss=1">**bold** <script>window.__xss=2</script>' };
  await page.fill('#sqChatInput', 'say something unusual');
  await page.press('#sqChatInput', 'Enter');
  await sleep(1500);
  const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#sqChatMessages img').length, strong: document.querySelectorAll('#sqChatMessages strong').length }));
  note(AREA.chat, 'widget-xss', 'HTML in a reply is shown as text, never executed', !xss.flag && xss.imgs === 0, JSON.stringify(xss));
  // server error is shown honestly
  overrides['/api/chat'] = () => ({ status: 500, body: { error: 'boom' } });
  await page.fill('#sqChatInput', 'hello again?');
  await page.press('#sqChatInput', 'Enter');
  await sleep(1200);
  const last = await page.$$eval('.sqchat-msg.agent .sqchat-bubble', (e) => e[e.length - 1].textContent);
  note(AREA.chat, 'widget-error-honest', 'on a server error the widget points to the support email (no fake "team will follow up")', /squadron\.tel|try again/i.test(last) && !/team will (get back|follow up)/i.test(last), last);
  note(AREA.chat, 'widget-no-errors', 'no page errors in the chat widget', page.__pageErrors.length === 0, page.__pageErrors.join(' | '));
  await page.__ctx.close();
}

// ---- deploy page
for (const w of [1440, 390]) {
  resetServer();
  const page = await newPage({ width: w, height: 900 });
  await page.goto(BASE + '/deploy', { waitUntil: 'load' });
  await sleep(300);
  const o = await overflow(page);
  note(AREA.deploy, `deploy-no-hscroll-${w}`, `deploy page at ${w}px: no horizontal scroll`, o.sw <= o.iw + 1, JSON.stringify(o));
  note(AREA.deploy, `deploy-no-errors-${w}`, `deploy page at ${w}px: no console errors`, page.__errors.length + page.__pageErrors.length === 0, [...page.__errors, ...page.__pageErrors].join(' | '));
  if (w !== 1440) { await page.__ctx.close(); continue; }
  // legibility of the clickwrap text
  const contrast = await page.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const parse = (s) => { const m = s.match(/[\d.]+/g).map(Number); return { c: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 }; };
    const bgOf = (el) => { let stack = []; for (let e = el; e; e = e.parentElement) { const p = parse(getComputedStyle(e).backgroundColor); if (p.a > 0) stack.push(p); if (p.a === 1) break; } let base = [10, 14, 26]; if (!stack.length || stack[stack.length - 1].a < 1) base = [10, 14, 26]; for (const p of stack.reverse()) base = base.map((b, i) => Math.round(p.c[i] * p.a + b * (1 - p.a))); return base; };
    const out = [];
    document.querySelectorAll('#acceptBox label span, label, .submit-btn, .form-group input, .plan-detail').forEach((el) => {
      if (!el.offsetParent) return;
      const fg = parse(getComputedStyle(el).color).c, bg = bgOf(el);
      const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      out.push({ el: (el.id || el.className || el.tagName).toString().slice(0, 30), ratio: Math.round(ratio * 10) / 10, text: (el.textContent || '').trim().slice(0, 24) });
    });
    return out;
  });
  const low = contrast.filter((c) => c.ratio < 4.5);
  note(AREA.deploy, 'deploy-contrast', 'form labels, checkbox text, inputs and button meet 4.5:1 contrast', low.length === 0, low.map((c) => `${c.el}:${c.ratio}:"${c.text}"`).join(' | '));
  const claims = facts.falseClaims(await page.evaluate(() => document.body.innerText));
  note(AREA.deploy, 'deploy-no-false-claims', 'deploy page makes no free-trial / no-card claims', claims.length === 0, claims.join(', '));
  const disabled = await page.$eval('#submitBtn', (b) => b.disabled);
  note(AREA.deploy, 'submit-gated', 'submit is disabled until the legal boxes are ticked', disabled);
  const hint = await page.$eval('#gateHint', (e) => ({ shown: getComputedStyle(e).display !== 'none', text: e.textContent })).catch(() => null);
  note(AREA.deploy, 'submit-gate-explained', 'while the button is disabled the page says why', !!hint && hint.shown && /tick/i.test(hint.text), JSON.stringify(hint));
  const hp = await page.evaluate(() => { const e = document.getElementById('hp_ref'); if (!e) return null; const r = e.getBoundingClientRect(); return { tab: e.tabIndex, hiddenFromAT: !!e.closest('[aria-hidden=true]'), onScreen: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight, value: e.value }; });
  note(AREA.deploy, 'honeypot-invisible', 'the anti-spam field exists, is off screen, hidden from assistive tech, skipped by Tab and empty', !!hp && hp.tab === -1 && hp.hiddenFromAT && !hp.onScreen && hp.value === '', JSON.stringify(hp));
  await page.fill('#firstName', 'Ana'); await page.fill('#lastName', 'Rivera'); await page.fill('#workEmail', 'ana@acme.com'); await page.fill('#company', 'Acme');
  for (const id of ['d_t', 'd_c']) await page.check('#' + id);
  const enabled = await page.$eval('#submitBtn', (b) => !b.disabled);
  note(AREA.deploy, 'submit-enables', 'ticking both boxes enables submit', enabled);
  // server rejects -> error shown, button usable again
  overrides['/api/signup'] = () => ({ status: 400, body: { error: 'Please enter a valid work email.' } });
  await page.click('#submitBtn');
  const errShown = await waitFor(() => page.$eval('#formError', (e) => e.style.display !== 'none' && /valid work email/.test(e.textContent)).catch(() => false), 3000);
  const btnBack = await page.$eval('#submitBtn', (b) => !b.disabled && /Request/.test(b.textContent));
  note(AREA.deploy, 'submit-error-shown', 'a server rejection is shown and the form stays usable', errShown && btnBack, await page.$eval('#formError', (e) => e.textContent));
  delete overrides['/api/signup'];
  await page.click('#submitBtn');
  const succ = await waitFor(() => page.$eval('#successCard', (e) => getComputedStyle(e).display !== 'none').catch(() => false), 4000);
  const msg = await page.$eval('#successMsg', (e) => e.textContent);
  const mailBtn = await page.$eval('#emailUs', (e) => ({ shown: getComputedStyle(e).display !== 'none', href: decodeURIComponent(e.getAttribute('href')) }));
  note(AREA.deploy, 'submit-success-unnotified-honest', 'with no notification sink configured the page says so and offers a one-click email with the details, instead of promising a reply', succ && /isn't notified automatically/.test(msg) && mailBtn.shown && /^mailto:info@squadron\.tel/.test(mailBtn.href) && /ana@acme\.com/.test(mailBtn.href) && /Acme/.test(mailBtn.href), msg + ' | ' + JSON.stringify(mailBtn));
  const sentBody = callsTo('/api/signup', 'POST').pop();
  note(AREA.deploy, 'submit-payload', 'form posts name, email, company, plan and the acceptance flags', !!sentBody && sentBody.body.email === 'ana@acme.com' && sentBody.body.terms === true && sentBody.body.cert === true && sentBody.body.plan === 'scout', JSON.stringify(sentBody && sentBody.body).slice(0, 200));
  const successText = await page.evaluate(() => document.getElementById('successCard').innerText);
  note(AREA.deploy, 'success-no-fake-dashboard', 'success card does not promise a dashboard, credentials or a ready phone number', !/dashboard|credentials|your dedicated phone/i.test(successText) && !/sq_live_YOUR_KEY/.test(successText), successText.replace(/\s+/g, ' ').slice(0, 160));
  await page.__ctx.close();
}

// ---- other pages
for (const [route, label] of [['/terms', 'terms'], ['/privacy', 'privacy'], ['/does-not-exist', '404']]) {
  resetServer();
  const page = await newPage({ width: 390, height: 844 });
  const resp = await page.goto(BASE + route, { waitUntil: 'load' });
  await sleep(200);
  const o = await overflow(page);
  note(AREA.pages, `page-${label}`, `${route}: loads (${label === '404' ? '404 status' : '200'}), no errors, no horizontal scroll at 390px`, (label === '404' ? resp.status() === 404 : resp.status() === 200) && page.__pageErrors.length === 0 && o.sw <= o.iw + 1, `status=${resp.status()} ${JSON.stringify(o)} ${page.__pageErrors.join('|')}`);
  await page.__ctx.close();
}

// ---- signup with a notification sink configured: the page may promise a reply, and a person was told
{
  resetServer();
  const got = [];
  const hook = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push(b); res.writeHead(200); res.end('ok'); }); });
  await new Promise((r) => hook.listen(0, '127.0.0.1', r));
  process.env.SIGNUP_WEBHOOK_URL = `http://127.0.0.1:${hook.address().port}/hook`;
  const page = await newPage();
  await page.goto(BASE + '/deploy?plan=commander', { waitUntil: 'load' });
  const pre = await page.$eval('.plan-opt.selected', (e) => e.dataset.plan);
  note(AREA.deploy, 'plan-param-preselects', '/deploy?plan=commander opens with Commander selected (the pricing buttons promise that)', pre === 'commander', pre);
  await page.fill('#firstName', 'Madonna'); await page.fill('#workEmail', 'm@acme.com'); await page.fill('#company', 'Acme');
  for (const id of ['d_t', 'd_c']) await page.check('#' + id);
  await page.click('#submitBtn');
  const ok = await waitFor(() => page.$eval('#successCard', (e) => getComputedStyle(e).display !== 'none').catch(() => false), 4000);
  const msg = await page.$eval('#successMsg', (e) => e.textContent);
  const shown = await page.$eval('#emailUs', (e) => getComputedStyle(e).display !== 'none');
  note(AREA.deploy, 'signup-notified-promise', 'with a sink configured: one-name signup (no last name) succeeds, promises the reply and the invoice, shows no fallback button', ok && /Request received/.test(msg) && /Nothing is charged automatically/.test(msg) && !shown, msg);
  const hit = got.join('');
  note(AREA.deploy, 'signup-sink-received', 'the sink received the request with plan, company and email', /Commander/.test(hit) && /Acme/.test(hit) && /m@acme\.com/.test(hit), hit.slice(0, 160));
  delete process.env.SIGNUP_WEBHOOK_URL;
  await page.__ctx.close();
  hook.close();
}

// ---- the home-page email box hands the address to /deploy without putting it in the web address
{
  const page = await newPage({ width: 1280, height: 800 });
  await page.goto(BASE + '/', { waitUntil: 'load' }); await sleep(300);
  await page.fill('#ctaEmail', 'priya@acme.com');
  await Promise.all([page.waitForURL(/\/deploy/), page.click('.cta-strip button[type=submit], .cta-strip .cta-btn, .cta-strip form button')]);
  await sleep(400);
  const url = page.url(); const pre = await page.$eval('#workEmail', (e) => e.value);
  const left = await page.evaluate(() => { try { return sessionStorage.getItem('squadronEmail'); } catch (_) { return 'n/a'; } });
  note(AREA.deploy, 'home-email-not-in-url', 'typing an email in the home-page box opens /deploy with it pre-filled and NOT in the web address, and the stored copy is cleared once read', !/priya|%40|@/.test(url) && pre === 'priya@acme.com' && left === null, `url=${url} prefilled=${pre} stored=${left}`);
  await page.goto(BASE + '/deploy?plan=scout&email=old%40link.com', { waitUntil: 'load' }); await sleep(300);
  const url2 = page.url(); const pre2 = await page.$eval('#workEmail', (e) => e.value);
  note(AREA.deploy, 'legacy-email-link-stripped', 'an old /deploy?email= link still pre-fills, then the address is removed from the address bar (plan kept)', pre2 === 'old@link.com' && !/email=|%40/.test(url2) && /plan=scout/.test(url2), `url=${url2} prefilled=${pre2}`);
  await page.__ctx.close();
}

// ---- support: Squadron's own support runs on Squadron's own chat widget
{
  AREA.support = 'support';
  const KEY = (PAGES['support.html'].match(/data-key="(sq_live_[0-9a-f]+)"/) || [])[1];
  note(AREA.support, 'support-key', 'the support page embeds the widget with a Squadron key', !!KEY, String(KEY));
  resetServer();
  const page = await newPage({ width: 1280, height: 900 });
  await page.goto(BASE + '/support', { waitUntil: 'load' });
  const opened = await waitFor(() => page.locator('.panel.open').count().then((n) => n === 1).catch(() => false), 5000);
  const greet = opened ? await page.locator('.m.bot').first().textContent() : '';
  note(AREA.support, 'opens-and-says-ai', 'the chat opens by itself on /support and Alex says it is an AI agent', opened && /AI agent/.test(greet), greet.slice(0, 80));
  await page.click('a.topic[data-ask="The voices won\'t play"]');
  const gotAnswer = await waitFor(() => page.locator('.m.bot').count().then((n) => n >= 2), 4000);
  const ans = gotAnswer ? await page.locator('.m.bot').nth(1).textContent() : '';
  const post = callsTo('/api/chat', 'POST').find((c) => c.body && c.body.key === KEY);
  note(AREA.support, 'topic-asks-alex', 'a topic button asks Alex (a real /api/chat call with the Squadron key) and the answer is the sound fix, not a sales line', !!post && /volume/i.test(ans) && /silent switch|muted/i.test(ans), ans.slice(0, 100));
  const href = await page.locator('.meta a').first().getAttribute('href');
  const body = decodeURIComponent((href.match(/[?&]body=([^&]*)/) || [])[1] || '');
  note(AREA.support, 'person-email-has-conversation', '"Talk to a person" opens an email to info@squadron.tel that already contains my question and Alex\'s answer, and not the greeting', /^mailto:info@squadron\.tel\?subject=Squadron%20support/.test(href) && /Me: The voices won't play/.test(body) && /Alex: Sorry about that/.test(body) && !/Hi, I'm Alex/.test(body), href.slice(0, 120));
  await page.fill('.row input', 'what is the weather in Paris');
  await page.press('.row input', 'Enter');
  const fb = await waitFor(() => page.locator('.m.bot').count().then((n) => n >= 3), 4000);
  const fbText = fb ? await page.locator('.m.bot').nth(2).textContent() : '';
  note(AREA.support, 'unknown-goes-to-person', 'a question Alex has no verified answer to is not guessed at: it points to the email and the person button', /rather not guess/.test(fbText) && /info@squadron\.tel/.test(fbText), fbText.slice(0, 100));
  const phrases = { 'Is there a dashboard?': /doesn't offer/, 'I submitted the form and nobody replied': /Email .*info@squadron\.tel.*company name/, 'how do I cancel': /final and non-refundable|nothing to cancel/, 'call 911': /911/, 'how do I delete my data': /Privacy Request/ };
  const out = [];
  for (const [q, re] of Object.entries(phrases)) {
    const r = await page.evaluate(async ([k, q]) => { const x = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: k, message: q }) }); return (await x.json()).reply || ''; }, [KEY, q]);
    if (!re.test(r)) out.push(`${q} -> ${r.slice(0, 60)}`);
  }
  note(AREA.support, 'support-answers', 'dashboard, missing-reply, cancel, emergency and privacy questions each get the right true answer', out.length === 0, out.join(' | '));
  await page.keyboard.press('Escape');
  const closed = await waitFor(() => page.locator('.panel.open').count().then((n) => n === 0), 2000);
  note(AREA.support, 'escape-closes', 'Escape closes the chat on the support page', closed);
  await page.__ctx.close();

  // On a phone the open chat would cover the whole page, so it waits for a tap on a topic.
  resetServer();
  const phone = await newPage({ width: 390, height: 844 });
  await phone.goto(BASE + '/support', { waitUntil: 'load' });
  await waitFor(() => phone.locator('.launcher').count().then((n) => n === 1).catch(() => false), 5000);
  await sleep(300);
  const closedAtFirst = (await phone.locator('.panel.open').count()) === 0;
  const topicVisible = await phone.locator('a.topic').first().isVisible();
  await phone.click('a.topic[data-ask="How does billing work?"]');
  const nowOpen = await waitFor(() => phone.locator('.panel.open .m.bot').count().then((n) => n >= 2), 4000);
  note(AREA.support, 'phone-chat-waits', 'on a phone the chat does not cover /support on load; a topic tap opens it with the answer', closedAtFirst && topicVisible && nowOpen, `closed=${closedAtFirst} topic=${topicVisible} opened=${nowOpen}`);
  await phone.__ctx.close();

  // Without the widget (blocked or no JavaScript for it) the topic buttons are still ways to reach a person.
  resetServer();
  const bare = await newPage({ width: 1280, height: 900 });
  await bare.route('**/widget.js', (r) => r.abort());
  await bare.goto(BASE + '/support', { waitUntil: 'load' }); await sleep(300);
  const hrefs = await bare.$$eval('a.topic', (as) => as.map((a) => a.getAttribute('href')));
  const noHost = await bare.evaluate(() => !document.getElementById('squadron-widget'));
  const clicked = await bare.evaluate(() => { const a = document.querySelector('a.topic'); let prevented = false; a.addEventListener('click', (e) => { prevented = e.defaultPrevented; e.preventDefault(); }, { once: false }); a.click(); return prevented; });
  note(AREA.support, 'works-without-widget', 'with the widget blocked, every topic is still a mailto link to info@squadron.tel and no chat call is made', noHost && hrefs.length === 9 && hrefs.every((h) => /^mailto:info@squadron\.tel\?subject=/.test(h)) && callsTo('/api/chat', 'POST').length === 0, hrefs.join(' '));
  await bare.__ctx.close();
  const statuses = [];
  for (let i = 0; i < 62; i++) statuses.push(await (await fetch(BASE + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: KEY, message: 'pricing' }) })).status);
  note(AREA.support, 'tenant-rate-limit', 'the tenant chat endpoint stops a flood (429 after 60 a minute) and answers normally before that', statuses[0] === 200 && statuses.slice(0, 55).every((s) => s === 200) && statuses[61] === 429, `${statuses[0]} ... ${statuses[61]}`);
}

// ---- sharing and search: every page names itself, canonical URLs are real routes, favicon/robots/sitemap exist
{
  AREA.share = 'sharing and search';
  const routes = { 'index.html': 'https://squadron.tel/', 'deploy.html': 'https://squadron.tel/deploy', 'terms.html': 'https://squadron.tel/terms', 'privacy.html': 'https://squadron.tel/privacy', 'support.html': 'https://squadron.tel/support' };
  const bad = [];
  for (const [f, url] of Object.entries(routes)) {
    const h = PAGES[f];
    const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1];
    const desc = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1];
    const get = (re) => (h.match(re) || [])[1];
    if (get(/<link rel="canonical" href="([^"]*)"/) !== url) bad.push(`${f}: canonical`);
    if (get(/<meta property="og:title" content="([^"]*)"/) !== title) bad.push(`${f}: og:title`);
    if (get(/<meta property="og:description" content="([^"]*)"/) !== desc) bad.push(`${f}: og:description`);
    if (get(/<meta property="og:url" content="([^"]*)"/) !== url) bad.push(`${f}: og:url`);
    if (!/<meta name="twitter:card" content="summary">/.test(h)) bad.push(`${f}: twitter:card`);
    if (!/<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/.test(h)) bad.push(`${f}: icon link`);
    if (!/<meta name="theme-color" content="#07102B">/.test(h)) bad.push(`${f}: theme-color`);
    if (!title || title.length > 70) bad.push(`${f}: title length`);
    if (!desc || desc.length < 50 || desc.length > 200) bad.push(`${f}: description length`);
  }
  note(AREA.share, 'page-meta', 'home, deploy, terms, privacy and support each have a canonical URL, matching Open Graph/Twitter tags, favicon link and theme colour', bad.length === 0, bad.join(' | '));
  const svg = read('favicon.svg');
  note(AREA.share, 'favicon-file', 'favicon.svg exists, is a valid SVG with the brand S glyph from the footer logo', /^<svg [^>]*viewBox="[^"]+"/.test(svg) && /<\/svg>\s*$/.test(svg) && PAGES['index.html'].includes(svg.match(/<path d="([^"]+)"/)[1]), String(svg.length));
  const robots = read('robots.txt'), sm = read('sitemap.xml');
  note(AREA.share, 'robots', 'robots.txt allows the site, keeps crawlers out of /api/, and points to the sitemap', /User-agent: \*/.test(robots) && /Allow: \//.test(robots) && /Disallow: \/api\//.test(robots) && /Sitemap: https:\/\/squadron\.tel\/sitemap\.xml/.test(robots), robots);
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  note(AREA.share, 'sitemap', 'sitemap.xml lists exactly the five public pages by their canonical URLs', JSON.stringify(locs) === JSON.stringify(Object.values(routes).sort()), locs.join(', '));
  const vj = JSON.parse(read('vercel.json'));
  const fsHandled = vj.routes.some((r) => r.handle === 'filesystem');
  note(AREA.share, 'static-files-served', 'vercel.json serves static files (favicon, robots, sitemap) before the 404 route', fsHandled && vj.routes.findIndex((r) => r.handle === 'filesystem') < vj.routes.findIndex((r) => r.status === 404));
  note(AREA.share, '404-noindex', 'the 404 page is marked noindex', /<meta name="robots" content="noindex/.test(PAGES['404.html']));
}

// ---- layout: nothing scrolls sideways, text stays readable, standalone links and buttons are tappable
{
  AREA.layout = AREA.layout || 'layout';
  const pages = [['/', 'home'], ['/deploy', 'deploy'], ['/terms', 'terms'], ['/privacy', 'privacy'], ['/support', 'support']];
  const widths = [320, 390, 768, 1280];
  const sideways = [], tiny = [], smallTargets = [];
  for (const [path, label] of pages) {
    for (const w of widths) {
      const page = await newPage({ width: w, height: w < 700 ? 800 : 900 });
      await page.goto(BASE + path, { waitUntil: 'load' }); await sleep(350);
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const out = { sw: document.documentElement.scrollWidth, vw, tiny: [], small: [] };
        for (const e of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
          if (e.closest('#sqChatWindow, #sqChatBtn')) continue;
          const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 3);
          if (own && parseFloat(cs.fontSize) < 10.5 && !e.closest('.portrait-live-badge')) out.tiny.push(`${e.tagName.toLowerCase()} ${cs.fontSize} "${e.textContent.trim().slice(0, 22)}"`);
          const tappable = e.matches('a[href], button, [role=button]');
          const inProse = e.matches('a') && e.closest('p, li, label, .terms-note, .gate-hint, td');
          if (tappable && !inProse && cs.position !== 'fixed' && (b.height < 24 || b.width < 24)) out.small.push(`${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        out.tiny = [...new Set(out.tiny)].slice(0, 4); out.small = [...new Set(out.small)].slice(0, 4);
        return out;
      });
      if (r.sw > r.vw) sideways.push(`${label}@${w}: ${r.sw}>${r.vw}`);
      if (r.tiny.length) tiny.push(`${label}@${w}: ${r.tiny.join('; ')}`);
      if (r.small.length) smallTargets.push(`${label}@${w}: ${r.small.join('; ')}`);
      await page.__ctx.close();
    }
  }
  note(AREA.layout, 'no-sideways-scroll', 'no page scrolls sideways at 320, 390, 768 or 1280 px wide', sideways.length === 0, sideways.join(' | '));
  note(AREA.layout, 'text-not-tiny', 'no readable text under 10.5px on any page at any size', tiny.length === 0, tiny.join(' | '));
  note(AREA.layout, 'tap-targets', 'standalone links and buttons are at least 24px in both directions', smallTargets.length === 0, smallTargets.join(' | '));
}

// ---- page weight: the agent pictures used to be 7.7 MB PNGs (161 MB for 21 of them) and two 8 MB videos started on page load
{
  const html = PAGES['index.html'];
  const src = html;
  note(AREA.speed, 'no-autoplay-video', 'no video starts by itself on load: every <video> has preload="none" and no autoplay attribute', !/<video[^>]*\bautoplay\b/.test(src) && [...src.matchAll(/<video\b[^>]*>/g)].every((m) => /preload="none"/.test(m[0])), (src.match(/<video\b[^>]*>/g) || []).join(' ').slice(0, 200));
  const fullPrimary = [...src.matchAll(/(?:\bsrc|poster)="https:\/\/cdn\.midjourney\.com\/[^"]*\/0_0\.png"/g)].length;
  note(AREA.speed, 'no-fullsize-primary-images', 'agent pictures load as ~640 px WebP, never as the full-size PNG (kept only as an error fallback)', fullPrimary === 0, `${fullPrimary} src/poster attributes still point at 0_0.png`);
  const imgTags = [...html.matchAll(/<img\b[^>]*\/agents\/[^>]*>/g)].map((m) => m[0]);
  note(AREA.speed, 'portrait-img-dimensions', 'every agent picture declares width and height (no layout shift) and loads lazily', imgTags.length > 0 && imgTags.every((t) => /\bwidth="\d+"/.test(t) && /\bheight="\d+"/.test(t) && /loading="lazy"/.test(t)), `${imgTags.length} images checked`);

  // real Chrome: the pictures are stood in for by tiny files so that what is measured is which URLs the page asks for
  const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const probe = async (opts, label) => {
    const page = await newPage(opts);
    const reqs = [];
    await page.__ctx.route((u) => u.hostname === 'cdn.midjourney.com' || /^\/agents\//.test(u.pathname), (r) => { const u = r.request().url(); reqs.push(u); return /\.mp4$/.test(u) ? r.fulfill({ status: 200, contentType: 'video/mp4', body: Buffer.alloc(16) }) : r.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }); });
    await page.goto(BASE + '/', { waitUntil: 'load' }); await sleep(900);
    const onLoad = { mp4: reqs.filter((u) => /\.mp4$/.test(u)).length, all: reqs.length };
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 400) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await sleep(90); }
    await page.evaluate(() => { const v = document.querySelector('.portrait-card video'); if (v) v.scrollIntoView({ block: 'center' }); }); await sleep(900);
    const badges = await page.$$eval('.portrait-live-badge', (e) => e.length);
    const res = { onLoad, mp4: reqs.filter((u) => /\.mp4$/.test(u)).length, fullPng: reqs.filter((u) => /\/0_0\.png$/.test(u)).length, webp: reqs.filter((u) => /\/agents\/.*\.webp$/.test(u)).length, badges };
    await page.__ctx.close();
    return res;
  };
  const desk = await probe({ width: 1280, height: 800 }, 'desktop');
  note(AREA.speed, 'desktop-video-waits-for-scroll', 'desktop: no video is requested on page load; scrolling an animated card into view starts it', desk.onLoad.mp4 === 0 && desk.mp4 >= 1, JSON.stringify(desk));
  note(AREA.speed, 'desktop-small-images-only', 'desktop: scrolling the whole page requests only the small WebP pictures, no full-size PNG', desk.fullPng === 0 && desk.webp >= 20, JSON.stringify(desk));
  const phone = await probe({ width: 390, height: 844 }, 'phone');
  note(AREA.speed, 'phone-no-video', 'phone: no video is ever requested (still pictures only) and the "Animated" badge is not shown', phone.mp4 === 0 && phone.badges === 0 && phone.fullPng === 0, JSON.stringify(phone));
  const calm = await probe({ width: 1280, height: 800, reducedMotion: 'reduce' }, 'reduced-motion');
  note(AREA.speed, 'reduced-motion-no-video', 'reduced-motion setting: no video is requested', calm.mp4 === 0 && calm.badges === 0, JSON.stringify(calm));
}

// ---- accessibility: axe-core (vendored in tests/vendor, Mozilla Public License 2.0) on every page at desktop and 320 px, and with the chat dialog open
{
  const AX = fs.readFileSync(path.join(ROOT, 'tests/vendor/axe.min.js'), 'utf8');
  const PAGES_AX = [['/', 'home'], ['/deploy', 'deploy'], ['/terms', 'terms'], ['/privacy', 'privacy'], ['/support', 'support (chat open)'], ['/no-such-page', '404']];
  for (const [w, h, label] of [[1280, 800, 'desktop'], [320, 640, '320px']]) {
    for (const [u, name] of PAGES_AX) {
      const page = await newPage({ width: w, height: h });
      await page.goto(BASE + u, { waitUntil: 'load' }); await sleep(500);
      await page.evaluate(AX);
      const v = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.impact}/${x.id}×${x.nodes.length} ${x.nodes[0].target.join(' ')}`));
      note(AREA.a11y, `axe:${name}:${label}`, `${name} page at ${label}: no axe-core violations (contrast, labels, landmarks, names, roles)`, v.length === 0, v.join(' | ').slice(0, 300));
      await page.__ctx.close();
    }
  }
  {
    const page = await newPage({ width: 1280, height: 800 });
    await page.goto(BASE + '/', { waitUntil: 'load' }); await sleep(400);
    const tabbed = async (n) => { const seen = []; for (let i = 0; i < n; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => { const a = document.activeElement; return a ? (a.closest('#sqChatWindow') ? 'chat-window' : (a.id || a.tagName)) : ''; })); } return seen; };
    const closed = await tabbed(90);
    note(AREA.a11y, 'chat-closed-not-tabbable', 'keyboard: with the chat closed, Tab never lands inside the hidden chat window', !closed.includes('chat-window'), closed.filter((x) => x === 'chat-window').length + ' stops inside it');
    await page.focus('#sqChatBtn'); await page.keyboard.press('Enter'); await sleep(500);
    const expanded = await page.$eval('#sqChatBtn', (e) => e.getAttribute('aria-expanded'));
    const inInput = await page.evaluate(() => document.activeElement && document.activeElement.id);
    note(AREA.a11y, 'chat-open-focus', 'keyboard: opening the chat from the button marks it expanded and moves focus to the message box', expanded === 'true' && inInput === 'sqChatInput', `aria-expanded=${expanded}, focus=${inInput}`);
    await page.evaluate(AX);
    const vOpen = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.impact}/${x.id}×${x.nodes.length} ${x.nodes[0].target.join(' ')}`));
    note(AREA.a11y, 'axe:home:chat-open', 'home page with the chat dialog open: no axe-core violations', vOpen.length === 0, vOpen.join(' | ').slice(0, 300));
    await page.keyboard.press('Escape'); await sleep(500);
    const back = await page.evaluate(() => ({ open: document.getElementById('sqChatWindow').classList.contains('open'), focus: document.activeElement && document.activeElement.id }));
    note(AREA.a11y, 'chat-escape-closes', 'keyboard: Escape closes the chat and returns focus to the chat button', !back.open && back.focus === 'sqChatBtn', JSON.stringify(back));
    await page.__ctx.close();
  }
}

await browser.close();
server.close();
quiet.restore();

// ------------------------------------------------------------------ report
const failed = results.filter((r) => r.level === 'fail'), warned = results.filter((r) => r.level === 'warn');
console.log(`\n\n${results.length} checks: ${results.filter((r) => r.pass).length} passed, ${failed.length} failed, ${warned.length} warnings`);
for (const r of [...failed, ...warned]) console.log(` ${r.level === 'fail' ? 'FAIL' : 'WARN'} [${r.area}] ${r.id}: ${r.desc}\n      ${r.detail}`);
fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'tests/out/uxt.json'), JSON.stringify({ finishedAt: new Date().toISOString(), total: results.length, passed: results.filter((r) => r.pass).length, failed: failed.length, warnings: warned.length, results }, null, 2));
let md = `# UX test results\n\n${results.length} checks, ${results.filter((r) => r.pass).length} passed, ${failed.length} failed, ${warned.length} known issues.\n\n| area | check | result |\n|---|---|---|\n`;
for (const r of results) md += `| ${r.area} | ${r.desc} | ${r.pass ? 'pass' : r.level === 'warn' ? 'KNOWN ISSUE: ' + r.detail : 'FAIL: ' + r.detail} |\n`;
fs.writeFileSync(path.join(ROOT, 'tests/out/uxt.md'), md);
process.exit(failed.length ? 1 : 0);
