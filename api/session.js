// /api/session.js — optional speech-to-speech path (OpenAI Realtime over WebRTC).
// Needs OPENAI_API_KEY. Without it this returns 501 { fallback: 'cascade' } and the
// browser switches to the built-in pipeline: speech recognition -> /api/chat (Claude)
// -> /api/tts (gateway voices). The key never reaches the browser.
import { systemPrompt } from '../lib/persona.js';
import { clientIp, limited } from '../lib/rate.js';

const VOICE = process.env.ALEX_VOICE || 'marin';
const MODEL = process.env.REALTIME_MODEL || 'gpt-realtime-2.1';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST an SDP offer' });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(501).json({ error: 'Realtime speech-to-speech is not configured', fallback: 'cascade' });
  if (limited('session:' + clientIp(req), 8)) return res.status(429).json({ error: 'Too many sessions. Try again in a minute.', code: 'rate_limited' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = { sdp: body }; } }
  const sdp = body && body.sdp;
  if (!sdp || typeof sdp !== 'string' || !sdp.startsWith('v=') || sdp.length > 60000) return res.status(400).json({ error: 'sdp offer required' });

  const session = {
    type: 'realtime',
    model: MODEL,
    instructions: systemPrompt('voice') + '\nOpen the conversation by greeting the caller in one short sentence and asking what they would like to know about Squadron.',
    audio: {
      input: { transcription: { model: 'gpt-4o-mini-transcribe' }, turn_detection: { type: 'semantic_vad', eagerness: 'auto' } },
      output: { voice: VOICE },
    },
  };
  try {
    const fd = new FormData();
    fd.set('sdp', sdp);
    fd.set('session', JSON.stringify(session));
    const r = await fetch('https://api.openai.com/v1/realtime/calls', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd });
    const text = await r.text();
    if (!r.ok || !text.startsWith('v=')) throw new Error(`realtime ${r.status}: ${text.slice(0, 300)}`);
    return res.status(200).json({ engine: 'realtime', model: MODEL, sdp: text });
  } catch (e) {
    console.error('[session]', e.message);
    return res.status(502).json({ error: 'Voice session failed', fallback: 'cascade' });
  }
}
