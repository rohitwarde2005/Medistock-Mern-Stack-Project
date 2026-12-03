import React, { useEffect, useState } from 'react';
import { apiFetch, downloadCsv } from '../../lib/api.ts';
import { formatExpiryMonth, formatInr, formatIstTimestamp, formatVerifiedAgo } from '../../lib/format.ts';
import type {
  Batch,
  CanonicalMedicine,
  ForecastItem,
  Organization,
  PublicUser,
  PurchaseOrder,
  StockMovement,
} from '../../types/medistock.ts';

interface EnrichedBatch extends Batch {
  medicine?: CanonicalMedicine;
  daysToExpiry: number;
  isExpired: boolean;
}

interface StoreDashboardResponse {
  organization: Organization;
  metrics: {
    todayRevenue: number;
    billCount: number;
    sellableBatchCount: number;
    expiringCount: number;
    activePoCount: number;
    dispatchedPoCount: number;
    lastVerifiedHours: number;
  };
  expiringBatches: Array<Batch & { medicine?: CanonicalMedicine; daysRemaining: number }>;
  lowStockAlerts: Array<{ medicineId: string; medicineName: string; qty: number; threshold: number }>;
  incomingOrders: PurchaseOrder[];
}

export function StoreSubnav({
  user,
  currentRoute,
  onNavigate,
}: {
  user: PublicUser;
  currentRoute: string;
  onNavigate: (route: string) => void;
}) {
  const isOwner = user.role === 'store_owner';
  const links = [
    { label: 'Overview', route: '/ops/store/dashboard' },
    { label: 'Batches', route: '/ops/store/inventory' },
    { label: 'Adjust & Count', route: '/ops/store/adjustments', ownerOnly: true },
    { label: 'Expiry & Quarantine', route: '/ops/store/expiry', ownerOnly: true },
    { label: 'Low Stock & Reorder', route: '/ops/store/reorder' },
    { label: 'Ledger', route: '/ops/store/movements' },
    { label: 'Counter POS', route: '/ops/store/billing' },
    { label: 'Sales & Returns', route: '/ops/store/sales' },
    { label: 'Suppliers & POs', route: '/ops/store/po' },
    { label: 'Analytics & Forecast', route: '/ops/store/analytics' },
    { label: 'Staff & Settings', route: '/ops/store/staff', ownerOnly: true },
  ].filter((l) => !l.ownerOnly || isOwner);

  return (
    <div className="bg-light-surface-container-low border-b border-light-outline-variant no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto py-2">
        {links.map((item) => {
          const active =
            currentRoute === item.route ||
            (item.route === '/ops/store/po' &&
              (currentRoute.startsWith('/ops/store/suppliers') ||
                currentRoute.startsWith('/ops/store/wholesale-catalog') ||
                currentRoute.startsWith('/ops/store/receiving'))) ||
            (item.route === '/ops/store/analytics' && currentRoute.startsWith('/ops/store/forecast')) ||
            (item.route === '/ops/store/staff' && currentRoute.startsWith('/ops/store/settings'));
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`px-3 py-1.5 rounded text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function StoreDashboardPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
}) {
  const [data, setData] = useState<StoreDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiFetch<StoreDashboardResponse>('/api/store/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load store dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/dashboard" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Store overview</h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Live batch health, counter sales, and wholesale purchase orders for{' '}
              {data?.organization.name || user.tenantName || 'your pharmacy'}.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/billing')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                point_of_sale
              </span>
              New counter bill
            </button>
            {user.role === 'store_owner' && (
              <button
                type="button"
                onClick={() => onNavigate('/ops/store/batches/new')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant text-[14px] font-semibold hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add_box
                </span>
                Add batch
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px]">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-lg bg-light-surface-container-low animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface-variant">Finalized counter sales</span>
                <span className="font-headline text-[24px] font-semibold text-light-on-surface tabular-nums">
                  {formatInr(data.metrics.todayRevenue)}
                </span>
                <span className="text-[12px] text-light-secondary tabular-nums">
                  {data.metrics.billCount} finalized bills · Cash &amp; UPI
                </span>
              </article>

              <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface-variant">Sellable batches</span>
                <span className="font-headline text-[24px] font-semibold text-light-on-surface tabular-nums">
                  {data.metrics.sellableBatchCount} lots
                </span>
                <span className="text-[12px] text-light-on-surface-variant">
                  Last verified {formatVerifiedAgo(data.metrics.lastVerifiedHours)}
                </span>
              </article>

              <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface-variant">Expiring within 30 days</span>
                <span className="font-headline text-[24px] font-semibold text-light-primary tabular-nums">
                  {data.metrics.expiringCount} batch{data.metrics.expiringCount === 1 ? '' : 'es'}
                </span>
                <span className="text-[12px] text-light-on-surface-variant">Requires review or quarantine</span>
              </article>

              <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface-variant">Active purchase orders</span>
                <span className="font-headline text-[24px] font-semibold text-light-on-surface tabular-nums">
                  {data.metrics.activePoCount} open PO{data.metrics.activePoCount === 1 ? '' : 's'}
                </span>
                <span className="text-[12px] text-light-on-surface-variant tabular-nums">
                  {data.metrics.dispatchedPoCount} dispatched · Ready for receipt
                </span>
              </article>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
                    Low stock &amp; expiry alerts
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/ops/store/reorder')}
                    className="text-[12px] font-semibold text-light-primary hover:underline"
                  >
                    Review reorder
                  </button>
                </div>
                <div className="flex flex-col gap-3">
                  {data.expiringBatches.map((b) => (
                    <div
                      key={b.id}
                      className="bg-light-surface-container-low rounded p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[15px] font-semibold text-light-on-surface block">
                          {b.medicine?.name || b.medicineId} (Lot {b.lotNumber})
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant tabular-nums">
                          Expires in {b.daysRemaining} days · {b.quantity} packs remaining
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container text-[12px] font-semibold shrink-0">
                        Expiry
                      </span>
                    </div>
                  ))}
                  {data.lowStockAlerts.map((alert) => (
                    <div
                      key={alert.medicineId}
                      className="bg-light-surface-container-low rounded p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-[15px] font-semibold text-light-on-surface block">
                          {alert.medicineName}
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant tabular-nums">
                          {alert.qty} left · Below {alert.threshold}-pack threshold
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container text-[12px] font-semibold shrink-0">
                        Low Stock
                      </span>
                    </div>
                  ))}
                  {data.expiringBatches.length === 0 && data.lowStockAlerts.length === 0 && (
                    <p className="text-[14px] text-light-on-surface-variant">
                      No active expiry or low-stock alerts right now.
                    </p>
                  )}
                </div>
              </section>

              <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
                    Incoming wholesale orders
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/ops/store/po')}
                    className="text-[12px] font-semibold text-light-primary hover:underline"
                  >
                    Open procurement
                  </button>
                </div>
                {data.incomingOrders.length === 0 ? (
                  <p className="text-[14px] text-light-on-surface-variant">No active wholesale POs.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {data.incomingOrders.map((po) => (
                      <div
                        key={po.id}
                        className="bg-light-surface-container-low rounded p-4 flex items-center justify-between gap-3"
                      >
                        <div>
                          <span className="font-mono text-[13px] font-semibold text-light-on-surface block">
                            {po.id} · {po.supplierName}
                          </span>
                          <span className="text-[12px] text-light-on-surface-variant tabular-nums">
                            {po.lines.length} line(s) · Total {formatInr(po.totalAmount)} · Status: {po.status}
                          </span>
                        </div>
                        {po.status === 'dispatched' && user.role === 'store_owner' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate(`/ops/store/receiving?poId=${po.id}`)}
                            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold shrink-0"
                          >
                            Receive goods
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate('/ops/store/po')}
                            className="px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[12px] font-semibold shrink-0"
                          >
                            Track PO
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function StoreInventoryListPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
}) {
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);
  const [filter, setFilter] = useState<'all' | 'sellable' | 'expiring' | 'quarantined'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiFetch<{ batches: EnrichedBatch[] }>('/api/store/inventory')
      .then((res) => setBatches(res.batches))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load batches.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = batches.filter((b) => {
    if (filter === 'sellable' && !(b.status === 'sellable' && b.quantity > 0 && !b.isExpired)) return false;
    if (filter === 'expiring' && !(b.daysToExpiry <= 30 && !b.isExpired && b.status === 'sellable')) return false;
    if (filter === 'quarantined' && !(b.status === 'quarantined' || b.quarantinedQuantity > 0 || b.isExpired)) {
      return false;
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const hay = `${b.medicine?.name || ''} ${b.lotNumber} ${b.medicineId}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const statusChip = (b: EnrichedBatch) => {
    if (b.status === 'disposed') {
      return <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold">Disposed</span>;
    }
    if (b.isExpired || b.status === 'quarantined') {
      return <span className="px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container text-[12px] font-semibold">{b.isExpired ? 'Expired / Quarantined' : 'Quarantined'}</span>;
    }
    if (b.daysToExpiry <= 30) {
      return <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container text-[12px] font-semibold">Expiring {b.daysToExpiry}d</span>;
    }
    if (b.quantity === 0 || b.status === 'depleted') {
      return <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-[12px] font-semibold">Depleted</span>;
    }
    return <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold">Sellable</span>;
  };

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/inventory" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Batch inventory</h1>
            <p className="text-[14px] text-light-on-surface-variant">
              FEFO-ordered batches. Expired and quarantined lots are automatically excluded from public search and counter billing.
            </p>
          </div>
          {user.role === 'store_owner' && (
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/batches/new')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              Add batch
            </button>
          )}
        </div>

        <div className="bg-light-surface-container-low rounded-lg p-4 border border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All batches (${batches.length})` },
              { id: 'sellable', label: 'Sellable' },
              { id: 'expiring', label: 'Expiring <30d' },
              { id: 'quarantined', label: 'Quarantined / Expired' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id as typeof filter)}
                className={`px-3.5 py-2 rounded-full text-[12px] font-semibold transition-colors ${
                  filter === chip.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search medicine or lot..."
            className="w-full sm:w-72 px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
          />
        </div>

        {error && (
          <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px]">
            {error}
          </div>
        )}

        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Medicine &amp; Pack</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant whitespace-nowrap">Batch Lot</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant whitespace-nowrap">Expiry</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right whitespace-nowrap">Sellable Qty</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right whitespace-nowrap">Selling Price</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant whitespace-nowrap">Status</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      Loading FEFO batches...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      No batches match this filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((b) => (
                    <tr key={b.id} className="hover:bg-light-surface-container-low/50">
                      <td className="px-4 py-3.5">
                        <span className="text-[14px] font-semibold text-light-on-surface block">
                          {b.medicine ? `${b.medicine.name} (${b.medicine.packSize})` : b.medicineId}
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant">
                          {b.medicine?.dosageForm} · Threshold {b.threshold}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px] text-light-on-surface whitespace-nowrap">
                        {b.lotNumber}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px] text-light-on-surface whitespace-nowrap tabular-nums">
                        {formatExpiryMonth(b.expiryDate)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] text-light-on-surface tabular-nums whitespace-nowrap">
                        {b.quantity} packs
                        {b.quarantinedQuantity > 0 && (
                          <span className="block text-[11px] text-light-error">
                            +{b.quarantinedQuantity} quarantined
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] text-light-on-surface tabular-nums whitespace-nowrap">
                        {formatInr(b.sellingPrice)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">{statusChip(b)}</td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {user.role === 'store_owner' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate(`/ops/store/batches/${b.id}`)}
                            className="text-[12px] font-semibold text-light-primary hover:underline"
                          >
                            Edit / Adjust
                          </button>
                        ) : (
                          <span className="text-[12px] text-light-on-surface-variant">Read only</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

export function StoreAddEditBatchPage({
  user,
  batchId,
  onNavigate,
}: {
  user: PublicUser;
  batchId?: string;
  onNavigate: (route: string) => void;
}) {
  const isEdit = Boolean(batchId && batchId !== 'new');
  const [medicines, setMedicines] = useState<CanonicalMedicine[]>([]);
  const [medicineId, setMedicineId] = useState('MED-1042');
  const [lotNumber, setLotNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('2028-08');
  const [quantity, setQuantity] = useState('50');
  const [costPrice, setCostPrice] = useState('31.50');
  const [sellingPrice, setSellingPrice] = useState('42.00');
  const [threshold, setThreshold] = useState('25');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ batches: EnrichedBatch[]; medicines: CanonicalMedicine[] }>('/api/store/inventory')
      .then((res) => {
        setMedicines(res.medicines);
        if (isEdit) {
          const found = res.batches.find((b) => b.id === batchId);
          if (found) {
            setMedicineId(found.medicineId);
            setLotNumber(found.lotNumber);
            setExpiryDate(found.expiryDate.slice(0, 7));
            setQuantity(String(found.quantity));
            setCostPrice(String(found.costPrice));
            setSellingPrice(String(found.sellingPrice));
            setThreshold(String(found.threshold));
          }
        }
      })
      .catch(() => {});
  }, [batchId, isEdit]);

  if (user.role !== 'store_owner') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="p-6 rounded-lg bg-light-error-container text-light-on-error-container">
          Only an approved Store Owner may add or modify batches (FR-INV-01).
        </div>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (isEdit) {
        await apiFetch(`/api/store/batches/${batchId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            expiryDate,
            costPrice: Number(costPrice),
            sellingPrice: Number(sellingPrice),
            threshold: Number(threshold),
          }),
        });
      } else {
        await apiFetch('/api/store/batches', {
          method: 'POST',
          body: JSON.stringify({
            medicineId,
            lotNumber,
            expiryDate,
            quantity: Number(quantity),
            costPrice: Number(costPrice),
            sellingPrice: Number(sellingPrice),
            threshold: Number(threshold),
          }),
        });
      }
      onNavigate('/ops/store/inventory');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save batch.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/inventory" onNavigate={onNavigate} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <button
          type="button"
          onClick={() => onNavigate('/ops/store/inventory')}
          className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-light-primary hover:underline w-fit"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
          Back to inventory list
        </button>

        <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[12px] text-light-on-surface-variant">FR-INV-01 · CATALOG-LINKED BATCH</span>
            <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
              {isEdit ? `Update batch ${lotNumber}` : 'Add medicine batch'}
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Expired batches are blocked from entering sellable stock. Quantities and thresholds must be non-negative.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Canonical medicine</span>
              <select
                disabled={isEdit}
                value={medicineId}
                onChange={(e) => setMedicineId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface disabled:bg-light-surface-container-low"
              >
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.dosageForm} · {m.packSize}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Batch / Lot number</span>
                <input
                  type="text"
                  required
                  disabled={isEdit}
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  placeholder="LOT-26A99"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface disabled:bg-light-surface-container-low"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Expiry month</span>
                <input
                  type="month"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {!isEdit && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-light-on-surface">Quantity (packs)</span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                  />
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Purchase cost (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Selling price (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Low-stock threshold</span>
                <input
                  type="number"
                  min="0"
                  required
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => onNavigate('/ops/store/inventory')}
                className="px-4 py-2.5 rounded bg-light-surface-container-low text-light-on-surface text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
              >
                {saving ? 'Saving...' : 'Save batch to inventory'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

export function StoreMovementsPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
}) {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [typeFilter, setTypeFilter] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ movements: StockMovement[] }>('/api/store/movements')
      .then((res) => setMovements(res.movements))
      .finally(() => setLoading(false));
  }, []);

  const visible = movements.filter((m) => {
    if (typeFilter !== 'all' && m.type !== typeFilter) return false;
    if (q.trim()) {
      const term = q.trim().toLowerCase();
      return (
        m.medicineLabel.toLowerCase().includes(term) ||
        m.lotNumber.toLowerCase().includes(term) ||
        m.referenceId.toLowerCase().includes(term) ||
        m.actorName.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const receiptsTotal = movements.filter((m) => m.type === 'receipt').reduce((s, m) => s + m.delta, 0);
  const flaggedCount = movements.filter((m) => m.type === 'quarantine' || m.type === 'adjustment').length;

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/movements" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[12px] text-light-on-surface-variant">LEDGER · FR-INV-02</span>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Batch movement history</h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Append-only stock ledger for receipts, FEFO counter sales, returns, physical count adjustments, and quarantined lots.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `/api/store/movements/export.csv?type=${encodeURIComponent(typeFilter)}&q=${encodeURIComponent(q)}`,
                'medistock-batch-movements.csv'
              )
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low text-[14px] font-semibold"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              download
            </span>
            Export scoped CSV
          </button>
        </div>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface-variant">Recorded movements</span>
            <span className="font-headline text-[24px] font-semibold text-light-on-surface tabular-nums">
              {movements.length} entries
            </span>
            <span className="text-[12px] text-light-on-surface-variant">0 negative-stock events · Idempotent ledger</span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface-variant">Receipts reconciled</span>
            <span className="font-headline text-[24px] font-semibold text-light-secondary tabular-nums">
              +{receiptsTotal} packs
            </span>
            <span className="text-[12px] text-light-on-surface-variant">Verified lot &amp; expiry entries</span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface-variant">Quarantine &amp; adjustments</span>
            <span className="font-headline text-[24px] font-semibold text-light-primary tabular-nums">
              {flaggedCount} entries
            </span>
            <span className="text-[12px] text-light-on-surface-variant">Excluded from public search &amp; FEFO billing</span>
          </article>
        </section>

        <section className="bg-light-surface-container-low rounded-lg p-4 border border-light-outline-variant flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${movements.length})` },
              { id: 'sale', label: 'Sale' },
              { id: 'receipt', label: 'Receipt' },
              { id: 'adjustment', label: 'Adjustment' },
              { id: 'quarantine', label: 'Quarantine' },
              { id: 'return', label: 'Return' },
              { id: 'disposal', label: 'Disposal' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id)}
                className={`px-3.5 py-2 rounded-full text-[12px] font-semibold transition-colors ${
                  typeFilter === chip.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by medicine, lot, or INV/PO..."
            className="w-full lg:w-80 px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
          />
        </section>

        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant whitespace-nowrap">Timestamp (IST)</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant whitespace-nowrap">Movement</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Medicine &amp; Batch Lot</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right whitespace-nowrap">Delta</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right whitespace-nowrap">Balance After</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Actor &amp; Reason / Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      Loading ledger entries...
                    </td>
                  </tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      No movements match your filters.
                    </td>
                  </tr>
                ) : (
                  visible.map((m) => (
                    <tr key={m.id} className="hover:bg-light-surface-container-low/50">
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <span className="font-mono text-[13px] text-light-on-surface tabular-nums block">
                          {formatIstTimestamp(m.timestamp)}
                        </span>
                        <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">{m.id}</span>
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface text-[12px] font-semibold capitalize">
                          {m.type}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="text-[14px] font-semibold text-light-on-surface block">{m.medicineLabel}</span>
                        <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                          Lot {m.lotNumber} · Exp {formatExpiryMonth(m.expiryDate)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                        <span className={m.delta >= 0 ? 'text-light-secondary font-semibold' : 'text-light-on-surface'}>
                          {m.delta > 0 ? `+${m.delta}` : m.delta}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right font-mono text-[13px] text-light-on-surface tabular-nums whitespace-nowrap">
                        {m.balanceAfter}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="text-[13px] font-semibold text-light-on-surface block">
                          {m.actorName} ({m.actorRole})
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant">{m.reason}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

export function StoreAdjustmentsAndExpiryPage({
  user,
  mode,
  onNavigate,
}: {
  user: PublicUser;
  mode: 'adjustments' | 'expiry' | 'reorder';
  onNavigate: (route: string) => void;
}) {
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);
  const [forecasts, setForecasts] = useState<ForecastItem[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [action, setAction] = useState<'reconcile' | 'quarantine' | 'dispose'>('reconcile');
  const [countedQuantity, setCountedQuantity] = useState('');
  const [moveQty, setMoveQty] = useState('');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    try {
      const [inv, ana] = await Promise.all([
        apiFetch<{ batches: EnrichedBatch[] }>('/api/store/inventory'),
        apiFetch<{ forecasts: ForecastItem[] }>('/api/store/analytics'),
      ]);
      setBatches(inv.batches);
      setForecasts(ana.forecasts);
      if (inv.batches.length > 0 && !selectedBatchId) {
        setSelectedBatchId(inv.batches[0].id);
        setCountedQuantity(String(inv.batches[0].quantity));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load store stock data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
  }, [mode]);

  async function handleAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/store/batches/${selectedBatchId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          countedQuantity: action === 'reconcile' ? Number(countedQuantity) : undefined,
          quantity: action === 'quarantine' ? Number(moveQty) : undefined,
          reason,
        }),
      });
      setFeedback('Adjustment recorded in append-only stock ledger.');
      setReason('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed.');
    }
  }

  async function quickBatchAction(batch: EnrichedBatch, targetAction: 'quarantine' | 'dispose') {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/store/batches/${batch.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          action: targetAction,
          quantity: targetAction === 'quarantine' ? batch.quantity : undefined,
          reason:
            targetAction === 'quarantine'
              ? 'Near-expiry / quality hold quarantined by Owner'
              : 'Disposed per expiry quarantine compliance protocol',
        }),
      });
      setFeedback(`Lot ${batch.lotNumber} updated (${targetAction}).`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete action.');
    }
  }

  const routeMap = {
    adjustments: '/ops/store/adjustments',
    expiry: '/ops/store/expiry',
    reorder: '/ops/store/reorder',
  };

  if (mode !== 'reorder' && user.role !== 'store_owner') {
    return (
      <div>
        <StoreSubnav user={user} currentRoute={routeMap[mode]} onNavigate={onNavigate} />
        <div className="max-w-3xl mx-auto px-4 py-12">
          <div className="p-6 rounded-lg bg-light-error-container text-light-on-error-container">
            Only an approved Store Owner may authorize physical count reconciliations, quarantine holds, or disposals (FR-INV-04 / FR-INV-06).
          </div>
        </div>
      </div>
    );
  }

  const expiryOrQuarantined = batches.filter(
    (b) => (b.daysToExpiry <= 45 || b.status === 'quarantined' || b.quarantinedQuantity > 0 || b.isExpired) && b.status !== 'disposed'
  );

  return (
    <div>
      <StoreSubnav user={user} currentRoute={routeMap[mode]} onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        {feedback && (
          <div className="p-3.5 rounded bg-success-container text-on-success-container text-[13px] font-medium">
            {feedback}
          </div>
        )}
        {error && (
          <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
            {error}
          </div>
        )}

        {mode === 'adjustments' && (
          <>
            <div>
              <span className="font-mono text-[12px] text-light-on-surface-variant">FR-INV-04 · PHYSICAL COUNT RECONCILIATION</span>
              <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Stock adjustment &amp; cycle count</h1>
              <p className="text-[14px] text-light-on-surface-variant">
                Confirm counted shelf quantities or move damaged/expired units into quarantine. Every adjustment writes an immutable ledger entry with actor and reason.
              </p>
            </div>

            <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant max-w-3xl">
              <form onSubmit={handleAdjustment} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-light-on-surface">Select batch lot</span>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedBatchId(nextId);
                      const found = batches.find((b) => b.id === nextId);
                      if (found) setCountedQuantity(String(found.quantity));
                    }}
                    className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px]"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.medicine?.name || b.medicineId} · Lot {b.lotNumber} · System Qty: {b.quantity} ({b.status})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-semibold text-light-on-surface">Action</span>
                    <select
                      value={action}
                      onChange={(e) => setAction(e.target.value as typeof action)}
                      className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px]"
                    >
                      <option value="reconcile">Physical count reconciliation</option>
                      <option value="quarantine">Move sellable units to quarantine</option>
                      <option value="dispose">Dispose quarantined/expired units</option>
                    </select>
                  </label>

                  {action === 'reconcile' ? (
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12px] font-semibold text-light-on-surface">Counted shelf quantity</span>
                      <input
                        type="number"
                        min="0"
                        required
                        value={countedQuantity}
                        onChange={(e) => setCountedQuantity(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono"
                      />
                    </label>
                  ) : action === 'quarantine' ? (
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12px] font-semibold text-light-on-surface">Quantity to quarantine</span>
                      <input
                        type="number"
                        min="1"
                        required
                        value={moveQty}
                        onChange={(e) => setMoveQty(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono"
                      />
                    </label>
                  ) : null}
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold text-light-on-surface">Mandatory audit reason</span>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Monthly cycle count verified 148 strips on shelf"
                    className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px]"
                  />
                </label>

                <button
                  type="submit"
                  className="w-fit px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
                >
                  Record adjustment in ledger
                </button>
              </form>
            </section>
          </>
        )}

        {mode === 'expiry' && (
          <>
            <div>
              <span className="font-mono text-[12px] text-light-on-surface-variant">FR-INV-05 / FR-INV-06 · EXPIRY &amp; QUARANTINE</span>
              <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Expiry &amp; quarantine resolution</h1>
              <p className="text-[14px] text-light-on-surface-variant">
                Lots within 45 days of expiry or holding returned/expired units. Quarantined lots never appear in search or counter billing.
              </p>
            </div>

            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Medicine</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Lot</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Expiry</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Sellable</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Quarantined</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                          Loading expiry window...
                        </td>
                      </tr>
                    ) : expiryOrQuarantined.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                          No expiring or quarantined batches right now.
                        </td>
                      </tr>
                    ) : (
                      expiryOrQuarantined.map((b) => (
                        <tr key={b.id}>
                          <td className="px-4 py-3.5">
                            <span className="text-[14px] font-semibold text-light-on-surface block">
                              {b.medicine?.name || b.medicineId}
                            </span>
                            <span className="text-[12px] text-light-on-surface-variant">{b.medicine?.packSize}</span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[13px]">{b.lotNumber}</td>
                          <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums">
                            {formatExpiryMonth(b.expiryDate)}{' '}
                            <span className="text-[11px] text-light-error">
                              ({b.isExpired ? 'Expired' : `${b.daysToExpiry}d`})
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">{b.quantity}</td>
                          <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums text-light-error">
                            {b.quarantinedQuantity}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex gap-2">
                              {b.quantity > 0 && (
                                <button
                                  type="button"
                                  onClick={() => quickBatchAction(b, 'quarantine')}
                                  className="px-3 py-1 rounded bg-warning-container text-on-warning-container text-[12px] font-semibold"
                                >
                                  Quarantine all
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => quickBatchAction(b, 'dispose')}
                                className="px-3 py-1 rounded bg-light-error-container text-light-on-error-container text-[12px] font-semibold"
                              >
                                Record disposal
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {mode === 'reorder' && (
          <>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <span className="font-mono text-[12px] text-light-on-surface-variant">FR-INT-03 · ADVISORY REORDER SUGGESTIONS</span>
                <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Low stock &amp; smart reorder</h1>
                <p className="text-[14px] text-light-on-surface-variant">
                  Formula: <span className="font-mono">max(0, lead-time demand + safety stock − sellable stock − confirmed inbound)</span>. Store Owner approves every PO separately.
                </p>
              </div>
              {user.role === 'store_owner' && (
                <button
                  type="button"
                  onClick={() => onNavigate('/ops/store/po/new')}
                  className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
                >
                  Open PO Builder
                </button>
              )}
            </div>

            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Medicine &amp; Pack</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Sellable</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Safety Stock</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Inbound PO</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Lead-Time Demand</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Suggested Reorder</th>
                      <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {forecasts.map((item) => (
                      <tr key={item.medicineId}>
                        <td className="px-4 py-3.5">
                          <span className="text-[14px] font-semibold text-light-on-surface block">{item.medicineName}</span>
                          <span className="text-[12px] text-light-on-surface-variant">
                            {item.packSize} · Lead time {item.leadTimeDays}d
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">{item.sellableStock}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">{item.safetyStock}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">{item.confirmedInbound}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">
                          {item.expectedLeadTimeDemand !== null ? item.expectedLeadTimeDemand : 'Manual threshold'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[14px] font-bold tabular-nums text-light-primary">
                          {item.suggestedReorderQty !== null
                            ? `${item.suggestedReorderQty} packs`
                            : item.sellableStock < item.safetyStock
                            ? `${item.safetyStock - item.sellableStock} (threshold)`
                            : '0 packs'}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {user.role === 'store_owner' && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  `/ops/store/po/new?medicineId=${item.medicineId}&qty=${
                                    item.suggestedReorderQty || Math.max(10, item.safetyStock - item.sellableStock)
                                  }`
                                )
                              }
                              className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                            >
                              Draft PO
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
