import { type OrgUnit, type OrgUnitType } from '../../types';

export const TIER_LABEL: Record<OrgUnitType, string> = {
  local_church: 'Local Church',
  national_council: 'National Council',
  global_council: 'Global Council',
  apostles_table: "Apostles' Table",
};

export const TIER_COLOR: Record<OrgUnitType, { bg: string; text: string; border: string; badge: string }> = {
  local_church:    { bg: 'bg-sky-50',     text: 'text-sky-700',    border: 'border-sky-200',   badge: 'bg-sky-100 text-sky-700' },
  national_council:{ bg: 'bg-indigo-50',  text: 'text-indigo-700', border: 'border-indigo-200',badge: 'bg-indigo-100 text-indigo-700' },
  global_council:  { bg: 'bg-violet-50',  text: 'text-violet-700', border: 'border-violet-200',badge: 'bg-violet-100 text-violet-700' },
  apostles_table:  { bg: 'bg-amber-50',   text: 'text-amber-700',  border: 'border-amber-200', badge: 'bg-amber-100 text-amber-700' },
};

export const fmt = (n: number | undefined) =>
  `R ${Number(n || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`;

export const fmtCompact = (n: number | undefined) => {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `R ${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `R ${(v / 1_000).toFixed(0)}K`;
  return `R ${v.toFixed(0)}`;
};

export function KpiCard({
  label, value, sub, color = 'slate',
}: { label: string; value: string; sub?: string; color?: string }) {
  const colorMap: Record<string, string> = {
    slate:  'bg-slate-50  border-slate-200 text-slate-700',
    green:  'bg-green-50  border-green-200 text-green-700',
    red:    'bg-red-50    border-red-200   text-red-700',
    indigo: 'bg-indigo-50 border-indigo-200 text-indigo-700',
    amber:  'bg-amber-50  border-amber-200 text-amber-700',
    violet: 'bg-violet-50 border-violet-200 text-violet-700',
  };
  return (
    <div className={`rounded-xl border p-5 ${colorMap[color] || colorMap.slate}`}>
      <p className="text-xs font-semibold uppercase tracking-widest opacity-60">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-xs opacity-60">{sub}</p>}
    </div>
  );
}

export function TierBadge({ type }: { type: OrgUnitType }) {
  const c = TIER_COLOR[type];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${c.badge}`}>
      {TIER_LABEL[type]}
    </span>
  );
}

export function NetBar({ income, expenses }: { income: number; expenses: number }) {
  const max = Math.max(income, expenses, 1);
  const netPositive = income >= expenses;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <span className="w-16 text-right">Income</span>
        <div className="flex-1 overflow-hidden rounded-full bg-slate-100 h-2">
          <div className="h-2 rounded-full bg-green-500" style={{ width: `${(income / max) * 100}%` }} />
        </div>
        <span className="w-20 font-mono">{fmtCompact(income)}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <span className="w-16 text-right">Expenses</span>
        <div className="flex-1 overflow-hidden rounded-full bg-slate-100 h-2">
          <div className="h-2 rounded-full bg-red-400" style={{ width: `${(expenses / max) * 100}%` }} />
        </div>
        <span className="w-20 font-mono">{fmtCompact(expenses)}</span>
      </div>
      <p className={`text-right text-xs font-semibold ${netPositive ? 'text-green-600' : 'text-red-600'}`}>
        Net {netPositive ? '+' : ''}{fmtCompact(income - expenses)} MTD
      </p>
    </div>
  );
}

export function CouncilCard({
  ou, onClick,
}: { ou: OrgUnit; onClick?: () => void }) {
  const c = TIER_COLOR[ou.type];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-xl border ${c.border} ${c.bg} p-5 hover:shadow-md transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <TierBadge type={ou.type} />
          <p className="mt-2 font-semibold text-slate-900 truncate">{ou.name}</p>
          {(ou.city || ou.country) && (
            <p className="text-xs text-slate-500 mt-0.5">{[ou.city, ou.country].filter(Boolean).join(', ')}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          {ou.church_count != null && (
            <p className="text-lg font-bold text-slate-900">{ou.church_count}</p>
          )}
          {ou.church_count != null && <p className="text-xs text-slate-500">churches</p>}
        </div>
      </div>
      {ou.income_mtd != null && (
        <div className="mt-4">
          <NetBar income={ou.income_mtd} expenses={ou.expenses_mtd ?? 0} />
        </div>
      )}
    </button>
  );
}
