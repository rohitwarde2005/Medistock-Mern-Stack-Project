# Project Context — Medistock

- **Project name:** Medistock (Medicine Discovery & Pharmacy Operations)
- **Project purpose:** Free, India-wide web platform connecting patients/caregivers, licensed medical stores, and pharmaceutical wholesalers through stock availability discovery, batch/FEFO inventory controls, counter billing, wholesale procurement, and baseline demand forecasting.
- **Target users:** Anonymous/registered patients & caregivers; store owners, store employees, and pharmacists; pharmaceutical wholesalers; platform administrators.
- **Core modules:**
  1. Public Discovery & Price Comparison
  2. Authentication, Session & Partner Onboarding
  3. Patient Preferences & Saved Favorites
  4. Store Inventory, Batches, FEFO & Stock Ledger
  5. Counter Billing, Offline Rx Verification & External Payments
  6. Wholesale Procurement, Supplier Offers & Goods Receiving
  7. Demand Forecasting, Smart Reorder, Analytics & Notifications
  8. Platform Governance, Canonical Catalog, Issue Resolution & Audit Trail
- **Technology stack:** Node.js 22, TypeScript, Express.js, Mongoose / MongoDB (with automatic JSON persistence fallback when `MONGODB_URI` is unset), React 19 + Vite frontend.
- **Backend architecture:** Standalone modular monolith in `/backend` (`config`, `routes`, `controllers`, `services`, `repositories`, `models`, `middlewares`, `validators`, `jobs`, `utils`) + async in-process durable worker jobs.
- **Database:** MongoDB replica set via Mongoose (shared collections with mandatory `tenantId` scoping and participant-scoped POs), backed by a dual-driver repository abstraction (`mongodb` | `json`).
- **Authentication strategy:** `crypto.scrypt` salted password hashing + signed JWT access tokens (`Bearer` / `HttpOnly` cookie) backed by persisted active session records for immediate revocation on logout/suspension/disable.
- **Authorization strategy:** Server-side RBAC (`patient`, `store_owner`, `store_employee`, `pharmacist`, `wholesaler`, `admin`), approved-organization verification, mandatory `tenantId` isolation, and participant-only PO scoping.
- **Important integrations:** External map/directions links (UI-level), external counter payment recording (`cash`/`upi` reference only; no payment gateway), optional SMTP/dev recovery code workflow, in-app notifications.
- **Current implementation status:** Standalone `/backend` modular monolith implemented and verified with unit/integration tests and TypeScript build.
- **Current development phase:** Phase 1A–1C MVP Backend Complete (ready for MongoDB Atlas/local URI or JSON fallback execution).
- **Important constraints:**
  - Pickup-only discovery: no patient cart, online checkout, delivery, or stock reservation.
  - Offline prescription verification at counter: never store prescription images.
  - No negative or expired stock sales; all counter deductions and PO reservations must be atomic and idempotent.
  - Maintain full API compatibility with existing React frontend (`/api/*` endpoints and JSON shapes).
