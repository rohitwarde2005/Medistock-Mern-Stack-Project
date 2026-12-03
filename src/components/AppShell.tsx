import React from 'react';
import type { PublicUser } from '../types/medistock.ts';

export interface NavLinkItem {
  label: string;
  route: string;
  activeMatch: string[];
}

interface AppShellProps {
  user: PublicUser | null;
  currentRoute: string;
  unreadNotifications: number;
  onNavigate: (route: string) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  currentRoute,
  unreadNotifications,
  onNavigate,
  onSignOut,
  children,
}: AppShellProps) {
  const isStore =
    user && (user.role === 'store_owner' || user.role === 'store_employee' || user.role === 'pharmacist');
  const isWholesaler = user?.role === 'wholesaler';
  const isAdmin = user?.role === 'admin';
  const isPatient = user?.role === 'patient';

  let subtitle = 'India Medicine Discovery';
  let navLinks: NavLinkItem[] = [
    { label: 'Search medicines', route: '/discovery', activeMatch: ['/discovery', '/search', '/medicine', '/compare', '/store/'] },
    { label: 'How pickup works', route: '/discovery#how-pickup-works', activeMatch: [] },
    { label: 'Partner portal', route: '/partner-apply', activeMatch: ['/partner-apply'] },
    { label: 'Help & report', route: '/help', activeMatch: ['/help'] },
  ];

  if (isPatient && (currentRoute.startsWith('/patient') || currentRoute === '/notifications')) {
    subtitle = 'Patient Account';
    navLinks = [
      { label: 'Dashboard', route: '/patient/dashboard', activeMatch: ['/patient/dashboard'] },
      { label: 'Search medicines', route: '/discovery', activeMatch: ['/discovery', '/search'] },
      { label: 'Profile & settings', route: '/patient/settings', activeMatch: ['/patient/settings'] },
      { label: 'Help & report', route: '/help', activeMatch: ['/help'] },
    ];
  } else if (isStore && (currentRoute.startsWith('/ops/store') || currentRoute === '/notifications')) {
    subtitle = 'Store Operations';
    navLinks = [
      { label: 'Dashboard', route: '/ops/store/dashboard', activeMatch: ['/ops/store/dashboard'] },
      {
        label: 'Inventory',
        route: '/ops/store/inventory',
        activeMatch: ['/ops/store/inventory', '/ops/store/batches', '/ops/store/adjustments', '/ops/store/expiry', '/ops/store/reorder'],
      },
      { label: 'Batch History', route: '/ops/store/movements', activeMatch: ['/ops/store/movements'] },
      {
        label: 'Counter Billing',
        route: '/ops/store/billing',
        activeMatch: ['/ops/store/billing', '/ops/store/sales', '/ops/store/returns', '/ops/store/invoices'],
      },
      {
        label: 'Procurement',
        route: '/ops/store/po',
        activeMatch: ['/ops/store/po', '/ops/store/suppliers', '/ops/store/wholesale-catalog', '/ops/store/receiving'],
      },
      {
        label: 'Reports',
        route: '/ops/store/analytics',
        activeMatch: ['/ops/store/analytics', '/ops/store/forecast', '/ops/store/staff', '/ops/store/settings'],
      },
    ];
  } else if (isWholesaler && (currentRoute.startsWith('/wholesaler') || currentRoute === '/notifications')) {
    subtitle = 'Wholesaler Portal';
    navLinks = [
      { label: 'Dashboard', route: '/wholesaler/dashboard', activeMatch: ['/wholesaler/dashboard'] },
      { label: 'Catalog', route: '/wholesaler/catalog', activeMatch: ['/wholesaler/catalog'] },
      { label: 'Incoming Orders', route: '/wholesaler/orders', activeMatch: ['/wholesaler/orders'] },
      { label: 'Dispatch', route: '/wholesaler/dispatch', activeMatch: ['/wholesaler/dispatch'] },
      { label: 'Reports', route: '/wholesaler/reports', activeMatch: ['/wholesaler/reports'] },
    ];
  } else if (isAdmin && (currentRoute.startsWith('/admin') || currentRoute === '/notifications')) {
    subtitle = 'Platform Governance';
    navLinks = [
      { label: 'Dashboard', route: '/admin/dashboard', activeMatch: ['/admin/dashboard'] },
      { label: 'Approvals', route: '/admin/approvals', activeMatch: ['/admin/approvals', '/admin/participants'] },
      { label: 'Catalog', route: '/admin/catalog', activeMatch: ['/admin/catalog'] },
      { label: 'Issues', route: '/admin/issues', activeMatch: ['/admin/issues'] },
      { label: 'Audit Logs', route: '/admin/audit', activeMatch: ['/admin/audit'] },
    ];
  }

  const homeRoute = isStore
    ? '/ops/store/dashboard'
    : isWholesaler
    ? '/wholesaler/dashboard'
    : isAdmin
    ? '/admin/dashboard'
    : isPatient
    ? '/patient/dashboard'
    : '/discovery';

  const isPublicBrowse =
    currentRoute === '/discovery' ||
    currentRoute.startsWith('/search') ||
    currentRoute.startsWith('/medicine/') ||
    currentRoute.startsWith('/compare/') ||
    (currentRoute.startsWith('/store/') && !currentRoute.startsWith('/ops/store')) ||
    currentRoute === '/help' ||
    currentRoute === '/partner-apply';

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand */}
          <button
            type="button"
            onClick={() => onNavigate(homeRoute)}
            className="inline-flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded whitespace-nowrap shrink-0"
          >
            <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                medication
              </span>
            </span>
            <span className="font-headline text-[18px] font-bold tracking-tight text-light-on-surface leading-none">
              Medistock
            </span>
          </button>

          {/* Zone 2: Concise single-line navigation */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6 overflow-x-auto">
            {navLinks.map((item) => {
              const active = item.activeMatch.some((prefix) => currentRoute.startsWith(prefix));
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={`font-body text-[14px] font-semibold py-5 whitespace-nowrap shrink-0 transition-colors duration-100 border-b-2 ${
                    active
                      ? 'text-light-primary border-light-primary'
                      : 'text-light-on-surface-variant border-transparent hover:text-light-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action / active account */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <>
                {isPublicBrowse && !isPatient && (
                  <button
                    type="button"
                    onClick={() => onNavigate(homeRoute)}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary text-[13px] font-semibold whitespace-nowrap shrink-0"
                  >
                    Open portal
                  </button>
                )}
                {!isPublicBrowse && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/discovery')}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-surface-container-low text-light-on-surface text-[13px] font-semibold hover:bg-light-surface-container whitespace-nowrap shrink-0"
                  >
                    Public search
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('/notifications')}
                  aria-label="Notifications"
                  className="relative inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    notifications
                  </span>
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-light-primary text-light-on-primary text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
                <div className="hidden md:flex flex-col items-end">
                  <span className="text-[12px] font-semibold text-light-on-surface whitespace-nowrap">
                    {user.tenantName || user.name}
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant whitespace-nowrap">
                    {user.tenantName ? `${user.name} · ${subtitle}` : subtitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3.5 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low text-[13px] font-semibold whitespace-nowrap shrink-0"
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary text-[14px] font-semibold whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Mobile Secondary Scroll Nav */}
        <div className="lg:hidden border-t border-light-outline-variant/60 px-4 overflow-x-auto flex items-center gap-4">
          {navLinks.map((item) => {
            const active = item.activeMatch.some((prefix) => currentRoute.startsWith(prefix));
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`py-2.5 text-[13px] font-semibold whitespace-nowrap shrink-0 border-b-2 ${
                  active ? 'text-light-primary border-light-primary' : 'text-light-on-surface-variant border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-light-surface border-t border-light-outline-variant py-6 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-headline text-[16px] font-semibold text-light-on-surface">Medistock</span>
            <p className="text-[12px] text-light-on-surface-variant">
              Free All-India medicine discovery &amp; pharmacy operations platform. Pickup only · No online checkout or prescription upload. Sample pilot data shown.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate('/help')}
              className="text-[12px] font-semibold text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Report inaccurate listing
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/partner-apply')}
              className="text-[12px] font-semibold text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Apply as store or wholesaler
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/help')}
              className="text-[12px] font-semibold text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Help &amp; privacy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
