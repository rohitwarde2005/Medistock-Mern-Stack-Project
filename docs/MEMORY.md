# PROJECT MEMORY

## Current State
- **Backend status:** Standalone modular Express + TypeScript backend implemented in `/backend`, built cleanly, and verified via Vitest (14/14 passing) and live production HTTP smoke test (`node dist/server.js`).
- **Current module:** Complete (MVP Phase 1A–1C).
- **Phase:** Ready for integration / MongoDB URI connection.

## Completed
- `/docs` context system (14 specification files + `MEMORY.md`).
- `/backend` modular architecture: `config`, `constants`, `models`, `repositories`, `middlewares`, `validators`, `services`, `controllers`, `routes`, `jobs`, `utils`, `tests`.
- Dual-driver Repository pattern: `MongoRepository` (Mongoose + transactions) and `JsonRepository` (atomic snapshot rollback + `../data/medistock-db.json` fallback when `MONGODB_URI` is unset).
- All domain modules: Auth/Sessions/Recovery (including JWT `jti` revocation on logout), Public Discovery/Comparison/Issues, Patient Portal, Store Inventory/FEFO/Movements/CSV, Counter Billing/Offline Rx/Reversals/Sales Filters, Wholesale Procurement/Offers/POs/Receipts, Analytics/28-day Forecast/Reorder, Admin Governance/Catalog Merge/Audit, Notifications, Background Alert Worker.
- Root `vite.config.ts` `/api` proxy -> `http://localhost:5000`.

## In Progress
- None (MVP backend complete).

## Important Decisions
- `DEC-001`: Dual MongoDB + JSON repository fallback when `MONGODB_URI` is unset.
- `DEC-002`: Standalone `/backend` TypeScript service on port `5000` + Vite proxy in root `vite.config.ts`.
- `DEC-003`: Routes mounted at both `/api/*` (existing React SPA) and `/api/v1/*`.
- `DEC-004`: Persisted server-side `SessionRecord` paired with HS256 JWT + `medistock_sid` HttpOnly cookie.
- `DEC-005`: Error payload returns both `message` and `error` for `src/lib/api.ts` compatibility.

## Important Constraints
- Pickup-only discovery: no patient cart, checkout, delivery, or reservation.
- Offline Rx check only: never store prescription images.
- Mandatory server-side `tenantId` isolation (`enforceTenantBoundary`); never trust client-supplied `tenantId`/`role`.
- No negative stock or expired batch sales; all sales/PO reservations atomic and idempotent.

## Known Issues
- Live MongoDB verification pending external `MONGODB_URI` (`mongod`/Docker not installed locally).
- Password recovery returns `demoResetCode` in non-production; production SMTP provider not yet configured.

## Next Actions
- Set `MONGODB_URI` in `backend/.env` when connecting to MongoDB Atlas or local replica set, and optionally configure SMTP delivery for production recovery tokens.

## Important Files
- `backend/src/app.ts` & `backend/src/server.ts` — Express bootstrap, graceful shutdown, background worker.
- `backend/src/repositories/index.ts` — Driver selection (`MongoRepository` vs `JsonRepository`).
- `backend/src/middlewares/auth.ts` & `tenant.ts` — JWT/session validation, RBAC, tenant isolation.
- `backend/src/services/` — Business rules (`salesService.ts`, `procurementService.ts`, `inventoryService.ts`, `forecastService.ts`, etc.).
- `docs/API_CONTRACT.md` & `docs/BUSINESS_RULES.md` — Authoritative endpoint & rule specs.
