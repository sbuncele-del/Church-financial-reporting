import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CurrencyDollarIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { financeService } from '../../services/financeService';
import { FinanceHeader, FinanceMetric, heroActionClass, surfaceClass, workspaceClass } from './FinanceWorkspace';
import { formatCurrency } from '../../utils/currency';

interface FinancialStats {
  totalIncome: number;
  totalExpenses: number;
  netPosition: number;
  incomeCount: number;
  expenseCount: number;
  topIncomeCategory: string;
  topExpenseCategory: string;
}

export default function FinancialDashboard() {
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<FinancialStats>({
    totalIncome: 0,
    totalExpenses: 0,
    netPosition: 0,
    incomeCount: 0,
    expenseCount: 0,
    topIncomeCategory: 'N/A',
    topExpenseCategory: 'N/A',
  });

  useEffect(() => {
    loadFinancialData();
  }, []);

  const loadFinancialData = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const [incomeData, expenseData] = await Promise.all([
        financeService.getIncomes({ per_page: 100 }),
        financeService.getExpenses({ per_page: 100 }),
      ]);

      const totalIncome = typeof incomeData.total_amount === 'number'
        ? incomeData.total_amount
        : parseFloat(incomeData.total_amount || '0');
      const totalExpenses = typeof expenseData.total_amount === 'number'
        ? expenseData.total_amount
        : parseFloat(expenseData.total_amount || '0');

      // Calculate top income category from actual data
      const incomeByCat: Record<string, number> = {};
      for (const inc of incomeData.incomes || []) {
        const catName = inc.category_name || 'Other';
        incomeByCat[catName] = (incomeByCat[catName] || 0) + (parseFloat(String(inc.amount)) || 0);
      }
      const topIncome = Object.entries(incomeByCat).sort((a, b) => b[1] - a[1])[0];

      // Calculate top expense category from actual data
      const expenseByCat: Record<string, number> = {};
      for (const exp of expenseData.expenses || []) {
        const catName = exp.category_name || 'Other';
        expenseByCat[catName] = (expenseByCat[catName] || 0) + (parseFloat(String(exp.amount)) || 0);
      }
      const topExpense = Object.entries(expenseByCat).sort((a, b) => b[1] - a[1])[0];

      setStats({
        totalIncome,
        totalExpenses,
        netPosition: totalIncome - totalExpenses,
        incomeCount: incomeData.total || 0,
        expenseCount: expenseData.total || 0,
        topIncomeCategory: topIncome ? topIncome[0] : 'N/A',
        topExpenseCategory: topExpense ? topExpense[0] : 'N/A',
      });
    } catch (error) {
      console.error('Failed to load financial data:', error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const summaries = [
    { label: 'Income', amount: stats.totalIncome, count: stats.incomeCount, category: stats.topIncomeCategory,
      path: 'income', bar: 'bg-teal-600', icon: ArrowTrendingUpIcon, tone: 'teal' },
    { label: 'Expenses', amount: stats.totalExpenses, count: stats.expenseCount, category: stats.topExpenseCategory,
      path: 'expenses', bar: 'bg-rose-500', icon: ArrowTrendingDownIcon, tone: 'rose' },
  ] as const;
  const scale = Math.max(Math.abs(stats.totalIncome), Math.abs(stats.totalExpenses), 1);

  return (
    <div className={workspaceClass}>
      <FinanceHeader title="Financial Overview" description="See the position across recorded income, expenses and budgets."
        actions={<div className="flex flex-wrap gap-2">
          <Link to="/solar/resources/financial/income" className={heroActionClass}>
            <PlusIcon className="h-4 w-4" aria-hidden="true" /> Open income
          </Link>
          <Link to="/solar/resources/financial/reports"
            className="btn inline-flex items-center border border-white/[0.35] text-white hover:bg-white/10 focus:ring-sky-300">
            Open reports
          </Link>
        </div>} />

      {loading ? <p role="status" className={`${surfaceClass} p-5 text-sm text-slate-600`}>Loading financial overview…</p>
        : failed ? <div role="alert" className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 p-5 text-sm`}>
          <p>Could not load the financial overview.</p>
          <button type="button" onClick={loadFinancialData} className="btn-secondary">Try again</button>
        </div> : (
          <>
            <dl className="grid gap-3 sm:grid-cols-3">
              {summaries.map(summary => (
                <FinanceMetric key={summary.path} label={`Total ${summary.label.toLowerCase()}`} value={formatCurrency(summary.amount)}
                  detail={`${summary.count} ${summary.count === 1 ? 'transaction' : 'transactions'}`} icon={summary.icon} tone={summary.tone} />
              ))}
              <FinanceMetric label="Net position" value={formatCurrency(stats.netPosition)} icon={CurrencyDollarIcon}
                detail={stats.netPosition > 0 ? 'Surplus' : stats.netPosition < 0 ? 'Deficit' : 'Balanced'} />
            </dl>

            <section className={`${surfaceClass} p-5 sm:p-6`}>
              <h2 className="text-lg font-semibold text-slate-950">Income and expenses</h2>
              <div className="mt-5 space-y-4">
                {summaries.map(summary => (
                  <div key={summary.path}>
                    <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm text-slate-700">
                      <span>{summary.label}</span>
                      <span className="font-semibold tabular-nums text-slate-950">{formatCurrency(summary.amount)}</span>
                    </div>
                    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${summary.bar}`} style={{ width: `${Math.abs(summary.amount) / scale * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="grid gap-4 sm:grid-cols-2">
              {summaries.map(summary => (
                <section key={summary.path} className={`${surfaceClass} p-5 sm:p-6`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-950">{summary.label} activity</h2>
                    <Link to={`/solar/resources/financial/${summary.path}`}
                      className="rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-indigo-600">
                      View {summary.label.toLowerCase()}
                    </Link>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <dt className="text-slate-600">Top category in loaded records</dt>
                      <dd className="font-semibold text-slate-950">{summary.category}</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3">
                      <dt className="text-slate-600">Average per transaction</dt>
                      <dd className="font-semibold tabular-nums text-slate-950">
                        {formatCurrency(summary.count ? summary.amount / summary.count : 0)}
                      </dd>
                    </div>
                  </dl>
                </section>
              ))}
            </div>
          </>
        )}
    </div>
  );
}
