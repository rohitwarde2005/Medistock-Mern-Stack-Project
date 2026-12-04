# Testing Strategy — Medistock

Test runner: Node.js built-in test runner / Vitest (`vitest` + `supertest`) in `backend/tests/`.

## Test Layers

1. **Unit Tests (`tests/unit/`):**
   - Password hashing (`scrypt` + `timingSafeEqual`), JWT signing/verification, CSV escaping, date/FEFO/forecast math (`computeForecasts` >=14 days vs <14 days fallback, reorder formula).
2. **Integration & API Tests (`tests/integration/`):**
   - **Auth & Security:** login throttling (5 failures -> 429), generic invalid login error, pending/suspended org login denial, session revocation on logout/suspension, single-use recovery token (forbidden for `store_employee`).
   - **Tenant Isolation & RBAC:** cross-tenant `tenantId` query/body rejection (403 + audit log), employee blocked from batch create/adjust/reversal/staff/PO creation, patient blocked from store/wholesaler/admin endpoints.
   - **Discovery:** only approved stores + sellable non-expired batches shown, >24h stale badge, exact-match comparison isolation (`identicalOffers` vs `otherPacks`), blank query 400.
   - **Inventory & Sales:** expired batch rejection, duplicate lot 409, FEFO allocation order, offline Rx block for `rx_required`/`strict_rx`/`unknown`, unpaid draft (`202`) zero deduction, idempotent sale retry (no double deduction), invoice reversal quarantines stock and rejects repeat reversal (`409`).
   - **Wholesale Procurement:** PO create, wholesaler accept (atomic `availableQty -> reservedQty`), revise (`termsVersion` increment) + store accept-revision, cancel before dispatch releases reserve, dispatch + partial receipt + discrepancy quarantine + duplicate receipt idempotency.
   - **Admin & Notifications:** partner approval/suspension, catalog create/merge (invoice snapshot preserved), scoped notifications & CSV exports.

## Running Tests

```bash
cd backend
npm test
```
