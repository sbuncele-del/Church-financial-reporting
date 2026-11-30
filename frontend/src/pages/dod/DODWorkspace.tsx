import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRightIcon, ClipboardDocumentListIcon, PlusIcon } from '@heroicons/react/24/outline';
import api from '../../services/api';
import { FinanceDialog } from '../finance/FinanceWorkspace';
import DODProgress from './Progress';
import { LEVELS, ROLE_OPTIONS, currencyLabel, dateLabel, errorMessage, type Action, type Context, type Report, type ReportInput, type ReportRow } from './model';

const SURFACE = 'rounded-2xl border border-slate-200 bg-white';
const ACTIONS: Record<Action, string> = {
  edit: 'Edit report', send_review: 'Send for approval', approve_amounts: 'Approve amounts', reconcile: 'Reconcile and release', review_return: 'Return to capturer', bank_return: 'Return to approver', forward: 'Forward report',
  return: 'Return for revision', direction: 'Record direction',
};
const EVENT_LABELS: Record<string, string> = {
  draft: 'Draft created', edit: 'Report edited', capture_entry: 'Transactions captured', send_review: 'Sent for approval', approve_amounts: 'Amounts approved', reconcile: 'Reconciled and released', review_return: 'Returned to capturer', bank_return: 'Returned to approver', submit: 'Submitted', forward: 'Forwarded',
  return: 'Returned for revision', direction: 'Direction recorded',
};

function reportStatus(report: ReportRow) {
  if (report.closed) return 'Direction recorded';
  if (report.last_action === 'send_review' || report.last_action === 'bank_return') return 'Awaiting approval';
  if (report.last_action === 'approve_amounts') return 'Awaiting bank reconciliation';
  if (report.last_action === 'review_return') return 'Returned to capturer';
  if (report.last_action === 'return') return `Returned to ${LEVELS[report.stage].name}`;
  return report.stage === 0 ? 'Draft' : `With ${LEVELS[report.stage].name}`;
}

type PageResult = { items: ReportRow[]; has_more: boolean };
type Panel = 'new' | 'edit' | 'detail' | Exclude<Action, 'edit'>;
const isReturn = (action: Panel | null) => action === 'return' || action === 'review_return' || action === 'bank_return';
const period = (report: ReportRow) => `${dateLabel(report.period_start)} – ${dateLabel(report.period_end)}`;

export default function CouncilReporting({ embedded = false, providedContext }: { embedded?: boolean; providedContext?: Context | null }) {
  const [loadedContext, setContext] = useState<Context | null>(null);
  const context = providedContext ?? loadedContext;
  const [contextError, setContextError] = useState('');
  const [contextRetry, setContextRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResult | null>(null);
  const [listError, setListError] = useState('');
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [detailError, setDetailError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const assignment = context?.assignment;
  const level = ROLE_OPTIONS.find(item => item.id === assignment?.role);

  useEffect(() => {
    if (providedContext) return;
    const controller = new AbortController();
    api.get<Context>('/dod/context', { signal: controller.signal }).then(
      ({ data }) => setContext(data),
      error => { if (!controller.signal.aborted) setContextError(errorMessage(error)); },
    );
    return () => controller.abort();
  }, [contextRetry, providedContext]);

  useEffect(() => {
    if (!assignment) return;
    const controller = new AbortController();
    setResult(null);
    setListError('');
    api.get<PageResult>('/dod/reports', { params: { page }, signal: controller.signal }).then(
      ({ data }) => setResult(data),
      error => { if (!controller.signal.aborted) setListError(errorMessage(error)); },
    );
    return () => controller.abort();
  }, [assignment, page, revision]);

  async function open(id: number) {
    setReport(null);
    setDetailError('');
    setPanel('detail');
    setBusy(true);
    try {
      const { data } = await api.get<Report>(`/dod/reports/${id}`);
      setReport(data);
    } catch (error) {
      setDetailError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setDetailError('');
    try {
      if (panel === 'new' || panel === 'edit') {
        const fields: ReportInput = {
          title: String(values.get('title')), body: String(values.get('body')),
          month: panel === 'edit' ? report!.period_start.slice(0, 7) : String(values.get('month')),
        };
        if (panel === 'new') await api.post('/dod/reports', fields);
        else await api.put(`/dod/reports/${report?.id}`, { ...fields, version: report?.version });
        setNotice('Report details saved.');
      } else if (report) {
        await api.post(`/dod/reports/${report.id}/action`, {
          version: report.version, action: panel, note: values.get('note'),
          ...(panel === 'reconcile' ? { bank_reference: values.get('bank_reference'), bank_movement: values.get('bank_movement'), reconciling_items: values.get('reconciling_items') } : {}),
        });
        setNotice(panel === 'direction' ? 'Direction recorded and report closed.'
          : isReturn(panel) ? 'Report returned for revision.' : 'Report sent to the next reporting step.');
      }
      setPanel(null);
      setReport(null);
      setRevision(value => value + 1);
    } catch (error) {
      setDetailError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function choose(action: Panel) {
    setDetailError('');
    setPanel(action);
  }

  const labelFor = (action: Action) => action === 'forward' && assignment?.role === 'local' ? 'Approve and forward' : ACTIONS[action];
  const isForm = panel !== null && panel !== 'detail';
  const isDraftForm = panel === 'new' || panel === 'edit';
  if (embedded && !assignment && !contextError) return null;
  const Heading = embedded ? 'h2' : 'h1';

  return (
    <section className="mx-auto max-w-[1480px] space-y-4 print:hidden" aria-label="Council reporting">
      <div className={`${SURFACE} flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5`}>
        <div className="min-w-0">
          <Heading className="text-xl font-semibold tracking-tight text-slate-950">Council reporting</Heading>
          {level && <p className="mt-1 break-words text-sm text-slate-600">
            {assignment?.centre ? `${assignment.centre} · ${assignment.responsibility}` : assignment?.name} · {level.name}
          </p>}
          {level && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">{level.description}</p>}
        </div>
        {assignment?.role === 'operations' && <button type="button" onClick={() => { setReport(null); choose('new'); }}
          className="btn-primary inline-flex items-center gap-2">
          <PlusIcon className="h-5 w-5" aria-hidden="true" /> Prepare monthly report
        </button>}
      </div>

      {contextError && <div role="alert" className={`${SURFACE} p-5 text-sm`}>
        {contextError} <button type="button" className="btn-secondary ml-2" onClick={() => { setContextError(''); setContextRetry(value => value + 1); }}>Retry</button>
      </div>}
      {!context && !contextError && <p role="status" className={`${SURFACE} p-5 text-sm`}>Loading reporting access…</p>}
      {context && !assignment && <p className={`${SURFACE} p-5 text-sm text-slate-600`}>
        Your platform administrator can assign you a council reporting role.
      </p>}
      {assignment && <DODProgress role={assignment.role} revision={revision} />}
      {level && <section className={SURFACE}>
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-4 sm:px-5">
          <ClipboardDocumentListIcon className="h-5 w-5 text-slate-600" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{level.queue}</h2>
        </div>
        {listError ? <div role="alert" className="p-5 text-sm">
          {listError} <button type="button" className="btn-secondary ml-2" onClick={() => setRevision(value => value + 1)}>Retry</button>
        </div> : !result ? <p role="status" className="p-5 text-sm text-slate-600">Loading reports…</p>
          : result.items.length === 0 ? <p className="p-5 text-sm text-slate-600">No reports are available on this page.</p>
            : <ul className="divide-y divide-slate-100">
              {result.items.map(item => <li key={item.id}>
                <button type="button" onClick={() => void open(item.id)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 sm:px-5">
                  <span className="min-w-0">
                    <span className="block break-words font-semibold text-slate-950">{item.title}</span>
                    <span className="mt-1 block break-words text-xs text-slate-600">{item.origin} · {item.centre} · {item.responsibility} · {period(item)}</span>
                    <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs font-medium ${item.actions.length ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
                      {reportStatus(item)}{item.actions.length > 0 && assignment?.role !== 'operations' ? ' · Action needed' : ''}
                    </span>
                  </span>
                  <ArrowRightIcon className="h-5 w-5 text-slate-500" aria-hidden="true" />
                </button>
              </li>)}
            </ul>}
        {result && (page > 1 || result.has_more) && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 text-sm">
          <button type="button" className="btn-secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" className="btn-secondary" disabled={!result.has_more} onClick={() => setPage(value => value + 1)}>Next</button>
        </div>}
      </section>}
      {notice && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{notice}</p>}

      <FinanceDialog open={panel !== null} onClose={() => { if (!busy) setPanel(null); }}
        title={panel === 'new' ? 'Prepare monthly report' : panel === 'detail' || !panel ? 'Council report' : labelFor(panel)}>
        <div className="space-y-4 p-5 sm:p-6">
          {detailError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{detailError}</p>}
          {panel === 'detail' && (report ? (
            <>
              <div>
                <h2 className="break-words text-xl font-semibold">{report.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{report.origin} · {report.centre} · {report.responsibility} · {period(report)}</p>
                <p className="mt-1 text-sm font-medium text-slate-700">{reportStatus(report)}</p>
              </div>
              <p className="text-sm text-slate-700">Income {currencyLabel(report.income, report.currency)} · Expenses {currencyLabel(report.expenses, report.currency)}</p>
              {report.ledger_backed && <p className="text-xs text-slate-600">Totals calculated from the centre’s Income and Expenses.</p>}
              {report.entries && <section className="rounded-lg border border-slate-200 p-3">
                <h3 className="font-semibold">Transactions in this report</h3>
                {!report.entries.length && <p className="mt-1 text-sm text-slate-600">No entries were recorded for this month.</p>}
                <ul className="mt-1 divide-y divide-slate-100 text-sm">
                  {report.entries.map(entry => <li key={`${entry.kind}-${entry.id}`} className="flex flex-wrap items-start justify-between gap-2 py-2">
                    <div className="min-w-0"><p className="break-words font-medium">{entry.kind} · {entry.category ?? 'Uncategorised'}</p>
                      <p className="text-xs text-slate-600">{dateLabel(entry.date)} · Entry #{entry.id}</p>
                      {entry.description && <p className="break-words text-xs text-slate-600">{entry.description}</p>}
                    </div>
                    <span className="tabular-nums">{currencyLabel(entry.amount, report.currency)}</span>
                  </li>)}
                </ul>
              </section>}
              {report.bank_reference && <div className="rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                <p className="font-semibold">Bank reconciliation</p>
                <p className="break-words">Statement reference {report.bank_reference}</p>
                <p>Bank movement {currencyLabel(report.bank_movement!, report.currency)} · Signed reconciling items {currencyLabel(report.reconciling_items!, report.currency)}</p>
              </div>}
              <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">{report.body}</p>
              {report.actions.length > 0 && <div className="flex flex-wrap gap-2">
                {report.actions.map(action => <button type="button" key={action}
                  className={isReturn(action) ? 'btn-secondary' : 'btn-primary'} onClick={() => choose(action)}>{labelFor(action)}</button>)}
              </div>}
              <section>
                <h3 className="font-semibold">Report history</h3>
                <ol className="mt-2 divide-y divide-slate-100">
                  {report.history.map(event => <li key={event.id} className="py-2 text-sm">
                    <p className="font-medium">{EVENT_LABELS[event.action]} · {event.actor_name}</p>
                    <p className="text-xs text-slate-600">{dateLabel(event.created_at)} · {LEVELS[event.from_stage].name}
                      {event.from_stage !== event.to_stage && ` → ${LEVELS[event.to_stage].name}`}</p>
                    {event.note && <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{event.note}</p>}
                  </li>)}
                </ol>
              </section>
            </>
          ) : busy && <p role="status" className="text-sm text-slate-600">Loading report…</p>)}

          {isForm && <form key={panel} onSubmit={save} className="grid gap-3">
            {isDraftForm ? <>
              <label className="space-y-1 text-sm font-medium">Report title
                <input name="title" className="input" required maxLength={150} defaultValue={report?.title} />
              </label>
              {panel === 'new' && <label className="space-y-1 text-sm font-medium">Reporting month
                <input name="month" type="month" className="input" required />
              </label>}
              <p className="text-sm text-slate-600">Financial totals come from the Income and Expenses recorded for this centre and month.</p>
              <label className="space-y-1 text-sm font-medium">Report summary
                <textarea name="body" className="input" rows={6} required maxLength={20000} defaultValue={report?.body} />
              </label>
            </> : panel === 'send_review'
              ? <p className="text-sm text-slate-700">Send these figures to the centre approver. After approval, a separate reconciler checks them against the bank statement before release to the Local Church Council.</p>
              : <>
                {panel === 'approve_amounts' && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  Confirm that the captured totals agree with the supporting records. Income {currencyLabel(report!.income, report!.currency)} · Expenses {currencyLabel(report!.expenses, report!.currency)}.
                </p>}
                {panel === 'reconcile' && <>
                  <p className="text-sm text-slate-700">Use the bank statement for the full reporting period. Bank movement plus signed reconciling items must equal approved income less expenses.</p>
                  <label className="space-y-1 text-sm font-medium">Bank statement reference
                    <input name="bank_reference" className="input" required maxLength={160} />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-sm font-medium">Bank net movement
                      <input name="bank_movement" type="number" step="0.0001" className="input" required />
                    </label>
                    <label className="space-y-1 text-sm font-medium">Signed reconciling items
                      <input name="reconciling_items" type="number" step="0.0001" className="input" required defaultValue="0" />
                    </label>
                  </div>
                </>}
                <label className="space-y-1 text-sm font-medium">
                  {isReturn(panel) ? 'What needs to change?' : panel === 'direction'
                    ? 'Direction for the church' : panel === 'reconcile' ? 'Reconciliation note' : panel === 'approve_amounts' ? 'Approval note' : 'Council summary or recommendation'}
                  <textarea name="note" className="input" rows={4} required maxLength={4000} />
                </label>
              </>}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => { if (report) choose('detail'); else setPanel(null); }}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Saving…' : isDraftForm ? 'Save draft' : labelFor(panel)}
              </button>
            </div>
          </form>}
        </div>
      </FinanceDialog>
    </section>
  );
}
