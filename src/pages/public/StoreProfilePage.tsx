import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatInr, formatVerifiedAgo } from '../../lib/format.ts';
import type { Organization, PublicListing, PublicUser } from '../../types/medistock.ts';

interface StoreProfilePageProps {
  storeId: string;
  user: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  onNavigate: (route: string) => void;
}

export function StoreProfilePage({
  storeId,
  user,
  onUserUpdated,
  onNavigate,
}: StoreProfilePageProps) {
  const [store, setStore] = useState<Organization | null>(null);
  const [offerings, setOfferings] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [callBanner, setCallBanner] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    apiFetch<{ store: Organization; offerings: PublicListing[] }>(`/api/public/stores/${encodeURIComponent(storeId)}`)
      .then((res) => {
        setStore(res.store);
        setOfferings(res.offerings);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load store profile.'))
      .finally(() => setLoading(false));
  }, [storeId]);

  const isFavorite = Boolean(user?.favoriteStores?.includes(storeId));

  async function toggleFavorite() {
    if (!user || user.role !== 'patient') {
      onNavigate('/login');
      return;
    }
    const res = await apiFetch<{ user: PublicUser }>('/api/patient/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ kind: 'store', id: storeId }),
    });
    onUserUpdated(res.user);
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-64 rounded-lg bg-light-surface-container-low border border-light-outline-variant animate-pulse" />
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-lg bg-light-error-container text-light-on-error-container p-6">
          {error || 'Store not found.'}
        </div>
      </div>
    );
  }

  const mapsQuery = encodeURIComponent(`${store.name}, ${store.address}, ${store.city} ${store.pin}`);

  return (
    <div className="py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
        <button
          type="button"
          onClick={() => onNavigate('/discovery')}
          className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-light-primary hover:underline w-fit"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to discovery</span>
        </button>

        {/* Store Header Card */}
        <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-headline text-[30px] font-bold text-light-on-surface">{store.name}</h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success-container text-on-success-container text-[12px] font-semibold">
                  Verified Store
                </span>
              </div>
              <p className="text-[14px] text-light-on-surface-variant">
                {store.address}, {store.city}, {store.state} {store.pin}
              </p>
              <span className="font-mono text-[13px] text-light-on-surface-variant">
                License: {store.licenseNumber} · {store.hours || 'Hours unknown'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setCallBanner(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-secondary text-light-on-secondary text-[14px] font-semibold"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  call
                </span>
                <span>Call {store.phone}</span>
              </button>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-low text-light-on-surface text-[14px] font-semibold border border-light-outline-variant hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  directions
                </span>
                <span>Open in Maps</span>
              </a>
              {(!user || user.role === 'patient') && (
                <button
                  type="button"
                  onClick={toggleFavorite}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded bg-light-surface-container-low text-light-on-surface text-[14px] font-semibold border border-light-outline-variant hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {isFavorite ? 'bookmark_added' : 'bookmark_add'}
                  </span>
                  <span>{isFavorite ? 'Saved' : 'Save'}</span>
                </button>
              )}
            </div>
          </div>

          {callBanner && (
            <div className="rounded bg-success-container text-on-success-container px-4 py-3 text-[13px] font-medium flex items-center justify-between">
              <span>
                Store counter phone: <strong className="font-mono">{store.phone}</strong> · Mention exact medicine name and pack size when calling.
              </span>
              <a href={`tel:${store.phone.replace(/\s+/g, '')}`} className="font-semibold underline ml-4">
                Dial now
              </a>
            </div>
          )}

          <div className="bg-light-surface-container-low rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[14px] text-light-on-surface">
              Pickup only · Cash and UPI accepted at store counter · Pharmacist verifies prescriptions in person.
            </span>
            <button
              type="button"
              onClick={() => onNavigate(`/help?ref=${encodeURIComponent(store.name)}`)}
              className="text-[12px] font-semibold text-light-primary hover:underline whitespace-nowrap"
            >
              Report inaccurate listing
            </button>
          </div>
        </section>

        {/* Verified Medicine Offerings */}
        <section className="flex flex-col gap-4">
          <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
            Recently verified stock at this store
          </h2>
          {offerings.length === 0 ? (
            <p className="text-[14px] text-light-on-surface-variant">No active sellable listings published by this store.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {offerings.map((item) => (
                <article
                  key={item.listingId}
                  onClick={() => onNavigate(`/medicine/${item.medicineId}`)}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex items-center justify-between gap-4 cursor-pointer hover:border-light-primary transition-colors"
                >
                  <div>
                    <h3 className="text-[16px] font-semibold text-light-on-surface">{item.medicineName}</h3>
                    <p className="text-[12px] text-light-on-surface-variant">
                      {item.dosageForm} · {item.packSize} ·{' '}
                      {item.isStale
                        ? `Stale (${formatVerifiedAgo(item.hoursSinceVerified)})`
                        : `Verified ${formatVerifiedAgo(item.hoursSinceVerified)}`}
                    </p>
                  </div>
                  <span className="font-mono text-[18px] font-semibold text-light-on-surface tabular-nums shrink-0">
                    {formatInr(item.price)}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
