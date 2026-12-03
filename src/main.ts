import { BACKGROUND_LOCK_MS } from '../lib/constants.mjs';
import { decryptString } from '../lib/crypto.mjs';
import { createSessionGuard } from '../lib/lock.mjs';
import { assertValidReport } from '../lib/validate.mjs';
import type { CreditReport } from './types';
import { ensureCover, hideCover, renderLock, renderReport } from './render';
import { runningStandalone } from './standalone';

const found = document.getElementById('root');
if (!found) throw new Error('Missing #root');
const root: HTMLElement = found;

const minutes = Math.round(BACKGROUND_LOCK_MS / 60_000);
let envelope: unknown = null;

function announce(text: string): void {
  const live = document.getElementById('live');
  if (live) live.textContent = text;
}

async function loadEnvelope(): Promise<unknown> {
  if (envelope) return envelope;
  const url = new URL('data.enc.json', new URL(import.meta.env.BASE_URL, location.origin));
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error('LOAD_FAILED');
  }
  if (!response.ok) throw new Error('LOAD_FAILED');
  try {
    envelope = await response.json();
  } catch {
    throw new Error('BAD_ENVELOPE');
  }
  return envelope;
}

function showLock(): void {
  renderLock(root, {
    minutes,
    showInstallHint: !runningStandalone(),
    cryptoReady: window.isSecureContext && Boolean(crypto.subtle),
    onSubmit: unlock,
  });
}

const guard = createSessionGuard({
  ms: BACKGROUND_LOCK_MS,
  now: () => Date.now(),
  schedule: (fn: () => void, delay: number) => window.setTimeout(fn, delay),
  cancel: (id: unknown) => window.clearTimeout(id as ReturnType<typeof setTimeout>),
  onCover: () => {
    ensureCover().hidden = false;
  },
  onUncover: () => hideCover(),
  onLock: () => {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    showLock();
    hideCover();
    announce('Locked.');
  },
});

async function unlock(passphrase: string): Promise<void> {
  if (!window.isSecureContext || !crypto.subtle) throw new Error('NO_CRYPTO');
  announce('Unlocking. This can take a few seconds.');
  const file = await loadEnvelope();
  const plain = await decryptString(file, passphrase);
  let data: CreditReport;
  try {
    data = assertValidReport(JSON.parse(plain));
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid report';
    throw new Error(`BAD_REPORT:${detail}`);
  }
  guard.markOpen();
  renderReport(root, data, {
    minutes,
    showInstallHint: !runningStandalone(),
    onLock: () => guard.lock(),
  });
  const title = root.querySelector('h1');
  if (title instanceof HTMLElement) {
    title.tabIndex = -1;
    title.focus();
  }
  announce('Report unlocked.');
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') guard.background();
  else guard.foreground();
});
window.addEventListener('pagehide', () => guard.background());
window.addEventListener('pageshow', (event) => {
  if (event.persisted) guard.lock();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') guard.lock();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scopeUrl = new URL(import.meta.env.BASE_URL, location.origin);
  const swUrl = new URL('sw.js', scopeUrl);
  navigator.serviceWorker.register(swUrl, { scope: scopeUrl.href, updateViaCache: 'none' }).catch(() => {
    navigator.serviceWorker.register(swUrl).catch(() => {
      // The report still opens online when the worker cannot register.
    });
  });
}

showLock();
