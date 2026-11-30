import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRightIcon, ClipboardDocumentListIcon, PlusIcon } from '@heroicons/react/24/outline';
import api from '../../services/api';
import { FinanceDialog } from '../finance/FinanceWorkspace';
import DODSetup from './Setup';
import { LEVELS, dateLabel, errorMessage, type Action, type Context, type Report, type ReportInput, type ReportRow } from './model';

const SURFACE = 'rounded-2xl border border-slate-200 bg-white';
const ACTIONS: Record<Action, string> = {
  edit: 'Edit report', submit: 'Submit to Local Council', forward: 'Forward report',
  return: 'Return for revision', direction: 'Record direction',
};
const EVENT_LABELS: Record<string, string> = {
  draft: 'Draft created', edit: 'Report edited', submit: 'Submitted', forward: 'Forwarded',
  return: 'Returned for revision', direction: 'Direction recorded',
};

function reportStatus(report: ReportRow) {
  if (report.closed) return 'Direction recorded';
  if (report.last_action === 'return') return `Returned to ${LEVELS[report.stage].name}`;
  return report.stage === 0 ? 'Draft' : `With ${LEVELS[report.stage].name}`;
}

type PageResult = { items: ReportRow[]; has_more: boolean };
type Panel = 'new' | 'edit' | 'detail' | Exclude<Action, 'edit'>;
const period = (report: ReportRow) => `${dateLabel(report.period_start)} – ${dateLabel(report.period_end)}`;

export default function DODWorkspace() {
  const [context, setContext] = useState<Context | null>(null);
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
  const level = LEVELS.find(item => item.id === assignment?.role);

  useEffect(() => {
    const controller = new AbortController();
    api.get<Context>('/dod/context', { signal: controller.signal }).then(
      ({ data }) => setContext(data),
      error => { if (!controller.signal.aborted) setContextError(errorMessage(error)); },
    );
    return () => controller.abort();
  }, [contextRetry]);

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
          period_start: String(values.get('period_start')), period_end: String(values.get('period_end')),
        };
        if (panel === 'new') await api.post('/dod/reports', fields);
        else await api.put(`/dod/reports/${report?.id}`, { ...fields, version: report?.version });
        setNotice('Draft saved.');
      } else if (report) {
        await api.post(`/dod/reports/${report.id}/action`, {
          version: report.version, action: panel, note: values.get('note'),
        });
        setNotice(panel === 'direction' ? 'Direction recorded and report closed.'
          : panel === 'return' ? 'Report returned for revision.' : 'Report sent to the next reporting level.');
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

  const isForm = panel !== null && panel !== 'detail';
  const isDraftForm = panel === 'new' || panel === 'edit';
  const heading = context?.can_configure ? 'DOD administration' : level?.name ?? 'DOD reporting';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-[#111e36] via-[#172b49] to-[#214d63] p-5 text-white sm:p-7">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-sm text-sky-100">
            <span className="h-px w-5 bg-amber-300" aria-hidden="true" /> {assignment?.name ?? 'Church Excellence'}
          </p>
          <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1>
          {level && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200">{level.description}</p>}
        </div>
        {assignment?.role === 'operations' && <button type="button" onClick={() => { setReport(null); choose('new'); }}
          className="btn inline-flex items-center gap-2 bg-white text-slate-950 hover:bg-sky-50 focus:ring-amber-300">
          <PlusIcon className="h-5 w-5" aria-hidden="true" /> New report
        </button>}
      </header>

      {contextError && <div role="alert" className={`${SURFACE} p-5 text-sm`}>
        {contextError} <button type="button" className="btn-secondary ml-2" onClick={() => { setContextError(''); setContextRetry(value => value + 1); }}>Retry</button>
      </div>}
      {!context && !contextError && <p role="status" className={`${SURFACE} p-5 text-sm`}>Loading DOD access…</p>}
      {context?.can_configure && <DODSetup />}
      {context && !context.can_configure && !assignment && (
        <section className={`${SURFACE} p-5`}>
          <h2 className="font-semibold">DOD access has not been assigned</h2>
          <p className="mt-1 text-sm text-slate-600">Your platform administrator can assign a reporting role and council.</p>
        </section>
      )}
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
                    <span className="mt-1 block break-words text-xs text-slate-600">{item.origin} · {period(item)}</span>
                    <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs font-medium ${item.actions.length ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
                      {reportStatus(item)}{item.actions.length && item.stage > 0 ? ' · Action needed' : ''}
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
        title={panel === 'new' ? 'New report' : panel === 'detail' || !panel ? 'DOD report' : ACTIONS[panel]}>
        <div className="space-y-4 p-5 sm:p-6">
          {detailError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{detailError}</p>}
          {panel === 'detail' && (report ? (
            <>
              <div>
                <h2 className="break-words text-xl font-semibold">{report.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{report.origin} · {period(report)}</p>
                <p className="mt-1 text-sm font-medium text-slate-700">{reportStatus(report)}</p>
              </div>
              <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">{report.body}</p>
              {report.actions.length > 0 && <div className="flex flex-wrap gap-2">
                {report.actions.map(action => <button type="button" key={action}
                  className={action === 'return' ? 'btn-secondary' : 'btn-primary'} onClick={() => choose(action)}>{ACTIONS[action]}</button>)}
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
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 space-y-1 text-sm font-medium">Period start
                  <input name="period_start" type="date" className="input" required defaultValue={report?.period_start} />
                </label>
                <label className="min-w-0 space-y-1 text-sm font-medium">Period end
                  <input name="period_end" type="date" className="input" required defaultValue={report?.period_end} />
                </label>
              </div>
              <label className="space-y-1 text-sm font-medium">Report summary
                <textarea name="body" className="input" rows={6} required maxLength={20000} defaultValue={report?.body} />
              </label>
            </> : panel === 'submit'
              ? <p className="text-sm text-slate-700">Send this draft to your Local Church Council for review.</p>
              : <label className="space-y-1 text-sm font-medium">
                {panel === 'return' ? 'What needs to change?' : panel === 'direction' ? 'Direction for the church' : 'Council summary or recommendation'}
                <textarea name="note" className="input" rows={5} required maxLength={4000} />
              </label>}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => { if (report) choose('detail'); else setPanel(null); }}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Saving…' : isDraftForm ? 'Save draft' : ACTIONS[panel]}
              </button>
            </div>
          </form>}
        </div>
      </FinanceDialog>
    </div>
  );
}
