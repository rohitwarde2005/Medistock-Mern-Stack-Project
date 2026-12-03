import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatInr, formatIstTimestamp } from '../../lib/format.ts';
import type { CanonicalMedicine, Organization, PublicUser, PurchaseOrder, SupplierOffer } from '../../types/medistock.ts';

interface WholesalerDashboardData {
  organization: Organization;
  metrics: {
    activeOffers: number;
    pendingDecision: number;
    readyToDispatch: number;
    dispatchedCount: number;
    totalAssignedValue: number;
  };
  offers: SupplierOffer[];
  orders: PurchaseOrder[];
  medicines: CanonicalMedicine[];
}

export function WholesalerPortalPages({
  user,
  tab,
  selectedOrderId,
  onNavigate,
}: {
  user: PublicUser;
  tab: 'dashboard' | 'catalog' | 'orders' | 'order-detail' | 'dispatch' | 'reports';
  selectedOrderId?: string;
  onNavigate: (route: string) => void;
}) {
  const [data, setData] = useState<WholesalerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Catalog form
  const [medicineId, setMedicineId] = useState('MED-1042');
  const [bulkPrice, setBulkPrice] = useState('29.50');
  const [availableQty, setAvailableQty] = useState('500');
  const [minOrderQty, setMinOrderQty] = useState('20');
  const [leadTimeDays, setLeadTimeDays] = useState('2');

  // Order decision / dispatch
  const [decisionNote, setDecisionNote] = useState('');
  const [dispatchNote, setDispatchNote] = useState('Dispatched via Bengaluru Pharma Express');
  const [reviseQty, setReviseQty] = useState('');
  const [revisePrice, setRevisePrice] = useState('');

  async function reload() {
    setLoading(true);
    try {
      const res = await apiFetch<WholesalerDashboardData>('/api/wholesaler/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load wholesaler data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
  }, [tab, selectedOrderId]);

  async function handleCreateOffer(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/wholesaler/offers', {
        method: 'POST',
        body: JSON.stringify({
          medicineId,
          bulkPrice: Number(bulkPrice),
          availableQty: Number(availableQty),
          minOrderQty: Number(minOrderQty),
          leadTimeDays: Number(leadTimeDays),
        }),
      });
      setFeedback('Bulk offer added to wholesale catalog.');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add offer.');
    }
  }

  async function handleToggleOffer(offer: SupplierOffer) {
    setError('');
    try {
      await apiFetch(`/api/wholesaler/offers/${offer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: offer.status === 'active' ? 'inactive' : 'active' }),
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update offer.');
    }
  }

  async function handleOrderDecision(po: PurchaseOrder, decision: 'accept' | 'reject' | 'revise') {
    setError('');
    setFeedback('');
    try {
      const body: Record<string, unknown> = { decision, note: decisionNote };
      if (decision === 'revise' && po.lines[0]) {
        body.revisedLines = [
          {
            medicineId: po.lines[0].medicineId,
            agreedQty: reviseQty ? Number(reviseQty) : po.lines[0].agreedQty,
            unitPrice: revisePrice ? Number(revisePrice) : po.lines[0].unitPrice,
          },
        ];
      }
      await apiFetch(`/api/wholesaler/orders/${po.id}/decide`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setFeedback(`Purchase order ${po.id} updated (${decision}).`);
      setDecisionNote('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process PO decision.');
    }
  }

  async function handleDispatch(poId: string) {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/wholesaler/orders/${poId}/dispatch`, {
        method: 'POST',
        body: JSON.stringify({ dispatchNote }),
      });
      setFeedback(`Dispatch recorded for ${poId}.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch PO.');
    }
  }

  const activeOrder =
    (selectedOrderId && data?.orders.find((o) => o.id === selectedOrderId)) || data?.orders[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[12px] text-light-on-surface-variant">
            WHOLESALER PORTAL · {data?.organization.name || user.tenantName}
          </span>
          <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
            {tab === 'dashboard'
              ? 'Wholesaler overview'
              : tab === 'catalog'
              ? 'Wholesale catalog management'
              : tab === 'orders'
              ? 'Incoming store purchase orders'
              : tab === 'order-detail'
              ? `Order review · ${activeOrder?.id || ''}`
              : tab === 'dispatch'
              ? 'Dispatch management'
              : 'Assigned PO reports'}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'dashboard', label: 'Dashboard', route: '/wholesaler/dashboard' },
            { id: 'catalog', label: 'Catalog', route: '/wholesaler/catalog' },
            { id: 'orders', label: 'Incoming Orders', route: '/wholesaler/orders' },
            { id: 'dispatch', label: 'Dispatch', route: '/wholesaler/dispatch' },
            { id: 'reports', label: 'Reports', route: '/wholesaler/reports' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === item.id || (tab === 'order-detail' && item.id === 'orders')
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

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

      {loading || !data ? (
        <div className="h-48 rounded-lg bg-light-surface-container-low animate-pulse" />
      ) : (
        <>
          {tab === 'dashboard' && (
            <>
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Pending decisions</span>
                  <span className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
                    {data.metrics.pendingDecision} POs
                  </span>
                </article>
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Ready to dispatch</span>
                  <span className="font-headline text-[24px] font-bold text-light-secondary tabular-nums">
                    {data.metrics.readyToDispatch} POs
                  </span>
                </article>
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Active catalog offers</span>
                  <span className="font-headline text-[24px] font-bold tabular-nums">{data.metrics.activeOffers}</span>
                </article>
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Assigned PO value</span>
                  <span className="font-headline text-[24px] font-bold tabular-nums">
                    {formatInr(data.metrics.totalAssignedValue)}
                  </span>
                </article>
              </section>

              <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-[20px] font-semibold">Fulfillment queue</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/wholesaler/orders')}
                    className="text-[13px] font-semibold text-light-primary hover:underline"
                  >
                    View all orders
                  </button>
                </div>
                {data.orders.map((po) => (
                  <div
                    key={po.id}
                    className="p-4 rounded bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-mono text-[14px] font-bold block">
                        {po.id} · {po.buyerName}
                      </span>
                      <span className="text-[12px] text-light-on-surface-variant">
                        {po.lines.length} line(s) · {formatInr(po.totalAmount)} · Status: {po.status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/wholesaler/orders/${po.id}`)}
                      className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-[12px] font-semibold w-fit"
                    >
                      Inspect &amp; decide
                    </button>
                  </div>
                ))}
              </section>
            </>
          )}

          {tab === 'catalog' && (
            <div className="flex flex-col gap-6">
              <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant">
                <h2 className="font-headline text-[18px] font-semibold mb-4">Add bulk catalog offer (FR-PO-01)</h2>
                <form onSubmit={handleCreateOffer} className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">Canonical medicine</span>
                    <select
                      value={medicineId}
                      onChange={(e) => setMedicineId(e.target.value)}
                      className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                    >
                      {data.medicines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.packSize})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">Bulk price (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={bulkPrice}
                      onChange={(e) => setBulkPrice(e.target.value)}
                      className="px-3 py-2 rounded border border-light-outline-variant text-[13px] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">Available qty</span>
                    <input
                      type="number"
                      min="0"
                      required
                      value={availableQty}
                      onChange={(e) => setAvailableQty(e.target.value)}
                      className="px-3 py-2 rounded border border-light-outline-variant text-[13px] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">Min order</span>
                    <input
                      type="number"
                      min="1"
                      required
                      value={minOrderQty}
                      onChange={(e) => setMinOrderQty(e.target.value)}
                      className="px-3 py-2 rounded border border-light-outline-variant text-[13px] font-mono"
                    />
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
                  >
                    Publish offer
                  </button>
                </form>
              </section>

              <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                        <th className="px-4 py-3">Medicine &amp; Pack</th>
                        <th className="px-4 py-3 text-right">Bulk Price</th>
                        <th className="px-4 py-3 text-right">Available</th>
                        <th className="px-4 py-3 text-right">Reserved</th>
                        <th className="px-4 py-3 text-right">Min Order</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Toggle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {data.offers.map((o) => (
                        <tr key={o.id}>
                          <td className="px-4 py-3">
                            <span className="text-[14px] font-semibold block">{o.medicineName}</span>
                            <span className="text-[12px] text-light-on-surface-variant">{o.packSize}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{formatInr(o.bulkPrice)}</td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.availableQty}</td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.reservedQty}</td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.minOrderQty}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                                o.status === 'active'
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-light-surface-container text-light-on-surface-variant'
                              }`}
                            >
                              {o.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleOffer(o)}
                              className="text-[12px] font-semibold text-light-primary hover:underline"
                            >
                              {o.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === 'orders' && (
            <section className="flex flex-col gap-4">
              {data.orders.map((po) => (
                <article
                  key={po.id}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <span className="font-mono text-[15px] font-bold block">
                      {po.id} · {po.buyerName}
                    </span>
                    <span className="text-[13px] text-light-on-surface-variant">
                      {po.lines.map((l) => `${l.medicineName} × ${l.agreedQty}`).join(', ')}
                    </span>
                    <span className="block font-mono text-[12px] text-light-on-surface-variant mt-1">
                      Created {formatIstTimestamp(po.createdAt)} · {formatInr(po.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-[12px] font-semibold uppercase">
                      {po.status.replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/wholesaler/orders/${po.id}`)}
                      className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-[12px] font-semibold"
                    >
                      Open order
                    </button>
                  </div>
                </article>
              ))}
            </section>
          )}

          {tab === 'order-detail' && activeOrder && (
            <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
                <div>
                  <span className="font-mono text-[16px] font-bold block">
                    {activeOrder.id} · Buyer: {activeOrder.buyerName}
                  </span>
                  <span className="text-[13px] text-light-on-surface-variant">
                    Terms v{activeOrder.termsVersion} · Status: {activeOrder.status}
                  </span>
                </div>
                <span className="font-mono text-[20px] font-bold tabular-nums">{formatInr(activeOrder.totalAmount)}</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                      <th className="py-2">Medicine &amp; Pack</th>
                      <th className="py-2 text-right">Requested</th>
                      <th className="py-2 text-right">Agreed Qty</th>
                      <th className="py-2 text-right">Unit Price</th>
                      <th className="py-2 text-right">Line Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {activeOrder.lines.map((l) => (
                      <tr key={l.offerId}>
                        <td className="py-3">
                          <span className="text-[14px] font-semibold block">{l.medicineName}</span>
                          <span className="text-[12px] text-light-on-surface-variant">{l.packSize}</span>
                        </td>
                        <td className="py-3 text-right font-mono text-[13px]">{l.requestedQty}</td>
                        <td className="py-3 text-right font-mono text-[13px] font-bold">{l.agreedQty}</td>
                        <td className="py-3 text-right font-mono text-[13px]">{formatInr(l.unitPrice)}</td>
                        <td className="py-3 text-right font-mono text-[13px] font-semibold">
                          {formatInr(l.agreedQty * l.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activeOrder.status === 'submitted' && (
                <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-4">
                  <h3 className="font-headline text-[16px] font-semibold">Wholesaler PO decision (FR-PO-03)</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={decisionNote}
                      onChange={(e) => setDecisionNote(e.target.value)}
                      placeholder="Decision or revision note..."
                      className="md:col-span-1 px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px]"
                    />
                    <input
                      type="number"
                      min="1"
                      value={reviseQty}
                      onChange={(e) => setReviseQty(e.target.value)}
                      placeholder={`Revise qty (${activeOrder.lines[0]?.agreedQty || ''})`}
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={revisePrice}
                      onChange={(e) => setRevisePrice(e.target.value)}
                      placeholder={`Revise price (${activeOrder.lines[0]?.unitPrice || ''})`}
                      className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleOrderDecision(activeOrder, 'accept')}
                      className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary text-[13px] font-semibold"
                    >
                      Accept &amp; reserve stock atomically
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderDecision(activeOrder, 'revise')}
                      className="px-4 py-2 rounded bg-warning-container text-on-warning-container text-[13px] font-semibold"
                    >
                      Propose revised terms
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOrderDecision(activeOrder, 'reject')}
                      className="px-4 py-2 rounded bg-light-error-container text-light-on-error-container text-[13px] font-semibold"
                    >
                      Reject order
                    </button>
                  </div>
                </div>
              )}

              {activeOrder.status === 'accepted' && (
                <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={dispatchNote}
                    onChange={(e) => setDispatchNote(e.target.value)}
                    className="flex-1 px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleDispatch(activeOrder.id)}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
                  >
                    Mark dispatched
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold text-light-on-surface-variant">PO status timeline</h3>
                {activeOrder.history.map((h, i) => (
                  <div key={i} className="text-[12px] flex justify-between border-b border-light-outline-variant/50 py-1.5">
                    <span>
                      <strong className="uppercase">{h.status}</strong> · {h.note} ({h.actor})
                    </span>
                    <span className="font-mono text-light-on-surface-variant">{formatIstTimestamp(h.timestamp)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'dispatch' && (
            <section className="flex flex-col gap-4">
              {data.orders.filter((o) => o.status === 'accepted' || o.status === 'dispatched').length === 0 ? (
                <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant">
                  No accepted or dispatched orders in queue.
                </div>
              ) : (
                data.orders
                  .filter((o) => o.status === 'accepted' || o.status === 'dispatched')
                  .map((po) => (
                    <article
                      key={po.id}
                      className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <span className="font-mono text-[15px] font-bold block">
                          {po.id} · {po.buyerName}
                        </span>
                        <span className="text-[13px] text-light-on-surface-variant">
                          {po.dispatchNote || 'Stock reserved; ready for depot dispatch'}
                        </span>
                      </div>
                      {po.status === 'accepted' ? (
                        <button
                          type="button"
                          onClick={() => handleDispatch(po.id)}
                          className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
                        >
                          Confirm dispatch
                        </button>
                      ) : (
                        <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold">
                          Dispatched
                        </span>
                      )}
                    </article>
                  ))
              )}
            </section>
          )}

          {tab === 'reports' && (
            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant">
                <h2 className="font-headline text-[18px] font-semibold">Assigned PO &amp; fulfillment summary (FR-REP-02)</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                      <th className="px-4 py-3">PO ID</th>
                      <th className="px-4 py-3">Store Buyer</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Value</th>
                      <th className="px-4 py-3">Updated (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {data.orders.map((po) => (
                      <tr key={po.id}>
                        <td className="px-4 py-3 font-mono text-[13px] font-semibold">{po.id}</td>
                        <td className="px-4 py-3 text-[13px]">{po.buyerName}</td>
                        <td className="px-4 py-3 text-[12px] uppercase font-semibold">{po.status}</td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{formatInr(po.totalAmount)}</td>
                        <td className="px-4 py-3 font-mono text-[12px] text-light-on-surface-variant">
                          {formatIstTimestamp(po.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
