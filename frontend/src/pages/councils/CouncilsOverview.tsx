import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { platformService } from '../../services/platformService';
import type { OrgUnit } from '../../types';
import {
  ArrowPathIcon,
  BuildingOffice2Icon,
  GlobeAltIcon,
  FunnelIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { KpiCard, CouncilCard, TIER_LABEL, fmtCompact } from './shared';
import CreateCouncilModal from './CreateCouncilModal';

const TIERS = [
  { value: '', label: 'All Tiers' },
  { value: 'apostles_table',   label: "Apostles' Table" },
  { value: 'global_council',   label: 'Global Council' },
  { value: 'national_council', label: 'National Council' },
  { value: 'local_church',     label: 'Local Church' },
];

export default function CouncilsOverview() {
  const navigate = useNavigate();
  const [councils, setCouncils] = useState<OrgUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tier, setTier] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await platformService.getCouncils(tier ? { type: tier } : undefined);
      setCouncils(data);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load councils');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tier]);

  const totalIncome   = councils.reduce((s, c) => s + (c.income_mtd  ?? 0), 0);
  const totalExpenses = councils.reduce((s, c) => s + (c.expenses_mtd ?? 0), 0);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <ArrowPathIcon className="w-8 h-8 text-indigo-500 animate-spin" />
    </div>
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <GlobeAltIcon className="w-7 h-7 text-indigo-600" />
            Church Governance Hierarchy
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Direction of Data — {councils.length} councils across all tiers
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowPathIcon className="w-4 h-4" /> Refresh
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
          >
            <PlusIcon className="w-4 h-4" /> New Council
          </button>
        </div>
      </div>

      {showCreate && (
        <CreateCouncilModal
          onClose={() => setShowCreate(false)}
          onCreated={ou => { setShowCreate(false); setCouncils(prev => [ou, ...prev]); }}
        />
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Total Councils" value={councils.length.toString()} color="indigo" />
        <KpiCard
          label="Total Churches"
          value={councils.filter(c => c.type === 'local_church').length.toString()}
          color="slate"
        />
        <KpiCard label="Income MTD" value={fmtCompact(totalIncome)} sub="all tiers" color="green" />
        <KpiCard
          label="Net MTD"
          value={fmtCompact(totalIncome - totalExpenses)}
          color={totalIncome >= totalExpenses ? 'green' : 'red'}
        />
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3">
        <FunnelIcon className="w-4 h-4 text-slate-400" />
        <div className="flex gap-2 flex-wrap">
          {TIERS.map(t => (
            <button
              key={t.value}
              onClick={() => setTier(t.value)}
              className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                tier === t.value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pyramid layout: apostles → global → national → local */}
      {['apostles_table', 'global_council', 'national_council', 'local_church'].map(tierType => {
        const items = councils.filter(c => c.type === tierType);
        if (items.length === 0) return null;
        return (
          <div key={tierType}>
            <div className="flex items-center gap-2 mb-3">
              <BuildingOffice2Icon className="w-4 h-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">
                {TIER_LABEL[tierType as keyof typeof TIER_LABEL]} ({items.length})
              </h2>
            </div>
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {items.map(ou => (
                <CouncilCard
                  key={ou.id}
                  ou={ou}
                  onClick={() => navigate(`/councils/${ou.id}`)}
                />
              ))}
            </div>
          </div>
        );
      })}

      {councils.length === 0 && !loading && (
        <div className="rounded-xl border-2 border-dashed border-slate-200 p-12 text-center">
          <BuildingOffice2Icon className="mx-auto w-10 h-10 text-slate-300 mb-3" />
          <p className="text-slate-500 font-medium">No councils yet</p>
          <p className="text-sm text-slate-400 mt-1">
            Councils are created as the church governance structure is set up.
          </p>
        </div>
      )}
    </div>
  );
}
