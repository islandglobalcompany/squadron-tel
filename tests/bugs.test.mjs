// tests/bugs.test.mjs — bug reports from the widget: validation, storage, the public endpoint and the private inbox.
//   node --test tests/bugs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { callHandler, quietConsole } from './lib/harness.mjs';
import bugHandler from '../api/bug.js';
import bugsHandler, { protectedHost } from '../api/bugs.js';
import chatHandler from '../api/chat.js';
import { TENANTS, findTenant, originAllowed } from '../api/_tenants.js';
import { validateReport, decodeScreenshot, saveReport, listReports, readReport, readShot, storeConfigured, LIMITS } from '../lib/bugs.js';
import { resetRate } from '../lib/rate.js';

quietConsole();
const ISLAND = Object.keys(TENANTS).find((k) => TENANTS[k].id === 'island');
const SQUADRON = Object.keys(TENANTS).find((k) => TENANTS[k].id === 'squadron');
const STATION = Object.keys(TENANTS).find((k) => TENANTS[k].id === 'station');
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]).toString('base64');
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(40, 2)]).toString('base64');
const good = (o = {}) => ({ key: ISLAND, description: 'The checkout button does nothing when I click it.', page: 'https://example.org/cart', ua: 'Test/1.0', viewport: '1200x800 @1x', errors: ['TypeError: x is undefined'], ...o });
const post = (body, origin = 'https://example.org') => callHandler(bugHandler, { method: 'POST', url: '/api/bug', headers: { origin }, body });

// An in-memory stand-in for @vercel/blob.
function fakeBlob() {
  const files = new Map();
  return {
    files,
    async put(p, body, o) {
      if (o.access !== 'private') throw new Error('must be private');
      if (files.has(p) && !o.allowOverwrite) throw new Error('exists');
      files.set(p, Buffer.isBuffer(body) ? body : Buffer.from(body));
      return { pathname: p };
    },
    async list({ prefix }) { return { blobs: [...files.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname })) }; },
    async get(p) { return files.has(p) ? { stream: new Response(files.get(p)).body } : null; },
  };
}

test('island tenant: bug reports on, any https site, nothing else', () => {
  const t = findTenant(ISLAND);
  assert.equal(t.bugs, true);
  assert.equal(originAllowed(t, 'https://hi-fi.world'), true);
  assert.equal(originAllowed(t, 'https://www.noho.gallery'), true);
  assert.equal(originAllowed(t, 'http://hi-fi.world'), false);
  assert.equal(originAllowed(t, 'https://evil.com/x'), false);
  assert.equal(originAllowed(t, 'javascript:alert(1)'), false);
  assert.equal(originAllowed(findTenant(STATION), 'https://station.tel'), true);
  assert.equal(originAllowed(findTenant(STATION), 'https://example.org'), false);
});

test('chat config tells the widget whether bug reports are on', async () => {
  const on = await callHandler(chatHandler, { method: 'GET', url: '/api/chat?key=' + ISLAND, headers: { origin: 'https://hi-fi.world' } });
  assert.equal(on.status, 200);
  assert.equal(on.json.bugs, true);
  assert.match(on.json.greeting, /can't answer questions about this site/);
  // Station is an Island site: its own agent, with the Island look and bug reports.
  const station = await callHandler(chatHandler, { method: 'GET', url: '/api/chat?key=' + STATION, headers: { origin: 'https://station.tel' } });
  assert.equal(station.json.bugs, true);
  assert.equal(station.json.theme, 'island90s');
  assert.match(station.json.greeting, /I'm Alex, an AI agent/);
  assert.equal(on.json.theme, 'island90s');
  // An account that has not turned them on gets neither.
  const { bugs, theme } = TENANTS[STATION];
  try {
    delete TENANTS[STATION].bugs;
    delete TENANTS[STATION].theme;
    const off = await callHandler(chatHandler, { method: 'GET', url: '/api/chat?key=' + STATION, headers: { origin: 'https://station.tel' } });
    assert.equal(off.json.bugs, false);
    assert.equal(off.json.theme, '');
  } finally {
    Object.assign(TENANTS[STATION], { bugs, theme });
  }
  const bad = await callHandler(chatHandler, { method: 'GET', url: '/api/chat?key=' + ISLAND, headers: { origin: 'http://hi-fi.world' } });
  assert.equal(bad.status, 403);
});

test('island chat answers honestly and hands everything else to a person', async () => {
  const ask = (m) => callHandler(chatHandler, { method: 'POST', url: '/api/chat', headers: { origin: 'https://hi-fi.world' }, body: { key: ISLAND, message: m } });
  const bug = await ask('I found a bug');
  assert.equal(bug.json.answered, true);
  assert.match(bug.json.reply, /Report a bug/);
  const ai = await ask('are you a bot?');
  assert.match(ai.json.reply, /automated assistant/);
  const other = await ask('What is the weather in Paris tomorrow?');
  assert.equal(other.json.answered, false);
  assert.match(other.json.reply, /info@island\.contact/);
  for (const m of ['How much does this site cost?', 'When will my order arrive?']) {
    const r = await ask(m);
    assert.doesNotMatch(r.json.reply, /\$\d|business days|free shipping/i, m);
  }
});

test('validateReport: accepts a good report, trims, caps and rejects junk', () => {
  const ok = validateReport(good({ email: 'a@b.co', screenshot: JPEG }));
  assert.equal(ok.ok, true);
  assert.equal(ok.report.hasScreenshot, true);
  assert.match(ok.report.id, /^\d{8}T\d{6}Z-[0-9a-f]{8}$/);
  assert.equal(ok.report.email, 'a@b.co');
  assert.equal(validateReport(good({ description: '  hi ' })).ok, false);
  assert.equal(validateReport(good({ description: undefined })).ok, false);
  assert.equal(validateReport(good({ email: 'not-an-email' })).ok, false);
  assert.equal(validateReport(null).ok, false);
  const long = validateReport(good({ description: 'x'.repeat(5000), errors: Array.from({ length: 20 }, (_, i) => 'e' + i + 'y'.repeat(900)) }));
  assert.equal(long.report.description.length, LIMITS.description);
  assert.equal(long.report.errors.length, LIMITS.errors);
  assert.ok(long.report.errors.every((e) => e.length <= LIMITS.errorLen));
  assert.equal(validateReport(good({ description: 'broken\u0000 \u0007thing here' })).report.description, 'broken thing here');
});

test('decodeScreenshot: only real images, checked by their bytes', () => {
  assert.equal(decodeScreenshot(undefined).shot, null);
  assert.equal(decodeScreenshot(JPEG).shot.type, 'image/jpeg');
  assert.equal(decodeScreenshot(PNG).shot.type, 'image/png');
  const fakePng = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>-----').toString('base64');
  assert.equal(decodeScreenshot(fakePng).ok, false);
  assert.equal(decodeScreenshot('data:text/html;base64,PGI+').ok, false);
  assert.equal(decodeScreenshot('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(decodeScreenshot('http://evil.example/a.png').ok, false);
  assert.equal(decodeScreenshot('data:image/jpeg;base64,' + 'A'.repeat(LIMITS.screenshotChars)).ok, false);
});

test('POST /api/bug: accepted from an Island site, honest that nothing is stored without a store', async () => {
  resetRate();
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_STORE_ID;
  const r = await post(good({ screenshot: JPEG }));
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.stored, false, 'must not claim a report was saved when no store exists');
  assert.equal(r.headers['access-control-allow-origin'], 'https://example.org');
  assert.match(r.json.id, /^\d{8}T/);
});

test('POST /api/bug: refuses what it should', async () => {
  resetRate();
  assert.equal((await post(good({ key: 'nope' }))).status, 401);
  TENANTS[STATION].bugs = false;
  try {
    assert.equal((await post(good({ key: STATION }), 'https://station.tel')).status, 401, 'tenants without bug reports cannot use it');
  } finally {
    TENANTS[STATION].bugs = true;
  }
  assert.equal((await post(good(), 'http://example.org')).status, 403);
  assert.equal((await post(good({ description: 'no' }))).status, 400);
  assert.equal((await post(good({ screenshot: 'data:image/png;base64,AAAA' }))).status, 400);
  assert.equal((await callHandler(bugHandler, { method: 'GET', url: '/api/bug' })).status, 405);
  const pre = await callHandler(bugHandler, { method: 'OPTIONS', url: '/api/bug', headers: { origin: 'https://example.org' } });
  assert.equal(pre.status, 200);
  const trap = await post(good({ website: 'http://spam' }));
  assert.equal(trap.json.id, 'ignored');
  assert.equal(trap.json.stored, false);
});

test('POST /api/bug: rate limited', async () => {
  resetRate();
  let last;
  for (let i = 0; i < 8; i++) last = await post(good());
  assert.equal(last.status, 429);
  resetRate();
});

test('the squadron.tel support widget can file bugs too', async () => {
  resetRate();
  const r = await post(good({ key: SQUADRON, page: 'https://squadron.tel/support' }), 'https://squadron.tel');
  assert.equal(r.status, 200);
  assert.equal((await post(good({ key: SQUADRON }), 'https://example.org')).status, 403);
});

test('store: report and screenshot saved privately; listing and reading back', async () => {
  const blob = fakeBlob();
  const v = validateReport(good({ screenshot: PNG, email: 'who@x.co' }));
  assert.equal(await saveReport(v.report, v.shot, { blob, env: { BLOB_READ_WRITE_TOKEN: 't' } }), true);
  assert.ok([...blob.files.keys()].some((k) => k.endsWith('.png')));
  assert.ok([...blob.files.keys()].some((k) => k.endsWith('.json')));
  const v2 = validateReport(good({ description: 'second report about the menu' }), new Date(Date.now() + 5000));
  await saveReport(v2.report, v2.shot, { blob, env: { BLOB_READ_WRITE_TOKEN: 't' } });
  const list = await listReports({ blob });
  assert.equal(list.length, 2);
  assert.equal(list[0].description, 'second report about the menu', 'newest first');
  assert.equal((await readReport(v.report.id, { blob })).email, 'who@x.co');
  assert.equal((await readShot(v.report.id, { blob })).type, 'image/png');
  assert.equal(await readShot(v2.report.id, { blob }), null);
  assert.equal(await readReport('../../etc/passwd', { blob }), null);
  assert.equal(await saveReport(v.report, v.shot, { blob, env: {} }), false, 'no store configured, nothing claimed');
  const failing = { put: async () => { throw new Error('boom'); } };
  assert.equal(await saveReport(v.report, v.shot, { blob: failing, env: { BLOB_READ_WRITE_TOKEN: 't' } }), false);
  assert.equal(storeConfigured({}), false);
  assert.equal(storeConfigured({ BLOB_READ_WRITE_TOKEN: 'x' }), true);
});

test('inbox API: only on protected *.vercel.app hosts', async () => {
  const blob = fakeBlob();
  const v = validateReport(good({ screenshot: JPEG }));
  await saveReport(v.report, v.shot, { blob, env: { BLOB_READ_WRITE_TOKEN: 't' } });
  const deps = { blob, env: { BLOB_READ_WRITE_TOKEN: 't' } };
  const call = (host, query = {}) => callHandler((req, res) => bugsHandler(req, res, deps), { url: '/api/bugs', headers: { host }, query });
  assert.equal((await call('squadron.tel')).status, 404);
  assert.equal((await call('www.squadron.tel')).status, 404);
  assert.equal((await call('evilsquadron.tel.example.com')).status, 404);
  assert.equal((await call('squadron.tel.vercel.app.evil.com')).status, 404);
  const list = await call('squadron-tel.vercel.app');
  assert.equal(list.status, 200);
  assert.equal(list.json.reports.length, 1);
  assert.equal((await call('squadron-tel.vercel.app', { id: v.report.id })).json.description, good().description);
  const shot = await call('squadron-tel.vercel.app', { id: v.report.id, shot: '1' });
  assert.equal(shot.status, 200);
  assert.equal(shot.headers['content-type'], 'image/jpeg');
  assert.equal((await call('squadron-tel.vercel.app', { id: 'bad id' })).status, 404);
  const none = await callHandler((req, res) => bugsHandler(req, res, { env: {} }), { url: '/api/bugs', headers: { host: 'squadron-tel.vercel.app' } });
  assert.equal(none.json.configured, false);
  assert.equal(protectedHost('squadron-tel.vercel.app'), true);
  assert.equal(protectedHost('squadron.tel'), false);
});
