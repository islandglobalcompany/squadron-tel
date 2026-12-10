// tests/lib/harness.mjs — shared helpers for the Monte Carlo and UX test suites.
// - seeded PRNG so every run is reproducible
// - callHandler(): runs a Vercel-style (req, res) handler in-process and captures the response
// - gateway mock: replaces global fetch for ai-gateway.vercel.sh with scripted behaviour
import { Buffer } from 'node:buffer';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const r = mulberry32(seed);
  const api = {
    r,
    int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)),
    chance: (p) => r() < p,
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    weighted(pairs) {
      const total = pairs.reduce((s, [, w]) => s + w, 0);
      let x = r() * total;
      for (const [v, w] of pairs) {
        x -= w;
        if (x <= 0) return v;
      }
      return pairs[pairs.length - 1][0];
    },
    hex: (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join(''),
  };
  return api;
}

// Run a handler like Vercel would. Returns { status, headers, body (Buffer), text, json }.
export async function callHandler(handler, { method = 'GET', url = '/', headers = {}, body, query } = {}) {
  const u = new URL(url, 'https://squadron.tel');
  const q = {};
  for (const [k, v] of u.searchParams) q[k] = v;
  const req = { method, url: u.pathname + u.search, headers: { host: 'squadron.tel', ...headers }, body, query: query || q };
  const out = { status: 200, headers: {}, chunks: [] };
  let done;
  const finished = new Promise((res) => (done = res));
  const res = {
    setHeader(k, v) { out.headers[String(k).toLowerCase()] = v; return res; },
    getHeader(k) { return out.headers[String(k).toLowerCase()]; },
    status(c) { out.status = c; return res; },
    json(o) { out.headers['content-type'] ??= 'application/json'; out.chunks.push(Buffer.from(JSON.stringify(o))); done(); return res; },
    send(b) { out.chunks.push(Buffer.isBuffer(b) ? b : Buffer.from(String(b ?? ''))); done(); return res; },
    end(b) { if (b != null) out.chunks.push(Buffer.isBuffer(b) ? b : Buffer.from(String(b))); done(); return res; },
    write(b) { out.chunks.push(Buffer.isBuffer(b) ? b : Buffer.from(String(b))); return res; },
  };
  try {
    const ret = handler(req, res);
    if (ret && typeof ret.then === 'function') await ret;
    else await Promise.race([finished, Promise.resolve()]);
  } catch (e) {
    // An uncaught throw is what Vercel reports as a 500 FUNCTION_INVOCATION_FAILED.
    out.status = 500;
    out.chunks = [Buffer.from(JSON.stringify({ error: 'FUNCTION_INVOCATION_FAILED', detail: String(e && e.message) }))];
  }
  const buf = Buffer.concat(out.chunks);
  return {
    status: out.status,
    headers: out.headers,
    body: buf,
    get text() { return buf.toString('utf8'); },
    get json() { try { return JSON.parse(buf.toString('utf8')); } catch { return null; } },
  };
}

// Silence the handlers' own console.error noise during large runs, but keep a count.
export function quietConsole() {
  const counts = { error: 0, warn: 0, log: 0 };
  const orig = { error: console.error, warn: console.warn, log: console.log };
  console.error = () => { counts.error++; };
  console.warn = () => { counts.warn++; };
  return { counts, restore() { console.error = orig.error; console.warn = orig.warn; console.log = orig.log; } };
}

// Make the gateway's multi-second timeouts cheap: any timer >= 1000 ms runs 200x faster.
export function speedUpLongTimers(factor = 200) {
  const orig = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => orig(fn, ms >= 1000 ? ms / factor : ms, ...a);
  return () => { globalThis.setTimeout = orig; };
}

// ---- scripted AI Gateway -------------------------------------------------------------
// gw.claude / gw.speech[model] / gw.stt[model] hold a behaviour:
//   { kind: 'ok', text? }  { kind: 'http', status }  { kind: 'hang' }  { kind: 'badjson' }
//   { kind: 'empty' }  { kind: 'throw' }  { kind: 'tiny' }  { kind: 'noaudio' }
//   { kind: 'credit' }  = a free-tier gateway account: 403 "Free tier users do not have access to this model"
// gw.direct = behaviour of api.anthropic.com (used when ANTHROPIC_API_KEY is set).
export function wavBytes(n = 4000) {
  const b = Buffer.alloc(Math.max(n, 800));
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  return b;
}

export function installGateway() {
  const realFetch = globalThis.fetch;
  const gw = {
    claude: { kind: 'ok', text: 'Scout is ninety-nine dollars a month. Want details on Commander?' },
    speech: {},
    stt: {},
    defaultSpeech: { kind: 'ok' },
    defaultStt: { kind: 'ok', text: 'how much does the scout plan cost' },
    direct: { kind: 'ok', text: 'Scout is ninety-nine dollars a month. Want details on Commander?' },
    calls: { claude: 0, speech: 0, stt: 0, direct: 0, other: 0 },
    byModel: {},
    last: { claude: null, speech: null, stt: null, direct: null },
  };
  const hang = (signal) => new Promise((_, rej) => {
    if (signal) signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); });
  });
  const reply = (status, bodyStr, type = 'application/json') =>
    new Response(bodyStr, { status, headers: { 'content-type': type } });

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input && input.url ? input.url : input);
    if (!url.includes('ai-gateway.vercel.sh') && !url.includes('api.anthropic.com')) { gw.calls.other++; return realFetch(input, init); }
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    let behaviour, kindName;
    if (url.includes('api.anthropic.com')) { kindName = 'direct'; behaviour = gw.direct; }
    else if (url.endsWith('/v1/messages')) { kindName = 'claude'; behaviour = typeof gw.claude === 'function' ? gw.claude() : gw.claude; }
    else if (url.includes('/speech-model')) { kindName = 'speech'; behaviour = gw.speech[headers['ai-model-id']] || gw.defaultSpeech; }
    else if (url.includes('/transcription-model')) { kindName = 'stt'; behaviour = gw.stt[headers['ai-model-id']] || gw.defaultStt; }
    else return reply(404, '{}');
    gw.calls[kindName]++;
    gw.last[kindName] = { url, headers, body: init.body };
    const modelKey = kindName === 'speech' || kindName === 'stt' ? headers['ai-model-id'] : (() => { try { return JSON.parse(init.body).model; } catch { return '?'; } })();
    gw.byModel[modelKey] = (gw.byModel[modelKey] || 0) + 1;
    if (behaviour.kind === 'credit') return reply(403, JSON.stringify({ error: { message: 'Free tier users do not have access to this model. Buy AI Gateway Credit at https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%3Fmodal%3Dtop-up to use it' } }));
    if (behaviour.kind === 'hang') return hang(init.signal);
    if (behaviour.kind === 'throw') throw new TypeError('fetch failed');
    if (behaviour.kind === 'http') return reply(behaviour.status, JSON.stringify({ error: 'scripted failure' }));
    if (behaviour.kind === 'badjson') return reply(200, '{"content": [ {"type": "te');
    if (kindName === 'claude' || kindName === 'direct') {
      if (behaviour.kind === 'empty') return reply(200, JSON.stringify({ content: [{ type: 'text', text: '   ' }] }));
      return reply(200, JSON.stringify({ content: [{ type: 'text', text: behaviour.text }] }));
    }
    if (kindName === 'speech') {
      if (behaviour.kind === 'noaudio') return reply(200, JSON.stringify({ warnings: [] }));
      if (behaviour.kind === 'tiny') return reply(200, JSON.stringify({ audio: Buffer.alloc(100).toString('base64') }));
      return reply(200, JSON.stringify({ audio: wavBytes(4000).toString('base64'), warnings: [] }));
    }
    if (behaviour.kind === 'empty') return reply(200, JSON.stringify({ text: '' }));
    return reply(200, JSON.stringify({ text: behaviour.text }));
  };
  return { gw, restore: () => { globalThis.fetch = realFetch; } };
}

export function pct(n, d) { return d ? Math.round((n / d) * 10000) / 100 : 0; }
