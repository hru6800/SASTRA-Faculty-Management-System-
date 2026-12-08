import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';
import { Badge, Button } from '../ui/Primitives';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  requiresImportPermission?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Student Search', to: '/students', icon: Search },
  {
    label: 'Excel Import',
    to: '/import',
    icon: FileSpreadsheet,
    requiresImportPermission: true,
  },
  { label: 'Courses & Subjects', to: '/courses', icon: BookOpen },
  { label: 'Faculty Profile', to: '/profile', icon: UserCircle },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Admin Overview', to: '/admin', icon: ShieldCheck, adminOnly: true },
  { label: 'Faculty Accounts', to: '/admin/faculty', icon: Users, adminOnly: true },
  { label: 'Academic Structure', to: '/admin/structure', icon: Building2, adminOnly: true },
  { label: 'Subjects & Offerings', to: '/admin/subjects', icon: BookOpen, adminOnly: true },
  { label: 'Faculty Assignments', to: '/admin/assignments', icon: UserCheck, adminOnly: true },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: ClipboardList, adminOnly: true },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Faculty Dashboard',
  '/students': 'Student Search',
  '/import': 'Excel Student Import Wizard',
  '/courses': 'Assigned Courses & Subjects',
  '/profile': 'Faculty Profile',
  '/admin': 'Administration Overview',
  '/admin/faculty': 'Faculty Account Management',
  '/admin/structure': 'Departments, Programs, Semesters & Sections',
  '/admin/subjects': 'Subjects & Offerings',
  '/admin/assignments': 'Faculty Teaching Assignments',
  '/admin/audit-logs': 'System Audit Logs',
};

export function AppShell({
  children,
  academicBanner,
}: {
  children: React.ReactNode;
  academicBanner?: string;
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pageTitle = location.pathname.startsWith('/students/')
    ? 'Student Academic Profile'
    : PAGE_TITLES[location.pathname] ?? 'Faculty Academic Management';
  const displayName = user?.facultyProfile?.fullName || user?.email || 'Faculty User';
  const facultyCode = user?.facultyProfile?.facultyCode;
  const canImportExcel =
    user?.role === 'ADMIN' || Boolean(user?.facultyProfile?.canImportExcel);

  const renderNavLinks = () => (
    <div className="flex flex-col gap-6">
      <div>
        <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Faculty Workspace
        </p>
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.filter(
            (item) => !item.requiresImportPermission || canImportExcel,
          ).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-navy-800 text-white'
                      : 'text-slate-200 hover:bg-navy-800/60 hover:text-white',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {user?.role === 'ADMIN' && (
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Administration
          </p>
          <nav aria-label="Administration navigation" className="space-y-1">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/admin'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-navy-800 text-white'
                        : 'text-slate-200 hover:bg-navy-800/60 hover:text-white',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-navy-900 text-white shrink-0">
        <div className="border-b border-navy-800 px-5 py-5">
          <div className="text-xs font-semibold uppercase tracking-widest text-blue-200">
            SASTRA Deemed University
          </div>
          <div className="mt-1 text-base font-bold tracking-tight text-white">
            Faculty Academic Management
          </div>
          <div className="mt-1 text-[11px] text-slate-300">Faculty & Administration</div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-5">{renderNavLinks()}</div>

        <div className="border-t border-navy-800 p-4">
          <Button
            variant="ghost"
            onClick={() => void logout()}
            className="w-full justify-start text-slate-200 hover:bg-navy-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col bg-navy-900 text-white">
            <div className="flex items-center justify-between border-b border-navy-800 px-5 py-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                  SASTRA Deemed University
                </div>
                <div className="text-sm font-bold text-white">
                  Faculty Academic Management
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1 text-slate-200 hover:bg-navy-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavLinks()}</div>
            <div className="border-t border-navy-800 p-4">
              <Button
                variant="ghost"
                onClick={() => void logout()}
                className="w-full justify-start text-slate-200 hover:bg-navy-800 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold text-slate-900">
                  {pageTitle}
                </h1>
                {academicBanner && (
                  <p className="text-xs text-slate-500">{academicBanner}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Badge variant={user?.role === 'ADMIN' ? 'navy' : 'neutral'}>
                {user?.role}
              </Badge>
              <div className="hidden sm:block text-right">
                <div className="text-sm font-medium text-slate-900">{displayName}</div>
                <div className="text-xs text-slate-500">
                  {facultyCode ? `${facultyCode} · ` : ''}
                  {user?.email}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
