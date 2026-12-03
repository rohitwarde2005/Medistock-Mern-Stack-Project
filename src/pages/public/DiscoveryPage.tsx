import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { classificationLabel, formatInr, formatVerifiedAgo } from '../../lib/format.ts';
import type { PublicListing } from '../../types/medistock.ts';

interface DiscoveryPageProps {
  defaultPin?: string;
  onNavigate: (route: string) => void;
}

const QUICK_MEDICINES = [
  { key: 'MED-1042', label: 'Metformin 500 mg', query: 'Metformin 500 mg' },
  { key: 'MED-1045', label: 'Atorvastatin 10 mg', query: 'Atorvastatin 10 mg' },
  { key: 'MED-1048', label: 'Azithromycin 500 mg', query: 'Azithromycin 500 mg' },
  { key: 'MED-1051', label: 'Paracetamol 650 mg', query: 'Paracetamol 650 mg' },
];

export function DiscoveryPage({ defaultPin, onNavigate }: DiscoveryPageProps) {
  const [query, setQuery] = useState('Metformin 500 mg');
  const [location, setLocation] = useState(defaultPin ? `${defaultPin} · Bengaluru` : '560038 · Indiranagar, Bengaluru');
  const [selectedMedId, setSelectedMedId] = useState('MED-1042');
  const [filterMode, setFilterMode] = useState<'all' | 'fresh' | 'open'>('all');
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contactToast, setContactToast] = useState('');

  async function runSearch(medQuery: string, locQuery: string, medId?: string) {
    if (!medQuery.trim() && !medId) {
      setError('Enter a medicine name, strength, or select a common medicine below.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (medId) params.set('medicineId', medId);
      else params.set('q', medQuery.trim());
      if (locQuery.trim()) params.set('location', locQuery.trim());
      const res = await apiFetch<{ listings: PublicListing[] }>(`/api/public/search?${params.toString()}`);
      setListings(res.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load medicine availability.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runSearch('Metformin 500 mg', location, 'MED-1042');
  }, []);

  const filtered = listings.filter((item) => {
    if (filterMode === 'fresh') return !item.isStale;
    if (filterMode === 'open') return item.isOpenNow;
    return true;
  });

  const activeHead = listings[0];

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) {
      setError('Please enter a medicine name or strength before searching.');
      return;
    }
    const params = new URLSearchParams({ q: query.trim(), location: location.trim() });
    onNavigate(`/search?${params.toString()}`);
  }

  function handleChipClick(chip: (typeof QUICK_MEDICINES)[number]) {
    setSelectedMedId(chip.key);
    setQuery(chip.query);
    setFilterMode('all');
    runSearch(chip.query, location, chip.key);
  }

  return (
    <div>
      {/* Search-First Hero */}
      <section id="discovery" className="bg-light-surface-container-low border-b border-light-outline-variant py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
          <div className="max-w-3xl flex flex-col gap-3">
            <h1 className="font-headline text-[32px] sm:text-[44px] leading-[1.14] tracking-tight font-bold text-light-on-surface text-balance">
              Find verified medicine stock near you
            </h1>
            <p className="font-body text-[16px] leading-6 text-light-on-surface-variant max-w-prose">
              Compare identical pack prices and freshness timestamps across licensed medical stores. Visit the store for pickup and offline prescription verification.
            </p>
          </div>

          <form
            onSubmit={handleFormSubmit}
            className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-4 items-end"
          >
            <div className="lg:col-span-5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  Medicine name, strength &amp; form
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3.5 text-light-outline text-[18px] pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedMedId('');
                    }}
                    placeholder="e.g. Metformin 500 mg, Dolo 650"
                    className="w-full pl-11 pr-4 py-3 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[16px] text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="lg:col-span-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">
                  City or 6-digit PIN code
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3.5 text-light-outline text-[18px] pointer-events-none"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. 560038 or Bengaluru"
                    className="w-full pl-11 pr-4 py-3 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[16px] text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </div>
              </label>
            </div>

            <div className="lg:col-span-3">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-100 font-semibold text-[14px]"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  search
                </span>
                <span>Search medicines</span>
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 text-[14px]" role="alert">
              {error}
            </div>
          )}

          {/* Quick Exact-Match Controls */}
          <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Quick medicine searches">
            <span className="text-[12px] font-semibold text-light-on-surface-variant">Common searches:</span>
            {QUICK_MEDICINES.map((chip) => {
              const active = selectedMedId === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleChipClick(chip)}
                  className={`px-3.5 py-1.5 rounded-md text-[12px] font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live Nearby Exact-Match Availability */}
      <section className="py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-light-outline-variant pb-5">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-headline text-[24px] font-semibold text-light-on-surface">
                  {activeHead ? activeHead.medicineName : query}
                </h2>
                {activeHead && (
                  <span className="text-[12px] font-semibold text-light-on-surface-variant">
                    · {classificationLabel(activeHead.classification)}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-light-on-surface-variant">
                {activeHead
                  ? `${activeHead.dosageForm} · Identical pack comparison: ${activeHead.packSize} · Showing ${filtered.length} licensed stores`
                  : 'Exact canonical match across approved medical stores'}
              </p>
              {activeHead && (
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/medicine/${activeHead.medicineId}`)}
                    className="text-[13px] font-semibold text-light-primary hover:underline"
                  >
                    View medicine details &amp; other packs
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/compare/${activeHead.medicineId}`)}
                    className="text-[13px] font-semibold text-light-secondary hover:underline"
                  >
                    Open side-by-side price comparison table
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter results">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3.5 py-2 rounded text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'all'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                All stores ({listings.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('fresh')}
                className={`px-3.5 py-2 rounded text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'fresh'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                Fresh &lt; 24h
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('open')}
                className={`px-3.5 py-2 rounded text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === 'open'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                Open now
              </button>
            </div>
          </div>

          {contactToast && (
            <div className="rounded bg-success-container text-on-success-container px-4 py-3 text-[13px] font-medium flex items-center justify-between gap-3">
              <span>{contactToast}</span>
              <button type="button" onClick={() => setContactToast('')} className="font-semibold underline">
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-64 rounded-lg bg-light-surface-container-low border border-light-outline-variant animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-light-surface-container-lowest rounded-lg p-8 border border-light-outline-variant flex flex-col gap-3 items-start">
              <h3 className="font-headline text-[18px] font-semibold text-light-on-surface">
                No matching stores for current filters
              </h3>
              <p className="text-[14px] text-light-on-surface-variant">
                Try clearing the freshness filter or searching another city/PIN code. Medistock never substitutes a different drug automatically.
              </p>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
              >
                Show all stores
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {filtered.slice(0, 3).map((item) => (
                <article
                  key={item.listingId}
                  className="h-full bg-light-surface-container-lowest rounded-lg p-6 flex flex-col justify-between gap-5 border border-light-outline-variant"
                >
                  <div className="flex flex-col gap-4">
                    <header className="flex items-start justify-between gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/store/${item.storeId}`)}
                          className="text-left font-body text-[18px] font-semibold text-light-on-surface hover:text-light-primary transition-colors"
                        >
                          {item.storeName}
                        </button>
                        <p className="text-[12px] text-light-on-surface-variant">
                          {item.storeAddress} · {item.distanceKm.toFixed(1)} km
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-[18px] font-semibold text-light-on-surface tabular-nums block">
                          {formatInr(item.price)}
                        </span>
                        {item.unitPrice !== null && (
                          <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                            {formatInr(item.unitPrice)} / {item.unitLabel}
                          </span>
                        )}
                      </div>
                    </header>

                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
                      {item.isStale ? (
                        <span
                          role="status"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-warning-container text-on-warning-container"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            schedule
                          </span>
                          <span>Stale · Updated {formatVerifiedAgo(item.hoursSinceVerified)}</span>
                        </span>
                      ) : (
                        <span
                          role="status"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-success-container text-on-success-container"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            verified
                          </span>
                          <span>In stock · Verified {formatVerifiedAgo(item.hoursSinceVerified)}</span>
                        </span>
                      )}
                    </div>

                    <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-1">
                      <p className="text-[14px] text-light-on-surface">
                        {item.storeHours} · {item.availableQuantity} packs reported
                      </p>
                      <p className="text-[12px] text-light-on-surface-variant">
                        {item.isStale
                          ? 'Call store to confirm shelf stock before visiting'
                          : 'Cash & UPI accepted at counter · Pickup only'}
                      </p>
                    </div>
                  </div>

                  <footer className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setContactToast(`Call ${item.storeName} at ${item.storePhone} to confirm shelf pickup.`);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-secondary text-light-on-secondary hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors text-[14px] font-semibold whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        call
                      </span>
                      <span>Call store</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/store/${item.storeId}`)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container transition-colors text-[14px] font-semibold whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        storefront
                      </span>
                      <span>Store details</span>
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Pickup-Only & Trust Guide */}
      <section id="how-pickup-works" className="bg-light-surface-container-low border-t border-light-outline-variant py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-2">
            <span className="material-symbols-outlined text-light-primary text-[24px]" aria-hidden="true">
              fact_check
            </span>
            <h3 className="font-headline text-[18px] font-semibold text-light-on-surface">
              Exact pack comparison
            </h3>
            <p className="text-[14px] text-light-on-surface-variant">
              Prices are compared only across identical strength, dosage form, and pack size—never substituted automatically.
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-2">
            <span className="material-symbols-outlined text-light-secondary text-[24px]" aria-hidden="true">
              update
            </span>
            <h3 className="font-headline text-[18px] font-semibold text-light-on-surface">
              Transparent stock freshness
            </h3>
            <p className="text-[14px] text-light-on-surface-variant">
              Every listing shows when the store last verified its batch count. Listings older than 24 hours are clearly flagged as stale.
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-2">
            <span className="material-symbols-outlined text-light-primary text-[24px]" aria-hidden="true">
              storefront
            </span>
            <h3 className="font-headline text-[18px] font-semibold text-light-on-surface">
              In-store pickup &amp; Rx check
            </h3>
            <p className="text-[14px] text-light-on-surface-variant">
              No online checkout or prescription upload. Visit the counter, present your prescription if required, and pay by cash or UPI.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
