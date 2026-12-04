import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose, { type ClientSession } from 'mongoose';
import { logger } from '../config/logger.js';
import {
  AuditEventModel,
  BatchModel,
  DailySalesModel,
  GoodsReceiptModel,
  MedicineModel,
  NotificationModel,
  OrganizationModel,
  OutboxJobModel,
  PurchaseOrderModel,
  RecoveryTokenModel,
  SaleInvoiceModel,
  SessionModel,
  StockMovementModel,
  SupplierOfferModel,
  SupportIssueModel,
  UserModel,
} from '../models/mongooseModels.js';
import { createSeedDatabase } from '../seed/seedData.js';
import type {
  AuditEvent,
  Batch,
  CanonicalMedicine,
  DailySalesPoint,
  GoodsReceipt,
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

const txStorage = new AsyncLocalStorage<ClientSession | undefined>();

function currentSession(): ClientSession | undefined {
  return txStorage.getStore();
}

export class MongoRepository implements IRepository {
  public readonly driver = 'mongodb' as const;
  private readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  async init(): Promise<void> {
    await mongoose.connect(this.uri, {
      serverSelectionTimeoutMS: 10000,
    });
    const userCount = await UserModel.countDocuments();
    if (userCount === 0) {
      logger.info('mongo_seeding_initial_data');
      const seed = createSeedDatabase();
      await Promise.all([
        OrganizationModel.insertMany(seed.organizations),
        UserModel.insertMany(seed.users),
        MedicineModel.insertMany(seed.medicines),
        BatchModel.insertMany(seed.batches),
        StockMovementModel.insertMany(seed.movements),
        SaleInvoiceModel.insertMany(seed.sales),
        SupplierOfferModel.insertMany(seed.offers),
        PurchaseOrderModel.insertMany(seed.purchaseOrders),
        NotificationModel.insertMany(seed.notifications),
        SupportIssueModel.insertMany(seed.issues),
        AuditEventModel.insertMany(seed.auditLogs),
        DailySalesModel.insertMany(seed.dailySales),
      ]);
    }
  }

  async close(): Promise<void> {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }

  async healthCheck(): Promise<boolean> {
    return mongoose.connection.readyState === 1;
  }

  async withTransaction<T>(work: () => Promise<T>): Promise<T> {
    if (currentSession()) {
      return work();
    }
    const session = await mongoose.startSession();
    try {
      let result!: T;
      try {
        await session.withTransaction(async () => {
          result = await txStorage.run(session, work);
        });
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        // Graceful fallback if connected to standalone mongod instead of replica set
        if (msg.includes('Transaction numbers are only allowed on a replica set')) {
          return txStorage.run(undefined, work);
        }
        throw err;
      }
    } finally {
      await session.endSession();
    }
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    return UserModel.findOne({ id }, null, { session: currentSession() }).lean<StoredUser>();
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    return UserModel.findOne(
      { email: email.trim().toLowerCase() },
      null,
      { session: currentSession() }
    ).lean<StoredUser>();
  }

  async listUsersByTenant(tenantId: string): Promise<StoredUser[]> {
    return UserModel.find({ tenantId }, null, { session: currentSession() }).lean<StoredUser[]>();
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    const [created] = await UserModel.create([user], { session: currentSession() });
    return created.toObject();
  }

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<StoredUser | null> {
    return UserModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<StoredUser>();
  }

  async createSession(sessionRecord: SessionRecord): Promise<SessionRecord> {
    const [created] = await SessionModel.create([sessionRecord], { session: currentSession() });
    return created.toObject();
  }

  async findActiveSession(jti: string): Promise<SessionRecord | null> {
    const nowIso = new Date().toISOString();
    return SessionModel.findOne(
      {
        jti,
        $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }],
        expiresAt: { $gt: nowIso },
      },
      null,
      { session: currentSession() }
    ).lean<SessionRecord>();
  }

  async revokeSession(jti: string): Promise<void> {
    await SessionModel.updateOne(
      { jti, $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }] },
      { $set: { revokedAt: new Date().toISOString() } },
      { session: currentSession() }
    );
  }

  async revokeSessionsByUserId(userId: string): Promise<void> {
    await SessionModel.updateMany(
      { userId, $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }] },
      { $set: { revokedAt: new Date().toISOString() } },
      { session: currentSession() }
    );
  }

  async revokeSessionsByTenantId(tenantId: string): Promise<void> {
    await SessionModel.updateMany(
      { tenantId, $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }] },
      { $set: { revokedAt: new Date().toISOString() } },
      { session: currentSession() }
    );
  }

  async createRecoveryToken(record: RecoveryToken): Promise<RecoveryToken> {
    const [created] = await RecoveryTokenModel.create([record], { session: currentSession() });
    return created.toObject();
  }

  async findRecoveryToken(token: string): Promise<RecoveryToken | null> {
    return RecoveryTokenModel.findOne({ token }, null, { session: currentSession() }).lean<RecoveryToken>();
  }

  async markRecoveryTokenUsed(token: string): Promise<void> {
    await RecoveryTokenModel.updateOne(
      { token },
      { $set: { used: true } },
      { session: currentSession() }
    );
  }

  async listOrganizations(filter?: { type?: 'store' | 'wholesaler'; status?: string }): Promise<Organization[]> {
    const query: Record<string, string> = {};
    if (filter?.type) query.type = filter.type;
    if (filter?.status) query.status = filter.status;
    return OrganizationModel.find(query, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .lean<Organization[]>();
  }

  async findOrganizationById(id: string): Promise<Organization | null> {
    return OrganizationModel.findOne({ id }, null, { session: currentSession() }).lean<Organization>();
  }

  async createOrganization(org: Organization): Promise<Organization> {
    const [created] = await OrganizationModel.create([org], { session: currentSession() });
    return created.toObject();
  }

  async updateOrganization(id: string, patch: Partial<Organization>): Promise<Organization | null> {
    return OrganizationModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<Organization>();
  }

  async listMedicines(filter?: { status?: string }): Promise<CanonicalMedicine[]> {
    const query: Record<string, string> = {};
    if (filter?.status) query.status = filter.status;
    return MedicineModel.find(query, null, { session: currentSession() }).lean<CanonicalMedicine[]>();
  }

  async findMedicineById(id: string): Promise<CanonicalMedicine | null> {
    return MedicineModel.findOne({ id }, null, { session: currentSession() }).lean<CanonicalMedicine>();
  }

  async createMedicine(med: CanonicalMedicine): Promise<CanonicalMedicine> {
    const [created] = await MedicineModel.create([med], { session: currentSession() });
    return created.toObject();
  }

  async updateMedicine(id: string, patch: Partial<CanonicalMedicine>): Promise<CanonicalMedicine | null> {
    return MedicineModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<CanonicalMedicine>();
  }

  async listAllSellableBatches(todayIso: string): Promise<Batch[]> {
    return BatchModel.find(
      {
        status: 'sellable',
        quantity: { $gt: 0 },
        expiryDate: { $gt: todayIso },
        sellingPrice: { $gt: 0 },
      },
      null,
      { session: currentSession() }
    ).lean<Batch[]>();
  }

  async listBatchesByTenant(tenantId: string): Promise<Batch[]> {
    return BatchModel.find({ tenantId }, null, { session: currentSession() })
      .sort({ expiryDate: 1 })
      .lean<Batch[]>();
  }

  async findBatchByTenantAndId(tenantId: string, batchId: string): Promise<Batch | null> {
    return BatchModel.findOne({ tenantId, id: batchId }, null, { session: currentSession() }).lean<Batch>();
  }

  async findBatchByTenantMedLot(
    tenantId: string,
    medicineId: string,
    lotNumber: string
  ): Promise<Batch | null> {
    return BatchModel.findOne(
      { tenantId, medicineId, lotNumber },
      null,
      { session: currentSession() }
    ).lean<Batch>();
  }

  async createBatch(batch: Batch): Promise<Batch> {
    const [created] = await BatchModel.create([batch], { session: currentSession() });
    return created.toObject();
  }

  async updateBatchByTenant(
    tenantId: string,
    batchId: string,
    patch: Partial<Batch>
  ): Promise<Batch | null> {
    return BatchModel.findOneAndUpdate(
      { tenantId, id: batchId },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<Batch>();
  }

  async atomicDeductBatch(
    tenantId: string,
    batchId: string,
    qty: number,
    updatedAt: string
  ): Promise<Batch | null> {
    const updated = await BatchModel.findOneAndUpdate(
      {
        tenantId,
        id: batchId,
        status: 'sellable',
        quantity: { $gte: qty },
      },
      {
        $inc: { quantity: -qty },
        $set: { updatedAt },
      },
      { new: true, session: currentSession() }
    ).lean<Batch>();

    if (!updated) return null;
    if (updated.quantity === 0) {
      return BatchModel.findOneAndUpdate(
        { tenantId, id: batchId, quantity: 0 },
        { $set: { status: 'depleted' } },
        { new: true, session: currentSession() }
      ).lean<Batch>();
    }
    return updated;
  }

  async listMovementsByTenant(tenantId: string): Promise<StockMovement[]> {
    return StockMovementModel.find({ tenantId }, null, { session: currentSession() })
      .sort({ timestamp: -1 })
      .lean<StockMovement[]>();
  }

  async createMovement(movement: StockMovement): Promise<StockMovement> {
    const [created] = await StockMovementModel.create([movement], { session: currentSession() });
    return created.toObject();
  }

  async listSalesByTenant(tenantId: string): Promise<SaleInvoice[]> {
    return SaleInvoiceModel.find({ tenantId }, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .lean<SaleInvoice[]>();
  }

  async findSaleByTenantAndId(tenantId: string, invoiceId: string): Promise<SaleInvoice | null> {
    return SaleInvoiceModel.findOne(
      { tenantId, id: invoiceId },
      null,
      { session: currentSession() }
    ).lean<SaleInvoice>();
  }

  async findSaleByIdempotency(tenantId: string, key: string): Promise<SaleInvoice | null> {
    return SaleInvoiceModel.findOne(
      { tenantId, idempotencyKey: key },
      null,
      { session: currentSession() }
    ).lean<SaleInvoice>();
  }

  async createSale(invoice: SaleInvoice): Promise<SaleInvoice> {
    const [created] = await SaleInvoiceModel.create([invoice], { session: currentSession() });
    return created.toObject();
  }

  async updateSaleByTenant(
    tenantId: string,
    invoiceId: string,
    patch: Partial<SaleInvoice>
  ): Promise<SaleInvoice | null> {
    return SaleInvoiceModel.findOneAndUpdate(
      { tenantId, id: invoiceId },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<SaleInvoice>();
  }

  async listOffers(filter?: {
    wholesalerId?: string;
    status?: string;
    medicineId?: string;
  }): Promise<SupplierOffer[]> {
    const query: Record<string, string> = {};
    if (filter?.wholesalerId) query.wholesalerId = filter.wholesalerId;
    if (filter?.status) query.status = filter.status;
    if (filter?.medicineId) query.medicineId = filter.medicineId;
    return SupplierOfferModel.find(query, null, { session: currentSession() })
      .sort({ updatedAt: -1 })
      .lean<SupplierOffer[]>();
  }

  async findOfferById(offerId: string): Promise<SupplierOffer | null> {
    return SupplierOfferModel.findOne({ id: offerId }, null, { session: currentSession() }).lean<SupplierOffer>();
  }

  async findOfferByWholesalerAndId(
    wholesalerId: string,
    offerId: string
  ): Promise<SupplierOffer | null> {
    return SupplierOfferModel.findOne(
      { wholesalerId, id: offerId },
      null,
      { session: currentSession() }
    ).lean<SupplierOffer>();
  }

  async createOffer(offer: SupplierOffer): Promise<SupplierOffer> {
    const [created] = await SupplierOfferModel.create([offer], { session: currentSession() });
    return created.toObject();
  }

  async updateOfferByWholesaler(
    wholesalerId: string,
    offerId: string,
    patch: Partial<SupplierOffer>
  ): Promise<SupplierOffer | null> {
    return SupplierOfferModel.findOneAndUpdate(
      { wholesalerId, id: offerId },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<SupplierOffer>();
  }

  async atomicReserveOffer(
    offerId: string,
    wholesalerId: string,
    qty: number,
    updatedAt: string
  ): Promise<SupplierOffer | null> {
    return SupplierOfferModel.findOneAndUpdate(
      {
        id: offerId,
        wholesalerId,
        availableQty: { $gte: qty },
      },
      {
        $inc: { availableQty: -qty, reservedQty: qty },
        $set: { updatedAt },
      },
      { new: true, session: currentSession() }
    ).lean<SupplierOffer>();
  }

  async atomicReleaseOfferReservation(
    offerId: string,
    wholesalerId: string,
    qty: number,
    restoreAvailable: boolean,
    updatedAt: string
  ): Promise<void> {
    const offer = await this.findOfferByWholesalerAndId(wholesalerId, offerId);
    if (!offer) return;
    const releaseQty = Math.min(offer.reservedQty, qty);
    const inc: Record<string, number> = { reservedQty: -releaseQty };
    if (restoreAvailable) inc.availableQty = releaseQty;
    await SupplierOfferModel.updateOne(
      { id: offerId, wholesalerId },
      { $inc: inc, $set: { updatedAt } },
      { session: currentSession() }
    );
  }

  async listPurchaseOrdersByBuyer(buyerTenantId: string): Promise<PurchaseOrder[]> {
    return PurchaseOrderModel.find({ buyerTenantId }, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .lean<PurchaseOrder[]>();
  }

  async listPurchaseOrdersBySupplier(supplierTenantId: string): Promise<PurchaseOrder[]> {
    return PurchaseOrderModel.find({ supplierTenantId }, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .lean<PurchaseOrder[]>();
  }

  async findPurchaseOrderByBuyerAndId(
    buyerTenantId: string,
    poId: string
  ): Promise<PurchaseOrder | null> {
    return PurchaseOrderModel.findOne(
      { buyerTenantId, id: poId },
      null,
      { session: currentSession() }
    ).lean<PurchaseOrder>();
  }

  async findPurchaseOrderBySupplierAndId(
    supplierTenantId: string,
    poId: string
  ): Promise<PurchaseOrder | null> {
    return PurchaseOrderModel.findOne(
      { supplierTenantId, id: poId },
      null,
      { session: currentSession() }
    ).lean<PurchaseOrder>();
  }

  async findPurchaseOrderByIdempotency(
    buyerTenantId: string,
    key: string
  ): Promise<PurchaseOrder | null> {
    return PurchaseOrderModel.findOne(
      { buyerTenantId, idempotencyKey: key },
      null,
      { session: currentSession() }
    ).lean<PurchaseOrder>();
  }

  async createPurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder> {
    const [created] = await PurchaseOrderModel.create([order], { session: currentSession() });
    return created.toObject();
  }

  async savePurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder> {
    const updated = await PurchaseOrderModel.findOneAndUpdate(
      { id: order.id },
      { $set: order },
      { new: true, upsert: true, session: currentSession() }
    ).lean<PurchaseOrder>();
    return updated!;
  }

  async findReceiptByIdempotency(
    buyerTenantId: string,
    key: string
  ): Promise<GoodsReceipt | null> {
    return GoodsReceiptModel.findOne(
      { buyerTenantId, idempotencyKey: key },
      null,
      { session: currentSession() }
    ).lean<GoodsReceipt>();
  }

  async createReceipt(receipt: GoodsReceipt): Promise<GoodsReceipt> {
    const [created] = await GoodsReceiptModel.create([receipt], { session: currentSession() });
    return created.toObject();
  }

  async listDailySalesByTenant(tenantId: string): Promise<DailySalesPoint[]> {
    return DailySalesModel.find({ tenantId }, null, { session: currentSession() }).lean<DailySalesPoint[]>();
  }

  async incrementDailySale(
    tenantId: string,
    medicineId: string,
    date: string,
    units: number,
    revenue: number
  ): Promise<void> {
    await DailySalesModel.updateOne(
      { tenantId, medicineId, date },
      { $inc: { units, revenue } },
      { upsert: true, session: currentSession() }
    );
  }

  async listNotificationsForActor(actor: {
    role: string;
    userId: string;
    tenantId?: string;
  }): Promise<NotificationItem[]> {
    const orClauses: Array<Record<string, string>> = [
      { recipientScope: 'user', recipientId: actor.userId },
    ];
    if (actor.role === 'admin') {
      orClauses.push({ recipientScope: 'admin' });
    }
    if (actor.tenantId) {
      orClauses.push({ recipientScope: 'tenant', recipientId: actor.tenantId });
    }
    return NotificationModel.find({ $or: orClauses }, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean<NotificationItem[]>();
  }

  async findNotificationById(id: string): Promise<NotificationItem | null> {
    return NotificationModel.findOne({ id }, null, { session: currentSession() }).lean<NotificationItem>();
  }

  async findNotificationByDedupeKey(dedupeKey: string): Promise<NotificationItem | null> {
    return NotificationModel.findOne(
      { dedupeKey, acknowledged: false },
      null,
      { session: currentSession() }
    ).lean<NotificationItem>();
  }

  async createNotification(item: NotificationItem): Promise<NotificationItem> {
    const [created] = await NotificationModel.create([item], { session: currentSession() });
    return created.toObject();
  }

  async updateNotification(
    id: string,
    patch: Partial<NotificationItem>
  ): Promise<NotificationItem | null> {
    return NotificationModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<NotificationItem>();
  }

  async listIssues(): Promise<SupportIssue[]> {
    return SupportIssueModel.find({}, null, { session: currentSession() })
      .sort({ createdAt: -1 })
      .lean<SupportIssue[]>();
  }

  async findIssueById(id: string): Promise<SupportIssue | null> {
    return SupportIssueModel.findOne({ id }, null, { session: currentSession() }).lean<SupportIssue>();
  }

  async findIssueByIdempotency(key: string): Promise<SupportIssue | null> {
    return SupportIssueModel.findOne({ idempotencyKey: key }, null, { session: currentSession() }).lean<SupportIssue>();
  }

  async createIssue(issue: SupportIssue): Promise<SupportIssue> {
    const [created] = await SupportIssueModel.create([issue], { session: currentSession() });
    return created.toObject();
  }

  async updateIssue(id: string, patch: Partial<SupportIssue>): Promise<SupportIssue | null> {
    return SupportIssueModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true, session: currentSession() }
    ).lean<SupportIssue>();
  }

  async listAuditLogs(limit = 80): Promise<AuditEvent[]> {
    return AuditEventModel.find({}, null, { session: currentSession() })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean<AuditEvent[]>();
  }

  async createAuditLog(event: AuditEvent): Promise<AuditEvent> {
    const [created] = await AuditEventModel.create([event], { session: currentSession() });
    return created.toObject();
  }

  async enqueueJob(job: OutboxJob): Promise<OutboxJob> {
    const [created] = await OutboxJobModel.create([job], { session: currentSession() });
    return created.toObject();
  }

  async claimNextPendingJob(nowIso: string, leaseUntilIso: string): Promise<OutboxJob | null> {
    return OutboxJobModel.findOneAndUpdate(
      {
        $or: [
          { status: 'pending' },
          { status: 'processing', lockedUntil: { $lt: nowIso } },
        ],
      },
      {
        $set: { status: 'processing', lockedUntil: leaseUntilIso, updatedAt: nowIso },
        $inc: { attempts: 1 },
      },
      { new: true, sort: { createdAt: 1 } }
    ).lean<OutboxJob>();
  }

  async completeJob(id: string, updatedAt: string): Promise<void> {
    await OutboxJobModel.updateOne(
      { id },
      { $set: { status: 'completed', updatedAt }, $unset: { lockedUntil: '' } }
    );
  }

  async failJob(id: string, errorMsg: string, updatedAt: string): Promise<void> {
    const job = await OutboxJobModel.findOne({ id }).lean<OutboxJob>();
    if (!job) return;
    const status = job.attempts >= job.maxAttempts ? 'dead_letter' : 'pending';
    await OutboxJobModel.updateOne(
      { id },
      { $set: { status, lastError: errorMsg, updatedAt }, $unset: { lockedUntil: '' } }
    );
  }
}
