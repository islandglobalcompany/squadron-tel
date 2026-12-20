// tests/bugwidget.mjs — the headset launcher, Capture screen and bug form in a real Chrome.
//   npm i --no-save playwright-core ; node tests/bugwidget.mjs
// A fake Island page is served at https://island-test.example, the widget at https://squadron.test, and
// /api/* is answered by the real handlers in this repo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { callHandler, quietConsole } from './lib/harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'out');
fs.mkdirSync(OUT, { recursive: true });
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const chat = (await imp('api/chat.js')).default;
const bug = (await imp('api/bug.js')).default;
const { TENANTS } = await imp('api/_tenants.js');
const { resetRate } = await imp('lib/rate.js');
const KEY = Object.keys(TENANTS).find((k) => TENANTS[k].id === 'island');
const quiet = quietConsole();
delete process.env.BLOB_READ_WRITE_TOKEN;

const results = [];
const note = (id, desc, pass, detail = '') => { results.push({ id, desc, pass: !!pass, detail: String(detail).slice(0, 300) }); process.stdout.write(pass ? '.' : 'F'); };

const HOST = (extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Island test site</title></head><body style="margin:0;font:16px system-ui;background:#f4efe6"><h1 style="padding:40px">Island test site</h1><p style="padding:0 40px">Some page content that a screenshot should show.</p>${extra}<script src="https://squadron.test/widget.js" data-key="${KEY}" data-icon="headset" data-color="#1D6192" async></script></body></html>`;

const posted = [];
async function serve(ctx, { failBug = false } = {}) {
  await ctx.route('https://island-test.example/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HOST() }));
  await ctx.route('https://squadron.test/widget.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'widget.js')) }));
  await ctx.route('https://squadron.test/api/**', async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const h = u.pathname === '/api/bug' ? bug : chat;
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': 'https://island-test.example', 'access-control-allow-headers': 'Content-Type', 'access-control-allow-methods': 'GET,POST,OPTIONS' } });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined;
    if (u.pathname === '/api/bug') { posted.push(body); if (failBug) return r.abort(); }
    const o = await callHandler(h, { method: req.method(), url: u.pathname + u.search, headers: { origin: req.headers().origin || '' }, body });
    return r.fulfill({ status: o.status, headers: { ...o.headers, 'access-control-allow-origin': 'https://island-test.example' }, contentType: 'application/json', body: o.body });
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function newPage(opts = {}, viewport = { width: 1280, height: 800 }, ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport, ...ctxOpts });
  await serve(ctx, opts);
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto('https://island-test.example/cart?token=secret#frag');
  await page.waitForSelector('#squadron-widget', { state: 'attached', timeout: 8000 });
  return { ctx, page, consoleErrors };
}
const sh = (page, sel) => page.evaluate((s) => { const root = document.getElementById('squadron-widget').shadowRoot; return root.querySelector(s); }, sel);
const $ = (page, sel, fn, arg) => page.evaluate(([s, f, a]) => { const root = document.getElementById('squadron-widget').shadowRoot; const e = root.querySelector(s); return e ? new Function('e', 'a', 'return (' + f + ')')(e, a) : null; }, [sel, fn, arg]);
const click = (page, sel) => page.evaluate((s) => document.getElementById('squadron-widget').shadowRoot.querySelector(s).click(), sel);

// Stands in for the browser's screen-share prompt: streams a canvas that looks like the page.
const FAKE_SHARE = `
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 800;
    const x = c.getContext('2d'); x.fillStyle = '#f4efe6'; x.fillRect(0, 0, 1280, 800); x.fillStyle = '#111'; x.font = '40px sans-serif'; x.fillText('Island test site', 40, 100);
    for (let i = 0; i < 400; i++) { x.fillStyle = 'rgb(' + (i * 7 % 255) + ',' + (i * 13 % 255) + ',' + (i * 29 % 255) + ')'; x.fillRect((i * 37) % 1280, (i * 53) % 800, 40, 40); }
    window.__sharedWhileHidden = null;
    const s = c.captureStream(15);
    setInterval(() => { x.fillStyle = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'); x.fillRect(0, 0, 4, 4); }, 50);
    return s;
  };`;

// ---- 1. launcher look, place, accessibility
{
  const { ctx, page, consoleErrors } = await newPage();
  const box = await page.evaluate(() => { const b = document.getElementById('squadron-widget').shadowRoot.querySelector('.launcher'); const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { x: r.x, y: r.y, w: r.width, h: r.height, bg: cs.backgroundColor, bgi: cs.backgroundImage, radius: cs.borderTopLeftRadius, color: cs.color, op: cs.opacity, pos: cs.position, label: b.getAttribute('aria-label'), vw: innerWidth, vh: innerHeight }; });
  note('launcher-size', 'launcher is a compact chrome button with a Support label (34px tall)', box.h === 34 && box.w > 44 && box.w < 140, JSON.stringify(box));
  note('launcher-bottom-right', 'launcher sits bottom right', box.vw - (box.x + box.w) <= 24 && box.vh - (box.y + box.h) <= 24 && box.pos === 'fixed', JSON.stringify(box));
  note('launcher-colour', 'launcher is the Island account-menu blue bevel button, white text', /linear-gradient/.test(box.bgi) && box.color === 'rgb(255, 255, 255)', `${box.bgi} / ${box.color}`);
  note('launcher-square', 'launcher has square 90s corners and is fully opaque', box.radius === '0px' && Number(box.op) === 1, `${box.radius} / ${box.op}`);
  note('launcher-label', 'launcher has an accessible name', /support|bug/i.test(box.label || ''), box.label);
  const glyph = await $(page, '.launcher svg', 'e.querySelectorAll("rect").length + ":" + e.querySelectorAll("path").length');
  note('launcher-headset', 'launcher draws a headset (band, two ear cups, mic)', glyph === '3:2', glyph);
  await page.screenshot({ path: path.join(OUT, 'bugwidget-1-launcher.png'), clip: { x: 1280 - 160, y: 800 - 120, width: 160, height: 120 } });
  note('page-clean', 'no page errors from the widget', consoleErrors.length === 0, consoleErrors.join('|'));
  await ctx.close();
}

// ---- 2. chat panel with the bug tools
{
  const { ctx, page } = await newPage();
  await click(page, '.launcher');
  await page.waitForTimeout(300);
  const t = await page.evaluate(() => { const r = document.getElementById('squadron-widget').shadowRoot; return { tools: [...r.querySelectorAll('.tools .tool')].map((b) => b.textContent + ':' + (getComputedStyle(b).display !== 'none')), greeting: r.querySelector('.m.bot').textContent }; });
  note('tools-shown', 'Report a bug and Capture screen buttons are in the chat', t.tools.join() === 'Report a bug:true,Capture screen:true', t.tools.join());
  note('greeting-honest', 'greeting says it cannot answer questions about the site', /can't answer questions about this site/.test(t.greeting), t.greeting);
  await page.screenshot({ path: path.join(OUT, 'bugwidget-2-panel.png') });
  await ctx.close();
}

// ---- 3. capture screen -> preview -> send
{
  resetRate(); posted.length = 0;
  const { ctx, page } = await newPage();
  await page.evaluate(() => { setTimeout(() => { throw new Error('Checkout exploded'); }, 0); });
  await page.waitForTimeout(100);
  await page.evaluate(FAKE_SHARE);
  await click(page, '.launcher');
  await click(page, '.tools .tool:nth-child(2)'); // Capture screen
  await page.waitForFunction(() => document.getElementById('squadron-widget').shadowRoot.querySelector('.shot img'), null, { timeout: 8000 }).catch(() => {});
  const vis = await page.evaluate(() => document.getElementById('squadron-widget').style.visibility);
  const img = await $(page, '.shot img', '({src:e.src.slice(0,22), len:e.src.length, w:e.naturalWidth, h:e.naturalHeight, alt:e.alt})');
  note('capture-preview', 'Capture screen shows a JPEG preview in the form', img && img.src === 'data:image/jpeg;base64' && img.len > 2000 && img.w > 300, JSON.stringify(img));
  note('capture-size', 'screenshot is at most 1600 px wide and small enough to send', img && img.w <= 1600 && img.len <= 1400000, JSON.stringify(img));
  note('capture-restores', 'the chat is shown again after the capture', vis === '', `visibility=${vis}`);
  note('preview-alt', 'preview has alternative text', img && /Preview/.test(img.alt), img && img.alt);
  const form = await $(page, '.bug', 'getComputedStyle(e).display');
  note('form-opened', 'bug form is open after capturing', form === 'flex', form);
  await page.screenshot({ path: path.join(OUT, 'bugwidget-3-form.png') });
  // empty description is refused kindly
  await click(page, '.send[type=submit].send:not([disabled])').catch(() => {});
  await page.evaluate(() => document.getElementById('squadron-widget').shadowRoot.querySelector('.bug').requestSubmit());
  const empty = await $(page, '.bug .status', 'e.textContent');
  note('empty-refused', 'sending with no description asks for one and sends nothing', /what went wrong/i.test(empty || '') && posted.length === 0, empty);
  await page.evaluate(() => { const r = document.getElementById('squadron-widget').shadowRoot; const d = r.querySelector('#sq-bug-desc'); d.value = 'Pressing Pay does nothing.'; d.dispatchEvent(new Event('input')); r.querySelector('#sq-bug-mail').value = 'me@example.org'; });
  await page.evaluate(() => document.getElementById('squadron-widget').shadowRoot.querySelector('.bug').requestSubmit());
  await page.waitForFunction(() => /not saved|saved/.test(document.getElementById('squadron-widget').shadowRoot.querySelector('.bug .status').textContent), null, { timeout: 8000 }).catch(() => {});
  const p = posted[0] || {};
  note('sent-payload', 'report carries description, email, screenshot, UA and window size', p.description === 'Pressing Pay does nothing.' && p.email === 'me@example.org' && /^data:image\/jpeg/.test(p.screenshot || '') && /Chrome/.test(p.ua) && /^\d+x\d+/.test(p.viewport), JSON.stringify({ ...p, screenshot: (p.screenshot || '').slice(0, 20) }));
  note('page-stripped', 'page address has no query string or fragment', p.page === 'https://island-test.example/cart', p.page);
  note('errors-sent', 'recent page error is included', (p.errors || []).some((e) => /Checkout exploded/.test(e)), JSON.stringify(p.errors));
  const st = await $(page, '.bug .status', '({t:e.textContent, link:e.querySelector("a") && e.querySelector("a").href.slice(0,60)})');
  note('honest-unsaved', 'with no store the visitor is told it is not saved and offered an email', /not saved/.test(st.t) && /^mailto:info@island\.contact/.test(st.link || ''), JSON.stringify(st));
  await page.screenshot({ path: path.join(OUT, 'bugwidget-4-sent.png') });
  await ctx.close();
}

// ---- 4. no screen capture available (phones): attach an image instead
{
  resetRate(); posted.length = 0;
  const { ctx, page } = await newPage();
  await page.evaluate(() => { try { Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined, configurable: true }); } catch (e) { navigator.mediaDevices.getDisplayMedia = undefined; } });
  // widget is already built, so rebuild it with the capability missing
  await page.evaluate(() => { document.getElementById('squadron-widget').remove(); window.__squadronWidget = false; const s = document.createElement('script'); s.src = 'https://squadron.test/widget.js'; s.dataset.key = document.querySelector('script[data-key]').dataset.key; s.dataset.icon = 'headset'; document.body.appendChild(s); });
  await page.waitForSelector('#squadron-widget', { state: 'attached' });
  await click(page, '.launcher');
  const t = await page.evaluate(() => [...document.getElementById('squadron-widget').shadowRoot.querySelectorAll('.tools .tool')].map((b) => b.textContent + ':' + (getComputedStyle(b).display !== 'none')).join());
  note('no-capture-hides-button', 'where the browser cannot capture, only Report a bug shows', t === 'Report a bug:true,Capture screen:false', t);
  await click(page, '.tools .tool:nth-child(1)');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 800, 500); return c.toDataURL('image/png'); });
  await page.evaluate(async (d) => { const r = document.getElementById('squadron-widget').shadowRoot; const f = r.querySelector('input[type=file]'); const b = await (await fetch(d)).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], 'shot.png', { type: 'image/png' })); f.files = dt.files; f.dispatchEvent(new Event('change')); }, png);
  await page.waitForFunction(() => document.getElementById('squadron-widget').shadowRoot.querySelector('.shot img'), null, { timeout: 5000 }).catch(() => {});
  const img = await $(page, '.shot img', 'e.src.slice(0,22)');
  note('attach-image', 'an attached PNG is converted to a JPEG preview', img === 'data:image/jpeg;base64', img);
  const grabHidden = await $(page, '.btns .btn2', 'getComputedStyle(e).display');
  note('attach-no-capture-btn', 'Capture button is hidden in the form too', grabHidden === 'none', grabHidden);
  await page.evaluate(() => { const r = document.getElementById('squadron-widget').shadowRoot; r.querySelector('#sq-bug-desc').value = 'Menu overlaps text on my phone.'; r.querySelector('.bug').requestSubmit(); });
  await page.waitForFunction(() => /saved/.test(document.getElementById('squadron-widget').shadowRoot.querySelector('.bug .status').textContent), null, { timeout: 8000 }).catch(() => {});
  note('attach-sent', 'the report with the attached image is sent', posted.length === 1 && /^data:image\/jpeg/.test(posted[0].screenshot || ''), posted.length);
  const bad = await page.evaluate(async () => { const r = document.getElementById('squadron-widget').shadowRoot; const f = r.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File(['hello'], 'x.txt', { type: 'text/plain' })); f.files = dt.files; f.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 300)); return r.querySelector('.bug .status').textContent; });
  note('attach-not-image', 'a non-image file is refused', /could not be read as an image/.test(bad), bad);
  await ctx.close();
}

// ---- 5. permission denied in the share prompt, and the report can still go out
{
  resetRate(); posted.length = 0;
  const { ctx, page } = await newPage();
  await page.evaluate(() => { navigator.mediaDevices.getDisplayMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })); });
  await click(page, '.launcher');
  await click(page, '.tools .tool:nth-child(2)');
  await page.waitForTimeout(400);
  const st = await $(page, '.bug .status', 'e.textContent');
  const vis = await page.evaluate(() => document.getElementById('squadron-widget').style.visibility);
  note('denied-message', 'declining the share prompt gives a plain message, the form stays usable', /No screenshot was taken/.test(st || '') && vis === '', `${st} | visibility=${vis}`);
  await page.evaluate(() => { const r = document.getElementById('squadron-widget').shadowRoot; r.querySelector('#sq-bug-desc').value = 'It crashes when I scroll.'; r.querySelector('.bug').requestSubmit(); });
  await page.waitForFunction(() => /not saved|saved/.test(document.getElementById('squadron-widget').shadowRoot.querySelector('.bug .status').textContent), null, { timeout: 8000 }).catch(() => {});
  note('denied-still-sends', 'the report goes out without a screenshot', posted.length === 1 && !posted[0].screenshot, JSON.stringify(Object.keys(posted[0] || {})));
  await ctx.close();
}

// ---- 6. the server is unreachable: say so and offer email
{
  resetRate(); posted.length = 0;
  const { ctx, page } = await newPage({ failBug: true });
  await click(page, '.launcher');
  await click(page, '.tools .tool:nth-child(1)');
  await page.evaluate(() => { const r = document.getElementById('squadron-widget').shadowRoot; r.querySelector('#sq-bug-desc').value = 'Images never load here.'; r.querySelector('.bug').requestSubmit(); });
  await page.waitForFunction(() => /email/i.test(document.getElementById('squadron-widget').shadowRoot.querySelector('.bug .status').textContent), null, { timeout: 8000 }).catch(() => {});
  const st = await $(page, '.bug .status', '({t:e.textContent, href:e.querySelector("a") && decodeURIComponent(e.querySelector("a").href)})');
  note('offline-fallback', 'if sending fails the visitor gets an email link holding their report', /could not be sent/.test(st.t) && /^mailto:info@island\.contact/.test(st.href || '') && /Images never load here/.test(st.href), JSON.stringify(st));
  await ctx.close();
}

// ---- 7. phone-sized screen, keyboard, reduced layout
{
  const { ctx, page } = await newPage({}, { width: 375, height: 700 }, { hasTouch: true, isMobile: true });
  await click(page, '.launcher');
  await page.waitForTimeout(300);
  const fits = await page.evaluate(() => { const p = document.getElementById('squadron-widget').shadowRoot.querySelector('.panel').getBoundingClientRect(); return { l: p.left, r: innerWidth - p.right, b: innerHeight - p.bottom, t: p.top }; });
  note('mobile-panel-fits', 'on a phone the panel stays on screen', fits.l >= 0 && fits.r >= 0 && fits.t >= 0 && fits.b >= 40, JSON.stringify(fits));
  await click(page, '.tools .tool:nth-child(1)');
  await page.screenshot({ path: path.join(OUT, 'bugwidget-5-mobile.png') });
  const t = await $(page, '.tools', 'getComputedStyle(e).display');
  note('mobile-form-replaces-chat', 'the form replaces the chat view', t === 'none', t);
  await ctx.close();
}

// ---- 8. keyboard: Escape closes, launcher focus returns
{
  const { ctx, page } = await newPage();
  await page.evaluate(() => document.getElementById('squadron-widget').shadowRoot.querySelector('.launcher').focus());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const open = await $(page, '.panel', 'e.classList.contains("open")');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const closed = await $(page, '.panel', '!e.classList.contains("open")');
  note('keyboard', 'Enter opens and Escape closes the panel', open === true && closed === true, `${open}/${closed}`);
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(path.join(OUT, 'bugwidget.json'), JSON.stringify(results, null, 2));
console.log(`\nbug widget: ${results.length - failed.length}/${results.length} pass`);
for (const f of failed) console.log('FAIL', f.id, '-', f.desc, '\n    ', f.detail);
process.exit(failed.length ? 1 : 0);
