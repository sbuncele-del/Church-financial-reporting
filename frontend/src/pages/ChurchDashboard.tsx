import { useEffect, useState } from 'react';
import { endOfMonth, format, startOfMonth } from 'date-fns';
import { Link } from 'react-router-dom';
import {
  ArrowRightIcon, BuildingLibraryIcon, HeartIcon, MegaphoneIcon,
  SparklesIcon, WalletIcon,
} from '@heroicons/react/24/outline';
import api from '../services/api';
import { financeService } from '../services/financeService';
import { useAuthStore } from '../stores/authStore';
import type { FinancialSummary } from '../types';
import { SOLAR_DIMENSIONS } from '../types/solar';
import { formatCurrency } from '../utils/currency';

const FINANCIAL_PATH = '/solar/resources/financial';
const PILLARS = [
  { key: 'S', field: 'spiritual_vitality_score', path: 'spiritual', icon: SparklesIcon, tone: 'bg-violet-100 text-violet-800' },
  { key: 'O', field: 'organisational_governance_score', path: 'organisational', icon: BuildingLibraryIcon, tone: 'bg-sky-100 text-sky-800' },
  { key: 'L', field: 'love_care_score', path: 'love-care', icon: HeartIcon, tone: 'bg-rose-100 text-rose-800' },
  { key: 'A', field: 'advancement_score', path: 'advancement', icon: MegaphoneIcon, tone: 'bg-teal-100 text-teal-800' },
  { key: 'R', field: 'resources_score', path: 'resources', icon: WalletIcon, tone: 'bg-amber-100 text-amber-900' },
] as const;

type ScoreField = (typeof PILLARS)[number]['field'];
type Assessment = Record<ScoreField, number> & {
  id: number;
  church_id: number;
  assessment_period: string;
  status: 'draft' | 'in_progress' | 'completed' | 'reviewed';
  overall_score: number;
  areas_for_improvement?: string[] | null;
};

type DashboardData = {
  churchId: number;
  assessment?: Assessment | null;
  assessmentFailed?: boolean;
  finance?: FinancialSummary | null;
};

async function getLatestAssessment(churchId: number, signal: AbortSignal): Promise<Assessment | null> {
  const limit = 25;
  for (let offset = 0; ; offset += limit) {
    const { data } = await api.get<Assessment[]>('/solar/assessments', {
      params: { church_id: churchId, limit, offset }, signal,
    });
    const latest = data.find(item => item.church_id === churchId && (item.status === 'completed' || item.status === 'reviewed'));
    if (latest) {
      const { data: detail } = await api.get<Assessment>(`/solar/assessments/${latest.id}`, { signal });
      if (detail.church_id !== churchId) throw new Error('Assessment unavailable for this church');
      return detail;
    }
    if (data.length < limit) return null;
  }
}

const SURFACE = 'rounded-2xl border border-slate-200 bg-white';
const LINK = 'inline-flex items-center gap-1.5 rounded text-sm font-semibold text-slate-900 underline decoration-amber-500 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-600';
const scoreText = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 });

export default function ChurchDashboard() {
  const { user } = useAuthStore();
  const churchId = user?.church_id;
  const [data, setData] = useState<DashboardData | null>(null);
  const [attempt, setAttempt] = useState(0);

  const now = new Date();
  const month = format(now, 'MMMM yyyy');
  const start = format(startOfMonth(now), 'yyyy-MM-dd');
  const end = format(endOfMonth(now), 'yyyy-MM-dd');

  useEffect(() => {
    if (!churchId) return;
    const request = new AbortController();
    setData({ churchId });
    const update = (next: Partial<DashboardData>) => {
      if (!request.signal.aborted) setData(current => current?.churchId === churchId ? { ...current, ...next } : current);
    };
    getLatestAssessment(churchId, request.signal).then(
      assessment => update({ assessment }), () => update({ assessment: null, assessmentFailed: true }),
    );
    financeService.getSummary(start, end, churchId).then(
      finance => update({ finance }), () => update({ finance: null }),
    );
    return () => request.abort();
  }, [attempt, churchId, start, end]);

  const current = data?.churchId === churchId ? data : null;
  const assessment = current?.assessment;
  const finance = current?.finance;
  const priorities = assessment?.areas_for_improvement ?? [];

  return (
    <div className="mx-auto max-w-[1480px] space-y-5">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-[#fffcf5]">
        <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.36fr)] lg:items-center">
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
              <span className="h-0.5 w-6 bg-amber-500" aria-hidden="true" />
              {user?.church_name || 'Church Excellence'}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Church Dashboard</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">See your church’s health across the five SOLAR dimensions and the priorities from its latest assessment.</p>
          </div>
          <div className="rounded-xl border border-amber-200/70 bg-white px-4 py-3 sm:px-5 sm:py-4">
            <p className="text-sm font-medium text-slate-700">Overall SOLAR score</p>
            {assessment ? (
              <>
                <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
                  {scoreText.format(assessment.overall_score)}<span className="ml-1 text-sm font-medium text-slate-600">/ 100</span>
                </p>
                <p className="mt-1 break-words text-xs text-slate-600">{assessment.assessment_period}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-600" role="status">
                {churchId && assessment === undefined ? 'Loading assessment…'
                  : current?.assessmentFailed ? 'Assessment unavailable' : 'No completed assessment'}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={SURFACE} aria-labelledby="solar-dimensions-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-4 sm:px-5">
            <h2 id="solar-dimensions-heading" className="text-lg font-semibold tracking-tight text-slate-950">SOLAR dimensions</h2>
            <Link to="/solar/assessment" className={LINK}>Open assessment tool <ArrowRightIcon className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          <ul className="divide-y divide-slate-100 px-2 sm:px-3">
            {PILLARS.map(({ key, field, path, icon: Icon, tone }) => {
              const { fullName, description } = SOLAR_DIMENSIONS[key];
              const score = assessment?.[field];
              return (
                <li key={key}>
                  <Link to={`/solar/${path}`} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2 py-3 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-600 sm:gap-3 sm:py-4">
                    <span className={`grid h-9 w-9 place-items-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-950">{fullName}</span>
                      <span className="mt-0.5 hidden text-xs leading-relaxed text-slate-600 sm:block">{description}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {typeof score === 'number' && <span className="text-sm font-semibold tabular-nums text-slate-900" aria-label={`${scoreText.format(score)} out of 100`}>
                        {scoreText.format(score)}<span className="hidden text-xs font-normal text-slate-600 sm:inline"> / 100</span>
                      </span>}
                      <ArrowRightIcon className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-slate-900" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
          <section className={`${SURFACE} p-4 sm:p-5`}>
            <h2 className="text-lg font-semibold tracking-tight text-slate-950">Where to focus</h2>
            {priorities.length ? (
              <ul className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
                {priorities.map((priority, index) => (
                  <li key={`${index}-${priority}`} className="flex gap-2">
                    <span className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" /> {priority}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-slate-600" role="status">
                {churchId && assessment === undefined ? 'Loading priorities…'
                  : current?.assessmentFailed ? 'Could not load the assessment.'
                    : assessment ? 'No priorities were recorded in this assessment.' : 'Priorities appear once an assessment is completed.'}
              </p>
            )}
            {current?.assessmentFailed && <button type="button" className={`${LINK} mt-3`} onClick={() => setAttempt(value => value + 1)}>Retry assessment</button>}
          </section>

          <section className={`${SURFACE} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <h2 className="text-lg font-semibold tracking-tight text-slate-950">Finance snapshot</h2>
              <p className="text-xs text-slate-600">{month}</p>
            </div>
            {finance ? (
              <dl className="mt-3 divide-y divide-slate-100 text-sm">
                {[
                  ['Income', finance.total_income],
                  ['Expenses', finance.total_expenses],
                  ['Net position', finance.net_balance],
                ].map(([label, amount]) => (
                  <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 py-2">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="font-semibold text-slate-950 tabular-nums">{formatCurrency(Number(amount))}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-slate-600" role="status">
                {churchId && finance === undefined ? 'Loading financial summary…' : 'Financial summary unavailable.'}
              </p>
            )}
            <Link to={FINANCIAL_PATH} className={`${LINK} mt-3`}>Open Financial Overview <ArrowRightIcon className="h-4 w-4" aria-hidden="true" /></Link>
          </section>
        </div>
      </div>
    </div>
  );
}
