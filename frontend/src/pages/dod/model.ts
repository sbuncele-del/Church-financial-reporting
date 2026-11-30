import { isAxiosError } from 'axios';

export const LEVELS = [
  { id: 'operations', name: 'Capturer', queue: 'My reports', description: 'Record income and expenses for your centre responsibility, then send the monthly report for approval.' },
  { id: 'local', name: 'Local Church Council', queue: 'Local review', description: 'Review reports from your church, record a local summary and forward them to the National Church Council.' },
  { id: 'national', name: 'National Church Council', queue: 'National review', description: 'Review reports from assigned local churches, record a national summary and escalate them to the Global Church Council.' },
  { id: 'global', name: 'Global Church Council', queue: 'Global review', description: 'Review reports from assigned national councils and record the priorities to bring to the Apostles Table.' },
  { id: 'apostles', name: 'Apostles Table', queue: 'Apostles review', description: 'Review escalated reports, request clarification or record the direction that closes the report.' },
] as const;

export const CENTRE_ROLES = ['operations', 'approver', 'reconciler'] as const;
export type Role = (typeof LEVELS)[number]['id'] | 'approver' | 'reconciler' | 'system_admin';
export const isCentreRole = (role?: Role): boolean => CENTRE_ROLES.some(item => item === role);
export const ROLE_OPTIONS = [
  LEVELS[0],
  { id: 'approver', name: 'Approver', queue: 'Approval queue', description: 'Review captured transactions, approve the amounts or return them to the capturer.' },
  { id: 'reconciler', name: 'Bank reconciler', queue: 'Reconciliation queue', description: 'Match approved totals to the bank statement and release the report to the Local Church Council.' },
  { id: 'system_admin', name: 'System administrator', queue: 'User profiles', description: 'Maintain names and sign-in emails for local accounts.' },
  ...LEVELS.slice(1),
] as const;
export type Council = Exclude<Role, (typeof CENTRE_ROLES)[number] | 'system_admin'>;
export type Action = 'edit' | 'send_review' | 'approve_amounts' | 'reconcile' | 'review_return' | 'bank_return' | 'forward' | 'return' | 'direction';
export type ReportInput = { title: string; body: string; month: string };
export type ReportRow = Omit<ReportInput, 'body' | 'month'> & {
  income: string; expenses: string; ledger_backed?: boolean;
  period_start: string; period_end: string; centre: string; responsibility: string; currency: string;
  id: number; stage: number; origin: string; closed: boolean; last_action: string; version: number;
  actions: Action[];
};
export type Report = ReportRow & {
  body: string; bank_reference?: string | null; bank_movement?: string | null; reconciling_items?: string | null;
  entries?: { id: number; date: string; category: string | null; kind: string; amount: string; description: string | null }[];
  history: Array<{ id: number; actor_name: string; from_stage: number; to_stage: number; action: string; note: string | null; created_at: string }>;
};
export type Context = { assignment: { role: Role; node_id: number; name: string; centre?: string | null; responsibility?: string | null; currency?: string | null } | null; can_configure: boolean };
export const councilFor = (role: Role): Council => role === 'operations' || role === 'approver' || role === 'reconciler' || role === 'system_admin' ? 'local' : role;
export const roleName = (role: Role) => ROLE_OPTIONS.find(level => level.id === role)?.name ?? role;
export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-ZA', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(value.replace(' ', 'T').slice(0, 10) + 'T00:00:00Z'));

export function errorMessage(error: unknown) {
  if (isAxiosError(error) && typeof error.response?.data?.error === 'string') return error.response.data.error;
  return 'Could not complete the request. Please try again.';
}

export const currencyLabel = (amount: string, currency: string) => new Intl.NumberFormat('en-ZA', {
  style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 4,
}).format(amount as unknown as number);
