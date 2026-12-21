# Financial & Accounting Architecture

## 1. Core Financial Invariants

1. **Append-Only Ledger (`transactions`):** Never overwrite historical payments. Refunds, void adjustments, and reversals are separate records (`type: "REFUND"`) linked to the original `receiptId`.
2. **Server-Authoritative Totals:** Clients never submit final totals or remaining balances. Server services compute `totalAmount = govFee + serviceCharge + printingCharge + scanningCharge + otherCharge` and reconcile `paidAmount` and `balanceDue` inside Firestore transactions.
3. **Unique Per-Shop Receipt Numbers:** Allocated atomically via per-shop transaction counter (`RCP-{YYYY}-{seq}`).
4. **Idempotent Payment Capture:** `billingPaymentSchema` requires an `idempotencyKey` (`min 8 chars`), preventing double-charges on unstable Setu internet connections.
5. **Billed vs. Collected Distinction:** Reporting explicitly separates **Gross Billed** (all active non-cancelled receipts), **Gov Fees Pass-Through** (held/paid to portal), **Shop Net Service + Print Revenue**, and **Collected Cash/UPI** (`paidAmount` vs `outstandingBalance`).

## 2. Billing & Expenses Separation

- **Revenue Streams:** Split cleanly into `govFee`, `serviceCharge`, `printingCharge`, `scanningCharge`, and `otherCharge` (validated via `calculateTrustedQuote()` for print items).
- **Expenses (`expenses`):** Tracked per `shopId` (`ELECTRICITY`, `INTERNET`, `PAPER`, `INK_TONER`, `SALARY`, `MAINTENANCE`, `OTHER`) validated by `expenseCreateSchema`.
- **Net Shop Profit Estimate:** `(Service Charge + Printing + Scanning + Other Collected) - Total Shop Expenses` (excluding government portal pass-through fees so profit figures are never artificially inflated).
