import { useState } from 'react';
import { Dialog } from '@headlessui/react';
import { Outlet, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useReportingContext } from '../pages/dod/useReportingContext';
import { roleName, type Role } from '../pages/dod/model';
import { useAuthStore } from '../stores/authStore';
import {
  HomeIcon, ArrowTrendingUpIcon, ArrowTrendingDownIcon, ChartBarIcon, Cog6ToothIcon,
  ArrowRightOnRectangleIcon, Bars3Icon, XMarkIcon, ChevronDownIcon, CurrencyDollarIcon,
  DocumentChartBarIcon, ClipboardDocumentListIcon, GlobeAltIcon, BuildingLibraryIcon, UsersIcon, QuestionMarkCircleIcon, Squares2X2Icon,
  BuildingOffice2Icon, DocumentCheckIcon,
} from '@heroicons/react/24/outline';

const FINANCIAL_PATH = '/solar/resources/financial';
const FINANCE_LINKS = [
  { name: 'Financial Overview', href: FINANCIAL_PATH, icon: Squares2X2Icon },
  { name: 'Income', href: FINANCIAL_PATH + '/income', icon: ArrowTrendingUpIcon },
  { name: 'Expenses', href: FINANCIAL_PATH + '/expenses', icon: ArrowTrendingDownIcon },
  { name: 'Budget', href: FINANCIAL_PATH + '/budget', icon: ChartBarIcon },
  { name: 'Reports', href: FINANCIAL_PATH + '/reports', icon: DocumentChartBarIcon },
  { name: 'Reconciliation', href: FINANCIAL_PATH + '/reconciliation', icon: DocumentCheckIcon },
];
const ADMIN_LINKS = [
  { name: 'Users', href: '/settings/users', icon: UsersIcon, adminOnly: true },
  { name: 'Settings', href: '/settings', icon: Cog6ToothIcon },
  { name: 'Help & Guide', href: '/help', icon: QuestionMarkCircleIcon },
];
const LINK = 'group flex min-h-10 items-center gap-2.5 rounded-lg border-l-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600';
const LINK_ACTIVE = 'border-amber-500 bg-amber-50 font-semibold text-slate-950';
const LINK_IDLE = 'border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950';

function WorkspaceSidebar({ reportingRole, onNavigate, onSignOut, onClose }: {
  reportingRole?: Role; onNavigate: () => void; onSignOut: () => void; onClose?: () => void;
}) {
  const { user } = useAuthStore();
  const { pathname } = useLocation();
  const technical = reportingRole === 'system_admin';
  const isSuperAdmin = user?.role === 'super_admin';
  const isCouncilRole = ['apostle','operator','global_admin','global_member','national_admin','national_member','council_admin'].includes(user?.role ?? '');
  const showFinance = !technical && Boolean(reportingRole || user?.role === 'admin' || user?.role === 'finance' || user?.role === 'council_admin' || user?.role === 'ops_finance');
  const [financeOpen, setFinanceOpen] = useState(true);
  const isFinance = pathname === FINANCIAL_PATH || pathname.startsWith(FINANCIAL_PATH + '/');

  return (
    <>
      <div className="flex min-h-20 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="/favicon.svg" className="h-10 w-10 shrink-0" alt="" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-950">Church Excellence</p>
            <p className="truncate text-xs text-slate-600">
              {isSuperAdmin ? "God's Eye Platform"
                : isCouncilRole ? (user?.org_unit_type === 'apostles_table' ? "Apostles' Table" : user?.org_unit_type === 'global_council' ? 'Global Council' : user?.org_unit_type === 'national_council' ? 'National Council' : 'Council')
                : user?.church_name}
            </p>
          </div>
        </div>
        {onClose && <button type="button" aria-label="Close navigation" onClick={onClose}
          className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-amber-600">
          <XMarkIcon className="h-5 w-5" aria-hidden="true" />
        </button>}
      </div>

      <nav aria-label={isSuperAdmin ? 'Platform navigation' : 'Church navigation'} className="min-h-0 flex-1 overflow-y-auto p-3">
        {isSuperAdmin ? (
          <>
            <NavLink to="/platform" end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <GlobeAltIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Platform Overview
            </NavLink>
            <NavLink to="/platform" onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <BuildingLibraryIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> All Organisations
            </NavLink>
            <NavLink to="/councils" onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <BuildingOffice2Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> Council Hierarchy
            </NavLink>
            <div role="group" aria-label="Administration" className="mt-5 border-t border-slate-200 pt-4">
              <p className="mb-1.5 px-3 text-xs font-semibold text-slate-600">Administration</p>
              <NavLink to="/platform/reporting-access" end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
                <ClipboardDocumentListIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Reporting access
              </NavLink>
            </div>
          </>
        ) : isCouncilRole ? (
          <>
            <NavLink to="/councils" end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <GlobeAltIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Council Overview
            </NavLink>
            <NavLink to="/councils" onClick={onNavigate} className={() => `${LINK} ${LINK_IDLE}`}>
              <BuildingOffice2Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> All Councils
            </NavLink>
            <div role="group" aria-label="Administration" className="mt-5 border-t border-slate-200 pt-4">
              <p className="mb-1.5 px-3 text-xs font-semibold text-slate-600">Administration</p>
              {ADMIN_LINKS.map(({ name, href, icon: Icon }) => (
                <NavLink key={href} to={href} end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> {name}
                </NavLink>
              ))}
            </div>
          </>
        ) : (
          <>
            {user?.church_id && !technical && <NavLink to="/dashboard" end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <HomeIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Church Dashboard
            </NavLink>}
            {user?.church_id && showFinance && <div className="mt-2">
              <button type="button" aria-expanded={financeOpen} onClick={() => setFinanceOpen(open => !open)}
                className={`${LINK} w-full text-left ${isFinance ? 'border-transparent bg-slate-100 text-slate-950' : LINK_IDLE}`}>
                <CurrencyDollarIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="flex-1">Financial Health</span>
                <ChevronDownIcon className={`h-4 w-4 shrink-0 transition-transform ${financeOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {financeOpen && (
                <div className="ml-5 mt-1 space-y-0.5 border-l border-slate-200 pl-2">
                  {FINANCE_LINKS.map(({ name, href, icon: Icon }) => (
                    <NavLink key={href} to={href} end onClick={onNavigate}
                      className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {name}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>}
            {!user?.church_id && <NavLink to={FINANCIAL_PATH + '/reports'} end onClick={onNavigate}
              className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
              <DocumentChartBarIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> Reports
            </NavLink>}
            <div role="group" aria-label="Administration" className="mt-5 border-t border-slate-200 pt-4">
              <p className="mb-1.5 px-3 text-xs font-semibold text-slate-600">Administration</p>
              {ADMIN_LINKS.filter(item => technical ? item.name !== 'Settings' : !item.adminOnly || user?.role === 'admin' || user?.role === 'council_admin').map(({ name, href, icon: Icon }) => (
                <NavLink key={href} to={href} end onClick={onNavigate} className={({ isActive }) => `${LINK} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /> {name}
                </NavLink>
              ))}
            </div>
          </>
        )}
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-3">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-100/75 p-2.5">
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {user?.first_name?.[0]}{user?.last_name?.[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-950">{user?.first_name} {user?.last_name}</p>
            <p className="truncate text-xs text-slate-600">{user?.email}</p>
          </div>
          <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out"
            className="rounded-lg p-2 text-slate-700 hover:bg-white hover:text-rose-700 focus-visible:outline focus-visible:outline-amber-600">
            <ArrowRightOnRectangleIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
}

export type ReportingLayoutContext = { reportingRole?: Role; reportingLoading: boolean };

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const reporting = useReportingContext();
  const reportingRole = reporting.context?.assignment?.role;
  const closeSidebar = () => setSidebarOpen(false);
  const handleLogout = () => {
    closeSidebar();
    logout();
    navigate('/login');
  };

  if (reportingRole === 'system_admin' && !['/settings/users', '/help'].includes(pathname)) {
    return <Navigate to="/settings/users" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex print:hidden">
        <WorkspaceSidebar reportingRole={reportingRole} onNavigate={closeSidebar} onSignOut={handleLogout} />
      </aside>

      <Dialog open={sidebarOpen} onClose={closeSidebar} className="relative z-50 lg:hidden">
        <div className="fixed inset-0 bg-slate-950/50" aria-hidden="true" />
        <Dialog.Panel as="aside" className="fixed inset-y-0 left-0 flex w-[min(18rem,92vw)] flex-col bg-white shadow-xl">
          <Dialog.Title className="sr-only">Workspace navigation</Dialog.Title>
          <WorkspaceSidebar reportingRole={reportingRole} onNavigate={closeSidebar} onSignOut={handleLogout} onClose={closeSidebar} />
        </Dialog.Panel>
      </Dialog>

      <div className="lg:pl-64 print:!pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 text-slate-800 lg:px-8 print:hidden">
          <button type="button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 hover:bg-slate-100 focus-visible:outline focus-visible:outline-amber-600 lg:hidden">
            <Bars3Icon className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">
            {user?.role === 'super_admin' ? 'Platform administration' : user?.church_name || 'Church Excellence'}
          </p>
          {user?.role && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize">
            {reportingRole ? roleName(reportingRole) : user.role.replace(/_/g, ' ')}
          </span>}
        </header>

        <main className="p-4 lg:p-8">
          <Outlet context={{ reportingRole, reportingLoading: reporting.loading } satisfies ReportingLayoutContext} />
        </main>
      </div>
    </div>
  );
}
