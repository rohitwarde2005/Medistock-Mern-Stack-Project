# Medistock Backend

Standalone production-oriented Express + TypeScript + MongoDB (with JSON fallback) API server for Medistock.

## Requirements

- Node.js 22+
- npm 10+
- Optional MongoDB replica set / Atlas URI (`MONGODB_URI`)

## Installation & Setup

```bash
cd backend
cp .env.example .env
npm install
```

When `MONGODB_URI` is unset, the backend automatically uses `../data/medistock-db.json` via the repository abstraction.

## Running Locally

```bash
# Development server (port 5000)
npm run dev

# Production build & start
npm run build
npm start
```

Start the frontend from the repository root with `npx vite` (Vite proxies `/api/*` to `http://localhost:5000`).

## Testing & Type-Check

```bash
npm run lint
npm test
```

## API & Context Docs

See [`../docs/CONTEXT.md`](../docs/CONTEXT.md), [`../docs/API_CONTRACT.md`](../docs/API_CONTRACT.md), and [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md).

## Project Structure

- `src/config/` — environment, database connector, structured logger
- `src/models/` — Mongoose schemas & indexes
- `src/repositories/` — dual MongoDB/JSON tenant-scoped persistence
- `src/services/` — domain business rules, FEFO, atomic billing, procurement, forecasting
- `src/controllers/` & `src/routes/` — thin HTTP handlers & `/api` + `/api/v1` routing
- `src/middlewares/` — JWT/session auth, RBAC, tenant boundary, Zod validation, error handler
- `src/jobs/` — durable alert sweep & forecast background worker
- `tests/` — unit and HTTP integration tests
