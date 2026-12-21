# Shop & Staff Migration Plan (`ownerId` → `shopMembers`)

## 1. Compatibility Goals

- Zero downtime or lockouts for existing PrintFlow shop owners.
- Automatic `OWNER` role assignment for existing `shops/{shopId}.ownerId`.
- Idempotent execution with deterministic doc IDs (`${shopId}_${sha256(email).slice(0,16)}`).
- Non-destructive rollback preserving all shops, users, and historical print orders.

## 2. Migration Sequence

```mermaid
flowchart LR
  S1["1. Dual-Read Bridge Active (resolveShopMemberContext checks shopMembers then shops.ownerId)"] --> S2["2. Run Dry-Run Audit (/api/admin/migrate-shop-members mode: dry-run)"]
  S2 --> S3["3. Review skippedLegacyOwners (non-Clerk placeholder IDs)"]
  S3 --> S4["4. Execute Idempotent Backfill (mode: execute, invitedBy: migration_v1)"]
  S4 --> S5["5. Deploy Updated firestore.rules + storage.rules"]
```

## 3. Edge Cases & Rollback

- **Legacy / Placeholder Owners (`owner_admin`, `local_*`):** Recorded in `skippedLegacyOwners` for explicit claiming rather than auto-granting Clerk access.
- **Orders Backward Compatibility:** Existing `orders` with `printCenterId` (missing `shopId`) remain readable in queries and Firestore rules.
- **Safe Rollback:** `POST /api/admin/migrate-shop-members` with `{ "mode": "rollback" }` disables only `invitedBy == "migration_v1"` records while leaving `shops.ownerId`, manually invited staff, and orders untouched.
