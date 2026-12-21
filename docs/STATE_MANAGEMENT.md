# State Management Architecture

PrintFlow separates client state cleanly across three specialized tools:

## 1. TanStack Query (Server Cache & Mutations)

- **Provider:** `src/components/providers/app-query-provider.tsx` (`staleTime: 30s`, `gcTime: 5m`, `refetchOnWindowFocus: false`).
- **Usage:** Fetching & mutating shopMembers (`src/hooks/use-shop-members.ts`), customers, applications, transactions, receipts, expenses, and analytics.
- **Query Keys:** Strictly tenant-scoped: `["shop", shopId, "<resource>", params]`. Switching shops isolates cached pages automatically.

## 2. Zustand (Ephemeral UI & Temporary Workflow State)

- **Store:** `src/stores/setu-ui-store.ts` (`useSetuUiStore`).
- **Allowed:** `sidebarCollapsed`, `workspaceMode` (`ALL | PRINT | SETU`), `selectedCustomerId` (ID pointer only), `activeModal`, `billingDraftItems` (temporary UI cart), PDF editor operations, and print configuration state.
- **Forbidden:** Never mirror Firestore arrays (`customers`, `applications`, `transactions`) inside Zustand, and never store Aadhaar numbers, tracking tokens, or file bytes.

## 3. React Hook Form + Zod (Forms & Shared Validation)

- **Schemas:** Defined centrally in `src/lib/validation/setu.ts` (`z.infer`) and shared identically between client forms (`@hookform/resolvers/zod`) and server routes (`parseJsonBody`).
- **Reference Implementation:** `src/components/print-center/settings/staff-members-panel.tsx`.

## 4. Offline & Unstable Network Recovery

- `src/hooks/use-network-status.ts` tracks online/offline transitions (`navigator.onLine`).
- `src/lib/offline-drafts.ts` strips keys containing `aadhaar`, `token`, `password`, `secret`, `privatekey`, or `filebytes` before writing non-sensitive UI form drafts.
- Financial transactions and government application status changes never show as finalized offline—they require server confirmation with `idempotencyKey`.
