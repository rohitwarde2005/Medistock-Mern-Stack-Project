# Changelog — Medistock Backend

## [2026-12-04]

### Added
- Created `/docs` AI context documentation system (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `DECISIONS.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `VALIDATION.md`, `TESTING.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `TODO.md`, `MEMORY.md`).
- Scaffolded standalone `/backend` modular monolith with TypeScript, Express, Mongoose models, dual-driver repositories (MongoDB + JSON fallback), Zod validation, Helmet/CORS/rate-limiting, persistent JWT sessions, durable outbox jobs, and comprehensive unit/integration tests.
- Added date/status/query filtering to `GET /api/store/sales` and `GET /api/store/sales/export.csv` (`FR-SAL-06`), hardened JWT `jti` revocation on `/api/auth/logout`, and verified live `dist/server.js` HTTP execution.
