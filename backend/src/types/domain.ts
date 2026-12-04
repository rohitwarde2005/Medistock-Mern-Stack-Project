export type UserRole =
  | 'patient'
  | 'store_owner'
  | 'store_employee'
  | 'pharmacist'
  | 'wholesaler'
  | 'admin';

export type AccountStatus = 'active' | 'disabled' | 'deletion_requested';

export type OrganizationStatus = 'pending' | 'approved' | 'suspended' | 'rejected';

export type MedicineClassification = 'otc' | 'rx_required' | 'strict_rx' | 'unknown';

export type BatchStatus = 'sellable' | 'quarantined' | 'depleted' | 'disposed';

export type MovementType =
  | 'sale'
  | 'receipt'
  | 'adjustment'
  | 'quarantine'
  | 'return'
  | 'disposal';

export type PoStatus =
  | 'draft'
  | 'submitted'
  | 'revised'
  | 'accepted'
  | 'rejected'
  | 'dispatched'
  | 'partially_received'
  | 'received'
  | 'discrepancy'
  | 'cancelled';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  tenantId?: string;
  status: AccountStatus;
  preferredPin?: string;
  preferredCity?: string;
  recentSearches?: Array<{ query: string; pin: string; medicineId: string; searchedAt: string }>;
  favoriteMedicines?: string[];
  favoriteStores?: string[];
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  tenantId?: string;
  tenantName?: string;
  tenantPin?: string;
  status: AccountStatus;
  preferredPin?: string;
  preferredCity?: string;
  recentSearches?: Array<{ query: string; pin: string; medicineId: string; searchedAt: string }>;
  favoriteMedicines?: string[];
  favoriteStores?: string[];
}

export interface SessionRecord {
  jti: string;
  userId: string;
  role: UserRole;
  tenantId?: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface Organization {
  id: string;
  name: string;
  type: 'store' | 'wholesaler';
  licenseNumber: string;
  ownerName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  hours: string;
  distanceKm?: number;
  status: OrganizationStatus;
  statusReason?: string;
  lastVerifiedAt: string;
  lowStockThresholdDefault: number;
  createdAt: string;
}

export interface CanonicalMedicine {
  id: string;
  name: string;
  genericName: string;
  brandExample?: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  unitsPerPack: number;
  unitLabel: string;
  classification: MedicineClassification;
  status: 'active' | 'draft' | 'retired';
  mergedIntoId?: string;
}

export interface Batch {
  id: string;
  tenantId: string;
  medicineId: string;
  lotNumber: string;
  expiryDate: string;
  quantity: number;
  quarantinedQuantity: number;
  costPrice: number;
  sellingPrice: number;
  status: BatchStatus;
  threshold: number;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  tenantId: string;
  batchId: string;
  medicineId: string;
  medicineLabel: string;
  lotNumber: string;
  expiryDate: string;
  type: MovementType;
  delta: number;
  balanceAfter: number;
  actorName: string;
  actorRole: string;
  reason: string;
  referenceId: string;
  timestamp: string;
  idempotencyKey?: string;
}

export interface SaleLine {
  medicineId: string;
  medicineName: string;
  packSize: string;
  batchId: string;
  lotNumber: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SaleInvoice {
  id: string;
  tenantId: string;
  storeName: string;
  storeAddress: string;
  storeLicense: string;
  cashierName: string;
  pharmacistVerifiedBy?: string;
  offlineRxConfirmed: boolean;
  lines: SaleLine[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMode: 'cash' | 'upi';
  paymentStatus: 'confirmed' | 'pending' | 'failed' | 'reversed';
  paymentReference?: string;
  status: 'finalized' | 'draft' | 'reversed';
  reversalReason?: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface SupplierOffer {
  id: string;
  wholesalerId: string;
  wholesalerName: string;
  wholesalerCity: string;
  medicineId: string;
  medicineName: string;
  packSize: string;
  bulkPrice: number;
  availableQty: number;
  reservedQty: number;
  minOrderQty: number;
  leadTimeDays: number;
  status: 'active' | 'inactive';
  updatedAt: string;
}

export interface PurchaseOrderLine {
  offerId: string;
  medicineId: string;
  medicineName: string;
  packSize: string;
  requestedQty: number;
  agreedQty: number;
  unitPrice: number;
  receivedAcceptedQty: number;
  receivedDisputedQty: number;
}

export interface PurchaseOrderHistoryEntry {
  status: PoStatus;
  actor: string;
  note: string;
  timestamp: string;
}

export interface PurchaseOrder {
  id: string;
  buyerTenantId: string;
  buyerName: string;
  supplierTenantId: string;
  supplierName: string;
  status: PoStatus;
  termsVersion: number;
  lines: PurchaseOrderLine[];
  totalAmount: number;
  settlementReference?: string;
  dispatchNote?: string;
  history: PurchaseOrderHistoryEntry[];
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoodsReceipt {
  id: string;
  poId: string;
  buyerTenantId: string;
  supplierTenantId: string;
  lines: Array<{
    medicineId: string;
    medicineName: string;
    lotNumber: string;
    expiryDate: string;
    acceptedQty: number;
    disputedQty: number;
    costPrice: number;
    sellingPrice: number;
  }>;
  note: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientScope: 'tenant' | 'user' | 'admin';
  recipientId: string;
  category: 'low_stock' | 'expiry' | 'po' | 'account';
  title: string;
  message: string;
  read: boolean;
  acknowledged: boolean;
  dedupeKey?: string;
  createdAt: string;
}

export interface SupportIssue {
  id: string;
  category: string;
  reference: string;
  description: string;
  reporterEmail?: string;
  status: 'open' | 'investigating' | 'resolved';
  resolutionReason?: string;
  assignedTo?: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  tenantId?: string;
  resourceType: string;
  resourceId: string;
  action: string;
  outcome: 'success' | 'denied';
  reason?: string;
  correlationId: string;
}

export interface PublicListing {
  listingId: string;
  storeId: string;
  storeName: string;
  storeAddress: string;
  storeCity: string;
  storeState: string;
  storePin: string;
  storeHours: string;
  storePhone: string;
  storeLicense: string;
  distanceKm: number;
  medicineId: string;
  medicineName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  unitsPerPack: number;
  unitLabel: string;
  classification: MedicineClassification;
  price: number;
  unitPrice: number | null;
  availableQuantity: number;
  lastVerifiedAt: string;
  hoursSinceVerified: number;
  isStale: boolean;
  isOpenNow: boolean;
}

export interface ForecastItem {
  medicineId: string;
  medicineName: string;
  packSize: string;
  observedDays: number;
  eligible: boolean;
  next7DayUnits: number | null;
  dailyAverage: number | null;
  method: string;
  maeBaseline: number | null;
  maeModel: number | null;
  lastRunAt: string;
  sellableStock: number;
  confirmedInbound: number;
  safetyStock: number;
  leadTimeDays: number;
  expectedLeadTimeDemand: number | null;
  suggestedReorderQty: number | null;
}

export interface DailySalesPoint {
  date: string;
  medicineId: string;
  tenantId: string;
  units: number;
  revenue: number;
}

export interface RecoveryToken {
  token: string;
  userId: string;
  email: string;
  expiresAt: string;
  used: boolean;
}

export interface OutboxJob {
  id: string;
  type: 'alert_sweep' | 'forecast_refresh';
  status: 'pending' | 'processing' | 'completed' | 'dead_letter';
  attempts: number;
  maxAttempts: number;
  payload?: Record<string, unknown>;
  lastError?: string;
  lockedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MedistockDatabase {
  users: StoredUser[];
  sessions: SessionRecord[];
  organizations: Organization[];
  medicines: CanonicalMedicine[];
  batches: Batch[];
  movements: StockMovement[];
  sales: SaleInvoice[];
  offers: SupplierOffer[];
  purchaseOrders: PurchaseOrder[];
  receipts: GoodsReceipt[];
  notifications: NotificationItem[];
  issues: SupportIssue[];
  auditLogs: AuditEvent[];
  dailySales: DailySalesPoint[];
  recoveryTokens: RecoveryToken[];
  outboxJobs: OutboxJob[];
}
