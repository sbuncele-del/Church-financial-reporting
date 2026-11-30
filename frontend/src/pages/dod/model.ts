import { isAxiosError } from 'axios';

export const LEVELS = [
  { id: 'operations', name: 'Operations', queue: 'My reports', description: 'Capture updates, save drafts and submit them to your Local Church Council.' },
  { id: 'local', name: 'Local Church Council', queue: 'Local review', description: 'Review reports from your church, record a local summary and forward them to the National Church Council.' },
  { id: 'national', name: 'National Church Council', queue: 'National review', description: 'Review reports from assigned local churches, record a national summary and escalate them to the Global Church Council.' },
  { id: 'global', name: 'Global Church Council', queue: 'Global review', description: 'Review reports from assigned national councils and record the priorities to bring to the Apostles Table.' },
  { id: 'apostles', name: 'Apostles Table', queue: 'Apostles review', description: 'Review escalated reports, request clarification or record the direction that closes the report.' },
] as const;

export type Role = (typeof LEVELS)[number]['id'];
export type Council = Exclude<Role, 'operations'>;
export type Action = 'edit' | 'submit' | 'forward' | 'return' | 'direction';
export type ReportInput = { title: string; body: string; period_start: string; period_end: string };
export type ReportRow = Omit<ReportInput, 'body'> & {
  id: number; stage: number; origin: string; closed: boolean; last_action: string; version: number;
  actions: Action[];
};
export type Report = ReportRow & {
  body: string;
  history: Array<{ id: number; actor_name: string; from_stage: number; to_stage: number; action: string; note: string | null; created_at: string }>;
};
export type Context = { assignment: { role: Role; node_id: number; name: string } | null; can_configure: boolean };
export const councilFor = (role: Role): Council => role === 'operations' ? 'local' : role;
export const roleName = (role: Role) => LEVELS.find(level => level.id === role)?.name ?? role;
export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-ZA', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(value.replace(' ', 'T').slice(0, 10) + 'T00:00:00Z'));

export function errorMessage(error: unknown) {
  if (isAxiosError(error) && typeof error.response?.data?.error === 'string') return error.response.data.error;
  return 'Could not complete the request. Please try again.';
}
