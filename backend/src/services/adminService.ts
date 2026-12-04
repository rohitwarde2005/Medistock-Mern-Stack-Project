import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { CanonicalMedicine, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { recordAudit } from './auditService.js';

export const adminService = {
  async getDashboard() {
    const repo = getRepo();
    const [organizations, medicines, issues, auditLogs] = await Promise.all([
      repo.listOrganizations(),
      repo.listMedicines(),
      repo.listIssues(),
      repo.listAuditLogs(80),
    ]);

    return {
      counts: {
        pendingPartners: organizations.filter((o) => o.status === 'pending').length,
        approvedStores: organizations.filter((o) => o.type === 'store' && o.status === 'approved').length,
        approvedWholesalers: organizations.filter(
          (o) => o.type === 'wholesaler' && o.status === 'approved'
        ).length,
        suspendedOrgs: organizations.filter((o) => o.status === 'suspended').length,
        openIssues: issues.filter((i) => i.status !== 'resolved').length,
        activeMedicines: medicines.filter((m) => m.status === 'active').length,
      },
      organizations,
      medicines,
      issues,
      auditLogs,
    };
  },

  async decideOrganization(
    orgId: string,
    actor: StoredUser,
    decision: 'approved' | 'rejected' | 'suspended',
    reason: string
  ) {
    const repo = getRepo();
    const updated = await repo.withTransaction(async () => {
      const org = await repo.findOrganizationById(orgId);
      if (!org) throw AppError.notFound('Organization not found.');

      const saved = await repo.updateOrganization(orgId, {
        status: decision,
        statusReason: reason.trim(),
      });

      if (decision === 'suspended' || decision === 'rejected') {
        await repo.revokeSessionsByTenantId(orgId);
      }

      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role },
        'organization',
        orgId,
        `partner_${decision}`,
        'success',
        reason.trim()
      );

      return saved!;
    });

    return { organization: updated };
  },

  async createCatalogMedicine(
    actor: StoredUser,
    input: {
      name: string;
      genericName: string;
      brandExample?: string;
      strength: string;
      dosageForm: string;
      packSize: string;
      unitsPerPack: number;
      unitLabel: string;
      classification: CanonicalMedicine['classification'];
    }
  ) {
    const repo = getRepo();
    const med: CanonicalMedicine = {
      id: `MED-${Math.floor(1070 + Math.random() * 8000)}-${crypto.randomBytes(1).toString('hex')}`,
      name: input.name.trim(),
      genericName: input.genericName.trim(),
      brandExample: input.brandExample ? input.brandExample.trim() : undefined,
      strength: input.strength.trim(),
      dosageForm: input.dosageForm.trim(),
      packSize: input.packSize.trim(),
      unitsPerPack: Math.max(1, input.unitsPerPack),
      unitLabel: input.unitLabel.trim(),
      classification: input.classification,
      status: 'active',
    };

    await repo.createMedicine(med);
    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role },
      'medicine',
      med.id,
      'catalog_created',
      'success'
    );
    return { medicine: med };
  },

  async updateCatalogMedicine(
    medId: string,
    actor: StoredUser,
    input: {
      classification?: CanonicalMedicine['classification'];
      status?: CanonicalMedicine['status'];
      mergedIntoId?: string;
      mergeReason?: string;
    }
  ) {
    const repo = getRepo();
    const med = await repo.findMedicineById(medId);
    if (!med) throw AppError.notFound('Medicine not found.');

    const patch: Partial<CanonicalMedicine> = {};
    if (input.classification) patch.classification = input.classification;
    if (input.status) patch.status = input.status;

    if (input.mergedIntoId) {
      if (input.mergedIntoId === medId) {
        throw AppError.badRequest('Cannot merge a medicine into itself.');
      }
      const target = await repo.findMedicineById(input.mergedIntoId);
      if (!target || target.status !== 'active') {
        throw AppError.notFound('Merge target canonical medicine not found or inactive.');
      }
      if (!input.mergeReason || !input.mergeReason.trim()) {
        throw AppError.badRequest('Reason is required for duplicate catalog merge (FR-ADM-01).');
      }
      patch.mergedIntoId = input.mergedIntoId;
      patch.status = 'retired';
    }

    const updated = await repo.updateMedicine(medId, patch);
    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role },
      'medicine',
      medId,
      input.mergedIntoId ? 'catalog_merged' : 'catalog_updated',
      'success',
      input.mergedIntoId
        ? `Merged into ${input.mergedIntoId}: ${input.mergeReason}`
        : `Classification: ${updated!.classification}, Status: ${updated!.status}`
    );

    return { medicine: updated };
  },

  async resolveIssue(
    issueId: string,
    actor: StoredUser,
    status: 'investigating' | 'resolved',
    resolutionReason: string
  ) {
    const repo = getRepo();
    const existing = await repo.findIssueById(issueId);
    if (!existing) throw AppError.notFound('Issue not found.');

    const updated = await repo.updateIssue(issueId, {
      status,
      resolutionReason: resolutionReason.trim(),
      assignedTo: actor.name,
    });

    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role },
      'issue',
      issueId,
      `issue_${status}`,
      'success',
      resolutionReason.trim()
    );

    return { issue: updated };
  },
};
