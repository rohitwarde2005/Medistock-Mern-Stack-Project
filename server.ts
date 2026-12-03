import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { getDb, saveDb } from './server/db.ts';
import { hashPassword, verifyPassword, type StoredUser } from './server/seedData.ts';
import type {
  AuditEvent,
  Batch,
  CanonicalMedicine,
  ForecastItem,
  GoodsReceipt,
  Organization,
  PurchaseOrder,
  PublicListing,
  PublicUser,
  SaleInvoice,
  StockMovement,
  SupplierOffer,
  SupportIssue,
  UserRole,
} from './src/types/medistock.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'medistock_sid';

interface SessionEntry {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const sessions = new Map<string, SessionEntry>();
const loginAttempts = new Map<string, { count: number; blockedUntil: number }>();

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      result[key] = val;
    }
  }
  return result;
}

function getSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE] || null;
}

function toPublicUser(user: StoredUser, orgs: Organization[]): PublicUser {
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

function addAudit(
  actor: { id: string; name: string; role: string; tenantId?: string },
  resourceType: string,
  resourceId: string,
  action: string,
  outcome: 'success' | 'denied',
  reason?: string
): void {
  const db = getDb();
  const evt: AuditEvent = {
    id: `AUD-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    tenantId: actor.tenantId,
    resourceType,
    resourceId,
    action,
    outcome,
    reason,
    correlationId: `corr-${crypto.randomBytes(4).toString('hex')}`,
  };
  db.auditLogs.unshift(evt);
  if (db.auditLogs.length > 400) db.auditLogs.length = 400;
}

function isBatchExpired(expiryDate: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return expiryDate <= today;
}

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  const now = Date.now();
  return Math.ceil((target - now) / (24 * 3600 * 1000));
}

function hoursSince(isoStr: string): number {
  const ms = Date.now() - new Date(isoStr).getTime();
  return Math.max(0, Math.round((ms / 3600000) * 10) / 10);
}

function computeIsOpenNow(hours: string): boolean {
  if (!hours || hours.toLowerCase().includes('unknown')) return false;
  if (hours.toLowerCase().includes('24 hours')) return true;
  return true;
}

function derivePublicListings(): PublicListing[] {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const listings: PublicListing[] = [];

  for (const org of db.organizations) {
    if (org.type !== 'store' || org.status !== 'approved') continue;

    // Group sellable non-expired batches by medicineId for this store
    const eligibleBatches = db.batches.filter(
      (b) =>
        b.tenantId === org.id &&
        b.status === 'sellable' &&
        b.quantity > 0 &&
        b.expiryDate > today &&
        b.sellingPrice > 0
    );

    const byMed = new Map<string, Batch[]>();
    for (const b of eligibleBatches) {
      const list = byMed.get(b.medicineId) || [];
      list.push(b);
      byMed.set(b.medicineId, list);
    }

    for (const [medicineId, medBatches] of byMed.entries()) {
      const med = db.medicines.find((m) => m.id === medicineId && m.status === 'active');
      if (!med) continue;
      // FEFO order -> earliest expiring sellable batch governs active counter price
      medBatches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      const primaryBatch = medBatches[0];
      const totalQty = medBatches.reduce((sum, item) => sum + item.quantity, 0);
      const latestUpdate = medBatches.reduce(
        (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
        org.lastVerifiedAt
      );
      const hrs = hoursSince(latestUpdate);
      const unitPrice =
        med.unitsPerPack > 0 ? Math.round((primaryBatch.sellingPrice / med.unitsPerPack) * 100) / 100 : null;

      listings.push({
        listingId: `${org.id}__${med.id}`,
        storeId: org.id,
        storeName: org.name,
        storeAddress: org.address,
        storeCity: org.city,
        storeState: org.state,
        storePin: org.pin,
        storeHours: org.hours || 'Hours unknown',
        storePhone: org.phone,
        storeLicense: org.licenseNumber,
        distanceKm: org.distanceKm ?? 2.5,
        medicineId: med.id,
        medicineName: med.name,
        genericName: med.genericName,
        strength: med.strength,
        dosageForm: med.dosageForm,
        packSize: med.packSize,
        unitsPerPack: med.unitsPerPack,
        unitLabel: med.unitLabel,
        classification: med.classification,
        price: primaryBatch.sellingPrice,
        unitPrice,
        availableQuantity: totalQty,
        lastVerifiedAt: latestUpdate,
        hoursSinceVerified: hrs,
        isStale: hrs > 24,
        isOpenNow: computeIsOpenNow(org.hours),
      });
    }
  }

  return listings;
}

function buildCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function resolveOptionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = getSessionToken(req);
  if (token) {
    const session = sessions.get(token);
    if (session && session.expiresAt > Date.now()) {
      const db = getDb();
      const user = db.users.find((u) => u.id === session.userId);
      if (user && user.status === 'active') {
        if (user.tenantId) {
          const org = db.organizations.find((o) => o.id === user.tenantId);
          if (org && org.status === 'approved') {
            req.authUser = user;
          }
        } else {
          req.authUser = user;
        }
      }
    }
  }
  next();
}

function requireAuth(roles?: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const token = getSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) sessions.delete(token);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === session.userId);
    if (!user || user.status !== 'active') {
      res.status(403).json({ error: 'Account is disabled or pending deletion.' });
      return;
    }
    if (user.tenantId) {
      const org = db.organizations.find((o) => o.id === user.tenantId);
      if (!org || org.status !== 'approved') {
        res.status(403).json({
          error:
            org?.status === 'pending'
              ? 'Organization application is pending admin verification.'
              : 'Organization is suspended or inactive.',
        });
        return;
      }
    }
    if (roles && !roles.includes(user.role)) {
      addAudit(
        { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
        'route',
        req.originalUrl,
        'role_check',
        'denied',
        `Role ${user.role} not permitted`
      );
      saveDb(db);
      res.status(403).json({ error: 'Insufficient role permissions for this operation.' });
      return;
    }
    req.authUser = user;
    next();
  };
}

function enforceTenantBoundary(req: AuthedRequest, res: Response, requestedTenantId?: string): string | null {
  const user = req.authUser;
  if (!user || !user.tenantId) {
    res.status(403).json({ error: 'No active organization tenant bound to session.' });
    return null;
  }
  if (requestedTenantId && requestedTenantId !== user.tenantId) {
    const db = getDb();
    addAudit(
      { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
      'tenant_boundary',
      requestedTenantId,
      'cross_tenant_access',
      'denied',
      `Attempted access to tenant ${requestedTenantId} from ${user.tenantId}`
    );
    saveDb(db);
    res.status(403).json({ error: 'Cross-tenant access denied.' });
    return null;
  }
  return user.tenantId;
}

function computeForecasts(tenantId: string): ForecastItem[] {
  const db = getDb();
  const storeBatches = db.batches.filter((b) => b.tenantId === tenantId);
  const medIds = Array.from(new Set(storeBatches.map((b) => b.medicineId)));
  const today = new Date().toISOString().slice(0, 10);

  return medIds
    .map((medicineId): ForecastItem | null => {
      const med = db.medicines.find((m) => m.id === medicineId);
      if (!med) return null;

      const medBatches = storeBatches.filter((b) => b.medicineId === medicineId);
      const sellableStock = medBatches
        .filter((b) => b.status === 'sellable' && b.expiryDate > today)
        .reduce((s, b) => s + b.quantity, 0);
      const safetyStock = medBatches.reduce((max, b) => Math.max(max, b.threshold), 20);

      // Confirmed inbound from accepted or dispatched POs
      const confirmedInbound = db.purchaseOrders
        .filter(
          (po) =>
            po.buyerTenantId === tenantId &&
            (po.status === 'accepted' || po.status === 'dispatched' || po.status === 'partially_received')
        )
        .reduce((sum, po) => {
          const lineSum = po.lines
            .filter((l) => l.medicineId === medicineId)
            .reduce((ls, l) => ls + Math.max(0, l.agreedQty - l.receivedAcceptedQty - l.receivedDisputedQty), 0);
          return sum + lineSum;
        }, 0);

      // Find best active offer lead time
      const matchingOffers = db.offers.filter((o) => o.medicineId === medicineId && o.status === 'active');
      const leadTimeDays =
        matchingOffers.length > 0 ? Math.min(...matchingOffers.map((o) => o.leadTimeDays)) : 3;

      const history = db.dailySales
        .filter((pt) => pt.tenantId === tenantId && pt.medicineId === medicineId)
        .sort((a, b) => a.date.localeCompare(b.date));

      const observedDays = history.length;
      const eligible = observedDays >= 14;

      if (!eligible) {
        return {
          medicineId,
          medicineName: med.name,
          packSize: med.packSize,
          observedDays,
          eligible: false,
          next7DayUnits: null,
          dailyAverage: null,
          method: 'Insufficient history (minimum 14 observed days required)',
          maeBaseline: null,
          maeModel: null,
          lastRunAt: new Date().toISOString(),
          sellableStock,
          confirmedInbound,
          safetyStock,
          leadTimeDays,
          expectedLeadTimeDemand: null,
          suggestedReorderQty: null,
        };
      }

      // Weighted trailing baseline + 7-day holdout MAE backtest
      const train = history.slice(0, -7);
      const test = history.slice(-7);
      const trainAvg = train.reduce((s, p) => s + p.units, 0) / Math.max(1, train.length);
      const lastPeriod = train.length > 0 ? train[train.length - 1].units : trainAvg;

      const maeModel =
        Math.round((test.reduce((s, p) => s + Math.abs(p.units - trainAvg), 0) / test.length) * 100) / 100;
      const maeBaseline =
        Math.round((test.reduce((s, p) => s + Math.abs(p.units - lastPeriod), 0) / test.length) * 100) / 100;

      const recent7 = history.slice(-7).reduce((s, p) => s + p.units, 0) / 7;
      const fullAvg = history.reduce((s, p) => s + p.units, 0) / observedDays;
      const dailyAverage = Math.round((0.6 * recent7 + 0.4 * fullAvg) * 10) / 10;
      const next7DayUnits = Math.round(dailyAverage * 7);
      const expectedLeadTimeDemand = Math.round(dailyAverage * leadTimeDays);
      const suggestedReorderQty = Math.max(
        0,
        expectedLeadTimeDemand + safetyStock - sellableStock - confirmedInbound
      );

      return {
        medicineId,
        medicineName: med.name,
        packSize: med.packSize,
        observedDays,
        eligible: true,
        next7DayUnits,
        dailyAverage,
        method: 'Trailing 28-day weighted moving baseline (7-day horizon)',
        maeBaseline,
        maeModel,
        lastRunAt: new Date().toISOString(),
        sellableStock,
        confirmedInbound,
        safetyStock,
        leadTimeDays,
        expectedLeadTimeDemand,
        suggestedReorderQty,
      };
    })
    .filter((item): item is ForecastItem => item !== null);
}

async function createApp(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(resolveOptionalAuth);

  // Health Check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'medistock-api', timestamp: new Date().toISOString() });
  });

  // ---------------------------------------------------------------------------
  // PUBLIC DISCOVERY ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/public/medicines', (_req, res) => {
    const db = getDb();
    res.json({ medicines: db.medicines.filter((m) => m.status === 'active') });
  });

  app.get('/api/public/search', (req: AuthedRequest, res) => {
    const q = String(req.query.q || '').trim();
    const location = String(req.query.location || '').trim().toLowerCase();
    const medicineId = String(req.query.medicineId || '').trim();
    const form = String(req.query.form || '').trim().toLowerCase();
    const freshOnly = req.query.freshOnly === 'true';
    const openOnly = req.query.openOnly === 'true';
    const sort = String(req.query.sort || 'distance');

    if (!q && !medicineId) {
      res.status(400).json({ error: 'Please enter a medicine name, strength, or select a medicine.' });
      return;
    }

    const db = getDb();
    let listings = derivePublicListings();

    if (medicineId) {
      listings = listings.filter((l) => l.medicineId === medicineId);
    } else if (q) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      listings = listings.filter((l) => {
        const hay = `${l.medicineName} ${l.genericName} ${l.strength} ${l.dosageForm} ${l.packSize}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
    }

    if (location) {
      const cleanLoc = location.replace(/·/g, ' ');
      const pinMatch = cleanLoc.match(/\b\d{6}\b/);
      if (pinMatch) {
        const pin = pinMatch[0];
        const pinPrefix = pin.slice(0, 3);
        listings = listings.filter((l) => l.storePin === pin || l.storePin.startsWith(pinPrefix));
      } else {
        listings = listings.filter(
          (l) =>
            l.storeCity.toLowerCase().includes(cleanLoc) ||
            l.storeState.toLowerCase().includes(cleanLoc) ||
            l.storeAddress.toLowerCase().includes(cleanLoc)
        );
      }
    }

    if (form && form !== 'all') {
      listings = listings.filter((l) => l.dosageForm.toLowerCase().includes(form));
    }
    if (freshOnly) {
      listings = listings.filter((l) => !l.isStale);
    }
    if (openOnly) {
      listings = listings.filter((l) => l.isOpenNow);
    }

    if (sort === 'price_asc') {
      listings.sort((a, b) => a.price - b.price);
    } else if (sort === 'freshness') {
      listings.sort((a, b) => a.hoursSinceVerified - b.hoursSinceVerified);
    } else {
      listings.sort((a, b) => a.distanceKm - b.distanceKm);
    }

    // Track recent search for signed-in patient (FR-DIS-05)
    if (req.authUser && req.authUser.role === 'patient' && listings.length > 0) {
      const top = listings[0];
      const existing = req.authUser.recentSearches || [];
      const filtered = existing.filter((item) => item.medicineId !== top.medicineId);
      filtered.unshift({
        query: q || top.medicineName,
        pin: location || top.storePin,
        medicineId: top.medicineId,
        searchedAt: new Date().toISOString(),
      });
      req.authUser.recentSearches = filtered.slice(0, 6);
      saveDb(db);
    }

    const suggestions =
      listings.length === 0
        ? db.medicines.filter((m) => m.status === 'active').slice(0, 4)
        : [];

    res.json({
      listings,
      suggestions,
      count: listings.length,
    });
  });

  app.get('/api/public/medicines/:id', (req, res) => {
    const db = getDb();
    const med = db.medicines.find((m) => m.id === req.params.id && m.status === 'active');
    if (!med) {
      res.status(404).json({ error: 'Canonical medicine not found.' });
      return;
    }

    const allListings = derivePublicListings();
    // Exact canonical medicine + pack offers (FR-DIS-03)
    const identicalOffers = allListings
      .filter((l) => l.medicineId === med.id)
      .sort((a, b) => a.price - b.price);

    // Other pack sizes for same active ingredient & strength (never mixed into comparison)
    const otherPacks = db.medicines
      .filter(
        (m) =>
          m.id !== med.id &&
          m.status === 'active' &&
          m.genericName === med.genericName &&
          m.strength === med.strength
      )
      .map((otherMed) => {
        const offers = allListings.filter((l) => l.medicineId === otherMed.id);
        return {
          medicine: otherMed,
          storeCount: offers.length,
          minPrice: offers.length > 0 ? Math.min(...offers.map((o) => o.price)) : null,
        };
      });

    res.json({
      medicine: med,
      identicalOffers,
      otherPacks,
    });
  });

  app.get('/api/public/stores/:id', (req, res) => {
    const db = getDb();
    const store = db.organizations.find(
      (o) => o.id === req.params.id && o.type === 'store' && o.status === 'approved'
    );
    if (!store) {
      res.status(404).json({ error: 'Approved medical store not found.' });
      return;
    }
    const offerings = derivePublicListings().filter((l) => l.storeId === store.id);
    res.json({
      store: {
        ...store,
        hours: store.hours || 'Hours unknown',
      },
      offerings,
    });
  });

  app.post('/api/public/issues', (req, res) => {
    const { category, reference, description, reporterEmail, idempotencyKey } = req.body || {};
    if (!category || !String(description || '').trim()) {
      res.status(400).json({ error: 'Category and issue description are required.' });
      return;
    }
    const db = getDb();
    const key = String(idempotencyKey || `iss-${Date.now()}`);
    const existing = db.issues.find((i) => i.idempotencyKey === key);
    if (existing) {
      res.json({ issue: existing, deduplicated: true });
      return;
    }
    const issue: SupportIssue = {
      id: `ISS-${Math.floor(302 + Math.random() * 600)}`,
      category: String(category).trim(),
      reference: String(reference || 'General listing').trim(),
      description: String(description).trim(),
      reporterEmail: reporterEmail ? String(reporterEmail).trim() : undefined,
      status: 'open',
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    };
    db.issues.unshift(issue);
    db.notifications.unshift({
      id: `NTF-${Date.now()}`,
      recipientScope: 'admin',
      recipientId: 'ADMIN',
      category: 'account',
      title: `New issue report ${issue.id}: ${issue.category}`,
      message: `${issue.reference} — ${issue.description.slice(0, 90)}`,
      read: false,
      acknowledged: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.status(201).json({ issue });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION & PARTNER ONBOARDING
  // ---------------------------------------------------------------------------
  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const throttleKey = `${req.ip || 'local'}:${email}`;
    const attempt = loginAttempts.get(throttleKey);
    if (attempt && attempt.blockedUntil > Date.now()) {
      res.status(429).json({ error: 'Too many failed sign-in attempts. Please wait a minute and retry.' });
      return;
    }

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      const nextCount = (attempt?.count || 0) + 1;
      loginAttempts.set(throttleKey, {
        count: nextCount,
        blockedUntil: nextCount >= 5 ? Date.now() + 60_000 : 0,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    loginAttempts.delete(throttleKey);

    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account has been disabled or scheduled for deletion.' });
      return;
    }

    if (user.tenantId) {
      const org = db.organizations.find((o) => o.id === user.tenantId);
      if (!org || org.status === 'pending') {
        res.status(403).json({
          error: 'Your partner application is awaiting administrator license verification.',
        });
        return;
      }
      if (org.status === 'suspended' || org.status === 'rejected') {
        res.status(403).json({
          error: `Organization access is ${org.status}${org.statusReason ? `: ${org.statusReason}` : '.'}`,
        });
        return;
      }
    }

    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, {
      token,
      userId: user.id,
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 3600 * 1000,
    });

    addAudit(
      { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
      'session',
      user.id,
      'login_success',
      'success'
    );
    saveDb(db);

    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`
    );
    res.json({ token, user: toPublicUser(user, db.organizations) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getSessionToken(req);
    if (token) sessions.delete(token);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    if (!req.authUser) {
      res.json({ user: null });
      return;
    }
    const db = getDb();
    res.json({ user: toPublicUser(req.authUser, db.organizations) });
  });

  app.post('/api/auth/register', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const preferredPin = String(req.body?.preferredPin || '').trim();

    if (!name || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Provide a valid name, email, and password (minimum 8 characters).' });
      return;
    }
    if (preferredPin && !/^\d{6}$/.test(preferredPin)) {
      res.status(400).json({ error: 'PIN code must be 6 digits.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const newUser: StoredUser = {
      id: `USR-PAT-${Date.now().toString().slice(-5)}`,
      name,
      email,
      passwordHash: hashPassword(password),
      role: 'patient',
      status: 'active',
      preferredPin: preferredPin || '560038',
      preferredCity: 'Bengaluru, Karnataka',
      recentSearches: [],
      favoriteMedicines: [],
      favoriteStores: [],
    };
    db.users.push(newUser);
    saveDb(db);

    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, {
      token,
      userId: newUser.id,
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 3600 * 1000,
    });
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`
    );
    res.status(201).json({ token, user: toPublicUser(newUser, db.organizations) });
  });

  app.post('/api/auth/partner-apply', (req, res) => {
    const { type, businessName, licenseNumber, ownerName, email, phone, address, city, state, pin, password } =
      req.body || {};

    if (
      (type !== 'store' && type !== 'wholesaler') ||
      !String(businessName || '').trim() ||
      !String(licenseNumber || '').trim() ||
      !String(ownerName || '').trim() ||
      !String(email || '').includes('@') ||
      !String(address || '').trim() ||
      !/^\d{6}$/.test(String(pin || '').trim())
    ) {
      res.status(400).json({ error: 'All required partner license, address, and 6-digit PIN fields must be valid.' });
      return;
    }

    const db = getDb();
    const cleanEmail = String(email).trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'An account with this official email already exists.' });
      return;
    }

    const orgId = `${type === 'store' ? 'ORG-STR' : 'ORG-WHL'}-${Date.now().toString().slice(-4)}`;
    const org: Organization = {
      id: orgId,
      name: String(businessName).trim(),
      type,
      licenseNumber: String(licenseNumber).trim().toUpperCase(),
      ownerName: String(ownerName).trim(),
      email: cleanEmail,
      phone: String(phone || '+91 80 4000 0000').trim(),
      address: String(address).trim(),
      city: String(city || 'Bengaluru').trim(),
      state: String(state || 'Karnataka').trim(),
      pin: String(pin).trim(),
      hours: type === 'store' ? '09:00 – 21:00 IST' : '08:00 – 18:00 IST',
      distanceKm: 4.1,
      status: 'pending',
      lastVerifiedAt: new Date().toISOString(),
      lowStockThresholdDefault: 25,
      createdAt: new Date().toISOString(),
    };

    const user: StoredUser = {
      id: `USR-${type === 'store' ? 'STR-OWN' : 'WHL'}-${Date.now().toString().slice(-4)}`,
      name: org.ownerName,
      email: cleanEmail,
      passwordHash: hashPassword(String(password || 'Medistock@2026')),
      role: type === 'store' ? 'store_owner' : 'wholesaler',
      tenantId: orgId,
      status: 'active',
    };

    db.organizations.unshift(org);
    db.users.push(user);
    db.notifications.unshift({
      id: `NTF-${Date.now()}`,
      recipientScope: 'admin',
      recipientId: 'ADMIN',
      category: 'account',
      title: `New ${type} application: ${org.name}`,
      message: `License ${org.licenseNumber} (${org.city} ${org.pin}) awaiting approval.`,
      read: false,
      acknowledged: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    res.status(201).json({
      organization: org,
      message: 'Application submitted. An administrator must approve your license before you can publish or transact.',
    });
  });

  app.post('/api/auth/recovery-request', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Enter a valid registered email address.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    let demoResetCode: string | undefined;
    if (user && user.role !== 'store_employee') {
      const token = `RST-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      db.recoveryTokens.push({
        token,
        userId: user.id,
        email,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        used: false,
      });
      demoResetCode = token;
      saveDb(db);
    }
    res.json({
      message: 'If an eligible account matches that email, a single-use recovery code has been issued (valid 30 min).',
      demoResetCode,
    });
  });

  app.post('/api/auth/recovery-reset', (req, res) => {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'Recovery token and new password (min 8 chars) are required.' });
      return;
    }
    const db = getDb();
    const record = db.recoveryTokens.find((r) => r.token === token);
    if (!record || record.used || record.expiresAt < new Date().toISOString()) {
      res.status(400).json({ error: 'Recovery token is invalid, expired, or already used.' });
      return;
    }
    const user = db.users.find((u) => u.id === record.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.passwordHash = hashPassword(newPassword);
    record.used = true;
    saveDb(db);
    res.json({ message: 'Password updated successfully. You may now sign in.' });
  });

  // ---------------------------------------------------------------------------
  // PATIENT ACCOUNT ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/patient/dashboard', requireAuth(['patient']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const listings = derivePublicListings();
    const recent = (user.recentSearches || []).map((item) => {
      const med = db.medicines.find((m) => m.id === item.medicineId);
      const storeCount = listings.filter((l) => l.medicineId === item.medicineId).length;
      return { ...item, medicine: med, storeCount };
    });
    const favoriteMedicines = (user.favoriteMedicines || [])
      .map((id) => {
        const med = db.medicines.find((m) => m.id === id);
        const offers = listings.filter((l) => l.medicineId === id);
        return med ? { medicine: med, storeCount: offers.length } : null;
      })
      .filter(Boolean);
    const favoriteStores = (user.favoriteStores || [])
      .map((id) => db.organizations.find((o) => o.id === id && o.status === 'approved'))
      .filter(Boolean);

    res.json({ recent, favoriteMedicines, favoriteStores });
  });

  app.put('/api/patient/preferences', requireAuth(['patient']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, preferredPin, preferredCity } = req.body || {};
    if (preferredPin && !/^\d{6}$/.test(String(preferredPin).trim())) {
      res.status(400).json({ error: 'Default PIN code must be 6 digits.' });
      return;
    }
    const db = getDb();
    if (name && String(name).trim()) user.name = String(name).trim();
    if (preferredPin !== undefined) user.preferredPin = String(preferredPin).trim();
    if (preferredCity !== undefined) user.preferredCity = String(preferredCity).trim();
    saveDb(db);
    res.json({ user: toPublicUser(user, db.organizations) });
  });

  app.post('/api/patient/favorites/toggle', requireAuth(['patient']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { kind, id } = req.body || {};
    if ((kind !== 'medicine' && kind !== 'store') || !id) {
      res.status(400).json({ error: 'Invalid favorite item.' });
      return;
    }
    const db = getDb();
    if (kind === 'medicine') {
      const set = new Set(user.favoriteMedicines || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      user.favoriteMedicines = Array.from(set);
    } else {
      const set = new Set(user.favoriteStores || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      user.favoriteStores = Array.from(set);
    }
    saveDb(db);
    res.json({ user: toPublicUser(user, db.organizations) });
  });

  app.post('/api/patient/deletion-request', requireAuth(['patient']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    user.status = 'deletion_requested';
    addAudit(
      { id: user.id, name: user.name, role: user.role },
      'user',
      user.id,
      'account_deletion_requested',
      'success',
      'Patient privacy deletion request logged'
    );
    saveDb(db);
    res.json({ message: 'Account deletion request logged under Medistock privacy policy.' });
  });

  // ---------------------------------------------------------------------------
  // STORE OPERATIONS ROUTES (Tenant-Scoped)
  // ---------------------------------------------------------------------------
  const STORE_ROLES: UserRole[] = ['store_owner', 'store_employee', 'pharmacist'];

  app.get('/api/store/dashboard', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === tenantId)!;
    const storeBatches = db.batches.filter((b) => b.tenantId === tenantId);
    const sellableBatches = storeBatches.filter((b) => b.status === 'sellable' && b.quantity > 0 && !isBatchExpired(b.expiryDate));
    const expiringBatches = sellableBatches.filter((b) => daysUntil(b.expiryDate) <= 30);

    // Aggregate medicine qty vs threshold
    const lowStockAlerts: Array<{ medicineId: string; medicineName: string; qty: number; threshold: number }> = [];
    const medTotals = new Map<string, { qty: number; threshold: number }>();
    for (const b of sellableBatches) {
      const cur = medTotals.get(b.medicineId) || { qty: 0, threshold: b.threshold };
      cur.qty += b.quantity;
      cur.threshold = Math.max(cur.threshold, b.threshold);
      medTotals.set(b.medicineId, cur);
    }
    for (const [medicineId, stats] of medTotals.entries()) {
      if (stats.qty < stats.threshold) {
        const med = db.medicines.find((m) => m.id === medicineId);
        lowStockAlerts.push({
          medicineId,
          medicineName: med ? `${med.name} (${med.packSize})` : medicineId,
          qty: stats.qty,
          threshold: stats.threshold,
        });
      }
    }

    const nonVoidSales = db.sales.filter((s) => s.tenantId === tenantId && s.status === 'finalized');
    const todayRevenue = nonVoidSales.reduce((s, inv) => s + inv.total, 0);
    const activePOs = db.purchaseOrders.filter(
      (po) => po.buyerTenantId === tenantId && !['received', 'cancelled', 'rejected'].includes(po.status)
    );

    res.json({
      organization: org,
      metrics: {
        todayRevenue,
        billCount: nonVoidSales.length,
        sellableBatchCount: sellableBatches.length,
        expiringCount: expiringBatches.length,
        activePoCount: activePOs.length,
        dispatchedPoCount: activePOs.filter((p) => p.status === 'dispatched').length,
        lastVerifiedHours: hoursSince(org.lastVerifiedAt),
      },
      expiringBatches: expiringBatches.map((b) => ({
        ...b,
        medicine: db.medicines.find((m) => m.id === b.medicineId),
        daysRemaining: daysUntil(b.expiryDate),
      })),
      lowStockAlerts,
      incomingOrders: activePOs,
    });
  });

  app.get('/api/store/inventory', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const batches = db.batches
      .filter((b) => b.tenantId === tenantId)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)) // FEFO ordering
      .map((b) => ({
        ...b,
        medicine: db.medicines.find((m) => m.id === b.medicineId),
        daysToExpiry: daysUntil(b.expiryDate),
        isExpired: isBatchExpired(b.expiryDate),
      }));
    res.json({ batches, medicines: db.medicines.filter((m) => m.status === 'active') });
  });

  app.post('/api/store/batches', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { medicineId, lotNumber, expiryDate, quantity, costPrice, sellingPrice, threshold } = req.body || {};

    if (!medicineId || !String(lotNumber || '').trim() || !expiryDate) {
      res.status(400).json({ error: 'Medicine, lot number, and expiry date are required.' });
      return;
    }
    const qty = Number(quantity);
    const cost = Number(costPrice);
    const sell = Number(sellingPrice);
    const thr = Number(threshold ?? 25);

    if (Number.isNaN(qty) || qty < 0 || Number.isNaN(cost) || cost < 0 || Number.isNaN(sell) || sell < 0 || thr < 0) {
      res.status(400).json({ error: 'Quantities, prices, and thresholds must be non-negative.' });
      return;
    }

    const normalizedExpiry = expiryDate.length === 7 ? `${expiryDate}-28` : expiryDate;
    if (isBatchExpired(normalizedExpiry)) {
      res.status(400).json({ error: 'Expired batch cannot enter sellable stock (FR-INV-01).' });
      return;
    }

    const db = getDb();
    const med = db.medicines.find((m) => m.id === medicineId && m.status === 'active');
    if (!med) {
      res.status(404).json({ error: 'Canonical medicine not found.' });
      return;
    }

    const cleanLot = String(lotNumber).trim().toUpperCase();
    if (db.batches.some((b) => b.tenantId === tenantId && b.medicineId === medicineId && b.lotNumber === cleanLot)) {
      res.status(409).json({ error: `Batch ${cleanLot} already exists for this medicine. Edit or adjust the existing lot.` });
      return;
    }

    const now = new Date().toISOString();
    const batch: Batch = {
      id: `BAT-${Date.now().toString().slice(-5)}`,
      tenantId,
      medicineId,
      lotNumber: cleanLot,
      expiryDate: normalizedExpiry,
      quantity: qty,
      quarantinedQuantity: 0,
      costPrice: cost,
      sellingPrice: sell,
      status: qty > 0 ? 'sellable' : 'depleted',
      threshold: thr,
      updatedAt: now,
    };
    db.batches.push(batch);

    const org = db.organizations.find((o) => o.id === tenantId);
    if (org) org.lastVerifiedAt = now;

    if (qty > 0) {
      db.movements.unshift({
        id: `MOV-${Date.now().toString().slice(-5)}`,
        tenantId,
        batchId: batch.id,
        medicineId: med.id,
        medicineLabel: `${med.name} (${med.packSize})`,
        lotNumber: batch.lotNumber,
        expiryDate: batch.expiryDate,
        type: 'receipt',
        delta: qty,
        balanceAfter: qty,
        actorName: req.authUser!.name,
        actorRole: 'Owner',
        reason: 'Manual batch entry',
        referenceId: batch.id,
        timestamp: now,
      });
    }

    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'batch',
      batch.id,
      'batch_created',
      'success'
    );
    saveDb(db);
    res.status(201).json({ batch });
  });

  app.patch('/api/store/batches/:id', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const batch = db.batches.find((b) => b.id === req.params.id);
    if (!batch || batch.tenantId !== tenantId) {
      res.status(403).json({ error: 'Batch not found in your store.' });
      return;
    }

    const { sellingPrice, costPrice, threshold, expiryDate } = req.body || {};
    if (sellingPrice !== undefined) {
      if (Number(sellingPrice) < 0) {
        res.status(400).json({ error: 'Selling price cannot be negative.' });
        return;
      }
      batch.sellingPrice = Number(sellingPrice);
    }
    if (costPrice !== undefined && Number(costPrice) >= 0) batch.costPrice = Number(costPrice);
    if (threshold !== undefined && Number(threshold) >= 0) batch.threshold = Number(threshold);
    if (expiryDate) {
      const normalized = expiryDate.length === 7 ? `${expiryDate}-28` : expiryDate;
      if (isBatchExpired(normalized) && batch.status === 'sellable') {
        res.status(400).json({ error: 'Cannot set an expired date on a sellable batch.' });
        return;
      }
      batch.expiryDate = normalized;
    }
    batch.updatedAt = new Date().toISOString();
    const org = db.organizations.find((o) => o.id === tenantId);
    if (org) org.lastVerifiedAt = batch.updatedAt;
    saveDb(db);
    res.json({ batch });
  });

  app.post('/api/store/batches/:id/adjust', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { action, quantity, countedQuantity, reason } = req.body || {};
    if (!String(reason || '').trim()) {
      res.status(400).json({ error: 'Reason is mandatory for inventory adjustment, quarantine, or disposal.' });
      return;
    }

    const db = getDb();
    const batch = db.batches.find((b) => b.id === req.params.id);
    if (!batch || batch.tenantId !== tenantId) {
      res.status(403).json({ error: 'Batch not found in your store.' });
      return;
    }

    const med = db.medicines.find((m) => m.id === batch.medicineId);
    const now = new Date().toISOString();
    let delta = 0;
    let movementType: StockMovement['type'] = 'adjustment';

    if (action === 'reconcile') {
      const counted = Number(countedQuantity);
      if (Number.isNaN(counted) || counted < 0) {
        res.status(400).json({ error: 'Counted quantity must be non-negative.' });
        return;
      }
      delta = counted - batch.quantity;
      batch.quantity = counted;
      if (batch.quantity === 0 && batch.status === 'sellable') batch.status = 'depleted';
      if (batch.quantity > 0 && !isBatchExpired(batch.expiryDate) && batch.status === 'depleted') batch.status = 'sellable';
      movementType = 'adjustment';
    } else if (action === 'quarantine') {
      const moveQty = Number(quantity);
      if (Number.isNaN(moveQty) || moveQty <= 0 || moveQty > batch.quantity) {
        res.status(400).json({ error: 'Invalid quantity to quarantine.' });
        return;
      }
      batch.quantity -= moveQty;
      batch.quarantinedQuantity += moveQty;
      if (batch.quantity === 0) batch.status = 'quarantined';
      delta = -moveQty;
      movementType = 'quarantine';
    } else if (action === 'dispose') {
      const disposeQty = batch.quarantinedQuantity > 0 ? batch.quarantinedQuantity : batch.quantity;
      if (batch.quarantinedQuantity > 0) {
        batch.quarantinedQuantity = 0;
      } else {
        delta = -batch.quantity;
        batch.quantity = 0;
      }
      if (batch.quantity === 0) batch.status = 'disposed';
      movementType = 'disposal';
      if (delta === 0) delta = -disposeQty;
    } else {
      res.status(400).json({ error: 'Unsupported batch action.' });
      return;
    }

    batch.updatedAt = now;
    const org = db.organizations.find((o) => o.id === tenantId);
    if (org) org.lastVerifiedAt = now;

    db.movements.unshift({
      id: `MOV-${Date.now().toString().slice(-5)}`,
      tenantId,
      batchId: batch.id,
      medicineId: batch.medicineId,
      medicineLabel: med ? `${med.name} (${med.packSize})` : batch.medicineId,
      lotNumber: batch.lotNumber,
      expiryDate: batch.expiryDate,
      type: movementType,
      delta,
      balanceAfter: batch.quantity,
      actorName: req.authUser!.name,
      actorRole: 'Owner',
      reason: String(reason).trim(),
      referenceId: `${action.toUpperCase()}-${Date.now().toString().slice(-4)}`,
      timestamp: now,
    });

    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'batch',
      batch.id,
      `batch_${action}`,
      'success',
      String(reason).trim()
    );
    saveDb(db);
    res.json({ batch });
  });

  app.get('/api/store/movements', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const movements = db.movements.filter((m) => m.tenantId === tenantId);
    res.json({ movements });
  });

  app.get('/api/store/movements/export.csv', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const typeFilter = String(req.query.type || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db.movements
      .filter((m) => m.tenantId === tenantId)
      .filter((m) => typeFilter === 'all' || m.type === typeFilter)
      .filter(
        (m) =>
          !q ||
          m.medicineLabel.toLowerCase().includes(q) ||
          m.lotNumber.toLowerCase().includes(q) ||
          m.referenceId.toLowerCase().includes(q)
      )
      .map((m) => [
        m.id,
        m.timestamp,
        m.type,
        m.medicineLabel,
        m.lotNumber,
        m.delta,
        m.balanceAfter,
        m.actorName,
        m.reason,
        m.referenceId,
      ]);

    const csv = buildCsv(
      ['Movement ID', 'Timestamp', 'Type', 'Medicine', 'Lot', 'Delta', 'Balance After', 'Actor', 'Reason', 'Reference'],
      rows
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medistock-batch-movements.csv"');
    res.send(csv);
  });

  // Counter Billing & Sales (FR-SAL-01..06)
  app.get('/api/store/sales', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const sales = db.sales.filter((s) => s.tenantId === tenantId);
    res.json({ sales });
  });

  app.get('/api/store/sales/export.csv', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const rows = db.sales
      .filter((s) => s.tenantId === tenantId)
      .map((s) => [
        s.id,
        s.createdAt,
        s.status,
        s.paymentMode.toUpperCase(),
        s.paymentStatus,
        s.paymentReference || '',
        s.total.toFixed(2),
        s.cashierName,
        s.pharmacistVerifiedBy || 'N/A',
      ]);

    const csv = buildCsv(
      ['Invoice ID', 'Timestamp', 'Status', 'Payment Mode', 'Payment Status', 'Reference', 'Total INR', 'Cashier', 'Pharmacist Check'],
      rows
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medistock-sales-history.csv"');
    res.send(csv);
  });

  app.post('/api/store/sales', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;

    const {
      items,
      discount = 0,
      paymentMode,
      paymentStatus = 'confirmed',
      paymentReference,
      offlineRxConfirmed = false,
      pharmacistVerifiedBy,
      idempotencyKey,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Add at least one medicine to the counter bill.' });
      return;
    }

    const db = getDb();
    const key = String(idempotencyKey || `sale-${Date.now()}`);
    const existing = db.sales.find((s) => s.tenantId === tenantId && s.idempotencyKey === key);
    if (existing) {
      res.json({ invoice: existing, deduplicated: true });
      return;
    }

    const org = db.organizations.find((o) => o.id === tenantId)!;
    const today = new Date().toISOString().slice(0, 10);

    // Validate stock, classification, and allocate FEFO batches BEFORE mutating
    let requiresRxCheck = false;
    const plannedAllocations: Array<{
      batch: Batch;
      med: CanonicalMedicine;
      qty: number;
    }> = [];

    for (const reqItem of items) {
      const med = db.medicines.find((m) => m.id === reqItem.medicineId && m.status === 'active');
      if (!med) {
        res.status(404).json({ error: `Medicine ${reqItem.medicineId} not found.` });
        return;
      }
      if (med.classification !== 'otc') {
        requiresRxCheck = true;
      }

      const needed = Number(reqItem.quantity);
      if (Number.isNaN(needed) || needed <= 0) {
        res.status(400).json({ error: `Invalid quantity for ${med.name}.` });
        return;
      }

      // Eligible FEFO batches
      const eligible = db.batches
        .filter(
          (b) =>
            b.tenantId === tenantId &&
            b.medicineId === med.id &&
            b.status === 'sellable' &&
            b.quantity > 0 &&
            b.expiryDate > today
        )
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

      const totalAvailable = eligible.reduce((s, b) => s + b.quantity, 0);
      if (totalAvailable < needed) {
        res.status(409).json({
          error: `Insufficient sellable stock for ${med.name}. Requested ${needed}, available ${totalAvailable}.`,
        });
        return;
      }

      let remaining = needed;
      for (const batch of eligible) {
        if (remaining <= 0) break;
        const take = Math.min(batch.quantity, remaining);
        plannedAllocations.push({ batch, med, qty: take });
        remaining -= take;
      }
    }

    if (requiresRxCheck) {
      const canConfirm = req.authUser!.role === 'pharmacist' || req.authUser!.role === 'store_owner';
      if (!offlineRxConfirmed) {
        res.status(400).json({
          error: 'Offline pharmacist prescription check is required for flagged/Rx medicines (FR-SAL-02).',
        });
        return;
      }
      if (!canConfirm && !String(pharmacistVerifiedBy || '').trim()) {
        res.status(403).json({
          error: 'An authorized pharmacist or owner must confirm the offline prescription check.',
        });
        return;
      }
    }

    const lines = plannedAllocations.map((a) => ({
      medicineId: a.med.id,
      medicineName: a.med.name,
      packSize: a.med.packSize,
      batchId: a.batch.id,
      lotNumber: a.batch.lotNumber,
      quantity: a.qty,
      unitPrice: a.batch.sellingPrice,
      lineTotal: Math.round(a.qty * a.batch.sellingPrice * 100) / 100,
    }));

    const subtotal = Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
    const disc = Math.max(0, Math.min(subtotal, Number(discount || 0)));
    const total = Math.round((subtotal - disc) * 100) / 100;

    // External payment failure or pending keeps bill as unpaid draft with zero stock deduction (FR-SAL-03)
    if (paymentStatus !== 'confirmed') {
      const draftInvoice: SaleInvoice = {
        id: `DRF-${Date.now().toString().slice(-5)}`,
        tenantId,
        storeName: org.name,
        storeAddress: `${org.address}, ${org.city} ${org.pin}`,
        storeLicense: org.licenseNumber,
        cashierName: req.authUser!.name,
        pharmacistVerifiedBy: requiresRxCheck
          ? String(pharmacistVerifiedBy || req.authUser!.name)
          : undefined,
        offlineRxConfirmed: Boolean(offlineRxConfirmed),
        lines,
        subtotal,
        discount: disc,
        tax: 0,
        total,
        paymentMode: paymentMode === 'upi' ? 'upi' : 'cash',
        paymentStatus: paymentStatus === 'failed' ? 'failed' : 'pending',
        paymentReference: paymentReference ? String(paymentReference).trim() : undefined,
        status: 'draft',
        idempotencyKey: key,
        createdAt: new Date().toISOString(),
      };
      db.sales.unshift(draftInvoice);
      saveDb(db);
      res.status(202).json({
        invoice: draftInvoice,
        message: 'External payment not confirmed. Saved as unpaid draft with no stock deduction.',
      });
      return;
    }

    // Atomic deduction + invoice + ledger + dailySales
    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);
    const invoiceId = `INV-2026-${Math.floor(1100 + Math.random() * 8800)}`;

    for (const alloc of plannedAllocations) {
      alloc.batch.quantity -= alloc.qty;
      if (alloc.batch.quantity === 0) alloc.batch.status = 'depleted';
      alloc.batch.updatedAt = now;

      db.movements.unshift({
        id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
        tenantId,
        batchId: alloc.batch.id,
        medicineId: alloc.med.id,
        medicineLabel: `${alloc.med.name} (${alloc.med.packSize})`,
        lotNumber: alloc.batch.lotNumber,
        expiryDate: alloc.batch.expiryDate,
        type: 'sale',
        delta: -alloc.qty,
        balanceAfter: alloc.batch.quantity,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role === 'store_owner' ? 'Owner' : 'Staff',
        reason: `Counter Bill ${invoiceId} · ${paymentMode === 'upi' ? 'UPI' : 'Cash'}`,
        referenceId: invoiceId,
        timestamp: now,
        idempotencyKey: key,
      });

      const ds = db.dailySales.find(
        (d) => d.tenantId === tenantId && d.medicineId === alloc.med.id && d.date === todayDate
      );
      if (ds) {
        ds.units += alloc.qty;
        ds.revenue += alloc.qty * alloc.batch.sellingPrice;
      } else {
        db.dailySales.push({
          date: todayDate,
          medicineId: alloc.med.id,
          tenantId,
          units: alloc.qty,
          revenue: alloc.qty * alloc.batch.sellingPrice,
        });
      }
    }

    org.lastVerifiedAt = now;
    const invoice: SaleInvoice = {
      id: invoiceId,
      tenantId,
      storeName: org.name,
      storeAddress: `${org.address}, ${org.city} ${org.pin}`,
      storeLicense: org.licenseNumber,
      cashierName: req.authUser!.name,
      pharmacistVerifiedBy: requiresRxCheck
        ? String(pharmacistVerifiedBy || req.authUser!.name)
        : undefined,
      offlineRxConfirmed: Boolean(offlineRxConfirmed),
      lines,
      subtotal,
      discount: disc,
      tax: 0,
      total,
      paymentMode: paymentMode === 'upi' ? 'upi' : 'cash',
      paymentStatus: 'confirmed',
      paymentReference: paymentReference ? String(paymentReference).trim() : undefined,
      status: 'finalized',
      idempotencyKey: key,
      createdAt: now,
    };

    db.sales.unshift(invoice);
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'sale',
      invoice.id,
      'sale_finalized',
      'success'
    );
    saveDb(db);
    res.status(201).json({ invoice });
  });

  app.post('/api/store/sales/:id/reverse', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Authorization reason is required to void or return an invoice.' });
      return;
    }

    const db = getDb();
    const sale = db.sales.find((s) => s.id === req.params.id);
    if (!sale || sale.tenantId !== tenantId) {
      res.status(403).json({ error: 'Invoice not found in your store.' });
      return;
    }
    if (sale.status === 'reversed') {
      res.status(409).json({ error: 'Invoice has already been reversed. Repeat reversal rejected (FR-SAL-05).' });
      return;
    }

    const now = new Date().toISOString();
    sale.status = 'reversed';
    sale.paymentStatus = 'reversed';
    sale.reversalReason = reason;

    // Quarantine returned stock rather than making it automatically sellable (FR-INV-06 / FR-SAL-05)
    for (const line of sale.lines) {
      const batch = db.batches.find((b) => b.id === line.batchId && b.tenantId === tenantId);
      if (batch) {
        batch.quarantinedQuantity += line.quantity;
        batch.updatedAt = now;
        db.movements.unshift({
          id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
          tenantId,
          batchId: batch.id,
          medicineId: line.medicineId,
          medicineLabel: `${line.medicineName} (${line.packSize})`,
          lotNumber: line.lotNumber,
          expiryDate: batch.expiryDate,
          type: 'return',
          delta: line.quantity,
          balanceAfter: batch.quantity,
          actorName: req.authUser!.name,
          actorRole: 'Owner',
          reason: `Reversal of ${sale.id} · Held in quarantine (${reason})`,
          referenceId: sale.id,
          timestamp: now,
        });
      }
    }

    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'sale',
      sale.id,
      'sale_reversed',
      'success',
      reason
    );
    saveDb(db);
    res.json({ invoice: sale });
  });

  // Analytics & Demand Forecast (FR-INT-01..04)
  app.get('/api/store/analytics', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();

    const nonVoidSales = db.sales.filter((s) => s.tenantId === tenantId && s.status === 'finalized');
    const dailyMap = new Map<string, { date: string; units: number; revenue: number }>();

    for (const pt of db.dailySales.filter((d) => d.tenantId === tenantId)) {
      const existing = dailyMap.get(pt.date) || { date: pt.date, units: 0, revenue: 0 };
      existing.units += pt.units;
      existing.revenue += pt.revenue;
      dailyMap.set(pt.date, existing);
    }

    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const total28DayUnits = dailySeries.reduce((s, d) => s + d.units, 0);
    const total28DayRevenue = dailySeries.reduce((s, d) => s + d.revenue, 0);
    const forecasts = computeForecasts(tenantId);

    res.json({
      summary: {
        finalizedInvoices: nonVoidSales.length,
        total28DayUnits,
        total28DayRevenue,
        averageDailyRevenue: dailySeries.length > 0 ? Math.round(total28DayRevenue / dailySeries.length) : 0,
      },
      dailySeries,
      forecasts,
    });
  });

  // Store Wholesale Procurement
  app.get('/api/store/procurement/suppliers', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const suppliers = db.organizations.filter((o) => o.type === 'wholesaler' && o.status === 'approved');
    const offers = db.offers.filter((o) => {
      const org = suppliers.find((s) => s.id === o.wholesalerId);
      return Boolean(org) && o.status === 'active';
    });
    res.json({ suppliers, offers });
  });

  app.get('/api/store/procurement/orders', requireAuth(STORE_ROLES), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const orders = db.purchaseOrders.filter((po) => po.buyerTenantId === tenantId);
    res.json({ orders });
  });

  app.post('/api/store/procurement/orders', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { supplierTenantId, lines, submitNow = true, idempotencyKey } = req.body || {};

    if (!supplierTenantId || !Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'Select an approved wholesaler and at least one order line.' });
      return;
    }

    const db = getDb();
    const key = String(idempotencyKey || `po-${Date.now()}`);
    const existing = db.purchaseOrders.find((p) => p.buyerTenantId === tenantId && p.idempotencyKey === key);
    if (existing) {
      res.json({ order: existing, deduplicated: true });
      return;
    }

    const buyer = db.organizations.find((o) => o.id === tenantId)!;
    const supplier = db.organizations.find(
      (o) => o.id === supplierTenantId && o.type === 'wholesaler' && o.status === 'approved'
    );
    if (!supplier) {
      res.status(400).json({ error: 'Selected wholesaler is not approved or unavailable.' });
      return;
    }

    const poLines = [];
    for (const item of lines) {
      const offer = db.offers.find(
        (o) => o.id === item.offerId && o.wholesalerId === supplierTenantId && o.status === 'active'
      );
      if (!offer) {
        res.status(400).json({ error: 'One or more supplier catalog offers are inactive or invalid.' });
        return;
      }
      const qty = Number(item.quantity);
      if (Number.isNaN(qty) || qty < offer.minOrderQty) {
        res.status(400).json({
          error: `${offer.medicineName} requires minimum order quantity of ${offer.minOrderQty}.`,
        });
        return;
      }
      poLines.push({
        offerId: offer.id,
        medicineId: offer.medicineId,
        medicineName: offer.medicineName,
        packSize: offer.packSize,
        requestedQty: qty,
        agreedQty: qty,
        unitPrice: offer.bulkPrice,
        receivedAcceptedQty: 0,
        receivedDisputedQty: 0,
      });
    }

    const now = new Date().toISOString();
    const status = submitNow ? 'submitted' : 'draft';
    const order: PurchaseOrder = {
      id: `PO-${Math.floor(4430 + Math.random() * 500)}`,
      buyerTenantId: tenantId,
      buyerName: buyer.name,
      supplierTenantId,
      supplierName: supplier.name,
      status,
      termsVersion: 1,
      lines: poLines,
      totalAmount: Math.round(poLines.reduce((s, l) => s + l.requestedQty * l.unitPrice, 0) * 100) / 100,
      history: [
        {
          status,
          actor: `${req.authUser!.name} (Store)`,
          note: submitNow ? 'Purchase order submitted to wholesaler' : 'Saved as draft PO',
          timestamp: now,
        },
      ],
      idempotencyKey: key,
      createdAt: now,
      updatedAt: now,
    };

    db.purchaseOrders.unshift(order);
    if (submitNow) {
      db.notifications.unshift({
        id: `NTF-${Date.now()}`,
        recipientScope: 'tenant',
        recipientId: supplierTenantId,
        category: 'po',
        title: `New incoming ${order.id} from ${buyer.name}`,
        message: `${order.lines.length} line(s) totaling ₹${order.totalAmount.toFixed(2)}.`,
        read: false,
        acknowledged: false,
        createdAt: now,
      });
    }
    saveDb(db);
    res.status(201).json({ order });
  });

  app.post('/api/store/procurement/orders/:id/accept-revision', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const order = db.purchaseOrders.find((p) => p.id === req.params.id && p.buyerTenantId === tenantId);
    if (!order) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (order.status !== 'revised') {
      res.status(400).json({ error: 'Only revised orders can be accepted by buyer.' });
      return;
    }

    // Reserve supplier quantity atomically upon agreement
    for (const line of order.lines) {
      const offer = db.offers.find((o) => o.id === line.offerId);
      if (!offer || offer.availableQty < line.agreedQty) {
        res.status(409).json({ error: `Supplier stock insufficient for ${line.medicineName}.` });
        return;
      }
    }
    for (const line of order.lines) {
      const offer = db.offers.find((o) => o.id === line.offerId)!;
      offer.availableQty -= line.agreedQty;
      offer.reservedQty += line.agreedQty;
    }

    const now = new Date().toISOString();
    order.status = 'accepted';
    order.updatedAt = now;
    order.history.push({
      status: 'accepted',
      actor: `${req.authUser!.name} (Store)`,
      note: 'Store accepted revised PO terms; supplier quantity reserved',
      timestamp: now,
    });
    saveDb(db);
    res.json({ order });
  });

  app.post('/api/store/procurement/orders/:id/cancel', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const order = db.purchaseOrders.find((p) => p.id === req.params.id && p.buyerTenantId === tenantId);
    if (!order) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (['dispatched', 'partially_received', 'received', 'cancelled'].includes(order.status)) {
      res.status(400).json({ error: 'Cannot cancel PO after dispatch; use discrepancy workflow.' });
      return;
    }
    if (order.status === 'accepted') {
      for (const line of order.lines) {
        const offer = db.offers.find((o) => o.id === line.offerId);
        if (offer) {
          offer.reservedQty = Math.max(0, offer.reservedQty - line.agreedQty);
          offer.availableQty += line.agreedQty;
        }
      }
    }
    const now = new Date().toISOString();
    order.status = 'cancelled';
    order.updatedAt = now;
    order.history.push({
      status: 'cancelled',
      actor: `${req.authUser!.name} (Store)`,
      note: String(req.body?.reason || 'Cancelled by store before dispatch'),
      timestamp: now,
    });
    saveDb(db);
    res.json({ order });
  });

  app.post('/api/store/procurement/orders/:id/receive', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { lines, note, settlementReference, idempotencyKey } = req.body || {};

    const db = getDb();
    const order = db.purchaseOrders.find((p) => p.id === req.params.id && p.buyerTenantId === tenantId);
    if (!order) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    const key = String(idempotencyKey || `rcp-${order.id}-${Date.now()}`);
    const existingReceipt = db.receipts.find((r) => r.idempotencyKey === key && r.buyerTenantId === tenantId);
    if (existingReceipt) {
      res.json({ receipt: existingReceipt, order, deduplicated: true });
      return;
    }

    if (!['dispatched', 'partially_received'].includes(order.status)) {
      res.status(400).json({ error: 'Goods receipt requires PO to be in dispatched status.' });
      return;
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'Enter batch details for received items.' });
      return;
    }

    const now = new Date().toISOString();
    const receiptLines = [];

    for (const rLine of lines) {
      const poLine = order.lines.find((l) => l.medicineId === rLine.medicineId);
      if (!poLine) {
        res.status(400).json({ error: `Medicine ${rLine.medicineId} is not part of this PO.` });
        return;
      }
      const acceptedQty = Number(rLine.acceptedQty || 0);
      const disputedQty = Number(rLine.disputedQty || 0);
      if (acceptedQty < 0 || disputedQty < 0 || acceptedQty + disputedQty <= 0) {
        res.status(400).json({ error: 'Accepted or disputed quantity must be positive.' });
        return;
      }
      const remaining = poLine.agreedQty - poLine.receivedAcceptedQty - poLine.receivedDisputedQty;
      if (acceptedQty + disputedQty > remaining) {
        res.status(400).json({
          error: `Receipt exceeds remaining agreed quantity (${remaining}) for ${poLine.medicineName}.`,
        });
        return;
      }
      const expiry = String(rLine.expiryDate || '');
      const normalizedExpiry = expiry.length === 7 ? `${expiry}-28` : expiry;
      if (!normalizedExpiry || isBatchExpired(normalizedExpiry)) {
        res.status(400).json({ error: `Cannot receive expired lot for ${poLine.medicineName}.` });
        return;
      }

      const lotNumber = String(rLine.lotNumber || `LOT-${Date.now().toString().slice(-5)}`).trim().toUpperCase();
      const sellingPrice = Number(rLine.sellingPrice || Math.round(poLine.unitPrice * 1.32));

      poLine.receivedAcceptedQty += acceptedQty;
      poLine.receivedDisputedQty += disputedQty;

      // Release supplier reservation
      const offer = db.offers.find((o) => o.id === poLine.offerId);
      if (offer) {
        offer.reservedQty = Math.max(0, offer.reservedQty - (acceptedQty + disputedQty));
      }

      // Create or update batch
      const newBatch: Batch = {
        id: `BAT-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
        tenantId,
        medicineId: poLine.medicineId,
        lotNumber,
        expiryDate: normalizedExpiry,
        quantity: acceptedQty,
        quarantinedQuantity: disputedQty,
        costPrice: poLine.unitPrice,
        sellingPrice,
        status: acceptedQty > 0 ? 'sellable' : 'quarantined',
        threshold: 25,
        updatedAt: now,
      };
      db.batches.push(newBatch);

      if (acceptedQty > 0) {
        db.movements.unshift({
          id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
          tenantId,
          batchId: newBatch.id,
          medicineId: poLine.medicineId,
          medicineLabel: `${poLine.medicineName} (${poLine.packSize})`,
          lotNumber,
          expiryDate: normalizedExpiry,
          type: 'receipt',
          delta: acceptedQty,
          balanceAfter: acceptedQty,
          actorName: req.authUser!.name,
          actorRole: 'Owner',
          reason: `${order.id} · ${order.supplierName}`,
          referenceId: order.id,
          timestamp: now,
        });
      }
      if (disputedQty > 0) {
        db.movements.unshift({
          id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
          tenantId,
          batchId: newBatch.id,
          medicineId: poLine.medicineId,
          medicineLabel: `${poLine.medicineName} (${poLine.packSize})`,
          lotNumber,
          expiryDate: normalizedExpiry,
          type: 'quarantine',
          delta: disputedQty,
          balanceAfter: acceptedQty,
          actorName: req.authUser!.name,
          actorRole: 'Owner',
          reason: `Disputed/damaged on ${order.id} receipt · Quarantined`,
          referenceId: order.id,
          timestamp: now,
        });
      }

      receiptLines.push({
        medicineId: poLine.medicineId,
        medicineName: poLine.medicineName,
        lotNumber,
        expiryDate: normalizedExpiry,
        acceptedQty,
        disputedQty,
        costPrice: poLine.unitPrice,
        sellingPrice,
      });
    }

    const allDone = order.lines.every(
      (l) => l.receivedAcceptedQty + l.receivedDisputedQty >= l.agreedQty
    );
    const hasDispute = order.lines.some((l) => l.receivedDisputedQty > 0);
    order.status = allDone ? (hasDispute ? 'discrepancy' : 'received') : 'partially_received';
    if (settlementReference) order.settlementReference = String(settlementReference).trim();
    order.updatedAt = now;
    order.history.push({
      status: order.status,
      actor: `${req.authUser!.name} (Store)`,
      note: String(note || 'Batch-level goods receipt recorded'),
      timestamp: now,
    });

    const receipt: GoodsReceipt = {
      id: `RCP-${Date.now().toString().slice(-5)}`,
      poId: order.id,
      buyerTenantId: tenantId,
      supplierTenantId: order.supplierTenantId,
      lines: receiptLines,
      note: String(note || ''),
      idempotencyKey: key,
      createdAt: now,
    };
    db.receipts.unshift(receipt);

    const org = db.organizations.find((o) => o.id === tenantId);
    if (org) org.lastVerifiedAt = now;
    saveDb(db);
    res.status(201).json({ receipt, order });
  });

  // Store Staff & Settings
  app.get('/api/store/staff', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const staff = db.users
      .filter((u) => u.tenantId === tenantId)
      .map((u) => toPublicUser(u, db.organizations));
    res.json({ staff });
  });

  app.post('/api/store/staff', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { name, email, role, password } = req.body || {};
    if (role !== 'store_employee' && role !== 'pharmacist') {
      res.status(403).json({ error: 'Owners may only invite store_employee or pharmacist accounts (FR-AUTH-05).' });
      return;
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!String(name || '').trim() || !cleanEmail.includes('@')) {
      res.status(400).json({ error: 'Valid staff name and email are required.' });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'User with this email already exists.' });
      return;
    }
    const newStaff: StoredUser = {
      id: `USR-STF-${Date.now().toString().slice(-5)}`,
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash: hashPassword(String(password || 'Medistock@2026')),
      role,
      tenantId,
      status: 'active',
    };
    db.users.push(newStaff);
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'user',
      newStaff.id,
      'staff_invited',
      'success',
      `Role assigned: ${role}`
    );
    saveDb(db);
    res.status(201).json({ member: toPublicUser(newStaff, db.organizations) });
  });

  app.patch('/api/store/staff/:id', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id && u.tenantId === tenantId);
    if (!target) {
      res.status(404).json({ error: 'Staff member not found in your store.' });
      return;
    }
    if (target.id === req.authUser!.id) {
      res.status(400).json({ error: 'Owner cannot disable their own account.' });
      return;
    }
    if (req.body?.status === 'active' || req.body?.status === 'disabled') {
      target.status = req.body.status;
    }
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role, tenantId },
      'user',
      target.id,
      `staff_status_${target.status}`,
      'success'
    );
    saveDb(db);
    res.json({ member: toPublicUser(target, db.organizations) });
  });

  app.patch('/api/store/settings', requireAuth(['store_owner']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === tenantId)!;
    const { hours, phone, address, pin, lowStockThresholdDefault } = req.body || {};
    if (hours !== undefined) org.hours = String(hours).trim();
    if (phone !== undefined) org.phone = String(phone).trim();
    if (address !== undefined) org.address = String(address).trim();
    if (pin && /^\d{6}$/.test(String(pin).trim())) org.pin = String(pin).trim();
    if (lowStockThresholdDefault !== undefined && Number(lowStockThresholdDefault) >= 0) {
      org.lowStockThresholdDefault = Number(lowStockThresholdDefault);
    }
    org.lastVerifiedAt = new Date().toISOString();
    saveDb(db);
    res.json({ organization: org });
  });

  // ---------------------------------------------------------------------------
  // WHOLESALER OPERATIONS ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/wholesaler/dashboard', requireAuth(['wholesaler']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.query.tenantId as string | undefined);
    if (!tenantId) return;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === tenantId)!;
    const offers = db.offers.filter((o) => o.wholesalerId === tenantId);
    const orders = db.purchaseOrders.filter((p) => p.supplierTenantId === tenantId);
    res.json({
      organization: org,
      metrics: {
        activeOffers: offers.filter((o) => o.status === 'active').length,
        pendingDecision: orders.filter((p) => p.status === 'submitted').length,
        readyToDispatch: orders.filter((p) => p.status === 'accepted').length,
        dispatchedCount: orders.filter((p) => p.status === 'dispatched').length,
        totalAssignedValue: orders
          .filter((p) => !['rejected', 'cancelled'].includes(p.status))
          .reduce((s, o) => s + o.totalAmount, 0),
      },
      offers,
      orders,
      medicines: db.medicines.filter((m) => m.status === 'active'),
    });
  });

  app.post('/api/wholesaler/offers', requireAuth(['wholesaler']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { medicineId, bulkPrice, availableQty, minOrderQty, leadTimeDays } = req.body || {};
    const price = Number(bulkPrice);
    const qty = Number(availableQty);
    const minOrder = Number(minOrderQty || 10);
    const lead = Number(leadTimeDays || 2);
    if (!medicineId || price <= 0 || qty < 0 || minOrder <= 0) {
      res.status(400).json({ error: 'Valid medicine, positive bulk price, min order, and quantity required.' });
      return;
    }
    const db = getDb();
    const org = db.organizations.find((o) => o.id === tenantId)!;
    const med = db.medicines.find((m) => m.id === medicineId && m.status === 'active');
    if (!med) {
      res.status(404).json({ error: 'Canonical medicine not found.' });
      return;
    }
    const offer: SupplierOffer = {
      id: `OFR-${Date.now().toString().slice(-4)}`,
      wholesalerId: tenantId,
      wholesalerName: org.name,
      wholesalerCity: org.city,
      medicineId: med.id,
      medicineName: med.name,
      packSize: med.packSize,
      bulkPrice: price,
      availableQty: qty,
      reservedQty: 0,
      minOrderQty: minOrder,
      leadTimeDays: lead,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
    db.offers.unshift(offer);
    saveDb(db);
    res.status(201).json({ offer });
  });

  app.patch('/api/wholesaler/offers/:id', requireAuth(['wholesaler']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const offer = db.offers.find((o) => o.id === req.params.id && o.wholesalerId === tenantId);
    if (!offer) {
      res.status(404).json({ error: 'Catalog offer not found.' });
      return;
    }
    if (req.body?.bulkPrice !== undefined && Number(req.body.bulkPrice) > 0) offer.bulkPrice = Number(req.body.bulkPrice);
    if (req.body?.availableQty !== undefined && Number(req.body.availableQty) >= 0) {
      offer.availableQty = Number(req.body.availableQty);
    }
    if (req.body?.status === 'active' || req.body?.status === 'inactive') offer.status = req.body.status;
    offer.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ offer });
  });

  app.post('/api/wholesaler/orders/:id/decide', requireAuth(['wholesaler']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const { decision, note, revisedLines } = req.body || {};
    const db = getDb();
    const order = db.purchaseOrders.find((p) => p.id === req.params.id && p.supplierTenantId === tenantId);
    if (!order) {
      res.status(404).json({ error: 'Assigned purchase order not found.' });
      return;
    }
    if (order.status !== 'submitted') {
      res.status(400).json({ error: 'Only submitted orders can be decided.' });
      return;
    }

    const now = new Date().toISOString();
    if (decision === 'reject') {
      order.status = 'rejected';
      order.updatedAt = now;
      order.history.push({
        status: 'rejected',
        actor: `${req.authUser!.name} (Wholesaler)`,
        note: String(note || 'Rejected by wholesaler'),
        timestamp: now,
      });
      saveDb(db);
      res.json({ order });
      return;
    }

    if (decision === 'revise') {
      if (Array.isArray(revisedLines)) {
        for (const rev of revisedLines) {
          const line = order.lines.find((l) => l.medicineId === rev.medicineId);
          if (line) {
            if (rev.agreedQty !== undefined && Number(rev.agreedQty) > 0) line.agreedQty = Number(rev.agreedQty);
            if (rev.unitPrice !== undefined && Number(rev.unitPrice) > 0) line.unitPrice = Number(rev.unitPrice);
          }
        }
      }
      order.termsVersion += 1;
      order.totalAmount = Math.round(order.lines.reduce((s, l) => s + l.agreedQty * l.unitPrice, 0) * 100) / 100;
      order.status = 'revised';
      order.updatedAt = now;
      order.history.push({
        status: 'revised',
        actor: `${req.authUser!.name} (Wholesaler)`,
        note: String(note || 'Proposed revised quantity/price terms — awaiting buyer confirmation'),
        timestamp: now,
      });
      saveDb(db);
      res.json({ order });
      return;
    }

    if (decision === 'accept') {
      for (const line of order.lines) {
        const offer = db.offers.find((o) => o.id === line.offerId && o.wholesalerId === tenantId);
        if (!offer || offer.availableQty < line.agreedQty) {
          res.status(409).json({
            error: `Insufficient available wholesaler stock to reserve ${line.medicineName}.`,
          });
          return;
        }
      }
      for (const line of order.lines) {
        const offer = db.offers.find((o) => o.id === line.offerId && o.wholesalerId === tenantId)!;
        offer.availableQty -= line.agreedQty;
        offer.reservedQty += line.agreedQty;
      }
      order.status = 'accepted';
      order.updatedAt = now;
      order.history.push({
        status: 'accepted',
        actor: `${req.authUser!.name} (Wholesaler)`,
        note: String(note || 'Accepted and quantity reserved atomically'),
        timestamp: now,
      });
      db.notifications.unshift({
        id: `NTF-${Date.now()}`,
        recipientScope: 'tenant',
        recipientId: order.buyerTenantId,
        category: 'po',
        title: `${order.id} accepted by ${order.supplierName}`,
        message: 'Supplier reserved stock and is preparing dispatch.',
        read: false,
        acknowledged: false,
        createdAt: now,
      });
      saveDb(db);
      res.json({ order });
      return;
    }

    res.status(400).json({ error: 'Invalid decision.' });
  });

  app.post('/api/wholesaler/orders/:id/dispatch', requireAuth(['wholesaler']), (req: AuthedRequest, res) => {
    const tenantId = enforceTenantBoundary(req, res, req.body?.tenantId);
    if (!tenantId) return;
    const db = getDb();
    const order = db.purchaseOrders.find((p) => p.id === req.params.id && p.supplierTenantId === tenantId);
    if (!order) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (order.status !== 'accepted') {
      res.status(400).json({ error: 'Dispatch is only permitted after PO acceptance (FR-PO-04).' });
      return;
    }
    const now = new Date().toISOString();
    order.status = 'dispatched';
    order.dispatchNote = String(req.body?.dispatchNote || 'Dispatched from depot').trim();
    order.updatedAt = now;
    order.history.push({
      status: 'dispatched',
      actor: `${req.authUser!.name} (Wholesaler)`,
      note: order.dispatchNote,
      timestamp: now,
    });
    db.notifications.unshift({
      id: `NTF-${Date.now()}`,
      recipientScope: 'tenant',
      recipientId: order.buyerTenantId,
      category: 'po',
      title: `${order.id} dispatched by ${order.supplierName}`,
      message: `${order.dispatchNote}. Ready for batch receipt.`,
      read: false,
      acknowledged: false,
      createdAt: now,
    });
    saveDb(db);
    res.json({ order });
  });

  // ---------------------------------------------------------------------------
  // PLATFORM ADMIN ROUTES
  // ---------------------------------------------------------------------------
  app.get('/api/admin/dashboard', requireAuth(['admin']), (_req, res) => {
    const db = getDb();
    res.json({
      counts: {
        pendingPartners: db.organizations.filter((o) => o.status === 'pending').length,
        approvedStores: db.organizations.filter((o) => o.type === 'store' && o.status === 'approved').length,
        approvedWholesalers: db.organizations.filter((o) => o.type === 'wholesaler' && o.status === 'approved').length,
        suspendedOrgs: db.organizations.filter((o) => o.status === 'suspended').length,
        openIssues: db.issues.filter((i) => i.status !== 'resolved').length,
        activeMedicines: db.medicines.filter((m) => m.status === 'active').length,
      },
      organizations: db.organizations,
      medicines: db.medicines,
      issues: db.issues,
      auditLogs: db.auditLogs.slice(0, 80),
    });
  });

  app.post('/api/admin/organizations/:id/decision', requireAuth(['admin']), (req: AuthedRequest, res) => {
    const { decision, reason } = req.body || {};
    if (!['approved', 'rejected', 'suspended'].includes(decision) || !String(reason || '').trim()) {
      res.status(400).json({ error: 'Valid decision and governance reason are required.' });
      return;
    }
    const db = getDb();
    const org = db.organizations.find((o) => o.id === req.params.id);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    org.status = decision;
    org.statusReason = String(reason).trim();
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role },
      'organization',
      org.id,
      `partner_${decision}`,
      'success',
      org.statusReason
    );
    saveDb(db);
    res.json({ organization: org });
  });

  app.post('/api/admin/catalog', requireAuth(['admin']), (req: AuthedRequest, res) => {
    const { name, genericName, strength, dosageForm, packSize, unitsPerPack, unitLabel, classification } =
      req.body || {};
    if (!name || !genericName || !strength || !dosageForm || !packSize) {
      res.status(400).json({ error: 'All canonical medicine identity fields are required.' });
      return;
    }
    const db = getDb();
    const med: CanonicalMedicine = {
      id: `MED-${Math.floor(1070 + Math.random() * 800)}`,
      name: String(name).trim(),
      genericName: String(genericName).trim(),
      strength: String(strength).trim(),
      dosageForm: String(dosageForm).trim(),
      packSize: String(packSize).trim(),
      unitsPerPack: Math.max(1, Number(unitsPerPack || 10)),
      unitLabel: String(unitLabel || 'tab').trim(),
      classification: classification || 'rx_required',
      status: 'active',
    };
    db.medicines.push(med);
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role },
      'medicine',
      med.id,
      'catalog_created',
      'success'
    );
    saveDb(db);
    res.status(201).json({ medicine: med });
  });

  app.patch('/api/admin/catalog/:id', requireAuth(['admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const med = db.medicines.find((m) => m.id === req.params.id);
    if (!med) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }
    const { classification, status } = req.body || {};
    if (classification) med.classification = classification;
    if (status) med.status = status;
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role },
      'medicine',
      med.id,
      'catalog_updated',
      'success',
      `Classification: ${med.classification}, Status: ${med.status}`
    );
    saveDb(db);
    res.json({ medicine: med });
  });

  app.post('/api/admin/issues/:id/resolve', requireAuth(['admin']), (req: AuthedRequest, res) => {
    const { status, resolutionReason } = req.body || {};
    if (!['investigating', 'resolved'].includes(status) || !String(resolutionReason || '').trim()) {
      res.status(400).json({ error: 'Valid status and resolution reason are required.' });
      return;
    }
    const db = getDb();
    const issue = db.issues.find((i) => i.id === req.params.id);
    if (!issue) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }
    issue.status = status;
    issue.resolutionReason = String(resolutionReason).trim();
    issue.assignedTo = req.authUser!.name;
    addAudit(
      { id: req.authUser!.id, name: req.authUser!.name, role: req.authUser!.role },
      'issue',
      issue.id,
      `issue_${status}`,
      'success',
      issue.resolutionReason
    );
    saveDb(db);
    res.json({ issue });
  });

  // ---------------------------------------------------------------------------
  // SHARED SCOPED NOTIFICATIONS
  // ---------------------------------------------------------------------------
  app.get('/api/notifications', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const list = db.notifications.filter((n) => {
      if (user.role === 'admin' && n.recipientScope === 'admin') return true;
      if (user.tenantId && n.recipientScope === 'tenant' && n.recipientId === user.tenantId) return true;
      if (n.recipientScope === 'user' && n.recipientId === user.id) return true;
      return false;
    });
    res.json({ notifications: list });
  });

  app.post('/api/notifications/:id/read', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const item = db.notifications.find((n) => n.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    const allowed =
      (user.role === 'admin' && item.recipientScope === 'admin') ||
      (user.tenantId && item.recipientScope === 'tenant' && item.recipientId === user.tenantId) ||
      (item.recipientScope === 'user' && item.recipientId === user.id);
    if (!allowed) {
      res.status(403).json({ error: 'Not authorized for this notification.' });
      return;
    }
    item.read = true;
    if (req.body?.acknowledge) item.acknowledged = true;
    saveDb(db);
    res.json({ notification: item });
  });

  // ---------------------------------------------------------------------------
  // VITE / STATIC SERVING ON PORT 3000
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    // Seed initial file if needed
    getDb();
    console.log(`Medistock server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
