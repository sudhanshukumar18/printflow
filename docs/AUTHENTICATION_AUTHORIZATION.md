# Authentication & Role-Based Authorization

## 1. Identity & Tenant Resolution Lifecycle

```mermaid
flowchart TD
  Req["Incoming API Request"] --> Auth["getServerAuthContext() via Clerk"]
  Auth -->|"No Session"| E401["401 UnauthorizedError"]
  Auth -->|"Authenticated"| Resolve["resolveShopMemberContext(authCtx, shopId, requiredPermission)"]
  Resolve -->|"isAdmin"| OwnerPerms["Grant Platform Admin (OWNER scope) + Audit"]
  Resolve -->|"Check shopMembers"| ActiveCheck{"Active or Claimable Invited Email?"}
  ActiveCheck -->|"Yes"| PermCheck["assertPermission(member.role, requiredPermission)"]
  ActiveCheck -->|"No"| LegacyBridge{"shops/{shopId}.ownerId === userId?"}
  LegacyBridge -->|"Yes"| Backfill["Backfill shopMembers OWNER + assertPermission"]
  LegacyBridge -->|"No"| E403["403 ForbiddenError"]
```

## 2. Fail-Closed Guarantees

- `verifyShopOwnership()` in `src/lib/server/auth.ts` and `resolveShopMemberContext()` in `src/lib/server/auth/tenant.ts` fail closed (`false` / `503`) whenever `getAdminDb()` is unavailable—no `"center_001"` or ID-substring fallback bypasses exist.
- Invited staff members in `shopMembers` (`status: "INVITED"`) are claimed automatically on their first authenticated Clerk API/token request matching their verified Clerk email.
- `/api/auth/firebase-token` resolves primary membership from `shopMembers` (falling back to `shops.ownerId`) when minting scoped Firebase custom claims.

## 3. Role Permission Matrix (`src/lib/server/permissions/index.ts`)

| Role | Allowed Capabilities | Blocked Capabilities |
|---|---|---|
| `OWNER` | Full access: staff invites/roles, shop settings, gov services, customers, applications, Vault, billing, refunds, expenses, reports, printing | — |
| `OPERATOR` | Customers (read/write), Gov services (read), Applications (read/write/status), Vault (read/upload), Orders & Smart Print, Tokens, Billing collection | Staff management, shop settings, customer delete, Vault delete, expenses, financial refunds, report export |
| `ACCOUNTANT` | Customers/Applications/Orders (read-only), Billing & receipts, Payment collection & refunds, Expenses (read/write), Financial reports & exports | Vault upload/delete, application edits/status changes, customer writes, staff management |
| `CUSTOMER` | Own print orders & authorized applications/receipts via verified Clerk ID or constant-time hashed tracking token | All staff/other-customer/admin resources |
