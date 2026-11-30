import { useReportingContext } from '../dod/useReportingContext';
import type { Context } from '../dod/model';
import CouncilReporting from '../dod/DODWorkspace';
import { useAuthStore } from '../../stores/authStore';
import { useEffect, useState } from 'react';
import { Menu } from '@headlessui/react';
import {
  endOfMonth, endOfWeek, endOfYear, format, parseISO,
  startOfMonth, startOfWeek, startOfYear, subMonths, subWeeks,
} from 'date-fns';
import toast from 'react-hot-toast';
import {
  ArrowDownLeftIcon, ArrowDownTrayIcon, ArrowUpRightIcon, CalendarDaysIcon,
  ChartBarIcon, ChevronDownIcon, DocumentTextIcon, PrinterIcon,
  Squares2X2Icon, WalletIcon,
} from '@heroicons/react/24/outline';
import { reportsService } from '../../services/financeService';
import { FinanceHeader, heroActionClass, workspaceClass } from './FinanceWorkspace';
import { formatCurrency } from '../../utils/currency';
import { downloadReportPDF, downloadReportExcel } from '../../utils/reportExports';

const REPORTS = [
  { id: 'income-statement', name: 'Income Statement', icon: DocumentTextIcon },
  { id: 'weekly-report', name: 'Weekly Report', icon: CalendarDaysIcon },
  { id: 'monthly-comparison', name: 'Monthly Comparison', icon: ChartBarIcon },
  { id: 'category-breakdown', name: 'Category Breakdown', icon: Squares2X2Icon },
] as const;

type ReportType = (typeof REPORTS)[number]['id'];
type Category = { category: string; amount: number };
type Month = { month: number | string; month_name?: string; income: number; expenses: number; net: number };
type Totals = { income: number; expenses: number; net: number };
type ReportData = {
  report_type: string;
  generated_at?: string;
  period?: { start?: string; end?: string; start_date?: string; end_date?: string };
  income?: Category[];
  expenses?: Category[];
  summary?: { total_income: number; total_expenses: number; net_income: number };
  months?: Month[];
  totals?: Totals;
};
type ReportResult = { key: string; data: ReportData | null };

const SUNDAY = { weekStartsOn: 0 } as const;
const dateValue = (date: Date) => format(date, 'yyyy-MM-dd');
const PRESETS = [
  { label: 'This week', getRange: (now: Date) => [startOfWeek(now, SUNDAY), endOfWeek(now, SUNDAY)] },
  { label: 'Last week', getRange: (now: Date) => [startOfWeek(subWeeks(now, 1), SUNDAY), endOfWeek(subWeeks(now, 1), SUNDAY)] },
  { label: 'This month', getRange: (now: Date) => [startOfMonth(now), endOfMonth(now)] },
  { label: 'Last month', getRange: (now: Date) => [startOfMonth(subMonths(now, 1)), endOfMonth(subMonths(now, 1))] },
  { label: 'This year', getRange: (now: Date) => [startOfYear(now), endOfYear(now)] },
];
const CONTROL = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const SECTION = 'rounded-2xl border border-slate-200 bg-white';

function CategoryPanel({ title, items, total, expense = false }: {
  title: string; items: Category[]; total: number; expense?: boolean;
}) {
  return (
    <section className={`${SECTION} p-4 sm:p-6`}>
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
                  <span className="font-semibold tabular-nums text-slate-950">{formatCurrency(amount)}</span>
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

export default function ReportsPage() {
  const user = useAuthStore(state => state.user);
  const { context, loading } = useReportingContext();
  if (loading) return <p role="status" className="p-4 text-sm text-slate-600">Loading reports…</p>;
  if (!user?.church_id || ['operations', 'reconciler'].includes(context?.assignment?.role ?? '')) {
    return <CouncilReporting providedContext={context} />;
  }
  return <ChurchReports reportingContext={context} />;
}

function ChurchReports({ reportingContext }: { reportingContext?: Context | null }) {
  const [selectedReport, setSelectedReport] = useState<ReportType>('income-statement');
  const [result, setResult] = useState<ReportResult | null>(null);
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [startDate, setStartDate] = useState(() => dateValue(startOfMonth(new Date())));
  const [endDate, setEndDate] = useState(() => dateValue(endOfMonth(new Date())));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [selectedWeek, setSelectedWeek] = useState(() => dateValue(startOfWeek(new Date(), SUNDAY)));

  const isMonthly = selectedReport === 'monthly-comparison';
  const isWeekly = selectedReport === 'weekly-report';
  const today = new Date();
  const periodStart = isMonthly ? `${year}-01-01` : isWeekly ? selectedWeek : startDate;
  const periodEnd = isMonthly ? `${year}-12-31` : isWeekly
    ? dateValue(endOfWeek(parseISO(selectedWeek), SUNDAY))
    : endDate;
  const validPeriod = Boolean(periodStart && periodEnd && periodStart <= periodEnd);
  const periodLabel = isMonthly ? String(year) : validPeriod
    ? `${format(parseISO(periodStart), 'd MMM yyyy')} – ${format(parseISO(periodEnd), 'd MMM yyyy')}`
    : '';
  const activeReport = REPORTS.find(report => report.id === selectedReport)!;
  const reportKey = `${selectedReport}:${periodStart}:${periodEnd}:${retry}`;
  const currentResult = validPeriod && result?.key === reportKey ? result : null;
  const reportData = currentResult?.data;
  const loading = validPeriod && !currentResult;
  const totals = isMonthly ? reportData?.totals : {
    income: reportData?.summary?.total_income ?? 0,
    expenses: reportData?.summary?.total_expenses ?? 0,
    net: reportData?.summary?.net_income ?? 0,
  };

  useEffect(() => {
    if (!validPeriod) return;
    let cancelled = false;
    const request = isMonthly
      ? reportsService.getMonthlyComparison(year)
      : reportsService.getIncomeStatement(periodStart, periodEnd);
    request.then((data: ReportData) => {
      if (cancelled) return;
      const reportType = isWeekly ? 'Weekly Financial Report'
        : selectedReport === 'category-breakdown' ? 'Category Breakdown Report' : data.report_type;
      setResult({ key: reportKey, data: { ...data, report_type: reportType } });
    }).catch(() => {
      if (!cancelled) setResult({ key: reportKey, data: null });
    });
    return () => { cancelled = true; };
  }, [isMonthly, isWeekly, periodEnd, periodStart, reportKey, selectedReport, validPeriod, year]);

  const download = async (kind: 'pdf' | 'excel' | 'csv') => {
    if (!reportData || exporting) return;
    setExporting(true);
    try {
      if (kind === 'pdf') await downloadReportPDF(reportData, selectedReport, periodLabel, year);
      if (kind === 'excel') downloadReportExcel(reportData, selectedReport, periodLabel, year);
      if (kind === 'csv') {
        const blob = await reportsService.exportTransactions(periodStart, periodEnd, 'all');
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `transactions_${periodStart}_${periodEnd}.csv`;
        link.click();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      }
      toast.success('Export downloaded');
    } catch {
      toast.error('Could not download the export. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div data-financial-reports className={`${workspaceClass} print:max-w-none`}>
      <style>{`@media print {
        body:has([data-financial-reports]) :is(aside, header):not([data-report-header]) { display: none !important; }
        body:has([data-financial-reports]) main { padding: 0 !important; }
        body:has([data-financial-reports]) main:has([data-financial-reports]) { margin: 0 !important; }
        body:has([data-financial-reports]) :has(> main > [data-financial-reports]) { margin-left: 0 !important; }
      }`}</style>

      <FinanceHeader title="Financial Reports" description="Review income, expenses and net results for your church."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} disabled={!reportData}
              className="btn inline-flex items-center gap-2 border border-white/[0.35] text-white hover:bg-white/10 focus:ring-sky-300 focus:ring-offset-slate-900">
              <PrinterIcon className="h-4 w-4" aria-hidden="true" /> Print
            </button>
            <Menu as="div" className="relative">
              <Menu.Button disabled={!reportData || exporting}
                className={heroActionClass}>
                <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" />
                {exporting ? 'Exporting…' : 'Export'}
                <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
              </Menu.Button>
              <Menu.Items className="absolute left-0 z-20 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1.5 text-sm text-slate-900 shadow-lg outline-none xl:left-auto xl:right-0">
                {([{ label: 'PDF report', kind: 'pdf' }, { label: 'Excel workbook', kind: 'excel' }, { label: 'Transactions CSV', kind: 'csv' }] as const)
                  .map(({ label, kind }) => (
                    <Menu.Item key={kind}>
                      {({ active }) => (
                        <button type="button" className={`w-full rounded-lg px-3 py-2 text-left ${active ? 'bg-slate-100' : ''}`}
                          onClick={() => void download(kind)}>{label}</button>
                      )}
                    </Menu.Item>
                  ))}
              </Menu.Items>
            </Menu>
          </div>
        }
      />

      <section aria-label="Report controls" className={`${SECTION} print:hidden`}>
        <div role="group" aria-label="Report type" className="grid grid-cols-2 gap-1 border-b border-slate-200 bg-slate-50/60 p-2 xl:grid-cols-4">
          {REPORTS.map(({ id, name, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={selectedReport === id} onClick={() => setSelectedReport(id)}
              className={`flex min-h-11 items-center gap-2 rounded-lg border px-2 py-2 text-left text-xs font-semibold transition-colors sm:px-3 sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                selectedReport === id ? 'border-indigo-200 bg-indigo-50 text-indigo-950' : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}>
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> {name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
          {isMonthly ? (
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Reporting year
              <select value={year} onChange={event => setYear(Number(event.target.value))} className={CONTROL}>
                {Array.from({ length: 5 }, (_, index) => today.getFullYear() - 2 + index).map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          ) : isWeekly ? (
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Reporting week (Sunday to Saturday)
              <select value={selectedWeek} onChange={event => setSelectedWeek(event.target.value)} className={CONTROL}>
                {Array.from({ length: 12 }, (_, index) => {
                  const start = startOfWeek(subWeeks(today, index), SUNDAY);
                  return <option key={dateValue(start)} value={dateValue(start)}>
                    {format(start, 'd MMM')} – {format(endOfWeek(start, SUNDAY), 'd MMM yyyy')}
                  </option>;
                })}
              </select>
            </label>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
                  Start date
                  <input type="date" value={startDate} onChange={event => setStartDate(event.target.value)}
                    className={CONTROL} aria-invalid={!validPeriod} />
                </label>
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
                  End date
                  <input type="date" value={endDate} onChange={event => setEndDate(event.target.value)}
                    className={CONTROL} aria-invalid={!validPeriod} />
                </label>
              </div>
              <div role="group" aria-label="Date presets" className="flex flex-wrap gap-1.5">
                {PRESETS.map(({ label, getRange }) => {
                  const [start, end] = getRange(today).map(dateValue);
                  const active = startDate === start && endDate === end;
                  return (
                    <button key={label} type="button" aria-pressed={active}
                      onClick={() => { setStartDate(start); setEndDate(end); }}
                      className={`min-h-9 rounded-md px-2.5 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                        active ? 'bg-indigo-100 text-indigo-950' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      <section aria-label={activeReport.name} aria-busy={loading} className={`${SECTION} space-y-5 p-4 sm:p-6 print:border-0 print:p-0`}>
        <header data-report-header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">{activeReport.name}</h2>
            {periodLabel && <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" /> {periodLabel}
            </p>}
          </div>
          {reportData?.generated_at && (
            <p className="text-xs text-slate-500">Generated {format(parseISO(reportData.generated_at), 'd MMM yyyy, HH:mm')}</p>
          )}
        </header>

        {!validPeriod && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
          Enter both dates and make sure the end date is on or after the start date.
        </p>}
        {loading && <p role="status" className="rounded-lg bg-slate-50 p-5 text-sm text-slate-700">Loading report…</p>}
        {currentResult && !reportData && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-4 text-sm text-rose-950">
            <p>Could not load this report.</p>
            <button type="button" className={CONTROL} onClick={() => setRetry(value => value + 1)}>Try again</button>
          </div>
        )}

        {reportData && totals && (
          <>
            <dl className="grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Total income', amount: totals.income, icon: ArrowDownLeftIcon, tint: 'bg-teal-100 text-teal-800' },
                { label: 'Total expenses', amount: totals.expenses, icon: ArrowUpRightIcon, tint: 'bg-rose-100 text-rose-800' },
                { label: 'Net income', amount: totals.net, icon: WalletIcon, tint: 'bg-indigo-100 text-indigo-800' },
              ].map(({ label, amount, icon: Icon, tint }) => (
                <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4 print:break-inside-avoid">
                  <dt className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <span className={`rounded-lg p-1.5 ${tint}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                    {label}
                  </dt>
                  <dd className={`mt-2 break-words text-xl font-semibold tabular-nums tracking-tight sm:text-2xl 2xl:text-3xl ${label === 'Net income' && amount < 0 ? 'text-rose-800' : 'text-slate-950'}`}>
                    {formatCurrency(amount)}
                  </dd>
                </div>
              ))}
            </dl>

            {isWeekly && (
              <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm">
                <h3 className="font-semibold text-slate-900">Weekly highlights</h3>
                <p className="text-slate-700">
                  {(reportData.income?.length ?? 0)} income categories · {(reportData.expenses?.length ?? 0)} expense categories
                </p>
                <p className={`font-semibold ${totals.net < 0 ? 'text-rose-800' : 'text-slate-800'}`}>
                  {totals.net > 0 ? 'Surplus' : totals.net < 0 ? 'Deficit' : 'Balanced'}
                </p>
              </section>
            )}

            {isMonthly ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[440px] text-sm tabular-nums">
                  <caption className="sr-only">Monthly income, expenses and net income for {year}</caption>
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th scope="col" className="p-3 text-left">Month</th>
                      <th scope="col" className="p-3 text-right">Income</th>
                      <th scope="col" className="p-3 text-right">Expenses</th>
                      <th scope="col" className="p-3 text-right">Net income</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(reportData.months ?? []).map(month => (
                      <tr key={month.month} className="hover:bg-slate-50">
                        <th scope="row" className="p-3 text-left font-medium">{month.month_name ?? month.month}</th>
                        <td className="whitespace-nowrap p-3 text-right">{formatCurrency(month.income)}</td>
                        <td className="whitespace-nowrap p-3 text-right">{formatCurrency(month.expenses)}</td>
                        <td className={`whitespace-nowrap p-3 text-right font-semibold ${month.net < 0 ? 'text-rose-800' : ''}`}>{formatCurrency(month.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                    <tr>
                      <th scope="row" className="p-3 text-left">Total</th>
                      <td className="whitespace-nowrap p-3 text-right">{formatCurrency(totals.income)}</td>
                      <td className="whitespace-nowrap p-3 text-right">{formatCurrency(totals.expenses)}</td>
                      <td className="whitespace-nowrap p-3 text-right">{formatCurrency(totals.net)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <CategoryPanel title="Income by category" items={reportData.income ?? []} total={totals.income} />
                <CategoryPanel title="Expenses by category" items={reportData.expenses ?? []} total={totals.expenses} expense />
              </div>
            )}
          </>
        )}
      </section>
      <CouncilReporting embedded providedContext={reportingContext} />
    </div>
  );
}
