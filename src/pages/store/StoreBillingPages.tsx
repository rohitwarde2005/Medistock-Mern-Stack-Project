import React, { useEffect, useState } from 'react';
import { apiFetch, downloadCsv } from '../../lib/api.ts';
import { classificationLabel, formatInr, formatIstTimestamp, newOperationKey } from '../../lib/format.ts';
import type { Batch, CanonicalMedicine, PublicUser, SaleInvoice } from '../../types/medistock.ts';
import { StoreSubnav } from './StoreInventoryPages.tsx';

interface EnrichedBatch extends Batch {
  medicine?: CanonicalMedicine;
  daysToExpiry: number;
  isExpired: boolean;
}

export function StoreCounterBillingPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
}) {
  const [batches, setBatches] = useState<EnrichedBatch[]>([]);
  const [medicines, setMedicines] = useState<CanonicalMedicine[]>([]);
  const [cart, setCart] = useState<Array<{ medicineId: string; quantity: number }>>([
    { medicineId: 'MED-1042', quantity: 2 },
  ]);
  const [discount, setDiscount] = useState('0');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi'>('cash');
  const [paymentStatus, setPaymentStatus] = useState<'confirmed' | 'pending' | 'failed'>('confirmed');
  const [paymentReference, setPaymentReference] = useState('');
  const [offlineRxConfirmed, setOfflineRxConfirmed] = useState(false);
  const [pharmacistVerifiedBy, setPharmacistVerifiedBy] = useState(
    user.role === 'pharmacist' || user.role === 'store_owner' ? user.name : 'Dr. Kavita Nair'
  );
  const [opKey, setOpKey] = useState(() => newOperationKey('sale'));
  const [error, setError] = useState('');
  const [createdInvoice, setCreatedInvoice] = useState<SaleInvoice | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadStock() {
    const res = await apiFetch<{ batches: EnrichedBatch[]; medicines: CanonicalMedicine[] }>('/api/store/inventory');
    setBatches(res.batches);
    setMedicines(res.medicines);
  }

  useEffect(() => {
    loadStock().catch(() => {});
  }, []);

  const sellableSummary = (medicineId: string) => {
    const eligible = batches
      .filter((b) => b.medicineId === medicineId && b.status === 'sellable' && b.quantity > 0 && !b.isExpired)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const totalQty = eligible.reduce((s, b) => s + b.quantity, 0);
    const price = eligible[0]?.sellingPrice ?? 0;
    const firstLot = eligible[0]?.lotNumber ?? 'No eligible lot';
    return { totalQty, price, firstLot };
  };

  const requiresRxCheck = cart.some((item) => {
    const med = medicines.find((m) => m.id === item.medicineId);
    return med && med.classification !== 'otc';
  });

  const subtotal = cart.reduce((sum, item) => {
    const info = sellableSummary(item.medicineId);
    return sum + info.price * Math.max(0, item.quantity);
  }, 0);
  const discountNum = Math.max(0, Math.min(subtotal, Number(discount || 0)));
  const total = Math.max(0, subtotal - discountNum);

  async function handleFinalize(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ invoice: SaleInvoice; message?: string }>('/api/store/sales', {
        method: 'POST',
        body: JSON.stringify({
          items: cart,
          discount: discountNum,
          paymentMode,
          paymentStatus,
          paymentReference,
          offlineRxConfirmed,
          pharmacistVerifiedBy,
          idempotencyKey: opKey,
        }),
      });
      setCreatedInvoice(res.invoice);
      setOpKey(newOperationKey('sale'));
      await loadStock();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process counter bill.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/billing" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="font-mono text-[12px] text-light-on-surface-variant">POS · FR-SAL-01 TO FR-SAL-04</span>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Counter billing</h1>
            <p className="text-[14px] text-light-on-surface-variant">
              FEFO batches are allocated automatically. Flagged or unknown-classification medicines require offline pharmacist confirmation before finalization.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/ops/store/sales')}
            className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-semibold"
          >
            View sales history
          </button>
        </div>

        {createdInvoice && (
          <div className="bg-success-container text-on-success-container rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-[18px] font-semibold">
                {createdInvoice.status === 'draft'
                  ? `Saved unpaid draft ${createdInvoice.id} (payment ${createdInvoice.paymentStatus})`
                  : `Bill ${createdInvoice.id} finalized · ${formatInr(createdInvoice.total)}`}
              </h2>
              <p className="text-[13px]">
                {createdInvoice.status === 'draft'
                  ? 'No stock was deducted because external payment is not yet confirmed.'
                  : 'Stock deducted atomically via FEFO and appended to ledger.'}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => onNavigate(`/ops/store/invoices/${createdInvoice.id}`)}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
              >
                Open printable invoice
              </button>
              <button
                type="button"
                onClick={() => setCreatedInvoice(null)}
                className="px-3 py-2 rounded bg-light-surface-container-lowest text-light-on-surface text-[13px] font-semibold"
              >
                New bill
              </button>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px] font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleFinalize} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">Bill items (FEFO allocation)</h2>
              <button
                type="button"
                onClick={() => setCart((prev) => [...prev, { medicineId: 'MED-1051', quantity: 1 }])}
                className="px-3 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[12px] font-semibold"
              >
                + Add line
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {cart.map((line, idx) => {
                const med = medicines.find((m) => m.id === line.medicineId);
                const info = sellableSummary(line.medicineId);
                return (
                  <div
                    key={`${line.medicineId}-${idx}`}
                    className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <label className="sm:col-span-7 flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-light-on-surface">Medicine</span>
                        <select
                          value={line.medicineId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCart((prev) => prev.map((it, i) => (i === idx ? { ...it, medicineId: val } : it)));
                          }}
                          className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px]"
                        >
                          {medicines.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.packSize})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="sm:col-span-3 flex flex-col gap-1">
                        <span className="text-[12px] font-semibold text-light-on-surface">Qty (packs)</span>
                        <input
                          type="number"
                          min="1"
                          required
                          value={line.quantity}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value || 1));
                            setCart((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: val } : it)));
                          }}
                          className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono tabular-nums"
                        />
                      </label>

                      <div className="sm:col-span-2 flex justify-end">
                        {cart.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                            className="px-2.5 py-2 rounded text-[12px] font-semibold text-light-error hover:bg-light-error-container"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-light-on-surface-variant">
                      <span className="font-mono tabular-nums">
                        FEFO Lot: {info.firstLot} · Available: {info.totalQty} · Price: {formatInr(info.price)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-light-surface-container text-[11px] font-semibold">
                        {med ? classificationLabel(med.classification) : 'Check required'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {requiresRxCheck && (
              <div className="p-4 rounded bg-warning-container text-on-warning-container flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
                    verified_user
                  </span>
                  <div>
                    <span className="text-[13px] font-bold block">
                      Offline pharmacist prescription verification required (FR-SAL-02)
                    </span>
                    <span className="text-[12px]">
                      One or more medicines are Rx-restricted or unknown classification. No prescription image is uploaded or stored.
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={offlineRxConfirmed}
                      onChange={(e) => setOfflineRxConfirmed(e.target.checked)}
                      className="rounded border-light-outline text-light-primary"
                    />
                    Pharmacist verified Rx offline at counter
                  </label>
                  <input
                    type="text"
                    value={pharmacistVerifiedBy}
                    onChange={(e) => setPharmacistVerifiedBy(e.target.value)}
                    placeholder="Verifying pharmacist name"
                    className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] text-light-on-surface"
                  />
                </div>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
            <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
              External payment recording (FR-SAL-03)
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMode('cash')}
                className={`p-3 rounded border text-[13px] font-semibold ${
                  paymentMode === 'cash'
                    ? 'border-light-primary bg-light-surface-container-low text-light-primary'
                    : 'border-light-outline-variant text-light-on-surface'
                }`}
              >
                Cash at Counter
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('upi')}
                className={`p-3 rounded border text-[13px] font-semibold ${
                  paymentMode === 'upi'
                    ? 'border-light-primary bg-light-surface-container-low text-light-primary'
                    : 'border-light-outline-variant text-light-on-surface'
                }`}
              >
                External UPI / Online
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">Payment status</span>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px]"
                >
                  <option value="confirmed">Confirmed (Finalize bill)</option>
                  <option value="pending">Pending (Save draft)</option>
                  <option value="failed">Failed (Save unpaid draft)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">Discount (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono tabular-nums"
                />
              </label>
            </div>

            {paymentMode === 'upi' && (
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-light-on-surface">Masked UPI / external ref (optional)</span>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="UPI-****8192"
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                />
              </label>
            )}

            <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-2 text-[14px]">
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">Subtotal</span>
                <span className="font-mono tabular-nums">{formatInr(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">Discount</span>
                <span className="font-mono tabular-nums">-{formatInr(discountNum)}</span>
              </div>
              <div className="flex justify-between text-[18px] font-bold text-light-on-surface pt-2 border-t border-light-outline-variant">
                <span>Payable Total</span>
                <span className="font-mono tabular-nums">{formatInr(total)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container disabled:opacity-60"
            >
              {submitting
                ? 'Recording...'
                : paymentStatus === 'confirmed'
                ? 'Finalize bill & deduct FEFO stock'
                : 'Save unpaid draft (no stock deduction)'}
            </button>
          </section>
        </form>
      </div>
    </div>
  );
}

export function StoreInvoiceDetailPage({
  user,
  invoiceId,
  onNavigate,
}: {
  user: PublicUser;
  invoiceId: string;
  onNavigate: (route: string) => void;
}) {
  const [invoice, setInvoice] = useState<SaleInvoice | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadInvoice() {
    setLoading(true);
    try {
      const res = await apiFetch<{ sales: SaleInvoice[] }>('/api/store/sales');
      const found = res.sales.find((s) => s.id === invoiceId) || null;
      setInvoice(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invoice.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInvoice();
  }, [invoiceId]);

  async function handleReverse(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ invoice: SaleInvoice }>(`/api/store/sales/${invoiceId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setInvoice(res.invoice);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to void invoice.');
    }
  }

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/sales" onNavigate={onNavigate} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4 no-print">
          <button
            type="button"
            onClick={() => onNavigate('/ops/store/sales')}
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-light-primary hover:underline"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
            Back to sales history
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              print
            </span>
            Print invoice
          </button>
        </div>

        {error && (
          <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="h-64 rounded-lg bg-light-surface-container-low animate-pulse" />
        ) : !invoice ? (
          <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant">
            Invoice not found in your store.
          </div>
        ) : (
          <>
            <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-light-outline-variant">
                <div>
                  <h1 className="font-headline text-[24px] font-bold text-light-on-surface">{invoice.storeName}</h1>
                  <p className="text-[13px] text-light-on-surface-variant">{invoice.storeAddress}</p>
                  <p className="font-mono text-[12px] text-light-on-surface-variant">License: {invoice.storeLicense}</p>
                </div>
                <div className="sm:text-right">
                  <span className="font-mono text-[18px] font-bold text-light-on-surface block">{invoice.id}</span>
                  <span className="font-mono text-[12px] text-light-on-surface-variant block">
                    {formatIstTimestamp(invoice.createdAt)} IST
                  </span>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-light-surface-container text-[12px] font-semibold uppercase">
                    {invoice.status}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                      <th className="py-2.5">Medicine &amp; Pack</th>
                      <th className="py-2.5">Lot</th>
                      <th className="py-2.5 text-right">Qty</th>
                      <th className="py-2.5 text-right">Rate</th>
                      <th className="py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {invoice.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="py-3">
                          <span className="text-[14px] font-semibold block">{line.medicineName}</span>
                          <span className="text-[12px] text-light-on-surface-variant">{line.packSize}</span>
                        </td>
                        <td className="py-3 font-mono text-[13px]">{line.lotNumber}</td>
                        <td className="py-3 text-right font-mono text-[13px] tabular-nums">{line.quantity}</td>
                        <td className="py-3 text-right font-mono text-[13px] tabular-nums">{formatInr(line.unitPrice)}</td>
                        <td className="py-3 text-right font-mono text-[13px] font-semibold tabular-nums">
                          {formatInr(line.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-light-outline-variant">
                <div className="text-[13px] text-light-on-surface-variant flex flex-col gap-1">
                  <span>Cashier: {invoice.cashierName}</span>
                  <span>
                    Offline Rx check: {invoice.offlineRxConfirmed ? `Verified (${invoice.pharmacistVerifiedBy})` : 'Not required (OTC)'}
                  </span>
                  <span>
                    Payment: {invoice.paymentMode.toUpperCase()} · {invoice.paymentStatus}
                    {invoice.paymentReference ? ` (${invoice.paymentReference})` : ''}
                  </span>
                  {invoice.reversalReason && (
                    <span className="text-light-error font-semibold">Reversal reason: {invoice.reversalReason}</span>
                  )}
                </div>

                <div className="flex flex-col gap-1 sm:items-end text-[14px]">
                  <span className="font-mono tabular-nums">Subtotal: {formatInr(invoice.subtotal)}</span>
                  <span className="font-mono tabular-nums">Discount: -{formatInr(invoice.discount)}</span>
                  <span className="font-headline text-[20px] font-bold text-light-on-surface font-mono tabular-nums">
                    Total: {formatInr(invoice.total)}
                  </span>
                </div>
              </div>
            </section>

            {user.role === 'store_owner' && invoice.status === 'finalized' && (
              <section className="bg-light-surface-container-low rounded-lg p-6 border border-light-outline-variant no-print flex flex-col gap-3">
                <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">
                  Authorize void / customer return (FR-SAL-05)
                </h2>
                <p className="text-[13px] text-light-on-surface-variant">
                  Retains original bill, blocks duplicate reversals, and places returned stock into quarantine pending disposition.
                </p>
                <form onSubmit={handleReverse} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for reversal & payment refund..."
                    className="flex-1 px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded bg-light-error text-light-on-error text-[13px] font-semibold shrink-0"
                  >
                    Authorize return &amp; quarantine
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function StoreSalesHistoryPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
}) {
  const [sales, setSales] = useState<SaleInvoice[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ sales: SaleInvoice[] }>('/api/store/sales')
      .then((res) => setSales(res.sales))
      .finally(() => setLoading(false));
  }, []);

  const visible = sales.filter((s) => statusFilter === 'all' || s.status === statusFilter);

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/sales" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="font-mono text-[12px] text-light-on-surface-variant">FR-SAL-05 / FR-SAL-06</span>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Sales history &amp; returns</h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Tenant-scoped counter bills, external payment records, and authorized returns.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => downloadCsv('/api/store/sales/export.csv', 'medistock-sales-history.csv')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              Export sales CSV
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/billing')}
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
            >
              New counter bill
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {['all', 'finalized', 'draft', 'reversed'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 rounded-full text-[12px] font-semibold capitalize ${
                statusFilter === st
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Invoice</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Timestamp (IST)</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Cashier &amp; Rx Check</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Payment</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Total</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">Status</th>
                  <th className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      Loading sales history...
                    </td>
                  </tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      No bills match this filter.
                    </td>
                  </tr>
                ) : (
                  visible.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3.5 font-mono text-[13px] font-semibold">{s.id}</td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                        {formatIstTimestamp(s.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-[13px]">
                        <span className="block font-medium">{s.cashierName}</span>
                        <span className="text-[12px] text-light-on-surface-variant">
                          {s.pharmacistVerifiedBy ? `Rx check: ${s.pharmacistVerifiedBy}` : 'OTC sale'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] font-mono">
                        {s.paymentMode.toUpperCase()} · {s.paymentStatus}
                        {s.paymentReference ? ` (${s.paymentReference})` : ''}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] font-semibold tabular-nums">
                        {formatInr(s.total)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase ${
                            s.status === 'finalized'
                              ? 'bg-success-container text-on-success-container'
                              : s.status === 'reversed'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/ops/store/invoices/${s.id}`)}
                          className="text-[12px] font-semibold text-light-primary hover:underline"
                        >
                          View / Void
                        </button>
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
