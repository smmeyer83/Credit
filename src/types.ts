export interface AccountCounts {
  open: number;
  closed?: number;
  total?: number;
}

export interface NegativeItem {
  creditor: string;
  type: string;
  amount?: number | null;
  status: string;
  opened?: string;
  reported?: string;
  firstDelinquency?: string;
  dropOff?: string;
}

export interface Inquiry {
  creditor: string;
  date: string;
  note?: string;
}

export interface UnfamiliarInfo {
  kind: 'address' | 'phone' | 'employer' | 'name';
  value: string;
  note?: string;
}

export interface BureauReport {
  name: string;
  score?: number | null;
  scoreModel?: string;
  accounts: AccountCounts;
  totalBalance: number;
  negativeItems: NegativeItem[];
  hardInquiries: Inquiry[];
  softInquiries: Inquiry[];
  unfamiliar: UnfamiliarInfo[];
}

export interface DisputeItem {
  label: string;
  status: string;
}

export interface Dispute {
  bureau: string;
  filed: string;
  reference?: string;
  expected?: string;
  status: string;
  items: DisputeItem[];
}

export interface PhoneCall {
  who: string;
  reason: string;
  phone?: string;
}

export interface CreditReport {
  asOf: string;
  sample?: boolean;
  disclaimer?: string;
  bureaus: BureauReport[];
  disputes: Dispute[];
  phoneCalls: PhoneCall[];
  nextSteps: string[];
}
