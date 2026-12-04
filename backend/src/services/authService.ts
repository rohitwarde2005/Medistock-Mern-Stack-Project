import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_MAX_FAILURES,
  RECOVERY_TOKEN_TTL_MS,
} from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import type { Organization, PublicUser, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { signAccessToken } from '../utils/jwt.js';
import { recordAudit } from './auditService.js';

const loginAttempts = new Map<string, { count: number; blockedUntil: number }>();

export function resetLoginThrottle(): void {
  loginAttempts.clear();
}

export function toPublicUser(user: StoredUser, orgs: Organization[]): PublicUser {
  const org = user.tenantId ? orgs.find((o) => o.id === user.tenantId) : undefined;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    tenantName: org?.name,
    tenantPin: org?.pin,
    status: user.status,
    preferredPin: user.preferredPin,
    preferredCity: user.preferredCity,
    recentSearches: user.recentSearches,
    favoriteMedicines: user.favoriteMedicines,
    favoriteStores: user.favoriteStores,
  };
}

async function createPersistedSession(user: StoredUser): Promise<string> {
  const repo = getRepo();
  const jti = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  await repo.createSession({
    jti,
    userId: user.id,
    role: user.role,
    tenantId: user.tenantId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + env.jwtExpiresInSeconds * 1000).toISOString(),
  });
  return signAccessToken({
    sub: user.id,
    jti,
    role: user.role,
    tenantId: user.tenantId,
  });
}

export const authService = {
  async login(email: string, password: string, clientIp: string) {
    const cleanEmail = email.trim().toLowerCase();
    const throttleKey = `${clientIp}:${cleanEmail}`;
    const attempt = loginAttempts.get(throttleKey);
    if (attempt && attempt.blockedUntil > Date.now()) {
      throw AppError.rateLimited('Too many failed sign-in attempts. Please wait a minute and retry.');
    }

    const repo = getRepo();
    const user = await repo.findUserByEmail(cleanEmail);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      const nextCount = (attempt?.count || 0) + 1;
      loginAttempts.set(throttleKey, {
        count: nextCount,
        blockedUntil: nextCount >= LOGIN_MAX_FAILURES ? Date.now() + LOGIN_LOCKOUT_MS : 0,
      });
      throw AppError.unauthorized('Invalid email or password.');
    }

    loginAttempts.delete(throttleKey);

    if (user.status !== 'active') {
      throw AppError.forbidden('This account has been disabled or scheduled for deletion.');
    }

    const orgs = await repo.listOrganizations();
    if (user.tenantId) {
      const org = orgs.find((o) => o.id === user.tenantId);
      if (!org || org.status === 'pending') {
        throw AppError.forbidden('Your partner application is awaiting administrator license verification.');
      }
      if (org.status === 'suspended' || org.status === 'rejected') {
        throw AppError.forbidden(
          `Organization access is ${org.status}${org.statusReason ? `: ${org.statusReason}` : '.'}`
        );
      }
    }

    const token = await createPersistedSession(user);
    await recordAudit(
      { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
      'session',
      user.id,
      'login_success',
      'success'
    );

    return { token, user: toPublicUser(user, orgs) };
  },

  async logout(jti?: string): Promise<void> {
    if (!jti) return;
    await getRepo().revokeSession(jti);
  },

  async getMe(user?: StoredUser): Promise<PublicUser | null> {
    if (!user) return null;
    const orgs = await getRepo().listOrganizations();
    return toPublicUser(user, orgs);
  },

  async registerPatient(input: {
    name: string;
    email: string;
    password: string;
    preferredPin?: string;
  }) {
    const repo = getRepo();
    const cleanEmail = input.email.trim().toLowerCase();
    const existing = await repo.findUserByEmail(cleanEmail);
    if (existing) {
      throw AppError.conflict('An account with this email already exists.');
    }

    const newUser: StoredUser = {
      id: `USR-PAT-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
      name: input.name.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(input.password),
      role: 'patient',
      status: 'active',
      preferredPin: input.preferredPin || '560038',
      preferredCity: 'Bengaluru, Karnataka',
      recentSearches: [],
      favoriteMedicines: [],
      favoriteStores: [],
    };
    await repo.createUser(newUser);

    const token = await createPersistedSession(newUser);
    const orgs = await repo.listOrganizations();
    return { token, user: toPublicUser(newUser, orgs) };
  },

  async applyPartner(input: {
    type: 'store' | 'wholesaler';
    businessName: string;
    licenseNumber: string;
    ownerName: string;
    email: string;
    phone?: string;
    address: string;
    city?: string;
    state?: string;
    pin: string;
    password?: string;
  }) {
    const repo = getRepo();
    const cleanEmail = input.email.trim().toLowerCase();
    if (await repo.findUserByEmail(cleanEmail)) {
      throw AppError.conflict('An account with this official email already exists.');
    }

    const orgId = `${input.type === 'store' ? 'ORG-STR' : 'ORG-WHL'}-${Date.now().toString().slice(-4)}-${crypto.randomBytes(1).toString('hex')}`;
    const now = new Date().toISOString();
    const org: Organization = {
      id: orgId,
      name: input.businessName.trim(),
      type: input.type,
      licenseNumber: input.licenseNumber.trim().toUpperCase(),
      ownerName: input.ownerName.trim(),
      email: cleanEmail,
      phone: (input.phone || '+91 80 4000 0000').trim(),
      address: input.address.trim(),
      city: (input.city || 'Bengaluru').trim(),
      state: (input.state || 'Karnataka').trim(),
      pin: input.pin.trim(),
      hours: input.type === 'store' ? '09:00 – 21:00 IST' : '08:00 – 18:00 IST',
      distanceKm: 4.1,
      status: 'pending',
      lastVerifiedAt: now,
      lowStockThresholdDefault: 25,
      createdAt: now,
    };

    const user: StoredUser = {
      id: `USR-${input.type === 'store' ? 'STR-OWN' : 'WHL'}-${Date.now().toString().slice(-4)}`,
      name: org.ownerName,
      email: cleanEmail,
      passwordHash: hashPassword(input.password || 'Medistock@2026'),
      role: input.type === 'store' ? 'store_owner' : 'wholesaler',
      tenantId: orgId,
      status: 'active',
    };

    await repo.withTransaction(async () => {
      await repo.createOrganization(org);
      await repo.createUser(user);
    });

    try {
      await repo.createNotification({
        id: `NTF-${Date.now()}-${crypto.randomBytes(1).toString('hex')}`,
        recipientScope: 'admin',
        recipientId: 'ADMIN',
        category: 'account',
        title: `New ${input.type} application: ${org.name}`,
        message: `License ${org.licenseNumber} (${org.city} ${org.pin}) awaiting approval.`,
        read: false,
        acknowledged: false,
        createdAt: now,
      });
    } catch {
      // Failed notification must not roll back partner registration
    }

    return {
      organization: org,
      message: 'Application submitted. An administrator must approve your license before you can publish or transact.',
    };
  },

  async requestRecovery(email: string) {
    const repo = getRepo();
    const cleanEmail = email.trim().toLowerCase();
    const user = await repo.findUserByEmail(cleanEmail);
    let demoResetCode: string | undefined;

    if (user && user.role !== 'store_employee' && user.status === 'active') {
      const token = `RST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      await repo.createRecoveryToken({
        token,
        userId: user.id,
        email: cleanEmail,
        expiresAt: new Date(Date.now() + RECOVERY_TOKEN_TTL_MS).toISOString(),
        used: false,
      });
      if (env.nodeEnv !== 'production') {
        demoResetCode = token;
      }
    }

    return {
      message: 'If an eligible account matches that email, a single-use recovery code has been issued (valid 30 min).',
      demoResetCode,
    };
  },

  async resetPassword(token: string, newPassword: string) {
    const repo = getRepo();
    const record = await repo.findRecoveryToken(token.trim());
    if (!record || record.used || record.expiresAt < new Date().toISOString()) {
      throw AppError.badRequest('Recovery token is invalid, expired, or already used.');
    }

    const user = await repo.findUserById(record.userId);
    if (!user) {
      throw AppError.notFound('Account not found.');
    }

    await repo.withTransaction(async () => {
      await repo.updateUser(user.id, { passwordHash: hashPassword(newPassword) });
      await repo.markRecoveryTokenUsed(record.token);
      await repo.revokeSessionsByUserId(user.id);
    });

    await recordAudit(
      { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
      'user',
      user.id,
      'password_reset',
      'success'
    );

    return { message: 'Password updated successfully. You may now sign in.' };
  },
};
