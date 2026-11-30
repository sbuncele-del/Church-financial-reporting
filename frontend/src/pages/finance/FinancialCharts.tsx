import { useState } from 'react';
import {
  BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip,
  type ChartData, type ChartOptions,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { surfaceClass } from './FinanceWorkspace';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip);

export type FinanceMonth = {
  month: number | string;
  month_name?: string;
  income: number;
  expenses: number;
  net: number;
};
export type FinanceCategory = { category: string; amount: number };

const INCOME_COLOR = '#0f766e';
const EXPENSE_COLOR = '#be4562';
const SURPLUS_COLOR = '#4f46e5';

export const monthLabel = ({ month, month_name }: FinanceMonth) => String(month_name ?? month);

export function MonthlyChart({ months, year, currency, showTable = false }: {
  months: FinanceMonth[];
  year: number;
  currency: string;
  showTable?: boolean;
}) {
  const [showNet, setShowNet] = useState(false);
  const amount = new Intl.NumberFormat('en-ZA', { style: 'currency', currency });
  const axis = new Intl.NumberFormat('en-ZA', { notation: 'compact', maximumFractionDigits: 1 });
  const hasActivity = months.some(month => month.income !== 0 || month.expenses !== 0);
  const series = showNet ? [
    { label: 'Surplus', key: 'net', color: SURPLUS_COLOR },
    { label: 'Deficit', key: 'net', color: EXPENSE_COLOR },
  ] as const : [
    { label: 'Income', key: 'income', color: INCOME_COLOR },
    { label: 'Expenses', key: 'expenses', color: EXPENSE_COLOR },
  ] as const;
  const datasets = showNet ? [{
    label: 'Net position',
    data: months.map(month => month.net),
    backgroundColor: months.map(month => month.net < 0 ? EXPENSE_COLOR : SURPLUS_COLOR),
  }] : series.map(({ label, key, color }) => ({
    label, data: months.map(month => month[key]), backgroundColor: color,
  }));
  const data: ChartData<'bar'> = { labels: months.map(monthLabel), datasets };
  const options: ChartOptions<'bar'> = {
    animation: false,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    elements: { bar: { borderRadius: 4, borderSkipped: 'start' } },
    datasets: { bar: { maxBarThickness: 28 } },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#475569', maxRotation: 0, callback: value => monthLabel(months[Number(value)]).slice(0, 3) },
      },
      y: {
        beginAtZero: true,
        grid: { color: context => context.tick.value === 0 ? '#94a3b8' : '#e2e8f0' },
        border: { display: false },
        ticks: { color: '#475569', maxTicksLimit: 6, callback: value => axis.format(Number(value)) },
      },
    },
    plugins: {
      tooltip: {
        callbacks: {
          label: context => `${context.dataset.label}  ${amount.format(context.parsed.y ?? 0)}`,
        },
      },
    },
  };

  return (
    <section className={`${surfaceClass} min-w-0 p-4 sm:p-6 print:break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-950">Monthly performance</h3>
          <p className="mt-1 text-sm text-slate-600">{year} · {currency}</p>
        </div>
        {hasActivity && <div role="group" aria-label="Chart measure"
          className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 print:hidden">
          {[{ label: 'Income and expenses', net: false }, { label: 'Net position', net: true }].map(option => (
            <button type="button" key={option.label} aria-pressed={showNet === option.net}
              className={`min-h-9 rounded-md px-3 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                showNet === option.net ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-950'
              }`} onClick={() => setShowNet(option.net)}>
              {option.label}
            </button>
          ))}
        </div>}
      </div>

      {hasActivity ? (
        <>
          <ul aria-label="Chart legend" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-slate-700">
            {series.map(({ label, color }) => (
              <li key={label} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                {label}
              </li>
            ))}
          </ul>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Monthly bar chart">
            <div className="relative h-60 min-w-[420px] sm:h-72">
              <Bar data={data} options={options} role="img"
                aria-label={`${showNet ? 'Net position' : 'Income and expenses'} by month in ${year}, in ${currency}`} />
            </div>
          </div>
          {showTable && <details className="mt-4 border-t border-slate-200 pt-3">
            <summary className="w-fit cursor-pointer rounded text-sm font-semibold text-indigo-700 focus-visible:outline focus-visible:outline-indigo-600">
              View monthly figures
            </summary>
            <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Monthly figures">
              <table className="w-full min-w-[390px] text-sm tabular-nums">
                <caption className="sr-only">Monthly figures for {year} in {currency}</caption>
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th scope="col" className="p-2 text-left">Month</th>
                    <th scope="col" className="p-2 text-right">Income</th>
                    <th scope="col" className="p-2 text-right">Expenses</th>
                    <th scope="col" className="p-2 text-right">Net position</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {months.map(month => (
                    <tr key={month.month}>
                      <th scope="row" className="p-2 text-left font-medium">{monthLabel(month)}</th>
                      <td className="whitespace-nowrap p-2 text-right">{amount.format(month.income)}</td>
                      <td className="whitespace-nowrap p-2 text-right">{amount.format(month.expenses)}</td>
                      <td className="whitespace-nowrap p-2 text-right font-medium">{amount.format(month.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>}
        </>
      ) : <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
        No income or expenses recorded in {year}.
      </p>}
    </section>
  );
}

export function CategoryPanel({ title, items, total, expense = false, currency = 'ZAR' }: {
  title: string; items: FinanceCategory[]; total: number; expense?: boolean; currency?: string;
}) {
  const formatter = new Intl.NumberFormat('en-ZA', { style: 'currency', currency });
  return (
    <section className={`${surfaceClass} p-4 sm:p-6`}>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-4 py-5 text-sm text-slate-600">
          No {expense ? 'expenses' : 'income'} recorded for this period.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {[...items].sort((a, b) => b.amount - a.amount).map(({ category, amount }) => {
            const share = total > 0 && amount >= 0 ? (amount / total) * 100 : null;
            return (
              <li key={category} className="py-3 print:break-inside-avoid">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                  <span className="min-w-0 break-words text-slate-700">{category}</span>
                  <span className="font-semibold tabular-nums text-slate-950">{formatter.format(amount)}</span>
                </div>
                {share !== null && (
                  <div className="mt-2 flex items-center gap-3">
                    <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${expense ? 'bg-rose-500' : 'bg-teal-600'}`}
                        style={{ width: `${Math.min(100, share)}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-slate-600" aria-label={`${share.toFixed(1)}% of total ${expense ? 'expenses' : 'income'}`}>
                      {share.toFixed(1)}%
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
