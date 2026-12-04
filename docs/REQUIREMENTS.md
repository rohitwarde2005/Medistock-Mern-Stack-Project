# Backend Requirements — Medistock

Derived from `Medistock_PRD_v1.0_a6921267.pdf` (v1.0). P0 = MVP mandatory; P1 = fast-follow.

## Authentication & Onboarding

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-001 | Anonymous public browsing; optional patient registration (duplicate email rejected) | FR-AUTH-01 | High (P0) | Public search routes, `POST /api/auth/register`, `User` model | Completed |
| REQ-002 | Authenticate registered users and enforce role-scoped sessions with throttling | FR-AUTH-02, NFR-06 | High (P0) | `POST /api/auth/login`, `/logout`, `/me`, JWT + session store, rate limit | Completed |
| REQ-003 | Store and wholesaler onboarding applications with license & address details | FR-AUTH-03 | High (P0) | `POST /api/auth/partner-apply`, `Organization` model (`pending`) | Completed |
| REQ-004 | Admin approves, rejects, or suspends partner orgs with mandatory reason | FR-AUTH-04 | High (P0) | `POST /api/admin/organizations/:id/decision`, session/listing blocking | Completed |
| REQ-005 | Store owner manages staff (`store_employee`, `pharmacist`) & password recovery | FR-AUTH-05 | High (P0) | `/api/store/staff*`, `/api/auth/recovery-request`, `/recovery-reset` | Completed |

## Discovery & Comparison

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-006 | Search catalog by name/strength/form and filter by state/city/PIN | FR-DIS-01 | High (P0) | `GET /api/public/search`, `GET /api/public/medicines`, indexed query | Completed |
| REQ-007 | Show sellable non-expired stock, pack size, price, freshness (>24h stale flag) | FR-DIS-02 | High (P0) | Public listing projection service | Completed |
| REQ-008 | Compare prices strictly within same canonical medicine + pack in INR | FR-DIS-03 | High (P0) | `GET /api/public/medicines/:id` (`identicalOffers` vs `otherPacks`) | Completed |
| REQ-009 | Show approved store profile, contact, address, hours (or unknown), offerings | FR-DIS-04 | High (P0) | `GET /api/public/stores/:id` | Completed |
| REQ-010 | Save favorite stores and medicines for signed-in patients | FR-DIS-05 | Medium (P1) | `GET /api/patient/dashboard`, `POST /api/patient/favorites/toggle` | Completed |

## Catalog & Inventory

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-011 | Owner adds catalog-linked batches; rejects expired/negative/duplicate lots | FR-INV-01 | High (P0) | `POST /api/store/batches`, `PATCH /api/store/batches/:id`, `Batch` model | Completed |
| REQ-012 | Immutable stock movement ledger for receipts, sales, returns, adjustments, quarantine | FR-INV-02 | High (P0) | `StockMovement` model, `GET /api/store/movements` + CSV export | Completed |
| REQ-013 | Default FEFO batch allocation; never allocate expired/quarantined batches | FR-INV-03 | High (P0) | Inventory/Sales FEFO allocation service | Completed |
| REQ-014 | Owner sets thresholds, reconciles counts, quarantines, and disposes batches | FR-INV-04, FR-INV-06 | High (P0) | `POST /api/store/batches/:id/adjust`, `PATCH /api/store/settings` | Completed |
| REQ-015 | Low-stock and 30-day expiry alert generation with acknowledgement & dedupe | FR-INV-05 | High (P0) | Dashboard alerts + background alert worker + notification read/ack | Completed |

## Sales & Counter Billing

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-016 | Create counter bill for selected medicines & quantities using FEFO batches | FR-SAL-01 | High (P0) | `POST /api/store/sales`, atomic stock check | Completed |
| REQ-017 | Require authorized pharmacist/owner offline Rx confirmation for flagged/unknown drugs | FR-SAL-02 | High (P0) | Classification gate in `SalesService` (no image storage) | Completed |
| REQ-018 | Record cash or external online (`upi`) payment; unconfirmed stays unpaid draft | FR-SAL-03 | High (P0) | Draft vs finalized invoice state machine | Completed |
| REQ-019 | Finalize bill and deduct batches atomically with idempotency key deduplication | FR-SAL-04, NFR-05 | High (P0) | Transactional/atomic sale + idempotency key index | Completed |
| REQ-020 | Owner authorizes invoice reversal/void with reason; returned stock quarantined | FR-SAL-05 | High (P0) | `POST /api/store/sales/:id/reverse` | Completed |
| REQ-021 | Search own store sales history and export scoped CSV | FR-SAL-06 | High (P0) | `GET /api/store/sales`, `GET /api/store/sales/export.csv` | Completed |

## Wholesale Procurement

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-022 | Wholesaler manages active/inactive bulk offers with min order and lead time | FR-PO-01 | High (P0) | `GET /api/wholesaler/dashboard`, `POST/PATCH /api/wholesaler/offers` | Completed |
| REQ-023 | Store drafts and submits PO to approved wholesaler with price snapshot & idempotency | FR-PO-02 | High (P0) | `GET/POST /api/store/procurement/orders`, `GET .../suppliers` | Completed |
| REQ-024 | Wholesaler accepts/rejects/revises PO; atomic supplier reservation on agreement | FR-PO-03 | High (P0) | `POST /api/wholesaler/orders/:id/decide`, `.../accept-revision` | Completed |
| REQ-025 | Wholesaler dispatches accepted PO; store records idempotent batch-level receipt | FR-PO-04 | High (P0) | `POST /api/wholesaler/orders/:id/dispatch`, `POST /api/store/procurement/orders/:id/receive` | Completed |
| REQ-026 | Support partial receipt, disputed quarantine, pre-dispatch cancellation, PO history | FR-PO-05, FR-PO-06 | High (P0) | `POST /api/store/procurement/orders/:id/cancel`, `GoodsReceipt` model | Completed |

## Intelligence, Notifications, Admin & Privacy

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-027 | Daily/weekly/monthly sales totals from non-void sales + store/wholesaler reports | FR-INT-01, FR-REP-01..02 | High (P0) | `GET /api/store/analytics`, `GET /api/wholesaler/dashboard` | Completed |
| REQ-028 | Trailing 28-day demand forecast (min 14 days), 7-day horizon, smart reorder, MAE backtest | FR-INT-02..04 | High (P0/P1) | `ForecastService` + scheduled forecast job | Completed |
| REQ-029 | Scoped in-app notifications with read/acknowledge persistence | FR-NOT-01 | High (P0) | `GET /api/notifications`, `POST /api/notifications/:id/read` | Completed |
| REQ-030 | Admin canonical catalog CRUD, duplicate merge (preserving invoice snapshots), issue resolution | FR-ADM-01..03 | High (P0) | `GET /api/admin/dashboard`, `/api/admin/catalog*`, `/api/admin/issues/:id/resolve` | Completed |
| REQ-031 | Public issue reporting with idempotency; patient preferences & account deletion workflow | FR-PRV-01..02, FR-SUP-01 | High (P0) | `POST /api/public/issues`, `PUT /api/patient/preferences`, `POST /api/patient/deletion-request` | Completed |
