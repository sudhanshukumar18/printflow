# Testing Strategy — PrintFlow Setu Edition

## 1. Test Pyramid

1. **Unit & Security Pure Tests (`tests/*.test.ts`, `tests/security-suite.ts` via `tsx` + `vitest`):**
   - Permission matrix (`OWNER`, `OPERATOR`, `ACCOUNTANT`, `CUSTOMER`)
   - Magic-byte file signature validation (`validateFileMagicBytes`)
   - Zod input validation (`src/lib/validation/setu.ts`)
   - Pino redaction & `maskAadhaarDisplay`
   - Existing Smart Print Engine, Quick Issues, and Advanced PDF Editor suites
2. **Server Route & Service Integration Tests (`vitest`):**
   - Unauthenticated rejection (`401`) across `/api/setu/members`, `/api/upload/session` (Vault), `/api/admin/migrate-shop-members`
   - Cross-tenant isolation (`Shop A` user calling `Shop B` → `403`)
   - Fail-closed `verifyShopOwnership` (returns `false` when Admin DB is unavailable, including `"center_001"`)
   - Cron secret verification on `/api/internal/jobs/maintenance`
   - Idempotent migration behavior
3. **End-to-End Browser Regression (`@playwright/test`, `e2e/`):**
   - Public storefront (`/?store=...`), auth pages (`/sign-in`, `/sign-up`, `/sso-callback`), and API health checks
   - Full owner queue, editor, Quick Issue, and Setu staff management workflows

## 2. Continuous Verification Gate

Every foundation and module change must pass:
- `npx tsc --noEmit`
- `npx eslint`
- `npm run test:unit` (`vitest run`)
- `npm run test:security` & existing `tsx` suites (`document-editor`, `smart-print-engine`, `quick-issue-workflow`)
- Production Webpack build (`npx next build --webpack`)
