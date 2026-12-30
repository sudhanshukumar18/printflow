# PrintFlow Setu Edition — API Documentation

All new/hardened endpoints attach an `x-request-id` header and return a structured JSON envelope:

- **Success:** `{ "success": true, "requestId": "req_...", ...payload }`
- **Error:** `{ "success": false, "requestId": "req_...", "error": "...", "errorCode": "...", "category": "AUTH|AUTHORIZATION|VALIDATION|NOT_FOUND|CONFLICT|RATE_LIMIT|DEPENDENCY|INTERNAL" }`

## Foundation & Hardened Endpoints

### `GET /api/setu/members?shopId=<id>` | `?mine=1`
- Lists active/invited staff for a shop (requires `STAFF_MANAGE` / `OWNER` role) or current user's memberships (`mine=1`).

### `POST /api/setu/members`
- Body (`shopMemberInviteSchema`): `{ shopId, email, name, role: "OWNER" | "OPERATOR" | "ACCOUNTANT" }`.
- Requires `OWNER` permission; prevents duplicate active/invited emails (`409`); writes `STAFF_MEMBER_INVITED` to `auditLogs`.

### `PATCH /api/setu/members`
- Body (`shopMemberUpdateSchema`): `{ shopId, memberId, role?, status? }`.
- Requires `OWNER` permission; enforces same-shop boundary; writes `STAFF_MEMBER_UPDATED` to `auditLogs`.

### `POST /api/upload/session`
- Body (`uploadSessionRequestSchema`): `{ fileName, fileSize, contentType?, orderNumber?, scope: "ORDER" | "VAULT", shopId? }`.
- For `scope === "VAULT"`, requires Clerk auth + `VAULT_UPLOAD` permission in `shopId` and logs `VAULT_UPLOAD_SESSION_ISSUED`.
- Requires `UPLOAD_SIGNING_SECRET` or `CLERK_SECRET_KEY`; returns signed HMAC ticket with 15-minute expiry.

### `POST /api/admin/migrate-shop-members`
- Requires platform SuperAdmin (`isAdmin`).
- Body: `{ mode: "dry-run" | "execute" | "rollback" }`.

### `POST /api/internal/jobs/maintenance?job=EXPIRED_DOCUMENT_CLEANUP|EXPIRY_REMINDER_SCAN`
- Requires `Authorization: Bearer <CRON_SECRET>` verified via constant-time comparison.
- Executes idempotent Firestore-locked maintenance jobs (`backgroundJobs/{jobKey}`).

## Phase 3 Core Setu Endpoints (All Enforced by `runWithTenantGuard`)

- `GET/POST/PATCH/DELETE /api/setu/customers`: Multi-tenant customer directory (deduplicates phone per shop, masks Aadhaar to last 4 digits, blocks delete if active applications exist).
- `GET/POST/PATCH /api/setu/services`: Shop-scoped Government Service Catalog + `action: "SEED_DEFAULTS"` (11 standard Indian Setu categories).
- `GET/POST/PATCH /api/setu/applications` & `POST /api/setu/applications/status`: Citizen application lifecycle, document checklists, portal reference numbers, immutable `applicationStatusHistory`, and server-validated 9-state transitions.
- `GET/POST/DELETE /api/setu/vault` & `GET /api/setu/vault/[docId]/view`: Multipart document upload with explicit consent + binary magic-byte validation (`<= 15 MB`), private Firebase Admin Storage streaming (`Cache-Control: private, no-store`), audit logs, and consent withdrawal deletion.
- `GET/POST /api/setu/billing`, `POST /api/setu/billing/transactions`, & `GET/POST/DELETE /api/setu/expenses`: Transactional per-shop `RCP-{YYYY}-{seq}` receipts separating government fees vs shop net revenue, idempotent cash/UPI payment & refund ledger, and shop daily expenses.

## Phase 4 Document Tools, Packages & Bulk Print Queue Endpoints

- `POST /api/setu/applications/package`: Builds normalized PDF package (`cover sheet` + ordered Vault PDFs/images) and either downloads PDF directly or enqueues into PrintFlow Print Queue (`ORDER_PRINT`).
- `POST /api/setu/applications/batch-print`: Bulk builds application packages for up to 20 applications as a ZIP (`fflate`) or enqueues all into Print Queue.
- `POST /api/setu/print-queue/enqueue`: Multipart PDF upload from Smart PDF Tools or Photo Studio (validates Clerk + `ORDER_PRINT` + PDF magic bytes), stores in private Firebase Storage, and creates an `ACCEPTED` PrintFlow Print Order.

## Phase 5 Token Queue, Notification Logs & Business Reports Endpoints

- `GET/POST/PATCH /api/setu/tokens`: Sequential IST daily walk-in token counter, priority tokens (`P-`), multi-counter `CALL_NEXT` claim, and validated state transitions (`TOKEN_MANAGE`).
- `GET /api/setu/tokens/public?shop=<slugOrId>`: Unauthenticated privacy-safe public lobby TV queue display feed (never exposes phone numbers or PII; `Cache-Control: no-store`).
- `GET/POST /api/setu/notifications`: Records and lists masked customer WhatsApp outreach history (`notificationLogs`).
- `GET /api/setu/reports?shopId=...&range=TODAY|7D|30D|ALL`: Aggregates Setu P&L (separating Gov pass-through from Shop net revenue), completion rate, service demand, and CSV/PDF export rows (`REPORT_VIEW`).
