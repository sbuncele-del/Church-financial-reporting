/**
 * API Types - mirrors backend schemas
 */

// User & Auth
export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  role: UserRole;
  church_id?: number;
  church_name?: string;
  org_unit_id?: number;
  org_unit_type?: OrgUnitType;
  org_unit_parent_id?: number;
  is_active: boolean;
  is_verified?: boolean;
  created_at: string;
  last_login?: string;
}

export type UserRole =
  | 'super_admin'
  // Legacy (still supported for backward compat)
  | 'admin' | 'finance' | 'leader' | 'member'
  // Operations tier (congregation/data-capture)
  | 'ops_finance' | 'ops_leader' | 'ops_member'
  // Local Church Council
  | 'council_admin' | 'council_member'
  // National Church Council
  | 'national_admin' | 'national_member'
  // Global Church Council
  | 'global_admin' | 'global_member'
  // Apostles Table
  | 'apostle'
  // Platform operator
  | 'operator';

export type OrgUnitType =
  | 'local_church'
  | 'national_council'
  | 'global_council'
  | 'apostles_table';

export interface OrgUnit {
  id: number;
  name: string;
  type: OrgUnitType;
  parent_id?: number;
  parent_name?: string;
  country?: string;
  city?: string;
  created_at: string;
  // Aggregated (from GET /api/v1/councils/:id)
  member_count?: number;
  church_count?: number;
  income_mtd?: number;
  expenses_mtd?: number;
  net_mtd?: number;
  income_ytd?: number;
  expenses_ytd?: number;
  net_ytd?: number;
  children?: Pick<OrgUnit, 'id' | 'name' | 'type'>[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone?: string;
  church_name?: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

// Church
export interface Church {
  id: number;
  name: string;
  denomination?: string;
  email?: string;
  phone?: string;
  website?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country: string;
  currency: string;
  fiscal_year_start_month: number;
  timezone: string;
  is_active: boolean;
  created_at: string;
}

// Member
export interface Member {
  id: number;
  church_id: number;
  user_id?: number;
  first_name: string;
  last_name: string;
  middle_name?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  date_of_birth?: string;
  gender?: 'male' | 'female' | 'other';
  marital_status?: 'single' | 'married' | 'divorced' | 'widowed';
  address_line1?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country: string;
  member_status: MemberStatus;
  membership_date?: string;
  full_name: string;
  age?: number;
  created_at: string;
}

export type MemberStatus = 'active' | 'inactive' | 'visitor' | 'transferred' | 'deceased';

export interface MemberSummary {
  id: number;
  full_name: string;
  email?: string;
  member_status: MemberStatus;
}

// Finance
export type PaymentMethod = 'cash' | 'check' | 'card' | 'bank_transfer' | 'online' | 'other';
export type TransactionStatus = 'pending' | 'completed' | 'cancelled' | 'refunded';
export type AccountType = 'checking' | 'savings' | 'cash' | 'investment' | 'other';

export interface IncomeCategory {
  id: number;
  church_id: number;
  name: string;
  description?: string;
  is_tax_deductible: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface ExpenseCategory {
  id: number;
  church_id: number;
  name: string;
  description?: string;
  parent_id?: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export type WorkflowStatus = 'pending_review' | 'confirmed' | 'disputed';

export interface Income {
  dod_report_id?: number | null;
  reporting_currency?: string | null;
  can_edit?: boolean;
  id: number;
  church_id: number;
  category_id: number;
  member_id?: number;
  is_anonymous: boolean;
  amount: number;
  date: string;
  payment_method: PaymentMethod;
  reference_number?: string;
  description?: string;
  status: TransactionStatus | WorkflowStatus;
  captured_by?: number;
  captured_by_name?: string;
  reviewed_by?: number;
  reviewed_by_name?: string;
  reviewed_at?: string;
  review_note?: string;
  recon_id?: number;
  created_by?: number;
  created_at: string;
  category_name?: string;
  member_name?: string;
}

export interface BankEntry {
  id: number;
  church_id: number;
  date: string;
  description?: string;
  amount: number;
  reference?: string;
  entry_type: 'deposit' | 'withdrawal';
  recon_id?: number;
  created_by?: number;
  created_at: string;
}

export interface BankEntryCreate {
  date: string;
  amount: number;
  description?: string;
  reference?: string;
  entry_type?: 'deposit' | 'withdrawal';
}

export interface ReconSignOff {
  id: number;
  recon_id: number;
  user_id: number;
  signed_by_name: string;
  level: 'branch' | 'national' | 'global' | 'apostle';
  note?: string;
  created_at: string;
}

export interface Reconciliation {
  id: number;
  church_id: number;
  church_name?: string;
  period_start: string;
  period_end: string;
  total_captured: number;
  total_bank: number;
  difference: number;
  status: 'draft' | 'branch_signed' | 'national_signed' | 'global_signed' | 'apostle_signed';
  notes?: string;
  created_by?: number;
  created_at: string;
  sign_offs?: ReconSignOff[];
  income_entries?: Income[];
  bank_entries?: BankEntry[];
}

export interface ReconciliationCreate {
  period_start: string;
  period_end: string;
  notes?: string;
}

export interface IncomeCreate {
  category_id: number;
  amount: number;
  date: string;
  payment_method: PaymentMethod;
  reference_number?: string;
  description?: string;
  member_id?: number;
  is_anonymous?: boolean;
  account_id?: number;
}

export interface Expense {
  dod_report_id?: number | null;
  reporting_currency?: string | null;
  can_edit?: boolean;
  id: number;
  church_id: number;
  category_id: number;
  amount: number;
  date: string;
  payment_method: PaymentMethod;
  payee_name: string;
  payee_type?: string;
  reference_number?: string;
  invoice_number?: string;
  description?: string;
  status: TransactionStatus;
  is_approved: boolean;
  created_by?: number;
  created_at: string;
  category_name?: string;
}

export interface ExpenseCreate {
  category_id: number;
  amount: number;
  date: string;
  payment_method: PaymentMethod;
  payee_name: string;
  payee_type?: string;
  reference_number?: string;
  invoice_number?: string;
  description?: string;
  account_id?: number;
}

export interface FinancialAccount {
  id: number;
  church_id: number;
  name: string;
  account_type: AccountType;
  bank_name?: string;
  current_balance: number;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
}

// Reports
export interface FinancialSummary {
  total_income: number;
  total_expenses: number;
  net_balance: number;
  income_by_category: Record<string, number>;
  expenses_by_category: Record<string, number>;
  period: string;
}

export interface MonthlyData {
  month: number;
  month_name: string;
  income: number;
  expenses: number;
  net: number;
}

// List Response
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
}

export interface IncomeListResponse {
  incomes: Income[];
  total: number;
  total_amount: number;
  page: number;
  per_page: number;
}

export interface ExpenseListResponse {
  expenses: Expense[];
  total: number;
  total_amount: number;
  page: number;
  per_page: number;
}

// Budget
export interface BudgetItem {
  id: number;
  budget_id: number;
  income_category_id?: number;
  expense_category_id?: number;
  is_income: boolean;
  annual_amount: number;
  jan_amount: number;
  feb_amount: number;
  mar_amount: number;
  apr_amount: number;
  may_amount: number;
  jun_amount: number;
  jul_amount: number;
  aug_amount: number;
  sep_amount: number;
  oct_amount: number;
  nov_amount: number;
  dec_amount: number;
  notes?: string;
  category_name?: string;
}

export interface BudgetItemCreate {
  income_category_id?: number;
  expense_category_id?: number;
  is_income: boolean;
  annual_amount: number;
  jan_amount?: number;
  feb_amount?: number;
  mar_amount?: number;
  apr_amount?: number;
  may_amount?: number;
  jun_amount?: number;
  jul_amount?: number;
  aug_amount?: number;
  sep_amount?: number;
  oct_amount?: number;
  nov_amount?: number;
  dec_amount?: number;
  notes?: string;
}

export interface Budget {
  id: number;
  church_id: number;
  name: string;
  description?: string;
  year: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
  is_approved: boolean;
  approved_by?: number;
  approved_at?: string;
  created_by?: number;
  created_at: string;
  updated_at?: string;
  items: BudgetItem[];
}

export interface BudgetCreate {
  name: string;
  description?: string;
  year: number;
  start_date: string;
  end_date: string;
  items: BudgetItemCreate[];
}
