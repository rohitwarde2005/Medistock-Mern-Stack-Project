# Architecture — Medistock

Derived from `Medistock_SaaS_Architecture_300c69d4.pdf`.

## System Context

- **Client Portals:** React 19 SPA (Patient/Public discovery, Store Ops, Wholesaler Portal, Platform Admin).
- **Edge / Dev Proxy:** Vite dev server proxies `/api/*` to the standalone Express API server (`http://localhost:5000`); in production, Nginx serves static React assets and reverse-proxies `/api/*` to Express.
- **Backend Modular Monolith (`/backend`):** Stateless Node.js + Express + TypeScript modular monolith partitioned by domain boundaries.
- **Persistence:** MongoDB replica set via Mongoose (shared collections with mandatory `tenantId` scoping; participant-scoped POs), with an automatic JSON persistence adapter when `MONGODB_URI` is unset.
- **Async Worker Runtime:** In-process durable job runner (`src/jobs/`) executing expiry/low-stock alert sweeps, stale-listing checks, and baseline forecast refreshes with retry/lease tracking.

## Request Pipeline & Layering

```text
Client (React SPA)
   ↓ HTTPS / JSON (/api/*)
Middleware Ingress (Helmet, CORS, Request ID, Rate Limiter, Structured Logger)
   ↓
Routes (HTTP method + path + validation + auth/RBAC middleware)
   ↓
Controllers (Parse request, extract authenticated TenantContext, return HTTP status)
   ↓
Services (Business rules, FEFO allocation, atomic state transitions, audit + notifications)
   ↓
Repositories (Mandatory tenantId / participant scoping, dual MongoDB/JSON persistence)
   ↓
Models / Persistence (Mongoose schemas / JSON store)
```

## Multi-Tenant Data Isolation

1. **Platform Data:** `users`, `sessions`, `organizations`, `medicines` (canonical catalog), `issues`, `auditLogs`, `recoveryTokens`, `outboxJobs`.
2. **Tenant-Scoped Data (`tenantId` mandatory):** `batches`, `stockMovements`, `saleInvoices`, `supplierOffers` (`wholesalerId`), `forecasts`, `dailySales`, `notifications` (`recipientScope`/`recipientId`).
3. **Participant-Scoped Data:** `purchaseOrders` (`buyerTenantId` + `supplierTenantId`) and `goodsReceipts`.
4. **Isolation Invariant:** `tenantId` is always derived from the verified authenticated user record (`req.authUser.tenantId`), never trusted from client request body/query/params. Any mismatch throws `403 FORBIDDEN` and logs an audit denial event.

## Critical Data Flows

- **Patient Discovery:** Public search -> `DiscoveryService` -> derives fresh/stale sellable listings from approved stores + non-expired sellable batches -> exact canonical medicine/pack comparison.
- **Counter Sale:** Store staff -> `SalesService` -> validates stock & offline pharmacist verification -> allocates FEFO batches -> checks idempotency key -> atomically deducts batch quantities, appends `StockMovement`, creates `SaleInvoice`, updates `DailySales` & `lastVerifiedAt`, writes `AuditEvent`.
- **Wholesale PO & Receiving:** Store submits PO -> Wholesaler accepts (atomically reserves `availableQty -> reservedQty`) or revises -> Store accepts revision -> Wholesaler dispatches -> Store records batch-level `GoodsReceipt` (accepted -> sellable batch; disputed -> quarantined batch; updates PO status & releases reservation).
- **Async Consequences:** Critical business mutations record audit logs atomically and enqueue/trigger non-blocking notification/forecast updates (failed notifications never roll back sales or receipts).
