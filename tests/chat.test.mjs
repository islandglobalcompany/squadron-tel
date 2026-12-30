// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/chat.js';
import { TENANTS, findTenant, answer } from '../api/_tenants.js';
import { resetRate } from '../lib/rate.js';
import { falseClaims, CONTACT_EMAIL } from '../lib/facts.js';
import { kbReply } from '../lib/kb.js';

const KEY = Object.keys(TENANTS)[0];
const STATION = 'https://station.tel';

function call({ method = 'POST', body, query, origin, keepRate = false } = {}) {
  if (!keepRate) resetRate();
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

// ---------------------------------------------------------------- Squadron's own support tenant
const SQ_KEY = Object.keys(TENANTS).find((k) => TENANTS[k].id === 'squadron');
const SQ = TENANTS[SQ_KEY];
const SITE = 'https://squadron.tel';
const sq = (message, extra = {}) => call({ body: { key: SQ_KEY, message, ...extra }, origin: SITE });

test('Squadron support: config says it is an AI agent, works on squadron.tel and www, and nowhere else', () => {
  const r = call({ method: 'GET', query: { key: SQ_KEY }, origin: SITE });
  assert.equal(r.status, 200);
  assert.equal(r.json.name, 'Squadron');
  assert.match(r.json.greeting, /AI agent/);
  assert.equal(r.json.handoff.email, CONTACT_EMAIL);
  assert.ok(!('kb' in r.json) && !('origins' in r.json) && !('respond' in r.json));
  assert.equal(call({ method: 'GET', query: { key: SQ_KEY }, origin: 'https://www.squadron.tel' }).status, 200);
  assert.equal(sq('hi').status, 200);
  assert.equal(call({ body: { key: SQ_KEY, message: 'hi' }, origin: STATION }).status, 403);
  assert.equal(call({ body: { key: SQ_KEY, message: 'hi' }, origin: 'https://evil.example' }).status, 403);
  assert.equal(call({ body: { key: KEY, message: 'hi' }, origin: SITE }).status, 403, "Station's key must not work on squadron.tel");
});

test('Squadron support: every suggested question gets a real answer', () => {
  for (const q of SQ.suggestions) assert.equal(sq(q).json.answered, true, q);
});

test('Squadron support: routes the questions people actually get stuck on', () => {
  const cases = {
    "The voices won't play": 'no_audio',
    "I can't hear anything": 'no_audio',
    'my microphone is blocked': 'mic',
    'I submitted the form and nobody replied': 'form_no_reply',
    'where is my invoice': 'form_no_reply',
    'the submit button is disabled': 'form_error',
    'how do I install the chat widget': 'widget_install',
    'can I upload my FAQ pdf': 'content',
    'what happens after I submit': 'next_steps',
    'I want to upgrade my plan': 'change_plan',
    'please delete my data': 'privacy_request',
    'I found a vulnerability': 'security_report',
    'the page is broken': 'site_bug',
    'How much does it cost?': 'pricing',
    'How do I cancel?': 'cancel',
    'Can I get a refund?': 'refund',
    'call 911': 'emergency',
  };
  for (const [q, topic] of Object.entries(cases)) assert.equal(sq(q).json.topic, topic, q);
});

test('Squadron support: a question it has no verified answer to is not guessed at, and is logged for the team', () => {
  const logged = [];
  const orig = console.log;
  console.log = (...a) => logged.push(a.join(' '));
  let r;
  try { r = sq('what is the weather in Paris'); } finally { console.log = orig; }
  assert.equal(r.json.answered, false);
  assert.match(r.json.reply, /rather not guess/);
  assert.match(r.json.reply, /info@squadron\.tel/);
  assert.ok(logged.some((l) => /\[UNANSWERED\]/.test(l) && /"tenant":"squadron"/.test(l)), logged.join('|'));
});

test('Squadron support: nothing it says promises what Squadron does not have, and it only ever gives the one support address', () => {
  const texts = [SQ.greeting, SQ.fallback, ...SQ.kb.map((e) => e.reply)];
  for (const q of ['pricing', 'setup', 'billing', 'phone', 'integrations', 'dashboard', 'sla', 'agents', 'security', 'trial', 'hours', 'latency', 'human', 'whatis', 'proof', 'replytime', 'thanks', 'bye', 'hi']) {
    const r = SQ.respond(q);
    if (r) texts.push(r.reply);
  }
  for (const t of texts) {
    assert.deepEqual(falseClaims(t), [], t.slice(0, 80));
    const mails = (t.match(/[\w.+-]+@[\w-]+(?:\.[a-z]+)+/gi) || []).map((m) => m.toLowerCase());
    assert.ok(mails.every((m) => m === CONTACT_EMAIL), t.slice(0, 80) + ' -> ' + mails.join(','));
    assert.ok(!/\b(i am|i'm) (a )?(human|real person)\b/i.test(t), t.slice(0, 80));
  }
  assert.equal(kbReply('hi').action, 'continue');
});

test('Squadron support: honest about missing records and money', () => {
  assert.match(sq('I submitted the form and nobody replied').json.reply, /can't see whether a request arrived/);
  assert.match(sq('how do I cancel').json.reply, /nothing to cancel|never renew/i);
  assert.match(sq('can I get a refund').json.reply, /non-refundable/);
  assert.match(sq('is there a dashboard?').json.reply, /doesn't offer/);
});

test('Squadron support: the tenant chat endpoint rate-limits a flood and answers normally before that', () => {
  resetRate();
  const out = [];
  for (let i = 0; i < 62; i++) out.push(call({ body: { key: SQ_KEY, message: 'pricing' }, origin: SITE, keepRate: true }).status);
  assert.ok(out.slice(0, 60).every((s) => s === 200));
  assert.equal(out[61], 429);
});

test('"are you a human?" is answered as an AI, never as a request for a person', () => {
  const asks = ['Are you a human?', 'are you a bot', 'am I talking to a real person', 'is this AI', 'are you real', 'is this a robot',
    'who am i talking to', 'are you chatgpt', 'are u human', 'you are a bot right?', 'is anyone there', 'Are you really a person?'];
  for (const q of asks) {
    for (const mode of ['chat', 'phone']) {
      const k = kbReply(q, mode);
      assert.equal(k.intent, 'are_you_ai', q);
      assert.equal(k.action, 'continue', q);
      assert.match(k.text, /\bAI agent\b/, q);
      assert.match(k.text, /not a person/i, q);
      assert.ok(!/^no\b/i.test(k.text), q);
      assert.ok(!/^of course/i.test(k.text), q);
    }
  }
  // the tenant (support page) route says the same
  assert.match(sq('Are you a human?').json.reply, /AI agent/);
});

test('asking for a person still hands off, and voice-quality questions are not handoffs', () => {
  for (const q of ['Can I talk to a human', 'I want a real person', 'human agent please', 'speak to someone', 'talk to a person']) {
    assert.equal(kbReply(q, 'chat').intent, 'human', q);
    assert.equal(kbReply(q, 'phone').action, 'escalate', q);
  }
  for (const q of ['Does it sound human?', 'are the voices human', 'do the agents sound like a real person']) {
    assert.notEqual(kbReply(q, 'chat').intent, 'human', q);
    assert.notEqual(kbReply(q, 'chat').intent, 'are_you_ai', q);
  }
});

test('languages, calendars and phone payments are answered honestly, never promised', () => {
  for (const q of ['do you support spanish', 'what languages do the voices speak', 'Is it multilingual', 'can the agents speak French']) {
    const k = kbReply(q, 'chat');
    assert.equal(k.intent, 'languages', q);
    assert.match(k.text, /doesn't publish a list of supported languages/, q);
    assert.deepEqual(falseClaims(k.text), [], q);
  }
  for (const q of ['can alex book appointments into my calendar', 'can it schedule appointments', 'can it take payments over the phone', 'does it integrate with Google Calendar']) {
    const k = kbReply(q, 'chat');
    assert.equal(k.intent, 'capability', q);
    assert.match(k.text, /booking into calendars or taking payments on a call/, q);
  }
  // pricing questions that merely mention a language still get pricing
  assert.equal(kbReply('what is your pricing in spanish', 'chat').intent, 'pricing');
});

test('the claim checker catches promised languages, calendar booking and phone payments, and lets denials through', () => {
  for (const t of ['Our agents speak Spanish and French.', 'River can answer callers in 12 languages.', 'Squadron is multilingual.',
    'Alex books appointments into your calendar.', 'The agent takes payments over the phone.', 'Voice agents handle many languages.']) {
    assert.ok(falseClaims(t).length > 0, t);
  }
  for (const t of ["Squadron doesn't publish a list of supported languages.", 'I can reply in Spanish here, but that is not a promise about your agent.',
    'Squadron does not book into calendars or take payments on a call.', 'Can the agents speak Spanish? No list is published.']) {
    assert.deepEqual(falseClaims(t), [], t);
  }
});

test('"what if the AI gets something wrong" is answered honestly: no accuracy guarantee, a person reads reports', () => {
  for (const q of ['what happens if the AI gets something wrong', 'is it accurate or does it make things up', 'what if it does not know the answer']) {
    const k = kbReply(q, 'chat');
    assert.equal(k.intent, 'accuracy', q);
    assert.match(k.text, /no accuracy guarantee/, q);
    assert.deepEqual(falseClaims(k.text), [], q);
    assert.match(kbReply(q, 'phone').text, /no accuracy guarantee/, q);
  }
});

// ---------------------------------------------------------------- Station: what is "coming, not live yet"
test('Station answers "not yet" for the three things its site lists as coming, never "yes"', () => {
  const cases = {
    'Can Station book freight with carriers today?': 'freight_booking',
    'Do you integrate with carrier APIs?': 'freight_booking',
    'Can Station write orders back to my ERP?': 'erp_writeback',
    'Does it write back to NetSuite?': 'erp_writeback',
    'Can Station find new suppliers for me?': 'new_suppliers',
    'Is there a supplier marketplace?': 'new_suppliers',
    'What is on the roadmap?': 'roadmap',
    "What isn't live yet?": 'roadmap',
  };
  for (const [q, topic] of Object.entries(cases)) {
    const r = ask(q).json;
    assert.equal(r.answered, true, q);
    assert.equal(r.topic, topic, q);
    if (topic !== 'roadmap') assert.match(r.reply, /^\*\*Not yet\.\*\*/, q);
    assert.match(r.reply, /roadmap|isn't live|not live/i, q);
  }
  assert.match(ask('What is on the roadmap?').json.reply, /freight booking.*ERP.*new suppliers/i);
});

test('the Station questions that already worked still route the same way', () => {
  assert.equal(ask('Can I connect QuickBooks or NetSuite?').json.topic, 'connect');
  assert.equal(ask('How do suppliers send quotes?').json.topic, 'orders');
  assert.equal(ask('Does Station ever move money?').json.topic, 'money');
});

// ---------------------------------------------------------------- Claude fallback for customer chat
// Mocks the AI Gateway; nothing here reaches a real model.
async function askAi(message, { reply, status = 200, key = KEY, origin = STATION, token = 'test-token', bodies } = {}) {
  resetRate();
  const realFetch = globalThis.fetch;
  const before = { gw: process.env.AI_GATEWAY_API_KEY, an: process.env.ANTHROPIC_API_KEY };
  if (token) process.env.AI_GATEWAY_API_KEY = token; else delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    if (bodies) bodies.push(JSON.parse(init.body));
    if (status !== 200) return new Response('boom', { status });
    return new Response(JSON.stringify({ content: [{ type: 'text', text: reply }], stop_reason: 'end_turn' }), { status: 200 });
  };
  const logs = [];
  const log = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  const out = { status: 200, json: null };
  const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } };
  try {
    await handler({ method: 'POST', body: { key, message }, query: {}, headers: { origin } }, res);
  } finally {
    globalThis.fetch = realFetch;
    console.log = log;
    if (before.gw === undefined) delete process.env.AI_GATEWAY_API_KEY; else process.env.AI_GATEWAY_API_KEY = before.gw;
    if (before.an === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before.an;
  }
  return { ...out, calls, logs };
}

const UNMATCHED = 'zzz qqq unmatched question';

test('Claude answers an unmatched Station question from the knowledge base and is told to use nothing else', async () => {
  const bodies = [];
  const r = await askAi(UNMATCHED, { reply: 'Station is paid only from confirmed savings, so a month with none costs nothing. [Pricing](/pricing)', bodies });
  assert.equal(r.status, 200);
  assert.equal(r.json.answered, true);
  assert.equal(r.json.topic, 'ai');
  assert.match(r.json.reply, /confirmed savings/);
  assert.equal(r.calls, 1);
  const sys = bodies[0].system;
  assert.match(sys, /ONLY from the KNOWLEDGE/);
  assert.match(sys, /NO_ANSWER/);
  assert.match(sys, /freight booking through carrier APIs/, 'the roadmap is part of what it may use');
  assert.match(sys, /20% of confirmed savings/);
  assert.deepEqual(bodies[0].messages, [{ role: 'user', content: UNMATCHED }]);
});

test('NO_ANSWER, an unknown link, an unknown email or an invented number all hand the visitor to a person', async () => {
  const bad = {
    'NO_ANSWER': 'declined',
    'It starts at $500 a month. [Pricing](/pricing)': 'invented number',
    'See [the guide](/secret-guide) for details.': 'unknown link',
    'Email sales@evil.example and they will help.': 'unknown email',
    'Visit https://evil.example/offer today.': 'unknown url',
    '': 'empty',
    ['x'.repeat(800)]: 'too long',
  };
  for (const [reply, why] of Object.entries(bad)) {
    const r = await askAi(UNMATCHED, { reply });
    assert.equal(r.json.answered, false, why);
    assert.equal(r.json.reply, findTenant(KEY).fallback, why);
    assert.ok(r.logs.some((l) => /\[UNANSWERED\]/.test(l) && /"ai":"(declined|error)"/.test(l)), why + ': ' + r.logs.join('|'));
  }
});

test('a gateway failure hands the visitor to a person, with no error shown', async () => {
  const r = await askAi(UNMATCHED, { reply: 'x', status: 500 });
  assert.equal(r.status, 200);
  assert.equal(r.json.answered, false);
  assert.equal(r.json.reply, findTenant(KEY).fallback);
});

test('the knowledge base still answers first: matched questions never call the model', async () => {
  const r = await askAi('How much does Station cost?', { reply: 'should not be used' });
  assert.equal(r.json.topic, 'pricing');
  assert.equal(r.calls, 0);
});

test('with no AI credential, an unmatched question goes straight to a person as before', async () => {
  const r = await askAi(UNMATCHED, { reply: 'unused', token: '' });
  assert.equal(r.json.answered, false);
  assert.equal(r.calls, 0);
});

test('tenants that did not opt in never call the model (Island support, Squadron support)', async () => {
  const island = Object.entries(TENANTS).find(([, t]) => t.id === 'island')[0];
  const squadron = Object.entries(TENANTS).find(([, t]) => t.id === 'squadron')[0];
  const a = await askAi(UNMATCHED, { reply: 'unused', key: island, origin: 'https://houselegal.org' });
  assert.equal(a.json.answered, false);
  assert.equal(a.calls, 0);
  const b = await askAi(UNMATCHED, { reply: 'unused', key: squadron, origin: 'https://squadron.tel' });
  assert.equal(b.calls, 0);
});

test('the AI fallback is capped per visitor so a flood cannot run up the bill', async () => {
  resetRate();
  const realFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'test-token';
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'NO_ANSWER' }], stop_reason: 'end_turn' }), { status: 200 }); };
  const log = console.log;
  console.log = () => {};
  try {
    for (let i = 0; i < 25; i++) {
      const out = { json: null };
      const res = { setHeader() {}, status() { return res; }, json(j) { out.json = j; return res; }, end() { return res; } };
      await handler({ method: 'POST', body: { key: KEY, message: UNMATCHED + i }, query: {}, headers: { origin: STATION, 'x-forwarded-for': '203.0.113.9' } }, res);
      assert.equal(out.json.answered, false);
    }
  } finally {
    globalThis.fetch = realFetch;
    console.log = log;
    delete process.env.AI_GATEWAY_API_KEY;
    resetRate();
  }
  assert.equal(calls, 20, 'the 21st to 25th unmatched questions from one visitor in an hour skip the model');
});
