// lib/gateway.js — Vercel AI Gateway client. Claude does the thinking; gateway speech
// and transcription models do the audio. Auth is an AI_GATEWAY_API_KEY if set,
// otherwise the deployment's own OIDC token (no key to manage).

const GW = 'https://ai-gateway.vercel.sh';
export const CLAUDE_MODEL = process.env.SQ_MODEL || 'anthropic/claude-haiku-5.5';

export function gwToken(req) {
  return (
    process.env.AI_GATEWAY_API_KEY ||
    (req && req.headers && req.headers['x-vercel-oidc-token']) ||
    process.env.VERCEL_OIDC_TOKEN ||
    ''
  );
}

function withTimeout(ms) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  return { signal: ac.signal, done: () => clearTimeout(t) };
}

// Ask Claude. Returns the reply text, or throws.
export async function claude({ req, system, messages, maxTokens = 220, temperature = 0.5, timeoutMs = 6500, model }) {
  const token = gwToken(req);
  if (!token) throw new Error('no gateway credential');
  const to = withTimeout(timeoutMs);
  try {
    const r = await fetch(`${GW}/v1/messages`, {
      method: 'POST',
      signal: to.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model: model || CLAUDE_MODEL, system, messages, max_tokens: maxTokens, temperature }),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`gateway ${r.status}: ${text.slice(0, 200)}`);
    const data = JSON.parse(text);
    const out = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!out) throw new Error('empty completion');
    return out;
  } finally {
    to.done();
  }
}

// Text to speech through the gateway. Returns { buf, type }.
export async function speech({ req, model, text, voice, instructions, format = 'mp3', speed, timeoutMs = 14000 }) {
  const token = gwToken(req);
  if (!token) throw new Error('no gateway credential');
  const body = { text, outputFormat: format };
  if (voice) body.voice = voice;
  if (instructions) body.instructions = instructions;
  if (speed) body.speed = speed;
  const to = withTimeout(timeoutMs);
  try {
    const r = await fetch(`${GW}/v4/ai/speech-model`, {
      method: 'POST',
      signal: to.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'ai-gateway-protocol-version': '0.0.1',
        'ai-speech-model-specification-version': '4',
        'ai-model-id': model,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const raw = await r.text();
    if (!r.ok) throw new Error(`speech ${model} ${r.status}: ${raw.slice(0, 200)}`);
    const j = JSON.parse(raw);
    if (!j.audio) throw new Error(`speech ${model}: no audio`);
    const buf = Buffer.from(j.audio, 'base64');
    if (buf.length < 800) throw new Error(`speech ${model}: audio too short (${buf.length}b)`);
    const type = j.mediaType || j.contentType || (format === 'wav' ? 'audio/wav' : format === 'mp3' ? 'audio/mpeg' : 'application/octet-stream');
    return { buf, type };
  } finally {
    to.done();
  }
}

// Speech to text through the gateway.
export async function transcribe({ req, model, audioB64, mediaType, timeoutMs = 14000 }) {
  const token = gwToken(req);
  if (!token) throw new Error('no gateway credential');
  const to = withTimeout(timeoutMs);
  try {
    const r = await fetch(`${GW}/v4/ai/transcription-model`, {
      method: 'POST',
      signal: to.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'ai-gateway-protocol-version': '0.0.1',
        'ai-transcription-model-specification-version': '4',
        'ai-model-id': model,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ audio: audioB64, mediaType }),
    });
    const raw = await r.text();
    if (!r.ok) throw new Error(`transcribe ${model} ${r.status}: ${raw.slice(0, 200)}`);
    const j = JSON.parse(raw);
    return String(j.text || '').trim();
  } finally {
    to.done();
  }
}
