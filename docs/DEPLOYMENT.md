# Deployment & Operations — Medistock

## Environment Variables (`backend/.env`)

- `NODE_ENV`: `development` | `test` | `production`
- `PORT`: Backend HTTP port (default `5000`)
- `MONGODB_URI`: Optional MongoDB replica set connection string (e.g., `mongodb://localhost:27017/medistock` or Atlas URI). When unset, backend runs with JSON persistence (`../data/medistock-db.json`).
- `JWT_SECRET`: Secret key for signing session JWTs (recommended 32+ chars in production for persistent sessions across restarts; if omitted in production, an ephemeral random secret is generated per process with a warning log).
- `CORS_ORIGIN`: Comma-separated allowed frontend origins (default `http://localhost:5173,http://localhost:3000`).
- `JSON_DB_PATH`: Optional custom path for JSON store fallback.
- `ENABLE_BACKGROUND_JOBS`: `true` | `false` (default `true` in non-test).
- `LOG_LEVEL`: `info` | `debug` | `warn` | `error`.

## Local Development

1. Backend:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run dev
   ```
2. Frontend (from project root, proxies `/api` to `http://localhost:5000`):
   ```bash
   npx vite
   ```

## Build & Production Start

```bash
cd backend
npm run build
npm start
```

## Health Checks & Monitoring

- `GET /api/health` returns HTTP `200` with `{ ok: true, service: "medistock-api", storageDriver, timestamp }` (or `503` if MongoDB connection is unhealthy).
- Structured JSON logs include `timestamp`, `level`, `requestId`, `method`, `path`, `statusCode`, `durationMs`, and `userId`/`tenantId` (never passwords, JWTs, or secrets).
- Background worker runs periodic expiry/low-stock sweep and forecast refresh with lease tracking.
