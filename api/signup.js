// /api/signup.js — collect plan requests from /deploy. Nothing is provisioned automatically.
//
// A request is always written to the Vercel runtime logs (with the clickwrap acceptance
// record) and then sent to every notification sink that is configured:
//   RESEND_API_KEY      email through Resend to SIGNUP_TO (default info@squadron.tel);
//                       SIGNUP_FROM must be an address Resend will send from.
//   Relic's owner alert   emails the owner and adds the request to island.contact/comstat. Always on in production:
//                       it is signed with this deployment's own Vercel identity token, so there is no key to set.
//   SIGNUP_WEBHOOK_URL  a Slack/Discord/Zapier-style incoming webhook (gets {text, content}).
// The response says whether a person was actually notified (`delivered`). When no sink is
// configured, or every sink fails, `delivered` is false and the page offers a one-click
// email to info@squadron.tel instead of promising a reply nobody has been told to send.
import { domainToASCII } from 'node:url';
import { clientIp, limited } from '../lib/rate.js';
import { CONTACT_EMAIL } from '../lib/facts.js';

// The Terms version a visitor ticked. Pages open before the 2026-12-10 rewrite still post the older one, so both are accepted;
// the version is saved with the acceptance record so we know which text was agreed to.
const TERMS_VERSIONS = new Set(['2026-10-03', '2026-12-10']);
const PLANS = new Set(['scout', 'commander', 'hq']);
const PLAN_NAMES = { scout: 'Scout', commander: 'Commander', hq: 'Command HQ' };
const VOLUMES = new Set(['under500', '500-2000', '2000-10000', '10000+']);
const USES = new Set(['support', 'sales', 'scheduling', 'other']);
const EMAIL = /^[^\s@<>"`,;:\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
// Spam and duplicates never reach a person: a filled honeypot is accepted silently (a bot learns
// nothing), the same email+company within 10 minutes is a double submit, and at most 30 requests
// a minute per server instance may notify anyone.
const SEEN = new Map();
const DEDUPE_MS = 10 * 60 * 1000;
const NOTIFY_CAP = 30;
const NOTIFY_WINDOW_MS = 60 * 1000;
export function resetSignupState() { SEEN.clear(); }
const clean = (s, n) => (typeof s !== 'string' ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// People paste "mailto:a@b.com", "Ana <a@b.com>" or "a@b.com." — take the address.
export function normalizeEmail(raw) {
  let e = clean(raw, 320).toLowerCase();
  const angle = e.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angle) e = angle[1];
  e = e.replace(/^mailto:/, '').replace(/[.,;:]+$/, '');
  // Internationalised domains (ana@münchen.de): store and validate the ASCII (punycode) form.
  const at = e.lastIndexOf('@');
  if (at > 0 && /[^\x00-\x7f]/.test(e.slice(at + 1))) { const d = domainToASCII(e.slice(at + 1)); if (d) e = e.slice(0, at + 1) + d; }
  return e.slice(0, 254);
}

export function sinksConfigured(env = process.env) {
  return { email: !!env.RESEND_API_KEY, webhook: !!env.SIGNUP_WEBHOOK_URL };
}

function summary(r) {
  return [
    `New Squadron request: ${r.company} (${PLAN_NAMES[r.plan]})`,
    `Name: ${r.name}`,
    `Email: ${r.email}`,
    `Company: ${r.company}`,
    `Plan: ${PLAN_NAMES[r.plan]}`,
    `Monthly call volume: ${r.callVolume}`,
    `Use case: ${r.useCase}`,
    `Accepted Terms ${r.acceptance.version} at ${r.acceptance.at} from ${r.acceptance.ip}`,
  ].join('\n');
}

async function post(url, init, ms = 5000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
  } finally {
    clearTimeout(t);
  }
}

// Returns the names of the sinks that accepted the request.
export async function notify(record, env = process.env, token = '') {
  const text = summary(record);
  const jobs = [];
  if (env.RESEND_API_KEY) {
    jobs.push(['email', post('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.SIGNUP_FROM || 'Squadron <onboarding@resend.dev>',
        to: [env.SIGNUP_TO || CONTACT_EMAIL],
        reply_to: record.email,
        subject: text.split('\n')[0],
        text,
      }),
    })]);
  }
  if (env.SIGNUP_WEBHOOK_URL) {
    jobs.push(['webhook', post(env.SIGNUP_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
    })]);
  }
  if (token && env.VERCEL_ENV === 'production') {
    jobs.push(['owner', post('https://relic.earth/api/island-alert', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'signup', key: `${record.email}:${record.plan}`, site: 'Squadron', item: `Plan request: ${PLAN_NAMES[record.plan]}`, who: `${record.name}, ${record.company}, ${record.email}, ${record.callVolume} calls a month, ${record.useCase}` }),
    }, 10000)]);
  }
  const settled = await Promise.allSettled(jobs.map(([, p]) => p));
  const ok = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') ok.push(jobs[i][0]);
    else console.error('[SIGNUP-NOTIFY-FAILED]', jobs[i][0], String(r.reason && r.reason.message || r.reason).slice(0, 120));
  });
  return ok;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (limited('signup:' + clientIp(req), 12)) return res.status(429).json({ error: 'Too many requests. Please try again in a minute.', code: 'rate_limited' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.terms !== true || b.cert !== true || !TERMS_VERSIONS.has(b.termsVersion)) {
    return res.status(400).json({ error: 'Please tick both boxes to agree to the Terms of Use and Privacy Policy and to confirm your consents.', code: 'terms_required' });
  }
  const firstName = clean(b.firstName, 60);
  const lastName = clean(b.lastName, 60); // optional: some people have one name
  const email = normalizeEmail(b.email);
  const company = clean(b.company, 120);
  if (!firstName || !company) return res.status(400).json({ error: 'Please fill in your name and company.', code: 'missing_fields' });
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'Please enter a valid work email, like name@yourcompany.com.', code: 'bad_email' });
  // Honeypot: real people never see or fill this field.
  const honey = clean(b.hp_ref, 200);
  if (honey) return res.status(200).json({ ok: true, plan: PLANS.has(b.plan) ? b.plan : 'scout', delivered: false, spam: true, message: `Request received. We'll email ${email} with next steps.` });
  const plan = PLANS.has(b.plan) ? b.plan : 'scout';
  const callVolume = VOLUMES.has(b.callVolume) ? b.callVolume : '500-2000';
  const useCase = USES.has(b.useCase) ? b.useCase : 'support';

  const record = {
    name: `${firstName} ${lastName}`.trim(), email, company, callVolume, useCase, plan, ts: clean(b.ts, 40),
    acceptance: {
      version: b.termsVersion, at: new Date().toISOString(), ip: clientIp(req), ua: clean(req.headers['user-agent'], 300), terms: true, cert: true,
      text: 'I am 18 or older and I agree to the Terms of Use (including binding individual arbitration, a class action and jury trial waiver, and a limitation of liability) and the Privacy Policy.',
    },
  };
  console.log('[SIGNUP]', JSON.stringify(record));
  const now = Date.now();
  for (const [k, v] of SEEN) if (now - v.at > DEDUPE_MS) SEEN.delete(k);
  const key = `${email}|${company.toLowerCase()}`;
  const prior = SEEN.get(key);
  const duplicate = !!(prior && prior.delivered);
  let delivered;
  if (duplicate) {
    // A repeat of a request we already notified about counts as delivered: someone has it.
    delivered = true;
  } else {
    let sent = [];
    if (!limited('signup-notify', NOTIFY_CAP, NOTIFY_WINDOW_MS)) sent = await notify(record, process.env, String(req.headers['x-vercel-oidc-token'] || ''));
    delivered = sent.length > 0;
    SEEN.set(key, { at: now, delivered });
  }
  return res.status(200).json({
    ok: true,
    plan,
    delivered,
    duplicate,
    message: delivered
      ? `Request received. We'll email ${email} with next steps, including the invoice for your first 30-day period (card or bank wire). Nothing is charged automatically.`
      : `Request recorded, but our inbox isn't notified automatically yet. To make sure we see it right away, send it to us with the button below. We'll then email ${email} with next steps and an invoice for your first 30-day period. Nothing is charged automatically.`,
  });
}
