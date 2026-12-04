# Error Handling — Medistock

## Standard Error Response Format

All error responses flow through centralized `AppError` classes and `errorHandler` middleware (`src/middlewares/errorHandler.ts`).

```json
{
  "success": false,
  "message": "Insufficient sellable stock for Metformin 500 mg.",
  "error": "Insufficient sellable stock for Metformin 500 mg.",
  "code": "CONFLICT",
  "errors": [],
  "requestId": "req-9f3a1c2d"
}
```

> Note: `error` mirrors `message` for compatibility with the existing frontend `apiFetch` client (`src/lib/api.ts`).

## Error Codes & HTTP Statuses

| Code | HTTP Status | Usage |
|---|---|---|
| `VALIDATION_ERROR` | `400` / `422` | Missing/invalid fields, negative numbers, invalid enum/PIN/email |
| `UNAUTHORIZED` | `401` | Missing, invalid, or expired auth token/session; invalid credentials |
| `FORBIDDEN` | `403` | Insufficient role, pending/suspended org, cross-tenant access attempt |
| `NOT_FOUND` | `404` | Missing canonical medicine, store, PO, invoice, or staff member |
| `CONFLICT` | `409` | Duplicate email/lot, insufficient stock, repeat reversal, invalid PO state |
| `RATE_LIMITED` | `429` | Login attempt throttling or API rate limit exceeded |
| `INTERNAL_ERROR` | `500` | Unhandled server/database failure (generic message in production; no stack trace) |

## Operational Rules

- Asynchronous route handlers use an explicit `asyncHandler` wrapper so rejected promises always reach `errorHandler`.
- Non-production (`development` / `test`) may log full stack traces internally via structured logger, never returned to clients in production.
- Failed non-critical side effects (e.g., notification enqueueing) are logged with `requestId` and never roll back committed sales or receipts.
