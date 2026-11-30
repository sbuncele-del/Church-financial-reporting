import { useEffect, useState, type FormEvent } from 'react';
import { BellAlertIcon } from '@heroicons/react/24/outline';
import api from '../../services/api';
import { FinanceDialog } from '../finance/FinanceWorkspace';
import { countryName } from './countries';
import { currencyLabel, dateLabel, errorMessage, isCentreRole, roleName, type Role } from './model';

type ProgressRow = {
  centre_id: number; centre: string; responsibility: string; church: string; country: string;
  hold: Role | 'missing' | 'complete'; can_nudge: boolean; nudge_pending: boolean; last_action: string | null;
};
type Performance = {
  church: string; country: string; currency: string;
  expected: number; received: number; closed: number; income: string; expenses: string; net: string;
};
type InboxItem = {
  id: number; sender_role: Role; note: string; period_start: string;
  created_at: string; centre: string; responsibility: string; church: string; country: string;
};
type Progress = {
  rows: ProgressRow[]; setup_gaps: { id: number; name: string; country: string }[]; countries: string[]; churches: { id: number; name: string; country: string }[];
  performance: Performance[]; summary: Pick<Performance, 'currency' | 'income' | 'expenses' | 'net'>[]; inbox: InboxItem[];
};
const DIRECT: Partial<Record<Role, Role>> = {
  apostles: 'global', global: 'national', national: 'local', local: 'reconciler', reconciler: 'approver', approver: 'operations',
};
const SURFACE = 'rounded-2xl border border-slate-200 bg-white';
function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
function holdLabel(row: ProgressRow) {
  if (row.hold === 'missing') return 'No report started';
  if (row.hold === 'complete') return 'Direction recorded';
  if (row.hold === 'operations') return row.last_action?.includes('return') ? 'Returned to capturer' : 'Draft with Operations';
  if (row.hold === 'approver') return 'Awaiting approval';
  if (row.hold === 'reconciler') return 'Awaiting bank reconciliation';
  return `With ${roleName(row.hold)}`;
}

export default function DODProgress({ role, revision }: { role: Role; revision: number }) {
  const [month, setMonth] = useState(currentMonth);
  const [country, setCountry] = useState('');
  const [church, setChurch] = useState('');
  const [data, setData] = useState<Progress | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<ProgressRow | null>(null);
  const [saving, setSaving] = useState(false);
  const direct = DIRECT[role];
  const geographic = role === 'national' || role === 'global' || role === 'apostles';
  const showPerformance = !isCentreRole(role);

  useEffect(() => {
    if (!month) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get<Progress>('/dod/progress', { params: { month, country, church }, signal: controller.signal })
      .then(({ data: result }) => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [month, country, church, refresh, revision]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || saving) return;
    const note = new FormData(event.currentTarget).get('note');
    setSaving(true);
    setActionError('');
    try {
      await api.post('/dod/nudges', { centre_id: target.centre_id, month, note });
      setTarget(null);
      setNotice(`Nudge sent to ${direct ? roleName(direct) : 'the next level'}.`);
      setRefresh(value => value + 1);
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  async function acknowledge(id: number) {
    if (saving) return;
    setSaving(true);
    setActionError('');
    setNotice('');
    try {
      await api.post(`/dod/nudges/${id}/acknowledge`, {});
      setNotice('Nudge acknowledged.');
      setRefresh(value => value + 1);
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={SURFACE}>
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-semibold">Reporting progress</h2>
            <p className="mt-1 text-sm text-slate-600">See missing reports, the current hold, and completed handoffs.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="text-xs font-semibold text-slate-700">Month
              <input type="month" className="input mt-1 text-sm" value={month} onChange={event => setMonth(event.target.value || currentMonth())} />
            </label>
            {geographic && <>
              <label className="text-xs font-semibold text-slate-700">Country
                <select className="input mt-1 text-sm" aria-label="Country" value={country} onChange={event => { setCountry(event.target.value); setChurch(''); }}>
                  <option value="">{role === 'national' ? 'All assigned countries' : 'All countries'}</option>
                  {data?.countries.map(code => <option key={code} value={code}>{countryName(code)}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Local church
                <select className="input mt-1 text-sm" aria-label="Local church" value={church} onChange={event => setChurch(event.target.value)}>
                  <option value="">All local churches</option>
                  {data?.churches.map(item => <option key={item.id} value={item.id}>{item.name}{country ? '' : ` · ${countryName(item.country)}`}</option>)}
                </select>
              </label>
            </>}
          </div>
        </div>
        {error ? <p role="alert" className="p-4 text-sm text-rose-900">{error} <button type="button" className="btn-secondary ml-2" onClick={() => setRefresh(value => value + 1)}>Retry</button></p>
          : loading || !data ? <p role="status" className="p-4 text-sm text-slate-600">Loading reporting progress…</p>
            : <>
              <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-100 px-4 py-3 text-sm text-slate-600 sm:px-5">
                <span><strong className="text-slate-950">{data.rows.length}</strong> expected</span>
                <span><strong className="text-slate-950">{data.rows.filter(row => row.hold === 'missing').length}</strong> missing</span>
                <span><strong className="text-slate-950">{data.rows.filter(row => row.hold === 'approver').length}</strong> awaiting approval</span>
                <span><strong className="text-slate-950">{data.rows.filter(row => row.hold === 'reconciler').length}</strong> awaiting reconciliation</span>
                <span><strong className="text-slate-950">{data.rows.filter(row => row.hold === 'complete').length}</strong> closed</span>
              </div>
              {data.setup_gaps.length > 0 && <div className="border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:px-5">
                <p className="font-semibold">Reporting setup needed</p>
                <p className="mt-1">{data.setup_gaps.map(item => `${item.name} (${countryName(item.country)})`).join(', ')} {data.setup_gaps.length === 1 ? 'has' : 'have'} no centre reporting responsibilities yet.</p>
              </div>}
              {!data.rows.length && <p className="p-4 text-sm text-slate-600">No reporting responsibilities are configured for this selection.</p>}
              <ul className="divide-y divide-slate-100">
                {data.rows.map(row => <li key={row.centre_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{row.centre} · {row.responsibility}</p>
                    <p className="text-xs text-slate-600">{row.church} · {countryName(row.country)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium ${row.hold === 'missing' ? 'bg-amber-100 text-amber-950' : 'bg-slate-100 text-slate-700'}`}>{holdLabel(row)}</span>
                    {row.can_nudge && row.nudge_pending && <span className="text-xs font-medium text-slate-600">Nudge awaiting acknowledgment</span>}
                    {row.can_nudge && !row.nudge_pending && direct && <button type="button" className="btn-secondary px-2 py-1 text-xs"
                      onClick={() => { setActionError(''); setNotice(''); setTarget(row); }}><span className="sr-only">{row.centre} </span>Nudge {roleName(direct)}</button>}
                  </div>
                </li>)}
              </ul>
            </>}
      </section>

      {data && data.inbox.length > 0 && <section className={`${SURFACE} p-4 sm:p-5`}>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><BellAlertIcon className="h-5 w-5 text-amber-700" aria-hidden="true" /> Follow-up inbox</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {data.inbox.map(item => <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{roleName(item.sender_role)} · {item.church} · {item.centre}</p>
              <p className="mt-1 text-xs text-slate-600">{item.responsibility} · {item.period_start.slice(0, 7)} · {dateLabel(item.created_at)}</p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{item.note}</p>
            </div>
            <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={saving} onClick={() => void acknowledge(item.id)}>Acknowledge</button>
          </li>)}
        </ul>
      </section>}
      {notice && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{notice}</p>}
      {!target && actionError && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{actionError}</p>}

      {showPerformance && !loading && !error && data && data.performance.length > 0 && <section className={SURFACE}>
        <div className="border-b border-slate-200 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Local church performance</h2>
          <p className="mt-1 text-sm text-slate-600">Reconciled report totals by local church and currency for the selected month.</p>
        </div>
        {data.summary.length > 0 && <dl className="grid gap-3 border-b border-slate-200 px-4 py-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-3">
          {data.summary.map(item => <div key={item.currency} className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-600">{item.currency} · {church ? 'Local church' : country ? 'Country' : role === 'national' ? 'Assigned countries' : 'All in scope'}</dt>
            <dd className="mt-1 text-base font-semibold text-slate-950">Net {currencyLabel(item.net, item.currency)}</dd>
            <dd className="mt-1 text-xs text-slate-600">Income {currencyLabel(item.income, item.currency)} · Expenses {currencyLabel(item.expenses, item.currency)}</dd>
          </div>)}
        </dl>}
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead><tr>{['Local church', 'Country', 'Reconciled', 'Closed', 'Income', 'Expenses', 'Net'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.performance.map((item, index) => <tr key={`${item.church}-${item.country}-${item.currency}-${index}`}>
                <th scope="row" className="whitespace-nowrap px-6 py-4 text-left text-sm font-semibold text-slate-950">{item.church}</th>
                <td>{countryName(item.country)}</td><td>{item.received} of {item.expected}</td><td>{item.closed} of {item.expected}</td>
                <td>{item.received ? currencyLabel(item.income, item.currency) : '—'}</td>
                <td>{item.received ? currencyLabel(item.expenses, item.currency) : '—'}</td>
                <td>{item.received ? currencyLabel(item.net, item.currency) : '—'}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </section>}

      <FinanceDialog open={target !== null} onClose={() => { if (!saving) setTarget(null); }} title={`Nudge ${direct ? roleName(direct) : 'next level'}`}>
        <form onSubmit={send} className="grid gap-3 p-5">
          <p className="text-sm text-slate-700">{target?.church} · {target?.centre} · {month}</p>
          {actionError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{actionError}</p>}
          <label className="text-sm font-semibold">Follow-up note
            <textarea name="note" rows={4} required maxLength={2000} className="input mt-1" />
          </label>
          <button className="btn-primary justify-self-end" type="submit" disabled={saving}>Send nudge</button>
        </form>
      </FinanceDialog>
    </div>
  );
}
