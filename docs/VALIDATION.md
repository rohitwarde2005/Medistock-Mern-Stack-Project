# Validation Rules — Medistock

All untrusted payloads (`body`, `query`, `params`) are validated at route ingress using Zod schemas (`src/validators/`) before reaching controllers/services.

- **Common Identifiers & Formats:**
  - `email`: valid trimmed lowercase email format.
  - `password`: minimum 8 characters (max 128).
  - `pin`: strict 6-digit Indian PIN (`/^\d{6}$/`).
  - `expiryDate`: `YYYY-MM-DD` or `YYYY-MM` (normalized to `YYYY-MM-28`), must be strictly `> today` for sellable batches and receipts.
- **Batches:**
  - `quantity`, `costPrice`, `sellingPrice`, `threshold` must be finite numbers `>= 0`.
  - `lotNumber` trimmed uppercase, non-empty.
  - Adjustment requires non-empty `reason`; `reconcile` requires `countedQuantity >= 0`; `quarantine` requires `0 < quantity <= batch.quantity`.
- **Counter Sales:**
  - `items`: non-empty array; each item requires `medicineId` and integer/positive `quantity > 0`.
  - `discount`: number `>= 0` (clamped at `<= subtotal`).
  - `paymentMode`: `'cash' | 'upi'`; `paymentStatus`: `'confirmed' | 'pending' | 'failed'`.
  - Business validation: offline Rx check mandatory for non-OTC medicines.
- **Procurement & Offers:**
  - `SupplierOffer`: `bulkPrice > 0`, `availableQty >= 0`, `minOrderQty > 0`, `leadTimeDays >= 1`.
  - `PurchaseOrder`: approved `supplierTenantId`, non-empty `lines`, `quantity >= offer.minOrderQty`.
  - `GoodsReceipt`: `acceptedQty >= 0`, `disputedQty >= 0`, `acceptedQty + disputedQty > 0`, sum `<= remainingAgreedQty`, non-expired `expiryDate`.
- **Admin & Support:**
  - Organization decision: `'approved' | 'rejected' | 'suspended'` + non-empty `reason`.
  - Issue report: non-empty `category` and `description`. Issue resolution: `'investigating' | 'resolved'` + non-empty `resolutionReason`.
