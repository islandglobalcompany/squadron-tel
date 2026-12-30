// /api/chat.js — Squadron live chat (Alex), powered by Claude via the Vercel AI Gateway.
// Falls back to the offline knowledge base (lib/kb.js) if the gateway is unreachable.
// POST { message, sessionId?, history?: [{role, content}], mode?: 'chat'|'voice' }
// GET  ?q=...   (smoke test)
import { claude } from '../lib/gateway.js';
import { systemPrompt, parseReply } from '../lib/persona.js';
import { classify, kbReply } from '../lib/kb.js';
import { falseClaims } from '../lib/facts.js';
import { clientIp, limited } from '../lib/rate.js';
import { aiAvailable, systemFor, checkReply } from '../lib/tenantai.js';
import { findTenant, originAllowed, allTenantOrigins, answer } from './_tenants.js';

const AGENT = { name: 'Alex', title: 'Squadron AI Support' };
const GREETING = `Hey! I'm **Alex**, an AI agent at Squadron. I can help with pricing, setup and the agent voices, and I'll tell you straight what Squadron does and doesn't include. What's on your mind?`;

function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  const out = [];
  for (const m of h.slice(-8)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const content = String(m.content ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, 600).trim();
    if (!content) continue;
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n' + content;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

// ---- Customer (tenant) chat: /widget.js talks to this with a publishable data-key. ----
// Answers come only from the customer's own knowledge base (api/_tenants.js). If nothing
// matches, a tenant with `ai: true` lets Claude answer from that same knowledge base (lib/tenantai.js),
// checked before it is shown; otherwise, or if the check fails, the visitor is handed to a person.
// Nothing is ever invented.
const MAX_MESSAGE = 500;

function cleanSession(id) {
  return typeof id === 'string' && /^[a-z0-9]{6,64}$/i.test(id) ? id : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function handleTenant(req, res, tenant) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = req.headers && req.headers.origin;
  if (origin) {
    if (!originAllowed(tenant, origin)) return res.status(403).json({ error: 'This key is not allowed on this site.' });
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  if (req.method === 'GET') {
    return res.status(200).json({ name: tenant.name, agent: tenant.agent, greeting: tenant.greeting, suggestions: tenant.suggestions, handoff: tenant.handoff, bugs: !!tenant.bugs, theme: tenant.theme || '' });
  }
  const { message, sessionId } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'message required' });
  if (message.length > MAX_MESSAGE) return res.status(400).json({ error: `Please keep messages under ${MAX_MESSAGE} characters.` });
  if (limited('tenant:' + clientIp(req), 60)) return res.status(429).json({ error: 'Too many messages. Give me a minute and try again.', code: 'rate_limited' });
  const sid = cleanSession(sessionId);
  const hit = tenant.respond ? tenant.respond(message) : answer(tenant, message);
  if (!hit) {
    // Claude may answer, but only for a tenant that opted in, and only from its own knowledge base.
    if (aiAvailable(tenant, req)) return tenantAi(req, res, tenant, message, sid);
    return unanswered(res, tenant, message, sid);
  }
  return res.status(200).json({ reply: hit.reply, sessionId: sid, agent: tenant.agent, answered: true, topic: hit.topic || hit.id });
}

// Kept short so the team can see what visitors ask that the knowledge base misses.
function unanswered(res, tenant, message, sid, ai) {
  console.log('[UNANSWERED]', JSON.stringify({ tenant: tenant.id, q: message.trim().slice(0, 200), ...(ai ? { ai } : {}) }));
  return res.status(200).json({ reply: tenant.fallback, sessionId: sid, agent: tenant.agent, answered: false });
}

// At most 20 of these per visitor per hour and 300 per server instance per hour, so a flood cannot run up the AI bill;
// past that, visitors get the same handoff to a person as before.
async function tenantAi(req, res, tenant, message, sid) {
  if (limited('tenant-ai:' + clientIp(req), 20, 3600000) || limited('tenant-ai:all', 300, 3600000)) return unanswered(res, tenant, message, sid, 'limit');
  try {
    const raw = await claude({ req, system: systemFor(tenant), messages: [{ role: 'user', content: message }], maxTokens: 260, temperature: 0.2 });
    const reply = checkReply(tenant, raw, message);
    if (!reply) return unanswered(res, tenant, message, sid, 'declined');
    return res.status(200).json({ reply, sessionId: sid, agent: tenant.agent, answered: true, topic: 'ai', engine: 'claude' });
  } catch (e) {
    console.error('[tenant-ai] gateway failed, handing to a person:', e && e.message);
    return unanswered(res, tenant, message, sid, 'error');
  }
}

export default async function handler(req, res) {
  // ---- Customer (tenant) chat: /widget.js talks to this with a publishable data-key. ----
  const reqOrigin = req.headers && req.headers.origin;
  if (req.method === 'OPTIONS') {
    // A preflight carries no key, so allow any origin a tenant uses and fall back to the open default.
    res.setHeader('Access-Control-Allow-Origin', reqOrigin && allTenantOrigins().has(reqOrigin) ? reqOrigin : '*');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(200).end();
  }
  const tenantKey = req.method === 'GET' ? (req.query && req.query.key) : req.body && typeof req.body === 'object' ? req.body.key : undefined;
  if (tenantKey !== undefined && tenantKey !== null && tenantKey !== '') {
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    const tenant = findTenant(tenantKey);
    if (!tenant) return res.status(401).json({ error: 'Unknown key.' });
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    return handleTenant(req, res, tenant);
  }
  // ---- Squadron's own site chat ----
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.method === 'GET' ? { message: req.query && req.query.q, mode: req.query && req.query.mode } : req.body && typeof req.body === 'object' ? req.body : {};
  const message = String(body.message ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 600);
  if (!message) return res.status(400).json({ error: 'message required' });
  if (limited('chat:' + clientIp(req), 30)) return res.status(429).json({ error: 'Too many messages. Give me a minute and try again.', code: 'rate_limited' });

  const mode = body.mode === 'voice' ? 'voice' : 'chat';
  const sid = String(body.sessionId || '').slice(0, 40) || Math.random().toString(36).slice(2);

  if (/^(hi|hello|hey|howdy|sup|yo|start)[!. ]*$/i.test(message) && mode === 'chat') {
    return res.status(200).json({ reply: GREETING, sessionId: sid, agent: AGENT, engine: 'static' });
  }

  // Safety and honesty answers never depend on the model: emergencies, and "are you a person?".
  const early = classify(message);
  if (early === 'emergency' || early === 'are_you_ai') {
    const k = kbReply(message, mode === 'voice' ? 'phone' : 'chat');
    return res.status(200).json({ reply: k.text, sessionId: sid, agent: AGENT, engine: 'kb', intent: k.intent });
  }

  const history = cleanHistory(body.history);
  const messages = [...history, { role: 'user', content: message }];
  try {
    const raw = await claude({ req, system: systemPrompt(mode), messages, maxTokens: mode === 'voice' ? 120 : 220, temperature: 0.5 });
    const { text } = parseReply(raw, mode);
    if (!text) throw new Error('empty reply');
    const bad = falseClaims(text); // a model reply may not promise what Squadron does not offer
    if (bad.length) throw new Error('reply made unsupported claims: ' + bad.join(', '));
    return res.status(200).json({ reply: text, sessionId: sid, agent: AGENT, engine: 'claude' });
  } catch (e) {
    console.error('[chat] gateway failed, using knowledge base:', e && e.message);
    const k = kbReply(message, mode === 'voice' ? 'phone' : 'chat');
    return res.status(200).json({ reply: k.text, sessionId: sid, agent: AGENT, engine: 'kb', intent: k.intent });
  }
}
