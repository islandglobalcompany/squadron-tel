// tests/lib/pagemodel.mjs — measure what the real pages do in a real Chrome, for any tree.
//
// The onboarding simulation does not guess how the pricing buttons, the plan picker, the
// required fields or the submit button behave: it measures them here (in the tree under test,
// old or new), and the 100k persona journeys then run on those measurements plus the real API
// handlers. A stand-in server serves the tree's pages and routes /api/signup to the tree's own
// handler, so what is measured is the shipped code, not a copy.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { callHandler } from './harness.mjs';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const ROUTES = { '/': 'index.html', '/deploy': 'deploy.html', '/terms': 'terms.html', '/privacy': 'privacy.html', '/support': 'support.html' };
export const PROFILES = {
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  iphone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  pixel: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.6, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' },
  small: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

export const SINK_URL = 'https://sink.example.test/hook';

// Serve a tree. `state` is mutable: { sink: bool } switches the signup sink on for the next calls.
export async function serveTree(root, { sinkFetch } = {}) {
  const signup = (await import(pathToFileURL(path.join(root, 'api/signup.js')).href)).default;
  const stats = { signupCalls: 0, bodies: [], lastResponse: null };
  let n = 0;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/signup') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { body = undefined; }
      stats.signupCalls++; stats.bodies.push(body);
      const out = await callHandler(signup, { method: req.method, url: req.url, headers: { 'x-forwarded-for': `10.9.${(n >> 8) & 255}.${n++ & 255}` }, body });
      stats.lastResponse = { status: out.status, json: out.json };
      res.writeHead(out.status, out.headers);
      return res.end(out.body);
    }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
    const file = ROUTES[u.pathname] || u.pathname.replace(/^\//, '');
    const full = path.join(root, file);
    if (full.startsWith(root) && !/^(tests|lib|api)\//.test(file) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
      return res.end(fs.readFileSync(full));
    }
    res.writeHead(404, { 'content-type': 'text/html' }); res.end('<h1>404</h1>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, stats, close: () => new Promise((r) => server.close(r)) };
}

export async function launch() {
  return chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
}

export async function newPage(browser, profile = 'desktop') {
  const ctx = await browser.newContext({ ...PROFILES[profile], serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.__ctx = ctx;
  return page;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 3000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; }
export async function tick(page, ids = ['d_t', 'd_c']) { for (const id of ids) { const el = await page.$('#' + id); if (el) await page.check('#' + id, { force: true }).catch(() => {}); } }

export async function fillForm(page, v) {
  for (const [id, val] of Object.entries({ firstName: v.firstName, lastName: v.lastName, workEmail: v.email, company: v.company })) {
    if (val == null) continue;
    await page.fill('#' + id, val);
  }
  if (v.callVolume) await page.selectOption('#callVolume', v.callVolume).catch(() => {});
  if (v.useCase) await page.selectOption('#useCase', v.useCase).catch(() => {});
}

// Ask Chrome, for every string, whether an <input type=email> accepts it (validity.valid) and
// what value it submits after Chrome's own sanitising (it trims whitespace). Same for required
// text inputs. This is the browser's rule, not a re-implementation of it.
export async function validityTable(page, { emails = [], names = [] }) {
  return page.evaluate(({ emails, names }) => {
    const e = document.createElement('input'); e.type = 'email'; e.required = true; document.body.appendChild(e);
    const t = document.createElement('input'); t.type = 'text'; t.required = true; document.body.appendChild(t);
    const email = {}, name = {};
    for (const s of emails) { e.value = s; email[s] = { valid: e.validity.valid, value: e.value, missing: e.validity.valueMissing }; }
    for (const s of names) { t.value = s; name[s] = { valid: t.validity.valid, value: t.value, missing: t.validity.valueMissing }; }
    e.remove(); t.remove();
    return { email, name };
  }, { emails, names }).then(async (table) => {
    // Chrome converts an internationalised domain to punycode when a person types or pastes it, but not
    // when a script sets .value, so those strings are checked through real input events.
    const idn = emails.filter((s) => /@[^@]*[^\x00-\x7f]/.test(s));
    if (idn.length) {
      await page.evaluate(() => { const e = document.createElement('input'); e.type = 'email'; e.required = true; e.id = '__probe_email'; document.body.appendChild(e); });
      for (const s of idn) {
        await page.fill('#__probe_email', s);
        table.email[s] = await page.evaluate(() => { const e = document.getElementById('__probe_email'); return { valid: e.validity.valid, value: e.value, missing: e.validity.valueMissing }; });
      }
      await page.evaluate(() => document.getElementById('__probe_email').remove());
    }
    return table;
  });
}

const GOOD = { firstName: 'Ana', lastName: 'Silva', email: 'ana@acme.com', company: 'Acme', callVolume: '500-2000', useCase: 'support' };

export async function measure(root, { browser, log = () => {} } = {}) {
  const own = !browser;
  browser = browser || await launch();
  const tree = await serveTree(root);
  const M = { root, probes: {}, errors: [] };
  const probe = async (name, fn) => { try { M.probes[name] = await fn(); } catch (e) { M.errors.push(`${name}: ${String(e && e.message).slice(0, 160)}`); M.probes[name] = null; } };

  // ---- home page: overflow per device, pricing buttons
  M.overflow = {}; M.minTap = {}; M.minFont = {};
  for (const prof of Object.keys(PROFILES)) {
    await probe('home-' + prof, async () => {
      const page = await newPage(browser, prof);
      await page.goto(tree.base + '/', { waitUntil: 'load' });
      await sleep(500);
      M.overflow[prof] = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
      if (prof === 'desktop') {
        M.pricingButtons = await page.$$eval('.price-btn', (els) => els.map((e) => ({ text: e.textContent.trim().replace(/\s+/g, ' '), href: e.getAttribute('href') })));
        M.homeTitle = await page.title();
      }
      await page.__ctx.close();
      return true;
    });
  }

  // ---- deploy page: structure, keyboard, labels, gating
  for (const prof of Object.keys(PROFILES)) {
    await probe('deploy-' + prof, async () => {
      const page = await newPage(browser, prof);
      await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
      await sleep(300);
      M.overflow['deploy-' + prof] = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
      const info = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const fields = ['firstName', 'lastName', 'workEmail', 'company'];
        const required = Object.fromEntries(fields.map((f) => [f, !!(q('#' + f) && q('#' + f).required)]));
        const controls = [...document.querySelectorAll('#deployForm input:not([type=hidden]), #deployForm select')].filter((e) => !e.closest('[aria-hidden=true]'));
        const labelled = controls.filter((e) => (e.labels && e.labels.length) || e.getAttribute('aria-label')).length;
        const size = (e) => { const r = e.getBoundingClientRect(); return Math.round(Math.min(r.width, r.height)); };
        const taps = [...document.querySelectorAll('.plan-opt, #submitBtn')].map(size);
        const boxes = ['d_t', 'd_c'].map((id) => q('#' + id)).filter(Boolean).map((e) => { const l = e.closest('label') || document.querySelector(`label[for=${e.id}]`) || e; const r = (l.getBoundingClientRect().height > e.getBoundingClientRect().height ? l : e).getBoundingClientRect(); return Math.round(Math.min(r.width || 0, r.height || 0)); });
        const fonts = controls.filter((e) => e.type !== 'checkbox').map((e) => parseFloat(getComputedStyle(e).fontSize));
        const planOpts = [...document.querySelectorAll('.plan-opt')];
        return {
          required, labelled, controls: controls.length,
          minTap: Math.min(...taps, ...boxes.filter(Boolean)), minFont: Math.min(...fonts),
          submitDisabledAtStart: !!(q('#submitBtn') && q('#submitBtn').disabled),
          hintVisible: vis(q('#gateHint')), hintText: q('#gateHint') ? q('#gateHint').textContent.trim() : '',
          planOpts: planOpts.length, planTags: planOpts.map((e) => e.tagName.toLowerCase()),
          fieldsToFill: Object.values(required).filter(Boolean).length,
          honeypot: !!q('#hp_ref'),
        };
      });
      M.minTap[prof] = info.minTap; M.minFont[prof] = info.minFont;
      if (prof === 'desktop') M.deploy = info;
      await page.__ctx.close();
      return info;
    });
  }

  // ---- keyboard: can the plan be chosen without a mouse?
  await probe('keyboard', async () => {
    const page = await newPage(browser, 'desktop');
    await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
    await sleep(200);
    const reached = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const d = await page.evaluate(() => { const a = document.activeElement; return a ? { cls: a.className || '', plan: a.dataset && a.dataset.plan || '', id: a.id || '', tag: a.tagName.toLowerCase() } : null; });
      if (d && /plan-opt/.test(d.cls)) reached.push(d);
    }
    let selectable = false;
    if (reached.length) {
      const before = await page.$eval('.plan-opt.selected', (e) => e.textContent.trim().slice(0, 12));
      const target = reached.find((r) => r.plan && r.plan !== 'scout') || reached[reached.length - 1];
      await page.focus(`.plan-opt${target.plan ? `[data-plan=${target.plan}]` : ''}`);
      await page.keyboard.press('Space');
      const after = await page.$eval('.plan-opt.selected', (e) => e.textContent.trim().slice(0, 12));
      selectable = after !== before;
    }
    M.keyboard = { planOptionsReachableByTab: reached.length, planSelectableByKeyboard: selectable };
    await page.__ctx.close();
    return M.keyboard;
  });

  // ---- pricing buttons -> deploy: does the chosen plan arrive selected?
  M.cta = [];
  for (const b of (M.pricingButtons || [])) {
    if (!b.href || !b.href.startsWith('/deploy')) { M.cta.push({ ...b, lands: 'other', selected: null }); continue; }
    await probe('cta-' + b.href, async () => {
      const page = await newPage(browser, 'desktop');
      await page.goto(tree.base + b.href, { waitUntil: 'load' });
      await sleep(200);
      const sel = await page.$eval('.plan-opt.selected', (e) => (e.dataset && e.dataset.plan) || e.querySelector('.plan-name').textContent.trim().toLowerCase()).catch(() => null);
      M.cta.push({ ...b, lands: 'deploy', selected: sel });
      await page.__ctx.close();
      return sel;
    });
  }

  // ---- submit behaviour
  const submit = async (page, v, { dbl = false } = {}) => {
    await fillForm(page, v);
    await tick(page);
    const before = tree.stats.signupCalls;
    if (dbl) await page.dblclick('#submitBtn'); else await page.click('#submitBtn');
    await waitFor(async () => tree.stats.signupCalls > before || (await page.evaluate(() => !document.querySelector('#deployForm').checkValidity())), 1500);
    await sleep(500);
    return page.evaluate(() => {
      const vis = (e) => !!e && getComputedStyle(e).display !== 'none';
      return {
        success: vis(document.querySelector('#successCard')),
        error: vis(document.querySelector('#formError')) ? document.querySelector('#formError').textContent.trim() : '',
        msg: document.querySelector('#successMsg') ? document.querySelector('#successMsg').textContent.trim() : '',
        fallback: vis(document.querySelector('#emailUs')), fallbackHref: document.querySelector('#emailUs') ? document.querySelector('#emailUs').getAttribute('href') : '',
        preserved: ['firstName', 'workEmail', 'company'].every((id) => !!(document.getElementById(id) && document.getElementById(id).value)),
        invalidField: (document.querySelector('#deployForm :invalid') || {}).id || '',
        successText: vis(document.querySelector('#successCard')) ? document.querySelector('#successCard').innerText : '',
      };
    });
  };
  await probe('submit-undelivered', async () => {
    const page = await newPage(browser, 'desktop');
    await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
    M.submitNoSink = await submit(page, GOOD);
    await page.__ctx.close();
    return M.submitNoSink;
  });
  await probe('submit-delivered', async () => {
    process.env.SIGNUP_WEBHOOK_URL = SINK_URL;
    const real = globalThis.fetch;
    globalThis.fetch = async (u, init) => (String(u).startsWith('https://sink.example.test') ? new Response('ok', { status: 200 }) : real(u, init));
    try {
      const page = await newPage(browser, 'desktop');
      await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
      M.submitSink = await submit(page, { ...GOOD, email: 'ana2@acme.com', company: 'Acme Two' });
      await page.__ctx.close();
    } finally { globalThis.fetch = real; delete process.env.SIGNUP_WEBHOOK_URL; }
    return M.submitSink;
  });
  await probe('double-click', async () => {
    const page = await newPage(browser, 'desktop');
    await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
    const before = tree.stats.signupCalls;
    await submit(page, { ...GOOD, email: 'dbl@acme.com', company: 'Dbl Co' }, { dbl: true });
    M.doubleClickRequests = tree.stats.signupCalls - before;
    await page.__ctx.close();
    return M.doubleClickRequests;
  });
  await probe('server-error-visible', async () => {
    const page = await newPage(browser, 'desktop');
    await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
    // passes Chrome's email check, fails the server's (no dot in the domain)
    M.serverError = await submit(page, { ...GOOD, email: 'ana@localhost', company: 'Err Co' });
    await page.__ctx.close();
    return M.serverError;
  });
  await probe('mononym', async () => {
    const page = await newPage(browser, 'desktop');
    await page.goto(tree.base + '/deploy', { waitUntil: 'load' });
    M.mononym = await submit(page, { ...GOOD, firstName: 'Madonna', lastName: '', email: 'm@mono.com', company: 'Mono Co' });
    await page.__ctx.close();
    return M.mononym;
  });

  M.stats = { signupCallsDuringMeasurement: tree.stats.signupCalls };
  await tree.close();
  if (own) await browser.close();
  return M;
}
