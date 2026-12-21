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
