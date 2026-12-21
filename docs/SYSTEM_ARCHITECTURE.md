# PrintFlow Setu Edition — System Architecture

## 1. High-Level Request & Component Architecture

PrintFlow extends the existing Print Center platform on Next.js 16 (App Router) + React 19 + Clerk + Firebase (Firestore & Storage via Admin SDK).

```mermaid
flowchart LR
  Browser["Next.js Client (React 19 + TanStack Query + Zustand + RHF/Zod)"] -->|"HTTPS JSON"| API["Next.js Route Handlers (/api/*)"]
  API -->|"1. Verify Session"| ClerkAuth["Clerk Server Auth (src/lib/server/auth.ts)"]
  API -->|"2. Resolve Tenant + Role"| TenantGuard["runWithTenantGuard + PERMISSIONS (src/lib/server/auth/tenant.ts)"]
  TenantGuard -->|"3. Validate Body"| ZodSchemas["Shared Zod Schemas (src/lib/validation/setu.ts)"]
  ZodSchemas -->|"4. Domain Logic + Audit"| Services["Services & Repositories (src/lib/server/*)"]
  Services -->|"Admin SDK"| Firestore["Cloud Firestore (Tenant-Scoped Collections)"]
  Services -->|"Private Paths"| Storage["Firebase Cloud Storage (Vault & Certificates)"]
  Cron["Vercel Cron (/api/internal/jobs/maintenance)"] -->|"CRON_SECRET + Lock"| Jobs["backgroundJobs Collection"]
```

## 2. Server Directory Structure (`src/lib/server/`)

- `errors/app-error.ts`: Unified `AppError` hierarchy (`UnauthorizedError`, `ForbiddenError`, `ValidationError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `ServiceUnavailableError`), `requestId` correlation, and conditional Sentry capture.
- `logger/index.ts`: Pino structured logger with mandatory field redaction (`aadhaar`, `token`, `password`, `secret`, `privateKey`, `documentBytes`) and regex Aadhaar masking.
- `permissions/index.ts`: Canonical `OWNER`, `OPERATOR`, `ACCOUNTANT`, `CUSTOMER` role-to-permission matrix and `maskAadhaarDisplay`.
- `validation/`: Client-shared Zod schemas (`src/lib/validation/setu.ts`), JSON request parser (`parse.ts`), and binary magic-byte verification (`file-signature.ts`).
- `auth/tenant.ts`: Request lifecycle wrapper `runWithTenantGuard` enforcing Authentication → Tenant Resolution → Permission Check → Zod Validation → Business Logic → Audit Log.
- `audit/index.ts`: Redacted immutable audit log writer (`auditLogs`).
- `repositories/`: Firestore Admin repository layer (`shop-member-repo.ts`).
- `services/`: Business & background orchestration (`migration-service.ts`, `background-jobs.ts`, `orders.ts`, `issues.ts`, `pricing.ts`, `smart-print.ts`, `editor.ts`).

## 3. Existing PrintFlow Preservation

All print workflows (`/api/orders/*`, `/api/payments/*`, `/editor/[documentId]`, Smart Print Engine, Quick Issues, and pickup PIN verification) remain backwards compatible and continue operating side-by-side inside the unified Owner Dashboard.
