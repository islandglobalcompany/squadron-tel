// The gateway client retries a one-off empty completion once, says why when it stays empty,
// and never retries on the phone.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AI_GATEWAY_API_KEY = 'test-token-not-real';
delete process.env.ANTHROPIC_API_KEY;
const { claude, resetBlocked } = await import('../lib/gateway.js');

const realFetch = globalThis.fetch;
function mockFetch(bodies) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    const b = bodies[Math.min(calls.length - 1, bodies.length - 1)];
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
