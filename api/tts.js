// /api/tts.js — agent voices through the Vercel AI Gateway (no OpenAI key needed).
//   GET  /api/tts?agent=0..23[&engine=gemini|gemini-lite|openai|elevenlabs|mai]   preview line
//   POST /api/tts { text, agent? , engine? }                                      speak a live reply
//   GET  /api/tts?probe=1                                                         which engines work
//   GET  /api/tts?probe=voices                                                    which ElevenLabs voice ids work
// Engines are tried in order (ENGINE_ORDER) so one provider outage never silences the demo.
import { speech } from '../lib/gateway.js';
import { ROSTER, ENGINES, ENGINE_ORDER, ALEX_INDEX, EL_VOICE, EL_SPARE } from '../lib/roster.js';
import { clientIp, limited } from '../lib/rate.js';

const warm = new Map(); // per-instance cache of preview audio
const WARM_TTL_FALLBACK = 60 * 60 * 1000; // audio from a stand-in engine is re-made hourly, so credit added later takes effect
const probeCache = new Map(); // probes spend gateway credit, so remember the answer for a few minutes
const SKIPPED = /skipped: credit required|free tier|buy ai gateway credit/i;

async function synth(req, agent, text, wanted, strict = false) {
  let order = wanted && Object.hasOwn(ENGINES, wanted) ? [wanted, ...ENGINE_ORDER.filter((e) => e !== wanted)] : ENGINE_ORDER;
  if (strict && wanted && Object.hasOwn(ENGINES, wanted)) order = [wanted]; // only this engine, no stand-ins
  const errors = [];
  for (const id of order) {
    const e = ENGINES[id];
    try {
      const out = await speech({ req, model: e.model, text, voice: e.voice(agent), instructions: e.instr ? e.instr(agent) : undefined, format: e.format, speed: e.speed });
      // "primary" = the engine this account is meant to use: the first one, unless every engine ahead
      // of it was skipped for lack of gateway credit. Only the true first engine is cached for good.
      const credit = errors.length > 0 && errors.every((m) => SKIPPED.test(m));
      return { ...out, engine: id, primary: errors.length === 0, standIn: credit, errors };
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
  if (q.probe === 'voices') {
    const hit = probeCache.get('voices');
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return res.status(200).json(hit.body);
    const test = async (model, voice) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const out = await speech({ req, model, text: 'Testing one.', voice, format: 'mp3' });
          return { ok: true, bytes: out.buf.length };
        } catch (err) {
          const msg = String(err.message);
          if (attempt === 0 && / 429:/.test(msg)) { await new Promise((r) => setTimeout(r, 700)); continue; }
          return { ok: false, error: msg.slice(0, 120) };
        }
      }
    };
    const models = ['elevenlabs/eleven-v4-turbo', 'elevenlabs/eleven-flash-v2.5'];
    const ids = [...new Set([...Object.values(EL_VOICE), ...EL_SPARE.f, ...EL_SPARE.m])];
    const result = {};
    // ElevenLabs allows only a few requests at once, so test the ids in small batches.
    for (const model of models) {
      const rows = {};
      for (let i = 0; i < ids.length; i += 2) {
        const batch = ids.slice(i, i + 2);
        const out = await Promise.all(batch.map((id) => test(model, id)));
        batch.forEach((id, k) => { rows[id] = out[k]; });
      }
      result[model] = rows;
    }
    const body = { probe: 'voices', named: Object.fromEntries(Object.entries(EL_VOICE)), result };
    probeCache.set('voices', { at: Date.now(), body });
    return res.status(200).json(body);
  }
  if (q.probe) {
    const hit = probeCache.get('engines');
    if (hit && Date.now() - hit.at < 2 * 60 * 1000) return res.status(200).json(hit.body);
    const a = ROSTER[ALEX_INDEX];
    const result = {};
    await Promise.all(
      ENGINE_ORDER.map(async (id) => {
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
    const body = { probe: result };
    probeCache.set('engines', { at: Date.now(), body });
    return res.status(200).json(body);
  }

  const idx = Math.max(0, Math.min(ROSTER.length - 1, parseInt((req.method === 'POST' ? body.agent : q.agent) ?? String(ALEX_INDEX), 10) || 0));
  const agent = ROSTER[idx];
  const wanted = String((req.method === 'POST' ? body.engine : q.engine) || '');
  const live = req.method === 'POST' && typeof body.text === 'string';
  const text = live ? body.text.replace(/\s+/g, ' ').trim().slice(0, 420) : agent.line;
  if (!text) return res.status(400).json({ error: 'text required' });

  const key = `${idx}:${wanted}`;
  const w0 = !live ? warm.get(key) : null;
  if (w0 && w0.expires && Date.now() > w0.expires) warm.delete(key);
  if (!live && warm.has(key)) {
    const w = warm.get(key);
    res.setHeader('Content-Type', w.type);
    res.setHeader('Cache-Control', w.standIn ? 'public, max-age=3600, s-maxage=3600' : 'public, max-age=86400, s-maxage=31536000, immutable');
    res.setHeader('X-Voice-Engine', w.engine);
    res.setHeader('X-Agent-Name', agent.name);
    return res.status(200).send(w.buf);
  }

  try {
    const out = await synth(req, agent, text, wanted, req.method === 'GET' && q.strict === '1');
    if (req.method === 'GET' && q.format === 'b64') {
      // For pre-rendering the static previews in /voices: the audio as base64 JSON, never cached.
      return res.status(200).json({ agent: agent.name, index: idx, engine: out.engine, type: out.type, line: text, b64: out.buf.toString('base64') });
    }
    if (!live && (out.primary || out.standIn)) warm.set(key, { ...out, expires: out.primary ? 0 : Date.now() + WARM_TTL_FALLBACK });
    res.setHeader('Content-Type', out.type);
    // Previews from the preferred engine are cached for good. Previews from an engine standing in for one this
    // account cannot use yet (no gateway credit) are cached for an hour. Anything else is never cached.
    res.setHeader('Cache-Control', live ? 'no-store' : out.primary ? 'public, max-age=86400, s-maxage=31536000, immutable' : out.standIn ? 'public, max-age=3600, s-maxage=3600' : 'no-store');
    res.setHeader('X-Voice-Engine', out.engine);
    res.setHeader('X-Agent-Name', agent.name);
    return res.status(200).send(out.buf);
  } catch (err) {
    return res.status(502).json({ error: 'Voice unavailable right now', detail: err.detail || String(err.message), fallback: 'browser' });
  }
}
