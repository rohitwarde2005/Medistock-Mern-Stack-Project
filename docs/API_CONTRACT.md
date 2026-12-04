# API Contract — Medistock

Primary mount: `/api/*` (required by existing React SPA). Versioned alias: `/api/v1/*`.

## Health & Public Discovery

- `GET /api/health` | Public | Returns `{ ok, service, storageDriver, timestamp }`.
- `GET /api/public/medicines` | Public | Returns `{ medicines }` (`status: 'active'`).
- `GET /api/public/search?q&location&medicineId&form&freshOnly&openOnly&sort` | Public (optional patient auth updates `recentSearches`) | Requires `q` or `medicineId`. Returns `{ listings, suggestions, count }`. `400` on blank query.
- `GET /api/public/medicines/:id` | Public | Returns `{ medicine, identicalOffers, otherPacks }`. `404` if missing/inactive.
- `GET /api/public/stores/:id` | Public | Returns `{ store, offerings }`. `404` if not approved store.
- `POST /api/public/issues` | Public | Body `{ category, reference?, description, reporterEmail?, idempotencyKey? }`. Returns `201 { issue }` or `200 { issue, deduplicated: true }`.

## Authentication & Onboarding

- `POST /api/auth/login` | Public | Body `{ email, password }`. Returns `200 { token, user }` + `medistock_sid` cookie. `401` invalid credentials, `403` pending/suspended/disabled, `429` throttled.
- `POST /api/auth/logout` | Public/Auth | Revokes active session & clears cookie. Returns `200 { ok: true }`.
- `GET /api/auth/me` | Optional Auth | Returns `200 { user: PublicUser | null }`.
- `POST /api/auth/register` | Public | Body `{ name, email, password, preferredPin? }`. Returns `201 { token, user }`. `409` duplicate email.
- `POST /api/auth/partner-apply` | Public | Body `{ type, businessName, licenseNumber, ownerName, email, phone?, address, city?, state?, pin, password? }`. Returns `201 { organization, message }`. `409` duplicate email.
- `POST /api/auth/recovery-request` | Public | Body `{ email }`. Returns `200 { message, demoResetCode? }` (reset code omitted in production).
- `POST /api/auth/recovery-reset` | Public | Body `{ token, newPassword }`. Returns `200 { message }`. `400` invalid/expired/used token.

## Patient Portal (`role: patient`)

- `GET /api/patient/dashboard` | Auth `patient` | Returns `{ recent, favoriteMedicines, favoriteStores }`.
- `PUT /api/patient/preferences` | Auth `patient` | Body `{ name?, preferredPin?, preferredCity? }`. Returns `{ user }`.
- `POST /api/patient/favorites/toggle` | Auth `patient` | Body `{ kind: 'medicine'|'store', id }`. Returns `{ user }`.
- `POST /api/patient/deletion-request` | Auth `patient` | Marks `deletion_requested`, revokes sessions, logs audit. Returns `{ message }`.

## Store Operations (`role: store_owner | store_employee | pharmacist`, tenant-scoped)

- `GET /api/store/dashboard` | Store roles | Returns `{ organization, metrics, expiringBatches, lowStockAlerts, incomingOrders }`.
- `GET /api/store/inventory` | Store roles | Returns `{ batches, medicines }` (FEFO sorted).
- `POST /api/store/batches` | `store_owner` | Body `{ medicineId, lotNumber, expiryDate, quantity, costPrice, sellingPrice, threshold? }`. `201 { batch }`. Rejects expired (`400`) or duplicate lot (`409`).
- `PATCH /api/store/batches/:id` | `store_owner` | Body `{ sellingPrice?, costPrice?, threshold?, expiryDate? }`. Returns `{ batch }`.
- `POST /api/store/batches/:id/adjust` | `store_owner` | Body `{ action: 'reconcile'|'quarantine'|'dispose', quantity?, countedQuantity?, reason }`. Returns `{ batch }`.
- `GET /api/store/movements` | Store roles | Returns `{ movements }`.
- `GET /api/store/movements/export.csv?type&q` | Store roles | Returns `text/csv` scoped to tenant.
- `GET /api/store/sales?from&to&status&q` | Store roles | Returns `{ sales }` filtered by optional date range (`YYYY-MM-DD`), status, or search term.
- `GET /api/store/sales/export.csv?from&to&status&q` | Store roles | Returns `text/csv` scoped to tenant matching active filters.
- `POST /api/store/sales` | Store roles | Body `{ items: [{ medicineId, quantity }], discount?, paymentMode, paymentStatus?, paymentReference?, offlineRxConfirmed?, pharmacistVerifiedBy?, idempotencyKey? }`. Returns `201 { invoice }` (finalized), `202 { invoice, message }` (unpaid draft), or `200 { invoice, deduplicated: true }`.
- `POST /api/store/sales/:id/reverse` | `store_owner` | Body `{ reason }`. Quarantines returned units. Returns `200 { invoice }`. `409` if already reversed.
- `GET /api/store/analytics` | Store roles | Returns `{ summary, dailySeries, forecasts }`.
- `GET /api/store/procurement/suppliers` | Store roles | Returns `{ suppliers, offers }` (approved wholesalers + active offers).
- `GET /api/store/procurement/orders` | Store roles | Returns `{ orders }`.
- `POST /api/store/procurement/orders` | `store_owner` | Body `{ supplierTenantId, lines: [{ offerId, quantity }], submitNow?, idempotencyKey? }`. Returns `201 { order }` or `200 { order, deduplicated: true }`.
- `POST /api/store/procurement/orders/:id/accept-revision` | `store_owner` | Atomically reserves supplier stock. Returns `{ order }`.
- `POST /api/store/procurement/orders/:id/cancel` | `store_owner` | Body `{ reason? }`. Releases reservation if `accepted`. Blocked after dispatch. Returns `{ order }`.
- `POST /api/store/procurement/orders/:id/receive` | `store_owner` | Body `{ lines: [{ medicineId, lotNumber?, expiryDate, acceptedQty, disputedQty, sellingPrice? }], note?, settlementReference?, idempotencyKey? }`. Returns `201 { receipt, order }` or `200 { receipt, order, deduplicated: true }`.
- `GET /api/store/staff` | `store_owner` | Returns `{ staff }`.
- `POST /api/store/staff` | `store_owner` | Body `{ name, email, role: 'store_employee'|'pharmacist', password? }`. Returns `201 { member }`.
- `PATCH /api/store/staff/:id` | `store_owner` | Body `{ status: 'active'|'disabled' }`. Returns `{ member }`.
- `PATCH /api/store/settings` | `store_owner` | Body `{ hours?, phone?, address?, pin?, lowStockThresholdDefault? }`. Returns `{ organization }`.

## Wholesaler Portal (`role: wholesaler`, tenant-scoped)

- `GET /api/wholesaler/dashboard` | `wholesaler` | Returns `{ organization, metrics, offers, orders, medicines }`.
- `POST /api/wholesaler/offers` | `wholesaler` | Body `{ medicineId, bulkPrice, availableQty, minOrderQty?, leadTimeDays? }`. Returns `201 { offer }`.
- `PATCH /api/wholesaler/offers/:id` | `wholesaler` | Body `{ bulkPrice?, availableQty?, minOrderQty?, leadTimeDays?, status? }`. Returns `{ offer }`.
- `POST /api/wholesaler/orders/:id/decide` | `wholesaler` | Body `{ decision: 'accept'|'reject'|'revise', note?, revisedLines? }`. Acceptance atomically reserves stock. Returns `{ order }`.
- `POST /api/wholesaler/orders/:id/dispatch` | `wholesaler` | Body `{ dispatchNote? }`. Requires `accepted`. Returns `{ order }`.

## Platform Admin & Notifications

- `GET /api/admin/dashboard` | `admin` | Returns `{ counts, organizations, medicines, issues, auditLogs }`.
- `POST /api/admin/organizations/:id/decision` | `admin` | Body `{ decision: 'approved'|'rejected'|'suspended', reason }`. Revokes org sessions on suspension/rejection. Returns `{ organization }`.
- `POST /api/admin/catalog` | `admin` | Body `{ name, genericName, strength, dosageForm, packSize, unitsPerPack?, unitLabel?, classification? }`. Returns `201 { medicine }`.
- `PATCH /api/admin/catalog/:id` | `admin` | Body `{ classification?, status?, mergedIntoId?, mergeReason? }`. Returns `{ medicine }`.
- `POST /api/admin/issues/:id/resolve` | `admin` | Body `{ status: 'investigating'|'resolved', resolutionReason }`. Returns `{ issue }`.
- `GET /api/notifications` | Any Auth | Returns `{ notifications }` scoped to user/tenant/admin.
- `POST /api/notifications/:id/read` | Any Auth | Body `{ acknowledge? }`. Returns `{ notification }`.
