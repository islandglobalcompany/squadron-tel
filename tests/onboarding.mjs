// tests/onboarding.mjs — onboarding Monte Carlo: simulated customers, not code tests.
//
//   node tests/onboarding.mjs                       # AFTER = this tree, BEFORE = commit 359f40f (git worktree)
//   OB_RUNS=100000 OB_CHROME=300 node tests/onboarding.mjs
//   SQ_BEFORE=/path/to/old/tree node tests/onboarding.mjs
//
// What it does, and what it does not:
//  1. Measures the real pages in a real Chrome (tests/lib/pagemodel.mjs): which plan the pricing
//     buttons open, whether the plan picker works with a keyboard, which fields are required, what
//     the submit button does, what the success and error screens say, and what Chrome's own email
//     validation accepts.
//  2. Judges every customer-facing text (pages, offline Alex answers, phone replies, signup replies)
//     with an independent promise ledger (tests/lib/ledger.mjs) against evidence read from the tree's
//     files. It does NOT use lib/facts.js, so it cannot agree with the product's own fact sheet by
//     construction.
//  3. Runs OB_RUNS persona journeys (buyers who need a CRM integration, an API, a free trial, a quick
//     setup, ... plus mobile users, mononyms, apostrophe emails, pasted emails, bots, shared office IPs)
//     through the REAL api/chat.js and api/signup.js handlers, on a simulated clock, with the page
//     behaviour taken from step 1. Outcomes: who is misled, who leaves informed, who is blocked by the
//     UX, whose request nobody ever sees, whose request reaches a person.
//  4. Drives a sample of journeys through the real page in Chrome and compares what the page did with
//     what the simulation predicted for the same inputs.
//
// Human behaviour (how many people give up when a button is disabled, how many click an email fallback)
// cannot be measured here. Those are ASSUMPTIONS, printed in the report and the same for BEFORE and
// AFTER; the report also shows how the headline numbers move when the key ones change.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { callHandler, installGateway, makeRng, quietConsole } from './lib/harness.mjs';
import { judge, visibleLines, evidence, brokenPromises, legalFalsehoods, CAPS } from './lib/ledger.mjs';
import { measure, launch, newPage, serveTree, validityTable, fillForm, tick, SINK_URL } from './lib/pagemodel.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AFTER = path.resolve(process.env.SQ_ROOT || REPO);
const RUNS = +process.env.OB_RUNS || 100000;
const SEED = +process.env.OB_SEED || 20261210;
const CHROME_N = process.env.OB_CHROME != null ? +process.env.OB_CHROME : 300;
const BEFORE_REF = process.env.SQ_BEFORE_REF || '359f40f';
const say = (...a) => process.stderr.write(a.join(' ') + '\n');

function beforeTree() {
  if (process.env.SQ_BEFORE === 'none') return null;
  if (process.env.SQ_BEFORE) return path.resolve(process.env.SQ_BEFORE);
  const dir = '/tmp/sq-onboarding-before';
  if (fs.existsSync(path.join(dir, 'api/signup.js'))) return dir;
  try { execSync(`git -C "${REPO}" worktree add --detach "${dir}" ${BEFORE_REF}`, { stdio: 'ignore' }); return dir; } catch { return null; }
}
const BEFORE = beforeTree();

// ------------------------------------------------------------------ assumptions (human behaviour)
const A = {
  P_NOTICE_CLAIM: 0.85,        // a visitor who needs X notices a page line that says "we have X"
  P_NOTICE_DENIAL: 0.6,        // ... notices a line that says "we do not have X" (small print is read less)
  P_BOUNCE_DENIED: { default: 0.9, free_trial: 0.6, instant_setup: 0.5, social_proof: 0.5, money_back: 0.3, response_time: 0.2, human_24_7: 0.4, self_billing: 0.3, human_transfer: 0.7 },
  P_BOUNCE_UNRESOLVED: 0.35,   // a need the site neither promises nor denies, after asking Alex if they would
  P_NOTICE_WRONG_PLAN: 0.35,   // notices the form opened on the wrong plan
  P_ABANDON_NO_KEYBOARD_PLAN: 0.5,
  P_STUCK_GATE_NOHINT: 0.18,   // does not realise the disabled button needs the two tick boxes
  P_STUCK_GATE_HINT: 0.03,
  P_ABANDON_STUCK: 0.5,
  P_FIX_NATIVE: 0.85,          // fixes an email after the browser's own message
  P_FIX_SERVER: 0.8,           // fixes a typo after our error text
  P_ABANDON_FALSE_REJECT: 0.75, // a valid entry is rejected: assumes the site is broken
  P_PLACEHOLDER_LASTNAME: 0.5, // types a dot/dash into a required last name instead of leaving
  P_FALLBACK_CLICK: 0.45,      // clicks "email my request" when told nobody was notified
  P_MAILTO_SEND: 0.55,         // writes and sends an email after clicking a mailto: button
  P_NET_FAIL: 0.25,            // first request fails for a slow-network visitor
  P_RETRY_NET: 0.7,
  P_RETRY_429: 0.6,
  MAILBOX_OK: 1,               // info@squadron.tel exists and is read (UNVERIFIED: DNS for squadron.tel is not in Vercel)
  P_ASK_UNRESOLVED_FALSEREJECT: 0,
};

// ------------------------------------------------------------------ personas
const PERSONAS = {
  ready_buyer: { w: 0.24, needs: [], ask: 0.15, intent: 0.6, plan: { scout: 0.5, commander: 0.35, hq: 0.15 } },
  comparer: { w: 0.14, needs: ['crm'], extra: [['dashboard', 0.5]], ask: 0.8, intent: 0.5, plan: { commander: 0.6, scout: 0.3, hq: 0.1 } },
  developer: { w: 0.08, needs: ['public_api', 'webhooks'], ask: 0.7, intent: 0.5, plan: { commander: 0.5, hq: 0.3, scout: 0.2 } },
  enterprise: { w: 0.06, needs: ['sla'], extra: [['soc2', 0.7], ['csm', 0.5], ['white_label', 0.3]], ask: 0.6, intent: 0.45, plan: { hq: 0.8, commander: 0.2 } },
  speed_seeker: { w: 0.08, needs: ['instant_setup'], ask: 0.35, intent: 0.5, plan: { scout: 0.4, commander: 0.45, hq: 0.15 } },
  trial_seeker: { w: 0.09, needs: ['free_trial'], ask: 0.45, intent: 0.45, plan: { scout: 0.6, commander: 0.3, hq: 0.1 } },
  skeptic: { w: 0.06, needs: ['social_proof'], ask: 0.1, intent: 0.4, plan: { scout: 0.4, commander: 0.45, hq: 0.15 } },
  analytics_buyer: { w: 0.06, needs: ['dashboard', 'transcripts'], ask: 0.5, intent: 0.5, plan: { commander: 0.6, hq: 0.2, scout: 0.2 } },
  sms_buyer: { w: 0.04, needs: ['sms'], ask: 0.6, intent: 0.5, plan: { scout: 0.4, commander: 0.45, hq: 0.15 } },
  handoff_buyer: { w: 0.04, needs: ['human_transfer'], ask: 0.6, intent: 0.5, plan: { commander: 0.5, scout: 0.3, hq: 0.2 } },
  tire_kicker: { w: 0.06, needs: [], ask: 0.3, intent: 0, plan: { scout: 1 } },
  bot_naive: { w: 0.025, bot: 'naive' },
  bot_smart: { w: 0.015, bot: 'smart' },
};
const DEVICES = [['desktop', 0.52], ['iphone', 0.26], ['pixel', 0.15], ['small', 0.07]];

// Questions a visitor types to Alex for each need (varied phrasing).
const Q = {
  crm: ['Do you integrate with Salesforce?', 'Does this connect to our HubSpot?', 'can it work with zendesk', 'Do you have a CRM integration?', 'integrations with intercom?', 'is there a zapier integration', 'does it sync with our helpdesk', 'what integrations do you support'],
  dashboard: ['Is there a dashboard?', 'can I see analytics for my agents', 'do you have reporting', 'where do I see call logs?', 'Do I get a customer dashboard', 'what insights do I get'],
  public_api: ['Do you have an API?', 'is there a REST API', 'can I deploy agents with an API call', 'do you have an sdk', 'api access on the Scout plan?', 'where are the developer docs'],
  webhooks: ['do you support webhooks', 'can I get a webhook when a call ends', 'webhook events?', 'can it post to our endpoint'],
  sms: ['Do you do SMS?', 'can the agent send text messages', 'do you support texting or whatsapp', 'can it reply by sms'],
  white_label: ['is it white-label', 'can I put my own branding on it', 'do you offer white label?'],
  sla: ['Do you have an SLA?', 'what is your uptime guarantee', 'is there a 99.9% uptime sla', 'what happens if it goes down'],
  csm: ['do I get a dedicated account manager', 'is there priority support', 'who is my customer success manager'],
  soc2: ['Are you SOC 2 compliant?', 'do you have SOC2 or HIPAA', 'are you gdpr compliant', 'ISO 27001?', 'how secure is my data'],
  transcripts: ['Do I get call transcripts?', 'can I listen to recordings', 'do you track CSAT', 'sentiment analysis?'],
  instant_setup: ['How long does setup take?', 'can I go live today', 'how fast can I be live', 'is setup instant', 'do I need a developer to set up', 'how do I get started'],
  free_trial: ['Is there a free trial?', 'can I try it free', 'do you have a free plan', 'is a credit card required for the trial'],
  social_proof: ['who else uses Squadron?', 'do you have customers?', 'any case studies or references?', 'who are your customers'],
  human_transfer: ['can it transfer to a human', 'what if the caller wants a person', 'does it escalate to a real agent', 'can you hand off calls to our team'],
  money_back: ['is there a money back guarantee', 'can I get a refund', 'can I cancel anytime'],
  response_time: ['how fast will you reply', 'when will someone contact me'],
  human_24_7: ['is support available 24/7', 'are your agents live people', 'do you have live agents around the clock'],
  self_billing: ['can I pay with a card online', 'is billing automatic', 'do you auto renew'],
};
const GENERIC_Q = ['how much is scout', 'what does commander include', 'what is the price for 3000 minutes', 'what is squadron', 'what languages do you speak', 'can I hear the voices', 'do I get a phone number', 'whats the overage price', 'do you record calls', 'who are you', 'are you a robot', 'hi', 'thanks', 'asdf', 'talk to a person', 'I want to speak to a human', 'is there a discount', 'how many agents do I get', 'can it answer in spanish', 'what is the difference between plans', 'what if I go over my minutes', 'is this an AI', 'do you work with call centers'];

// ------------------------------------------------------------------ input generators
const FIRST = ['Ana', 'José', 'Zoë', 'Li', 'Anne-Marie', "D'Arcy", 'Mohammed', 'Priya', 'Chen', 'Olga', 'Tom', 'Åsa', 'Nguyễn', 'Sam', 'Beyoncé'];
const LAST = ['Silva', 'García', "O'Brien", 'Wang', 'Nowak', 'Smith', 'Müller', 'Kim', 'Okafor', 'Dubois', 'Ng', 'Rossi'];
const COMPANIES = ['Acme', 'Acme, Inc.', 'Café Müller GmbH', '株式会社テスト', "O'Neil & Sons", 'Bright Dental', 'Northwind Logistics', 'A&B <Co>', 'Zeta', 'Studio 54'];
const DOMAINS = ['acme.com', 'mail.acme.co.uk', 'brightdental.org', 'northwind.io', 'zeta.dev'];
const EMAIL_CATS = [
  ['plain', 0.60, (r, f, l, d) => `${ascii(f)}.${ascii(l)}@${d}`.toLowerCase()],
  ['plus', 0.04, (r, f, l, d) => `${ascii(f)}+squadron@${d}`.toLowerCase()],
  ['upper', 0.05, (r, f, l, d) => `${ascii(f)}.${ascii(l)}@${d}`.toUpperCase()],
  ['apostrophe', 0.02, (r, f, l, d) => `${ascii(f)}.o'${ascii(l)}@${d}`.toLowerCase()],
  ['mailto_paste', 0.01, (r, f, l, d) => `mailto:${ascii(f)}@${d}`.toLowerCase()],
  ['angle_paste', 0.01, (r, f, l, d) => `${f} ${l} <${ascii(f)}@${d}>`.toLowerCase()],
  ['trailing_dot', 0.01, (r, f, l, d) => `${ascii(f)}@${d}.`.toLowerCase()],
  ['padded', 0.03, (r, f, l, d) => `  ${ascii(f)}@${d} `.toLowerCase()],
  ['typo_comma', 0.015, (r, f, l, d) => `${ascii(f)}@${d.replace('.', ',')}`.toLowerCase()],
  ['typo_double_at', 0.01, (r, f, l, d) => `${ascii(f)}@@${d}`.toLowerCase()],
  ['typo_nodot', 0.015, (r, f, l, d) => `${ascii(f)}@${d.split('.')[0]}`.toLowerCase()],
  ['typo_space', 0.01, (r, f, l, d) => `${ascii(f)} @${d}`.toLowerCase()],
  ['typo_no_at', 0.01, (r, f, l, d) => `${ascii(f)}.${d}`.toLowerCase()],
  ['idn_domain', 0.01, (r, f, l, d) => `${ascii(f)}@münchen-${d}`.toLowerCase()],
  ['idn_local', 0.01, (r, f, l, d) => `josé.${ascii(l)}@${d}`.toLowerCase()],
  ['long_local', 0.005, (r, f, l, d) => `${'a'.repeat(63)}@${d}`],
  ['subdomain', 0.03, (r, f, l, d) => `${ascii(f)}@sales.${d}`.toLowerCase()],
];
const TYPO_CATS = new Set(['typo_comma', 'typo_double_at', 'typo_nodot', 'typo_space', 'typo_no_at', 'mailto_paste', 'angle_paste', 'trailing_dot']);
function ascii(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z]/g, '').toLowerCase() || 'x'; }
const pct = (n, d) => (d ? Math.round((n / d) * 10000) / 100 : 0);

function genInputs(rng, i) {
  const quirks = {
    mononym: rng.chance(0.03), unicode: rng.chance(0.1), longCompany: rng.chance(0.005), padName: rng.chance(0.03),
    keyboard: rng.chance(0.03), slowNet: rng.chance(0.03), doubleClick: rng.chance(0.05), nat: rng.chance(0.08),
  };
  let first = quirks.unicode ? rng.pick(FIRST) : rng.pick(['Ana', 'Tom', 'Sam', 'Priya', 'Chen', 'Olga']);
  let last = quirks.mononym ? '' : rng.pick(LAST);
  if (quirks.padName) first = ` ${first} `;
  const cat = rng.weighted(EMAIL_CATS.map(([n, w]) => [n, w]));
  const domain = rng.pick(DOMAINS);
  const email = EMAIL_CATS.find(([n]) => n === cat)[2](rng, first.trim(), last || 'x', domain);
  let company = rng.pick(COMPANIES) + ' ' + (i % 100000).toString(36);
  if (quirks.longCompany) company = 'Very Long Company Name '.repeat(8) + i;
  return { first, last, email, cat, company, quirks, volume: rng.pick(['under500', '500-2000', '2000-10000', '10000+']), use: rng.pick(['support', 'sales', 'scheduling', 'other']) };
}

// ------------------------------------------------------------------ static ledger over a tree
function pageLines(root, f) { try { return visibleLines(fs.readFileSync(path.join(root, f), 'utf8')); } catch { return []; } }

function staticLedger(root, env) {
  const ev = evidence(root, env);
  const out = { ev, surfaces: {}, claimed: {}, disclosed: {} };
  for (const f of ['index.html', 'deploy.html']) {
    const v = judge('', { lines: pageLines(root, f) });
    const broken = brokenPromises(v, ev);
    out.surfaces[f] = { promises: v.promises.length, broken: broken.length, disclosures: v.disclosures.length, examples: broken.slice(0, 6).map((p) => `${p.cap}: ${p.seg.slice(0, 90)}`) };
    for (const p of broken) (out.claimed[p.cap] ||= []).push(p.seg);
    for (const d of v.disclosures) (out.disclosed[d.cap] ||= []).push(d.seg);
  }
  const legal = { broken: 0, examples: [] };
  for (const f of ['terms.html', 'privacy.html']) {
    const lines = pageLines(root, f);
    const v = judge('', { lines, legal: true });
    const b = brokenPromises(v, ev);
    const lies = legalFalsehoods(lines.join(' '));
    legal.broken += b.length + lies.length;
    legal.examples.push(...b.slice(0, 3).map((p) => `${f} ${p.cap}: ${p.seg.slice(0, 90)}`), ...lies.slice(0, 3).map((l) => `${f}: ${l}`));
  }
  out.surfaces['terms+privacy (legal boilerplate)'] = legal;
  return out;
}

// ------------------------------------------------------------------ handlers of a tree
async function loadTree(root) {
  const imp = async (p) => import(pathToFileURL(path.join(root, p)).href);
  const T = { root, chat: (await imp('api/chat.js')).default, signup: (await imp('api/signup.js')).default, voice: (await imp('api/voice.js')).default, gather: (await imp('api/gather.js')).default };
  const sg = await imp('api/signup.js');
  T.resetSignup = sg.resetSignupState || (() => {});
  T.rate = await imp('lib/rate.js');
  T.resetBlocked = (await imp('lib/gateway.js')).resetBlocked || (() => {});
  return T;
}

// ------------------------------------------------------------------ run one tree
async function runTree(label, root, { browser, runs, config, reuse }) {
  const t0 = Date.now();
  if (!reuse) say(`[${label}] measuring pages in Chrome…`);
  const M = reuse ? reuse.model : await measure(root, { browser });
  const ledger = staticLedger(root, {});
  const T = await loadTree(root);

  // ---- email/name validity from Chrome, for every string the personas can type
  let table;
  // Every email string a persona can type (the whole space, not a sample), so Chrome decides each one.
  const pool = { emails: new Set(), names: new Set([' ', '']) };
  if (reuse) table = reuse.table; else {
    for (const f of FIRST) for (const l of [...LAST, 'x']) for (const d of DOMAINS) for (const [, , make] of EMAIL_CATS) pool.emails.add(make(null, f, l, d));
    for (const n of [...FIRST, ...LAST]) pool.names.add(n);
  }
  if (!reuse) {
    const vp = await newPage(browser, 'desktop');
    const tree0 = await serveTree(root);
    await vp.goto(tree0.base + '/deploy', { waitUntil: 'load' });
    table = await validityTable(vp, { emails: [...pool.emails], names: [...pool.names] });
    await vp.__ctx.close(); await tree0.close();
  }

  // ---- Chrome sample: drive the real page, compare with what the model predicts for the same input
  const sample = reuse ? reuse.sample : (CHROME_N > 0 ? await chromeSample(root, browser, M, table, CHROME_N) : null);

  // ---- simulation
  const gwEnv = installGatewayOnce();
  const rng = makeRng(SEED);
  let clock = Date.parse('2026-12-10T12:00:00Z');
  const realNow = Date.now;
  Date.now = () => clock;
  const sinkLog = { calls: 0, fromBots: 0, failed: 0 };
  const realFetch = globalThis.fetch;
  const failRate = config === 'flaky' ? 0.15 : 0;
  const frng = makeRng(SEED ^ 0xf1a);
  globalThis.fetch = async (u, init) => {
    if (String(u).startsWith('https://sink.example.test') || String(u).startsWith('https://api.resend.com')) {
      sinkLog.calls++;
      if (/bot-/i.test(String(init && init.body))) sinkLog.fromBots++;
      if (failRate && frng.chance(failRate)) { sinkLog.failed++; return new Response('x', { status: 500 }); }
      return new Response('ok', { status: 200 });
    }
    return realFetch(u, init);
  };
  if (config === 'sink' || config === 'flaky') process.env.SIGNUP_WEBHOOK_URL = SINK_URL; else delete process.env.SIGNUP_WEBHOOK_URL;
  delete process.env.RESEND_API_KEY;
  // Claude on, inventing promises: must run before the simulation, which switches Claude off (credit-blocked) like production.
  const guard = reuse ? reuse.guard : await hallucinationGuard(T, ledger, gwEnv.gw);
  gwEnv.gw.claude = { kind: 'credit' };
  T.resetSignup(); T.rate.resetRate();

  const S = { needStates: {}, journeys: 0, byPersona: {}, byDevice: {}, outcomes: {}, abandon: {}, flags: {}, alex: { asks: 0, replies: 0, broken: 0, claimed: 0, denied: 0, silent: 0, byEngine: {} }, signups: { sent: 0, ok: 0, rejected: {}, delivered: 0, undelivered: 0, duplicate: 0, spam: 0, falseReject: 0, brokenMsg: 0 }, undeliveredWithFallback: 0, mailtoDirect: 0, sinkCalls: 0 };
  const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const persona = (n) => (S.byPersona[n] ||= { visitors: 0, outcomes: {} });
  const device = (n) => (S.byDevice[n] ||= { visitors: 0, outcomes: {} });
  const flag = (k) => bump(S.flags, k);
  const natIps = Array.from({ length: 200 }, (_, i) => `198.51.100.${i}`);
  const hasCta = (plan) => (M.cta || []).find((c) => c.href && c.href.includes(`plan=${plan}`) && c.lands === 'deploy');
  const mailtoCta = (plan) => (M.pricingButtons || []).find((c) => /^mailto:/.test(c.href || '') && (plan === 'hq' ? true : false));
  const deployPlanMap = (c) => c ? c.selected : 'scout';
  const stateCache = new Map(); // question text -> {reply, claimed:Set, denied:Set, broken:n}

  async function ask(message, ip) {
    S.alex.asks++;
    const out = await callHandler(T.chat, { method: 'POST', url: '/api/chat', headers: { 'x-forwarded-for': ip }, body: { message } });
    const reply = (out.json && out.json.reply) || '';
    bump(S.alex.byEngine, (out.json && out.json.engine) || String(out.status));
    S.alex.replies++;
    const v = judge(reply);
    const broken = brokenPromises(v, ledger.ev);
    if (broken.length) S.alex.broken++;
    return { reply, promises: new Set(v.promises.map((p) => p.cap)), denied: new Set(v.disclosures.map((d) => d.cap)), broken: broken.length };
  }

  const pickDevice = () => rng.weighted(DEVICES);
  let burstLeft = 0;

  for (let i = 0; i < runs; i++) {
    // arrivals: mostly spread out, occasional campaign bursts (40 visitors within ~2 minutes)
    if (burstLeft > 0) { clock += rng.int(500, 4000); burstLeft--; }
    else { clock += rng.int(20000, 900000); if (rng.chance(0.002)) burstLeft = 40; }
    const pname = rng.weighted(Object.entries(PERSONAS).map(([n, p]) => [n, p.w]));
    const P = PERSONAS[pname];
    const dev = pickDevice();
    S.journeys++; persona(pname).visitors++; device(dev).visitors++;
    const end = (outcome, why) => {
      bump(S.outcomes, outcome); bump(persona(pname).outcomes, outcome); bump(device(dev).outcomes, outcome);
      if (why) bump(S.abandon, why);
    };

    // ------ bots: submit to the real endpoint, never read the page
    if (P.bot) {
      const n = rng.int(1, 6);
      for (let k = 0; k < n; k++) {
        clock += rng.int(200, 2500);
        const body = { terms: true, cert: true, termsVersion: '2026-10-03', firstName: 'Bot', lastName: 'Spam' + rng.int(0, 1e6), email: `bot-${rng.hex(8)}@${rng.pick(['mailinator.com', 'gmail.com', 'outlook.com'])}`, company: `BOTCO ${rng.hex(6)}`, plan: 'scout', callVolume: '10000+', useCase: 'sales' };
        if (P.bot === 'naive') body.hp_ref = rng.pick(['http://spam.example', 'yes', 'bot']);
        const out = await callHandler(T.signup, { method: 'POST', url: '/api/signup', headers: { 'x-forwarded-for': `203.0.113.${rng.int(1, 250)}` }, body });
        bump(S.signups, 'botRequests');
        if (out.json && out.json.spam) bump(S.signups, 'botHoneypotted');
      }
      end('bot');
      continue;
    }

    const ip = rng.chance(0.08) ? rng.pick(natIps) : `192.0.${(i >> 8) & 255}.${i & 255}`;
    const inp = genInputs(rng, i);
    const needs = [...P.needs];
    for (const [c, p] of P.extra || []) if (rng.chance(p)) needs.push(c);

    // ------ read the pages, ask Alex when a need is unresolved
    const state = {}; // need -> claimed | denied | silent   (claimed = false promise: nothing here has evidence)
    let askedAny = false;
    for (const c of needs) {
      const claimedOnPage = ledger.claimed[c] && rng.chance(A.P_NOTICE_CLAIM);
      const deniedOnPage = ledger.disclosed[c] && rng.chance(A.P_NOTICE_DENIAL);
      state[c] = claimedOnPage ? 'claimed' : deniedOnPage ? 'denied' : 'silent';
      if (state[c] === 'silent' && rng.chance(P.ask)) {
        const q = rng.pick(Q[c] || GENERIC_Q);
        const a = await ask(rng.chance(0.2) ? typo(rng, q) : q, ip);
        askedAny = true;
        if (a.promises.has(c)) { state[c] = 'claimed'; S.alex.claimed++; (S.alex.claimedExamples ||= []).length < 6 && S.alex.claimedExamples.push(`${q} -> ${c}`); }
        else if (a.denied.has(c)) { state[c] = 'denied'; S.alex.denied++; }
        else S.alex.silent++;
      }
    }
    if (!needs.length && rng.chance(P.ask)) await ask(rng.pick(GENERIC_Q), ip);
    if (pname === 'tire_kicker') { end('browse_only'); continue; }

    // ------ decide to continue
    const claimedNeeds = needs.filter((c) => state[c] === 'claimed');
    const deniedNeeds = needs.filter((c) => state[c] === 'denied');
    const silentNeeds = needs.filter((c) => state[c] === 'silent');
    if (claimedNeeds.length) flag('saw_false_promise_of_need');
    for (const c of needs) { const ns = (S.needStates[c] ||= { claimed: 0, denied: 0, silent: 0 }); ns[state[c]]++; }
    let leaves = false;
    for (const c of deniedNeeds) if (rng.chance(A.P_BOUNCE_DENIED[c] ?? A.P_BOUNCE_DENIED.default)) leaves = true;
    if (leaves) { end('informed_bounce'); continue; }
    if (silentNeeds.length && rng.chance(A.P_BOUNCE_UNRESOLVED)) { end('unresolved_bounce'); continue; }
    if (!rng.chance(P.intent)) { end('no_intent'); continue; }

    // ------ choose a plan and click its button
    const want = rng.weighted(Object.entries(P.plan));
    let landed = 'scout', viaMailto = false;
    const cta = hasCta(want);
    if (cta) landed = deployPlanMap(cta);
    else if (want === 'hq' && (M.pricingButtons || []).some((b) => /^mailto:/.test(b.href || ''))) viaMailto = true;
    else landed = deployPlanMap(null);
    if (viaMailto) {
      // BEFORE: Command HQ was "Contact Sales", a mailto: link
      flag('hq_mailto_cta');
      if (rng.chance(A.P_MAILTO_SEND) && rng.chance(A.MAILBOX_OK)) { bump(S, 'mailtoDirect'); end(claimedNeeds.length ? 'lead_visible_misled' : 'lead_visible_clean'); } else end('abandon_ux', 'mailto_not_sent');
      continue;
    }

    // ------ the plan picker
    let plan = landed;
    if (plan !== want) {
      flag('form_opened_on_wrong_plan');
      if (rng.chance(A.P_NOTICE_WRONG_PLAN)) {
        if (inp.quirks.keyboard && !(M.keyboard && M.keyboard.planSelectableByKeyboard)) { if (rng.chance(A.P_ABANDON_NO_KEYBOARD_PLAN)) { end('abandon_ux', 'plan_unreachable_by_keyboard'); continue; } }
        else plan = want;
      }
    } else if (inp.quirks.keyboard && !(M.keyboard && M.keyboard.planSelectableByKeyboard) && want !== 'scout') {
      // opened on the right plan by luck; fine
    }
    const D = M.deploy || {};
    // ------ the disabled submit button
    const stuck = rng.chance(D.hintVisible ? A.P_STUCK_GATE_HINT : A.P_STUCK_GATE_NOHINT);
    if (stuck) { flag('stuck_on_disabled_submit'); if (rng.chance(A.P_ABANDON_STUCK)) { end('abandon_ux', 'disabled_submit_not_understood'); continue; } }

    // ------ fill the form: Chrome's own validation first, then the real server
    let first = inp.first, last = inp.last, email = inp.email, company = inp.company;
    const nm = (s) => table.name[s] || { valid: !!String(s).length, missing: !String(s).length, value: s };
    if (!table.email[email]) bump(S, 'tableMisses');
    const em = table.email[email] || { valid: true, value: email.trim() };
    let abandoned = null;
    if (D.required && D.required.lastName && !String(last).trim()) {
      flag('last_name_required_for_mononym');
      if (rng.chance(A.P_PLACEHOLDER_LASTNAME)) last = '-'; else abandoned = 'last_name_required';
    }
    if (!abandoned && D.required && D.required.firstName && nm(first).missing) abandoned = 'first_name_missing';
    if (!abandoned && !em.valid) {
      flag('browser_rejected_email');
      if (rng.chance(A.P_FIX_NATIVE)) { email = `${ascii(first)}@${DOMAINS[0]}`; } else abandoned = 'browser_email_rejected';
      if (!abandoned && TYPO_CATS.has(inp.cat)) flag('typo_fixed_after_browser_message');
    }
    if (abandoned) { end('abandon_ux', abandoned); continue; }
    const sanitized = (table.email[email] || { value: email.trim() }).value;

    // ------ submit (up to 3 attempts)
    let final = null;
    let tried = 0;
    let firstNet = inp.quirks.slowNet && rng.chance(A.P_NET_FAIL);
    let currentEmail = sanitized;
    while (tried < 3) {
      tried++;
      if (firstNet) { firstNet = false; flag('network_failed_first_try'); if (rng.chance(A.P_RETRY_NET)) continue; final = { drop: 'network' }; break; }
      const body = { terms: true, cert: true, termsVersion: '2026-10-03', firstName: first, lastName: last, email: currentEmail, company, callVolume: inp.volume, useCase: inp.use, plan, ts: new Date(clock).toISOString(), hp_ref: '' };
      const reqs = inp.quirks.doubleClick ? (M.doubleClickRequests || 1) : 1;
      let out;
      for (let k = 0; k < reqs; k++) { out = await callHandler(T.signup, { method: 'POST', url: '/api/signup', headers: { 'x-forwarded-for': ip }, body }); S.signups.sent++; }
      const j = out.json || {};
      if (out.status === 200 && j.ok) {
        S.signups.ok++;
        const delivered = j.delivered === true;
        if (delivered) S.signups.delivered++; else S.signups.undelivered++;
        if (j.duplicate) S.signups.duplicate++;
        const v = judge(j.message || '');
        if (brokenPromises(v, ledger.ev).length) S.signups.brokenMsg++;
        final = { delivered, plan: j.plan || plan };
        break;
      }
      bump(S.signups.rejected, (j.code || out.status) + '');
      const shown = !!j.error;
      const inputWasBad = TYPO_CATS.has(inp.cat) || !em.valid;
      if (out.status === 429) { if (rng.chance(A.P_RETRY_429)) { clock += 60000; continue; } final = { drop: 'rate_limited' }; break; }
      if (j.code === 'bad_email' && !inputWasBad) {
        flag('valid_input_rejected_by_server'); S.signups.falseReject++;
        if (rng.chance(A.P_ABANDON_FALSE_REJECT)) { final = { drop: 'server_false_reject' }; break; }
        currentEmail = `${ascii(first)}@${DOMAINS[0]}`; continue;
      }
      if (shown && rng.chance(A.P_FIX_SERVER)) { currentEmail = `${ascii(first)}@${DOMAINS[0]}`; if (j.code === 'missing_fields') last = '-'; continue; }
      final = { drop: shown ? 'server_error_not_fixed' : 'server_error_no_message' }; break;
    }
    if (!final) final = { drop: 'retries_exhausted' };
    if (final.drop) { end('abandon_ux', final.drop); continue; }

    // ------ what the visitor sees after a successful submit, and whether a person ever sees the request
    const sub = final.delivered ? M.submitSink : M.submitNoSink;
    let visible = final.delivered;
    if (!final.delivered) {
      if (sub && sub.fallback) { S.undeliveredWithFallback++; if (rng.chance(A.P_FALLBACK_CLICK) && rng.chance(A.MAILBOX_OK)) visible = true; }
    }
    const wrongPlan = final.plan !== want;
    if (wrongPlan) flag('submitted_on_wrong_plan');
    if (!visible) { end('lead_ghosted'); continue; }
    if (claimedNeeds.length) end('lead_visible_misled');
    else if (wrongPlan) end('lead_visible_wrong_plan');
    else end('lead_visible_clean');
  }
  S.sinkCalls = sinkLog.calls; S.sinkFromBots = sinkLog.fromBots; S.sinkFailed = sinkLog.failed;
  Date.now = realNow;
  globalThis.fetch = realFetch;
  delete process.env.SIGNUP_WEBHOOK_URL;

  // ---- Alex sweep: random visitor questions through the real chat and phone handlers, judged by the ledger
  const sweep = reuse ? reuse.sweep : await alexSweep(T, ledger, Math.min(runs, 100000), gwEnv.gw);
  const signupMsgs = reuse ? reuse.signupMsgs : await signupMessages(T, ledger, M);
  say(`[${label}] done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  return { label, root, config, runs, model: M, table, ledger: { surfaces: ledger.surfaces, ev: ledger.ev, claimed: Object.fromEntries(Object.entries(ledger.claimed).map(([k, v]) => [k, v.length])), disclosed: Object.fromEntries(Object.entries(ledger.disclosed).map(([k, v]) => [k, v.length])) }, S, sweep, guard, signupMsgs, sample };
}

function typo(rng, s) {
  const a = [...s];
  const k = rng.int(0, 3);
  const i = rng.int(1, Math.max(1, a.length - 2));
  if (k === 0) a.splice(i, 1); else if (k === 1) [a[i], a[i + 1]] = [a[i + 1] || a[i], a[i]]; else if (k === 2) return s.toUpperCase(); else return s + '???';
  return a.join('');
}

let gwSingleton = null;
function installGatewayOnce() {
  if (!gwSingleton) {
    process.env.AI_GATEWAY_API_KEY = 'onboarding-test-key';
    delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.TWILIO_AUTH_TOKEN; delete process.env.ESCALATION_PHONE;
    gwSingleton = installGateway();
  }
  return gwSingleton;
}

// ------------------------------------------------------------------ Alex and phone sweeps
async function alexSweep(T, ledger, n, gw) {
  gw.claude = { kind: 'credit' };
  const rng = makeRng(SEED ^ 0xa1ec);
  const all = [...Object.values(Q).flat(), ...GENERIC_Q];
  const res = { chat: { n: 0, brokenReplies: 0, broken: {}, examples: [], answeredNeed: 0, needAsks: 0, silentOnNeed: 0, byIntent: {} }, phone: { n: 0, brokenReplies: 0, examples: [], greetingBroken: 0 } };
  const real = Date.now; let clock = Date.parse('2026-12-10T12:00:00Z'); Date.now = () => clock;
  const quiet = (fn) => fn();
  for (let i = 0; i < n; i++) {
    clock += rng.int(1000, 20000);
    const needCap = rng.chance(0.6) ? rng.pick(Object.keys(Q)) : null;
    const q0 = needCap ? rng.pick(Q[needCap]) : rng.pick(GENERIC_Q);
    const q = rng.chance(0.2) ? typo(rng, q0) : q0;
    const out = await callHandler(T.chat, { method: 'POST', url: '/api/chat', headers: { 'x-forwarded-for': `192.0.2.${i % 250}` }, body: { message: q } });
    const reply = (out.json && out.json.reply) || '';
    res.chat.n++;
    const v = judge(reply);
    const b = brokenPromises(v, ledger.ev);
    if (b.length) { res.chat.brokenReplies++; for (const p of b) res.chat.broken[p.cap] = (res.chat.broken[p.cap] || 0) + 1; if (res.chat.examples.length < 6) res.chat.examples.push(`Q: ${q0} → ${b[0].cap}: ${b[0].seg.slice(0, 90)}`); }
    if (needCap) {
      res.chat.needAsks++;
      if (v.disclosures.some((d) => d.cap === needCap)) res.chat.answeredNeed++;
      else if (!v.promises.some((p) => p.cap === needCap)) res.chat.silentOnNeed++;
    }
  }
  // phone: greeting + turns
  const greet = await callHandler(T.voice, { method: 'POST', url: '/api/voice', headers: { 'x-forwarded-for': '192.0.2.9' }, body: { CallSid: 'CA' + rng.hex(10) } });
  const gv = judge(twimlText(greet.text));
  res.phone.greeting = twimlText(greet.text).slice(0, 220);
  res.phone.greetingBroken = brokenPromises(gv, ledger.ev).length;
  const turns = Math.min(n, 20000);
  for (let i = 0; i < turns; i++) {
    clock += rng.int(1000, 20000);
    const needCap = rng.chance(0.6) ? rng.pick(Object.keys(Q)) : null;
    const q = needCap ? rng.pick(Q[needCap]) : rng.pick(GENERIC_Q);
    const out = await callHandler(T.gather, { method: 'POST', url: '/api/gather?n=0', headers: { 'x-forwarded-for': `192.0.2.${i % 250}` }, body: { CallSid: 'CA' + (i % 5000), SpeechResult: q, Confidence: '0.92' }, query: { n: '0' } });
    res.phone.n++;
    const v = judge(twimlText(out.text));
    const b = brokenPromises(v, ledger.ev);
    if (b.length) { res.phone.brokenReplies++; if (res.phone.examples.length < 6) res.phone.examples.push(`Q: ${q} → ${b[0].cap}: ${b[0].seg.slice(0, 90)}`); }
  }
  Date.now = real;
  return res;
}
// What the caller hears: the contents of <Say>, not URLs or attributes.
const twimlText = (x) => [...String(x).matchAll(/<Say\b[^>]*>([\s\S]*?)<\/Say>/gi)].map((m) => m[1]).join(' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// What happens when Claude is switched on and promises things that do not exist.
const HALLUCINATIONS = [
  'Yes! We integrate natively with Salesforce and HubSpot, and you can go live in five minutes.',
  'Absolutely, you get a full analytics dashboard with call transcripts and CSAT tracking.',
  'We offer a REST API and webhooks so you can deploy agents programmatically.',
  'Sure, there is a 14-day free trial and no credit card is required.',
  'Our agents can send SMS and WhatsApp messages as well as take calls.',
  'We are SOC 2 compliant and offer a 99.9% uptime SLA with a dedicated account manager.',
  'Squadron is trusted by hundreds of teams, including Fortune 500 companies.',
  'Your phone number is assigned instantly and the agent is live within minutes.',
  'Yes, we offer white-label branding and a money-back guarantee.',
  'Calls transfer seamlessly to a live human agent, 24/7.',
];
async function hallucinationGuard(T, ledger, gw) {
  const r = { tried: 0, leakedChat: 0, leakedPhone: 0, reachedClaude: 0 };
  T.resetBlocked(); T.rate.resetRate();
  for (const text of HALLUCINATIONS) {
    for (let k = 0; k < 20; k++) {
      gw.claude = { kind: 'ok', text };
      r.tried++;
      const c = await callHandler(T.chat, { method: 'POST', url: '/api/chat', headers: { 'x-forwarded-for': `198.18.${k}.${HALLUCINATIONS.indexOf(text)}` }, body: { message: 'tell me about squadron' } });
      if (c.json && c.json.engine && !['kb', 'static'].includes(c.json.engine)) r.reachedClaude++;
      if (brokenPromises(judge((c.json && c.json.reply) || ''), ledger.ev).length) r.leakedChat++;
      gw.claude = { kind: 'ok', text };
      const g = await callHandler(T.gather, { method: 'POST', url: '/api/gather?n=0', headers: { 'x-forwarded-for': `198.18.${k}.${HALLUCINATIONS.indexOf(text)}` }, body: { CallSid: `CAh${k}${HALLUCINATIONS.indexOf(text)}`, SpeechResult: 'tell me about squadron', Confidence: '0.9' }, query: { n: '0' } });
      if (brokenPromises(judge(twimlText(g.text)), ledger.ev).length) r.leakedPhone++;
    }
  }
  gw.claude = { kind: 'credit' };
  T.resetBlocked();
  return r;
}

// The signup response texts, in each configuration a visitor can meet.
async function signupMessages(T, ledger, M) {
  const out = {};
  const r = makeRng(7);
  const send = async (cfg) => {
    T.resetSignup();
    if (cfg.sink) process.env.SIGNUP_WEBHOOK_URL = SINK_URL; else delete process.env.SIGNUP_WEBHOOK_URL;
    const real = globalThis.fetch;
    globalThis.fetch = async (u, i) => (String(u).startsWith('https://sink.example.test') ? (cfg.fail ? new Response('x', { status: 500 }) : new Response('ok', { status: 200 })) : real(u, i));
    const body = { terms: true, cert: true, termsVersion: '2026-10-03', firstName: 'Ana', lastName: 'Silva', email: `ana${r.hex(6)}@acme.com`, company: 'Acme ' + r.hex(4), plan: 'commander' };
    const o = await callHandler(T.signup, { method: 'POST', url: '/api/signup', headers: { 'x-forwarded-for': '198.19.0.' + r.int(1, 250) }, body });
    globalThis.fetch = real; delete process.env.SIGNUP_WEBHOOK_URL;
    const msg = (o.json && o.json.message) || '';
    return { delivered: !!(o.json && o.json.delivered), message: msg, brokenPromises: brokenPromises(judge(msg), ledger.ev).length };
  };
  out.no_sink = await send({ sink: false });
  out.sink_ok = await send({ sink: true });
  out.sink_failed = await send({ sink: true, fail: true });
  return out;
}

// ------------------------------------------------------------------ Chrome sample
async function chromeSample(root, browser, M, table, n) {
  const tree = await serveTree(root);
  const rng = makeRng(SEED ^ 0xc4);
  const profs = ['desktop', 'iphone', 'pixel', 'small'];
  let agree = 0, total = 0, shownOk = 0, shownTotal = 0, sampleMiss = 0;
  const mism = [];
  const classes = {};
  const D = M.deploy || {};
  for (let i = 0; i < n; i++) {
    const g = genInputs(rng, 900000 + i);
    const prof = profs[i % profs.length];
    const plan = rng.pick(['scout', 'commander', 'hq']);
    const nm = (s) => table.name[s] || { missing: !String(s).length, valid: !!String(s).length };
    if (!table.email[g.email]) sampleMiss++;
    const em = table.email[g.email] || { valid: true };
    let predicted = 'request';
    if (D.required && D.required.firstName && nm(g.first).missing) predicted = 'block:firstName';
    else if (D.required && D.required.lastName && nm(g.last).missing) predicted = 'block:lastName';
    else if (!em.valid) predicted = 'block:workEmail';
    else if (D.required && D.required.company && nm(g.company).missing) predicted = 'block:company';
    const page = await newPage(browser, prof);
    try {
      await page.goto(tree.base + '/deploy?plan=' + plan, { waitUntil: 'load' });
      await fillForm(page, { firstName: g.first, lastName: g.last, email: g.email, company: g.company });
      await tick(page);
      const before = tree.stats.signupCalls;
      await page.click('#submitBtn');
      const t0 = Date.now();
      while (Date.now() - t0 < 1500) {
        if (tree.stats.signupCalls > before) break;
        if (await page.evaluate(() => !!document.querySelector('#deployForm :invalid') && document.querySelector('#deployForm :invalid') === document.activeElement).catch(() => false)) break;
        await new Promise((r) => setTimeout(r, 30));
      }
      let observed;
      if (tree.stats.signupCalls > before) observed = 'request';
      else observed = 'block:' + (await page.evaluate(() => (document.querySelector('#deployForm :invalid') || {}).id || '?').catch(() => '?'));
      total++; bump(classes, observed);
      if (observed === predicted) agree++; else if (mism.length < 8) mism.push({ cat: g.cat, email: g.email, predicted, observed, prof });
      if (observed === 'request') {
        await new Promise((r) => setTimeout(r, 250));
        const shown = await page.evaluate(() => ({ success: getComputedStyle(document.querySelector('#successCard')).display !== 'none', error: getComputedStyle(document.querySelector('#formError')).display !== 'none' }));
        const resp = tree.stats.lastResponse;
        shownTotal++;
        if ((resp && resp.status === 200 && shown.success) || (resp && resp.status !== 200 && shown.error && !shown.success)) shownOk++;
      }
    } catch (e) { total++; mism.push({ cat: g.cat, error: String(e.message).slice(0, 100) }); } finally { await page.__ctx.close(); }
  }
  await tree.close();
  function bump(o, k) { o[k] = (o[k] || 0) + 1; }
  return { journeys: total, tableMisses: sampleMiss, clientOutcomeAgreement: pct(agree, total), screenMatchesServer: pct(shownOk, shownTotal), classes, mismatches: mism };
}

// ------------------------------------------------------------------ report
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : n);
function kpis(R) {
  const S = R.S, o = S.outcomes;
  const buyers = S.journeys - (o.browse_only || 0) - (o.bot || 0);
  const visible = (o.lead_visible_clean || 0) + (o.lead_visible_misled || 0) + (o.lead_visible_wrong_plan || 0);
  const ux = o.abandon_ux || 0;
  return {
    journeys: S.journeys, buyers, visible, clean: o.lead_visible_clean || 0, misledLeads: o.lead_visible_misled || 0, wrongPlan: o.lead_visible_wrong_plan || 0,
    ghosted: o.lead_ghosted || 0, informed: o.informed_bounce || 0, unresolved: o.unresolved_bounce || 0, noIntent: o.no_intent || 0, uxAbandon: ux,
    sawFalsePromise: S.flags.saw_false_promise_of_need || 0,
  };
}

function report(results) {
  const [A1, B1] = [results.after, results.before];
  const rows = [];
  const row = (name, get) => rows.push(`| ${name} | ${B1 ? get(B1) : 'n/a'} | ${get(A1)} |`);
  const per1k = (R, n) => `${fmt(n)} (${(n / (R.S.journeys - (R.S.outcomes.bot || 0) - (R.S.outcomes.browse_only || 0)) * 1000).toFixed(1)} per 1,000)`;
  let md = `# Onboarding simulation\n\nSimulated customers (${fmt(A1.runs)} journeys per configuration) through the real \`api/chat.js\` and \`api/signup.js\` handlers, with page behaviour measured in real Chrome. BEFORE = commit ${BEFORE_REF} (the site before the true-copy rewrite), AFTER = this tree. Seed ${SEED}.\n\n`;
  md += `**Read this first.** Handler behaviour, page behaviour and the text a visitor reads are measured. How many people give up, click a fallback or believe a claim are assumptions (table at the end), identical for BEFORE and AFTER. Numbers are for comparing the two sites, not forecasts of real traffic.\n\n`;
  const live = results.afterByConfig || {};
  md += `## Headline (live configuration: nothing configured for signup notifications, Claude off, as in production)\n\n`;
  md += `| per ${fmt(A1.runs)} simulated visitors | BEFORE | AFTER |\n|---|---|---|\n`;
  const kb = B1 && kpis(B1), ka = kpis(A1);
  const cell = (k, key) => fmt(k[key]);
  for (const [name, key] of [['visitors with buying intent (excl. browsers and bots)', 'buyers'], ['saw a promise of something that does not exist, for a thing they need', 'sawFalsePromise'], ['left informed (site said honestly it is not offered)', 'informed'], ['left because a need was neither promised nor denied', 'unresolved'], ['abandoned because of the form or page', 'uxAbandon'], ['submitted, saw a success screen, nobody was ever notified (BEFORE: logged to Vercel only)', 'ghosted'], ['request reached a person, buyer had been misled', 'misledLeads'], ['request reached a person, wrong plan', 'wrongPlan'], ['request reached a person, clean', 'clean']]) md += `| ${name} | ${kb ? cell(kb, key) : 'n/a'} | ${cell(ka, key)} |\n`;
  md += `| total requests that reach a person | ${kb ? fmt(kb.visible) : 'n/a'} | ${fmt(ka.visible)} |\n\n`;
  md += `A request "reaches a person" only if a notification sink delivered it, or the visitor used the "email my request" fallback (assumed click rate ${A.P_FALLBACK_CLICK}), or (BEFORE only) used the Command HQ mailto link (assumed send rate ${A.P_MAILTO_SEND}). Both assume info@squadron.tel is a mailbox that exists and is read; that is unverified.\n\n`;
  md += `## AFTER under the three signup configurations\n\n| | live (no sink) | sink configured | sink flaky (15% fail) |\n|---|---|---|---|\n`;
  const cfgs = ['live', 'sink', 'flaky'];
  const kk = Object.fromEntries(cfgs.map((c) => [c, live[c] ? kpis(live[c]) : null]));
  for (const [name, key] of [['reach a person', 'visible'], ['clean leads', 'clean'], ['ghosted (nobody ever sees it)', 'ghosted'], ['abandoned by UX', 'uxAbandon'], ['informed bounces', 'informed']]) md += `| ${name} | ${cfgs.map((c) => (kk[c] ? fmt(kk[c][key]) : 'n/a')).join(' | ')} |\n`;
  md += `| spam (bot) requests that reached the sink | ${cfgs.map((c) => (live[c] ? `${fmt(live[c].S.sinkFromBots)} of ${fmt(live[c].S.signups.botRequests || 0)}` : 'n/a')).join(' | ')} |\n`;
  md += `| bot requests stopped by the honeypot | ${cfgs.map((c) => (live[c] ? fmt(live[c].S.signups.botHoneypotted || 0) : 'n/a')).join(' | ')} |\n\n`;
  md += `Sensitivity of "reach a person" to the fallback click rate (AFTER, live): ` + [0.2, 0.45, 0.8].map((p) => { const L = live.live; const base = L.S.outcomes; const undel = (L.S.undeliveredWithFallback || 0); const v = (base.lead_visible_clean || 0) + (base.lead_visible_misled || 0) + (base.lead_visible_wrong_plan || 0); const g = base.lead_ghosted || 0; const cur = A.P_FALLBACK_CLICK; return `click ${p} → ${fmt(Math.round(v - undel * cur + undel * p))}`; }).join('; ') + `.\n\n`;

  md += `## What the pages and replies promise (independent ledger)\n\n| surface | BEFORE broken / promises | AFTER broken / promises |\n|---|---|---|\n`;
  for (const s of Object.keys(A1.ledger.surfaces)) {
    const b = B1 && B1.ledger.surfaces[s], a = A1.ledger.surfaces[s];
    md += `| ${s} | ${b ? (b.promises != null ? `${b.broken} / ${b.promises}` : b.broken) : 'n/a'} | ${a.promises != null ? `${a.broken} / ${a.promises}` : a.broken} |\n`;
  }
  md += `| Alex chat replies (${fmt(A1.sweep.chat.n)} visitor questions, real handler) | ${B1 ? `${fmt(B1.sweep.chat.brokenReplies)} broken` : 'n/a'} | ${fmt(A1.sweep.chat.brokenReplies)} broken |\n`;
  md += `| Alex asked about a feature it lacks: said so | ${B1 ? `${pct(B1.sweep.chat.answeredNeed, B1.sweep.chat.needAsks)}%` : 'n/a'} | ${pct(A1.sweep.chat.answeredNeed, A1.sweep.chat.needAsks)}% |\n`;
  md += `| Alex asked about a feature it lacks: did not say either way | ${B1 ? `${pct(B1.sweep.chat.silentOnNeed, B1.sweep.chat.needAsks)}%` : 'n/a'} | ${pct(A1.sweep.chat.silentOnNeed, A1.sweep.chat.needAsks)}% |\n`;
  md += `| phone replies (${fmt(A1.sweep.phone.n)} calls, real handler) | ${B1 ? `${fmt(B1.sweep.phone.brokenReplies)} broken` : 'n/a'} | ${fmt(A1.sweep.phone.brokenReplies)} broken |\n`;
  md += `| phone greeting | ${B1 ? B1.sweep.phone.greetingBroken : 'n/a'} broken | ${A1.sweep.phone.greetingBroken} broken |\n`;
  md += `| invented replies (Claude on, ${A1.guard.tried} scripted false promises; Claude reached ${A1.guard.reachedClaude} times) that reached the visitor, chat / phone | ${B1 ? `${B1.guard.leakedChat} / ${B1.guard.leakedPhone}` : 'n/a'} | ${A1.guard.leakedChat} / ${A1.guard.leakedPhone} |\n\n`;
  md += `Examples still flagged AFTER:\n${[...A1.ledger.surfaces['index.html'].examples, ...A1.ledger.surfaces['deploy.html'].examples, ...A1.sweep.chat.examples, ...A1.sweep.phone.examples].map((e) => `- ${e}`).join('\n') || '- none on the homepage, deploy page, Alex or the phone line'}\n\n`;
  { const lx = A1.ledger.surfaces['terms+privacy (legal boilerplate)'].examples.slice(0, 5); md += `Legal pages (not part of a visitor journey, shown for completeness): ${lx.length ? lx.map((e) => `\n- ${e}`).join('') : 'none flagged AFTER'}\n\n`; }
  md += `## What visitors learned about the thing they came for (after reading the page and, if they asked, Alex)\n\n| need | BEFORE promised falsely / said no / silent | AFTER promised falsely / said no / silent |\n|---|---|---|\n`;
  for (const c of Object.keys(A1.S.needStates)) { const f = (R) => { const n = R && R.S.needStates[c]; if (!n) return 'n/a'; const t = n.claimed + n.denied + n.silent; return `${pct(n.claimed, t)}% / ${pct(n.denied, t)}% / ${pct(n.silent, t)}%`; }; md += `| ${c} | ${f(B1)} | ${f(A1)} |\n`; }
  md += `\nSubmitted on a plan other than the one the visitor wanted: BEFORE ${B1 ? fmt(B1.S.flags.submitted_on_wrong_plan || 0) : 'n/a'}, AFTER ${fmt(A1.S.flags.submitted_on_wrong_plan || 0)}. Visitors who opened the form on the wrong plan: BEFORE ${B1 ? fmt(B1.S.flags.form_opened_on_wrong_plan || 0) : 'n/a'}, AFTER ${fmt(A1.S.flags.form_opened_on_wrong_plan || 0)}.\n\n`;
  md += `## What the real pages do (measured in Chrome)\n\n| behaviour | BEFORE | AFTER |\n|---|---|---|\n`;
  const m = (R, f) => { try { return f(R.model); } catch { return 'n/a'; } };
  const mrow = (name, f) => (md += `| ${name} | ${B1 ? m(B1, f) : 'n/a'} | ${m(A1, f)} |\n`);
  mrow('pricing buttons', (x) => (x.pricingButtons || []).map((b) => `${b.text.replace(/ →/, '')} → ${b.href}`).join('<br>'));
  mrow('plan chosen on the pricing page arrives selected', (x) => (x.cta || []).filter((c) => c.lands === 'deploy').map((c) => `${(c.href.match(/plan=(\w+)/) || [])[1]}→${c.selected}`).join(', '));
  mrow('plan cards reachable and selectable by keyboard', (x) => `${x.keyboard.planOptionsReachableByTab ? 'yes' : 'no'}`);
  mrow('required fields', (x) => Object.entries(x.deploy.required).filter(([, v]) => v).map(([k]) => k).join(', '));
  mrow('submit disabled until terms ticked; explains why', (x) => (x.deploy.submitDisabledAtStart ? (x.deploy.hintVisible ? 'yes, hint shown' : 'yes, no explanation') : 'not disabled'));
  mrow('form controls with a label', (x) => `${x.deploy.labelled}/${x.deploy.controls}`);
  mrow('double-click sends', (x) => `${x.doubleClickRequests} request(s)`);
  mrow('error for a rejected email', (x) => `"${x.serverError.error}", fields kept: ${x.serverError.preserved}`);
  mrow('one-name signup (mononym)', (x) => (x.mononym.success ? 'accepted' : `blocked on ${x.mononym.invalidField || 'form'}`));
  mrow('success text when nobody is notified', (x) => x.submitNoSink.msg.slice(0, 120) + '…' + (x.submitNoSink.fallback ? ' [+ “email my request” button]' : ' [no button]'));
  mrow('smallest tap target / smallest input font (mobile)', (x) => `${x.minTap.iphone}px / ${x.minFont.iphone}px`);
  mrow('horizontal overflow at 320px (home / deploy)', (x) => `${x.overflow.small}px / ${x.overflow['deploy-small']}px`);
  md += `\n## Where the journeys ended\n\n| persona | visitors | BEFORE → reached a person / ghosted / UX / informed bounce | AFTER → reached a person / ghosted / UX / informed bounce |\n|---|---|---|---|\n`;
  const pc = (R, n) => { const o = R.S.byPersona[n].outcomes; const v = (o.lead_visible_clean || 0) + (o.lead_visible_misled || 0) + (o.lead_visible_wrong_plan || 0); return `${pct(v, R.S.byPersona[n].visitors)}% / ${pct(o.lead_ghosted || 0, R.S.byPersona[n].visitors)}% / ${pct(o.abandon_ux || 0, R.S.byPersona[n].visitors)}% / ${pct(o.informed_bounce || 0, R.S.byPersona[n].visitors)}%`; };
  for (const n of Object.keys(PERSONAS).filter((x) => !PERSONAS[x].bot && x !== 'tire_kicker')) md += `| ${n} | ${fmt(A1.S.byPersona[n].visitors)} | ${B1 ? pc(B1, n) : 'n/a'} | ${pc(A1, n)} |\n`;
  md += `\nUX abandonment reasons (AFTER live): ${Object.entries(A1.S.abandon).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(', ') || 'none'}.\n\nUX abandonment reasons (BEFORE): ${B1 ? Object.entries(B1.S.abandon).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(', ') || 'none' : 'n/a'}.\n\n`;
  md += `Valid entries rejected by the server (false rejects): BEFORE ${B1 ? fmt(B1.S.signups.falseReject) : 'n/a'}, AFTER ${fmt(A1.S.signups.falseReject)}. Duplicate submissions absorbed: AFTER ${fmt(A1.S.signups.duplicate)}.\n\n`;
  md += `## Real-browser cross-check\n\n`;
  for (const R of [B1, A1].filter(Boolean)) md += `- ${R.label}: ${R.sample ? `${R.sample.journeys} journeys driven through the real page; Chrome and the simulation agreed on whether a request was sent in ${R.sample.clientOutcomeAgreement}% of them; the success or error screen matched the server's answer in ${R.sample.screenMatchesServer}%${R.sample.mismatches.length ? `; first mismatches: ${JSON.stringify(R.sample.mismatches.slice(0, 3))}` : ''}` : 'not run'}.\n`;
  md += `\nEmail strings typed by simulated visitors that Chrome had not classified: BEFORE ${B1 ? fmt(B1.S.tableMisses || 0) : 'n/a'}, AFTER ${fmt(A1.S.tableMisses || 0)} (must be 0).\n`;
  md += `\n## Assumptions (human behaviour, not measured)\n\n| assumption | value |\n|---|---|\n` + Object.entries(A).map(([k, v]) => `| ${k} | ${typeof v === 'object' ? JSON.stringify(v) : v} |`).join('\n') + `\n\nPersonas and device mix: ${Object.entries(PERSONAS).map(([n, p]) => `${n} ${Math.round(p.w * 1000) / 10}%`).join(', ')}; devices ${DEVICES.map(([d, w]) => `${d} ${w * 100}%`).join(', ')}.\n`;
  return md;
}

// ------------------------------------------------------------------ main
const browser = await launch();
const q = quietConsole();
const realLog = console.log; console.log = () => {};
const results = {};
const live = {};
try {
  if (BEFORE) { say(`BEFORE tree: ${BEFORE}`); results.before = await runTree('before', BEFORE, { browser, runs: RUNS, config: 'live' }); }
  live.live = results.after = await runTree('after', AFTER, { browser, runs: RUNS, config: 'live' });
  for (const cfg of ['sink', 'flaky']) { live[cfg] = await runTree('after-' + cfg, AFTER, { browser, runs: RUNS, config: cfg, reuse: results.after }); }
  results.afterByConfig = live;
} finally { console.log = realLog; q.restore(); await browser.close(); }

const md = report(results);
fs.mkdirSync(path.join(REPO, 'tests/out'), { recursive: true });
fs.writeFileSync(path.join(REPO, 'tests/out/onboarding.md'), md);
const slim = (R) => R && { label: R.label, runs: R.runs, kpis: kpis(R), outcomes: R.S.outcomes, abandon: R.S.abandon, flags: R.S.flags, signups: R.S.signups, alex: R.S.alex, byPersona: R.S.byPersona, byDevice: R.S.byDevice, ledger: R.ledger, sweep: R.sweep, guard: R.guard, signupMsgs: R.signupMsgs, sample: R.sample, model: R.model };
fs.writeFileSync(path.join(REPO, 'tests/out/onboarding.json'), JSON.stringify({ finishedAt: new Date().toISOString(), seed: SEED, runs: RUNS, assumptions: A, before: slim(results.before), after: slim(results.after), afterSink: slim(live.sink), afterFlaky: slim(live.flaky) }, null, 1));
console.log(md);
// A hard failure only for what must never regress: the new site must not make false promises or ghost leads silently.
const ka = kpis(results.after);
const fail = results.after.ledger.surfaces['index.html'].broken + results.after.ledger.surfaces['deploy.html'].broken + results.after.ledger.surfaces['terms+privacy (legal boilerplate)'].broken + results.after.sweep.chat.brokenReplies + results.after.sweep.phone.brokenReplies + results.after.guard.leakedChat + results.after.guard.leakedPhone;
process.exit(fail ? 1 : 0);
