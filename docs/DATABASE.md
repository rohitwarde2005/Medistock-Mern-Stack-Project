# Database Schema — Medistock

Target engine: MongoDB via Mongoose (shared collections with mandatory `tenantId` scoping), with dual-driver JSON fallback (`data/medistock-db.json`).

## Collections & Entities

1. **User (`users`)**
   - `id` (unique string), `name`, `email` (unique lowercase), `passwordHash`, `role` (`patient|store_owner|store_employee|pharmacist|wholesaler|admin`), `tenantId` (indexed, optional for patient/admin), `status` (`active|disabled|deletion_requested`), `preferredPin`, `preferredCity`, `recentSearches[]`, `favoriteMedicines[]`, `favoriteStores[]`.
   - Indexes: `{ email: 1 }` unique, `{ tenantId: 1, role: 1 }`.
2. **Session (`sessions`)**
   - `jti` (unique string), `userId` (indexed), `tenantId`, `role`, `createdAt`, `expiresAt` (TTL index), `revokedAt`.
3. **Organization (`organizations`)**
   - `id` (unique), `name`, `type` (`store|wholesaler`), `licenseNumber`, `ownerName`, `email`, `phone`, `address`, `city`, `state`, `pin` (indexed), `hours`, `distanceKm`, `status` (`pending|approved|suspended|rejected`), `statusReason`, `lastVerifiedAt`, `lowStockThresholdDefault`, `createdAt`.
   - Indexes: `{ type: 1, status: 1, pin: 1 }`.
4. **CanonicalMedicine (`medicines`)**
   - `id` (unique), `name`, `genericName`, `brandExample`, `strength`, `dosageForm`, `packSize`, `unitsPerPack`, `unitLabel`, `classification` (`otc|rx_required|strict_rx|unknown`), `status` (`active|draft|retired`), `mergedIntoId`.
   - Indexes: `{ status: 1, genericName: 1, strength: 1 }`, text index on `(name, genericName, strength, dosageForm)`.
5. **Batch (`batches`)**
   - `id` (unique), `tenantId` (indexed), `medicineId` (indexed), `lotNumber`, `expiryDate` (YYYY-MM-DD), `quantity` (`>=0`), `quarantinedQuantity` (`>=0`), `costPrice` (`>=0`), `sellingPrice` (`>=0`), `status` (`sellable|quarantined|depleted|disposed`), `threshold`, `updatedAt`.
   - Indexes: `{ tenantId: 1, medicineId: 1, lotNumber: 1 }` unique; `{ tenantId: 1, status: 1, expiryDate: 1 }` (FEFO & expiry queries).
6. **StockMovement (`stockMovements`)** — Append-only ledger
   - `id` (unique), `tenantId` (indexed), `batchId`, `medicineId`, `medicineLabel`, `lotNumber`, `expiryDate`, `type` (`sale|receipt|adjustment|quarantine|return|disposal`), `delta`, `balanceAfter`, `actorName`, `actorRole`, `reason`, `referenceId`, `timestamp`, `idempotencyKey`.
   - Indexes: `{ tenantId: 1, timestamp: -1 }`.
7. **SaleInvoice (`saleInvoices`)**
   - `id` (unique), `tenantId` (indexed), `storeName`, `storeAddress`, `storeLicense`, `cashierName`, `pharmacistVerifiedBy`, `offlineRxConfirmed`, `lines[]`, `subtotal`, `discount`, `tax`, `total`, `paymentMode` (`cash|upi`), `paymentStatus` (`confirmed|pending|failed|reversed`), `paymentReference`, `status` (`finalized|draft|reversed`), `reversalReason`, `idempotencyKey`, `createdAt`.
   - Indexes: `{ tenantId: 1, idempotencyKey: 1 }` unique; `{ tenantId: 1, createdAt: -1 }`.
8. **SupplierOffer (`supplierOffers`)**
   - `id` (unique), `wholesalerId` (indexed), `wholesalerName`, `wholesalerCity`, `medicineId`, `medicineName`, `packSize`, `bulkPrice`, `availableQty`, `reservedQty`, `minOrderQty`, `leadTimeDays`, `status` (`active|inactive`), `updatedAt`.
   - Indexes: `{ wholesalerId: 1, status: 1 }`, `{ medicineId: 1, status: 1 }`.
9. **PurchaseOrder (`purchaseOrders`)** — Participant-scoped
   - `id` (unique), `buyerTenantId` (indexed), `buyerName`, `supplierTenantId` (indexed), `supplierName`, `status` (`draft|submitted|revised|accepted|rejected|dispatched|partially_received|received|discrepancy|cancelled`), `termsVersion`, `lines[]`, `totalAmount`, `settlementReference`, `dispatchNote`, `history[]`, `idempotencyKey`, `createdAt`, `updatedAt`.
   - Indexes: `{ buyerTenantId: 1, idempotencyKey: 1 }` unique; `{ supplierTenantId: 1, status: 1 }`.
10. **GoodsReceipt (`goodsReceipts`)**
    - `id` (unique), `poId`, `buyerTenantId` (indexed), `supplierTenantId`, `lines[]`, `note`, `idempotencyKey`, `createdAt`.
    - Indexes: `{ buyerTenantId: 1, idempotencyKey: 1 }` unique.
11. **DailySalesPoint (`dailySales`)**
    - `date` (YYYY-MM-DD), `medicineId`, `tenantId`, `units`, `revenue`.
    - Indexes: `{ tenantId: 1, medicineId: 1, date: 1 }` unique.
12. **NotificationItem (`notifications`)**
    - `id`, `recipientScope` (`tenant|user|admin`), `recipientId`, `category` (`low_stock|expiry|po|account`), `title`, `message`, `read`, `acknowledged`, `dedupeKey`, `createdAt`.
13. **SupportIssue (`issues`)**, **AuditEvent (`auditLogs`)**, **RecoveryToken (`recoveryTokens`)**, **OutboxJob (`outboxJobs`)**.

## Deletion & Audit Policy

- Financial/inventory records (`SaleInvoice`, `StockMovement`, `PurchaseOrder`, `GoodsReceipt`, `AuditEvent`) are never hard-deleted.
- Patient deletion requests set `status: 'deletion_requested'`, clear private preferences/favorites upon approval/processing, and retain anonymized/required operational audit logs.
