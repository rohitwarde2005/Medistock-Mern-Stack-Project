import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell.tsx';
import { apiFetch, setStoredToken } from './lib/api.ts';
import type { NotificationItem, PublicUser } from './types/medistock.ts';
import { DiscoveryPage } from './pages/public/DiscoveryPage.tsx';
import { SearchResultsPage } from './pages/public/SearchResultsPage.tsx';
import { MedicineDetailsPage } from './pages/public/MedicineDetailsPage.tsx';
import { PriceComparisonPage } from './pages/public/PriceComparisonPage.tsx';
import { StoreProfilePage } from './pages/public/StoreProfilePage.tsx';
import {
  AccountRecoveryPage,
  HelpIssueReportPage,
  LoginPage,
  PartnerApplicationPage,
  RegisterPage,
} from './pages/public/AuthPages.tsx';
import { PatientDashboardPage, PatientSettingsPage } from './pages/patient/PatientPages.tsx';
import {
  StoreAddEditBatchPage,
  StoreAdjustmentsAndExpiryPage,
  StoreDashboardPage,
  StoreInventoryListPage,
  StoreMovementsPage,
} from './pages/store/StoreInventoryPages.tsx';
import {
  StoreCounterBillingPage,
  StoreInvoiceDetailPage,
  StoreSalesHistoryPage,
} from './pages/store/StoreBillingPages.tsx';
import {
  StoreAnalyticsAndForecastPages,
  StoreProcurementPages,
  StoreStaffAndSettingsPages,
} from './pages/store/StoreProcurementAndAnalyticsPages.tsx';
import { WholesalerPortalPages } from './pages/wholesaler/WholesalerPages.tsx';
import { AdminPortalPages } from './pages/admin/AdminPages.tsx';
import { NotificationsPage } from './pages/shared/NotificationsPage.tsx';

function getHashRoute(): string {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw || raw === '/') return '/discovery';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function defaultHomeForUser(user: PublicUser): string {
  switch (user.role) {
    case 'store_owner':
    case 'store_employee':
    case 'pharmacist':
      return '/ops/store/dashboard';
    case 'wholesaler':
      return '/wholesaler/dashboard';
    case 'admin':
      return '/admin/dashboard';
    default:
      return '/patient/dashboard';
  }
}

export default function App() {
  const [route, setRoute] = useState<string>(() => getHashRoute());
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const navigate = useCallback((nextRoute: string) => {
    const clean = nextRoute.startsWith('/') ? nextRoute : `/${nextRoute}`;
    if (window.location.hash !== `#${clean}`) {
      window.location.hash = `#${clean}`;
    } else {
      setRoute(clean);
    }
    if (!clean.includes('#how-pickup-works')) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      setTimeout(() => {
        document.getElementById('how-pickup-works')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  }, []);

  const refreshUnreadNotifications = useCallback(async (activeUser: PublicUser | null) => {
    if (!activeUser) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setUnreadNotifications(res.notifications.filter((n) => !n.read).length);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(getHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    apiFetch<{ user: PublicUser | null }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        refreshUnreadNotifications(res.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [refreshUnreadNotifications]);

  async function handleSignOut() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setUnreadNotifications(0);
    navigate('/discovery');
  }

  function handleAuthSuccess(authedUser: PublicUser) {
    setUser(authedUser);
    refreshUnreadNotifications(authedUser);
    navigate(defaultHomeForUser(authedUser));
  }

  const [pathnamePart, queryPart = ''] = route.split('?');
  const pathname = pathnamePart.split('#')[0] || '/discovery';
  const searchParams = new URLSearchParams(queryPart);

  const isStoreRole =
    user?.role === 'store_owner' || user?.role === 'store_employee' || user?.role === 'pharmacist';

  function renderUnauthorized(expected: string) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center flex flex-col items-center gap-4">
        <span className="material-symbols-outlined text-[40px] text-light-error" aria-hidden="true">
          lock
        </span>
        <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
          {user ? 'Insufficient role permissions' : 'Sign in required'}
        </h1>
        <p className="text-[14px] text-light-on-surface-variant">
          {user
            ? `Your active role (${user.role}) does not have access to ${expected}.`
            : `Sign in with an authorized ${expected} account to access this workspace.`}
        </p>
        <div className="flex gap-3">
          {!user && (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
            >
              Sign in
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/discovery')}
            className="px-5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-semibold"
          >
            Back to public search
          </button>
        </div>
      </div>
    );
  }

  function renderView() {
    // Public Routes
    if (pathname === '/' || pathname === '/discovery') {
      return <DiscoveryPage defaultPin={user?.preferredPin} onNavigate={navigate} />;
    }
    if (pathname === '/search') {
      return (
        <SearchResultsPage
          initialQuery={searchParams.get('q') || 'Metformin 500 mg'}
          initialLocation={searchParams.get('location') || user?.preferredPin || 'Bengaluru · PIN 560038'}
          onNavigate={navigate}
        />
      );
    }
    if (pathname.startsWith('/medicine/')) {
      const medId = decodeURIComponent(pathname.slice('/medicine/'.length));
      return (
        <MedicineDetailsPage
          medicineId={medId}
          user={user}
          onUserUpdated={setUser}
          onNavigate={navigate}
        />
      );
    }
    if (pathname.startsWith('/compare/')) {
      const medId = decodeURIComponent(pathname.slice('/compare/'.length));
      return <PriceComparisonPage medicineId={medId} onNavigate={navigate} />;
    }
    if (pathname.startsWith('/store/') && !pathname.startsWith('/ops/store')) {
      const storeId = decodeURIComponent(pathname.slice('/store/'.length));
      return (
        <StoreProfilePage
          storeId={storeId}
          user={user}
          onUserUpdated={setUser}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/login') {
      return <LoginPage onNavigate={navigate} onAuthSuccess={handleAuthSuccess} />;
    }
    if (pathname === '/register') {
      return <RegisterPage onNavigate={navigate} onAuthSuccess={handleAuthSuccess} />;
    }
    if (pathname === '/partner-apply') {
      return <PartnerApplicationPage onNavigate={navigate} />;
    }
    if (pathname === '/recovery') {
      return <AccountRecoveryPage onNavigate={navigate} />;
    }
    if (pathname === '/help') {
      return <HelpIssueReportPage prefilledRef={searchParams.get('ref') || ''} />;
    }

    // Protected routes wait until auth check completes before rendering private surfaces
    if (!authChecked) {
      return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <div className="h-40 rounded-lg bg-light-surface-container-low animate-pulse" />
        </div>
      );
    }

    if (pathname === '/notifications') {
      if (!user) return renderUnauthorized('registered');
      return <NotificationsPage onUnreadCountChange={() => refreshUnreadNotifications(user)} />;
    }

    // Patient Portal
    if (pathname.startsWith('/patient')) {
      if (!user || user.role !== 'patient') return renderUnauthorized('patient');
      if (pathname === '/patient/settings') {
        return <PatientSettingsPage user={user} onUserUpdated={setUser} onSignedOut={handleSignOut} />;
      }
      return <PatientDashboardPage user={user} onNavigate={navigate} onUserUpdated={setUser} />;
    }

    // Store Portal
    if (pathname.startsWith('/ops/store')) {
      if (!user || !isStoreRole) return renderUnauthorized('store operations');

      if (pathname === '/ops/store/dashboard') {
        return <StoreDashboardPage user={user} onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/inventory') {
        return <StoreInventoryListPage user={user} onNavigate={navigate} />;
      }
      if (pathname.startsWith('/ops/store/batches/')) {
        const batchId = decodeURIComponent(pathname.slice('/ops/store/batches/'.length));
        return <StoreAddEditBatchPage user={user} batchId={batchId} onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/movements') {
        return <StoreMovementsPage user={user} onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/adjustments') {
        return <StoreAdjustmentsAndExpiryPage user={user} mode="adjustments" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/expiry') {
        return <StoreAdjustmentsAndExpiryPage user={user} mode="expiry" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/reorder') {
        return <StoreAdjustmentsAndExpiryPage user={user} mode="reorder" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/billing') {
        return <StoreCounterBillingPage user={user} onNavigate={navigate} />;
      }
      if (pathname.startsWith('/ops/store/invoices/')) {
        const invoiceId = decodeURIComponent(pathname.slice('/ops/store/invoices/'.length));
        return <StoreInvoiceDetailPage user={user} invoiceId={invoiceId} onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/sales' || pathname === '/ops/store/returns') {
        return <StoreSalesHistoryPage user={user} onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/suppliers') {
        return <StoreProcurementPages user={user} tab="suppliers" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/wholesale-catalog') {
        return <StoreProcurementPages user={user} tab="catalog" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/po/new') {
        return (
          <StoreProcurementPages
            user={user}
            tab="po-builder"
            prefillMedId={searchParams.get('medicineId') || undefined}
            prefillQty={searchParams.get('qty') ? Number(searchParams.get('qty')) : undefined}
            onNavigate={navigate}
          />
        );
      }
      if (pathname === '/ops/store/po') {
        return <StoreProcurementPages user={user} tab="po-history" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/receiving') {
        return (
          <StoreProcurementPages
            user={user}
            tab="receiving"
            preselectedPoId={searchParams.get('poId') || undefined}
            onNavigate={navigate}
          />
        );
      }
      if (pathname === '/ops/store/analytics') {
        return <StoreAnalyticsAndForecastPages user={user} tab="analytics" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/forecast') {
        return <StoreAnalyticsAndForecastPages user={user} tab="forecast" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/staff') {
        return <StoreStaffAndSettingsPages user={user} tab="staff" onNavigate={navigate} />;
      }
      if (pathname === '/ops/store/settings') {
        return <StoreStaffAndSettingsPages user={user} tab="settings" onNavigate={navigate} />;
      }
      return <StoreDashboardPage user={user} onNavigate={navigate} />;
    }

    // Wholesaler Portal
    if (pathname.startsWith('/wholesaler')) {
      if (!user || user.role !== 'wholesaler') return renderUnauthorized('wholesaler');
      if (pathname === '/wholesaler/catalog') {
        return <WholesalerPortalPages user={user} tab="catalog" onNavigate={navigate} />;
      }
      if (pathname === '/wholesaler/orders') {
        return <WholesalerPortalPages user={user} tab="orders" onNavigate={navigate} />;
      }
      if (pathname.startsWith('/wholesaler/orders/')) {
        const orderId = decodeURIComponent(pathname.slice('/wholesaler/orders/'.length));
        return <WholesalerPortalPages user={user} tab="order-detail" selectedOrderId={orderId} onNavigate={navigate} />;
      }
      if (pathname === '/wholesaler/dispatch') {
        return <WholesalerPortalPages user={user} tab="dispatch" onNavigate={navigate} />;
      }
      if (pathname === '/wholesaler/reports') {
        return <WholesalerPortalPages user={user} tab="reports" onNavigate={navigate} />;
      }
      return <WholesalerPortalPages user={user} tab="dashboard" onNavigate={navigate} />;
    }

    // Admin Portal
    if (pathname.startsWith('/admin')) {
      if (!user || user.role !== 'admin') return renderUnauthorized('platform admin');
      if (pathname === '/admin/approvals') {
        return <AdminPortalPages tab="approvals" onNavigate={navigate} />;
      }
      if (pathname === '/admin/participants') {
        return <AdminPortalPages tab="participants" onNavigate={navigate} />;
      }
      if (pathname === '/admin/catalog') {
        return <AdminPortalPages tab="catalog" onNavigate={navigate} />;
      }
      if (pathname === '/admin/issues') {
        return <AdminPortalPages tab="issues" onNavigate={navigate} />;
      }
      if (pathname === '/admin/audit') {
        return <AdminPortalPages tab="audit" onNavigate={navigate} />;
      }
      return <AdminPortalPages tab="dashboard" onNavigate={navigate} />;
    }

    return <DiscoveryPage defaultPin={user?.preferredPin} onNavigate={navigate} />;
  }

  return (
    <AppShell
      user={user}
      currentRoute={pathname}
      unreadNotifications={unreadNotifications}
      onNavigate={navigate}
      onSignOut={handleSignOut}
    >
      {renderView()}
    </AppShell>
  );
}
