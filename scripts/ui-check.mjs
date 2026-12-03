import { chromium, webkit, devices } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { BASE_PATH } from '../site.config.mjs';

const SAMPLE = 'sample-passphrase';
const baseUrl = process.env.CREDIT_URL || `http://127.0.0.1:47322${BASE_PATH}`;
const engineName = process.env.CREDIT_ENGINE || 'chromium';
const artifacts = process.env.ARTIFACTS || '/opt/cursor/artifacts';
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const engine = engineName === 'webkit' ? webkit : chromium;
const browser = await engine.launch(engineName === 'webkit'
  ? { headless: true }
  : { executablePath: chromePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const iPhone = {
  ...devices['iPhone 13'],
  deviceScaleFactor: 2,
  colorScheme: 'dark',
};
const context = await browser.newContext(iPhone);
const page = await context.newPage();
page.setDefaultTimeout(90_000);
const failures = [];

function check(name, ok, detail = '') {
  if (ok) console.log(`ok ${name}`);
  else failures.push(`${name}${detail ? `: ${detail}` : ''}`);
}

try {
  await mkdir(artifacts, { recursive: true });
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.getByRole('heading', { name: 'Credit', level: 1 }).waitFor();
  check('install hint', await page.locator('#install-hint').count() > 0);
  await page.screenshot({ path: `${artifacts}/lock_screen.png` });

  const passphrase = page.getByRole('textbox', { name: 'Passphrase', exact: true });
  await passphrase.fill('wrong-passphrase');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByRole('alert').filter({ hasText: "didn't unlock" }).waitFor();
  check('wrong passphrase stays locked', await page.getByText('Equifax').count() === 0);

  await passphrase.fill(SAMPLE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByRole('heading', { name: 'Equifax', level: 3, exact: true }).first().waitFor();
  await page.getByText('Northwind Collections').first().waitFor();
  check('score', (await page.getByText('714').count()) > 0);
  check('not on file', (await page.getByText('Not on file').count()) >= 2);
  check('disputes', (await page.getByRole('heading', { name: /Disputes/ }).count()) > 0);
  check('calls', (await page.getByRole('heading', { name: /Needs a phone call/ }).count()) > 0);
  check('steps', (await page.getByRole('heading', { name: /Next steps/ }).count()) > 0);
  check('sample banner', (await page.locator('#sample-banner').count()) > 0);
  check('passphrase not in url', !page.url().includes(SAMPLE));

  const storage = await page.evaluate(async () => {
    const idb = indexedDB.databases ? await indexedDB.databases() : [];
    return { local: localStorage.length, session: sessionStorage.length, idb: idb.length, cookie: document.cookie };
  });
  check('no web storage', storage.local === 0 && storage.session === 0 && storage.idb === 0 && storage.cookie === '', JSON.stringify(storage));

  const leaked = await page.evaluate(async () => {
    if (!('caches' in window)) return [];
    const found = [];
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const text = response ? await response.text() : '';
        if (text.includes('Northwind Collections') || text.includes('sample-passphrase')) found.push(request.url);
      }
    }
    return found;
  });
  check('cache has no plaintext', leaked.length === 0, leaked.join(','));

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no horizontal overflow', overflow <= 1, String(overflow));
  await page.screenshot({ path: `${artifacts}/dashboard.png` });
  await page.screenshot({ path: `${artifacts}/dashboard_full.png`, fullPage: true });

  await page.setViewportSize({ width: 320, height: 700 });
  const narrow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('320px overflow', narrow <= 1, String(narrow));
  await page.setViewportSize({ width: 390, height: 844 });

  await page.getByRole('button', { name: 'Lock' }).click();
  await passphrase.waitFor();
  check('lock clears report', await page.getByText('Northwind Collections').count() === 0);

  const encrypt = await page.request.get(new URL('encrypt.html', baseUrl));
  const sample = await page.request.get(new URL('sample-data.json', baseUrl));
  const data = await page.request.get(new URL('data.enc.json', baseUrl));
  const robots = await page.request.get(new URL('robots.txt', baseUrl));
  const manifest = await page.request.get(new URL('manifest.webmanifest', baseUrl));
  check('encrypt page not deployed', encrypt.status() === 404, String(encrypt.status()));
  check('sample json not deployed', sample.status() === 404, String(sample.status()));
  check('encrypted file deployed', data.status() === 200, String(data.status()));
  check('robots', (await robots.text()).includes('Disallow'));
  const manifestJson = await manifest.json();
  check('manifest scope', manifestJson.scope === BASE_PATH && manifestJson.start_url === BASE_PATH);

  if (engineName === 'chromium') {
    await page.goto(baseUrl);
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 20_000 }).catch(() => null);
    const ready = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return Boolean(navigator.serviceWorker.controller);
    });
    check('service worker controls page', ready);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const offlineLock = await page.getByRole('textbox', { name: 'Passphrase', exact: true }).count();
    check('offline shell', offlineLock > 0, String(offlineLock));
    if (offlineLock > 0) {
      await page.getByRole('textbox', { name: 'Passphrase', exact: true }).fill(SAMPLE);
      await page.getByRole('button', { name: 'Unlock' }).click();
      await page.getByRole('heading', { name: 'Equifax', level: 3, exact: true }).first().waitFor();
      check('offline decrypt', true);
    }
  }
} catch (err) {
  failures.push(err instanceof Error ? err.stack || err.message : String(err));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`ui check passed (${engineName})`);
