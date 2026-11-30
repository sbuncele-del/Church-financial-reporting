import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowTrendingDownIcon, ArrowTrendingUpIcon, CurrencyDollarIcon, PlusIcon,
} from '@heroicons/react/24/outline';
import { financeService, reportsService } from '../../services/financeService';
import { useAuthStore } from '../../stores/authStore';
import { useReportingContext } from '../dod/useReportingContext';
import { FinanceHeader, FinanceMetric, heroActionClass, surfaceClass, workspaceClass } from './FinanceWorkspace';
import { CategoryPanel, MonthlyChart, type FinanceCategory, type FinanceMonth } from './FinancialCharts';

const FINANCE = '/solar/resources/financial';

type Overview = {
  months: FinanceMonth[];
  totals: { income: number; expenses: number; net: number };
  income: FinanceCategory[];
  expenses: FinanceCategory[];
  currency: string;
};

async function getOverview(year: number, centreCurrency: string | null): Promise<Overview> {
  const start_date = `${year}-01-01`;
  const end_date = `${year}-12-31`;
  if (!centreCurrency) {
    const [monthly, categories] = await Promise.all([
      reportsService.getMonthlyComparison(year),
      reportsService.getIncomeStatement(start_date, end_date),
    ]);
    return {
      months: monthly.months,
      totals: monthly.totals,
      currency: monthly.currency ?? 'ZAR',
      income: categories.income ?? [],
      expenses: categories.expenses ?? [],
    };
  }

  const [income, expenses] = await Promise.all([
    financeService.getIncomes({ start_date, end_date }),
    financeService.getExpenses({ start_date, end_date }),
  ]);
  const formatter = new Intl.DateTimeFormat('en-ZA', { month: 'short', timeZone: 'UTC' });
  const months = Array.from({ length: 12 }, (_, index) => ({
    month: formatter.format(new Date(Date.UTC(year, index))), income: 0, expenses: 0, net: 0,
  }));
  const categories = { income: new Map<string, number>(), expenses: new Map<string, number>() };
  for (const [kind, entries] of [['income', income.incomes], ['expenses', expenses.expenses]] as const) {
    for (const entry of entries) {
      const month = months[Number(entry.date.slice(5, 7)) - 1];
      if (!month || !entry.date.startsWith(`${year}-`)) continue;
      const amount = Number(entry.amount);
      const category = entry.category_name || 'Uncategorised';
      month[kind] += amount;
      categories[kind].set(category, (categories[kind].get(category) ?? 0) + amount);
    }
  }
  const totals = { income: 0, expenses: 0, net: 0 };
  for (const month of months) {
    month.net = month.income - month.expenses;
    totals.income += month.income;
    totals.expenses += month.expenses;
  }
  totals.net = totals.income - totals.expenses;
  return {
    months,
    totals,
    income: [...categories.income].map(([category, amount]) => ({ category, amount })),
    expenses: [...categories.expenses].map(([category, amount]) => ({ category, amount })),
    currency: centreCurrency,
  };
}

export default function FinancialDashboard() {
  const { context, loading: contextLoading } = useReportingContext();
  const user = useAuthStore(state => state.user);
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Overview | null }>();
  const assignment = context?.assignment;
  const isCentre = assignment?.role === 'operations' || assignment?.role === 'approver' || assignment?.role === 'reconciler';
  const centreCurrency = isCentre ? assignment.currency ?? 'ZAR' : null;
  const canLoad = !contextLoading && assignment?.role !== 'system_admin' && Boolean(user?.church_id);
  const key = `${user?.id}:${user?.church_id}:${assignment?.role}:${assignment?.node_id}:${year}:${retry}`;
  const current = result?.key === key ? result : undefined;
  const data = current?.data;

  useEffect(() => {
    if (!canLoad) return;
    let active = true;
    getOverview(year, centreCurrency).then(
      overview => { if (active) setResult({ key, data: overview }); },
      () => { if (active) setResult({ key, data: null }); },
    );
    return () => { active = false; };
  }, [canLoad, centreCurrency, key, year]);

  const formatter = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: data?.currency ?? 'ZAR' });

  if (assignment?.role === 'system_admin') return <Navigate to="/settings/users" replace />;

  return (
    <div className={workspaceClass}>
      <FinanceHeader title="Financial Overview" description="Track income, expenses and net position month by month."
        actions={<div className="flex flex-wrap gap-2">
          {user?.church_id && <Link to={`${FINANCE}/income`} className={heroActionClass}>
            <PlusIcon className="h-4 w-4" aria-hidden="true" /> Open income
          </Link>}
          <Link to={`${FINANCE}/reports`}
            className="btn inline-flex items-center border border-white/[0.35] text-white hover:bg-white/10 focus:ring-sky-300">
            Open reports
          </Link>
        </div>} />

      {user?.church_id && <section className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5`}>
        <div>
          <h2 className="text-sm font-semibold text-slate-950">Reporting period</h2>
          <p className="mt-1 text-sm text-slate-600">
            {isCentre ? [assignment.centre, assignment.responsibility].filter(Boolean).join(' · ') : user.church_name || 'Church finances'}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          Year
          <select value={year} onChange={event => setYear(Number(event.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
            {Array.from({ length: 5 }, (_, index) => currentYear - index).map(option => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </section>}

      {contextLoading || (canLoad && !current) ? (
        <p role="status" className={`${surfaceClass} p-5 text-sm text-slate-600`}>Loading financial overview…</p>
      ) : !canLoad ? (
        <p className={`${surfaceClass} p-5 text-sm text-slate-600`}>Open Reports to view finances for your assigned council.</p>
      ) : data ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <FinanceMetric label="Total income" value={formatter.format(data.totals.income)} icon={ArrowTrendingUpIcon} tone="teal" />
            <FinanceMetric label="Total expenses" value={formatter.format(data.totals.expenses)} icon={ArrowTrendingDownIcon} tone="rose" />
            <FinanceMetric label="Net position" value={formatter.format(data.totals.net)} icon={CurrencyDollarIcon}
              detail={data.totals.net > 0 ? 'Surplus' : data.totals.net < 0 ? 'Deficit' : 'Balanced'} />
          </dl>
          <MonthlyChart months={data.months} year={year} currency={data.currency} showTable />
          <div className="grid gap-4 lg:grid-cols-2">
            <CategoryPanel title="Income by category" items={data.income} total={data.totals.income} currency={data.currency} />
            <CategoryPanel title="Expenses by category" items={data.expenses} total={data.totals.expenses} currency={data.currency} expense />
          </div>
        </>
      ) : (
        <div role="alert" className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 p-5 text-sm`}>
          <p>Could not load the financial overview.</p>
          <button type="button" onClick={() => setRetry(value => value + 1)} className="btn-secondary">Try again</button>
        </div>
      )}
    </div>
  );
}
