# Document Retention & Citizen Privacy Policy

## 1. Separation Between Print Files and Setu Vault

- **Print Order Files (`orders/{orderId}/...`):** Follow shop `DocumentRetentionPolicy` (`immediate`, `24h`, `48h`, `3d`, `7d`, `30d`, `never`) calculated via `calculateRetentionDeleteAt` on order collection/completion.
- **Setu Citizen Document Vault (`shops/{shopId}/vault/{customerId}/{docId}/...`):** Do **not** auto-delete all documents solely because one application completed. Retain documents according to per-category expiry (`expiresAt`) and configurable shop retention windows (`retentionDeleteAt`), subject to explicit customer consent and withdrawal requests.

## 2. Category-Based Policies

| Document Category | Sensitivity | Recommended Retention / Handling |
|---|---|---|
| `AADHAAR`, `PAN`, `PASSPORT`, `VOTER_ID` | High | Explicit consent timestamp required; mask full Aadhaar display (`XXXX-XXXX-1234`); short retention window (e.g., 30–90 days configurable) or immediate purge on customer request |
| `INCOME_CERT`, `CASTE_CERT`, `DOMICILE_CERT` | Medium-High | Retain until `expiresAt` reminder window (commonly 1 year for Income Cert) or customer deletion |
| `MARKSHEET`, `PHOTO`, `SIGNATURE` | Medium | Retain per shop Vault setting with consent; allow reuse across Scholarship/Certificate applications |

## 3. Automated Background Cleanup (`backgroundJobs`)

- `/api/internal/jobs/maintenance?job=EXPIRED_DOCUMENT_CLEANUP` runs via Vercel Cron with `CRON_SECRET`.
- Acquires an idempotent hourly Firestore transaction lock (`backgroundJobs/{jobKey}`), deletes expired files from Firebase Storage, marks `customerDocuments.deletedAt`, and handles partial per-item errors safely without halting the batch.
- Customers may withdraw consent or request deletion, triggering soft-lock + Storage object purge + `auditLogs` entry.
