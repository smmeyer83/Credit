const TOP_KEYS = new Set([
  'asOf',
  'sample',
  'disclaimer',
  'bureaus',
  'disputes',
  'phoneCalls',
  'nextSteps',
]);

const BUREAU_KEYS = new Set([
  'name',
  'score',
  'scoreModel',
  'accounts',
  'totalBalance',
  'negativeItems',
  'hardInquiries',
  'softInquiries',
  'unfamiliar',
]);

const ACCOUNT_KEYS = new Set(['open', 'closed', 'total']);
const NEGATIVE_KEYS = new Set([
  'creditor',
  'type',
  'amount',
  'status',
  'opened',
  'reported',
  'firstDelinquency',
  'dropOff',
]);
const INQUIRY_KEYS = new Set(['creditor', 'date', 'note']);
const UNFAMILIAR_KEYS = new Set(['kind', 'value', 'note']);
const UNFAMILIAR_KINDS = new Set(['address', 'phone', 'employer', 'name']);
const DISPUTE_KEYS = new Set(['bureau', 'filed', 'reference', 'expected', 'status', 'items']);
const DISPUTE_ITEM_KEYS = new Set(['label', 'status']);
const CALL_KEYS = new Set(['who', 'reason', 'phone']);

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function rejectUnknown(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new Error(`${path}.${key} is not a known field`);
  }
}

function requireObject(value, path) {
  if (!isObject(value)) throw new Error(`${path} must be an object`);
}

function requireString(value, path, max) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${path} is required`);
  }
  if (value.length > max) throw new Error(`${path} is too long`);
}

function optionalString(value, path, max) {
  if (value == null) return;
  requireString(value, path, max);
}

function requireNumber(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path} must be a finite number`);
  }
}

function requireCount(value, path) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`${path} must be a non-negative integer`);
  }
}

function optionalCount(value, path) {
  if (value == null) return;
  requireCount(value, path);
}

function requireDate(value, path) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${path} must be a YYYY-MM-DD date`);
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new Error(`${path} is not a real calendar date`);
  }
}

function optionalDate(value, path) {
  if (value == null) return;
  requireDate(value, path);
}

function requireArray(value, path, max) {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array`);
  if (value.length > max) throw new Error(`${path} has too many entries`);
}

/**
 * Throws a field-level error when `data` is not a credit report.
 * Returns the same object when it is valid.
 */
export function assertValidReport(data) {
  requireObject(data, 'report');
  rejectUnknown(data, TOP_KEYS, 'report');
  requireDate(data.asOf, 'asOf');
  if (data.sample != null && typeof data.sample !== 'boolean') {
    throw new Error('sample must be true or false');
  }
  optionalString(data.disclaimer, 'disclaimer', 400);

  requireArray(data.bureaus, 'bureaus', 6);
  if (data.bureaus.length === 0) throw new Error('bureaus must include at least one bureau');
  data.bureaus.forEach((bureau, index) => {
    const path = `bureaus[${index}]`;
    requireObject(bureau, path);
    rejectUnknown(bureau, BUREAU_KEYS, path);
    requireString(bureau.name, `${path}.name`, 80);
    if (bureau.score != null) {
      if (typeof bureau.score !== 'number' || !Number.isInteger(bureau.score) || bureau.score < 0 || bureau.score > 999) {
        throw new Error(`${path}.score must be an integer from 0 to 999, or null`);
      }
    }
    optionalString(bureau.scoreModel, `${path}.scoreModel`, 80);
    requireObject(bureau.accounts, `${path}.accounts`);
    rejectUnknown(bureau.accounts, ACCOUNT_KEYS, `${path}.accounts`);
    requireCount(bureau.accounts.open, `${path}.accounts.open`);
    optionalCount(bureau.accounts.closed, `${path}.accounts.closed`);
    optionalCount(bureau.accounts.total, `${path}.accounts.total`);
    requireNumber(bureau.totalBalance, `${path}.totalBalance`);

    requireArray(bureau.negativeItems, `${path}.negativeItems`, 100);
    bureau.negativeItems.forEach((item, itemIndex) => {
      const itemPath = `${path}.negativeItems[${itemIndex}]`;
      requireObject(item, itemPath);
      rejectUnknown(item, NEGATIVE_KEYS, itemPath);
      requireString(item.creditor, `${itemPath}.creditor`, 160);
      requireString(item.type, `${itemPath}.type`, 80);
      requireString(item.status, `${itemPath}.status`, 80);
      if (item.amount != null) requireNumber(item.amount, `${itemPath}.amount`);
      optionalDate(item.opened, `${itemPath}.opened`);
      optionalDate(item.reported, `${itemPath}.reported`);
      optionalDate(item.firstDelinquency, `${itemPath}.firstDelinquency`);
      optionalDate(item.dropOff, `${itemPath}.dropOff`);
    });

    checkInquiries(bureau.hardInquiries, `${path}.hardInquiries`, false);
    checkInquiries(bureau.softInquiries, `${path}.softInquiries`, true);

    requireArray(bureau.unfamiliar, `${path}.unfamiliar`, 50);
    bureau.unfamiliar.forEach((info, infoIndex) => {
      const infoPath = `${path}.unfamiliar[${infoIndex}]`;
      requireObject(info, infoPath);
      rejectUnknown(info, UNFAMILIAR_KEYS, infoPath);
      if (!UNFAMILIAR_KINDS.has(info.kind)) {
        throw new Error(`${infoPath}.kind must be address, phone, employer, or name`);
      }
      requireString(info.value, `${infoPath}.value`, 240);
      optionalString(info.note, `${infoPath}.note`, 400);
    });
  });

  requireArray(data.disputes, 'disputes', 100);
  data.disputes.forEach((dispute, index) => {
    const path = `disputes[${index}]`;
    requireObject(dispute, path);
    rejectUnknown(dispute, DISPUTE_KEYS, path);
    requireString(dispute.bureau, `${path}.bureau`, 80);
    requireDate(dispute.filed, `${path}.filed`);
    optionalString(dispute.reference, `${path}.reference`, 80);
    optionalDate(dispute.expected, `${path}.expected`);
    requireString(dispute.status, `${path}.status`, 80);
    requireArray(dispute.items, `${path}.items`, 50);
    dispute.items.forEach((item, itemIndex) => {
      const itemPath = `${path}.items[${itemIndex}]`;
      requireObject(item, itemPath);
      rejectUnknown(item, DISPUTE_ITEM_KEYS, itemPath);
      requireString(item.label, `${itemPath}.label`, 240);
      requireString(item.status, `${itemPath}.status`, 80);
    });
  });

  requireArray(data.phoneCalls, 'phoneCalls', 50);
  data.phoneCalls.forEach((call, index) => {
    const path = `phoneCalls[${index}]`;
    requireObject(call, path);
    rejectUnknown(call, CALL_KEYS, path);
    requireString(call.who, `${path}.who`, 120);
    requireString(call.reason, `${path}.reason`, 1000);
    optionalString(call.phone, `${path}.phone`, 40);
  });

  requireArray(data.nextSteps, 'nextSteps', 50);
  data.nextSteps.forEach((step, index) => {
    requireString(step, `nextSteps[${index}]`, 1000);
  });

  return data;
}

function checkInquiries(value, path, allowNote) {
  requireArray(value, path, 100);
  value.forEach((inquiry, index) => {
    const itemPath = `${path}[${index}]`;
    requireObject(inquiry, itemPath);
    rejectUnknown(inquiry, allowNote ? INQUIRY_KEYS : new Set(['creditor', 'date']), itemPath);
    requireString(inquiry.creditor, `${itemPath}.creditor`, 160);
    requireDate(inquiry.date, `${itemPath}.date`);
    if (allowNote) optionalString(inquiry.note, `${itemPath}.note`, 400);
  });
}
