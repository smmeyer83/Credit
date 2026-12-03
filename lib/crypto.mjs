import { MIN_ITERATIONS, MIN_PASSPHRASE_LENGTH } from './constants.mjs';

/**
 * Envelope written to data.enc.json. The ciphertext is AES-256-GCM
 * (WebCrypto appends the 16-byte tag). The key is PBKDF2-SHA256.
 * Salt is 16 bytes and the IV is 12 bytes, both random per encryption.
 *
 * The passphrase is UTF-8, with no trimming and no Unicode normalization.
 *
 * WebKit (Chrome on iPhone) reads past a Uint8Array's byteOffset unless the
 * bytes sit in their own ArrayBuffer. Every buffer handed to subtle is copied.
 * Base64 is encoded in small chunks so the call stack stays within WebKit's limit.
 */

function webcrypto() {
  const c = globalThis.crypto;
  if (!c?.subtle || !c.getRandomValues) {
    throw new Error('NO_CRYPTO');
  }
  return c;
}

function exactCopy(bytes) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function bytesToB64(bytes) {
  let binary = '';
  const chunk = 1024;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

export function b64ToBytes(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 8_000_000) {
    throw new Error('BAD_ENVELOPE');
  }
  let binary;
  try {
    binary = atob(value);
  } catch {
    throw new Error('BAD_ENVELOPE');
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase, salt, iterations, usages) {
  const subtle = webcrypto().subtle;
  const material = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: exactCopy(salt),
      iterations,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

export async function encryptString(plaintext, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error('PASSPHRASE_TOO_SHORT');
  }
  if (typeof plaintext !== 'string') throw new Error('BAD_REPORT');
  const crypto = webcrypto();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, MIN_ITERATIONS, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: exactCopy(iv), tagLength: 128 },
      key,
      new TextEncoder().encode(plaintext),
    ),
  );
  return {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: MIN_ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ct: bytesToB64(ciphertext),
  };
}

function assertEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object') throw new Error('BAD_ENVELOPE');
  const file = /** @type {Record<string, unknown>} */ (envelope);
  if (file.v !== 1) throw new Error('BAD_ENVELOPE');
  if (file.kdf !== 'PBKDF2-SHA256') throw new Error('BAD_ENVELOPE');
  if (file.cipher !== 'AES-256-GCM') throw new Error('BAD_ENVELOPE');
  if (typeof file.iterations !== 'number' || !Number.isInteger(file.iterations)) {
    throw new Error('BAD_ENVELOPE');
  }
  // A replaced file must not be able to quietly weaken the KDF.
  if (file.iterations < MIN_ITERATIONS) throw new Error('BAD_ENVELOPE');
  if (typeof file.salt !== 'string' || typeof file.iv !== 'string' || typeof file.ct !== 'string') {
    throw new Error('BAD_ENVELOPE');
  }
  return file;
}

export async function decryptString(envelope, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('UNLOCK_FAILED');
  }
  const file = assertEnvelope(envelope);
  const salt = b64ToBytes(file.salt);
  const iv = b64ToBytes(file.iv);
  const ct = b64ToBytes(file.ct);
  if (salt.length !== 16 || iv.length !== 12 || ct.length < 17) {
    throw new Error('BAD_ENVELOPE');
  }
  const key = await deriveKey(passphrase, salt, file.iterations, ['decrypt']);
  try {
    const plain = await webcrypto().subtle.decrypt(
      { name: 'AES-GCM', iv: exactCopy(iv), tagLength: 128 },
      key,
      exactCopy(ct),
    );
    return new TextDecoder().decode(plain);
  } catch (err) {
    if (err instanceof Error && err.message === 'BAD_ENVELOPE') throw err;
    throw new Error('UNLOCK_FAILED');
  }
}
