// tests/signup.test.mjs — signup handler rules that decide whether a lead reaches a person.
import test from 'node:test';
import assert from 'node:assert/strict';
import { callHandler } from './lib/harness.mjs';
import signup, { normalizeEmail, resetSignupState } from '../api/signup.js';
import { resetRate } from '../lib/rate.js';

const log = console.log; console.log = () => {};
const base = { terms: true, cert: true, termsVersion: '2026-10-03', firstName: 'Ana', lastName: 'Silva', email: 'ana@acme.com', company: 'Acme', plan: 'commander' };
let n = 0;
const post = (body, ip) => callHandler(signup, { method: 'POST', url: '/api/signup', headers: { 'x-forwarded-for': ip || `10.1.0.${++n % 250}` }, body: { ...base, ...body } });
const hooks = [];
const realFetch = globalThis.fetch;
function withSink(fn) {
  return async () => {
    resetSignupState(); resetRate(); hooks.length = 0;
    process.env.SIGNUP_WEBHOOK_URL = 'https://sink.example.test/hook';
    globalThis.fetch = async (u, init) => { if (String(u).startsWith('https://sink.example.test')) { hooks.push(String(init.body)); return new Response('ok'); } return realFetch(u, init); };
    try { await fn(); } finally { globalThis.fetch = realFetch; delete process.env.SIGNUP_WEBHOOK_URL; }
  };
}

test('no sink: success says nobody was notified (delivered false)', async () => {
  resetSignupState(); resetRate(); delete process.env.SIGNUP_WEBHOOK_URL; delete process.env.RESEND_API_KEY;
  const r = await post({});
  assert.equal(r.status, 200); assert.equal(r.json.delivered, false); assert.match(r.json.message, /isn't notified automatically/);
});

test('sink configured: delivered true and the sink gets plan, company and email', withSink(async () => {
  const r = await post({ company: 'Sink Co' });
  assert.equal(r.json.delivered, true); assert.equal(hooks.length, 1); assert.match(hooks[0], /Commander/); assert.match(hooks[0], /Sink Co/);
}));

test('honeypot: filled hidden field is accepted silently and never notifies anyone', withSink(async () => {
  const r = await post({ hp_ref: 'http://spam.example', company: 'Bot Co' });
  assert.equal(r.status, 200); assert.equal(r.json.delivered, false); assert.equal(hooks.length, 0);
}));

test('same email + company within ten minutes is notified once and still reported delivered', withSink(async () => {
  const a = await post({ company: 'Dup Co' }); const b = await post({ company: 'Dup Co' });
  assert.equal(a.json.delivered, true); assert.equal(b.json.delivered, true); assert.equal(b.json.duplicate, true); assert.equal(hooks.length, 1);
}));

test('a request whose notification failed is retried when the visitor submits again', async () => {
  resetSignupState(); resetRate(); hooks.length = 0;
  process.env.SIGNUP_WEBHOOK_URL = 'https://sink.example.test/hook';
  let fail = true;
  globalThis.fetch = async (u, init) => { if (String(u).startsWith('https://sink.example.test')) { if (fail) return new Response('x', { status: 500 }); hooks.push(String(init.body)); return new Response('ok'); } return realFetch(u, init); };
  try {
    const a = await post({ company: 'Retry Co' }); assert.equal(a.json.delivered, false);
    fail = false;
    const b = await post({ company: 'Retry Co' }); assert.equal(b.json.delivered, true); assert.equal(hooks.length, 1);
  } finally { globalThis.fetch = realFetch; delete process.env.SIGNUP_WEBHOOK_URL; }
});

test('at most 30 notifications a minute per instance; the rest fall back to the email button', withSink(async () => {
  let delivered = 0, undelivered = 0;
  for (let i = 0; i < 40; i++) { const r = await post({ company: 'Burst ' + i, email: `b${i}@acme.com` }); (r.json.delivered ? delivered++ : undelivered++); }
  assert.equal(delivered, 30); assert.equal(undelivered, 10); assert.equal(hooks.length, 30);
}));

test('one-name signups, apostrophe emails and internationalised domains are accepted', withSink(async () => {
  for (const [i, body] of [{ lastName: '' }, { email: "o'brien@acme.com" }, { email: 'ana@münchen.de' }, { email: 'Ana <ana@acme.org>' }, { email: 'mailto:ana@acme.net' }].entries()) {
    const r = await post({ company: 'Valid ' + i, ...body }); assert.equal(r.status, 200, JSON.stringify(body) + ' ' + r.text);
  }
}));

test('bad emails and missing fields are rejected with a message', async () => {
  for (const [body, code] of [[{ email: 'ana@acme' }, 'bad_email'], [{ email: 'ana acme.com' }, 'bad_email'], [{ firstName: '' }, 'missing_fields'], [{ company: '  ' }, 'missing_fields'], [{ terms: false }, 'terms_required']]) {
    resetRate(); const r = await post(body); assert.equal(r.status, 400); assert.equal(r.json.code, code);
  }
});

test('normalizeEmail', () => {
  assert.equal(normalizeEmail(' A@B.COM '), 'a@b.com');
  assert.equal(normalizeEmail('mailto:x@y.org.'), 'x@y.org');
  assert.equal(normalizeEmail('ana@münchen.de'), 'ana@xn--mnchen-3ya.de');
});
console.log = log;

test('terms version: current and previous accepted, unknown or missing rejected, version saved with the record', withSink(async () => {
  const logged = [];
  console.log = (...a) => logged.push(a.join(' '));
  try {
    const cur = await post({ termsVersion: '2026-12-10', company: 'Version Co' });
    assert.equal(cur.status, 200);
    assert.ok(logged.some((l) => l.includes('[SIGNUP]') && l.includes('"version":"2026-12-10"')), 'acceptance record carries the version ticked');
    const old = await post({ termsVersion: '2026-10-03', company: 'Old Page Co' });
    assert.equal(old.status, 200, 'a page opened before the rewrite still works');
  } finally { console.log = () => {}; }
  for (const v of ['2026-11-01', '', undefined, 20261210]) {
    const r = await post({ termsVersion: v, company: 'Bad Version Co' });
    assert.equal(r.status, 400); assert.equal(r.json.code, 'terms_required');
  }
}));

test('a production request reaches the owner alert with the deployment token', async () => {
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, init) => { calls.push([String(url), init]); return { ok: true, status: 204 }; };
  try {
    const { notify } = await import('../api/signup.js');
    const r = { name: 'Ana', email: 'ana@b.co', company: 'B', callVolume: 'under500', useCase: 'support', plan: 'hq', acceptance: { version: '2026-12-10', at: 'x', ip: 'x' } };
    assert.deepEqual(await notify(r, { VERCEL_ENV: 'production' }, 'tok'), ['owner']);
    assert.equal(calls[0][0], 'https://relic.earth/api/island-alert');
    assert.equal(calls[0][1].headers.Authorization, 'Bearer tok');
    assert.deepEqual(await notify(r, { VERCEL_ENV: 'preview' }, 'tok'), []);
  } finally { globalThis.fetch = real; }
});
