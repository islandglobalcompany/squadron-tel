// lib/bugs.js — bug reports filed from the Squadron widget (with an optional screenshot).
//
// What is kept: the visitor's description, an optional reply email, the page address
// (the widget strips everything after "?" and "#"), browser, window size, up to five recent
// page error messages and, if the visitor attached one, a screenshot they saw before sending.
//
// Where it goes:
//   1. Always: one line in the Vercel runtime logs (no email address, no screenshot).
//   2. If a Vercel Blob store is connected to this project (BLOB_READ_WRITE_TOKEN): a private
//      JSON file and the screenshot, readable only through /api/bugs on a *.vercel.app address,
//      which Vercel Authentication protects.
// If neither stored copy exists the API says so (stored:false) and the widget tells the
// visitor to email the report instead. Nothing here ever claims a report was saved when it was not.

import { randomBytes } from 'node:crypto';

export const LIMITS = {
  description: 2000,
  email: 200,
  page: 300,
  ua: 300,
  errors: 5,
  errorLen: 300,
  screenshotChars: 1_800_000, // data URL length, about 1.3 MB of image
};

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, n);

const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
};

// Decodes a data URL and checks the bytes really are the image type it claims.
export function decodeScreenshot(dataUrl) {
  if (dataUrl == null || dataUrl === '') return { ok: true, shot: null };
  if (typeof dataUrl !== 'string' || dataUrl.length > LIMITS.screenshotChars) return { ok: false, error: 'That screenshot is too large. Please try a smaller one.' };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return { ok: false, error: 'The screenshot must be a JPEG, PNG or WebP image.' };
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length < 16 || !MAGIC[m[1]](bytes)) return { ok: false, error: 'The screenshot could not be read as an image.' };
  return { ok: true, shot: { type: m[1], bytes } };
}

// Returns { ok:true, report, shot } or { ok:false, error }.
export function validateReport(body, now = new Date()) {
  const b = body && typeof body === 'object' ? body : {};
  const description = clean(b.description, LIMITS.description);
  if (description.length < 5) return { ok: false, error: 'Tell us what went wrong. A few words is enough.' };
  const email = clean(b.email, LIMITS.email);
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return { ok: false, error: 'That email address does not look right. Leave it blank if you prefer.' };
  const sh = decodeScreenshot(b.screenshot);
  if (!sh.ok) return sh;
  const errors = (Array.isArray(b.errors) ? b.errors : [])
    .slice(-LIMITS.errors)
    .map((e) => clean(e, LIMITS.errorLen))
    .filter(Boolean);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const id = stamp + '-' + randomBytes(4).toString('hex');
  return {
    ok: true,
    shot: sh.shot,
    report: {
      id,
      receivedAt: now.toISOString(),
      description,
      email: email || null,
      page: clean(b.page, LIMITS.page),
      userAgent: clean(b.ua, LIMITS.ua),
      viewport: clean(b.viewport, 40),
      language: clean(b.lang, 20),
      errors,
      hasScreenshot: !!sh.shot,
    },
  };
}

// ---- Storage (Vercel Blob, private). `blob` is injectable so tests need no network. ----
async function loadBlob() {
  try {
    return await import('@vercel/blob');
  } catch (e) {
    return null;
  }
}

export function storeConfigured(env = process.env) {
  return !!(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID);
}

export async function saveReport(report, shot, { blob, env = process.env } = {}) {
  if (!storeConfigured(env)) return false;
  const b = blob || (await loadBlob());
  if (!b) return false;
  try {
    const rec = { ...report, screenshot: shot ? 'bugs/' + report.id + '.' + (shot.type === 'image/png' ? 'png' : shot.type === 'image/webp' ? 'webp' : 'jpg') : null };
    if (shot) await b.put(rec.screenshot, shot.bytes, { access: 'private', contentType: shot.type, addRandomSuffix: false, allowOverwrite: false });
    await b.put('bugs/' + report.id + '.json', JSON.stringify(rec), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: false });
    return true;
  } catch (e) {
    console.error('[bug-report] store failed', e && e.message);
    return false;
  }
}

export function logReport(report, tenantId, stored) {
  console.error(
    '[bug-report]',
    JSON.stringify({
      id: report.id,
      tenant: tenantId,
      page: report.page,
      description: report.description.slice(0, 300),
      errors: report.errors.length,
      screenshot: report.hasScreenshot,
      stored,
    }),
  );
}

// ---- Reading reports back (api/bugs.js) ----
export async function listReports({ blob, limit = 50 } = {}) {
  const b = blob || (await loadBlob());
  if (!b) return null;
  const out = await b.list({ prefix: 'bugs/', limit: 1000 });
  const names = out.blobs.map((x) => x.pathname).filter((p) => /^bugs\/[0-9TZ]+-[0-9a-f]{8}\.json$/.test(p)).sort().reverse().slice(0, limit);
  const reports = [];
  for (const p of names) {
    const r = await readReport(p.slice(5, -5), { blob: b });
    if (r) reports.push(r);
  }
  return reports;
}

export async function readReport(id, { blob } = {}) {
  if (!/^[0-9TZ]+-[0-9a-f]{8}$/.test(String(id))) return null;
  const b = blob || (await loadBlob());
  if (!b) return null;
  const got = await b.get('bugs/' + id + '.json', { access: 'private' });
  if (!got || !got.stream) return null;
  return JSON.parse(await new Response(got.stream).text());
}

export async function readShot(id, { blob } = {}) {
  const r = await readReport(id, { blob });
  if (!r || !r.screenshot || !/^bugs\/[0-9TZ]+-[0-9a-f]{8}\.(jpg|png|webp)$/.test(r.screenshot)) return null;
  const b = blob || (await loadBlob());
  const got = await b.get(r.screenshot, { access: 'private' });
  if (!got || !got.stream) return null;
  return { type: r.screenshot.endsWith('png') ? 'image/png' : r.screenshot.endsWith('webp') ? 'image/webp' : 'image/jpeg', bytes: Buffer.from(await new Response(got.stream).arrayBuffer()) };
}
