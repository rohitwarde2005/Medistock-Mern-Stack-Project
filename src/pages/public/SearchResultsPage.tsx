import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { classificationLabel, formatInr, formatVerifiedAgo } from '../../lib/format.ts';
import type { CanonicalMedicine, PublicListing } from '../../types/medistock.ts';

interface SearchResultsPageProps {
  initialQuery: string;
  initialLocation: string;
  onNavigate: (route: string) => void;
}

export function SearchResultsPage({
  initialQuery,
  initialLocation,
  onNavigate,
}: SearchResultsPageProps) {
  const [query, setQuery] = useState(initialQuery || 'Metformin 500 mg');
  const [location, setLocation] = useState(initialLocation || 'Bengaluru · PIN 560038');
  const [dosageFilter, setDosageFilter] = useState('all');
  const [freshOnly, setFreshOnly] = useState(false);
  const [includeStale, setIncludeStale] = useState(true);
  const [radiusMode, setRadiusMode] = useState('all');
  const [sort, setSort] = useState('distance');
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [suggestions, setSuggestions] = useState<CanonicalMedicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function executeSearch(qVal: string, locVal: string, sortVal: string) {
    if (!qVal.trim()) {
      setError('Enter a medicine name, strength, or dosage form to search.');
      setListings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        q: qVal.trim(),
        location: locVal.trim(),
        sort: sortVal,
      });
      if (freshOnly || !includeStale) params.set('freshOnly', 'true');
      const res = await apiFetch<{ listings: PublicListing[]; suggestions: CanonicalMedicine[] }>(
        `/api/public/search?${params.toString()}`
      );
      setListings(res.listings);
      setSuggestions(res.suggestions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setQuery(initialQuery || 'Metformin 500 mg');
    setLocation(initialLocation || 'Bengaluru · PIN 560038');
    executeSearch(initialQuery || 'Metformin 500 mg', initialLocation || 'Bengaluru · PIN 560038', sort);
  }, [initialQuery, initialLocation]);

  useEffect(() => {
    executeSearch(query, location, sort);
  }, [sort, freshOnly, includeStale]);

  const displayed = listings.filter((l) => {
    if (dosageFilter !== 'all' && !l.dosageForm.toLowerCase().includes(dosageFilter)) return false;
    if (radiusMode === '5km' && l.distanceKm > 5) return false;
    if (radiusMode === '3km' && l.distanceKm > 3) return false;
    return true;
  });

  function handleReset() {
    setDosageFilter('all');
    setFreshOnly(false);
    setIncludeStale(true);
    setRadiusMode('all');
    setSort('distance');
  }

  return (
    <div className="py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
        {/* Compact Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch(query, location, sort);
          }}
          className="bg-light-surface-container-lowest rounded-lg p-4 border border-light-outline-variant grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
        >
          <div className="md:col-span-5 relative flex items-center">
            <span
              className="material-symbols-outlined absolute left-3 text-light-outline text-[18px] pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Medicine name and strength"
              className="w-full pl-10 pr-3 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[14px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </div>
          <div className="md:col-span-4 relative flex items-center">
            <span
              className="material-symbols-outlined absolute left-3 text-light-outline text-[18px] pointer-events-none"
              aria-hidden="true"
            >
              location_on
            </span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              aria-label="City or PIN code"
              className="w-full pl-10 pr-3 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[14px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors text-[14px] font-semibold"
            >
              Update search
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Filter Sidebar */}
          <aside className="lg:col-span-3 bg-light-surface-container-low rounded-lg p-5 border border-light-outline-variant flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">Filters</h2>
              <button
                type="button"
                onClick={handleReset}
                className="text-[12px] font-semibold text-light-primary hover:underline"
              >
                Reset
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold text-light-on-surface">Dosage form</span>
              {[
                { val: 'all', label: 'All dosage forms' },
                { val: 'extended-release', label: 'Extended-release tablet' },
                { val: 'film-coated', label: 'Film-coated tablet' },
                { val: 'capsule', label: 'Capsule' },
              ].map((opt) => (
                <label key={opt.val} className="inline-flex items-center gap-2 text-[14px] text-light-on-surface">
                  <input
                    type="radio"
                    name="dosageForm"
                    checked={dosageFilter === opt.val}
                    onChange={() => setDosageFilter(opt.val)}
                    className="text-light-primary focus:ring-light-primary"
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold text-light-on-surface">Stock freshness</span>
              <label className="inline-flex items-center gap-2 text-[14px] text-light-on-surface">
                <input
                  type="checkbox"
                  checked={freshOnly}
                  onChange={(e) => setFreshOnly(e.target.checked)}
                  className="rounded border-light-outline text-light-primary focus:ring-light-primary"
                />
                Verified within 24 hours only
              </label>
              <label className="inline-flex items-center gap-2 text-[14px] text-light-on-surface">
                <input
                  type="checkbox"
                  checked={includeStale}
                  onChange={(e) => setIncludeStale(e.target.checked)}
                  className="rounded border-light-outline text-light-primary focus:ring-light-primary"
                />
                Include stale (&gt;24h)
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-semibold text-light-on-surface" htmlFor="radius-select">
                Location radius
              </label>
              <select
                id="radius-select"
                value={radiusMode}
                onChange={(e) => setRadiusMode(e.target.value)}
                className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
              >
                <option value="all">All matching city/PIN</option>
                <option value="5km">Within 5 km</option>
                <option value="3km">Within 3 km</option>
              </select>
            </div>
          </aside>

          {/* Main Results Column */}
          <div className="lg:col-span-9 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
                  {displayed.length} exact-match listings for &ldquo;{query}&rdquo;
                </h1>
                <p className="text-[12px] text-light-on-surface-variant">
                  Approved medical stores only · Prices in INR (₹) · No automatic drug substitution
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[12px] font-semibold text-light-on-surface-variant" htmlFor="sort-select">
                  Sort:
                </label>
                <select
                  id="sort-select"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                >
                  <option value="distance">Distance (nearest)</option>
                  <option value="price_asc">Price (low to high)</option>
                  <option value="freshness">Freshness (most recent)</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 text-[14px]">
                {error}
              </div>
            )}

            {loading ? (
              <div className="flex flex-col gap-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 rounded-lg bg-light-surface-container-low border border-light-outline-variant animate-pulse"
                  />
                ))}
              </div>
            ) : displayed.length === 0 ? (
              <div className="bg-light-surface-container-lowest rounded-lg p-8 border border-light-outline-variant flex flex-col gap-4">
                <div>
                  <h2 className="font-headline text-[18px] font-semibold text-light-on-surface">
                    No matching stores found
                  </h2>
                  <p className="text-[14px] text-light-on-surface-variant mt-1">
                    No approved medical store has active sellable stock for &ldquo;{query}&rdquo; in this area. Per patient safety rules, Medistock does not substitute alternative drugs.
                  </p>
                </div>
                {suggestions.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-[12px] font-semibold text-light-on-surface-variant">
                      Try searching one of these catalog items:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {suggestions.map((med) => (
                        <button
                          key={med.id}
                          type="button"
                          onClick={() => {
                            setQuery(med.name);
                            executeSearch(med.name, location, sort);
                          }}
                          className="px-3 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[13px] font-semibold hover:bg-light-surface-container"
                        >
                          {med.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              displayed.map((item) => (
                <article
                  key={item.listingId}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[18px] font-semibold text-light-on-surface">{item.storeName}</h2>
                      {item.isStale ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-warning-container text-on-warning-container text-[12px] font-semibold">
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            schedule
                          </span>
                          <span>Stale · Updated {formatVerifiedAgo(item.hoursSinceVerified)}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-success-container text-on-success-container text-[12px] font-semibold">
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            verified
                          </span>
                          <span>In stock · Verified {formatVerifiedAgo(item.hoursSinceVerified)}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[14px] text-light-on-surface-variant">
                      {item.medicineName} · {item.packSize}
                    </p>
                    <p className="text-[12px] text-light-on-surface-variant">
                      {item.storeAddress}, {item.storeCity} · {item.distanceKm.toFixed(1)} km · {item.storeHours} ·{' '}
                      {classificationLabel(item.classification)}
                    </p>
                    <div className="flex items-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/medicine/${item.medicineId}`)}
                        className="text-[12px] font-semibold text-light-primary hover:underline"
                      >
                        Medicine details
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/compare/${item.medicineId}`)}
                        className="text-[12px] font-semibold text-light-secondary hover:underline"
                      >
                        Compare pack prices
                      </button>
                    </div>
                  </div>
                  <div className="flex md:flex-col items-center md:items-end justify-between gap-3 shrink-0">
                    <div className="text-left md:text-right">
                      <span className="font-mono text-[20px] font-semibold text-light-on-surface tabular-nums block">
                        {formatInr(item.price)}
                      </span>
                      {item.unitPrice !== null && (
                        <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                          {formatInr(item.unitPrice)} / {item.unitLabel}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/store/${item.storeId}`)}
                      className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary text-[14px] font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors whitespace-nowrap"
                    >
                      View store
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
