import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { classificationLabel, formatInr } from '../../lib/format.ts';
import type { CanonicalMedicine, PublicListing, PublicUser } from '../../types/medistock.ts';

interface MedicineDetailsPageProps {
  medicineId: string;
  user: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  onNavigate: (route: string) => void;
}

export function MedicineDetailsPage({
  medicineId,
  user,
  onUserUpdated,
  onNavigate,
}: MedicineDetailsPageProps) {
  const [medicine, setMedicine] = useState<CanonicalMedicine | null>(null);
  const [identicalOffers, setIdenticalOffers] = useState<PublicListing[]>([]);
  const [otherPacks, setOtherPacks] = useState<
    Array<{ medicine: CanonicalMedicine; storeCount: number; minPrice: number | null }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiFetch<{
      medicine: CanonicalMedicine;
      identicalOffers: PublicListing[];
      otherPacks: Array<{ medicine: CanonicalMedicine; storeCount: number; minPrice: number | null }>;
    }>(`/api/public/medicines/${encodeURIComponent(medicineId)}`)
      .then((res) => {
        setMedicine(res.medicine);
        setIdenticalOffers(res.identicalOffers);
        setOtherPacks(res.otherPacks);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load medicine details.'))
      .finally(() => setLoading(false));
  }, [medicineId]);

  const isFavorite = Boolean(user?.favoriteMedicines?.includes(medicineId));

  async function toggleFavorite() {
    if (!user || user.role !== 'patient') {
      onNavigate('/login');
      return;
    }
    const res = await apiFetch<{ user: PublicUser }>('/api/patient/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ kind: 'medicine', id: medicineId }),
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

  if (error || !medicine) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-lg bg-light-error-container text-light-on-error-container p-6">
          {error || 'Medicine not found.'}
        </div>
      </div>
    );
  }

  const minPrice = identicalOffers.length > 0 ? Math.min(...identicalOffers.map((o) => o.price)) : null;
  const maxPrice = identicalOffers.length > 0 ? Math.max(...identicalOffers.map((o) => o.price)) : null;

  return (
    <div className="py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col gap-6">
        <button
          type="button"
          onClick={() => onNavigate('/search?q=' + encodeURIComponent(medicine.name))}
          className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-light-primary hover:underline w-fit"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to search results</span>
        </button>

        <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[13px] text-light-on-surface-variant">
                CANONICAL SKU · {medicine.id}
              </span>
              <h1 className="font-headline text-[30px] font-bold text-light-on-surface">{medicine.name}</h1>
              <p className="text-[16px] text-light-on-surface-variant">
                {medicine.dosageForm} · Standard pack: {medicine.packSize}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center px-3 py-1 rounded bg-light-surface-variant text-light-on-surface-variant text-[12px] font-semibold">
                {classificationLabel(medicine.classification)}
              </span>
              {(!user || user.role === 'patient') && (
                <button
                  type="button"
                  onClick={toggleFavorite}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-low text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {isFavorite ? 'bookmark_added' : 'bookmark_add'}
                  </span>
                  <span>{isFavorite ? 'Saved' : 'Save medicine'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-light-surface-container-low rounded p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-semibold text-light-on-surface-variant">Active ingredient</span>
              <span className="text-[16px] font-semibold text-light-on-surface">{medicine.genericName}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-semibold text-light-on-surface-variant">Strength</span>
              <span className="font-mono text-[16px] font-semibold text-light-on-surface tabular-nums">
                {medicine.strength}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-semibold text-light-on-surface-variant">Dosage form</span>
              <span className="text-[16px] font-semibold text-light-on-surface">{medicine.dosageForm}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-semibold text-light-on-surface-variant">Canonical pack</span>
              <span className="text-[16px] font-semibold text-light-on-surface">{medicine.packSize}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-light-outline-variant">
            <p className="text-[14px] text-light-on-surface-variant">
              {identicalOffers.length > 0 && minPrice !== null && maxPrice !== null ? (
                <>
                  Available at <strong className="text-light-on-surface">{identicalOffers.length} approved stores</strong>{' '}
                  from <span className="font-mono text-light-on-surface tabular-nums">{formatInr(minPrice)}</span> to{' '}
                  <span className="font-mono text-light-on-surface tabular-nums">{formatInr(maxPrice)}</span>.
                </>
              ) : (
                'No verified store offers currently active for this canonical pack.'
              )}
            </p>
            <button
              type="button"
              onClick={() => onNavigate(`/compare/${medicine.id}`)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors text-[14px] font-semibold whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                compare_arrows
              </span>
              <span>Compare identical packs</span>
            </button>
          </div>
        </section>

        {/* Other Pack Sizes */}
        <section className="bg-light-surface-container-low rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
              Other pack sizes for this strength
            </h2>
            <p className="text-[12px] text-light-on-surface-variant">
              Different pack sizes are listed separately and never mixed into the same price comparison.
            </p>
          </div>

          {otherPacks.length === 0 ? (
            <p className="text-[14px] text-light-on-surface-variant">
              No other pack configurations registered for {medicine.genericName} {medicine.strength}.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {otherPacks.map((entry) => (
                <div
                  key={entry.medicine.id}
                  className="bg-light-surface-container-lowest rounded-lg p-4 border border-light-outline-variant flex items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="text-[16px] font-semibold text-light-on-surface">{entry.medicine.packSize}</h3>
                    <p className="text-[12px] text-light-on-surface-variant">
                      {entry.storeCount > 0 && entry.minPrice !== null
                        ? `${entry.storeCount} store(s) · from ${formatInr(entry.minPrice)}`
                        : 'No current stock reported'}
                    </p>
                  </div>
                  {entry.storeCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/medicine/${entry.medicine.id}`)}
                      className="px-3.5 py-2 rounded bg-light-surface-container-low text-light-on-surface text-[12px] font-semibold hover:bg-light-surface-container"
                    >
                      View offers
                    </button>
                  ) : (
                    <span className="text-[12px] font-semibold text-light-outline">Unavailable</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
