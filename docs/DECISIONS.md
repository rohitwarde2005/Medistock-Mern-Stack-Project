# Architecture Decision Log — Medistock

## DEC-001
- **Decision:** Dual-driver Repository Pattern (Mongoose/MongoDB primary + automatic JSON store fallback when `MONGODB_URI` is unset).
- **Why:** PRD and Architecture require MongoDB (MERN), while the local workshop environment has no `mongod` or Docker installed and existing seed data lives in `data/medistock-db.json`.
- **Alternatives considered:** Strict MongoDB only (blocked locally without Atlas URI); JSON-only (violates MERN architecture).
- **Impact:** All business logic talks to repository interfaces; switching to MongoDB requires only setting `MONGODB_URI` in `backend/.env`.
- **Date:** 2026-12-04

## DEC-002
- **Decision:** Standalone `/backend` TypeScript package + Vite `/api` proxy in root `vite.config.ts`.
- **Why:** User selected a dedicated `backend/` folder with its own `package.json` and standalone server, while keeping the existing React frontend working via relative `/api/...` fetch calls.
- **Alternatives considered:** Refactoring inside root `server.ts`.
- **Impact:** Clean separation of backend dependencies, tests, and deployment config; frontend works seamlessly in dev via Vite proxy on port 5173 -> backend port 5000.
- **Date:** 2026-12-04

## DEC-003
- **Decision:** Mount primary routes at `/api/*` with an equivalent `/api/v1/*` alias.
- **Why:** Existing React frontend calls `/api/*` directly, while API design guidelines prefer `/api/v1/`. Mounting the same router at both prefixes preserves 100% frontend compatibility without breaking API versioning.
- **Alternatives considered:** Changing all frontend API calls to `/api/v1/*`.
- **Impact:** Zero breaking changes to `src/pages/**`.
- **Date:** 2026-12-04

## DEC-004
- **Decision:** Signed JWT access tokens + persisted server-side session records (`medistock_sid` HttpOnly cookie and `Authorization: Bearer`).
- **Why:** Architecture requires short-lived JWT + revocable sessions on suspension/disable/logout, whereas the prototype used an in-memory `Map` lost on restart.
- **Alternatives considered:** Stateless JWT only (cannot immediately revoke on admin suspension); in-memory session Map (not persistent).
- **Impact:** Sessions survive restarts and support immediate server-side revocation.
- **Date:** 2026-12-04

## DEC-005
- **Decision:** Standardized error payload returning `{ success: false, message, error, code, errors, requestId }`.
- **Why:** Prompt specifies `{ success, message, code, errors }`, while existing frontend (`src/lib/api.ts`) reads `data.error`. Including both `message` and `error` satisfies both without breaking UI error messages.
- **Alternatives considered:** Rewriting `src/lib/api.ts` only.
- **Impact:** Consistent centralized error handler compatible with frontend and API tests.
- **Date:** 2026-12-04

## DEC-006
- **Decision:** `crypto.scrypt` salted adaptive password hashing (preserved from existing seed data) + `crypto.timingSafeEqual`.
- **Why:** Node built-in `scrypt` is zero-dependency, memory-hard, salted, and directly compatible with existing seeded user hashes.
- **Alternatives considered:** `bcryptjs` (extra dependency, incompatible with existing `scrypt` hashes).
- **Impact:** Zero-dependency secure hashing; existing demo credentials (`Medistock@2026`) work out-of-the-box.
- **Date:** 2026-12-04

## DEC-007
- **Decision:** In-process durable job queue (`OutboxJob` collection/store) with lease & retry state instead of external Redis/BullMQ.
- **Why:** PRD mandates free/open-source tooling and architecture specifies durable MongoDB jobs without adding Redis infrastructure for MVP.
- **Alternatives considered:** Redis + BullMQ (extra infrastructure), raw `setInterval` without persistence.
- **Impact:** Expiry alerts, low-stock alerts, and forecast computation run durably inside the backend process.
- **Date:** 2026-12-04
