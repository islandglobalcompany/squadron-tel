// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/chat.js';
import { TENANTS, findTenant, answer } from '../api/_tenants.js';

const KEY = Object.keys(TENANTS)[0];
const STATION = 'https://station.tel';

function call({ method = 'POST', body, query, origin } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  const req = { method, body, query, headers };
  const out = { status: 200, headers: {}, json: null, ended: false };
  const res = {
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(c) { out.status = c; return res; },
    json(j) { out.json = j; return res; },
    end() { out.ended = true; return res; },
  };
  handler(req, res);
  return out;
}

const ask = (message, extra = {}) => call({ body: { key: KEY, message, ...extra }, origin: STATION });

test('config for a known key and allowed origin', () => {
  const r = call({ method: 'GET', query: { key: KEY }, origin: STATION });
  assert.equal(r.status, 200);
  assert.equal(r.json.name, 'Station');
  assert.equal(r.headers['access-control-allow-origin'], STATION);
  assert.ok(r.json.handoff.email);
  assert.ok(!('kb' in r.json) && !('origins' in r.json), 'config must not leak the knowledge base or origin list');
});

test('unknown key is rejected', () => {
  assert.equal(call({ body: { key: 'sq_live_nope', message: 'hi' }, origin: STATION }).status, 401);
  assert.equal(call({ method: 'GET', query: { key: '__proto__' } }).status, 401);
});

test('a key cannot be used from another origin', () => {
  const r = call({ body: { key: KEY, message: 'hi' }, origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
});

test('requests with no Origin header (server-side, curl) are allowed', () => {
  assert.equal(call({ body: { key: KEY, message: 'pricing' } }).status, 200);
});

test('preflight reflects a tenant origin, else falls back to the open default', () => {
  assert.equal(call({ method: 'OPTIONS', origin: STATION }).headers['access-control-allow-origin'], STATION);
  assert.equal(call({ method: 'OPTIONS', origin: 'https://other.example' }).headers['access-control-allow-origin'], '*');
});

test('pricing answer states the published 20% of confirmed savings', () => {
  const r = ask('How much does Station cost?');
  assert.equal(r.json.answered, true);
  assert.match(r.json.reply, /20% of confirmed savings/);
  assert.match(r.json.reply, /no platform fee/i);
});

test('suggested questions each get a real answer', () => {
  for (const q of findTenant(KEY).suggestions) assert.equal(ask(q).json.answered, true, q);
});

test('routes common questions to the right topic', () => {
  const cases = {
    'How does Station work?': 'what',
    'Is my data secure?': 'security',
    'Try the demo': 'demo',
    'How do I cancel?': 'cancel',
    'Who approves orders?': 'orders',
    'Does Station move money?': 'money',
    'Can I dispute a line on my invoice?': 'billing',
    'I want to talk to a human': 'person',
    'are you a bot': 'bot',
  };
  for (const [q, topic] of Object.entries(cases)) assert.equal(ask(q).json.topic, topic, q);
});

test('does not claim a SOC 2 report or certification Station does not hold', () => {
  const r = ask('Are you SOC 2 certified?');
  assert.match(r.json.reply, /does not currently hold a SOC 2 report/);
});

test('no match hands off to a person instead of guessing', () => {
  const r = ask('What is the capital of France?');
  assert.equal(r.json.answered, false);
  assert.match(r.json.reply, /info@island\.contact/);
  assert.match(r.json.reply, /rather not guess/);
});

test('validates message and caps its length', () => {
  assert.equal(call({ body: { key: KEY, message: '   ' }, origin: STATION }).status, 400);
  assert.equal(call({ body: { key: KEY }, origin: STATION }).status, 400);
  assert.equal(ask('x'.repeat(501)).status, 400);
  assert.equal(ask('x'.repeat(500)).status, 200);
});

test('session ids are kept when well formed and replaced when not', () => {
  assert.equal(ask('pricing', { sessionId: 'abc123xyz' }).json.sessionId, 'abc123xyz');
  const bad = ask('pricing', { sessionId: '<script>' }).json.sessionId;
  assert.match(bad, /^[a-z0-9]{6,64}$/);
});

test('every knowledge-base link is a same-site path, mailto or https URL', () => {
  for (const t of Object.values(TENANTS)) {
    for (const e of [...t.kb, { reply: t.fallback }, { reply: t.greeting }]) {
      for (const m of e.reply.matchAll(/\]\(([^)\s]+)\)/g)) assert.match(m[1], /^(\/(?!\/)|mailto:|https:\/\/)/, `${e.id}: ${m[1]}`);
    }
  }
});

test('Squadron site chat without a key still answers (offline knowledge base when no model is reachable)', async () => {
  const run = async (body) => {
    const out = { status: 200, headers: {}, json: null };
    const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } };
    await handler({ method: 'POST', body, query: {}, headers: {} }, res);
    return out;
  };
  const r = await run({ message: 'how much does it cost' });
  assert.equal(r.status, 200);
  assert.match(r.json.reply, /\$99/);
  assert.equal(r.headers['access-control-allow-origin'], '*');
  assert.equal((await run({})).status, 400);
});

test('answer() returns null for text that matches nothing', () => {
  assert.equal(answer(findTenant(KEY), 'zzz qqq'), null);
});
