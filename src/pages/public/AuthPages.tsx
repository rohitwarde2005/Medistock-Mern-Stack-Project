import React, { useState } from 'react';
import { apiFetch, setStoredToken } from '../../lib/api.ts';
import { newOperationKey } from '../../lib/format.ts';
import type { PublicUser } from '../../types/medistock.ts';

interface AuthProps {
  onNavigate: (route: string) => void;
  onAuthSuccess: (user: PublicUser) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Patient (Asha)', email: 'asha@example.in', roleHint: 'Discovery & favorites' },
  { label: 'Store Owner (Meera)', email: 'meera@janatamedicals.in', roleHint: 'Janata Medical & Surgicals' },
  { label: 'Counter Staff (Sameer)', email: 'sameer@janatamedicals.in', roleHint: 'POS & eligible stock' },
  { label: 'Pharmacist (Dr. Kavita)', email: 'kavita@janatamedicals.in', roleHint: 'Offline Rx check' },
  { label: 'Wholesaler (Neha)', email: 'neha@medsupplykarnataka.in', roleHint: 'MedSupply Karnataka' },
  { label: 'Admin (Arun)', email: 'arun.admin@medistock.in', roleHint: 'Platform governance' },
];

export function LoginPage({ onNavigate, onAuthSuccess }: AuthProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      setStoredToken(data.token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitCredentials(email, password);
  }

  return (
    <div className="min-h-[calc(100vh-8rem)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg flex flex-col gap-6">
        <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
              Sign in to Medistock
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Role-scoped access for patients, pharmacy staff, wholesalers, and administrators.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="meera@janatamedicals.in"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-light-on-surface">Password</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/recovery')}
                  className="text-[12px] font-semibold text-light-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold transition-colors"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-light-on-surface-variant">
                Pilot Demo Accounts (Sample Data)
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                Password: Medistock@2026
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword('Medistock@2026');
                    submitCredentials(acct.email, 'Medistock@2026');
                  }}
                  className="text-left p-2.5 rounded bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant/80 transition-colors"
                >
                  <span className="block text-[12px] font-semibold text-light-on-surface">{acct.label}</span>
                  <span className="block text-[11px] text-light-on-surface-variant">{acct.roleHint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-2 text-center">
            <p className="text-[12px] text-light-on-surface-variant">
              New patient?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="text-light-primary font-semibold hover:underline"
              >
                Create a free account
              </button>
            </p>
            <p className="text-[12px] text-light-on-surface-variant">
              Licensed pharmacy or wholesaler?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/partner-apply')}
                className="text-light-secondary font-semibold hover:underline"
              >
                Apply as partner
              </button>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

export function RegisterPage({ onNavigate, onAuthSuccess }: AuthProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [preferredPin, setPreferredPin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, preferredPin, password }),
      });
      setStoredToken(data.token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-8rem)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
              Create patient account
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Optional free account to save your default PIN code and favorite pharmacies. Searching never requires login.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Full name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Asha Deshmukh"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="asha.deshmukh@example.in"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Default 6-digit PIN code (optional)</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={preferredPin}
                onChange={(e) => setPreferredPin(e.target.value)}
                placeholder="560038"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] font-mono text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Password (min 8 characters)</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold"
            >
              {loading ? 'Creating account...' : 'Create free account'}
            </button>
          </form>

          <p className="text-[12px] text-light-on-surface-variant text-center">
            Already registered?{' '}
            <button type="button" onClick={() => onNavigate('/login')} className="text-light-primary font-semibold hover:underline">
              Sign in
            </button>
          </p>
        </section>
      </div>
    </div>
  );
}

export function PartnerApplicationPage({ onNavigate }: { onNavigate: (route: string) => void }) {
  const [type, setType] = useState<'store' | 'wholesaler'>('store');
  const [businessName, setBusinessName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [stateName, setStateName] = useState('Karnataka');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; organization: { id: string; name: string } }>(
        '/api/auth/partner-apply',
        {
          method: 'POST',
          body: JSON.stringify({
            type,
            businessName,
            licenseNumber,
            ownerName,
            email,
            phone,
            address,
            city,
            state: stateName,
            pin,
            password,
          }),
        }
      );
      setSubmittedMsg(`${res.organization.name} (${res.organization.id}): ${res.message}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
            Apply as a licensed partner
          </h1>
          <p className="text-[14px] text-light-on-surface-variant">
            Free onboarding for Indian medical stores and pharmaceutical wholesalers. Applications require administrator drug license verification before publishing stock or transacting.
          </p>
        </div>

        {submittedMsg ? (
          <div className="p-5 rounded-lg bg-success-container text-on-success-container flex flex-col gap-3">
            <h2 className="font-headline text-[18px] font-semibold">Application queued for review</h2>
            <p className="text-[14px]">{submittedMsg}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/discovery')}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
              >
                Return to public search
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-[13px] font-semibold"
              >
                Partner sign in
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Partner type">
              <button
                type="button"
                onClick={() => setType('store')}
                className={`flex items-center gap-2.5 p-3.5 rounded border text-left ${
                  type === 'store'
                    ? 'border-light-primary bg-light-surface-container-low'
                    : 'border-light-outline-variant bg-light-surface-container-lowest'
                }`}
              >
                <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                  local_pharmacy
                </span>
                <span className="text-[14px] font-semibold text-light-on-surface">Medical Store</span>
              </button>
              <button
                type="button"
                onClick={() => setType('wholesaler')}
                className={`flex items-center gap-2.5 p-3.5 rounded border text-left ${
                  type === 'wholesaler'
                    ? 'border-light-primary bg-light-surface-container-low'
                    : 'border-light-outline-variant bg-light-surface-container-lowest'
                }`}
              >
                <span className="material-symbols-outlined text-[20px] text-light-secondary" aria-hidden="true">
                  warehouse
                </span>
                <span className="text-[14px] font-semibold text-light-on-surface">Wholesaler</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Registered business name</span>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Janata Medical & Surgicals"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Drug license number</span>
                <input
                  type="text"
                  required
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="KA-BLR2-20B-44912"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Owner / authorized contact</span>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Meera Rao"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Official email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@pharmacy.in"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Business phone</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 80 4123 9800"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Portal password (min 8 chars)</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set password for store login"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-light-on-surface">Store / warehouse street address</span>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="742, 100 Feet Road, Indiranagar"
                className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">City</span>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">State</span>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">6-digit PIN code</span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="560038"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold"
            >
              {loading ? 'Submitting application...' : 'Submit partner application'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export function AccountRecoveryPage({ onNavigate }: { onNavigate: (route: string) => void }) {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [demoResetCode, setDemoResetCode] = useState<string | undefined>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; demoResetCode?: string }>('/api/auth/recovery-request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(res.message);
      setDemoResetCode(res.demoResetCode);
      if (res.demoResetCode) {
        setToken(res.demoResetCode);
      }
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send recovery code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recovery-reset', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-8rem)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <section className="bg-light-surface-container-lowest rounded-lg p-7 border border-light-outline-variant flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
              Account recovery
            </h1>
            <p className="text-[14px] text-light-on-surface-variant">
              Issue a single-use, 30-minute expiring reset token. Store employee accounts must be managed or reset by the Store Owner.
            </p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
              {error}
            </div>
          )}

          {message && (
            <div className="p-3.5 rounded bg-success-container text-on-success-container text-[13px] font-medium flex flex-col gap-1">
              <span>{message}</span>
              {demoResetCode && (
                <span className="font-mono text-[12px]">
                  Local demo token issued: {demoResetCode}
                </span>
              )}
            </div>
          )}

          {step === 'request' ? (
            <form onSubmit={handleRequest} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Registered email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="asha@example.in"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface"
                />
              </label>
              <button
                type="submit"
                disabled={loading}
                className="w-full px-5 py-3 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
              >
                {loading ? 'Issuing token...' : 'Send recovery link'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">Single-use reset code</span>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="RST-XXXX"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] font-mono text-light-on-surface"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-light-on-surface">New password (min 8 chars)</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[15px] text-light-on-surface"
                />
              </label>
              <button
                type="submit"
                disabled={loading}
                className="w-full px-5 py-3 rounded bg-light-primary text-light-on-primary text-[14px] font-semibold hover:bg-light-primary-container"
              >
                {loading ? 'Updating...' : 'Set new password'}
              </button>
              <button
                type="button"
                onClick={() => setStep('request')}
                className="text-[13px] font-semibold text-light-primary hover:underline"
              >
                Request another token
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="text-[13px] font-semibold text-light-on-surface-variant hover:text-light-on-surface text-center"
          >
            Back to sign in
          </button>
        </section>
      </div>
    </div>
  );
}

export function HelpIssueReportPage({ prefilledRef = '' }: { prefilledRef?: string }) {
  const [category, setCategory] = useState('Inaccurate stock or price listing');
  const [reference, setReference] = useState(prefilledRef);
  const [description, setDescription] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [opKey, setOpKey] = useState(() => newOperationKey('issue'));
  const [error, setError] = useState('');
  const [submittedIssueId, setSubmittedIssueId] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ issue: { id: string } }>('/api/public/issues', {
        method: 'POST',
        body: JSON.stringify({
          category,
          reference,
          description,
          reporterEmail,
          idempotencyKey: opKey,
        }),
      });
      setSubmittedIssueId(res.issue.id);
      setDescription('');
      setReference('');
      setOpKey(newOperationKey('issue'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <section className="lg:col-span-5 flex flex-col gap-4">
        <h1 className="font-headline text-[24px] font-semibold text-light-on-surface">
          Frequently asked questions
        </h1>
        <div className="bg-light-surface-container-low rounded-lg p-5 flex flex-col gap-2">
          <h2 className="text-[16px] font-semibold text-light-on-surface">
            Can I reserve or order medicine online?
          </h2>
          <p className="text-[14px] text-light-on-surface-variant">
            No. Medistock is a discovery platform. Visit the medical store in person to pay and pick up your medicine.
          </p>
        </div>
        <div className="bg-light-surface-container-low rounded-lg p-5 flex flex-col gap-2">
          <h2 className="text-[16px] font-semibold text-light-on-surface">
            Why is a listing marked “Stale”?
          </h2>
          <p className="text-[14px] text-light-on-surface-variant">
            Listings not verified by the store in the last 24 hours are flagged stale. Call the store before traveling.
          </p>
        </div>
        <div className="bg-light-surface-container-low rounded-lg p-5 flex flex-col gap-2">
          <h2 className="text-[16px] font-semibold text-light-on-surface">
            Do I upload my prescription here?
          </h2>
          <p className="text-[14px] text-light-on-surface-variant">
            Never. Prescriptions are checked offline by the licensed pharmacist at the store counter.
          </p>
        </div>
      </section>

      <section className="lg:col-span-7 bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-[24px] font-semibold text-light-on-surface">
            Report an issue or inaccurate listing
          </h2>
          <p className="text-[14px] text-light-on-surface-variant">
            Help administrators keep store hours, prices, and stock status accurate.
          </p>
        </div>

        <div className="bg-warning-container text-on-warning-container rounded p-3.5 flex items-start gap-2.5" role="alert">
          <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
            privacy_tip
          </span>
          <p className="text-[12px]">
            Do not include personal health conditions, diagnosis, or prescription details in this report.
          </p>
        </div>

        {submittedIssueId && (
          <div className="p-4 rounded bg-success-container text-on-success-container text-[13px] font-medium">
            Report <span className="font-mono font-semibold">{submittedIssueId}</span> submitted to platform administrators for investigation.
          </div>
        )}

        {error && (
          <div role="alert" className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-[13px] font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-light-on-surface">Issue category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
            >
              <option>Inaccurate stock or price listing</option>
              <option>Wrong store hours or phone number</option>
              <option>Account or login issue</option>
              <option>Other platform feedback</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-light-on-surface">
              Store or medicine reference (optional)
            </span>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. Arogya Kendra Store · Metformin 500 mg"
              className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-light-on-surface">Description</span>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what was inaccurate or what issue you encountered..."
              className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-light-on-surface">
              Your email for follow-up (optional)
            </span>
            <input
              type="email"
              value={reporterEmail}
              onChange={(e) => setReporterEmail(e.target.value)}
              placeholder="you@example.in"
              className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px] text-light-on-surface"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 text-[14px] font-semibold"
          >
            {loading ? 'Submitting...' : 'Submit report'}
          </button>
        </form>
      </section>
    </div>
  );
}
