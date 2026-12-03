import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatInr, formatVerifiedAgo } from '../../lib/format.ts';
import type { CanonicalMedicine, PublicListing } from '../../types/medistock.ts';

interface PriceComparisonPageProps {
  medicineId: string;
  onNavigate: (route: string) => void;
}

export function PriceComparisonPage({ medicineId, onNavigate }: PriceComparisonPageProps) {
  const [medicine, setMedicine] = useState<CanonicalMedicine | null>(null);
  const [offers, setOffers] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ medicine: CanonicalMedicine; identicalOffers: PublicListing[] }>(
      `/api/public/medicines/${encodeURIComponent(medicineId)}`
    )
      .then((res) => {
        setMedicine(res.medicine);
        setOffers(res.identicalOffers);
      })
      .finally(() => setLoading(false));
  }, [medicineId]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-64 rounded-lg bg-light-surface-container-low border border-light-outline-variant animate-pulse" />
      </div>
    );
  }

  if (!medicine) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <p className="text-[16px]">Canonical medicine not found.</p>
      </div>
    );
  }

  return (
    <div className="py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate(`/medicine/${medicine.id}`)}
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-light-primary hover:underline w-fit mb-2"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to {medicine.name}</span>
          </button>
          <span className="font-mono text-[13px] text-light-on-surface-variant">
            IDENTICAL PACK COMPARISON · {medicine.id}
          </span>
          <h1 className="font-headline text-[30px] font-bold text-light-on-surface">
            {medicine.name} · {medicine.packSize}
          </h1>
          <p className="text-[14px] text-light-on-surface-variant">
            Comparing only verified listings with identical strength ({medicine.strength}), {medicine.dosageForm}, and{' '}
            {medicine.packSize}.
          </p>
        </div>

        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">
                    Medical Store
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">
                    Pack Price (INR)
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">
                    Unit Price
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">
                    Freshness
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant">
                    Distance &amp; Hours
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[12px] font-semibold text-light-on-surface-variant text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {offers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-light-on-surface-variant">
                      No approved store currently lists sellable stock for this identical pack.
                    </td>
                  </tr>
                ) : (
                  offers.map((offer) => (
                    <tr key={offer.listingId} className="hover:bg-light-surface-container-low/60">
                      <td className="px-4 py-4">
                        <span className="text-[16px] font-semibold text-light-on-surface block">{offer.storeName}</span>
                        <span className="text-[12px] text-light-on-surface-variant">
                          {offer.storeAddress}, {offer.storeCity}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <span className="font-mono text-[16px] font-semibold text-light-on-surface tabular-nums">
                          {formatInr(offer.price)}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <span className="font-mono text-[13px] text-light-on-surface-variant tabular-nums">
                          {offer.unitPrice !== null ? `${formatInr(offer.unitPrice)} / ${offer.unitLabel}` : 'N/A'}
                        </span>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {offer.isStale ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-warning-container text-on-warning-container text-[12px] font-semibold">
                            Stale · {formatVerifiedAgo(offer.hoursSinceVerified)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success-container text-on-success-container text-[12px] font-semibold">
                            Verified {formatVerifiedAgo(offer.hoursSinceVerified)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-[14px] text-light-on-surface block">
                          {offer.distanceKm.toFixed(1)} km
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant">{offer.storeHours}</span>
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/store/${offer.storeId}`)}
                          className="px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container"
                        >
                          View store
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="text-[12px] text-light-on-surface-variant">
          Prices are indicative shelf rates verified by each store. Pay cash or UPI at pickup.
        </p>
      </div>
    </div>
  );
}
