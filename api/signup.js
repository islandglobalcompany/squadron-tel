// /api/signup.js — collect deploy-form requests. Nothing is provisioned automatically:
// the request is logged (Vercel runtime logs) with the clickwrap acceptance record, and
// the response says only what is true.
import { clientIp, limited } from '../lib/rate.js';

const PLANS = new Set(['scout', 'commander', 'hq']);
const VOLUMES = new Set(['under500', '500-2000', '2000-10000', '10000+']);
const USES = new Set(['support', 'sales', 'scheduling', 'other']);
const EMAIL = /^[^\s@<>"'`,;:\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const clean = (s, n) => (typeof s !== 'string' ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (limited('signup:' + clientIp(req), 12)) return res.status(429).json({ error: 'Too many requests. Please try again in a minute.', code: 'rate_limited' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.terms !== true || b.cert !== true || b.termsVersion !== '2026-10-03') {
    return res.status(400).json({ error: 'Please tick both boxes to agree to the Terms of Use and Privacy Policy and to confirm your consents.', code: 'terms_required' });
  }
  const firstName = clean(b.firstName, 60);
  const lastName = clean(b.lastName, 60);
  const email = clean(b.email, 254).toLowerCase();
  const company = clean(b.company, 120);
  if (!firstName || !lastName || !company) return res.status(400).json({ error: 'Please fill in your name and company.', code: 'missing_fields' });
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'Please enter a valid work email.', code: 'bad_email' });
  const plan = PLANS.has(b.plan) ? b.plan : 'scout';
  const callVolume = VOLUMES.has(b.callVolume) ? b.callVolume : '500-2000';
  const useCase = USES.has(b.useCase) ? b.useCase : 'support';

  console.log('[SIGNUP]', JSON.stringify({
    name: `${firstName} ${lastName}`, email, company, callVolume, useCase, plan, ts: clean(b.ts, 40),
    acceptance: {
      version: '2026-10-03', at: new Date().toISOString(), ip: clientIp(req), ua: clean(req.headers['user-agent'], 300), terms: true, cert: true,
      text: 'I am 18 or older and I agree to the Terms of Use (including binding individual arbitration, a class action and jury trial waiver, and a limitation of liability) and the Privacy Policy.',
    },
  }));
  return res.status(200).json({
    ok: true,
    plan,
    message: `Request received. We'll email ${email} with next steps, including the invoice for your first 30-day period (card or bank wire). Nothing is charged automatically.`,
  });
}
