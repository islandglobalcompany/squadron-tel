// The gateway client retries a one-off empty completion once, says why when it stays empty,
// and never retries on the phone.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AI_GATEWAY_API_KEY = 'test-token-not-real';
delete process.env.ANTHROPIC_API_KEY;
const { claude, resetBlocked, resetThinking } = await import('../lib/gateway.js');

const realFetch = globalThis.fetch;
function mockFetch(bodies) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    const b = bodies[Math.min(calls.length - 1, bodies.length - 1)];
    if (b && b.__status) return { ok: false, status: b.__status, text: async () => b.__text };
    return { ok: true, status: 200, text: async () => JSON.stringify(b) };
  };
  return calls;
}
const EMPTY = { content: [{ type: 'thinking', thinking: '' }], stop_reason: 'max_tokens', usage: { output_tokens: 220 } };
const GOOD = { content: [{ type: 'text', text: 'Hello from the model.' }], stop_reason: 'end_turn' };
const opts = { req: null, system: 's', messages: [{ role: 'user', content: 'hi' }] };

test('an empty completion is retried once and the second answer is used', async () => {
  resetBlocked();
  const calls = mockFetch([EMPTY, GOOD]);
  try {
    assert.equal(await claude(opts), 'Hello from the model.');
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = realFetch; }
});

test('two empty completions fail with the stop reason and block types in the message', async () => {
  resetBlocked();
  const calls = mockFetch([EMPTY, EMPTY]);
  try {
    await assert.rejects(() => claude(opts), /empty completion \(stop_reason=max_tokens, blocks=thinking, output_tokens=220\)/);
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = realFetch; }
});

test('the phone path never retries (retryEmpty: false)', async () => {
  resetBlocked();
  const calls = mockFetch([EMPTY, GOOD]);
  try {
    await assert.rejects(() => claude({ ...opts, retryEmpty: false }), /empty completion/);
    assert.equal(calls.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('a good first answer is one call, and other errors are not retried', async () => {
  resetBlocked();
  let calls = mockFetch([GOOD]);
  try {
    assert.equal(await claude(opts), 'Hello from the model.');
    assert.equal(calls.length, 1);
    const n = [];
    globalThis.fetch = async () => { n.push(1); return { ok: false, status: 500, text: async () => 'boom' }; };
    await assert.rejects(() => claude(opts), /gateway 500/);
    assert.equal(n.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('requests ask for no hidden thinking, so the token budget goes to the visible reply', async () => {
  resetBlocked(); resetThinking();
  const calls = mockFetch([GOOD]);
  try {
    await claude(opts);
    assert.deepEqual(calls[0].body.thinking, { type: 'disabled' });
  } finally { globalThis.fetch = realFetch; }
});

test('if the gateway rejects the thinking parameter, the request is retried without it, once, and stays without it', async () => {
  resetBlocked(); resetThinking();
  const calls = mockFetch([{ __status: 400, __text: '{"error":{"message":"thinking: unsupported"}}' }, GOOD, GOOD]);
  try {
    assert.equal(await claude(opts), 'Hello from the model.');
    assert.equal(calls.length, 2);
    assert.ok('thinking' in calls[0].body);
    assert.ok(!('thinking' in calls[1].body));
    await claude(opts);
    assert.ok(!('thinking' in calls[2].body));
  } finally { globalThis.fetch = realFetch; resetThinking(); }
});

test('a reply cut off at the token limit is trimmed to whole sentences, never half a word', async () => {
  resetBlocked(); resetThinking();
  const cut = { content: [{ type: 'text', text: 'Scout is $99 per 30 days. Commander is $299 and incl' }], stop_reason: 'max_tokens', usage: { output_tokens: 220 } };
  mockFetch([cut]);
  try {
    assert.equal(await claude(opts), 'Scout is $99 per 30 days.');
  } finally { globalThis.fetch = realFetch; }
});

test('a cut-off reply with no whole sentence is treated as empty: retried once, then an error', async () => {
  resetBlocked(); resetThinking();
  const cut = { content: [{ type: 'text', text: "Squadron doesn't guarantee acc" }], stop_reason: 'max_tokens', usage: { output_tokens: 220 } };
  const calls = mockFetch([cut, GOOD]);
  try {
    assert.equal(await claude(opts), 'Hello from the model.');
    assert.equal(calls.length, 2);
    const calls2 = mockFetch([cut, cut]);
    await assert.rejects(() => claude(opts), /truncated completion/);
    assert.equal(calls2.length, 2);
  } finally { globalThis.fetch = realFetch; }
});
