import fs from 'node:fs';
import path from 'node:path';
import { createSeedDatabase } from '../seed/seedData.js';
import type {
  AuditEvent,
  Batch,
  CanonicalMedicine,
  DailySalesPoint,
  GoodsReceipt,
  MedistockDatabase,
  NotificationItem,
  Organization,
  OutboxJob,
  PurchaseOrder,
  RecoveryToken,
  SaleInvoice,
  SessionRecord,
  StockMovement,
  StoredUser,
  SupplierOffer,
  SupportIssue,
} from '../types/domain.js';
import type { IRepository } from './types.js';

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class JsonRepository implements IRepository {
  public readonly driver = 'json' as const;
  private readonly dbPath: string;
  private data: MedistockDatabase | null = null;
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private normalizeDb(raw: Partial<MedistockDatabase>): MedistockDatabase {
    const fallback = createSeedDatabase();
    return {
      users: raw.users ?? fallback.users,
      sessions: raw.sessions ?? [],
      organizations: raw.organizations ?? fallback.organizations,
      medicines: raw.medicines ?? fallback.medicines,
      batches: raw.batches ?? fallback.batches,
      movements: raw.movements ?? fallback.movements,
      sales: raw.sales ?? fallback.sales,
      offers: raw.offers ?? fallback.offers,
      purchaseOrders: raw.purchaseOrders ?? fallback.purchaseOrders,
      receipts: raw.receipts ?? [],
      notifications: raw.notifications ?? fallback.notifications,
      issues: raw.issues ?? fallback.issues,
      auditLogs: raw.auditLogs ?? fallback.auditLogs,
      dailySales: raw.dailySales ?? fallback.dailySales,
      recoveryTokens: raw.recoveryTokens ?? [],
      outboxJobs: raw.outboxJobs ?? [],
    };
  }

  private ensureLoaded(): MedistockDatabase {
    if (this.data) return this.data;
    try {
      if (fs.existsSync(this.dbPath)) {
        const raw = JSON.parse(fs.readFileSync(this.dbPath, 'utf-8')) as Partial<MedistockDatabase>;
        this.data = this.normalizeDb(raw);
        return this.data;
      }
    } catch {
      // Fallback to fresh seed if unreadable
    }
    this.data = createSeedDatabase();
    this.persist();
    return this.data;
  }

  private persist(): void {
    if (!this.data) return;
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.dbPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tmp, this.dbPath);
  }

  async init(): Promise<void> {
    this.ensureLoaded();
  }

  async close(): Promise<void> {
    this.persist();
  }

  async healthCheck(): Promise<boolean> {
    this.ensureLoaded();
    return true;
  }

  async resetForTests(fresh?: MedistockDatabase): Promise<void> {
    this.data = fresh ? clone(fresh) : createSeedDatabase();
    this.persist();
  }

  async withTransaction<T>(work: () => Promise<T>): Promise<T> {
    const run = this.txChain.then(async () => {
      const db = this.ensureLoaded();
      const snapshot = clone(db);
      try {
        const result = await work();
        this.persist();
        return result;
      } catch (err) {
        this.data = snapshot;
        this.persist();
        throw err;
      }
    });
    this.txChain = run.catch(() => undefined);
    return run;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const u = this.ensureLoaded().users.find((x) => x.id === id);
    return u ? clone(u) : null;
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const target = email.trim().toLowerCase();
    const u = this.ensureLoaded().users.find((x) => x.email.toLowerCase() === target);
    return u ? clone(u) : null;
  }

  async listUsersByTenant(tenantId: string): Promise<StoredUser[]> {
    return clone(this.ensureLoaded().users.filter((u) => u.tenantId === tenantId));
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    const db = this.ensureLoaded();
    db.users.push(clone(user));
    this.persist();
    return clone(user);
  }

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<StoredUser | null> {
    const db = this.ensureLoaded();
    const user = db.users.find((u) => u.id === id);
    if (!user) return null;
    Object.assign(user, clone(patch));
    this.persist();
    return clone(user);
  }

  async createSession(session: SessionRecord): Promise<SessionRecord> {
    const db = this.ensureLoaded();
    db.sessions.push(clone(session));
    if (db.sessions.length > 500) {
      const nowIso = new Date().toISOString();
      db.sessions = db.sessions.filter((s) => !s.revokedAt && s.expiresAt > nowIso);
    }
    this.persist();
    return clone(session);
  }

  async findActiveSession(jti: string): Promise<SessionRecord | null> {
    const nowIso = new Date().toISOString();
    const found = this.ensureLoaded().sessions.find(
      (s) => s.jti === jti && !s.revokedAt && s.expiresAt > nowIso
    );
    return found ? clone(found) : null;
  }

  async revokeSession(jti: string): Promise<void> {
    const db = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    for (const s of db.sessions) {
      if (s.jti === jti && !s.revokedAt) s.revokedAt = nowIso;
    }
    this.persist();
  }

  async revokeSessionsByUserId(userId: string): Promise<void> {
    const db = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    for (const s of db.sessions) {
      if (s.userId === userId && !s.revokedAt) s.revokedAt = nowIso;
    }
    this.persist();
  }

  async revokeSessionsByTenantId(tenantId: string): Promise<void> {
    const db = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    for (const s of db.sessions) {
      if (s.tenantId === tenantId && !s.revokedAt) s.revokedAt = nowIso;
    }
    this.persist();
  }

  async createRecoveryToken(record: RecoveryToken): Promise<RecoveryToken> {
    const db = this.ensureLoaded();
    db.recoveryTokens.push(clone(record));
    this.persist();
    return clone(record);
  }

  async findRecoveryToken(token: string): Promise<RecoveryToken | null> {
    const rec = this.ensureLoaded().recoveryTokens.find((r) => r.token === token);
    return rec ? clone(rec) : null;
  }

  async markRecoveryTokenUsed(token: string): Promise<void> {
    const db = this.ensureLoaded();
    const rec = db.recoveryTokens.find((r) => r.token === token);
    if (rec) {
      rec.used = true;
      this.persist();
    }
  }

  async listOrganizations(filter?: { type?: 'store' | 'wholesaler'; status?: string }): Promise<Organization[]> {
    const list = this.ensureLoaded().organizations.filter((o) => {
      if (filter?.type && o.type !== filter.type) return false;
      if (filter?.status && o.status !== filter.status) return false;
      return true;
    });
    return clone(list);
  }

  async findOrganizationById(id: string): Promise<Organization | null> {
    const org = this.ensureLoaded().organizations.find((o) => o.id === id);
    return org ? clone(org) : null;
  }

  async createOrganization(org: Organization): Promise<Organization> {
    const db = this.ensureLoaded();
    db.organizations.unshift(clone(org));
    this.persist();
    return clone(org);
  }

  async updateOrganization(id: string, patch: Partial<Organization>): Promise<Organization | null> {
    const db = this.ensureLoaded();
    const org = db.organizations.find((o) => o.id === id);
    if (!org) return null;
    Object.assign(org, clone(patch));
    this.persist();
    return clone(org);
  }

  async listMedicines(filter?: { status?: string }): Promise<CanonicalMedicine[]> {
    const list = this.ensureLoaded().medicines.filter((m) =>
      filter?.status ? m.status === filter.status : true
    );
    return clone(list);
  }

  async findMedicineById(id: string): Promise<CanonicalMedicine | null> {
    const med = this.ensureLoaded().medicines.find((m) => m.id === id);
    return med ? clone(med) : null;
  }

  async createMedicine(med: CanonicalMedicine): Promise<CanonicalMedicine> {
    const db = this.ensureLoaded();
    db.medicines.push(clone(med));
    this.persist();
    return clone(med);
  }

  async updateMedicine(id: string, patch: Partial<CanonicalMedicine>): Promise<CanonicalMedicine | null> {
    const db = this.ensureLoaded();
    const med = db.medicines.find((m) => m.id === id);
    if (!med) return null;
    Object.assign(med, clone(patch));
    this.persist();
    return clone(med);
  }

  async listAllSellableBatches(todayIso: string): Promise<Batch[]> {
    const list = this.ensureLoaded().batches.filter(
      (b) => b.status === 'sellable' && b.quantity > 0 && b.expiryDate > todayIso && b.sellingPrice > 0
    );
    return clone(list);
  }

  async listBatchesByTenant(tenantId: string): Promise<Batch[]> {
    const list = this.ensureLoaded()
      .batches.filter((b) => b.tenantId === tenantId)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    return clone(list);
  }

  async findBatchByTenantAndId(tenantId: string, batchId: string): Promise<Batch | null> {
    const b = this.ensureLoaded().batches.find((x) => x.tenantId === tenantId && x.id === batchId);
    return b ? clone(b) : null;
  }

  async findBatchByTenantMedLot(
    tenantId: string,
    medicineId: string,
    lotNumber: string
  ): Promise<Batch | null> {
    const b = this.ensureLoaded().batches.find(
      (x) => x.tenantId === tenantId && x.medicineId === medicineId && x.lotNumber === lotNumber
    );
    return b ? clone(b) : null;
  }

  async createBatch(batch: Batch): Promise<Batch> {
    const db = this.ensureLoaded();
    db.batches.push(clone(batch));
    this.persist();
    return clone(batch);
  }

  async updateBatchByTenant(
    tenantId: string,
    batchId: string,
    patch: Partial<Batch>
  ): Promise<Batch | null> {
    const db = this.ensureLoaded();
    const b = db.batches.find((x) => x.tenantId === tenantId && x.id === batchId);
    if (!b) return null;
    Object.assign(b, clone(patch));
    this.persist();
    return clone(b);
  }

  async atomicDeductBatch(
    tenantId: string,
    batchId: string,
    qty: number,
    updatedAt: string
  ): Promise<Batch | null> {
    const db = this.ensureLoaded();
    const b = db.batches.find((x) => x.tenantId === tenantId && x.id === batchId);
    if (!b || b.status !== 'sellable' || b.quantity < qty) return null;
    b.quantity -= qty;
    if (b.quantity === 0) b.status = 'depleted';
    b.updatedAt = updatedAt;
    this.persist();
    return clone(b);
  }

  async listMovementsByTenant(tenantId: string): Promise<StockMovement[]> {
    return clone(this.ensureLoaded().movements.filter((m) => m.tenantId === tenantId));
  }

  async createMovement(movement: StockMovement): Promise<StockMovement> {
    const db = this.ensureLoaded();
    db.movements.unshift(clone(movement));
    this.persist();
    return clone(movement);
  }

  async listSalesByTenant(tenantId: string): Promise<SaleInvoice[]> {
    return clone(this.ensureLoaded().sales.filter((s) => s.tenantId === tenantId));
  }

  async findSaleByTenantAndId(tenantId: string, invoiceId: string): Promise<SaleInvoice | null> {
    const s = this.ensureLoaded().sales.find((x) => x.tenantId === tenantId && x.id === invoiceId);
    return s ? clone(s) : null;
  }

  async findSaleByIdempotency(tenantId: string, key: string): Promise<SaleInvoice | null> {
    const s = this.ensureLoaded().sales.find(
      (x) => x.tenantId === tenantId && x.idempotencyKey === key
    );
    return s ? clone(s) : null;
  }

  async createSale(invoice: SaleInvoice): Promise<SaleInvoice> {
    const db = this.ensureLoaded();
    db.sales.unshift(clone(invoice));
    this.persist();
    return clone(invoice);
  }

  async updateSaleByTenant(
    tenantId: string,
    invoiceId: string,
    patch: Partial<SaleInvoice>
  ): Promise<SaleInvoice | null> {
    const db = this.ensureLoaded();
    const s = db.sales.find((x) => x.tenantId === tenantId && x.id === invoiceId);
    if (!s) return null;
    Object.assign(s, clone(patch));
    this.persist();
    return clone(s);
  }

  async listOffers(filter?: {
    wholesalerId?: string;
    status?: string;
    medicineId?: string;
  }): Promise<SupplierOffer[]> {
    const list = this.ensureLoaded().offers.filter((o) => {
      if (filter?.wholesalerId && o.wholesalerId !== filter.wholesalerId) return false;
      if (filter?.status && o.status !== filter.status) return false;
      if (filter?.medicineId && o.medicineId !== filter.medicineId) return false;
      return true;
    });
    return clone(list);
  }

  async findOfferById(offerId: string): Promise<SupplierOffer | null> {
    const o = this.ensureLoaded().offers.find((x) => x.id === offerId);
    return o ? clone(o) : null;
  }

  async findOfferByWholesalerAndId(
    wholesalerId: string,
    offerId: string
  ): Promise<SupplierOffer | null> {
    const o = this.ensureLoaded().offers.find(
      (x) => x.wholesalerId === wholesalerId && x.id === offerId
    );
    return o ? clone(o) : null;
  }

  async createOffer(offer: SupplierOffer): Promise<SupplierOffer> {
    const db = this.ensureLoaded();
    db.offers.unshift(clone(offer));
    this.persist();
    return clone(offer);
  }

  async updateOfferByWholesaler(
    wholesalerId: string,
    offerId: string,
    patch: Partial<SupplierOffer>
  ): Promise<SupplierOffer | null> {
    const db = this.ensureLoaded();
    const o = db.offers.find((x) => x.wholesalerId === wholesalerId && x.id === offerId);
    if (!o) return null;
    Object.assign(o, clone(patch));
    this.persist();
    return clone(o);
  }

  async atomicReserveOffer(
    offerId: string,
    wholesalerId: string,
    qty: number,
    updatedAt: string
  ): Promise<SupplierOffer | null> {
    const db = this.ensureLoaded();
    const o = db.offers.find((x) => x.id === offerId && x.wholesalerId === wholesalerId);
    if (!o || o.availableQty < qty) return null;
    o.availableQty -= qty;
    o.reservedQty += qty;
    o.updatedAt = updatedAt;
    this.persist();
    return clone(o);
  }

  async atomicReleaseOfferReservation(
    offerId: string,
    wholesalerId: string,
    qty: number,
    restoreAvailable: boolean,
    updatedAt: string
  ): Promise<void> {
    const db = this.ensureLoaded();
    const o = db.offers.find((x) => x.id === offerId && x.wholesalerId === wholesalerId);
    if (!o) return;
    const releaseQty = Math.min(o.reservedQty, qty);
    o.reservedQty = Math.max(0, o.reservedQty - releaseQty);
    if (restoreAvailable) {
      o.availableQty += releaseQty;
    }
    o.updatedAt = updatedAt;
    this.persist();
  }

  async listPurchaseOrdersByBuyer(buyerTenantId: string): Promise<PurchaseOrder[]> {
    return clone(
      this.ensureLoaded().purchaseOrders.filter((p) => p.buyerTenantId === buyerTenantId)
    );
  }

  async listPurchaseOrdersBySupplier(supplierTenantId: string): Promise<PurchaseOrder[]> {
    return clone(
      this.ensureLoaded().purchaseOrders.filter((p) => p.supplierTenantId === supplierTenantId)
    );
  }

  async findPurchaseOrderByBuyerAndId(
    buyerTenantId: string,
    poId: string
  ): Promise<PurchaseOrder | null> {
    const po = this.ensureLoaded().purchaseOrders.find(
      (p) => p.buyerTenantId === buyerTenantId && p.id === poId
    );
    return po ? clone(po) : null;
  }

  async findPurchaseOrderBySupplierAndId(
    supplierTenantId: string,
    poId: string
  ): Promise<PurchaseOrder | null> {
    const po = this.ensureLoaded().purchaseOrders.find(
      (p) => p.supplierTenantId === supplierTenantId && p.id === poId
    );
    return po ? clone(po) : null;
  }

  async findPurchaseOrderByIdempotency(
    buyerTenantId: string,
    key: string
  ): Promise<PurchaseOrder | null> {
    const po = this.ensureLoaded().purchaseOrders.find(
      (p) => p.buyerTenantId === buyerTenantId && p.idempotencyKey === key
    );
    return po ? clone(po) : null;
  }

  async createPurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder> {
    const db = this.ensureLoaded();
    db.purchaseOrders.unshift(clone(order));
    this.persist();
    return clone(order);
  }

  async savePurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder> {
    const db = this.ensureLoaded();
    const idx = db.purchaseOrders.findIndex((p) => p.id === order.id);
    if (idx >= 0) {
      db.purchaseOrders[idx] = clone(order);
    } else {
      db.purchaseOrders.unshift(clone(order));
    }
    this.persist();
    return clone(order);
  }

  async findReceiptByIdempotency(
    buyerTenantId: string,
    key: string
  ): Promise<GoodsReceipt | null> {
    const r = this.ensureLoaded().receipts.find(
      (x) => x.buyerTenantId === buyerTenantId && x.idempotencyKey === key
    );
    return r ? clone(r) : null;
  }

  async createReceipt(receipt: GoodsReceipt): Promise<GoodsReceipt> {
    const db = this.ensureLoaded();
    db.receipts.unshift(clone(receipt));
    this.persist();
    return clone(receipt);
  }

  async listDailySalesByTenant(tenantId: string): Promise<DailySalesPoint[]> {
    return clone(this.ensureLoaded().dailySales.filter((d) => d.tenantId === tenantId));
  }

  async incrementDailySale(
    tenantId: string,
    medicineId: string,
    date: string,
    units: number,
    revenue: number
  ): Promise<void> {
    const db = this.ensureLoaded();
    const pt = db.dailySales.find(
      (d) => d.tenantId === tenantId && d.medicineId === medicineId && d.date === date
    );
    if (pt) {
      pt.units += units;
      pt.revenue += revenue;
    } else {
      db.dailySales.push({ tenantId, medicineId, date, units, revenue });
    }
    this.persist();
  }

  async listNotificationsForActor(actor: {
    role: string;
    userId: string;
    tenantId?: string;
  }): Promise<NotificationItem[]> {
    const list = this.ensureLoaded().notifications.filter((n) => {
      if (actor.role === 'admin' && n.recipientScope === 'admin') return true;
      if (actor.tenantId && n.recipientScope === 'tenant' && n.recipientId === actor.tenantId)
        return true;
      if (n.recipientScope === 'user' && n.recipientId === actor.userId) return true;
      return false;
    });
    return clone(list);
  }

  async findNotificationById(id: string): Promise<NotificationItem | null> {
    const item = this.ensureLoaded().notifications.find((n) => n.id === id);
    return item ? clone(item) : null;
  }

  async findNotificationByDedupeKey(dedupeKey: string): Promise<NotificationItem | null> {
    const item = this.ensureLoaded().notifications.find(
      (n) => n.dedupeKey === dedupeKey && !n.acknowledged
    );
    return item ? clone(item) : null;
  }

  async createNotification(item: NotificationItem): Promise<NotificationItem> {
    const db = this.ensureLoaded();
    db.notifications.unshift(clone(item));
    if (db.notifications.length > 500) db.notifications.length = 500;
    this.persist();
    return clone(item);
  }

  async updateNotification(
    id: string,
    patch: Partial<NotificationItem>
  ): Promise<NotificationItem | null> {
    const db = this.ensureLoaded();
    const item = db.notifications.find((n) => n.id === id);
    if (!item) return null;
    Object.assign(item, clone(patch));
    this.persist();
    return clone(item);
  }

  async listIssues(): Promise<SupportIssue[]> {
    return clone(this.ensureLoaded().issues);
  }

  async findIssueById(id: string): Promise<SupportIssue | null> {
    const item = this.ensureLoaded().issues.find((i) => i.id === id);
    return item ? clone(item) : null;
  }

  async findIssueByIdempotency(key: string): Promise<SupportIssue | null> {
    const item = this.ensureLoaded().issues.find((i) => i.idempotencyKey === key);
    return item ? clone(item) : null;
  }

  async createIssue(issue: SupportIssue): Promise<SupportIssue> {
    const db = this.ensureLoaded();
    db.issues.unshift(clone(issue));
    this.persist();
    return clone(issue);
  }

  async updateIssue(id: string, patch: Partial<SupportIssue>): Promise<SupportIssue | null> {
    const db = this.ensureLoaded();
    const item = db.issues.find((i) => i.id === id);
    if (!item) return null;
    Object.assign(item, clone(patch));
    this.persist();
    return clone(item);
  }

  async listAuditLogs(limit = 80): Promise<AuditEvent[]> {
    return clone(this.ensureLoaded().auditLogs.slice(0, limit));
  }

  async createAuditLog(event: AuditEvent): Promise<AuditEvent> {
    const db = this.ensureLoaded();
    db.auditLogs.unshift(clone(event));
    if (db.auditLogs.length > 500) db.auditLogs.length = 500;
    this.persist();
    return clone(event);
  }

  async enqueueJob(job: OutboxJob): Promise<OutboxJob> {
    const db = this.ensureLoaded();
    db.outboxJobs.push(clone(job));
    this.persist();
    return clone(job);
  }

  async claimNextPendingJob(nowIso: string, leaseUntilIso: string): Promise<OutboxJob | null> {
    const db = this.ensureLoaded();
    const job = db.outboxJobs.find(
      (j) =>
        j.status === 'pending' ||
        (j.status === 'processing' && (!j.lockedUntil || j.lockedUntil < nowIso))
    );
    if (!job) return null;
    job.status = 'processing';
    job.attempts += 1;
    job.lockedUntil = leaseUntilIso;
    job.updatedAt = nowIso;
    this.persist();
    return clone(job);
  }

  async completeJob(id: string, updatedAt: string): Promise<void> {
    const db = this.ensureLoaded();
    const job = db.outboxJobs.find((j) => j.id === id);
    if (job) {
      job.status = 'completed';
      job.lockedUntil = undefined;
      job.updatedAt = updatedAt;
      this.persist();
    }
  }

  async failJob(id: string, errorMsg: string, updatedAt: string): Promise<void> {
    const db = this.ensureLoaded();
    const job = db.outboxJobs.find((j) => j.id === id);
    if (job) {
      job.lastError = errorMsg;
      job.lockedUntil = undefined;
      job.status = job.attempts >= job.maxAttempts ? 'dead_letter' : 'pending';
      job.updatedAt = updatedAt;
      this.persist();
    }
  }
}
