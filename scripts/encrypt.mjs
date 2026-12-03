import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MIN_ITERATIONS, MIN_PASSPHRASE_LENGTH } from '../lib/constants.mjs';
import { encryptString } from '../lib/crypto.mjs';
import { assertValidReport } from '../lib/validate.mjs';

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1 || !process.argv[index + 1]) return '';
  return process.argv[index + 1];
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: CREDIT_PASSPHRASE=... node scripts/encrypt.mjs --in report.json --out public/data.enc.json

Reads the passphrase from CREDIT_PASSPHRASE, never from arguments.
Validates the JSON, then writes PBKDF2-SHA256 (${MIN_ITERATIONS} iterations) and AES-256-GCM.
`);
  process.exit(0);
}

if (process.argv.some((item) => item === '--passphrase' || item.startsWith('--passphrase='))) {
  console.error('Refusing to read a passphrase from arguments. Set CREDIT_PASSPHRASE.');
  process.exit(1);
}

const passphrase = process.env.CREDIT_PASSPHRASE;
if (typeof passphrase !== 'string' || passphrase.length === 0) {
  console.error('Set the CREDIT_PASSPHRASE environment variable.');
  process.exit(1);
}
if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
  console.error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  process.exit(1);
}

const input = arg('--in');
const output = arg('--out');
if (!input || !output) {
  console.error('Pass --in <report.json> and --out <data.enc.json>.');
  process.exit(1);
}

const plaintext = await readFile(resolve(input), 'utf8');
let data;
try {
  data = JSON.parse(plaintext);
} catch {
  console.error('Input is not valid JSON.');
  process.exit(1);
}
try {
  assertValidReport(data);
} catch (err) {
  console.error(err instanceof Error ? err.message : 'Invalid report.');
  process.exit(1);
}

const envelope = await encryptString(plaintext, passphrase);
await writeFile(resolve(output), `${JSON.stringify(envelope, null, 2)}\n`);
console.log(`Wrote ${output}`);
