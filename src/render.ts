import type { BureauReport, CreditReport, Dispute, Inquiry, NegativeItem, UnfamiliarInfo } from './types';
import { asset, el } from './dom';
import { countPhrase, formatDate, formatMoney, phoneHref } from './format';

export interface LockHandlers {
  minutes: number;
  showInstallHint: boolean;
  cryptoReady: boolean;
  onSubmit: (passphrase: string) => Promise<void>;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function messageFor(err: unknown): string {
  const code = err instanceof Error ? err.message : '';
  if (code === 'UNLOCK_FAILED') return "That passphrase didn't unlock the report.";
  if (code === 'BAD_ENVELOPE') return 'The encrypted file is missing or damaged.';
  if (code === 'LOAD_FAILED') return "The encrypted report couldn't be loaded.";
  if (code === 'NO_CRYPTO') return "This page has to be opened over HTTPS before the report can be decrypted.";
  if (code.startsWith('BAD_REPORT:')) {
    return `The file decrypted, but it isn't a credit report. ${code.slice('BAD_REPORT:'.length)}`;
  }
  return 'Something went wrong unlocking the report.';
}

export function renderLock(root: HTMLElement, opts: LockHandlers): void {
  const error = el('p', { id: 'unlock-error', class: 'form-error', role: 'alert' });
  if (!opts.cryptoReady) {
    error.textContent = "This page has to be opened over HTTPS before the report can be decrypted.";
  }
  const input = el('input', {
    id: 'passphrase',
    type: 'password',
    autocomplete: 'off',
    autocapitalize: 'none',
    autocorrect: 'off',
    spellcheck: 'false',
    enterkeyhint: 'go',
    inputmode: 'text',
  });
  const reveal = el('button', { type: 'button', class: 'reveal', 'aria-pressed': 'false' }, 'Show');
  reveal.setAttribute('aria-label', 'Show passphrase');
  reveal.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    reveal.textContent = showing ? 'Show' : 'Hide';
    reveal.setAttribute('aria-pressed', showing ? 'false' : 'true');
    reveal.setAttribute('aria-label', showing ? 'Show passphrase' : 'Hide passphrase');
  });
  const button = el('button', { type: 'button', class: 'primary' }, 'Unlock');
  let pending = false;

  async function submit(): Promise<void> {
    if (pending) return;
    const value = input.value;
    if (!value) {
      error.textContent = 'Enter the passphrase.';
      return;
    }
    pending = true;
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Unlocking…';
    button.setAttribute('aria-busy', 'true');
    await nextPaint();
    await nextPaint();
    try {
      await opts.onSubmit(value);
      input.value = '';
    } catch (err) {
      error.textContent = messageFor(err);
      if (input.isConnected) {
        input.focus();
        input.select();
      }
    } finally {
      pending = false;
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = 'Unlock';
        button.removeAttribute('aria-busy');
      }
    }
  }

  button.addEventListener('click', () => { void submit(); });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void submit();
    }
  });

  const screen = el('main', { class: 'lock' },
    el('div', { class: 'lock-inner' },
      mark(),
      el('p', { class: 'eyebrow' }, 'Private'),
      el('h1', {}, 'Credit'),
      el('p', { class: 'lede' }, 'The report is encrypted. It is decrypted in this tab and not saved on the device.'),
      el('div', { class: 'field' },
        el('label', { for: 'passphrase' }, 'Passphrase'),
        el('div', { class: 'pass-row' }, input, reveal),
      ),
      error,
      button,
      el('p', { class: 'fine' }, `It locks after ${opts.minutes} minutes away. Nothing is written to storage on this device.`),
      opts.showInstallHint
        ? el('p', { class: 'fine', id: 'install-hint' }, 'Chrome on iPhone, iOS 16.4 or later: open this HTTPS page, tap Share, then Add to Home Screen.')
        : null,
    ),
  );
  root.replaceChildren(screen);
}

export function renderReport(
  root: HTMLElement,
  report: CreditReport,
  opts: { minutes: number; showInstallHint: boolean; onLock: () => void },
): void {
  const lock = el('button', { type: 'button', class: 'ghost', id: 'lock-button' }, 'Lock');
  lock.addEventListener('click', opts.onLock);
  const bannerText = report.disclaimer?.trim()
    || (report.sample ? 'Fictional sample. Not a real credit report.' : '');

  const shell = el('div', {},
    el('header', { class: 'top' },
      el('div', { class: 'top-inner' },
        el('div', { class: 'top-row' },
          el('div', {},
            el('p', { class: 'eyebrow' }, 'Private'),
            el('h1', {}, 'Credit'),
          ),
          lock,
        ),
        el('p', { class: 'asof' }, 'As of ', el('time', { datetime: report.asOf }, formatDate(report.asOf, true))),
      ),
    ),
    el('main', { class: 'app' },
      bannerText ? el('p', { class: 'banner', id: 'sample-banner' }, bannerText) : null,
      scoreStrip(report),
      el('nav', { class: 'jumps', 'aria-label': 'Sections' },
        el('a', { href: '#bureaus' }, 'Bureaus'),
        el('a', { href: '#disputes' }, 'Disputes'),
        el('a', { href: '#calls' }, 'Calls'),
        el('a', { href: '#steps' }, 'Next steps'),
      ),
      bureauSection(report),
      disputeSection(report),
      callSection(report),
      stepSection(report),
      el('footer', { class: 'colophon' },
        el('p', {}, `Decrypted in this tab only. It is not saved on the device. Leaving the app covers the report, and it locks after ${opts.minutes} minutes away.`),
        opts.showInstallHint
          ? el('p', { id: 'install-hint' }, 'To install from Chrome on iPhone: tap Share, then Add to Home Screen.')
          : null,
      ),
    ),
  );
  root.replaceChildren(shell);
}

export function ensureCover(): HTMLElement {
  const existing = document.getElementById('privacy-cover');
  if (existing) return existing;
  const cover = el('div', { id: 'privacy-cover', 'aria-hidden': 'true' },
    mark(),
    el('p', { class: 'cover-title' }, 'Credit'),
  );
  cover.hidden = true;
  document.body.append(cover);
  return cover;
}

export function hideCover(): void {
  const cover = document.getElementById('privacy-cover');
  if (cover) cover.hidden = true;
}

function mark(): HTMLImageElement {
  const img = document.createElement('img');
  img.src = asset('apple-touch-icon.png');
  img.alt = '';
  img.width = 64;
  img.height = 64;
  img.className = 'mark';
  return img;
}

function scoreStrip(report: CreditReport): HTMLElement {
  const strip = el('div', { class: 'scores' });
  report.bureaus.forEach((bureau, index) => {
    const hasScore = typeof bureau.score === 'number';
    strip.append(el('a', { href: `#bureau-${slug(bureau.name, index)}` },
      el('span', { class: 'score-name' }, bureau.name),
      hasScore
        ? el('span', { class: 'score-num' }, String(bureau.score))
        : el('span', { class: 'score-num empty' }, 'Not on file'),
      hasScore && bureau.scoreModel ? el('span', { class: 'score-model' }, bureau.scoreModel) : null,
    ));
  });
  return strip;
}

function bureauSection(report: CreditReport): HTMLElement {
  const grid = el('div', { class: 'bureau-grid' });
  report.bureaus.forEach((bureau, index) => grid.append(bureauCard(bureau, index)));
  return el('section', { class: 'section', id: 'bureaus', 'aria-labelledby': 'bureaus-label' },
    el('h2', { class: 'section-label', id: 'bureaus-label' }, 'Bureaus'),
    grid,
  );
}

function bureauCard(bureau: BureauReport, index: number): HTMLElement {
  const hasScore = typeof bureau.score === 'number';
  const badges = el('div', { class: 'badges' });
  if (bureau.negativeItems.length) {
    badges.append(el('span', { class: 'badge warn' }, countPhrase(bureau.negativeItems.length, 'negative', 'negatives')));
  }
  if (bureau.hardInquiries.length) {
    badges.append(el('span', { class: 'badge' }, countPhrase(bureau.hardInquiries.length, 'hard inquiry', 'hard inquiries')));
  }
  if (bureau.softInquiries.length) {
    badges.append(el('span', { class: 'badge' }, countPhrase(bureau.softInquiries.length, 'notable soft inquiry', 'notable soft inquiries')));
  }
  if (bureau.unfamiliar.length) {
    badges.append(el('span', { class: 'badge' }, countPhrase(bureau.unfamiliar.length, 'unfamiliar item', 'unfamiliar items')));
  }
  if (!badges.childNodes.length) badges.append(el('span', { class: 'badge' }, 'Nothing flagged'));

  const facts = el('div', { class: 'facts' },
    fact('Open accounts', String(bureau.accounts.open)),
    bureau.accounts.closed != null ? fact('Closed accounts', String(bureau.accounts.closed)) : null,
    fact('Total balance', formatMoney(bureau.totalBalance)),
  );

  return el('article', { class: 'bureau', id: `bureau-${slug(bureau.name, index)}` },
    el('div', { class: 'row' },
      el('div', {},
        el('h3', {}, bureau.name),
        el('p', { class: 'model-line' }, hasScore ? (bureau.scoreModel || 'Score on file') : 'Score not on file'),
      ),
      hasScore
        ? el('p', { class: 'bureau-score' }, String(bureau.score))
        : el('p', { class: 'bureau-score empty' }, 'Not on file'),
    ),
    facts,
    badges,
    itemGroup('Negative items', bureau.negativeItems, (item) => negativeBlock(item)),
    itemGroup('Hard inquiries', bureau.hardInquiries, (item) => inquiryBlock(item)),
    itemGroup('Notable soft inquiries', bureau.softInquiries, (item) => inquiryBlock(item)),
    itemGroup('Unfamiliar personal info', bureau.unfamiliar, (item) => unfamiliarBlock(item)),
  );
}

function fact(label: string, value: string): HTMLElement {
  return el('div', {}, el('dt', {}, label), el('dd', {}, value));
}

function itemGroup<T>(title: string, items: T[], render: (item: T) => HTMLElement): HTMLElement {
  const blocks = el('div', { class: 'blocks' });
  if (items.length === 0) {
    blocks.append(el('p', { class: 'empty' }, 'None on this file.'));
  } else {
    items.forEach((item) => blocks.append(render(item)));
  }
  return el('section', {}, el('h4', {}, title), blocks);
}

function negativeBlock(item: NegativeItem): HTMLElement {
  const dates = el('div', { class: 'dates' });
  datePair(dates, 'Opened', item.opened);
  datePair(dates, 'Reported', item.reported);
  datePair(dates, 'First delinquency', item.firstDelinquency);
  if (item.dropOff) {
    dates.append(el('div', { class: 'wide' },
      el('dt', {}, 'Drops off'),
      el('dd', {}, el('time', { datetime: item.dropOff }, formatDate(item.dropOff))),
    ));
  }
  return el('article', { class: 'block' },
    el('div', { class: 'line' },
      el('strong', { class: 'creditor' }, item.creditor),
      el('span', { class: 'amount' }, formatMoney(item.amount)),
    ),
    el('p', { class: 'sub' }, `${item.type} · `, chip(item.status)),
    dates.childNodes.length ? dates : null,
  );
}

function datePair(parent: HTMLElement, label: string, iso: string | undefined): void {
  if (!iso) return;
  parent.append(el('div', {},
    el('dt', {}, label),
    el('dd', {}, el('time', { datetime: iso }, formatDate(iso))),
  ));
}

function inquiryBlock(item: Inquiry): HTMLElement {
  return el('article', { class: 'block' },
    el('strong', { class: 'creditor' }, item.creditor),
    el('p', { class: 'sub' }, el('time', { datetime: item.date }, formatDate(item.date))),
    item.note ? el('p', { class: 'note' }, item.note) : null,
  );
}

function unfamiliarBlock(item: UnfamiliarInfo): HTMLElement {
  const labels = { address: 'Address', phone: 'Phone', employer: 'Employer', name: 'Name' };
  return el('article', { class: 'block' },
    el('p', { class: 'kind' }, labels[item.kind]),
    el('p', { class: 'value' }, item.value),
    item.note ? el('p', { class: 'note' }, item.note) : null,
  );
}

function disputeSection(report: CreditReport): HTMLElement {
  const stack = el('div', { class: 'stack' });
  if (report.disputes.length === 0) stack.append(el('p', { class: 'empty' }, 'No disputes filed.'));
  report.disputes.forEach((dispute) => stack.append(disputeCard(dispute)));
  return el('section', { class: 'section', id: 'disputes', 'aria-labelledby': 'disputes-label' },
    el('h2', { class: 'section-label', id: 'disputes-label' }, 'Disputes ', el('span', { class: 'count' }, String(report.disputes.length))),
    stack,
  );
}

function disputeCard(dispute: Dispute): HTMLElement {
  const meta = el('div', { class: 'meta-grid' },
    el('div', {}, el('dt', {}, 'Filed'), el('dd', {}, el('time', { datetime: dispute.filed }, formatDate(dispute.filed)))),
  );
  if (dispute.expected) {
    meta.append(el('div', {}, el('dt', {}, 'Expected'), el('dd', {}, el('time', { datetime: dispute.expected }, formatDate(dispute.expected)))));
  }
  if (dispute.reference) {
    meta.append(el('div', { class: 'wide' }, el('dt', {}, 'Reference'), el('dd', { class: 'mono' }, dispute.reference)));
  }
  const items = el('div', {});
  dispute.items.forEach((item) => {
    items.append(el('div', { class: 'd-item' },
      el('span', { class: 'd-label' }, item.label),
      chip(item.status),
    ));
  });
  return el('article', { class: 'panel' },
    el('div', { class: 'row' },
      el('h3', {}, dispute.bureau),
      chip(dispute.status),
    ),
    meta,
    items,
  );
}

function callSection(report: CreditReport): HTMLElement {
  const stack = el('div', { class: 'stack' });
  if (report.phoneCalls.length === 0) stack.append(el('p', { class: 'empty' }, 'Nothing needs a call right now.'));
  report.phoneCalls.forEach((call) => {
    stack.append(el('article', { class: 'panel call' },
      el('div', {},
        el('h3', {}, call.who),
        el('p', { class: 'reason' }, call.reason),
      ),
      call.phone ? el('a', { class: 'phone', href: phoneHref(call.phone) }, call.phone) : null,
    ));
  });
  return el('section', { class: 'section', id: 'calls', 'aria-labelledby': 'calls-label' },
    el('h2', { class: 'section-label', id: 'calls-label' }, 'Needs a phone call ', el('span', { class: 'count' }, String(report.phoneCalls.length))),
    stack,
  );
}

function stepSection(report: CreditReport): HTMLElement {
  const list = el('ol', { class: 'steps' });
  if (report.nextSteps.length === 0) {
    list.append(el('li', {}, 'No next steps listed.'));
  } else {
    report.nextSteps.forEach((step) => list.append(el('li', {}, step)));
  }
  return el('section', { class: 'section', id: 'steps', 'aria-labelledby': 'steps-label' },
    el('h2', { class: 'section-label', id: 'steps-label' }, 'Next steps ', el('span', { class: 'count' }, String(report.nextSteps.length))),
    el('div', { class: 'panel' }, list),
  );
}

function chip(status: string): HTMLElement {
  return el('span', { class: `chip ${tone(status)}` }, status);
}

function tone(status: string): string {
  const value = status.toLowerCase();
  if (/(removed|deleted|posted|resolved)/.test(value)) return 'good';
  if (/(dispute|review|filed|pending)/.test(value)) return 'wait';
  if (/(kept|unpaid|late|denied|verified)/.test(value)) return 'bad';
  return 'neutral';
}

function slug(name: string, index: number): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bureau';
  return `${base}-${index}`;
}
