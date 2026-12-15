import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { format, parseISO, startOfMonth, endOfMonth } from 'date-fns';
import toast from 'react-hot-toast';
import {
  PlusIcon, CheckCircleIcon, XCircleIcon, ClockIcon,
  BanknotesIcon, DocumentCheckIcon, ArrowPathIcon,
} from '@heroicons/react/24/outline';
import { financeService } from '../../services/financeService';
import { useAuthStore } from '../../stores/authStore';
import { surfaceClass, workspaceClass, heroActionClass } from './FinanceWorkspace';
import type { Income, BankEntry, Reconciliation } from '../../types';

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending_review: { label: 'Pending Review', color: 'bg-amber-100 text-amber-800' },
  confirmed:      { label: 'Confirmed',       color: 'bg-green-100 text-green-800' },
  disputed:       { label: 'Disputed',         color: 'bg-red-100 text-red-800'   },
};

const RECON_STATUS: Record<string, { label: string; color: string }> = {
  draft:          { label: 'Draft',            color: 'bg-gray-100 text-gray-700'   },
  branch_signed:  { label: 'Branch Signed',    color: 'bg-blue-100 text-blue-800'   },
  national_signed:{ label: 'National Signed',  color: 'bg-indigo-100 text-indigo-800'},
  global_signed:  { label: 'Global Signed',    color: 'bg-violet-100 text-violet-800'},
  apostle_signed: { label: 'Apostle Signed',   color: 'bg-green-100 text-green-800' },
};

type Tab = 'review' | 'bank' | 'recons';

export default function ReconciliationPage() {
  const user = useAuthStore(s => s.user);
  const [tab, setTab] = useState<Tab>('review');

  // --- Review queue ---
  const [pending, setPending] = useState<Income[]>([]);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  // --- Bank entries ---
  const [bankEntries, setBankEntries] = useState<BankEntry[]>([]);
  const [showBankForm, setShowBankForm] = useState(false);
  const { register: regBank, handleSubmit: handleBank, reset: resetBank, formState: { isSubmitting: bankSub } } = useForm<{
    date: string; amount: string; description: string; reference: string;
  }>();

  // --- Reconciliations ---
  const [recons, setRecons] = useState<Reconciliation[]>([]);
  const [selectedRecon, setSelectedRecon] = useState<Reconciliation | null>(null);
  const [showReconForm, setShowReconForm] = useState(false);
  const [signing, setSigning] = useState(false);
  const { register: regRecon, handleSubmit: handleRecon, reset: resetRecon, formState: { isSubmitting: reconSub } } = useForm<{
    period_start: string; period_end: string; notes: string;
  }>({
    defaultValues: {
      period_start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
      period_end:   format(endOfMonth(new Date()),   'yyyy-MM-dd'),
    },
  });

  const canSignOff = user?.role && ['council_admin', 'national_admin', 'global_admin', 'apostle', 'admin'].includes(user.role);
  const isOpsFinance = user?.role && ['ops_finance', 'finance', 'admin', 'council_admin'].includes(user.role);

  useEffect(() => { load(); }, [tab]);

  async function load() {
    try {
      if (tab === 'review') {
        const q = await financeService.getPendingReview();
        setPending(q);
      } else if (tab === 'bank') {
        const b = await financeService.getBankEntries();
        setBankEntries(b);
      } else {
        const r = await financeService.getReconciliations();
        setRecons(r);
      }
    } catch (e) {
      console.error(e);
    }
  }

  async function doReview(id: number, action: 'confirm' | 'dispute') {
    try {
      await financeService.reviewIncome(id, action, reviewNote);
      toast.success(action === 'confirm' ? 'Entry confirmed' : 'Entry disputed');
      setReviewing(null);
      setReviewNote('');
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Review failed');
    }
  }

  async function submitBankEntry(vals: { date: string; amount: string; description: string; reference: string }) {
    try {
      await financeService.createBankEntry({
        date: vals.date,
        amount: parseFloat(vals.amount),
        description: vals.description,
        reference: vals.reference,
        entry_type: 'deposit',
      });
      toast.success('Bank entry added');
      resetBank();
      setShowBankForm(false);
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to add bank entry');
    }
  }

  async function submitRecon(vals: { period_start: string; period_end: string; notes: string }) {
    try {
      const r = await financeService.createReconciliation({
        period_start: vals.period_start,
        period_end:   vals.period_end,
        notes:        vals.notes,
      });
      toast.success('Reconciliation created');
      resetRecon();
      setShowReconForm(false);
      setRecons(prev => [r, ...prev]);
      setSelectedRecon(r);
      setTab('recons');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to create reconciliation');
    }
  }

  async function signRecon(recon: Reconciliation) {
    setSigning(true);
    try {
      await financeService.signReconciliation(recon.id);
      toast.success('Signed off successfully');
      const updated = await financeService.getReconciliation(recon.id);
      setSelectedRecon(updated);
      setRecons(prev => prev.map(r => r.id === updated.id ? updated : r));
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Sign-off failed');
    } finally {
      setSigning(false);
    }
  }

  async function openRecon(r: Reconciliation) {
    try {
      const full = await financeService.getReconciliation(r.id);
      setSelectedRecon(full);
    } catch {
      setSelectedRecon(r);
    }
  }

  const fmt = (n: number) => `R ${Number(n).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}`;

  return (
    <div className={workspaceClass}>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Reconciliation Workflow</h1>
          <p className="text-sm text-gray-500 mt-0.5">Dual-control capture · Bank recon · Accountability chain</p>
        </div>
        {tab === 'bank' && isOpsFinance && (
          <button onClick={() => setShowBankForm(true)} className={heroActionClass}>
            <PlusIcon className="w-4 h-4 mr-1" /> Add Bank Entry
          </button>
        )}
        {tab === 'recons' && isOpsFinance && (
          <button onClick={() => setShowReconForm(true)} className={heroActionClass}>
            <ArrowPathIcon className="w-4 h-4 mr-1" /> New Reconciliation
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {(['review', 'bank', 'recons'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => { setTab(t); setSelectedRecon(null); }}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === t ? 'border-teal-600 text-teal-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t === 'review' ? `Review Queue${pending.length && tab !== 'review' ? ` (${pending.length})` : ''}` : t === 'bank' ? 'Bank Entries' : 'Reconciliations'}
          </button>
        ))}
      </div>

      {/* ── REVIEW QUEUE TAB ── */}
      {tab === 'review' && (
        <div className={surfaceClass}>
          <div className="p-4 border-b border-gray-100">
            <h2 className="font-medium text-gray-800 flex items-center gap-2">
              <ClockIcon className="w-4 h-4 text-amber-500" />
              Pending Review ({pending.length})
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">These entries were captured and need a second person to confirm before they can be reconciled.</p>
          </div>
          {pending.length === 0 ? (
            <div className="p-8 text-center text-gray-400">
              <CheckCircleIcon className="w-10 h-10 mx-auto mb-2 text-green-400" />
              <p className="text-sm">All entries have been reviewed.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {pending.map(entry => (
                <div key={entry.id} className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900">{fmt(entry.amount)}</span>
                        <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{entry.category_name || '—'}</span>
                        <span className="text-xs text-gray-400">{entry.date}</span>
                        {entry.payment_method && (
                          <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">{entry.payment_method}</span>
                        )}
                      </div>
                      {entry.description && <p className="text-sm text-gray-600 mt-1">{entry.description}</p>}
                      <p className="text-xs text-gray-400 mt-1">Captured by {entry.captured_by_name || 'unknown'}</p>
                      {entry.reference_number && <p className="text-xs text-gray-400">Ref: {entry.reference_number}</p>}
                    </div>

                    {user?.id !== entry.captured_by ? (
                      reviewing === entry.id ? (
                        <div className="flex flex-col gap-2 w-56">
                          <input
                            value={reviewNote}
                            onChange={e => setReviewNote(e.target.value)}
                            placeholder="Note (optional)"
                            className="text-xs border border-gray-200 rounded px-2 py-1"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => doReview(entry.id, 'confirm')}
                              className="flex-1 text-xs bg-green-600 text-white px-2 py-1.5 rounded hover:bg-green-700 flex items-center justify-center gap-1"
                            >
                              <CheckCircleIcon className="w-3.5 h-3.5" /> Confirm
                            </button>
                            <button
                              onClick={() => doReview(entry.id, 'dispute')}
                              className="flex-1 text-xs bg-red-600 text-white px-2 py-1.5 rounded hover:bg-red-700 flex items-center justify-center gap-1"
                            >
                              <XCircleIcon className="w-3.5 h-3.5" /> Dispute
                            </button>
                          </div>
                          <button onClick={() => setReviewing(null)} className="text-xs text-gray-400 hover:text-gray-600 text-center">Cancel</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setReviewing(entry.id)}
                          className="text-xs bg-teal-600 text-white px-3 py-1.5 rounded hover:bg-teal-700 whitespace-nowrap"
                        >
                          Review
                        </button>
                      )
                    ) : (
                      <span className="text-xs text-gray-400 italic whitespace-nowrap">Awaiting 2nd reviewer</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── BANK ENTRIES TAB ── */}
      {tab === 'bank' && (
        <div className={surfaceClass}>
          <div className="p-4 border-b border-gray-100">
            <h2 className="font-medium text-gray-800 flex items-center gap-2">
              <BanknotesIcon className="w-4 h-4 text-teal-600" />
              Bank Statement Entries ({bankEntries.length})
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">Enter deposits from your bank statement. These will be matched against confirmed income entries during reconciliation.</p>
          </div>

          {showBankForm && (
            <form onSubmit={handleBank(submitBankEntry)} className="p-4 border-b border-teal-100 bg-teal-50/40 grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Date *</label>
                <input type="date" {...regBank('date', { required: true })} className="w-full border border-gray-200 rounded px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Amount (ZAR) *</label>
                <input type="number" step="0.01" min="0.01" {...regBank('amount', { required: true })} placeholder="0.00" className="w-full border border-gray-200 rounded px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
                <input type="text" {...regBank('description')} placeholder="e.g. Sunday offering deposit" className="w-full border border-gray-200 rounded px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Bank Reference</label>
                <input type="text" {...regBank('reference')} placeholder="e.g. FNB-20261215" className="w-full border border-gray-200 rounded px-2 py-1.5" />
              </div>
              <div className="col-span-2 flex gap-2">
                <button type="submit" disabled={bankSub} className="bg-teal-600 text-white text-xs px-4 py-1.5 rounded hover:bg-teal-700 disabled:opacity-50">
                  {bankSub ? 'Saving…' : 'Save Entry'}
                </button>
                <button type="button" onClick={() => { setShowBankForm(false); resetBank(); }} className="text-xs text-gray-500 px-3 py-1.5 hover:text-gray-700">Cancel</button>
              </div>
            </form>
          )}

          {bankEntries.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-sm">No bank entries yet. Add deposits from your bank statement above.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Date', 'Description', 'Reference', 'Amount'].map(h => (
                    <th key={h} className="text-left text-xs font-medium text-gray-500 px-4 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {bankEntries.map(be => (
                  <tr key={be.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-2 text-gray-700">{be.date}</td>
                    <td className="px-4 py-2 text-gray-600">{be.description || '—'}</td>
                    <td className="px-4 py-2 text-gray-400 text-xs">{be.reference || '—'}</td>
                    <td className="px-4 py-2 font-medium text-gray-900">{fmt(be.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 border-t border-gray-100">
                <tr>
                  <td colSpan={3} className="px-4 py-2 text-xs font-medium text-gray-600 text-right">Total deposits this month</td>
                  <td className="px-4 py-2 font-semibold text-gray-900">{fmt(bankEntries.reduce((s, b) => s + Number(b.amount), 0))}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}

      {/* ── RECONCILIATIONS TAB ── */}
      {tab === 'recons' && (
        <div className="flex gap-4">
          {/* List */}
          <div className={`${surfaceClass} flex-shrink-0 w-64`}>
            <div className="p-3 border-b border-gray-100">
              <h2 className="text-sm font-medium text-gray-700 flex items-center gap-2">
                <DocumentCheckIcon className="w-4 h-4" /> Reconciliation Periods
              </h2>
            </div>
            {showReconForm && (
              <form onSubmit={handleRecon(submitRecon)} className="p-3 border-b border-teal-100 bg-teal-50/40 text-xs space-y-2">
                <div>
                  <label className="block font-medium text-gray-600 mb-0.5">Period Start *</label>
                  <input type="date" {...regRecon('period_start', { required: true })} className="w-full border border-gray-200 rounded px-2 py-1" />
                </div>
                <div>
                  <label className="block font-medium text-gray-600 mb-0.5">Period End *</label>
                  <input type="date" {...regRecon('period_end', { required: true })} className="w-full border border-gray-200 rounded px-2 py-1" />
                </div>
                <div>
                  <label className="block font-medium text-gray-600 mb-0.5">Notes</label>
                  <input type="text" {...regRecon('notes')} placeholder="Optional" className="w-full border border-gray-200 rounded px-2 py-1" />
                </div>
                <div className="flex gap-1.5">
                  <button type="submit" disabled={reconSub} className="flex-1 bg-teal-600 text-white rounded py-1 hover:bg-teal-700 disabled:opacity-50">
                    {reconSub ? '…' : 'Create'}
                  </button>
                  <button type="button" onClick={() => setShowReconForm(false)} className="flex-1 text-gray-500 hover:text-gray-700">Cancel</button>
                </div>
              </form>
            )}
            {recons.length === 0 ? (
              <p className="p-4 text-xs text-gray-400 text-center">No reconciliations yet.</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {recons.map(r => {
                  const st = RECON_STATUS[r.status] || { label: r.status, color: 'bg-gray-100 text-gray-700' };
                  return (
                    <button
                      key={r.id}
                      onClick={() => openRecon(r)}
                      className={`w-full text-left p-3 hover:bg-gray-50 transition-colors ${selectedRecon?.id === r.id ? 'bg-teal-50' : ''}`}
                    >
                      <div className="text-xs font-medium text-gray-800">{r.period_start} → {r.period_end}</div>
                      <div className="text-xs text-gray-500 mt-0.5">{r.church_name}</div>
                      <span className={`inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded ${st.color}`}>{st.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail */}
          {selectedRecon ? (
            <div className={`${surfaceClass} flex-1 overflow-hidden`}>
              <div className="p-4 border-b border-gray-100 flex items-start justify-between">
                <div>
                  <h2 className="font-medium text-gray-800">
                    {selectedRecon.period_start} — {selectedRecon.period_end}
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">{selectedRecon.church_name}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded ${(RECON_STATUS[selectedRecon.status] || { color: 'bg-gray-100 text-gray-700' }).color}`}>
                  {(RECON_STATUS[selectedRecon.status] || { label: selectedRecon.status }).label}
                </span>
              </div>

              {/* Figures */}
              <div className="grid grid-cols-3 gap-px border-b border-gray-100 bg-gray-100">
                {[
                  { label: 'Captured (confirmed)', value: selectedRecon.total_captured, color: 'text-gray-900' },
                  { label: 'Bank (deposits)',       value: selectedRecon.total_bank,     color: 'text-gray-900' },
                  { label: 'Difference',            value: selectedRecon.difference,     color: Number(selectedRecon.difference) === 0 ? 'text-green-700' : 'text-red-600' },
                ].map(m => (
                  <div key={m.label} className="bg-white p-4 text-center">
                    <div className={`text-lg font-semibold ${m.color}`}>{fmt(m.value)}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{m.label}</div>
                  </div>
                ))}
              </div>

              {Number(selectedRecon.difference) === 0 && (
                <div className="mx-4 mt-3 flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 text-xs px-3 py-2 rounded">
                  <CheckCircleIcon className="w-4 h-4" /> Captured amount matches bank — ready for sign-off.
                </div>
              )}
              {Number(selectedRecon.difference) !== 0 && (
                <div className="mx-4 mt-3 flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-700 text-xs px-3 py-2 rounded">
                  <XCircleIcon className="w-4 h-4" /> Difference of {fmt(Math.abs(Number(selectedRecon.difference)))} — resolve before sign-off.
                </div>
              )}

              {/* Sign-off chain */}
              <div className="p-4">
                <h3 className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-3">Sign-off Chain</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {(['branch', 'national', 'global', 'apostle'] as const).map((level, i) => {
                    const existing = selectedRecon.sign_offs?.find(s => s.level === level);
                    return (
                      <div key={level} className="flex items-center gap-1.5">
                        {i > 0 && <span className="text-gray-300">→</span>}
                        <div className={`text-xs px-2.5 py-1 rounded-full border flex items-center gap-1 ${
                          existing ? 'bg-green-50 border-green-300 text-green-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                        }`}>
                          {existing ? <CheckCircleIcon className="w-3.5 h-3.5" /> : <ClockIcon className="w-3.5 h-3.5" />}
                          <span className="capitalize">{level}</span>
                          {existing && <span className="font-medium">{existing.signed_by_name?.split(' ')[0]}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {canSignOff && (
                  <button
                    onClick={() => signRecon(selectedRecon)}
                    disabled={signing || Number(selectedRecon.difference) !== 0}
                    className="mt-4 bg-teal-600 text-white text-sm px-4 py-2 rounded hover:bg-teal-700 disabled:opacity-50 flex items-center gap-2"
                  >
                    <DocumentCheckIcon className="w-4 h-4" />
                    {signing ? 'Signing…' : 'Sign Off'}
                  </button>
                )}
              </div>

              {/* Income entries in this recon */}
              {selectedRecon.income_entries && selectedRecon.income_entries.length > 0 && (
                <div className="border-t border-gray-100 p-4">
                  <h3 className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-2">Confirmed Income Entries</h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-400">
                        {['Date', 'Category', 'Description', 'Amount'].map(h => (
                          <th key={h} className="text-left pb-1 font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {selectedRecon.income_entries.map(e => (
                        <tr key={e.id}>
                          <td className="py-1 text-gray-600">{e.date}</td>
                          <td className="py-1 text-gray-600">{e.category_name || '—'}</td>
                          <td className="py-1 text-gray-400 max-w-[150px] truncate">{e.description || '—'}</td>
                          <td className="py-1 font-medium text-gray-800">{fmt(e.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Bank entries */}
              {selectedRecon.bank_entries && selectedRecon.bank_entries.length > 0 && (
                <div className="border-t border-gray-100 p-4">
                  <h3 className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-2">Bank Statement Entries</h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-400">
                        {['Date', 'Description', 'Reference', 'Amount'].map(h => (
                          <th key={h} className="text-left pb-1 font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {selectedRecon.bank_entries.map(b => (
                        <tr key={b.id}>
                          <td className="py-1 text-gray-600">{b.date}</td>
                          <td className="py-1 text-gray-400">{b.description || '—'}</td>
                          <td className="py-1 text-gray-400">{b.reference || '—'}</td>
                          <td className="py-1 font-medium text-gray-800">{fmt(b.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className={`${surfaceClass} flex-1 flex items-center justify-center`}>
              <p className="text-sm text-gray-400">Select a reconciliation period to view details.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
