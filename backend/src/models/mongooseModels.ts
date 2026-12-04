import mongoose, { Schema } from 'mongoose';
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

const UserSchema = new Schema<StoredUser>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      required: true,
      enum: ['patient', 'store_owner', 'store_employee', 'pharmacist', 'wholesaler', 'admin'],
    },
    tenantId: { type: String, index: true },
    status: { type: String, required: true, enum: ['active', 'disabled', 'deletion_requested'] },
    preferredPin: String,
    preferredCity: String,
    recentSearches: [
      {
        _id: false,
        query: String,
        pin: String,
        medicineId: String,
        searchedAt: String,
      },
    ],
    favoriteMedicines: [String],
    favoriteStores: [String],
  },
  { versionKey: false }
);
UserSchema.index({ tenantId: 1, role: 1 });

const SessionSchema = new Schema<SessionRecord>(
  {
    jti: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, required: true },
    tenantId: { type: String, index: true },
    createdAt: { type: String, required: true },
    expiresAt: { type: String, required: true },
    revokedAt: String,
  },
  { versionKey: false }
);

const OrganizationSchema = new Schema<Organization>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    type: { type: String, required: true, enum: ['store', 'wholesaler'] },
    licenseNumber: { type: String, required: true },
    ownerName: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pin: { type: String, required: true, index: true },
    hours: { type: String, required: true },
    distanceKm: Number,
    status: { type: String, required: true, enum: ['pending', 'approved', 'suspended', 'rejected'] },
    statusReason: String,
    lastVerifiedAt: { type: String, required: true },
    lowStockThresholdDefault: { type: Number, required: true, min: 0 },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);
OrganizationSchema.index({ type: 1, status: 1, pin: 1 });

const MedicineSchema = new Schema<CanonicalMedicine>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    genericName: { type: String, required: true },
    brandExample: String,
    strength: { type: String, required: true },
    dosageForm: { type: String, required: true },
    packSize: { type: String, required: true },
    unitsPerPack: { type: Number, required: true, min: 1 },
    unitLabel: { type: String, required: true },
    classification: { type: String, required: true, enum: ['otc', 'rx_required', 'strict_rx', 'unknown'] },
    status: { type: String, required: true, enum: ['active', 'draft', 'retired'] },
    mergedIntoId: String,
  },
  { versionKey: false }
);
MedicineSchema.index({ status: 1, genericName: 1, strength: 1 });

const BatchSchema = new Schema<Batch>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    medicineId: { type: String, required: true, index: true },
    lotNumber: { type: String, required: true },
    expiryDate: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
    quarantinedQuantity: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    status: { type: String, required: true, enum: ['sellable', 'quarantined', 'depleted', 'disposed'] },
    threshold: { type: Number, required: true, min: 0 },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);
BatchSchema.index({ tenantId: 1, medicineId: 1, lotNumber: 1 }, { unique: true });
BatchSchema.index({ tenantId: 1, status: 1, expiryDate: 1 });

const StockMovementSchema = new Schema<StockMovement>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    batchId: { type: String, required: true },
    medicineId: { type: String, required: true },
    medicineLabel: { type: String, required: true },
    lotNumber: { type: String, required: true },
    expiryDate: { type: String, required: true },
    type: { type: String, required: true, enum: ['sale', 'receipt', 'adjustment', 'quarantine', 'return', 'disposal'] },
    delta: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    reason: { type: String, required: true },
    referenceId: { type: String, required: true },
    timestamp: { type: String, required: true },
    idempotencyKey: String,
  },
  { versionKey: false }
);
StockMovementSchema.index({ tenantId: 1, timestamp: -1 });

const SaleInvoiceSchema = new Schema<SaleInvoice>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    storeName: { type: String, required: true },
    storeAddress: { type: String, required: true },
    storeLicense: { type: String, required: true },
    cashierName: { type: String, required: true },
    pharmacistVerifiedBy: String,
    offlineRxConfirmed: { type: Boolean, required: true },
    lines: [
      {
        _id: false,
        medicineId: String,
        medicineName: String,
        packSize: String,
        batchId: String,
        lotNumber: String,
        quantity: Number,
        unitPrice: Number,
        lineTotal: Number,
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0 },
    tax: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    paymentMode: { type: String, required: true, enum: ['cash', 'upi'] },
    paymentStatus: { type: String, required: true, enum: ['confirmed', 'pending', 'failed', 'reversed'] },
    paymentReference: String,
    status: { type: String, required: true, enum: ['finalized', 'draft', 'reversed'] },
    reversalReason: String,
    idempotencyKey: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);
SaleInvoiceSchema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true });
SaleInvoiceSchema.index({ tenantId: 1, createdAt: -1 });

const SupplierOfferSchema = new Schema<SupplierOffer>(
  {
    id: { type: String, required: true, unique: true },
    wholesalerId: { type: String, required: true, index: true },
    wholesalerName: { type: String, required: true },
    wholesalerCity: { type: String, required: true },
    medicineId: { type: String, required: true, index: true },
    medicineName: { type: String, required: true },
    packSize: { type: String, required: true },
    bulkPrice: { type: Number, required: true, min: 0 },
    availableQty: { type: Number, required: true, min: 0 },
    reservedQty: { type: Number, required: true, min: 0 },
    minOrderQty: { type: Number, required: true, min: 1 },
    leadTimeDays: { type: Number, required: true, min: 1 },
    status: { type: String, required: true, enum: ['active', 'inactive'] },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);
SupplierOfferSchema.index({ wholesalerId: 1, status: 1 });

const PurchaseOrderSchema = new Schema<PurchaseOrder>(
  {
    id: { type: String, required: true, unique: true },
    buyerTenantId: { type: String, required: true, index: true },
    buyerName: { type: String, required: true },
    supplierTenantId: { type: String, required: true, index: true },
    supplierName: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['draft', 'submitted', 'revised', 'accepted', 'rejected', 'dispatched', 'partially_received', 'received', 'discrepancy', 'cancelled'],
    },
    termsVersion: { type: Number, required: true },
    lines: [
      {
        _id: false,
        offerId: String,
        medicineId: String,
        medicineName: String,
        packSize: String,
        requestedQty: Number,
        agreedQty: Number,
        unitPrice: Number,
        receivedAcceptedQty: Number,
        receivedDisputedQty: Number,
      },
    ],
    totalAmount: { type: Number, required: true, min: 0 },
    settlementReference: String,
    dispatchNote: String,
    history: [
      {
        _id: false,
        status: String,
        actor: String,
        note: String,
        timestamp: String,
      },
    ],
    idempotencyKey: { type: String, required: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);
PurchaseOrderSchema.index({ buyerTenantId: 1, idempotencyKey: 1 }, { unique: true });
PurchaseOrderSchema.index({ supplierTenantId: 1, status: 1 });

const GoodsReceiptSchema = new Schema<GoodsReceipt>(
  {
    id: { type: String, required: true, unique: true },
    poId: { type: String, required: true, index: true },
    buyerTenantId: { type: String, required: true, index: true },
    supplierTenantId: { type: String, required: true },
    lines: [
      {
        _id: false,
        medicineId: String,
        medicineName: String,
        lotNumber: String,
        expiryDate: String,
        acceptedQty: Number,
        disputedQty: Number,
        costPrice: Number,
        sellingPrice: Number,
      },
    ],
    note: { type: String, default: '' },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);
GoodsReceiptSchema.index({ buyerTenantId: 1, idempotencyKey: 1 }, { unique: true });

const NotificationSchema = new Schema<NotificationItem>(
  {
    id: { type: String, required: true, unique: true },
    recipientScope: { type: String, required: true, enum: ['tenant', 'user', 'admin'] },
    recipientId: { type: String, required: true, index: true },
    category: { type: String, required: true, enum: ['low_stock', 'expiry', 'po', 'account'] },
    title: { type: String, required: true },
    message: { type: String, required: true },
    read: { type: Boolean, default: false },
    acknowledged: { type: Boolean, default: false },
    dedupeKey: String,
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);
NotificationSchema.index({ recipientScope: 1, recipientId: 1, createdAt: -1 });

const SupportIssueSchema = new Schema<SupportIssue>(
  {
    id: { type: String, required: true, unique: true },
    category: { type: String, required: true },
    reference: { type: String, required: true },
    description: { type: String, required: true },
    reporterEmail: String,
    status: { type: String, required: true, enum: ['open', 'investigating', 'resolved'] },
    resolutionReason: String,
    assignedTo: String,
    idempotencyKey: { type: String, required: true, unique: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const AuditEventSchema = new Schema<AuditEvent>(
  {
    id: { type: String, required: true, unique: true },
    timestamp: { type: String, required: true, index: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    tenantId: { type: String, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, required: true },
    action: { type: String, required: true },
    outcome: { type: String, required: true, enum: ['success', 'denied'] },
    reason: String,
    correlationId: { type: String, required: true },
  },
  { versionKey: false }
);

const DailySalesSchema = new Schema<DailySalesPoint>(
  {
    date: { type: String, required: true },
    medicineId: { type: String, required: true },
    tenantId: { type: String, required: true },
    units: { type: Number, required: true, min: 0 },
    revenue: { type: Number, required: true, min: 0 },
  },
  { versionKey: false }
);
DailySalesSchema.index({ tenantId: 1, medicineId: 1, date: 1 }, { unique: true });

const RecoveryTokenSchema = new Schema<RecoveryToken>(
  {
    token: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    email: { type: String, required: true },
    expiresAt: { type: String, required: true },
    used: { type: Boolean, default: false },
  },
  { versionKey: false }
);

const OutboxJobSchema = new Schema<OutboxJob>(
  {
    id: { type: String, required: true, unique: true },
    type: { type: String, required: true, enum: ['alert_sweep', 'forecast_refresh'] },
    status: { type: String, required: true, enum: ['pending', 'processing', 'completed', 'dead_letter'] },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    payload: Schema.Types.Mixed,
    lastError: String,
    lockedUntil: String,
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

export const UserModel = mongoose.models.User || mongoose.model<StoredUser>('User', UserSchema);
export const SessionModel = mongoose.models.Session || mongoose.model<SessionRecord>('Session', SessionSchema);
export const OrganizationModel =
  mongoose.models.Organization || mongoose.model<Organization>('Organization', OrganizationSchema);
export const MedicineModel =
  mongoose.models.CanonicalMedicine || mongoose.model<CanonicalMedicine>('CanonicalMedicine', MedicineSchema);
export const BatchModel = mongoose.models.Batch || mongoose.model<Batch>('Batch', BatchSchema);
export const StockMovementModel =
  mongoose.models.StockMovement || mongoose.model<StockMovement>('StockMovement', StockMovementSchema);
export const SaleInvoiceModel =
  mongoose.models.SaleInvoice || mongoose.model<SaleInvoice>('SaleInvoice', SaleInvoiceSchema);
export const SupplierOfferModel =
  mongoose.models.SupplierOffer || mongoose.model<SupplierOffer>('SupplierOffer', SupplierOfferSchema);
export const PurchaseOrderModel =
  mongoose.models.PurchaseOrder || mongoose.model<PurchaseOrder>('PurchaseOrder', PurchaseOrderSchema);
export const GoodsReceiptModel =
  mongoose.models.GoodsReceipt || mongoose.model<GoodsReceipt>('GoodsReceipt', GoodsReceiptSchema);
export const NotificationModel =
  mongoose.models.NotificationItem || mongoose.model<NotificationItem>('NotificationItem', NotificationSchema);
export const SupportIssueModel =
  mongoose.models.SupportIssue || mongoose.model<SupportIssue>('SupportIssue', SupportIssueSchema);
export const AuditEventModel =
  mongoose.models.AuditEvent || mongoose.model<AuditEvent>('AuditEvent', AuditEventSchema);
export const DailySalesModel =
  mongoose.models.DailySalesPoint || mongoose.model<DailySalesPoint>('DailySalesPoint', DailySalesSchema);
export const RecoveryTokenModel =
  mongoose.models.RecoveryToken || mongoose.model<RecoveryToken>('RecoveryToken', RecoveryTokenSchema);
export const OutboxJobModel =
  mongoose.models.OutboxJob || mongoose.model<OutboxJob>('OutboxJob', OutboxJobSchema);
