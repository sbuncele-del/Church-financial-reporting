import type { ReactNode } from 'react';
import { Dialog } from '@headlessui/react';
import {
  ArrowDownLeftIcon, ArrowUpRightIcon, ChartBarIcon, DocumentChartBarIcon, MagnifyingGlassIcon,
  Squares2X2Icon, XMarkIcon,
} from '@heroicons/react/24/outline';
import { NavLink, useLocation } from 'react-router-dom';

const BASE = '/solar/resources/financial';
const NAVIGATION = [
  { name: 'Overview', path: '', icon: Squares2X2Icon },
  { name: 'Income', path: '/income', icon: ArrowDownLeftIcon },
  { name: 'Expenses', path: '/expenses', icon: ArrowUpRightIcon },
  { name: 'Budget', path: '/budget', icon: ChartBarIcon },
  { name: 'Reports', path: '/reports', icon: DocumentChartBarIcon },
];

export const workspaceClass = 'mx-auto max-w-[1480px] min-w-0 space-y-5';
export const surfaceClass = 'rounded-2xl border border-slate-200 bg-white';
export const heroActionClass = 'btn inline-flex items-center justify-center gap-2 bg-white text-slate-900 hover:bg-sky-50 focus:ring-sky-300 focus:ring-offset-slate-900';

export function FinanceHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  const { pathname } = useLocation();
  const overviewAlias = pathname === BASE + '/dashboard';
  return (
    <section className="rounded-2xl bg-gradient-to-br from-[#111e36] via-[#172b49] to-[#214d63] px-4 pt-5 text-white shadow-sm sm:px-7 sm:pt-7 print:hidden">
      <div className="flex flex-col gap-4 pb-5 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-sky-100">
            <span className="h-px w-5 bg-amber-300" aria-hidden="true" /> Financial Health
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-slate-200">{description}</p>
        </div>
        {actions}
      </div>
      <nav aria-label="Financial Health pages" className="flex flex-wrap gap-1 border-t border-white/[0.15] py-2">
        {NAVIGATION.map(({ name, path, icon: Icon }) => (
          <NavLink key={name} end to={BASE + path} aria-current={!path && overviewAlias ? 'page' : undefined}
            className={({ isActive }) => `inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300 sm:px-3 sm:text-sm ${
              (isActive || (!path && overviewAlias)) ? 'bg-white/[0.15] text-white' : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}>
            <Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            {name}
          </NavLink>
        ))}
      </nav>
    </section>
  );
}

const metricTones = {
  teal: 'bg-teal-100 text-teal-800', rose: 'bg-rose-100 text-rose-800',
  indigo: 'bg-indigo-100 text-indigo-800', amber: 'bg-amber-100 text-amber-900',
};

export function FinanceMetric({ label, value, detail, icon: Icon, tone = 'indigo' }: {
  label: string; value: string; detail?: string; icon: typeof ArrowDownLeftIcon; tone?: keyof typeof metricTones;
}) {
  return (
    <div className={`${surfaceClass} min-w-0 p-4 sm:p-5`}>
      <dt className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
        <span className={`rounded-lg p-2 ${metricTones[tone]}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
        {label}
      </dt>
      <dd className="mt-3 break-words text-2xl font-semibold tracking-tight text-slate-950 tabular-nums 2xl:text-3xl">{value}</dd>
      {detail && <dd className="mt-1 text-xs text-slate-600">{detail}</dd>}
    </div>
  );
}

export function LedgerSearch({ title, query, onChange, count, total }: {
  title: string; query: string; onChange: (value: string) => void; count: number; total: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
      <div>
        <h2 className="text-base font-semibold text-slate-950">{title}</h2>
        <p className="mt-0.5 text-xs text-slate-600" role="status">
          {query.trim() ? `${count} of ${total} loaded records` : `${total} ${total === 1 ? 'record' : 'records'} loaded`}
        </p>
      </div>
      <label className="relative w-full sm:w-64">
        <span className="sr-only">Search loaded records</span>
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
        <input className="input py-2 pl-9 text-sm" type="search" value={query}
          placeholder="Search loaded records" onChange={event => onChange(event.target.value)} />
      </label>
    </div>
  );
}

export function FinanceDialog({ open, title, onClose, children }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} className="relative z-[60]">
      <div className="fixed inset-0 bg-slate-950/55" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between gap-4 rounded-t-2xl border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
              <Dialog.Title className="text-xl font-semibold tracking-tight text-slate-950">{title}</Dialog.Title>
              <button type="button" onClick={onClose} aria-label="Close dialog"
                className="rounded-md p-2 text-slate-600 hover:bg-slate-200 focus-visible:outline focus-visible:outline-indigo-600">
                <XMarkIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {children}
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
