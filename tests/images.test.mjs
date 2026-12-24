// tests/images.test.mjs — every picture is a file in this repo.
// On 2026-12-24 all 24 agent portraits went down because they were linked from cdn.midjourney.com, which
// started answering embedded pictures with a Cloudflare challenge (HTTP 403). H's rule: no external image links.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = fs.readdirSync(ROOT).filter((f) => /\.(html|js|css)$/.test(f));

test('no picture is loaded from another company\'s server', () => {
  const bad = [];
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of s.matchAll(/https?:\/\/([\w.-]+)[^\s"'()<>]*\.(?:png|jpe?g|gif|webp|avif)\b/gi)) {
      if (!/(^|\.)(squadron\.tel|island\.contact)$/.test(m[1])) bad.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('every local agent picture the pages ask for exists', () => {
  const s = files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  const want = new Set([...s.matchAll(/\/agents\/[\w-]+\.webp/g)].map((m) => m[0]));
  assert.ok(want.size >= 40);
  for (const w of want) assert.ok(fs.existsSync(path.join(ROOT, w)), w);
});
