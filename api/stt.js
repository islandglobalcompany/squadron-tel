// /api/stt.js — speech to text for browsers without built-in speech recognition
// (Firefox, some in-app browsers). POST { audio: <base64>, mediaType: 'audio/webm' } -> { text }.
import { transcribe } from '../lib/gateway.js';
import { clientIp, limited } from '../lib/rate.js';

const MODELS = ['openai/gpt-transcribe', 'google/gemini-3.5-transcribe', 'openai/gpt-4o-mini-transcribe'];
const TYPES = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|m4a|aac)(;.*)?$/i;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST audio' });
  if (limited('stt:' + clientIp(req), 24)) return res.status(429).json({ error: 'Too many requests', code: 'rate_limited' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const audio = typeof b.audio === 'string' ? b.audio : '';
  const mediaType = String(b.mediaType || 'audio/webm');
  if (!audio || audio.length > 2_000_000) return res.status(400).json({ error: 'audio required (max about 1.4 MB)' });
  if (!TYPES.test(mediaType)) return res.status(400).json({ error: 'unsupported audio type' });
  if (!/^[A-Za-z0-9+/=\s]+$/.test(audio)) return res.status(400).json({ error: 'audio must be base64' });

  const errors = [];
  for (const model of MODELS) {
    try {
      const text = await transcribe({ req, model, audioB64: audio, mediaType: mediaType.split(';')[0] });
      return res.status(200).json({ text, engine: model });
    } catch (e) {
      errors.push(String(e.message).slice(0, 160));
      console.error('[stt]', model, e.message);
    }
  }
  return res.status(502).json({ error: 'Transcription unavailable', detail: errors });
}
