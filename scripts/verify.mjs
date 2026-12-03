import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { b64ToBytes, decryptString, encryptString } from '../lib/crypto.mjs';
import { createSessionGuard } from '../lib/lock.mjs';
import { assertValidReport } from '../lib/validate.mjs';
import { BASE_PATH, PAGES_URL, REPO } from '../site.config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLE = 'sample-passphrase';

async function read(path) {
  return readFile(join(root, path), 'utf8');
}

test('session guard covers immediately and locks after the idle window', () => {
  let now = 0;
  const timers = [];
  const events = [];
  const guard = createSessionGuard({
    ms: 180_000,
    now: () => now,
    schedule(fn, delay) {
      const item = { fn, at: now + delay, cancelled: false, fired: false };
      timers.push(item);
      return item;
    },
    cancel(id) { id.cancelled = true; },
    onCover() { events.push('cover'); },
    onUncover() { events.push('uncover'); },
    onLock() { events.push('lock'); },
  });

  guard.background();
  assert.deepEqual(events, []);
  guard.markOpen();
  guard.background();
  assert.deepEqual(events, ['cover']);
  now = 10_000;
  guard.foreground();
  assert.deepEqual(events, ['cover', 'uncover']);

  guard.background();
  now = 10_000 + 60_000;
  guard.background();
  now = 10_000 + 180_000;
  guard.foreground();
  assert.deepEqual(events, ['cover', 'uncover', 'cover', 'lock']);

  events.length = 0;
  guard.markOpen();
  guard.background();
  now += 180_000;
  for (const timer of timers) {
    if (!timer.cancelled && !timer.fired && timer.at <= now) {
      timer.fired = true;
      timer.fn();
    }
  }
  assert.deepEqual(events, ['cover', 'lock']);
  events.length = 0;
  guard.foreground();
  assert.deepEqual(events, []);
  guard.markOpen();
  guard.lock();
  guard.lock();
  assert.deepEqual(events, ['lock']);
});

test('sample report matches the schema rules', async () => {
  const sampleText = await read('sample-data.json');
  const sample = JSON.parse(sampleText);
  assert.equal(sample.sample, true);
  assert.match(sample.disclaimer, /FICTIONAL SAMPLE/);
  assert.equal(sampleText.includes(SAMPLE), false);
  assertValidReport(sample);
  assert.throws(() => assertValidReport({ ...sample, asOf: 'yesterday' }), /asOf/);
  assert.throws(() => assertValidReport({
    ...sample,
    bureaus: sample.bureaus.map((bureau, index) => (index === 0 ? { ...bureau, score: 5000 } : bureau)),
  }), /score/);
});

test('sample fixture round-trips and the shipped file rejects the sample passphrase', { timeout: 180_000 }, async () => {
  const started = Date.now();
  const sampleText = await read('sample-data.json');
  const first = await encryptString(sampleText, SAMPLE);
  const second = await encryptString(sampleText, SAMPLE);
  assert.equal(first.v, 1);
  assert.equal(first.kdf, 'PBKDF2-SHA256');
  assert.equal(first.cipher, 'AES-256-GCM');
  assert.equal(first.iterations, 600_000);
  assert.equal(b64ToBytes(first.salt).length, 16);
  assert.equal(b64ToBytes(first.iv).length, 12);
  assert.ok(b64ToBytes(first.ct).length >= 17);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ct, second.ct);
  assert.equal(await decryptString(first, SAMPLE), sampleText);
  await assert.rejects(() => decryptString(first, 'wrong-passphrase'), /UNLOCK_FAILED/);
  await assert.rejects(() => decryptString({ ...first, iterations: 1000 }, SAMPLE), /BAD_ENVELOPE/);

  const raw = await read('public/data.enc.json');
  const envelope = JSON.parse(raw);
  assert.equal(envelope.v, 1);
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.cipher, 'AES-256-GCM');
  assert.equal(envelope.iterations, 600_000);
  assert.equal(typeof envelope.salt, 'string');
  assert.equal(typeof envelope.iv, 'string');
  assert.equal(typeof envelope.ct, 'string');
  assert.equal(b64ToBytes(envelope.salt).length, 16);
  assert.equal(b64ToBytes(envelope.iv).length, 12);
  assert.ok(b64ToBytes(envelope.ct).length >= 17);
  assert.equal(raw.includes(SAMPLE), false);
  await assert.rejects(() => decryptString(envelope, SAMPLE), /UNLOCK_FAILED/);
  console.log(`crypto checks finished in ${Date.now() - started}ms`);
});

test('pages config, manifest, and install notes stay in sync', async () => {
  assert.equal(BASE_PATH, '/Credit/');
  assert.equal(PAGES_URL, 'https://smmeyer83.github.io/Credit/');
  assert.equal(REPO, 'smmeyer83/Credit');
  const manifest = JSON.parse(await read('public/manifest.webmanifest'));
  assert.equal(manifest.start_url, BASE_PATH);
  assert.equal(manifest.scope, BASE_PATH);
  assert.equal(manifest.id, BASE_PATH);
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(icon.src.startsWith(`${BASE_PATH}icons/`), icon.src);

  const index = await read('index.html');
  for (const needle of [
    'apple-mobile-web-app-capable',
    'apple-mobile-web-app-title',
    'apple-mobile-web-app-status-bar-style',
    'apple-touch-icon',
    'viewport-fit=cover',
    'noindex',
    'mobile-web-app-capable',
  ]) {
    assert.ok(index.includes(needle), needle);
  }

  const readme = await read('README.md');
  for (const needle of [
    SAMPLE,
    PAGES_URL,
    REPO,
    'GitHub Actions',
    'Add to Home Screen',
    'iOS 16.4',
    'Chrome',
    '600000',
  ]) {
    assert.ok(readme.includes(needle), `README is missing ${needle}`);
  }

  const workflow = await read('.github/workflows/pages.yml');
  assert.match(workflow, /path:\s*dist/);
  assert.match(workflow, /deploy-pages/);
  assert.equal(workflow.includes(SAMPLE), false);
  assert.equal(workflow.includes('CREDIT_PASSPHRASE'), false);

  const ui = await read('scripts/ui-check.mjs');
  assert.ok(ui.includes(SAMPLE));

  const sources = [
    'src/main.ts',
    'src/render.ts',
    'src/encrypt-page.ts',
    'src/style.css',
    'index.html',
    'encrypt.html',
    'scripts/encrypt.mjs',
    'lib/crypto.mjs',
  ];
  const banned = [
    'beforeinstallprompt',
    'showOpenFilePicker',
    'showSaveFilePicker',
    'userAgentData',
    'localStorage',
    'sessionStorage',
    'indexedDB',
  ];
  for (const path of sources) {
    const text = await read(path);
    for (const word of banned) assert.equal(text.includes(word), false, `${path} contains ${word}`);
  }
});
