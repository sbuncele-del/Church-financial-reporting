import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  ChartBarIcon,
  CurrencyDollarIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  PlusIcon,
  PencilIcon,
  TrashIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { FinanceDialog, FinanceHeader, FinanceMetric, heroActionClass, surfaceClass, workspaceClass } from './FinanceWorkspace';
import { formatCurrency } from '../../utils/currency';
import { financeService } from '../../services/financeService';
import { useAuthStore } from '../../stores/authStore';
import type { Budget as BudgetType, BudgetItemCreate, IncomeCategory, ExpenseCategory } from '../../types';

export default function Budget() {
  const [loading, setLoading] = useState(true);
  const [, setBudgets] = useState<BudgetType[]>([]);
  const [activeBudget, setActiveBudget] = useState<BudgetType | null>(null);
  const [incomeCategories, setIncomeCategories] = useState<IncomeCategory[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [financeSummary, setFinanceSummary] = useState<any>(null);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [creating, setCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const { user } = useAuthStore();
  const churchId = user?.church_id;

  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1];

  useEffect(() => {
    loadData();
  }, [selectedYear, churchId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const startDate = `${selectedYear}-01-01`;
      const endDate = `${selectedYear}-12-31`;

      const [cats1, cats2, summary, budgetList] = await Promise.all([
        financeService.getIncomeCategories(churchId),
        financeService.getExpenseCategories(churchId),
        financeService.getSummary(startDate, endDate, churchId),
        financeService.getBudgets(selectedYear).catch((err) => {
          console.error('Failed to load budgets:', err);
          toast.error('Failed to load budgets');
          return [] as BudgetType[];
        }),
      ]);

      setIncomeCategories(cats1);
      setExpenseCategories(cats2);
      setFinanceSummary(summary);
      setBudgets(budgetList);

      // Auto-select the active budget for this year
      const active = budgetList.find((b: BudgetType) => b.is_active && b.year === selectedYear);
      setActiveBudget(active || budgetList[0] || null);
    } catch (error) {
      console.error('Failed to load budget data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateBudget = async () => {
    if (creating) return;
    setCreating(true);
    try {
      // Build items from all categories
      const items: BudgetItemCreate[] = [];

      for (const cat of incomeCategories) {
        items.push({
          income_category_id: cat.id,
          is_income: true,
          annual_amount: 0,
        });
      }

      for (const cat of expenseCategories) {
        items.push({
          expense_category_id: cat.id,
          is_income: false,
          annual_amount: 0,
        });
      }

      const newBudget = await financeService.createBudget({
        name: `${selectedYear} Annual Budget`,
        description: `Annual budget for ${selectedYear}`,
        year: selectedYear,
        start_date: `${selectedYear}-01-01`,
        end_date: `${selectedYear}-12-31`,
        items,
      });

      toast.success('Budget created successfully');
      setShowCreateModal(false);
      await loadData();
      setActiveBudget(newBudget);
    } catch (error) {
      toast.error('Failed to create budget');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteBudget = async (budgetId: number) => {
    if (!confirm('Are you sure you want to delete this budget?')) return;
    try {
      await financeService.deleteBudget(budgetId);
      toast.success('Budget deleted');
      await loadData();
    } catch (error) {
      toast.error('Failed to delete budget');
    }
  };

  const handleSaveAmount = async (itemId: number, item: any) => {
    if (!activeBudget) return;
    const amount = parseFloat(editAmount);
    if (isNaN(amount) || amount < 0 || amount > 999999999.99) {
      toast.error('Please enter a valid amount (0 to 999,999,999.99)');
      return;
    }
    try {
      await financeService.updateBudgetItem(activeBudget.id, itemId, {
        income_category_id: item.income_category_id,
        expense_category_id: item.expense_category_id,
        is_income: item.is_income,
        annual_amount: amount,
      });
      toast.success('Budget updated');
      setEditingItemId(null);
      setEditAmount('');
      await loadData();
    } catch (error) {
      toast.error('Failed to update budget amount');
    }
  };

  // Get actuals from the financial summary
  const getActualForCategory = (categoryName: string, isIncome: boolean): number => {
    if (!financeSummary) return 0;
    if (isIncome) {
      return financeSummary.income_by_category?.[categoryName] || 0;
    }
    return financeSummary.expenses_by_category?.[categoryName] || 0;
  };

  // Compute budget vs actual data
  const incomeItems = activeBudget?.items.filter(i => i.is_income) || [];
  const expenseItems = activeBudget?.items.filter(i => !i.is_income) || [];

  const totalBudgetedIncome = incomeItems.reduce((s, i) => s + Number(i.annual_amount || 0), 0);
  const totalBudgetedExpenses = expenseItems.reduce((s, i) => s + Number(i.annual_amount || 0), 0);
  const totalActualIncome = financeSummary?.total_income ? Number(financeSummary.total_income) : 0;
  const totalActualExpenses = financeSummary?.total_expenses ? Number(financeSummary.total_expenses) : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className={workspaceClass}>
      <FinanceHeader title="Budget & Actuals" description="Compare annual budget targets with recorded income and expenses."
        actions={<div className="flex flex-wrap items-center gap-2">
          <select aria-label="Budget year" value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))}
            className="input w-auto min-w-24 bg-white text-sm text-slate-900">
            {yearOptions.map(year => <option key={year} value={year}>{year}</option>)}
          </select>
          {!activeBudget && (
            <button type="button" onClick={() => setShowCreateModal(true)} className={heroActionClass}>
              <PlusIcon className="h-5 w-5" aria-hidden="true" /> Create Budget
            </button>
          )}
        </div>} />

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <FinanceMetric label="Budgeted income" value={formatCurrency(totalBudgetedIncome)}
          detail={`Actual income ${formatCurrency(totalActualIncome)}`} icon={ArrowTrendingUpIcon} tone="teal" />
        <FinanceMetric label="Budgeted expenses" value={formatCurrency(totalBudgetedExpenses)}
          detail={`Actual expenses ${formatCurrency(totalActualExpenses)}`} icon={ArrowTrendingDownIcon} tone="rose" />
        <FinanceMetric label="Net budget" value={formatCurrency(totalBudgetedIncome - totalBudgetedExpenses)}
          detail={`Actual net ${formatCurrency(totalActualIncome - totalActualExpenses)}`} icon={CurrencyDollarIcon} />
        <FinanceMetric label="Budget status" value={activeBudget ? (activeBudget.is_approved ? 'Approved' : 'Draft') : 'No budget'}
          detail={String(selectedYear)} icon={ChartBarIcon} tone={activeBudget?.is_approved ? 'teal' : 'amber'} />
      </dl>

      {/* No Budget State */}
      {!activeBudget ? (
        <div className={`${surfaceClass} p-8 text-center sm:p-12`}>
          <ChartBarIcon className="h-16 w-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">No Budget for {selectedYear}</h3>
          <p className="text-gray-500 mb-6 max-w-md mx-auto">
            Create an annual budget to set financial targets and track performance against them.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="btn-primary inline-flex items-center gap-2"
          >
            <PlusIcon className="h-5 w-5" />
            Create {selectedYear} Budget
          </button>
        </div>
      ) : (
        <>
          {/* Budget Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-gray-800">{activeBudget.name}</h2>
              {activeBudget.is_approved && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                  <CheckCircleIcon className="h-3.5 w-3.5 mr-1" />
                  Approved
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => handleDeleteBudget(activeBudget.id)}
                className="btn-secondary flex items-center gap-1 text-red-600 border-red-200 hover:bg-red-50"
              >
                <TrashIcon className="h-4 w-4" />
                Delete
              </button>
            </div>
          </div>

          {/* Income Budget Table */}
          <div className={`${surfaceClass} overflow-hidden`}>
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-6">
              <h2 className="text-base font-semibold text-slate-900">Income Budget</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 tabular-nums">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Budgeted</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actual</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Variance</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">%</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase w-20">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {incomeItems.map((item) => {
                    const budgeted = Number(item.annual_amount || 0);
                    const actual = getActualForCategory(item.category_name || '', true);
                    const variance = actual - budgeted;
                    const pct = budgeted > 0 ? ((actual / budgeted) * 100) : (actual > 0 ? 100 : 0);

                    return (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-6 py-3 text-sm text-gray-700">{item.category_name}</td>
                        <td className="px-6 py-3 text-sm text-right">
                          {editingItemId === item.id ? (
                            <div className="flex items-center justify-end gap-1">
                              <input
                                type="number"
                                value={editAmount}
                                onChange={(e) => setEditAmount(e.target.value)}
                                className="input w-28 text-right text-sm py-1"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveAmount(item.id, item);
                                  if (e.key === 'Escape') { setEditingItemId(null); setEditAmount(''); }
                                }}
                              />
                              <button onClick={() => handleSaveAmount(item.id, item)} className="text-green-600 hover:text-green-800">
                                <CheckCircleIcon className="h-5 w-5" />
                              </button>
                              <button onClick={() => { setEditingItemId(null); setEditAmount(''); }} className="text-gray-400 hover:text-gray-600">
                                <XMarkIcon className="h-5 w-5" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium">{formatCurrency(budgeted)}</span>
                          )}
                        </td>
                        <td className="px-6 py-3 text-sm text-right text-green-600">{formatCurrency(actual)}</td>
                        <td className={`px-6 py-3 text-sm text-right font-medium ${variance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {formatCurrency(variance)}
                        </td>
                        <td className={`px-6 py-3 text-sm text-right ${pct >= 100 ? 'text-green-600' : pct >= 75 ? 'text-yellow-600' : 'text-red-600'}`}>
                          {pct.toFixed(0)}%
                        </td>
                        <td className="px-6 py-3 text-right">
                          <button
                            onClick={() => { setEditingItemId(item.id); setEditAmount(String(budgeted)); }}
                            className="text-gray-400 hover:text-blue-600"
                          >
                            <PencilIcon className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-green-50">
                  <tr className="font-bold">
                    <td className="px-6 py-3 text-sm text-green-800">Total Income</td>
                    <td className="px-6 py-3 text-sm text-right text-green-800">{formatCurrency(totalBudgetedIncome)}</td>
                    <td className="px-6 py-3 text-sm text-right text-green-700">{formatCurrency(totalActualIncome)}</td>
                    <td className={`px-6 py-3 text-sm text-right ${totalActualIncome - totalBudgetedIncome >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                      {formatCurrency(totalActualIncome - totalBudgetedIncome)}
                    </td>
                    <td className="px-6 py-3 text-sm text-right text-green-700">
                      {totalBudgetedIncome > 0 ? ((totalActualIncome / totalBudgetedIncome) * 100).toFixed(0) : 0}%
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Expense Budget Table */}
          <div className={`${surfaceClass} overflow-hidden`}>
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-6">
              <h2 className="text-base font-semibold text-slate-900">Expense Budget</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 tabular-nums">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Category</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Budgeted</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actual</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Remaining</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">%</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase w-20">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {expenseItems.map((item) => {
                    const budgeted = Number(item.annual_amount || 0);
                    const actual = getActualForCategory(item.category_name || '', false);
                    const remaining = budgeted - actual;
                    const pct = budgeted > 0 ? ((actual / budgeted) * 100) : (actual > 0 ? 100 : 0);

                    return (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-6 py-3 text-sm text-gray-700">{item.category_name}</td>
                        <td className="px-6 py-3 text-sm text-right">
                          {editingItemId === item.id ? (
                            <div className="flex items-center justify-end gap-1">
                              <input
                                type="number"
                                value={editAmount}
                                onChange={(e) => setEditAmount(e.target.value)}
                                className="input w-28 text-right text-sm py-1"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveAmount(item.id, item);
                                  if (e.key === 'Escape') { setEditingItemId(null); setEditAmount(''); }
                                }}
                              />
                              <button onClick={() => handleSaveAmount(item.id, item)} className="text-green-600 hover:text-green-800">
                                <CheckCircleIcon className="h-5 w-5" />
                              </button>
                              <button onClick={() => { setEditingItemId(null); setEditAmount(''); }} className="text-gray-400 hover:text-gray-600">
                                <XMarkIcon className="h-5 w-5" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium">{formatCurrency(budgeted)}</span>
                          )}
                        </td>
                        <td className="px-6 py-3 text-sm text-right text-red-600">{formatCurrency(actual)}</td>
                        <td className={`px-6 py-3 text-sm text-right font-medium ${remaining >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {formatCurrency(remaining)}
                        </td>
                        <td className={`px-6 py-3 text-sm text-right ${pct <= 75 ? 'text-green-600' : pct <= 100 ? 'text-yellow-600' : 'text-red-600'}`}>
                          {pct.toFixed(0)}%
                        </td>
                        <td className="px-6 py-3 text-right">
                          <button
                            onClick={() => { setEditingItemId(item.id); setEditAmount(String(budgeted)); }}
                            className="text-gray-400 hover:text-blue-600"
                          >
                            <PencilIcon className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-red-50">
                  <tr className="font-bold">
                    <td className="px-6 py-3 text-sm text-red-800">Total Expenses</td>
                    <td className="px-6 py-3 text-sm text-right text-red-800">{formatCurrency(totalBudgetedExpenses)}</td>
                    <td className="px-6 py-3 text-sm text-right text-red-700">{formatCurrency(totalActualExpenses)}</td>
                    <td className={`px-6 py-3 text-sm text-right ${totalBudgetedExpenses - totalActualExpenses >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                      {formatCurrency(totalBudgetedExpenses - totalActualExpenses)}
                    </td>
                    <td className="px-6 py-3 text-sm text-right text-red-700">
                      {totalBudgetedExpenses > 0 ? ((totalActualExpenses / totalBudgetedExpenses) * 100).toFixed(0) : 0}%
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      <FinanceDialog open={showCreateModal} onClose={() => { if (!creating) setShowCreateModal(false); }} title={`Create ${selectedYear} Budget`}>
        <div className="space-y-4 p-5 sm:p-6">
          <p className="text-sm text-slate-700">Create an annual budget with your current categories, then set targets for each one.</p>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <div><dt className="text-slate-600">Income categories</dt><dd className="font-semibold">{incomeCategories.length}</dd></div>
            <div><dt className="text-slate-600">Expense categories</dt><dd className="font-semibold">{expenseCategories.length}</dd></div>
            <div className="col-span-2"><dt className="text-slate-600">Budget period</dt><dd className="font-semibold">1 Jan – 31 Dec {selectedYear}</dd></div>
          </dl>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setShowCreateModal(false)} disabled={creating} className="btn-secondary">Cancel</button>
            <button type="button" onClick={handleCreateBudget} disabled={creating} className="btn-primary">{creating ? 'Creating…' : 'Create Budget'}</button>
          </div>
        </div>
      </FinanceDialog>
    </div>
  );
}
