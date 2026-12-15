// api/bugs.js — read back the bug reports filed through the widget (the team's inbox).
//
//   GET /api/bugs               latest reports (newest first)
//   GET /api/bugs?id=<id>       one report
//   GET /api/bugs?id=<id>&shot=1  its screenshot
//
// Reports can hold a visitor's email address and a picture of their screen, so this answers ONLY on
// a *.vercel.app address of this project. Vercel Authentication protects those addresses (team members
// only), while the public domains squadron.tel and www.squadron.tel are refused here.

import { listReports, readReport, readShot, storeConfigured } from '../lib/bugs.js';

export function protectedHost(host) {
  return /^[a-z0-9-]+\.vercel\.app(:\d+)?$/i.test(String(host || ''));
}

export default async function handler(req, res, deps = {}) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!protectedHost(req.headers && req.headers.host)) {
    return res.status(404).json({ error: 'Open the bug inbox on squadron-tel.vercel.app while signed in to Vercel. It is not served on the public domain.' });
  }
  if (!storeConfigured(deps.env)) return res.status(200).json({ configured: false, reports: [] });
  try {
    const q = req.query || {};
    if (q.id && q.shot) {
      const shot = await readShot(String(q.id), deps);
      if (!shot) return res.status(404).json({ error: 'No screenshot.' });
      res.setHeader('Content-Type', shot.type);
      res.setHeader('Content-Disposition', 'inline');
      return res.status(200).send(shot.bytes);
    }
    if (q.id) {
      const r = await readReport(String(q.id), deps);
      return r ? res.status(200).json(r) : res.status(404).json({ error: 'No such report.' });
    }
    const reports = await listReports(deps);
    return res.status(200).json({ configured: true, reports: reports || [] });
  } catch (e) {
    return res.status(500).json({ error: 'Could not read the bug store.' });
  }
}
