# Security Guidelines — PrintFlow Setu Edition

## 1. Zero-Trust Server Rules

1. Never trust client-supplied `userId`, `customerId`, `role`, `shopId`, or prices (`POST /api/orders` binds `customerId` from `getServerAuthContext()` when signed in and recalculates totals via `calculateTrustedQuote()`).
2. Always run protected mutations through `runWithTenantGuard()` or `resolveShopMemberContext()` + Zod schema validation (`src/lib/server/validation/parse.ts`).
3. Never hardcode fallback secrets (`UPLOAD_SIGNING_SECRET` / `CLERK_SECRET_KEY` and `CRON_SECRET` fail closed with `503` when missing).
4. Never commit `.env.local`, Firebase Service Account JSON files, or Clerk secrets.

## 2. Firebase Storage & File Upload Controls

- Validate binary file headers with `validateFileMagicBytes()` (`%PDF-`, JPEG `FF D8 FF`, PNG, WEBP, ZIP/DOCX, DOC) rather than trusting browser MIME strings.
- Store all citizen Vault documents (`shops/{shopId}/vault/**`) and issued certificates (`shops/{shopId}/certificates/**`) under locked Firebase Storage rules (`allow read, write, delete: if false` on client SDK) and serve strictly via authenticated, audit-logged server endpoints with `Cache-Control: private, no-store`.
- Store public shop logos/standees only under `shops/{shopId}/assets/{fileName}`.

## 3. Aadhaar & Sensitive Data Hygiene

- Store at most `aadhaarLast4` (`^\d{4}$`) in `customers` metadata—never store or query full 12-digit Aadhaar strings in Firestore fields, Zustand, or `localStorage`/`sessionStorage`.
- Use `maskAadhaarDisplay()` (`XXXX-XXXX-1234`) in UI and `redactSensitiveText()` + Pino `redact` paths in server logs (`src/lib/server/logger/index.ts`).
- Record explicit citizen consent (`consentGivenAt`, `consentRecordedAt`) before saving sensitive documents to Vault.
- Every sensitive document access, upload session, staff invite, role change, or migration writes to `auditLogs` without raw PII payloads.
