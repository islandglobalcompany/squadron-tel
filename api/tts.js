// /api/tts.js — agent voices through the Vercel AI Gateway (no OpenAI key needed).
//   GET  /api/tts?agent=0..23[&engine=gemini|gemini-lite|openai|elevenlabs|mai]   preview line
//   POST /api/tts { text, agent? , engine? }                                      speak a live reply
//   GET  /api/tts?probe=1                                                         which engines work
// Engines are tried in order (ENGINE_ORDER) so one provider outage never silences the demo.
import { speech } from '../lib/gateway.js';
import { ROSTER, ENGINES, ENGINE_ORDER, ALEX_INDEX } from '../lib/roster.js';
import { clientIp, limited } from '../lib/rate.js';

const warm = new Map(); // per-instance cache of preview audio

async function synth(req, agent, text, wanted) {
  const order = wanted && Object.hasOwn(ENGINES, wanted) ? [wanted, ...ENGINE_ORDER.filter((e) => e !== wanted)] : ENGINE_ORDER;
  const errors = [];
  for (const id of order) {
    const e = ENGINES[id];
    try {
      const out = await speech({ req, model: e.model, text, voice: e.voice(agent), instructions: e.instr ? e.instr(agent) : undefined, format: e.format, speed: e.speed });
      return { ...out, engine: id, primary: id === order[0], errors };
    } catch (err) {
      errors.push(`${id}: ${String(err.message).slice(0, 160)}`);
      console.error('[tts]', id, err.message);
    }
  }
  const err = new Error('all voice engines failed');
  err.detail = errors;
  throw err;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'no-store');

  const q = req.query || {};
  const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
  if (limited('tts:' + clientIp(req), 40)) return res.status(429).json({ error: 'Too many voice requests. Try again in a minute.', code: 'rate_limited' });

  // Diagnostics: one short line through every engine, no audio returned.
  if (q.probe) {
    const a = ROSTER[ALEX_INDEX];
    const result = {};
    await Promise.all(
      Object.keys(ENGINES).map(async (id) => {
        const t0 = Date.now();
        try {
          const e = ENGINES[id];
          const out = await speech({ req, model: e.model, text: 'Testing, one two.', voice: e.voice(a), instructions: e.instr ? e.instr(a) : undefined, format: e.format, speed: e.speed });
          result[id] = { ok: true, ms: Date.now() - t0, bytes: out.buf.length, type: out.type, model: e.model };
        } catch (err) {
          result[id] = { ok: false, ms: Date.now() - t0, error: String(err.message).slice(0, 200), model: ENGINES[id].model };
        }
      })
    );
    return res.status(200).json({ probe: result });
  }

  const idx = Math.max(0, Math.min(ROSTER.length - 1, parseInt((req.method === 'POST' ? body.agent : q.agent) ?? String(ALEX_INDEX), 10) || 0));
  const agent = ROSTER[idx];
  const wanted = String((req.method === 'POST' ? body.engine : q.engine) || '');
  const live = req.method === 'POST' && typeof body.text === 'string';
  const text = live ? body.text.replace(/\s+/g, ' ').trim().slice(0, 420) : agent.line;
  if (!text) return res.status(400).json({ error: 'text required' });

  const key = `${idx}:${wanted}`;
  if (!live && warm.has(key)) {
    const w = warm.get(key);
    res.setHeader('Content-Type', w.type);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
    res.setHeader('X-Voice-Engine', w.engine);
    res.setHeader('X-Agent-Name', agent.name);
    return res.status(200).send(w.buf);
  }

  try {
    const out = await synth(req, agent, text, wanted);
    if (!live && out.primary) warm.set(key, out);
    res.setHeader('Content-Type', out.type);
    // Only cache previews that came from the preferred engine.
    res.setHeader('Cache-Control', !live && out.primary ? 'public, max-age=86400, s-maxage=31536000, immutable' : 'no-store');
    res.setHeader('X-Voice-Engine', out.engine);
    res.setHeader('X-Agent-Name', agent.name);
    return res.status(200).send(out.buf);
  } catch (err) {
    return res.status(502).json({ error: 'Voice unavailable right now', detail: err.detail || String(err.message), fallback: 'browser' });
  }
}
