import { MIN_ITERATIONS, MIN_PASSPHRASE_LENGTH } from '../lib/constants.mjs';
import { encryptString } from '../lib/crypto.mjs';
import { assertValidReport } from '../lib/validate.mjs';

const pass = document.querySelector<HTMLInputElement>('#passphrase');
const confirm = document.querySelector<HTMLInputElement>('#confirm');
const fileInput = document.querySelector<HTMLInputElement>('#report-file');
const json = document.querySelector<HTMLTextAreaElement>('#report-json');
const button = document.querySelector<HTMLButtonElement>('#encrypt-button');
const error = document.querySelector<HTMLElement>('#tool-error');
const ok = document.querySelector<HTMLElement>('#tool-ok');

function paint(delay = 30): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, delay);
  });
}

fileInput?.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (!file || !json) return;
  void file.text().then((text) => {
    json.value = text;
  }).catch(() => {
    if (error) error.textContent = 'That file could not be read.';
  });
});

button?.addEventListener('click', () => {
  void encrypt();
});

async function encrypt(): Promise<void> {
  if (!pass || !confirm || !json || !button || !error || !ok) return;
  error.textContent = '';
  ok.textContent = '';
  if (!window.isSecureContext || !crypto.subtle) {
    error.textContent = 'WebCrypto needs localhost or HTTPS.';
    return;
  }
  if (pass.value.length < MIN_PASSPHRASE_LENGTH) {
    error.textContent = `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`;
    return;
  }
  if (pass.value !== confirm.value) {
    error.textContent = "Those passphrases don't match.";
    return;
  }
  let data: unknown;
  try {
    data = JSON.parse(json.value);
  } catch {
    error.textContent = "That isn't valid JSON.";
    return;
  }
  try {
    assertValidReport(data);
  } catch (err) {
    error.textContent = err instanceof Error ? err.message : 'The report is not valid.';
    return;
  }
  button.disabled = true;
  button.textContent = 'Encrypting…';
  await paint();
  try {
    const envelope = await encryptString(json.value, pass.value);
    const blob = new Blob([`${JSON.stringify(envelope, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'data.enc.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    ok.textContent = `Downloaded data.enc.json. PBKDF2-SHA256, ${MIN_ITERATIONS.toLocaleString('en-US')} iterations, AES-256-GCM. Commit that file only.`;
    pass.value = '';
    confirm.value = '';
  } catch (err) {
    error.textContent = err instanceof Error ? err.message : 'Encryption failed.';
  } finally {
    button.disabled = false;
    button.textContent = 'Download data.enc.json';
  }
}
