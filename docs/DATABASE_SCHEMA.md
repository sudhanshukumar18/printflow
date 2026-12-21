# PrintFlow Setu Edition — Firestore Database Schema

## 1. Existing Collections (Preserved & Extended)

- `shops/{shopId}`: Print center metadata (`name`, `slug`, `ownerId`, `upiId`, `paymentGateway`, `allowCustomerPostAcceptEdits`, subscription status). Extended for Setu configuration without breaking existing queries.
- `orders/{orderId}` (with `issues/`, `file_versions/`, `activity/` subcollections) & `order_items/{itemId}`: Print job state machine (`ALLOWED_STATUS_TRANSITIONS`), pricing breakdown, hashed tracking token (`trackingTokenHash`), and retention deadline (`retentionDeleteAt`).
- `users/{userId}`, `platform_config/{docId}`, `subscription_plans/{planId}`, `subscription_payments/{paymentId}`.

## 2. Setu Edition Collections (Multi-Tenant Isolated by `shopId`)

| Collection | Primary Fields | Access Model |
|---|---|---|
| `shopMembers/{shopId}_{emailHash}` | `shopId`, `userId`, `email`, `name`, `role` (`OWNER \| OPERATOR \| ACCOUNTANT`), `status` (`INVITED \| ACTIVE \| DISABLED`), `invitedBy`, `createdAt`, `updatedAt` | Server Admin SDK writes; scoped member/owner reads |
| `customers/{customerId}` | `shopId`, `name`, `phoneNormalized`, `address`, `notes`, `aadhaarLast4?`, `consentGivenAt?`, `isDeleted`, `createdAt`, `updatedAt` | Server writes; shop member reads |
| `services/{serviceId}` | `shopId`, `name`, `category`, `requiredDocuments[]`, `optionalDocuments[]`, `govFee`, `serviceCharge`, `estimatedDays`, `active` | Server writes; shop member reads |
| `applications/{applicationId}` | `shopId`, `applicationNumber`, `customerId`, `serviceId`, `status` (9 Setu workflow states), `portalReferenceNumber?`, `documentChecklist[]`, `certificateDocId?`, `govFee`, `serviceCharge`, `printCharges`, `totalAmount`, `paidAmount`, `submittedAt?`, `expectedCompletionAt?` | Server writes; shop member reads |
| `applicationStatusHistory/{historyId}` | `shopId`, `applicationId`, `fromStatus`, `toStatus`, `note`, `changedBy`, `createdAt` | Append-only via Server |
| `customerDocuments/{docId}` | `shopId`, `customerId`, `applicationIds[]`, `category`, `fileName`, `storagePath`, `mimeType`, `fileSize`, `consentRecordedAt`, `expiresAt?`, `retentionDeleteAt?`, `deletedAt?` | Server proxy ONLY (`allow read, write: if false` on client rules) |
| `receipts/{receiptId}` | `shopId`, `receiptNumber`, `customerId`, `applicationId?`, `orderId?`, `feeBreakdown`, `totalAmount`, `paidAmount`, `balanceDue`, `paymentMethod`, `issuedBy`, `createdAt` | Server writes; shop member reads |
| `transactions/{txId}` | `shopId`, `receiptId`, `customerId`, `type` (`PAYMENT \| REFUND`), `amount`, `method`, `idempotencyKey`, `recordedBy`, `createdAt` | Immutable append-only ledger |
| `expenses/{expenseId}` | `shopId`, `category`, `amount`, `description`, `date`, `recordedBy`, `createdAt` | Server writes; Owner/Accountant reads |
| `counters/{counterId}` & `tokens/{tokenId}` | `shopId`, `dateKey`, `tokenNumber`, `counterNumber`, `status`, `priority` | Server writes; public queue read |
| `auditLogs/{logId}` & `backgroundJobs/{jobKey}` | `shopId`, `actorId`, `action`, `requestId`, redacted `metadata`, `createdAt` / job lock & execution metrics | Strictly private (`allow read, write: if false` on client) |

## 3. Composite Indexes (`firestore.indexes.json`)

Composite indexes are explicitly defined in `firestore.indexes.json` for `orders`, `shopMembers`, `customers`, `services`, `applications`, `applicationStatusHistory`, `customerDocuments`, `receipts`, `transactions`, `expenses`, `tokens`, and `auditLogs`. Client order queries are capped (`limit(100)`).
