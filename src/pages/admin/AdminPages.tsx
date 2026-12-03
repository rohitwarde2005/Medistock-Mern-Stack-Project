import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatIstTimestamp } from '../../lib/format.ts';
import type {
  AuditEvent,
  CanonicalMedicine,
  Organization,
  SupportIssue,
} from '../../types/medistock.ts';

interface AdminDashboardData {
  counts: {
    pendingPartners: number;
    approvedStores: number;
    approvedWholesalers: number;
    suspendedOrgs: number;
    openIssues: number;
    activeMedicines: number;
  };
  organizations: Organization[];
  medicines: CanonicalMedicine[];
  issues: SupportIssue[];
  auditLogs: AuditEvent[];
}

export function AdminPortalPages({
  tab,
  onNavigate,
}: {
  tab: 'dashboard' | 'approvals' | 'participants' | 'catalog' | 'issues' | 'audit';
  onNavigate: (route: string) => void;
}) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [reasonByOrg, setReasonByOrg] = useState<Record<string, string>>({});
  const [resolutionNoteByIssue, setResolutionNoteByIssue] = useState<Record<string, string>>({});
  const [auditFilter, setAuditFilter] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Add canonical medicine state
  const [medName, setMedName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [strength, setStrength] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [packSize, setPackSize] = useState('Strip of 10 tablets');
  const [unitsPerPack, setUnitsPerPack] = useState('10');
  const [unitLabel, setUnitLabel] = useState('tab');
  const [classification, setClassification] = useState<CanonicalMedicine['classification']>('rx_required');

  async function reload() {
    setLoading(true);
    try {
      const res = await apiFetch<AdminDashboardData>('/api/admin/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
  }, [tab]);

  async function decideOrganization(orgId: string, decision: 'approved' | 'rejected' | 'suspended') {
    setError('');
    setFeedback('');
    const reason =
      reasonByOrg[orgId] ||
      (decision === 'approved'
        ? 'Drug license verified against state pharmacy registry'
        : decision === 'suspended'
        ? 'Listing discrepancy under investigation'
        : 'Incomplete license documentation');
    try {
      await apiFetch(`/api/admin/organizations/${orgId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      setFeedback(`Organization ${orgId} updated to ${decision}.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update organization.');
    }
  }

  async function handleAddMedicine(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/admin/catalog', {
        method: 'POST',
        body: JSON.stringify({
          name: medName,
          genericName,
          strength,
          dosageForm,
          packSize,
          unitsPerPack: Number(unitsPerPack),
          unitLabel,
          classification,
        }),
      });
      setMedName('');
      setGenericName('');
      setStrength('');
      setFeedback('Canonical medicine SKU published.');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add medicine.');
    }
  }

  async function updateMedClassification(med: CanonicalMedicine, nextClass: CanonicalMedicine['classification']) {
    setError('');
    try {
      await apiFetch(`/api/admin/catalog/${med.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ classification: nextClass }),
      });
      setFeedback(`Updated classification for ${med.name}.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update medicine.');
    }
  }

  async function toggleRetireMed(med: CanonicalMedicine) {
    setError('');
    try {
      const nextStatus = med.status === 'active' ? 'retired' : 'active';
      await apiFetch(`/api/admin/catalog/${med.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(`${med.id} status set to ${nextStatus}.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update medicine status.');
    }
  }

  async function resolveIssue(issueId: string, status: 'investigating' | 'resolved') {
    setError('');
    setFeedback('');
    const resolutionReason =
      resolutionNoteByIssue[issueId] ||
      (status === 'resolved'
        ? 'Verified with pharmacy owner and updated listing'
        : 'Assigned for store verification check');
    try {
      await apiFetch(`/api/admin/issues/${issueId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status, resolutionReason }),
      });
      setFeedback(`Issue ${issueId} marked ${status}.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve issue.');
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[12px] text-light-on-surface-variant">
            PLATFORM GOVERNANCE · FR-ADM-01 TO FR-ADM-03
          </span>
          <h1 className="font-headline text-[32px] font-bold text-light-on-surface">
            {tab === 'dashboard'
              ? 'Platform governance overview'
              : tab === 'approvals'
              ? 'Partner approval queue'
              : tab === 'participants'
              ? 'Participant management'
              : tab === 'catalog'
              ? 'Canonical medicine catalog'
              : tab === 'issues'
              ? 'Inaccurate listing & issue management'
              : 'Audit logs'}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'dashboard', label: 'Dashboard', route: '/admin/dashboard' },
            { id: 'approvals', label: 'Approval Queue', route: '/admin/approvals' },
            { id: 'participants', label: 'Participants', route: '/admin/participants' },
            { id: 'catalog', label: 'Canonical Catalog', route: '/admin/catalog' },
            { id: 'issues', label: 'Issues', route: '/admin/issues' },
            { id: 'audit', label: 'Audit Logs', route: '/admin/audit' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`px-3.5 py-2 rounded text-[12px] font-semibold ${
                tab === item.id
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
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Pending partner reviews</span>
                  <span className="font-headline text-[24px] font-bold text-light-primary tabular-nums">
                    {data.counts.pendingPartners} applications
                  </span>
                </article>
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Approved stores &amp; wholesalers</span>
                  <span className="font-headline text-[24px] font-bold text-light-secondary tabular-nums">
                    {data.counts.approvedStores} stores · {data.counts.approvedWholesalers} wholesalers
                  </span>
                </article>
                <article className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant">
                  <span className="text-[12px] font-semibold text-light-on-surface-variant block">Open listing issues</span>
                  <span className="font-headline text-[24px] font-bold tabular-nums">{data.counts.openIssues}</span>
                </article>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline text-[18px] font-semibold">Pending license verifications</h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('/admin/approvals')}
                      className="text-[12px] font-semibold text-light-primary hover:underline"
                    >
                      Review queue
                    </button>
                  </div>
                  {data.organizations.filter((o) => o.status === 'pending').map((o) => (
                    <div key={o.id} className="p-3.5 rounded bg-light-surface-container-low flex justify-between items-center">
                      <div>
                        <span className="text-[14px] font-semibold block">{o.name}</span>
                        <span className="font-mono text-[12px] text-light-on-surface-variant">
                          {o.type.toUpperCase()} · {o.licenseNumber} · {o.city}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => decideOrganization(o.id, 'approved')}
                        className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                      >
                        Approve
                      </button>
                    </div>
                  ))}
                  {data.organizations.filter((o) => o.status === 'pending').length === 0 && (
                    <p className="text-[14px] text-light-on-surface-variant">All partner applications reviewed.</p>
                  )}
                </section>

                <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline text-[18px] font-semibold">Recent reported issues</h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('/admin/issues')}
                      className="text-[12px] font-semibold text-light-primary hover:underline"
                    >
                      Manage issues
                    </button>
                  </div>
                  {data.issues.slice(0, 3).map((iss) => (
                    <div key={iss.id} className="p-3.5 rounded bg-light-surface-container-low flex justify-between items-start gap-3">
                      <div>
                        <span className="font-mono text-[12px] font-bold block">
                          {iss.id} · {iss.category}
                        </span>
                        <span className="text-[13px] text-light-on-surface-variant">{iss.description}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[11px] font-semibold uppercase shrink-0">
                        {iss.status}
                      </span>
                    </div>
                  ))}
                </section>
              </div>
            </>
          )}

          {(tab === 'approvals' || tab === 'participants') && (
            <section className="flex flex-col gap-4">
              {data.organizations
                .filter((o) => (tab === 'approvals' ? o.status === 'pending' : true))
                .map((org) => (
                  <article
                    key={org.id}
                    className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-[16px] font-bold block">
                          {org.name} ({org.type.toUpperCase()})
                        </span>
                        <span className="font-mono text-[12px] text-light-on-surface-variant">
                          License {org.licenseNumber} · Owner {org.ownerName} · {org.city} {org.pin}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase ${
                          org.status === 'approved'
                            ? 'bg-success-container text-on-success-container'
                            : org.status === 'pending'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {org.status}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 items-center">
                      <input
                        type="text"
                        value={reasonByOrg[org.id] || ''}
                        onChange={(e) => setReasonByOrg((p) => ({ ...p, [org.id]: e.target.value }))}
                        placeholder="Governance decision / audit reason..."
                        className="flex-1 w-full px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                      />
                      <div className="flex gap-2 shrink-0">
                        {org.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => decideOrganization(org.id, 'approved')}
                            className="px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        {org.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => decideOrganization(org.id, 'rejected')}
                            className="px-3.5 py-2 rounded bg-light-error-container text-light-on-error-container text-[12px] font-semibold"
                          >
                            Reject
                          </button>
                        )}
                        {org.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => decideOrganization(org.id, 'suspended')}
                            className="px-3.5 py-2 rounded bg-light-error-container text-light-on-error-container text-[12px] font-semibold"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
            </section>
          )}

          {tab === 'catalog' && (
            <div className="flex flex-col gap-6">
              <section className="bg-light-surface-container-lowest rounded-lg p-6 border border-light-outline-variant">
                <h2 className="font-headline text-[18px] font-semibold mb-4">Add canonical medicine SKU (FR-ADM-01)</h2>
                <form onSubmit={handleAddMedicine} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <input
                    type="text"
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="Medicine name (e.g. Cetirizine 10 mg)"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                  <input
                    type="text"
                    required
                    value={genericName}
                    onChange={(e) => setGenericName(e.target.value)}
                    placeholder="Generic salt"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                  <input
                    type="text"
                    required
                    value={strength}
                    onChange={(e) => setStrength(e.target.value)}
                    placeholder="Strength (e.g. 10 mg)"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                  <input
                    type="text"
                    required
                    value={packSize}
                    onChange={(e) => setPackSize(e.target.value)}
                    placeholder="Pack size"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                  <input
                    type="text"
                    required
                    value={dosageForm}
                    onChange={(e) => setDosageForm(e.target.value)}
                    placeholder="Dosage form"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  />
                  <input
                    type="number"
                    min="1"
                    required
                    value={unitsPerPack}
                    onChange={(e) => setUnitsPerPack(e.target.value)}
                    placeholder="Units per pack"
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px] font-mono"
                  />
                  <select
                    value={classification}
                    onChange={(e) => setClassification(e.target.value as CanonicalMedicine['classification'])}
                    className="px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                  >
                    <option value="otc">OTC</option>
                    <option value="rx_required">Rx Required</option>
                    <option value="strict_rx">Strict Rx</option>
                    <option value="unknown">Unknown (Blocked until verified)</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-semibold"
                  >
                    Create canonical SKU
                  </button>
                </form>
              </section>

              <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Medicine &amp; Strength</th>
                        <th className="px-4 py-3">Form &amp; Pack</th>
                        <th className="px-4 py-3">Classification</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {data.medicines.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-3 font-mono text-[12px]">{m.id}</td>
                          <td className="px-4 py-3">
                            <span className="text-[14px] font-semibold block">{m.name}</span>
                            <span className="text-[12px] text-light-on-surface-variant">
                              {m.genericName} · {m.strength}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[13px]">
                            {m.dosageForm} · {m.packSize}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={m.classification}
                              onChange={(e) =>
                                updateMedClassification(m, e.target.value as CanonicalMedicine['classification'])
                              }
                              className="px-2.5 py-1 rounded border border-light-outline-variant text-[12px]"
                            >
                              <option value="otc">otc</option>
                              <option value="rx_required">rx_required</option>
                              <option value="strict_rx">strict_rx</option>
                              <option value="unknown">unknown</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 text-[12px] font-semibold uppercase">{m.status}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleRetireMed(m)}
                              className="text-[12px] font-semibold text-light-primary hover:underline"
                            >
                              {m.status === 'active' ? 'Retire' : 'Activate'}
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

          {tab === 'issues' && (
            <section className="flex flex-col gap-4">
              {data.issues.map((iss) => (
                <article
                  key={iss.id}
                  className="bg-light-surface-container-lowest rounded-lg p-5 border border-light-outline-variant flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono text-[14px] font-bold block">
                        {iss.id} · {iss.category}
                      </span>
                      <span className="text-[12px] text-light-on-surface-variant">
                        Ref: {iss.reference} · Reported {formatIstTimestamp(iss.createdAt)}
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container text-[11px] font-semibold uppercase">
                      {iss.status}
                    </span>
                  </div>
                  <p className="text-[14px] text-light-on-surface">{iss.description}</p>
                  {iss.resolutionReason && (
                    <p className="text-[12px] text-light-secondary font-medium">
                      Resolution: {iss.resolutionReason} ({iss.assignedTo})
                    </p>
                  )}
                  {iss.status !== 'resolved' && (
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={resolutionNoteByIssue[iss.id] || ''}
                        onChange={(e) => setResolutionNoteByIssue((p) => ({ ...p, [iss.id]: e.target.value }))}
                        placeholder="Resolution note or investigation finding..."
                        className="flex-1 px-3 py-2 rounded border border-light-outline-variant text-[13px]"
                      />
                      <button
                        type="button"
                        onClick={() => resolveIssue(iss.id, 'investigating')}
                        className="px-3.5 py-2 rounded bg-light-surface-container-low border border-light-outline-variant text-[12px] font-semibold"
                      >
                        Mark investigating
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveIssue(iss.id, 'resolved')}
                        className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-[12px] font-semibold"
                      >
                        Resolve issue
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </section>
          )}

          {tab === 'audit' && (
            <div className="flex flex-col gap-4">
              <input
                type="search"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                placeholder="Filter audit logs by actor, action, resource, or outcome..."
                className="w-full max-w-md px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[14px]"
              />
              <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                        <th className="px-4 py-3">Timestamp (IST)</th>
                        <th className="px-4 py-3">Actor</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Resource</th>
                        <th className="px-4 py-3">Outcome</th>
                        <th className="px-4 py-3">Reason / Correlation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {data.auditLogs
                        .filter((evt) => {
                          if (!auditFilter.trim()) return true;
                          const q = auditFilter.trim().toLowerCase();
                          return `${evt.actorName} ${evt.action} ${evt.resourceId} ${evt.outcome} ${evt.reason || ''}`
                            .toLowerCase()
                            .includes(q);
                        })
                        .map((evt) => (
                          <tr key={evt.id}>
                            <td className="px-4 py-3 font-mono text-[12px] whitespace-nowrap">
                              {formatIstTimestamp(evt.timestamp)}
                            </td>
                            <td className="px-4 py-3 text-[13px]">
                              <span className="font-semibold block">{evt.actorName}</span>
                              <span className="text-[11px] text-light-on-surface-variant">{evt.actorRole}</span>
                            </td>
                            <td className="px-4 py-3 font-mono text-[12px]">{evt.action}</td>
                            <td className="px-4 py-3 font-mono text-[12px]">
                              {evt.resourceType}: {evt.resourceId}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                                  evt.outcome === 'success'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-error-container text-light-on-error-container'
                                }`}
                              >
                                {evt.outcome}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[12px] text-light-on-surface-variant">
                              {evt.reason || evt.correlationId}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
