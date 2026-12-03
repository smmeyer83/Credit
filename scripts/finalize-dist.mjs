import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { BASE_PATH } from '../site.config.mjs';

const dist = 'dist';
const allowedExt = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.png', '.txt', '.svg', '.ico']);

async function walk(dir) {
  const files = [];
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    const info = await stat(path);
    if (info.isDirectory()) files.push(...await walk(path));
    else files.push(path);
  }
  return files;
}

function extname(path) {
  const dot = path.lastIndexOf('.');
  return dot === -1 ? '' : path.slice(dot);
}

function toUrl(path) {
  const rel = relative(dist, path).split(sep).join('/');
  return `${BASE_PATH}${rel}`;
}

let html = await readFile(join(dist, 'index.html'), 'utf8');
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
  .filter((body) => body.trim().length > 0);
const hashes = inline.map((body) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
const csp = [
  "default-src 'self'",
  `script-src ${["'self'", ...hashes].join(' ')}`,
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'none'",
].join('; ');
if (!html.includes('Content-Security-Policy')) {
  html = html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}">`);
  await writeFile(join(dist, 'index.html'), html);
}
await writeFile(join(dist, '.nojekyll'), '');

const files = (await walk(dist)).filter((path) => !path.endsWith(`${sep}sw.js`));
const precache = [];
const hash = createHash('sha256');
for (const path of [...files].sort()) {
  const body = await readFile(path);
  hash.update(relative(dist, path));
  hash.update(body);
  if (allowedExt.has(extname(path)) && !path.endsWith(`${sep}encrypt.html`)) precache.push(toUrl(path));
}
const cacheId = hash.digest('hex').slice(0, 12);
if (!precache.some((url) => url.endsWith('/index.html'))) throw new Error('dist/index.html is missing');
if (!precache.some((url) => url.endsWith('/data.enc.json'))) throw new Error('dist/data.enc.json is missing');

const sw = `/* Credit. Scope ${BASE_PATH}. Caches the shell and the encrypted report only. */
const CACHE = 'credit-${cacheId}';
const SCOPE = ${JSON.stringify(BASE_PATH)};
const INDEX = ${JSON.stringify(`${BASE_PATH}index.html`)};
const FILES = ${JSON.stringify(precache, null, 2)};

async function store(cache, url) {
  const response = await fetch(url, { cache: 'reload' });
  if (!response.ok) throw new Error('Missing ' + url);
  const headers = new Headers();
  const type = response.headers.get('content-type');
  if (type) headers.set('content-type', type);
  await cache.put(url, new Response(await response.blob(), { status: 200, headers }));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const url of FILES) await store(cache, url);
    const index = await cache.match(INDEX);
    if (index) await cache.put(SCOPE, index.clone());
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    try { await self.clients.claim(); } catch { /* older WebKit */ }
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE)) return;
  if (url.pathname.endsWith('/sw.js') || url.pathname.endsWith('/encrypt.html')) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && fresh.type === 'basic' && !fresh.redirected) {
      const stored = request.mode === 'navigate' ? new Request(request.url) : request;
      await cache.put(stored, fresh.clone());
    }
    if (fresh) return fresh;
  } catch { /* offline */ }
  const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' })
    || (request.mode === 'navigate' ? await cache.match(INDEX) || await cache.match(SCOPE) : undefined);
  if (cached) return cached;
  return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
`;
await writeFile(join(dist, 'sw.js'), sw);

const secrets = [
  'sample-passphrase',
  'Northwind Collections',
  'Alex Sampleton',
  'EQ-FAKE-44190',
  '900 Example Street',
  'Sample Widgets LLC',
  'Metro Sample Medical',
];
const apis = [
  'beforeinstallprompt',
  'showOpenFilePicker',
  'showSaveFilePicker',
  'showDirectoryPicker',
  'userAgentData',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'document.cookie',
];
for (const path of await walk(dist)) {
  const rel = relative(dist, path).split(sep).join('/');
  if (rel === 'sample-data.json') throw new Error('sample-data.json must not be deployed');
  const extension = extname(path);
  if (!['.html', '.js', '.css', '.json', '.webmanifest', '.txt'].includes(extension)) continue;
  const text = await readFile(path, 'utf8');
  for (const word of secrets) {
    if (text.includes(word)) throw new Error(`${rel} contains ${word}`);
  }
  if (extension === '.js' || extension === '.html') {
    for (const word of apis) {
      if (text.includes(word)) throw new Error(`${rel} uses ${word}`);
    }
  }
}

const builtHtml = await readFile(join(dist, 'index.html'), 'utf8');
for (const needle of [
  'apple-mobile-web-app-capable',
  'apple-mobile-web-app-title',
  'apple-touch-icon',
  'viewport-fit=cover',
  'noindex',
  BASE_PATH,
  'Content-Security-Policy',
]) {
  if (!builtHtml.includes(needle)) throw new Error(`dist/index.html is missing ${needle}`);
}
if (builtHtml.includes('encrypt.html')) throw new Error('dist/index.html links to encrypt.html');
if (/(?:\s(?:src|href)="\/assets\/)/.test(builtHtml)) throw new Error(`An asset URL is missing the ${BASE_PATH} base`);

const encryptHtml = await readFile(join(dist, 'encrypt.html'), 'utf8');
const encryptAssets = [...encryptHtml.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
if (encryptAssets.length === 0) throw new Error('dist/encrypt.html has no assets');
for (const url of encryptAssets) {
  if (!url.startsWith(BASE_PATH)) throw new Error(`encrypt.html asset is outside ${BASE_PATH}: ${url}`);
}

const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'));
if (manifest.start_url !== BASE_PATH || manifest.scope !== BASE_PATH || manifest.id !== BASE_PATH) {
  throw new Error(`Manifest id, start_url, and scope must be ${BASE_PATH}`);
}
if (manifest.display !== 'standalone') throw new Error('Manifest display must be standalone');
for (const icon of manifest.icons) {
  if (!icon.src.startsWith(`${BASE_PATH}icons/`)) throw new Error(`Icon is outside ${BASE_PATH}icons: ${icon.src}`);
}
const worker = await readFile(join(dist, 'sw.js'), 'utf8');
if (!worker.includes(BASE_PATH) || !worker.includes('data.enc.json')) {
  throw new Error('Service worker is missing the project scope or encrypted file');
}
console.log(`Service worker credit-${cacheId} precaches ${precache.length} files under ${BASE_PATH}`);
