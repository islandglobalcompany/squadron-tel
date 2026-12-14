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

// A model the account may not use yet (free-tier gateway) answers 402/403 "buy credit". Remember that per
// model for 10 minutes so later requests skip it instantly instead of paying a round trip each time.
const BLOCK_MS = 10 * 60 * 1000;
const blocked = new Map();
export const CREDIT_RE = /free tier|buy ai gateway credit|insufficient (funds|credit)|credit required/i;
export function isBlocked(model) {
  const until = blocked.get(model);
  if (!until) return false;
  if (Date.now() > until) { blocked.delete(model); return false; }
  return true;
}
function noteFailure(model, status, text) {
  if ((status === 402 || status === 403) && CREDIT_RE.test(text)) blocked.set(model, Date.now() + BLOCK_MS);
}
export function resetBlocked() { blocked.clear(); }

function withTimeout(ms) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  return { signal: ac.signal, done: () => clearTimeout(t) };
}

// The model spent its token budget (on hidden thinking, or on a reply that ran long). Never send half a word to a
// visitor: keep whole sentences when there are any, otherwise treat it as an empty completion (retried once, then KB).
function finish(data, out) {
  if (data && data.stop_reason === 'max_tokens') {
    const whole = out.replace(/[^.!?]*$/, '').trim();
    if (whole.length >= 20) return whole;
    const e = new Error(`truncated completion (stop_reason=max_tokens, output_tokens=${data.usage && data.usage.output_tokens})`);
    e.empty = true;
    throw e;
  }
  return out;
}

// Hidden thinking uses the same token budget as the visible reply and can use all of it, so support replies are
// requested without it. If a gateway ever rejects the parameter, stop sending it and say so once in the log.
let thinkingParam = { thinking: { type: 'disabled' } };
function thinkingRejected(status, text) {
  if (status === 400 && thinkingParam && /thinking/i.test(text)) {
    console.error('[gateway] thinking parameter rejected, sending requests without it:', String(text).slice(0, 120));
    thinkingParam = null;
    return true;
  }
  return false;
}
export function resetThinking() { thinkingParam = { thinking: { type: 'disabled' } }; }

// An empty completion says why in the log (stop reason and block types), so it can be fixed, not guessed at.
function emptyError(data) {
  const types = (data && Array.isArray(data.content) ? data.content : []).map((b) => b && b.type).join(',') || 'none';
  const e = new Error(`empty completion (stop_reason=${data && data.stop_reason}, blocks=${types}, output_tokens=${data && data.usage && data.usage.output_tokens})`);
  e.empty = true;
  return e;
}

// Ask Claude. Direct Anthropic API first when ANTHROPIC_API_KEY is set, otherwise (or if that fails)
// through the AI Gateway. Returns the reply text, or throws.
export async function claude(opts) {
  // A one-off empty completion is retried once (not on the phone: opts.retryEmpty === false), but only
  // while there is time left, so a slow first attempt never doubles the visitor's wait.
  const t0 = Date.now();
  try {
    return await claudeOnce(opts);
  } catch (e) {
    const budget = (opts.timeoutMs || 6500) / 2;
    if (e && e.empty && opts.retryEmpty !== false && Date.now() - t0 < budget) return claudeOnce(opts);
    throw e;
  }
}

async function claudeOnce(opts) {
  const key = process.env.ANTHROPIC_API_KEY;
  let direct;
  if (key) {
    try {
      return await anthropicDirect({ ...opts, key });
    } catch (e) {
      direct = e;
    }
  }
  try {
    return await gatewayClaude(opts);
  } catch (e) {
    if (direct) e.message = `${e.message} (direct: ${direct.message})`;
    throw e;
  }
}

async function anthropicDirect({ system, messages, maxTokens = 220, temperature = 0.5, timeoutMs = 6500, key }) {
  const to = withTimeout(timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: to.signal,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.SQ_DIRECT_MODEL || 'claude-haiku-5-5', system, messages, max_tokens: maxTokens, temperature, ...thinkingParam }),
    });
    const text = await r.text();
    if (!r.ok) {
      if (thinkingRejected(r.status, text)) return anthropicDirect({ system, messages, maxTokens, temperature, timeoutMs, key });
      throw new Error(`anthropic ${r.status}: ${text.slice(0, 160)}`);
    }
    const data = JSON.parse(text);
    const out = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!out) throw emptyError(data);
    return finish(data, out);
  } finally {
    to.done();
  }
}

async function gatewayClaude({ req, system, messages, maxTokens = 220, temperature = 0.5, timeoutMs = 6500, model }) {
  const token = gwToken(req);
  if (!token) throw new Error('no gateway credential');
  const useModel = model || CLAUDE_MODEL;
  if (isBlocked(useModel)) throw new Error(`gateway ${useModel} skipped: credit required`);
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
      body: JSON.stringify({ model: useModel, system, messages, max_tokens: maxTokens, temperature, ...thinkingParam }),
    });
    const text = await r.text();
    if (!r.ok) {
      if (thinkingRejected(r.status, text)) return gatewayClaude({ req, system, messages, maxTokens, temperature, timeoutMs, model });
      noteFailure(useModel, r.status, text);
      throw new Error(`gateway ${r.status}: ${text.slice(0, 200)}`);
    }
    const data = JSON.parse(text);
    const out = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!out) throw emptyError(data);
    return finish(data, out);
  } finally {
    to.done();
  }
}

// Text to speech through the gateway. Returns { buf, type }.
export async function speech({ req, model, text, voice, instructions, format = 'mp3', speed, timeoutMs = 14000 }) {
  const token = gwToken(req);
  if (!token) throw new Error('no gateway credential');
  if (isBlocked(model)) throw new Error(`speech ${model} skipped: credit required`);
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
    if (!r.ok) { noteFailure(model, r.status, raw); throw new Error(`speech ${model} ${r.status}: ${raw.slice(0, 200)}`); }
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
