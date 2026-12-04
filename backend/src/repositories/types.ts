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

export type StorageDriver = 'mongodb' | 'json';

export interface IRepository {
  readonly driver: StorageDriver;

  init(): Promise<void>;
  close(): Promise<void>;
  healthCheck(): Promise<boolean>;
  withTransaction<T>(work: () => Promise<T>): Promise<T>;

  // Users & Sessions
  findUserById(id: string): Promise<StoredUser | null>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  listUsersByTenant(tenantId: string): Promise<StoredUser[]>;
  createUser(user: StoredUser): Promise<StoredUser>;
  updateUser(id: string, patch: Partial<StoredUser>): Promise<StoredUser | null>;

  createSession(session: SessionRecord): Promise<SessionRecord>;
  findActiveSession(jti: string): Promise<SessionRecord | null>;
  revokeSession(jti: string): Promise<void>;
  revokeSessionsByUserId(userId: string): Promise<void>;
  revokeSessionsByTenantId(tenantId: string): Promise<void>;

  // Recovery Tokens
  createRecoveryToken(record: RecoveryToken): Promise<RecoveryToken>;
  findRecoveryToken(token: string): Promise<RecoveryToken | null>;
  markRecoveryTokenUsed(token: string): Promise<void>;

  // Organizations
  listOrganizations(filter?: { type?: 'store' | 'wholesaler'; status?: string }): Promise<Organization[]>;
  findOrganizationById(id: string): Promise<Organization | null>;
  createOrganization(org: Organization): Promise<Organization>;
  updateOrganization(id: string, patch: Partial<Organization>): Promise<Organization | null>;

  // Canonical Medicines
  listMedicines(filter?: { status?: string }): Promise<CanonicalMedicine[]>;
  findMedicineById(id: string): Promise<CanonicalMedicine | null>;
  createMedicine(med: CanonicalMedicine): Promise<CanonicalMedicine>;
  updateMedicine(id: string, patch: Partial<CanonicalMedicine>): Promise<CanonicalMedicine | null>;

  // Batches (Mandatory tenantId scope for reads/updates)
  listAllSellableBatches(todayIso: string): Promise<Batch[]>;
  listBatchesByTenant(tenantId: string): Promise<Batch[]>;
  findBatchByTenantAndId(tenantId: string, batchId: string): Promise<Batch | null>;
  findBatchByTenantMedLot(tenantId: string, medicineId: string, lotNumber: string): Promise<Batch | null>;
  createBatch(batch: Batch): Promise<Batch>;
  updateBatchByTenant(tenantId: string, batchId: string, patch: Partial<Batch>): Promise<Batch | null>;
  atomicDeductBatch(
    tenantId: string,
    batchId: string,
    qty: number,
    updatedAt: string
  ): Promise<Batch | null>;

  // Stock Movements (Append-only, tenant-scoped)
  listMovementsByTenant(tenantId: string): Promise<StockMovement[]>;
  createMovement(movement: StockMovement): Promise<StockMovement>;

  // Sales Invoices (Tenant-scoped)
  listSalesByTenant(tenantId: string): Promise<SaleInvoice[]>;
  findSaleByTenantAndId(tenantId: string, invoiceId: string): Promise<SaleInvoice | null>;
  findSaleByIdempotency(tenantId: string, key: string): Promise<SaleInvoice | null>;
  createSale(invoice: SaleInvoice): Promise<SaleInvoice>;
  updateSaleByTenant(tenantId: string, invoiceId: string, patch: Partial<SaleInvoice>): Promise<SaleInvoice | null>;

  // Supplier Offers (Wholesaler-scoped for mutations)
  listOffers(filter?: { wholesalerId?: string; status?: string; medicineId?: string }): Promise<SupplierOffer[]>;
  findOfferById(offerId: string): Promise<SupplierOffer | null>;
  findOfferByWholesalerAndId(wholesalerId: string, offerId: string): Promise<SupplierOffer | null>;
  createOffer(offer: SupplierOffer): Promise<SupplierOffer>;
  updateOfferByWholesaler(
    wholesalerId: string,
    offerId: string,
    patch: Partial<SupplierOffer>
  ): Promise<SupplierOffer | null>;
  atomicReserveOffer(offerId: string, wholesalerId: string, qty: number, updatedAt: string): Promise<SupplierOffer | null>;
  atomicReleaseOfferReservation(
    offerId: string,
    wholesalerId: string,
    qty: number,
    restoreAvailable: boolean,
    updatedAt: string
  ): Promise<void>;

  // Purchase Orders & Goods Receipts (Participant-scoped)
  listPurchaseOrdersByBuyer(buyerTenantId: string): Promise<PurchaseOrder[]>;
  listPurchaseOrdersBySupplier(supplierTenantId: string): Promise<PurchaseOrder[]>;
  findPurchaseOrderByBuyerAndId(buyerTenantId: string, poId: string): Promise<PurchaseOrder | null>;
  findPurchaseOrderBySupplierAndId(supplierTenantId: string, poId: string): Promise<PurchaseOrder | null>;
  findPurchaseOrderByIdempotency(buyerTenantId: string, key: string): Promise<PurchaseOrder | null>;
  createPurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder>;
  savePurchaseOrder(order: PurchaseOrder): Promise<PurchaseOrder>;

  findReceiptByIdempotency(buyerTenantId: string, key: string): Promise<GoodsReceipt | null>;
  createReceipt(receipt: GoodsReceipt): Promise<GoodsReceipt>;

  // Daily Sales (Tenant-scoped)
  listDailySalesByTenant(tenantId: string): Promise<DailySalesPoint[]>;
  incrementDailySale(tenantId: string, medicineId: string, date: string, units: number, revenue: number): Promise<void>;

  // Notifications
  listNotificationsForActor(actor: { role: string; userId: string; tenantId?: string }): Promise<NotificationItem[]>;
  findNotificationById(id: string): Promise<NotificationItem | null>;
  findNotificationByDedupeKey(dedupeKey: string): Promise<NotificationItem | null>;
  createNotification(item: NotificationItem): Promise<NotificationItem>;
  updateNotification(id: string, patch: Partial<NotificationItem>): Promise<NotificationItem | null>;

  // Issues & Audit Logs
  listIssues(): Promise<SupportIssue[]>;
  findIssueById(id: string): Promise<SupportIssue | null>;
  findIssueByIdempotency(key: string): Promise<SupportIssue | null>;
  createIssue(issue: SupportIssue): Promise<SupportIssue>;
  updateIssue(id: string, patch: Partial<SupportIssue>): Promise<SupportIssue | null>;

  listAuditLogs(limit?: number): Promise<AuditEvent[]>;
  createAuditLog(event: AuditEvent): Promise<AuditEvent>;

  // Outbox Jobs
  enqueueJob(job: OutboxJob): Promise<OutboxJob>;
  claimNextPendingJob(nowIso: string, leaseUntilIso: string): Promise<OutboxJob | null>;
  completeJob(id: string, updatedAt: string): Promise<void>;
  failJob(id: string, errorMsg: string, updatedAt: string): Promise<void>;
}
