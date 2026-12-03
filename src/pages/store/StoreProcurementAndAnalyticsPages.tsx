import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatInr, formatIstTimestamp, newOperationKey } from '../../lib/format.ts';
import type {
  ForecastItem,
  Organization,
  PublicUser,
  PurchaseOrder,
  SupplierOffer,
} from '../../types/medistock.ts';
import { StoreSubnav } from './StoreInventoryPages.tsx';

export function StoreProcurementPages({
  user,
  tab,
  prefillMedId,
  prefillQty,
  preselectedPoId,
  onNavigate,
}: {
  user: PublicUser;
  tab: 'suppliers' | 'catalog' | 'po-builder' | 'po-history' | 'receiving';
  prefillMedId?: string;
  prefillQty?: number;
  preselectedPoId?: string;
  onNavigate: (route: string) => void;
}) {
  const [suppliers, setSuppliers] = useState<Organization[]>([]);
  const [offers, setOffers] = useState<SupplierOffer[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('ORG-WHL-01');
  const [selectedOfferId, setSelectedOfferId] = useState('');
  const [poQty, setPoQty] = useState(String(prefillQty || 30));
  const [poKey, setPoKey] = useState(() => newOperationKey('po'));

  // Goods receiving state
  const [receivePoId, setReceivePoId] = useState(preselectedPoId || '');
  const [receiveLines, setReceiveLines] = useState<
    Array<{
      medicineId: string;
      medicineName: string;
      remaining: number;
      lotNumber: string;
      expiryDate: string;
      acceptedQty: number;
      disputedQty: number;
      sellingPrice: number;
    }>
  >([]);
  const [receiveNote, setReceiveNote] = useState('');
  const [settlementRef, setSettlementRef] = useState('');
  const [receiveKey, setReceiveKey] = useState(() => newOperationKey('rcp'));

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      const [supRes, ordRes] = await Promise.all([
        apiFetch<{ suppliers: Organization[]; offers: SupplierOffer[] }>('/api/store/procurement/suppliers'),
        apiFetch<{ orders: PurchaseOrder[] }>('/api/store/procurement/orders'),
      ]);
      setSuppliers(supRes.suppliers);
      setOffers(supRes.offers);
      setOrders(ordRes.orders);

      const matchingOffer =
        (prefillMedId && supRes.offers.find((o) => o.medicineId === prefillMedId)) || supRes.offers[0];
      if (matchingOffer && !selectedOfferId) {
        setSelectedSupplierId(matchingOffer.wholesalerId);
        setSelectedOfferId(matchingOffer.id);
      }

      const dispatchables = ordRes.orders.filter(
        (o) => o.status === 'dispatched' || o.status === 'partially_received'
      );
      const targetPo =
        (preselectedPoId && dispatchables.find((o) => o.id === preselectedPoId)) || dispatchables[0];
      if (targetPo) {
        setReceivePoId(targetPo.id);
        setReceiveLines(
          targetPo.lines.map((l) => {
            const remaining = Math.max(0, l.agreedQty - l.receivedAcceptedQty - l.receivedDisputedQty);
            return {
              medicineId: l.medicineId,
              medicineName: l.medicineName,
              remaining,
              lotNumber: `LOT-26R${Math.floor(10 + Math.random() * 80)}`,
              expiryDate: '2028-10',
              acceptedQty: remaining,
              disputedQty: 0,
              sellingPrice: Math.round(l.unitPrice * 1.32),
            };
          })
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load procurement data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [tab, prefillMedId, preselectedPoId]);

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ order: PurchaseOrder }>('/api/store/procurement/orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierTenantId: selectedSupplierId,
          lines: [{ offerId: selectedOfferId, quantity: Number(poQty) }],
          submitNow: true,
          idempotencyKey: poKey,
        }),
      });
      setFeedback(`Purchase Order ${res.order.id} submitted to ${res.order.supplierName}.`);
      setPoKey(newOperationKey('po'));
      await loadAll();
      onNavigate('/ops/store/po');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit purchase order.');
    }
  }

  async function handleAcceptRevision(id: string) {
    setError('');
    try {
      await apiFetch(`/api/store/procurement/orders/${id}/accept-revision`, { method: 'POST' });
      setFeedback(`Revised terms accepted for ${id}. Supplier stock reserved.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept revision.');
    }
  }

  async function handleCancelPo(id: string) {
    setError('');
    try {
      await apiFetch(`/api/store/procurement/orders/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by store before dispatch' }),
      });
      setFeedback(`Purchase order ${id} cancelled.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel PO.');
    }
  }

  async function handleGoodsReceipt(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ receipt: { id: string }; order: PurchaseOrder }>(
        `/api/store/procurement/orders/${receivePoId}/receive`,
        {
          method: 'POST',
          body: JSON.stringify({
            lines: receiveLines,
            note: receiveNote || 'Verified batch delivery at store',
            settlementReference: settlementRef,
            idempotencyKey: receiveKey,
          }),
        }
      );
      setFeedback(`Goods Receipt ${res.receipt.id} recorded. PO status: ${res.order.status}.`);
      setReceiveKey(newOperationKey('rcp'));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record goods receipt.');
    }
  }

  const supplierOffers = offers.filter((o) => o.wholesalerId === selectedSupplierId);
  const dispatchableOrders = orders.filter(
    (o) => o.status === 'dispatched' || o.status === 'partially_received'
  );

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/po" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-mono text-[12px] text-light-on-surface-variant">WHOLESALE PROCUREMENT · FR-PO-01 TO FR-PO-06</span>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
              Suppliers, purchase orders &amp; receiving
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'po-history', label: 'PO History', route: '/ops/store/po' },
              { id: 'suppliers', label: 'Suppliers & Catalog', route: '/ops/store/suppliers' },
              { id: 'po-builder', label: 'Draft PO', route: '/ops/store/po/new' },
              { id: 'receiving', label: 'Goods Receiving', route: '/ops/store/receiving' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                  tab === item.id || (tab === 'catalog' && item.id === 'suppliers')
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

        {(tab === 'suppliers' || tab === 'catalog') && (
          <div className="flex flex-col gap-6">
            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {suppliers.map((sup) => (
                <article
                  key={sup.id}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline text-[18px] font-semibold">{sup.name}</h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold">
                      Approved Wholesaler
                    </span>
                  </div>
                  <p className="text-[13px] text-light-on-surface-variant">
                    {sup.address}, {sup.city} {sup.pin}
                  </p>
                  <p className="font-mono text-[12px] text-light-on-surface-variant">
                    License {sup.licenseNumber} · {sup.phone}
                  </p>
                </article>
              ))}
            </section>

            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-semibold">Active wholesale catalog offers</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                      <th className="px-4 py-3">Medicine &amp; Pack</th>
                      <th className="px-4 py-3">Wholesaler</th>
                      <th className="px-4 py-3 text-right">Bulk Price</th>
                      <th className="px-4 py-3 text-right">Available</th>
                      <th className="px-4 py-3 text-right">Min Order</th>
                      <th className="px-4 py-3 text-right">Lead Time</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {offers.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-3">
                          <span className="text-[14px] font-semibold block">{o.medicineName}</span>
                          <span className="text-[12px] text-light-on-surface-variant">{o.packSize}</span>
                        </td>
                        <td className="px-4 py-3 text-[13px]">{o.wholesalerName}</td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{formatInr(o.bulkPrice)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.availableQty}</td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.minOrderQty}</td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums">{o.leadTimeDays}d</td>
                        <td className="px-4 py-3 text-right">
                          {user.role === 'store_owner' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSupplierId(o.wholesalerId);
                                setSelectedOfferId(o.id);
                                setPoQty(String(Math.max(o.minOrderQty, 20)));
                                onNavigate('/ops/store/po/new');
                              }}
                              className="px-3 py-1 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                            >
                              Order
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'po-builder' && (
          <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant max-w-2xl">
            <h2 className="font-headline text-[20px] font-semibold mb-4">Purchase order builder (Owner approval)</h2>
            {user.role !== 'store_owner' ? (
              <p className="text-[14px] text-light-error">Only the Store Owner can draft and submit wholesale purchase orders.</p>
            ) : (
              <form onSubmit={handleCreatePo} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Approved wholesaler</span>
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => {
                      const supId = e.target.value;
                      setSelectedSupplierId(supId);
                      const first = offers.find((o) => o.wholesalerId === supId);
                      if (first) setSelectedOfferId(first.id);
                    }}
                    className="px-3.5 py-2.5 rounded border border-light-outline-variant text-[14px]"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Supplier catalog offer</span>
                  <select
                    value={selectedOfferId}
                    onChange={(e) => setSelectedOfferId(e.target.value)}
                    className="px-3.5 py-2.5 rounded border border-light-outline-variant text-[14px]"
                  >
                    {supplierOffers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.medicineName} ({o.packSize}) · {formatInr(o.bulkPrice)} · Min {o.minOrderQty} · Avail {o.availableQty}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Order quantity (packs)</span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={poQty}
                    onChange={(e) => setPoQty(e.target.value)}
                    className="px-3.5 py-2.5 rounded border border-light-outline-variant text-[14px] font-mono"
                  />
                </label>

                <button
                  type="submit"
                  className="w-fit px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
                >
                  Submit PO to wholesaler
                </button>
              </form>
            )}
          </section>
        )}

        {tab === 'po-history' && (
          <section className="flex flex-col gap-4">
            {loading ? (
              <div className="h-32 rounded-lg bg-light-surface-container-low animate-pulse" />
            ) : orders.length === 0 ? (
              <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant">
                No purchase orders found for your store.
              </div>
            ) : (
              orders.map((po) => (
                <article
                  key={po.id}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono text-[15px] font-bold text-light-on-surface">
                        {po.id} · {po.supplierName}
                      </span>
                      <span className="block text-[12px] text-light-on-surface-variant">
                        Updated {formatIstTimestamp(po.updatedAt)} · Terms v{po.termsVersion}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-[12px] font-semibold uppercase">
                        {po.status.replace('_', ' ')}
                      </span>
                      <span className="font-mono text-[15px] font-bold tabular-nums">{formatInr(po.totalAmount)}</span>
                    </div>
                  </div>

                  <div className="text-[13px] text-light-on-surface-variant flex flex-col gap-1">
                    {po.lines.map((l) => (
                      <div key={l.offerId} className="flex justify-between font-mono text-[12px]">
                        <span>
                          {l.medicineName} ({l.packSize})
                        </span>
                        <span>
                          Req {l.requestedQty} · Agreed {l.agreedQty} @ {formatInr(l.unitPrice)} · Recv {l.receivedAcceptedQty}
                          {l.receivedDisputedQty > 0 ? ` (${l.receivedDisputedQty} disputed)` : ''}
                        </span>
                      </div>
                    ))}
                  </div>

                  {user.role === 'store_owner' && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-light-outline-variant/60">
                      {po.status === 'revised' && (
                        <button
                          type="button"
                          onClick={() => handleAcceptRevision(po.id)}
                          className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                        >
                          Accept revised terms
                        </button>
                      )}
                      {(po.status === 'dispatched' || po.status === 'partially_received') && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/ops/store/receiving?poId=${po.id}`)}
                          className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary text-[12px] font-semibold"
                        >
                          Record batch receipt
                        </button>
                      )}
                      {['draft', 'submitted', 'revised', 'accepted'].includes(po.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelPo(po.id)}
                          className="px-3.5 py-1.5 rounded bg-light-error-container text-light-on-error-container text-[12px] font-semibold"
                        >
                          Cancel PO
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))
            )}
          </section>
        )}

        {tab === 'receiving' && (
          <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
            <div>
              <h2 className="font-headline text-[20px] font-semibold">Batch-level goods receiving (FR-PO-04 / FR-PO-05)</h2>
              <p className="text-[13px] text-light-on-surface-variant">
                Accepted quantities enter sellable stock; disputed/damaged quantities are routed to quarantine. Expired lots are rejected.
              </p>
            </div>
            {user.role !== 'store_owner' ? (
              <p className="text-[14px] text-light-error">Only Store Owners may record goods receipts.</p>
            ) : dispatchableOrders.length === 0 ? (
              <p className="text-[14px] text-light-on-surface-variant">
                No dispatched purchase orders awaiting receipt right now.
              </p>
            ) : (
              <form onSubmit={handleGoodsReceipt} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1 max-w-md">
                  <span className="text-[12px] font-semibold">Dispatched PO</span>
                  <select
                    value={receivePoId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setReceivePoId(nextId);
                      const po = dispatchableOrders.find((o) => o.id === nextId);
                      if (po) {
                        setReceiveLines(
                          po.lines.map((l) => {
                            const remaining = Math.max(
                              0,
                              l.agreedQty - l.receivedAcceptedQty - l.receivedDisputedQty
                            );
                            return {
                              medicineId: l.medicineId,
                              medicineName: l.medicineName,
                              remaining,
                              lotNumber: `LOT-26R${Math.floor(10 + Math.random() * 80)}`,
                              expiryDate: '2028-10',
                              acceptedQty: remaining,
                              disputedQty: 0,
                              sellingPrice: Math.round(l.unitPrice * 1.32),
                            };
                          })
                        );
                      }
                    }}
                    className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px] font-mono"
                  >
                    {dispatchableOrders.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.id} · {po.supplierName}
                      </option>
                    ))}
                  </select>
                </label>

                {receiveLines.map((line, idx) => (
                  <div
                    key={line.medicineId}
                    className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant grid grid-cols-1 md:grid-cols-6 gap-3"
                  >
                    <div className="md:col-span-2">
                      <span className="text-[14px] font-semibold block">{line.medicineName}</span>
                      <span className="font-mono text-[12px] text-light-on-surface-variant">
                        Remaining agreed: {line.remaining}
                      </span>
                    </div>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold">Lot #</span>
                      <input
                        type="text"
                        required
                        value={line.lotNumber}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, lotNumber: e.target.value } : it))
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold">Expiry</span>
                      <input
                        type="month"
                        required
                        value={line.expiryDate}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, expiryDate: e.target.value } : it))
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold">Accepted Qty</span>
                      <input
                        type="number"
                        min="0"
                        max={line.remaining}
                        value={line.acceptedQty}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, acceptedQty: Number(e.target.value) } : it))
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold">Disputed Qty</span>
                      <input
                        type="number"
                        min="0"
                        max={line.remaining}
                        value={line.disputedQty}
                        onChange={(e) =>
                          setReceiveLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, disputedQty: Number(e.target.value) } : it))
                          )
                        }
                        className="px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[13px] font-mono"
                      />
                    </label>
                  </div>
                ))}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">External supplier settlement ref (optional)</span>
                    <input
                      type="text"
                      value={settlementRef}
                      onChange={(e) => setSettlementRef(e.target.value)}
                      placeholder="NEFT-****9021 (no platform escrow)"
                      className="px-3.5 py-2 rounded border border-light-outline-variant text-[13px] font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold">Receiving note</span>
                    <input
                      type="text"
                      value={receiveNote}
                      onChange={(e) => setReceiveNote(e.target.value)}
                      placeholder="Cartons inspected, seals intact"
                      className="px-3.5 py-2 rounded border border-light-outline-variant text-[13px]"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  className="w-fit px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
                >
                  Confirm batch-level goods receipt
                </button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export function StoreAnalyticsAndForecastPages({
  user,
  tab,
  onNavigate,
}: {
  user: PublicUser;
  tab: 'analytics' | 'forecast';
  onNavigate: (route: string) => void;
}) {
  const [summary, setSummary] = useState({
    finalizedInvoices: 0,
    total28DayUnits: 0,
    total28DayRevenue: 0,
    averageDailyRevenue: 0,
  });
  const [dailySeries, setDailySeries] = useState<Array<{ date: string; units: number; revenue: number }>>([]);
  const [forecasts, setForecasts] = useState<ForecastItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{
      summary: typeof summary;
      dailySeries: typeof dailySeries;
      forecasts: ForecastItem[];
    }>('/api/store/analytics')
      .then((res) => {
        setSummary(res.summary);
        setDailySeries(res.dailySeries);
        setForecasts(res.forecasts);
      })
      .finally(() => setLoading(false));
  }, []);

  const maxRev = Math.max(1, ...dailySeries.map((d) => d.revenue));

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/analytics" onNavigate={onNavigate} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-mono text-[12px] text-light-on-surface-variant">
              FR-INT-01 TO FR-INT-04 · BASELINE INTELLIGENCE
            </span>
            <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
              {tab === 'analytics' ? 'Sales analytics' : 'Baseline demand forecast & MAE'}
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Derived from finalized non-void store sales (sample pilot history labeled). Minimum 14 observed days required before issuing 7-day projections.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/analytics')}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === 'analytics'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant'
              }`}
            >
              Sales trends
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/forecast')}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === 'forecast'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant'
              }`}
            >
              Demand forecast &amp; MAE
            </button>
          </div>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
            <span className="text-[12px] font-semibold text-light-on-surface-variant block">28-Day Revenue (Completed Sales)</span>
            <span className="font-headline text-[24px] font-bold tabular-nums">{formatInr(summary.total28DayRevenue)}</span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
            <span className="text-[12px] font-semibold text-light-on-surface-variant block">28-Day Units Sold</span>
            <span className="font-headline text-[24px] font-bold tabular-nums">{summary.total28DayUnits} packs</span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
            <span className="text-[12px] font-semibold text-light-on-surface-variant block">Avg Daily Revenue</span>
            <span className="font-headline text-[24px] font-bold tabular-nums">{formatInr(summary.averageDailyRevenue)}</span>
          </article>
        </section>

        {loading ? (
          <div className="h-56 rounded-lg bg-light-surface-container-low animate-pulse" />
        ) : tab === 'analytics' ? (
          <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
            <h2 className="font-headline text-[20px] font-semibold">Trailing 28-day revenue series (INR)</h2>
            {dailySeries.length === 0 ? (
              <p className="text-[14px] text-light-on-surface-variant">No sales data recorded yet.</p>
            ) : (
              <div className="w-full overflow-x-auto">
                <div className="min-w-[600px] h-52 flex items-end gap-1.5 pt-4">
                  {dailySeries.map((pt) => {
                    const pct = Math.max(6, Math.round((pt.revenue / maxRev) * 100));
                    return (
                      <div key={pt.date} className="flex-1 flex flex-col items-center gap-1 group">
                        <div
                          title={`${pt.date}: ${formatInr(pt.revenue)} (${pt.units} packs)`}
                          style={{ height: `${pct}%` }}
                          className="w-full bg-light-secondary hover:bg-light-primary rounded-t transition-colors"
                        />
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {pt.date.slice(8)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                    <th className="px-4 py-3.5">Medicine &amp; Pack</th>
                    <th className="px-4 py-3.5 text-right">Observed Days</th>
                    <th className="px-4 py-3.5 text-right">Next 7-Day Forecast</th>
                    <th className="px-4 py-3.5 text-right">Model MAE</th>
                    <th className="px-4 py-3.5 text-right">Naive MAE</th>
                    <th className="px-4 py-3.5">Method / Fallback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {forecasts.map((f) => (
                    <tr key={f.medicineId}>
                      <td className="px-4 py-3.5">
                        <span className="text-[14px] font-semibold block">{f.medicineName}</span>
                        <span className="text-[12px] text-light-on-surface-variant">{f.packSize}</span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">{f.observedDays} / 28</td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] font-bold tabular-nums">
                        {f.eligible && f.next7DayUnits !== null ? `${f.next7DayUnits} packs` : 'Unavailable'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">
                        {f.maeModel !== null ? f.maeModel : 'N/A'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[13px] tabular-nums">
                        {f.maeBaseline !== null ? f.maeBaseline : 'N/A'}
                      </td>
                      <td className="px-4 py-3.5 text-[12px]">
                        {f.eligible ? (
                          <span className="text-light-secondary font-medium">{f.method}</span>
                        ) : (
                          <span className="px-2.5 py-1 rounded bg-warning-container text-on-warning-container font-semibold">
                            Insufficient history ({f.observedDays}d &lt; 14d) · Manual threshold active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export function StoreStaffAndSettingsPages({
  user,
  tab,
  onNavigate,
}: {
  user: PublicUser;
  tab: 'staff' | 'settings';
  onNavigate: (route: string) => void;
}) {
  const [staff, setStaff] = useState<PublicUser[]>([]);
  const [org, setOrg] = useState<Organization | null>(null);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'store_employee' | 'pharmacist'>('store_employee');
  const [invitePass, setInvitePass] = useState('Medistock@2026');
  const [hours, setHours] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pin, setPin] = useState('');
  const [thresholdDefault, setThresholdDefault] = useState('25');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  async function loadData() {
    const [stRes, dashRes] = await Promise.all([
      apiFetch<{ staff: PublicUser[] }>('/api/store/staff'),
      apiFetch<{ organization: Organization }>('/api/store/dashboard'),
    ]);
    setStaff(stRes.staff);
    setOrg(dashRes.organization);
    setHours(dashRes.organization.hours);
    setPhone(dashRes.organization.phone);
    setAddress(dashRes.organization.address);
    setPin(dashRes.organization.pin);
    setThresholdDefault(String(dashRes.organization.lowStockThresholdDefault));
  }

  useEffect(() => {
    if (user.role === 'store_owner') {
      loadData().catch(() => {});
    }
  }, [user.role]);

  if (user.role !== 'store_owner') {
    return (
      <div>
        <StoreSubnav user={user} currentRoute="/ops/store/staff" onNavigate={onNavigate} />
        <div className="max-w-3xl mx-auto px-4 py-12">
          <div className="p-6 rounded-lg bg-light-error-container text-light-on-error-container">
            Only an approved Store Owner can manage staff access or store settings (FR-AUTH-05).
          </div>
        </div>
      </div>
    );
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/store/staff', {
        method: 'POST',
        body: JSON.stringify({ name: inviteName, email: inviteEmail, role: inviteRole, password: invitePass }),
      });
      setInviteName('');
      setInviteEmail('');
      setFeedback('Staff member added to store.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to invite staff.');
    }
  }

  async function toggleStatus(member: PublicUser) {
    setError('');
    try {
      const nextStatus = member.status === 'active' ? 'disabled' : 'active';
      await apiFetch(`/api/store/staff/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(`${member.name} set to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update staff status.');
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/store/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          hours,
          phone,
          address,
          pin,
          lowStockThresholdDefault: Number(thresholdDefault),
        }),
      });
      setFeedback('Store profile & freshness timestamp updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save store settings.');
    }
  }

  return (
    <div>
      <StoreSubnav user={user} currentRoute="/ops/store/staff" onNavigate={onNavigate} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
            {tab === 'staff' ? 'Staff management' : 'Store profile & settings'}
          </h1>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/staff')}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === 'staff'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant'
              }`}
            >
              Staff accounts
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/ops/store/settings')}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === 'settings'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant'
              }`}
            >
              Store settings
            </button>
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

        {tab === 'staff' ? (
          <>
            <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant">
              <h2 className="font-headline text-[18px] font-semibold mb-4">Invite scoped staff (Employee or Pharmacist)</h2>
              <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Full name</span>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Email</span>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Role</span>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  >
                    <option value="store_employee">Store Employee (POS)</option>
                    <option value="pharmacist">Pharmacist (Offline Rx check)</option>
                  </select>
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
                >
                  Add staff
                </button>
              </form>
            </section>

            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {staff.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-[14px] font-semibold">{m.name}</td>
                      <td className="px-4 py-3 font-mono text-[13px]">{m.email}</td>
                      <td className="px-4 py-3 text-[13px]">{m.role.replace('_', ' ')}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                            m.status === 'active'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-error-container text-light-on-error-container'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {m.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => toggleStatus(m)}
                            className="text-[12px] font-semibold text-light-primary hover:underline"
                          >
                            {m.status === 'active' ? 'Disable session' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        ) : (
          <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant max-w-2xl">
            <h2 className="font-headline text-[18px] font-semibold mb-4">
              {org?.name || 'Store'} operational details
            </h2>
            <form onSubmit={saveSettings} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Operating hours</span>
                <input
                  type="text"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Contact phone</span>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px] font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Store address</span>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px]"
                />
              </label>
              <div className="grid grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">PIN code</span>
                  <input
                    type="text"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px] font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Default low-stock threshold</span>
                  <input
                    type="number"
                    min="0"
                    value={thresholdDefault}
                    onChange={(e) => setThresholdDefault(e.target.value)}
                    className="px-3.5 py-2 rounded border border-light-outline-variant text-[14px] font-mono"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-fit px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
              >
                Save store settings
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
