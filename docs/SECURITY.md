# Security Specification — Medistock

- **Password Hashing:** `crypto.scryptSync(password, random16ByteSalt, 64)` verified with `crypto.timingSafeEqual`. Plaintext passwords are never logged, stored, or returned.
- **Authentication & Sessions:**
  - JWT (`HS256` signed with `JWT_SECRET`, short TTL e.g. 12h matching UI session, including `sub`, `jti`, `role`, `tenantId`) delivered both in JSON response (`token` for existing `localStorage` client) and `HttpOnly; SameSite=Lax` cookie (`medistock_sid`; `Secure` in production).
  - Active session ID (`jti`) is persisted in the `Session` store. Logout, account disable, deletion request, or organization suspension revokes matching sessions immediately.
- **Brute-Force Protection:** Login throttling blocks after 5 failed attempts per `(ip, email)` key for 60s (`429 Too Many Requests`), plus global API rate limiting (`express-rate-limit` or sliding-window middleware).
- **Recovery Tokens:** Single-use, cryptographically random tokens (`30 min` expiry), forbidden for `store_employee` accounts (`FR-AUTH-05`). Never expose reset tokens in `NODE_ENV=production` responses (only returned as `demoResetCode` in non-production demo mode or delivered via configured mailer).
- **Authorization & Tenant Boundary:**
  - Deny-by-default `requireAuth(roles?)` middleware.
  - `enforceTenantBoundary` always resolves `tenantId` from `req.authUser.tenantId`; rejects cross-tenant `tenantId` parameters with `403` and writes a `denied` `AuditEvent`.
  - No unscoped `findById` on tenant-owned collections (`Batch`, `StockMovement`, `SaleInvoice`, `SupplierOffer`, `PurchaseOrder`, `GoodsReceipt`).
- **Security Headers & CORS:** `helmet` security headers (CSP configured safely for API), strict CORS allowlist (`CORS_ORIGIN` / `APP_URL`), JSON body size cap (`1mb`).
- **Sensitive Data Redaction:** Never expose `passwordHash`, `JWT_SECRET`, `MONGODB_URI`, tokens, or recovery codes in responses or logs. Never accept or store patient prescription images or clinical diagnosis fields.
- **Audit Logging:** Every login, role/staff change, org approval/suspension, batch create/adjust/quarantine/dispose, sale finalization/reversal, catalog merge, cross-tenant denial, and deletion request emits an immutable `AuditEvent` with `correlationId`.
