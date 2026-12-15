// api/bug.js — POST a bug report (with an optional screenshot) from the Squadron widget.
// Only tenants that turned bug reports on (tenant.bugs) can use it; the origin must be one
// the tenant allows. See lib/bugs.js for what is kept and where it goes.

import { findTenant, originAllowed } from './_tenants.js';
import { validateReport, saveReport, logReport, storeConfigured } from '../lib/bugs.js';
import { limited, clientIp } from '../lib/rate.js';

export const config = { api: { bodyParser: { sizeLimit: '3mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  const origin = req.headers && req.headers.origin;
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    return res.status(200).end();
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const tenant = findTenant(body.key);
  if (!tenant || !tenant.bugs) return res.status(401).json({ error: 'Bug reports are not turned on for this key.' });
  if (origin) {
    if (!originAllowed(tenant, origin)) return res.status(403).json({ error: 'This key is not allowed on this site.' });
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  // Hidden field a person never fills in: quietly accept and drop what a bot posts.
  if (typeof body.website === 'string' && body.website.trim()) return res.status(200).json({ ok: true, id: 'ignored', stored: false });
  if (limited('bug:' + clientIp(req), 6, 10 * 60 * 1000)) return res.status(429).json({ error: 'Too many reports from this connection. Please wait a few minutes.', code: 'rate_limited' });

  const v = validateReport(body);
  if (!v.ok) return res.status(400).json({ error: v.error });

  const stored = storeConfigured() ? await saveReport(v.report, v.shot) : false;
  logReport(v.report, tenant.id, stored);
  return res.status(200).json({ ok: true, id: v.report.id, stored });
}
