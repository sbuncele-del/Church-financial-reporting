import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { format, parseISO } from 'date-fns';
import toast from 'react-hot-toast';
import { ArrowUpRightIcon, PlusIcon, TrashIcon, PencilIcon, CheckIcon } from '@heroicons/react/24/outline';
import { financeService } from '../../services/financeService';
import { useAuthStore } from '../../stores/authStore';
import { FinanceDialog, FinanceHeader, FinanceMetric, LedgerSearch, heroActionClass, surfaceClass, workspaceClass } from './FinanceWorkspace';
import { currencyLabel } from '../dod/model';
import { useReportingContext } from '../dod/useReportingContext';
import type { Expense, ExpenseCategory, ExpenseCreate } from '../../types';

// Fallback categories when backend is unreachable
const FALLBACK_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 1, church_id: 0, name: 'Senior Pastor Salary', sort_order: 1, is_active: true, created_at: '' },
  { id: 2, church_id: 0, name: 'Staff Salaries', sort_order: 3, is_active: true, created_at: '' },
  { id: 3, church_id: 0, name: 'Rent/Mortgage', sort_order: 10, is_active: true, created_at: '' },
  { id: 4, church_id: 0, name: 'Electricity', sort_order: 11, is_active: true, created_at: '' },
  { id: 5, church_id: 0, name: 'Water & Rates', sort_order: 12, is_active: true, created_at: '' },
  { id: 6, church_id: 0, name: 'Security', sort_order: 13, is_active: true, created_at: '' },
  { id: 7, church_id: 0, name: 'Cleaning & Maintenance', sort_order: 14, is_active: true, created_at: '' },
  { id: 8, church_id: 0, name: 'Insurance', sort_order: 16, is_active: true, created_at: '' },
  { id: 9, church_id: 0, name: 'Office Supplies', sort_order: 20, is_active: true, created_at: '' },
  { id: 10, church_id: 0, name: 'Telephone & Internet', sort_order: 22, is_active: true, created_at: '' },
  { id: 11, church_id: 0, name: 'Bank Charges', sort_order: 24, is_active: true, created_at: '' },
  { id: 12, church_id: 0, name: 'Youth Ministry Expenses', sort_order: 30, is_active: true, created_at: '' },
  { id: 13, church_id: 0, name: 'Missions Support', sort_order: 50, is_active: true, created_at: '' },
  { id: 14, church_id: 0, name: 'Benevolence - Members', sort_order: 60, is_active: true, created_at: '' },
  { id: 15, church_id: 0, name: 'Church Events', sort_order: 70, is_active: true, created_at: '' },
  { id: 16, church_id: 0, name: 'Travel & Accommodation', sort_order: 82, is_active: true, created_at: '' },
  { id: 17, church_id: 0, name: 'Miscellaneous Expenses', sort_order: 99, is_active: true, created_at: '' },
];

export default function ExpensesPage() {
  const { user } = useAuthStore();
  const canApprove = user?.role === 'admin' || user?.role === 'finance';
  const reporting = useReportingContext();
  const assignment = reporting.context?.assignment;
  const mayCapture = assignment?.role === 'operations' || ((!assignment || assignment.role === 'local') && (user?.role === 'admin' || user?.role === 'finance'));
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [query, setQuery] = useState('');
  const [recordsFailed, setRecordsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);

  const { register, handleSubmit, reset, setValue, formState: { errors, isSubmitting } } = useForm<ExpenseCreate>();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      // Load each resource independently so one failure doesn't block the others
      const [expenseResult, categoryResult] = await Promise.allSettled([
        financeService.getExpenses({ per_page: 50 }),
        financeService.getExpenseCategories(),
      ]);

      // Expenses
      setRecordsFailed(expenseResult.status === 'rejected');
      if (expenseResult.status === 'fulfilled') {
        setExpenses(expenseResult.value.expenses);
      } else {
        console.error('[Expenses Page] Failed to load expenses:', expenseResult.reason);
      }

      // Categories — use fallback when API fails
      if (categoryResult.status === 'fulfilled' && categoryResult.value.length > 0) {
        setCategories(categoryResult.value);
        setUsingFallback(false);
      } else {
        console.warn('[Expenses Page] Using fallback categories');
        setCategories(FALLBACK_EXPENSE_CATEGORIES);
        setUsingFallback(true);
      }

      const failures = [expenseResult, categoryResult].filter(r => r.status === 'rejected');
      if (failures.length > 0) {
        toast.error('Some data failed to load — categories are available offline');
      }
    } catch (error) {
      setCategories(FALLBACK_EXPENSE_CATEGORIES);
      setUsingFallback(true);
      toast.error('Failed to load data — using offline categories');
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (data: ExpenseCreate) => {
    try {
      if (editingId) {
        await financeService.updateExpense(editingId, data);
        toast.success('Expense updated successfully');
      } else {
        await financeService.createExpense(data);
        toast.success('Expense recorded successfully');
      }
      setShowModal(false);
      reset();
      setEditingId(null);
      loadData();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || 'Failed to save expense');
    }
  };

  const handleEdit = (expense: Expense) => {
    setEditingId(expense.id);
    setValue('category_id', expense.category_id);
    setValue('amount', expense.amount);
    setValue('date', expense.date);
    setValue('payment_method', expense.payment_method);
    setValue('payee_name', expense.payee_name);
    setValue('payee_type', expense.payee_type || '');
    setValue('reference_number', expense.reference_number || '');
    setValue('invoice_number', expense.invoice_number || '');
    setValue('description', expense.description || '');
    setShowModal(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this expense record?')) return;

    try {
      await financeService.deleteExpense(id);
      toast.success('Expense deleted successfully');
      loadData();
    } catch (error) {
      toast.error('Failed to delete expense');
    }
  };

  const handleApprove = async (id: number) => {
    try {
      await financeService.approveExpense(id);
      toast.success('Expense approved');
      setExpenses(prev => prev.map(e => e.id === id ? { ...e, is_approved: true } : e));
    } catch (error) {
      toast.error('Failed to approve expense');
    }
  };

  const openNewModal = () => {
    reset({
      date: format(new Date(), 'yyyy-MM-dd'),
      payment_method: 'check',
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
  const visibleRecords = expenses.filter(expense =>
    [expense.category_name, expense.payee_name, expense.description,
      expense.reference_number, expense.payment_method?.replace(/_/g, ' '), expense.date]
      .some(value => (value ?? '').toLowerCase().includes(search))
  );

  const totals = new Map<string, number>();
  for (const entry of expenses) {
    const currency = entry.reporting_currency ?? 'ZAR';
    totals.set(currency, (totals.get(currency) ?? 0) + Math.round(Number(entry.amount) * 100));
  }
  if (!totals.size) totals.set(assignment?.currency ?? 'ZAR', 0);

  return (
    <div className={workspaceClass}>
      <FinanceHeader title="Expenses" description={assignment?.centre ? `${assignment.centre} · ${assignment.responsibility}` : 'Review spending, record payments and track approvals.'}
        actions={mayCapture && !reporting.loading && <button type="button" onClick={openNewModal} className={heroActionClass}>
          <PlusIcon className="h-5 w-5" aria-hidden="true" /> Record Expense
        </button>} />

      {(usingFallback || recordsFailed) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{recordsFailed ? 'Could not load the latest records.' : 'Default categories are shown because the church categories could not be loaded.'}</span>
          <button type="button" onClick={loadData} className="font-semibold underline underline-offset-2">Retry</button>
        </div>
      )}

      <dl className="grid gap-3 sm:grid-cols-2">
        <FinanceMetric label="Total Expenses" value={recordsFailed ? 'Unavailable' : [...totals].map(([currency, amount]) => currencyLabel(String(amount / 100), currency)).join(' · ')}
          icon={ArrowUpRightIcon} tone="rose" />
        <FinanceMetric label="Transactions loaded" value={recordsFailed ? 'Unavailable' : String(expenses.length)} icon={ArrowUpRightIcon} />
      </dl>

      <section className={surfaceClass}>
        <LedgerSearch title="Expense register" query={query} onChange={setQuery} count={visibleRecords.length} total={expenses.length} />
        {expenses.length === 0 ? (
          <div className="p-12 text-center">
            <p className="mb-4 text-sm text-slate-600">{recordsFailed ? 'Records are unavailable.' : 'No expense records yet.'}</p>
            {mayCapture && <button onClick={openNewModal} className="btn-primary">
              Record your first expense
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
                  <th scope="col" role="columnheader">Payee / Description</th>
                  <th scope="col" role="columnheader">Method</th>
                  <th scope="col" role="columnheader">Amount</th>
                  <th scope="col" role="columnheader">Status</th>
                  <th scope="col" role="columnheader">Actions</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-gray-200">
                {visibleRecords.map((expense) => (
                  <tr role="row" key={expense.id}>
                    <td role="cell" data-label="Date">{format(parseISO(expense.date), 'd MMM yyyy')}</td>
                    <td role="cell" data-label="Category">
                      <span className="badge bg-rose-50 text-rose-900">{expense.category_name}</span>
                    </td>
                    <td role="cell" data-label="Payee / Description">
                      <div>
                        <p className="font-medium text-gray-900">{expense.payee_name || <span className="text-gray-400 italic">—</span>}</p>
                        {expense.description && <p className="text-xs text-gray-400 mt-0.5">{expense.description}</p>}
                        {expense.reference_number && <p className="text-xs text-gray-400">Ref: {expense.reference_number}</p>}
                      </div>
                    </td>
                    <td role="cell" data-label="Method" className="capitalize text-gray-600 text-sm">
                      {(expense.payment_method || '—').replace('_', ' ')}
                    </td>
                    <td role="cell" data-label="Amount" className="font-semibold tabular-nums text-slate-950">
                      {currencyLabel(String(expense.amount), expense.reporting_currency ?? 'ZAR')}
                    </td>
                    <td role="cell" data-label="Status">
                      {expense.is_approved ? (
                        <span className="badge badge-success flex items-center gap-1 w-fit">
                          <CheckIcon className="w-3 h-3" /> Approved
                        </span>
                      ) : (
                        <span className="badge badge-warning">Pending</span>
                      )}
                    </td>
                    <td role="cell" data-label="Actions">
                      <div className="flex items-center gap-2">
                        {canApprove && !expense.dod_report_id && expense.can_edit !== false && !expense.is_approved && (
                          <button
                            onClick={() => handleApprove(expense.id)}
                            className="rounded-md p-2 focus-visible:outline focus-visible:outline-indigo-600 hover:bg-green-50"
                            aria-label="Approve expense" title="Approve expense"
                          >
                            <CheckIcon className="w-4 h-4 text-green-600" />
                          </button>
                        )}
                        {expense.can_edit !== false && mayCapture && <>
                          <button
                            onClick={() => handleEdit(expense)}
                            className="rounded-md p-2 focus-visible:outline focus-visible:outline-indigo-600 hover:bg-gray-100"
                            aria-label="Edit expense" title="Edit"
                          >
                            <PencilIcon className="w-4 h-4 text-gray-500" />
                          </button>
                          <button
                            onClick={() => handleDelete(expense.id)}
                            className="rounded-md p-2 focus-visible:outline focus-visible:outline-indigo-600 hover:bg-red-50"
                            aria-label="Delete expense" title="Delete"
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
        title={editingId ? 'Edit Expense' : 'Record Expense'}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 p-5 sm:p-6">
          <div>
            <label className="label" htmlFor="expense-category_id">Category *</label>
            <select id="expense-category_id"
              className={`input ${errors.category_id ? 'input-error' : ''}`}
              {...register('category_id', { required: 'Category is required', valueAsNumber: true })}
            >
              <option value="">Select category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="expense-payee_name">Payee Name *</label>
            <input id="expense-payee_name"
              type="text"
              className={`input ${errors.payee_name ? 'input-error' : ''}`}
              placeholder="Vendor or recipient name"
              {...register('payee_name', { required: 'Payee name is required' })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="expense-amount">Amount *</label>
              <input id="expense-amount"
                type="number"
                step="0.01"
                className={`input ${errors.amount ? 'input-error' : ''}`}
                placeholder="0.00"
                {...register('amount', { required: 'Amount is required', valueAsNumber: true, min: 0.01 })}
              />
            </div>
            <div>
              <label className="label" htmlFor="expense-date">Date *</label>
              <input id="expense-date"
                type="date"
                className={`input ${errors.date ? 'input-error' : ''}`}
                {...register('date', { required: 'Date is required' })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="expense-payment_method">Payment Method</label>
              <select id="expense-payment_method" className="input" {...register('payment_method')}>
                <option value="check">Check</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="online">Online</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="expense-payee_type">Payee Type</label>
              <input id="expense-payee_type"
                type="text"
                className="input"
                placeholder="e.g., Vendor, Employee"
                {...register('payee_type')}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="expense-reference_number">Reference Number</label>
              <input id="expense-reference_number"
                type="text"
                className="input"
                placeholder="Check #, Transaction ID"
                {...register('reference_number')}
              />
            </div>
            <div>
              <label className="label" htmlFor="expense-invoice_number">Invoice Number</label>
              <input id="expense-invoice_number"
                type="text"
                className="input"
                placeholder="Invoice #"
                {...register('invoice_number')}
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="expense-description">Description</label>
            <textarea id="expense-description"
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
