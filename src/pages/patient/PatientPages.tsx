import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import type { CanonicalMedicine, Organization, PublicUser } from '../../types/medistock.ts';

interface PatientDashboardData {
  recent: Array<{
    query: string;
    pin: string;
    medicineId: string;
    searchedAt: string;
    medicine?: CanonicalMedicine;
    storeCount: number;
  }>;
  favoriteMedicines: Array<{
    medicine: CanonicalMedicine;
    storeCount: number;
  }>;
  favoriteStores: Organization[];
}

export function PatientDashboardPage({
  user,
  onNavigate,
  onUserUpdated,
}: {
  user: PublicUser;
  onNavigate: (route: string) => void;
  onUserUpdated: (user: PublicUser) => void;
}) {
  const [data, setData] = useState<PatientDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<PatientDashboardData>('/api/patient/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleRemoveFavorite(kind: 'medicine' | 'store', id: string) {
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/patient/favorites/toggle', {
        method: 'POST',
        body: JSON.stringify({ kind, id }),
      });
      onUserUpdated(res.user);
      await loadDashboard();
    } catch {
      // ignore
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-light-surface-container-low rounded-lg p-6 border border-light-outline-variant">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
            Welcome back, {user.name.split(' ')[0]}
          </h1>
          <p className="text-[14px] text-light-on-surface-variant">
            Default discovery area:{' '}
            <span className="font-mono text-light-on-surface">
              PIN {user.preferredPin || '560038'} · {user.preferredCity || 'Bengaluru, Karnataka'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/patient/settings')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-[14px] font-semibold"
          >
            Edit preferences
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/discovery')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              search
            </span>
            New medicine search
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-lg bg-light-surface-container-low animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-4">
            <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
              Recent medicine searches
            </h2>
            {!data || data.recent.length === 0 ? (
              <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface-variant">
                No recent searches saved yet. Search any medicine to track live local stock.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {data.recent.map((item) => (
                  <article
                    key={item.medicineId}
                    className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col justify-between gap-4"
                  >
                    <div>
                      <h3 className="text-[16px] font-semibold text-light-on-surface">
                        {item.medicine?.name || item.query}
                      </h3>
                      <p className="text-[12px] text-light-on-surface-variant">
                        {item.medicine ? `${item.medicine.dosageForm} · ${item.medicine.packSize}` : 'Exact pack'} · PIN{' '}
                        {item.pin}
                      </p>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-light-secondary tabular-nums">
                        {item.storeCount} store{item.storeCount === 1 ? '' : 's'} available
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/medicine/${item.medicineId}`)}
                        className="text-[12px] font-semibold text-light-primary hover:underline"
                      >
                        Check stock
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="flex flex-col gap-4">
              <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
                Saved favorite medicines
              </h2>
              {!data || data.favoriteMedicines.length === 0 ? (
                <div className="p-5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface-variant">
                  No saved medicines yet. Save medicines from any medicine details page.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.favoriteMedicines.map(({ medicine, storeCount }) => (
                    <div
                      key={medicine.id}
                      className="bg-light-surface-container-lowest rounded-lg p-4 border border-light-outline-variant flex items-center justify-between gap-4"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/medicine/${medicine.id}`)}
                          className="text-[15px] font-semibold text-light-on-surface hover:text-light-primary text-left"
                        >
                          {medicine.name}
                        </button>
                        <p className="text-[12px] text-light-on-surface-variant">
                          {medicine.packSize} · {storeCount} store{storeCount === 1 ? '' : 's'} stocked
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/compare/${medicine.id}`)}
                          className="text-[12px] font-semibold text-light-secondary hover:underline"
                        >
                          Compare
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFavorite('medicine', medicine.id)}
                          className="text-[12px] font-semibold text-light-on-surface-variant hover:text-light-error"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4">
              <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
                Saved pharmacies
              </h2>
              {!data || data.favoriteStores.length === 0 ? (
                <div className="p-5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface-variant">
                  No saved pharmacies yet. Bookmark trusted local stores from their profile.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.favoriteStores.map((store) => (
                    <div
                      key={store.id}
                      className="bg-light-surface-container-lowest rounded-lg p-4 border border-light-outline-variant flex items-center justify-between gap-4"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/store/${store.id}`)}
                          className="text-[15px] font-semibold text-light-on-surface hover:text-light-primary text-left"
                        >
                          {store.name}
                        </button>
                        <p className="text-[12px] text-light-on-surface-variant">
                          {store.city} {store.pin} · {store.hours}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <a
                          href={`tel:${store.phone.replace(/\s+/g, '')}`}
                          className="text-[12px] font-semibold text-light-primary hover:underline"
                        >
                          Call
                        </a>
                        <button
                          type="button"
                          onClick={() => handleRemoveFavorite('store', store.id)}
                          className="text-[12px] font-semibold text-light-on-surface-variant hover:text-light-error"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export function PatientSettingsPage({
  user,
  onUserUpdated,
  onSignedOut,
}: {
  user: PublicUser;
  onUserUpdated: (user: PublicUser) => void;
  onSignedOut: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [preferredPin, setPreferredPin] = useState(user.preferredPin || '560038');
  const [preferredCity, setPreferredCity] = useState(user.preferredCity || 'Bengaluru, Karnataka');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState('');

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/patient/preferences', {
        method: 'PUT',
        body: JSON.stringify({ name, preferredPin, preferredCity }),
      });
      onUserUpdated(res.user);
      setSavedMsg('Discovery preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletionRequest() {
    setError('');
    try {
      const res = await apiFetch<{ message: string }>('/api/patient/deletion-request', {
        method: 'POST',
      });
      setDeleteMessage(res.message);
      setTimeout(() => {
        onSignedOut();
      }, 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process deletion request.');
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
        Profile &amp; preferences
      </h1>

      <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
        <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
          Discovery preferences
        </h2>

        {savedMsg && (
          <div className="p-3.5 rounded bg-success-container text-on-success-container text-[13px] font-medium">
            {savedMsg}
          </div>
        )}
        {error && (
          <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Full name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Email address</span>
              <input
                type="email"
                disabled
                value={user.email}
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant text-[14px] text-light-on-surface-variant"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Default PIN code</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={preferredPin}
                onChange={(e) => setPreferredPin(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Preferred city</span>
              <input
                type="text"
                value={preferredCity}
                onChange={(e) => setPreferredCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
              />
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
            >
              {saving ? 'Saving...' : 'Save preferences'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-light-surface-container-low rounded-lg p-6 border border-light-outline-variant flex flex-col gap-4">
        <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
          Account correction &amp; deletion
        </h2>
        <p className="text-[14px] text-light-on-surface-variant">
          Per Medistock privacy policy (FR-PRV-01), you can request deletion of your personal profile and saved preferences at any time.
        </p>
        {deleteMessage ? (
          <div className="p-3.5 rounded bg-success-container text-on-success-container text-[13px] font-medium">
            {deleteMessage}
          </div>
        ) : confirmDelete ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDeletionRequest}
              className="px-4 py-2.5 rounded bg-light-error text-light-on-error text-[14px] font-semibold"
            >
              Confirm deletion request
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-4 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-semibold"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container text-[14px] font-semibold"
            >
              Request account deletion
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
