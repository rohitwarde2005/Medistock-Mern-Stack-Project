import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { Organization, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { hashPassword } from '../utils/crypto.js';
import { recordAudit } from './auditService.js';
import { toPublicUser } from './authService.js';

export const storeSettingsService = {
  async listStaff(tenantId: string) {
    const repo = getRepo();
    const [users, orgs] = await Promise.all([
      repo.listUsersByTenant(tenantId),
      repo.listOrganizations(),
    ]);
    return { staff: users.map((u) => toPublicUser(u, orgs)) };
  },

  async inviteStaff(
    tenantId: string,
    actor: StoredUser,
    input: {
      name: string;
      email: string;
      role: 'store_employee' | 'pharmacist';
      password?: string;
    }
  ) {
    const repo = getRepo();
    const cleanEmail = input.email.trim().toLowerCase();
    if (await repo.findUserByEmail(cleanEmail)) {
      throw AppError.conflict('User with this email already exists.');
    }

    const newStaff: StoredUser = {
      id: `USR-STF-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
      name: input.name.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(input.password || 'Medistock@2026'),
      role: input.role,
      tenantId,
      status: 'active',
    };

    await repo.createUser(newStaff);
    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role, tenantId },
      'user',
      newStaff.id,
      'staff_invited',
      'success',
      `Role assigned: ${input.role}`
    );

    const orgs = await repo.listOrganizations();
    return { member: toPublicUser(newStaff, orgs) };
  },

  async updateStaffStatus(
    tenantId: string,
    staffId: string,
    actor: StoredUser,
    status: 'active' | 'disabled'
  ) {
    const repo = getRepo();
    const target = await repo.findUserById(staffId);
    if (!target || target.tenantId !== tenantId) {
      throw AppError.notFound('Staff member not found in your store.');
    }
    if (target.id === actor.id) {
      throw AppError.badRequest('Owner cannot disable their own account.');
    }

    const updated = await repo.withTransaction(async () => {
      const saved = await repo.updateUser(target.id, { status });
      if (status === 'disabled') {
        await repo.revokeSessionsByUserId(target.id);
      }
      return saved!;
    });

    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role, tenantId },
      'user',
      target.id,
      `staff_status_${status}`,
      'success'
    );

    const orgs = await repo.listOrganizations();
    return { member: toPublicUser(updated, orgs) };
  },

  async updateSettings(
    tenantId: string,
    actor: StoredUser,
    input: {
      hours?: string;
      phone?: string;
      address?: string;
      pin?: string;
      lowStockThresholdDefault?: number;
    }
  ) {
    const repo = getRepo();
    const existing = await repo.findOrganizationById(tenantId);
    if (!existing) throw AppError.notFound('Store organization not found.');

    const patch: Partial<Organization> = { lastVerifiedAt: new Date().toISOString() };
    if (input.hours !== undefined) patch.hours = input.hours.trim();
    if (input.phone !== undefined) patch.phone = input.phone.trim();
    if (input.address !== undefined) patch.address = input.address.trim();
    if (input.pin !== undefined) patch.pin = input.pin.trim();
    if (input.lowStockThresholdDefault !== undefined) {
      patch.lowStockThresholdDefault = input.lowStockThresholdDefault;
    }

    const updated = await repo.updateOrganization(tenantId, patch);
    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role, tenantId },
      'organization',
      tenantId,
      'store_settings_updated',
      'success'
    );

    return { organization: updated };
  },
};
