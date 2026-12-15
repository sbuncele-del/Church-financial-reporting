import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { platformService } from '../../services/platformService';
import type { OrgUnit } from '../../types';
import {
  ArrowPathIcon,
  ArrowLeftIcon,
  BuildingOffice2Icon,
  UsersIcon,
  BuildingLibraryIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  ScaleIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import { KpiCard, TierBadge, NetBar, TIER_LABEL, fmt, fmtCompact } from './shared';

export default function CouncilDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [council, setCouncil] = useState<OrgUnit | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const data = await platformService.getCouncil(Number(id));
      setCouncil(data);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load council');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <ArrowPathIcon className="w-8 h-8 text-indigo-500 animate-spin" />
    </div>
  );

  if (error || !council) return (
    <div className="p-6">
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 mb-4">{error || 'Council not found'}</div>
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeftIcon className="w-4 h-4" /> Back
      </button>
    </div>
  );

  const net_mtd = (council.income_mtd ?? 0) - (council.expenses_mtd ?? 0);
  const net_ytd = (council.income_ytd ?? 0) - (council.expenses_ytd ?? 0);
  const isPositive = net_mtd >= 0;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-slate-500">
        <Link to="/councils" className="hover:text-slate-900 transition-colors">Councils</Link>
        <ChevronRightIcon className="w-3.5 h-3.5" />
        <span className="text-slate-900 font-medium truncate">{council.name}</span>
      </nav>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <TierBadge type={council.type} />
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{council.name}</h1>
          {(council.city || council.country) && (
            <p className="text-sm text-slate-500 mt-0.5">
              {[council.city, council.country].filter(Boolean).join(', ')}
            </p>
          )}
        </div>
        <button
          onClick={load}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <ArrowPathIcon className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Churches"
          value={(council.church_count ?? 0).toString()}
          color="indigo"
        />
        <KpiCard
          label="Members"
          value={(council.member_count ?? 0).toLocaleString()}
          color="slate"
        />
        <KpiCard
          label="Net MTD"
          value={fmtCompact(net_mtd)}
          sub={isPositive ? 'surplus' : 'deficit'}
          color={isPositive ? 'green' : 'red'}
        />
        <KpiCard
          label="Net YTD"
          value={fmtCompact(net_ytd)}
          color={net_ytd >= 0 ? 'green' : 'red'}
        />
      </div>

      {/* Financial summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Financial Overview</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* MTD */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Month to Date</p>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-1.5 text-green-700">
                <ArrowTrendingUpIcon className="w-4 h-4" /> Income
              </span>
              <span className="font-mono font-semibold">{fmt(council.income_mtd)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-1.5 text-red-600">
                <ArrowTrendingDownIcon className="w-4 h-4" /> Expenses
              </span>
              <span className="font-mono font-semibold">{fmt(council.expenses_mtd)}</span>
            </div>
            <div className="border-t border-slate-100 pt-2 flex justify-between text-sm font-semibold">
              <span className="flex items-center gap-1.5 text-slate-700">
                <ScaleIcon className="w-4 h-4" /> Net
              </span>
              <span className={`font-mono ${net_mtd >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                {net_mtd >= 0 ? '+' : ''}{fmt(net_mtd)}
              </span>
            </div>
            <NetBar income={council.income_mtd ?? 0} expenses={council.expenses_mtd ?? 0} />
          </div>

          {/* YTD */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Year to Date</p>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-1.5 text-green-700">
                <ArrowTrendingUpIcon className="w-4 h-4" /> Income
              </span>
              <span className="font-mono font-semibold">{fmt(council.income_ytd)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-1.5 text-red-600">
                <ArrowTrendingDownIcon className="w-4 h-4" /> Expenses
              </span>
              <span className="font-mono font-semibold">{fmt(council.expenses_ytd)}</span>
            </div>
            <div className="border-t border-slate-100 pt-2 flex justify-between text-sm font-semibold">
              <span className="flex items-center gap-1.5 text-slate-700">
                <ScaleIcon className="w-4 h-4" /> Net
              </span>
              <span className={`font-mono ${net_ytd >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                {net_ytd >= 0 ? '+' : ''}{fmt(net_ytd)}
              </span>
            </div>
            <NetBar income={council.income_ytd ?? 0} expenses={council.expenses_ytd ?? 0} />
          </div>
        </div>
      </div>

      {/* Child councils / sub-structures */}
      {council.children && council.children.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">
            Reporting Structures ({council.children.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {council.children.map(child => (
              <button
                key={child.id}
                type="button"
                onClick={() => navigate(`/councils/${child.id}`)}
                className="w-full flex items-center justify-between gap-3 py-3 text-left hover:bg-slate-50 rounded-lg px-2 -mx-2 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <BuildingOffice2Icon className="w-5 h-5 text-slate-400" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 group-hover:text-indigo-700 transition-colors">{child.name}</p>
                    <p className="text-xs text-slate-500">{TIER_LABEL[child.type]}</p>
                  </div>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Nav to parent */}
      {council.parent_id && (
        <div className="flex items-center gap-3">
          <Link
            to={`/councils/${council.parent_id}`}
            className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-800 font-medium"
          >
            <ArrowLeftIcon className="w-4 h-4" /> View parent council
          </Link>
        </div>
      )}
    </div>
  );
}
