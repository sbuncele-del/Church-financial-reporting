import { useAuthStore } from '../../stores/authStore';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { format, parseISO } from 'date-fns';
import toast from 'react-hot-toast';
import { ArrowDownLeftIcon, PlusIcon, TrashIcon, PencilIcon, CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { financeService } from '../../services/financeService';
import { memberService } from '../../services/memberService';
import { FinanceDialog, FinanceHeader, FinanceMetric, LedgerSearch, heroActionClass, surfaceClass, workspaceClass } from './FinanceWorkspace';
import { currencyLabel } from '../dod/model';
import { useReportingContext } from '../dod/useReportingContext';
import type { Income, IncomeCategory, MemberSummary, IncomeCreate } from '../../types';

const WORKFLOW_BADGES: Record<string, string> = {
  pending_review: 'bg-amber-100 text-amber-800',
  confirmed:      'bg-green-100 text-green-800',
  disputed:       'bg-red-100 text-red-800',
};

// Fallback categories when backend is unreachable
const FALLBACK_INCOME_CATEGORIES: IncomeCategory[] = [
  { id: 1, church_id: 0, name: 'Tithes', description: 'Regular tithes from members', is_tax_deductible: true, is_active: true, sort_order: 1, created_at: '' },
  { id: 2, church_id: 0, name: 'First Fruits', description: 'First fruits offerings', is_tax_deductible: true, is_active: true, sort_order: 2, created_at: '' },
  { id: 3, church_id: 0, name: 'Regular Seed', description: 'Consistent seed sowing', is_tax_deductible: true, is_active: true, sort_order: 3, created_at: '' },
  { id: 4, church_id: 0, name: 'Alms', description: 'Gifts to support the poor', is_tax_deductible: true, is_active: true, sort_order: 4, created_at: '' },
  { id: 5, church_id: 0, name: 'Special Seed', description: 'One-time sacrificial seeds', is_tax_deductible: true, is_active: true, sort_order: 5, created_at: '' },
  { id: 6, church_id: 0, name: 'Offerings', description: 'General offerings', is_tax_deductible: true, is_active: true, sort_order: 6, created_at: '' },
  { id: 7, church_id: 0, name: 'Building Fund', description: 'Donations for building projects', is_tax_deductible: true, is_active: true, sort_order: 7, created_at: '' },
  { id: 8, church_id: 0, name: 'Missions', description: 'Donations for mission work', is_tax_deductible: true, is_active: true, sort_order: 8, created_at: '' },
  { id: 9, church_id: 0, name: 'Youth Ministry', description: 'Donations for youth programs', is_tax_deductible: true, is_active: true, sort_order: 9, created_at: '' },
  { id: 10, church_id: 0, name: 'Other Income', description: 'Miscellaneous income', is_tax_deductible: false, is_active: true, sort_order: 99, created_at: '' },
];

export default function IncomePage() {
  const user = useAuthStore(state => state.user);
  const reporting = useReportingContext();
  const assignment = reporting.context?.assignment;
  const mayCapture = assignment?.role === 'operations' || ((!assignment || assignment.role === 'local') && (user?.role === 'admin' || user?.role === 'finance'));
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [categories, setCategories] = useState<IncomeCategory[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [query, setQuery] = useState('');
  const [recordsFailed, setRecordsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);

  const { register, handleSubmit, reset, setValue, formState: { errors, isSubmitting } } = useForm<IncomeCreate>();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      console.log('[Income Page] Starting to load data...');

      // Load each resource independently so one failure doesn't block the others
      const [incomeResult, categoryResult, memberResult] = await Promise.allSettled([
        financeService.getIncomes({ per_page: 50 }),
        financeService.getIncomeCategories(),
        memberService.getMembersSummary(),
      ]);

      // Income
      setRecordsFailed(incomeResult.status === 'rejected');
      if (incomeResult.status === 'fulfilled') {
        setIncomes(incomeResult.value.incomes);
      } else {
        console.error('[Income Page] Failed to load income:', incomeResult.reason);
      }

      // Categories — use fallback when API fails
      if (categoryResult.status === 'fulfilled' && categoryResult.value.length > 0) {
        setCategories(categoryResult.value);
        setUsingFallback(false);
      } else {
        console.warn('[Income Page] Using fallback categories');
        setCategories(FALLBACK_INCOME_CATEGORIES);
        setUsingFallback(true);
      }

      // Members
      if (memberResult.status === 'fulfilled') {
        setMembers(memberResult.value);
      }

      // Show a warning only if something failed
      const failures = [incomeResult, categoryResult, memberResult].filter(r => r.status === 'rejected');
      if (failures.length > 0) {
        toast.error('Some data failed to load — categories are available offline');
      }

      console.log('[Income Page] Data loaded');
    } catch (error) {
      console.error('[Income Page] Failed to load data:', error);
      // Even if everything fails, still provide fallback categories
      setCategories(FALLBACK_INCOME_CATEGORIES);
      setUsingFallback(true);
      toast.error('Failed to load data — using offline categories');
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (data: IncomeCreate) => {
    try {
      if (editingId) {
        await financeService.updateIncome(editingId, data);
        toast.success('Income updated successfully');
      } else {
        await financeService.createIncome(data);
        toast.success('Income recorded successfully');
      }
      setShowModal(false);
      reset();
      setEditingId(null);
      loadData();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || 'Failed to save income');
    }
  };

  const handleEdit = (income: Income) => {
    setEditingId(income.id);
    setValue('category_id', income.category_id);
    setValue('amount', income.amount);
    setValue('date', income.date);
    setValue('payment_method', income.payment_method);
    setValue('member_id', income.member_id || undefined);
    setValue('is_anonymous', income.is_anonymous);
    setValue('reference_number', income.reference_number || '');
    setValue('description', income.description || '');
    setShowModal(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this income record?')) return;
    
    try {
      await financeService.deleteIncome(id);
      toast.success('Income deleted successfully');
      loadData();
    } catch (error) {
      toast.error('Failed to delete income');
    }
  };

  const openNewModal = () => {
    reset({
      date: format(new Date(), 'yyyy-MM-dd'),
      payment_method: 'cash',
      is_anonymous: false,
    });
    setEditingId(null);
    setShowModal(true);
  };

  if (loading) {
    return (
      <div role="status" aria-label="Loading transactions" className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const visibleRecords = incomes.filter(income =>
    [income.category_name, income.is_anonymous ? 'Anonymous' : income.member_name, income.description,
      income.reference_number, income.payment_method?.replace(/_/g, ' '), income.date]
      .some(value => (value ?? '').toLowerCase().includes(search))
  );

  const totals = new Map<string, number>();
  for (const entry of incomes) {
    const currency = entry.reporting_currency ?? 'ZAR';
    totals.set(currency, (totals.get(currency) ?? 0) + Math.round(Number(entry.amount) * 100));
  }
  if (!totals.size) totals.set(assignment?.currency ?? 'ZAR', 0);

  return (
    <div className={workspaceClass}>
      <FinanceHeader title="Income" description={assignment?.centre ? `${assignment.centre} · ${assignment.responsibility}` : 'Review and record tithes, offerings and donations.'}
        actions={mayCapture && !reporting.loading && <button type="button" onClick={openNewModal} className={heroActionClass}>
          <PlusIcon className="h-5 w-5" aria-hidden="true" /> Record Income
        </button>} />

      {(usingFallback || recordsFailed) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{recordsFailed ? 'Could not load the latest records.' : 'Default categories are shown because the church categories could not be loaded.'}</span>
          <button type="button" onClick={loadData} className="font-semibold underline underline-offset-2">Retry</button>
        </div>
      )}

      <dl className="grid gap-3 sm:grid-cols-2">
        <FinanceMetric label="Total Income" value={recordsFailed ? 'Unavailable' : [...totals].map(([currency, amount]) => currencyLabel(String(amount / 100), currency)).join(' · ')}
          icon={ArrowDownLeftIcon} tone="teal" />
        <FinanceMetric label="Transactions loaded" value={recordsFailed ? 'Unavailable' : String(incomes.length)} icon={ArrowDownLeftIcon} />
      </dl>

      <section className={surfaceClass}>
        <LedgerSearch title="Income register" query={query} onChange={setQuery} count={visibleRecords.length} total={incomes.length} />
        {incomes.length === 0 ? (
          <div className="p-12 text-center">
            <p className="mb-4 text-sm text-slate-600">{recordsFailed ? 'Records are unavailable.' : 'No income records yet.'}</p>
            {mayCapture && <button onClick={openNewModal} className="btn-primary">
              Record your first income
            </button>}
          </div>
        ) : visibleRecords.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            <p>No records match your search.</p>
            <button type="button" onClick={() => setQuery('')} className="mt-2 font-semibold text-indigo-700 underline">Clear search</button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-b-2xl">
            <table className="table finance-ledger" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Date</th>
                  <th scope="col" role="columnheader">Category</th>
                  <th scope="col" role="columnheader">Donor</th>
                  <th scope="col" role="columnheader">Amount</th>
                  <th scope="col" role="columnheader">Method</th>
                  <th scope="col" role="columnheader">Status</th>
                  <th scope="col" role="columnheader">Actions</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-gray-200">
                {visibleRecords.map((income) => (
                  <tr role="row" key={income.id}>
                    <td role="cell" data-label="Date">{format(parseISO(income.date), 'd MMM yyyy')}</td>
                    <td role="cell" data-label="Category">
                      <span className="badge bg-teal-50 text-teal-900">{income.category_name}</span>
                    </td>
                    <td role="cell" data-label="Donor">
                      {income.is_anonymous ? (
                        <span className="text-gray-400 italic">Anonymous</span>
                      ) : (
                        income.member_name || '-'
                      )}
                    </td>
                    <td role="cell" data-label="Amount" className="font-semibold tabular-nums text-slate-950">
                      {currencyLabel(String(income.amount), income.reporting_currency ?? 'ZAR')}
                    </td>
                    <td role="cell" data-label="Method" className="capitalize">{(income.payment_method || 'cash').replace('_', ' ')}</td>
                    <td role="cell" data-label="Status">
                      {income.status && WORKFLOW_BADGES[income.status] ? (
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${WORKFLOW_BADGES[income.status]}`}>
                          {income.status === 'pending_review' ? 'Pending' : income.status.charAt(0).toUpperCase() + income.status.slice(1)}
                        </span>
                      ) : null}
                    </td>
                    <td role="cell" data-label="Actions">
                      <div className="flex items-center gap-1">
                        {income.status === 'pending_review' && user?.id !== income.captured_by && (
                          <>
                            <button
                              onClick={async () => { await financeService.reviewIncome(income.id, 'confirm'); loadData(); toast.success('Confirmed'); }}
                              className="rounded p-1.5 hover:bg-green-50" title="Confirm" aria-label="Confirm entry"
                            >
                              <CheckCircleIcon className="w-4 h-4 text-green-600" />
                            </button>
                            <button
                              onClick={async () => { await financeService.reviewIncome(income.id, 'dispute'); loadData(); toast.error('Disputed'); }}
                              className="rounded p-1.5 hover:bg-red-50" title="Dispute" aria-label="Dispute entry"
                            >
                              <XCircleIcon className="w-4 h-4 text-red-500" />
                            </button>
                          </>
                        )}
                        {income.can_edit !== false && mayCapture && <>
                          <button
                            onClick={() => handleEdit(income)}
                            className="rounded-md p-2 focus-visible:outline focus-visible:outline-indigo-600 hover:bg-gray-100"
                            aria-label="Edit income" title="Edit"
                          >
                            <PencilIcon className="w-4 h-4 text-gray-500" />
                          </button>
                          <button
                            onClick={() => handleDelete(income.id)}
                            className="rounded-md p-2 focus-visible:outline focus-visible:outline-indigo-600 hover:bg-red-50"
                            aria-label="Delete income" title="Delete"
                          >
                            <TrashIcon className="w-4 h-4 text-red-500" />
                          </button>
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FinanceDialog open={showModal} onClose={() => { if (!isSubmitting) setShowModal(false); }}
        title={editingId ? 'Edit Income' : 'Record Income'}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 p-5 sm:p-6">
          <div>
            <label className="label" htmlFor="income-category_id">Category *</label>
            <select id="income-category_id"
              className={`input ${errors.category_id ? 'input-error' : ''}`}
              {...register('category_id', { required: 'Category is required', valueAsNumber: true })}
            >
              <option value="">Select category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
            {errors.category_id && (
              <p className="text-red-500 text-sm mt-1">{errors.category_id.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="income-amount">Amount *</label>
              <input id="income-amount"
                type="number"
                step="0.01"
                className={`input ${errors.amount ? 'input-error' : ''}`}
                placeholder="0.00"
                {...register('amount', { required: 'Amount is required', valueAsNumber: true, min: 0.01 })}
              />
            </div>
            <div>
              <label className="label" htmlFor="income-date">Date *</label>
              <input id="income-date"
                type="date"
                className={`input ${errors.date ? 'input-error' : ''}`}
                {...register('date', { required: 'Date is required' })}
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="income-member_id">Donor</label>
            <select id="income-member_id"
              className="input"
              {...register('member_id', { valueAsNumber: true })}
            >
              <option value="">Select donor (optional)</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>{member.full_name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_anonymous"
              className="rounded border-gray-300"
              {...register('is_anonymous')}
            />
            <label htmlFor="is_anonymous" className="text-sm text-gray-700">
              Anonymous donation
            </label>
          </div>

          <div>
            <label className="label" htmlFor="income-payment_method">Payment Method</label>
            <select id="income-payment_method" className="input" {...register('payment_method')}>
              <option value="cash">Cash</option>
              <option value="check">Check</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="online">Online</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="income-reference_number">Reference Number</label>
            <input id="income-reference_number"
              type="text"
              className="input"
              placeholder="Check number, transaction ID, etc."
              {...register('reference_number')}
            />
          </div>

          <div>
            <label className="label" htmlFor="income-description">Description</label>
            <textarea id="income-description"
              className="input"
              rows={2}
              placeholder="Additional notes..."
              {...register('description')}
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setShowModal(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="btn-primary">
              {isSubmitting ? 'Saving…' : editingId ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      </FinanceDialog>
    </div>
  );
}
