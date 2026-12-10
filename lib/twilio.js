// lib/twilio.js — TwiML helpers, request-signature check and call-state encoding.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const PHONE_VOICE = process.env.PHONE_VOICE || 'Polly.Joanna-Generative';

export function esc(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Twilio signs: base64(HMAC-SHA1(authToken, fullUrl + sorted(key+value...))).
export function validSignature(req, authToken = process.env.TWILIO_AUTH_TOKEN) {
  if (!authToken) return true; // not configured: cannot verify
  const sig = String((req.headers && req.headers['x-twilio-signature']) || '');
  if (!sig) return false;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const url = `https://${host}${req.url}`;
  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const expected = createHmac('sha1', authToken).update(data).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Escalation target. Returns E.164 or null. Rejects unset values and 555 fiction numbers.
export function escalationNumber(raw = process.env.ESCALATION_PHONE) {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, '');
  let e164 = null;
  if (d.length === 10) e164 = '+1' + d;
  else if (d.length === 11 && d[0] === '1') e164 = '+' + d;
  else if (d.length >= 11 && d.length <= 15) e164 = '+' + d;
  if (!e164) return null;
  if (/^\+1\d{3}555\d{4}$/.test(e164)) return null;
  return e164;
}

// Compact conversation memory carried in the webhook URL (no database needed).
// Twilio rejects webhook URLs over 4000 characters, so the encoded state is kept well under
// that: drop the oldest turns first, then shorten what is left, then give up memory entirely.
export const MAX_STATE_CHARS = 1500;
export function encodeHistory(turns, max = MAX_STATE_CHARS) {
  const b64 = (t) => Buffer.from(JSON.stringify(t)).toString('base64url');
  let t = (turns || []).slice(-4).map(([u, a]) => [String(u).slice(0, 140), String(a).slice(0, 160)]);
  let enc = b64(t);
  while (enc.length > max && t.length > 1) {
    t = t.slice(1);
    enc = b64(t);
  }
  if (enc.length > max) {
    t = t.map(([u, a]) => [u.slice(0, 40), a.slice(0, 40)]);
    enc = b64(t);
  }
  return enc.length > max ? '' : enc;
}
export function decodeHistory(h) {
  try {
    const t = JSON.parse(Buffer.from(String(h || ''), 'base64url').toString('utf8'));
    return Array.isArray(t)
      ? t.slice(-4).filter((x) => Array.isArray(x) && x.length === 2).map(([u, a]) => [String(u).slice(0, 140), String(a).slice(0, 160)])
      : [];
  } catch {
    return [];
  }
}

const HINTS =
  'Squadron, pricing, plans, Scout, Commander, Command HQ, setup, agents, voices, integrations, Salesforce, HubSpot, Zendesk, Zapier, Twilio, billing, human, representative, cancel';

export function say(text, voice = PHONE_VOICE) {
  return `<Say voice="${esc(voice)}" language="en-US">${esc(text)}</Say>`;
}

// Say something, then listen. The Say is nested in Gather so callers can interrupt (barge-in).
export function listen(text, { h = '', n = 0, voice = PHONE_VOICE } = {}) {
  const action = `/api/gather?n=${n}${h ? `&amp;h=${h}` : ''}`;
  const again = `/api/gather?n=${n + 1}&amp;silence=1${h ? `&amp;h=${h}` : ''}`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" action="${action}" method="POST" speechTimeout="auto" speechModel="phone_call" enhanced="true" language="en-US" hints="${esc(HINTS)}">` +
    say(text, voice) +
    `</Gather>` +
    `<Redirect method="POST">${again}</Redirect></Response>`
  );
}

export function hangup(text, voice = PHONE_VOICE) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${say(text, voice)}<Hangup/></Response>`;
}

// Hand off to a person, or take a clear next step if no real number is configured.
export function handoff(text, voice = PHONE_VOICE) {
  const to = escalationNumber();
  if (to) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response>${say(text, voice)}${say('One moment while I connect you.', voice)}<Dial timeout="25">${esc(to)}</Dial>${say("Sorry, nobody picked up. Please email info at squadron dot tel and we'll get right back to you. Goodbye.", voice)}<Hangup/></Response>`;
  }
  return hangup(`${text} Our team can't take calls on this line right now. Please email info at squadron dot tel and a person will get back to you. Goodbye.`, voice);
}
