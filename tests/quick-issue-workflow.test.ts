import assert from "node:assert/strict";
import {
  applyCreateIssue,
  applyCustomerAttachmentUpload,
  applyCustomerRespond,
  applyOwnerIssueAction,
  buildBaselineActivity,
  buildBaselineVersions,
  buildPaymentProofStoragePath,
  buildVersionStoragePath,
  IssueOperationError,
  validateIssueFileUpload,
} from "../src/lib/issue-logic";
import { authorizeOrderActor, sanitizeOrderForPublic } from "../src/lib/server/issues";
import { ALLOWED_STATUS_TRANSITIONS } from "../src/lib/server/orders";
import { generateSecureToken, hashToken } from "../src/lib/server/auth";
import type { OrderFileVersion, OrderIssue, PrintOrder } from "../src/lib/types";

let passed = 0;
let total = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [PASS] ${name}`);
    passed++;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    console.error(`  ✗ [FAIL] ${name}: ${msg}`);
    process.exitCode = 1;
  }
}

function makeOrder(overrides: Partial<PrintOrder> = {}): PrintOrder {
  const rawToken = overrides.trackingToken || generateSecureToken();
  return {
    id: "ord_test_1",
    orderNumber: "PF1971",
    shopId: "center_owner_a",
    printCenterId: "center_owner_a",
    customerId: "cust_alice",
    customerName: "Alice",
    customerPhone: "9876543210",
    trackingTokenHash: hashToken(rawToken),
    status: "SUBMITTED",
    paymentStatus: "PENDING",
    paymentMethod: "UPI",
    subtotal: 20,
    serviceTotal: 0,
    deliveryFee: 0,
    totalAmount: 20,
    currency: "INR",
    files: [
      {
        fileId: "file_orig_1",
        fileName: "assignment.pdf",
        storagePath: "orders/PF1971/assignment.pdf",
        fileType: "application/pdf",
        pageCount: 5,
        fileSize: 2048,
      },
    ],
    createdAt: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

async function main() {
  console.log("\n=======================================================");
  console.log("   PRINTFLOW QUICK ISSUE & RE-UPLOAD TEST SUITE        ");
  console.log("=======================================================\n");

  const validToken = generateSecureToken();
  const baseOrder = makeOrder({ trackingToken: validToken });

  let orderState: PrintOrder = { ...baseOrder };
  let issuesState: OrderIssue[] = [];
  let versionsState: OrderFileVersion[] = [];

  await test("1. Owner flags a corrupt PDF (non-terminal ACTION_REQUIRED, preserves V1)", () => {
    const outcome = applyCreateIssue({
      order: orderState,
      existingIssues: issuesState,
      existingVersions: versionsState,
      type: "CORRUPT_PDF",
      category: "FILE",
      title: "Corrupt PDF",
      message: "Corrupt PDF – Please upload a valid PDF.",
      createdBy: "owner_a",
    });

    orderState = outcome.updatedOrder;
    issuesState = [outcome.newIssue];
    versionsState = outcome.initializedVersions;

    assert.equal(orderState.status, "ACTION_REQUIRED");
    assert.equal(orderState.hasActiveIssue, true);
    assert.equal(orderState.issueStatus, "OPEN");
    assert.equal(orderState.activeIssueId, outcome.newIssue.issueId);
    assert.equal(orderState.id, "ord_test_1");
    assert.equal(versionsState.length, 1);
    assert.equal(versionsState[0].label, "V1");
    assert.equal(versionsState[0].isActivePrintSource, true);
  });

  await test("2. Customer receives issue request via trackingToken and gets sanitized order", async () => {
    const actor = await authorizeOrderActor({
      order: orderState,
      authCtx: null,
      trackingToken: validToken,
      requireRole: "ANY",
    });
    assert.equal(actor.actorRole, "CUSTOMER");

    const sanitized = sanitizeOrderForPublic(orderState);
    assert.equal("trackingTokenHash" in sanitized, false);
    assert.equal(sanitized.status, "ACTION_REQUIRED");
    assert.equal(issuesState[0].status, "OPEN");
  });

  await test("3. Customer uploads corrected PDF -> stored as V2 without replacing V1", () => {
    const storagePath = buildVersionStoragePath(
      orderState.id,
      "ver_2",
      "assignment-fixed.pdf"
    );
    assert.equal(storagePath, "orders/ord_test_1/versions/ver_2/assignment-fixed.pdf");

    const outcome = applyCustomerAttachmentUpload({
      order: orderState,
      issue: issuesState[0],
      existingVersions: versionsState,
      attachment: {
        attachmentId: "att_2",
        kind: "CORRECTED_FILE",
        fileName: "assignment-fixed.pdf",
        storagePath,
        mimeType: "application/pdf",
        fileSize: 4096,
        pageCount: 5,
        versionId: "ver_2",
        uploadedAt: "2026-12-08T10:05:00.000Z",
      },
      customerId: "cust_alice",
      customerName: "Alice",
    });

    assert.ok(outcome.newVersion);
    assert.equal(outcome.newVersion.versionNumber, 2);
    assert.equal(outcome.newVersion.label, "V2");
    assert.equal(outcome.newVersion.reviewStatus, "PENDING_REVIEW");
    assert.equal(outcome.newVersion.isActivePrintSource, false);

    // Original file in order.files remains untouched
    assert.equal(outcome.updatedOrder.files?.[0].fileName, "assignment.pdf");

    orderState = outcome.updatedOrder;
    issuesState = [outcome.updatedIssue];
    versionsState = [...versionsState, outcome.newVersion];

    const respOutcome = applyCustomerRespond({
      order: orderState,
      issue: issuesState[0],
      message: "Uploaded fixed unlocked PDF.",
      expectedVersion: issuesState[0].version,
      respondedBy: "cust_alice",
    });

    orderState = respOutcome.updatedOrder;
    issuesState = [respOutcome.updatedIssue];
    assert.equal(orderState.status, "CUSTOMER_RESPONDED");
    assert.equal(orderState.issueStatus, "CUSTOMER_RESPONDED");
  });

  await test("4. Owner reviews corrected PDF and explicitly promotes V2 to active print source", () => {
    const reviewed = applyOwnerIssueAction({
      order: orderState,
      issue: issuesState[0],
      existingVersions: versionsState,
      action: "MARK_REVIEWED",
      ownerId: "owner_a",
    });
    issuesState = [reviewed.updatedIssue];
    assert.ok(issuesState[0].ownerReviewedAt);

    const approved = applyOwnerIssueAction({
      order: orderState,
      issue: issuesState[0],
      existingVersions: versionsState,
      action: "APPROVE_VERSION",
      versionId: "ver_2",
      ownerId: "owner_a",
    });

    orderState = approved.updatedOrder;
    issuesState = [approved.updatedIssue];
    for (const changed of approved.updatedVersions) {
      versionsState = versionsState.map((v) =>
        v.versionId === changed.versionId ? changed : v
      );
    }

    assert.equal(orderState.activePrintVersionId, "ver_2");
    assert.equal(versionsState.find((v) => v.versionNumber === 1)?.isActivePrintSource, false);
    assert.equal(versionsState.find((v) => v.versionNumber === 2)?.isActivePrintSource, true);
    assert.equal(versionsState.find((v) => v.versionNumber === 2)?.reviewStatus, "ACTIVE_PRINT");
  });

  await test("5 & 6. Owner resolves issue and accepts same order", () => {
    const resolved = applyOwnerIssueAction({
      order: orderState,
      issue: issuesState[0],
      existingVersions: versionsState,
      action: "RESOLVE",
      acceptOrder: true,
      resolutionNote: "V2 looks sharp and unlocked",
      ownerId: "owner_a",
    });

    orderState = resolved.updatedOrder;
    issuesState = [resolved.updatedIssue];

    assert.equal(issuesState[0].status, "RESOLVED");
    assert.equal(orderState.hasActiveIssue, false);
    assert.equal(orderState.issueStatus, "RESOLVED");
    assert.equal(orderState.activeIssueId, null);
    assert.equal(orderState.status, "ACCEPTED");
    assert.equal(orderState.id, "ord_test_1");
    assert.ok(orderState.acceptedAt);
  });

  await test("7. Customer submits payment proof -> keeps paymentStatus PENDING", () => {
    const payOrder = makeOrder({
      id: "ord_pay_1",
      orderNumber: "PF1972",
      status: "SUBMITTED",
      paymentStatus: "PENDING",
    });

    const created = applyCreateIssue({
      order: payOrder,
      existingIssues: [],
      existingVersions: [],
      type: "PAYMENT_PROOF_REQUIRED",
      category: "PAYMENT",
      title: "Payment Proof Required",
      message: "Payment Proof Required – Please upload your payment screenshot.",
      createdBy: "owner_a",
    });

    const proofPath = buildPaymentProofStoragePath(
      payOrder.id,
      "prf_1",
      "gpay.png"
    );
    assert.equal(proofPath, "orders/ord_pay_1/payment-proofs/prf_1/gpay.png");

    const uploadRes = applyCustomerAttachmentUpload({
      order: created.updatedOrder,
      issue: created.newIssue,
      existingVersions: created.initializedVersions,
      attachment: {
        attachmentId: "att_proof_1",
        kind: "PAYMENT_PROOF",
        fileName: "gpay.png",
        storagePath: proofPath,
        mimeType: "image/png",
        fileSize: 1024,
        uploadedAt: "2026-12-08T10:15:00.000Z",
      },
      customerId: "cust_alice",
    });

    const respRes = applyCustomerRespond({
      order: uploadRes.updatedOrder,
      issue: uploadRes.updatedIssue,
      upiRefNumber: "412988102394",
      respondedBy: "cust_alice",
    });

    assert.equal(respRes.updatedOrder.paymentStatus, "PENDING");
    assert.equal(respRes.updatedOrder.payment?.status, "PENDING");
    assert.equal(respRes.updatedOrder.payment?.screenshotEvidenceUrl, proofPath);
    assert.equal(respRes.updatedOrder.upiRefNumber, "412988102394");
  });

  await test("8 & 9. Owner requests 2nd correction & customer uploads multiple file versions (V1, V2, V3)", () => {
    const multiOrder = makeOrder({ id: "ord_multi_1", orderNumber: "PF1973" });
    const iss1 = applyCreateIssue({
      order: multiOrder,
      existingIssues: [],
      existingVersions: [],
      type: "MISSING_PAGES",
      category: "FILE",
      title: "Missing Pages",
      message: "Pages 6-10 missing",
      createdBy: "owner_a",
      issueId: "iss_1",
    });
    let versions = iss1.initializedVersions;

    const upV2 = applyCustomerAttachmentUpload({
      order: iss1.updatedOrder,
      issue: iss1.newIssue,
      existingVersions: versions,
      attachment: {
        attachmentId: "att_v2",
        kind: "CORRECTED_FILE",
        fileName: "v2.pdf",
        storagePath: buildVersionStoragePath("ord_multi_1", "ver_2", "v2.pdf"),
        mimeType: "application/pdf",
        fileSize: 3000,
        versionId: "ver_2",
        uploadedAt: "2026-12-08T10:20:00.000Z",
      },
      customerId: "cust_alice",
    });
    versions = [...versions, upV2.newVersion!];

    const resp1 = applyCustomerRespond({
      order: upV2.updatedOrder,
      issue: upV2.updatedIssue,
      message: "Added pages 6-8",
      respondedBy: "cust_alice",
    });

    // Owner requests 2nd correction while preserving iss_1
    const iss2 = applyCreateIssue({
      order: resp1.updatedOrder,
      existingIssues: [resp1.updatedIssue],
      existingVersions: versions,
      type: "MISSING_PAGES",
      category: "FILE",
      title: "Still Missing Pages 9-10",
      message: "Please include pages 9-10 too.",
      createdBy: "owner_a",
      issueId: "iss_2",
    });

    assert.ok(iss2.supersededIssue);
    assert.equal(iss2.supersededIssue?.issueId, "iss_1");
    assert.equal(iss2.supersededIssue?.status, "RESOLVED");
    assert.equal(iss2.newIssue.issueId, "iss_2");
    assert.equal(iss2.updatedOrder.issuesCount, 2);

    const upV3 = applyCustomerAttachmentUpload({
      order: iss2.updatedOrder,
      issue: iss2.newIssue,
      existingVersions: versions,
      attachment: {
        attachmentId: "att_v3",
        kind: "CORRECTED_FILE",
        fileName: "v3-complete.pdf",
        storagePath: buildVersionStoragePath("ord_multi_1", "ver_3", "v3-complete.pdf"),
        mimeType: "application/pdf",
        fileSize: 5000,
        versionId: "ver_3",
        uploadedAt: "2026-12-08T10:25:00.000Z",
      },
      customerId: "cust_alice",
    });
    versions = [...versions, upV3.newVersion!];

    assert.deepEqual(
      versions.map((v) => v.label),
      ["V1", "V2", "V3"]
    );
  });

  await test("10. Customer cannot access another customer's order", async () => {
    await assert.rejects(
      () =>
        authorizeOrderActor({
          order: baseOrder,
          authCtx: { userId: "cust_mallory", email: "mallory@example.com", isAdmin: false },
          trackingToken: "wrong_token_123",
          requireRole: "ANY",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.statusCode === 403
    );
  });

  await test("11. Owner cannot access another shop's order", async () => {
    await assert.rejects(
      () =>
        authorizeOrderActor({
          order: makeOrder({ printCenterId: "center_other_shop_xyz" }),
          authCtx: { userId: "owner_a", email: "a@shop.com", isAdmin: false },
          requireRole: "OWNER_OR_ADMIN",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.statusCode === 403
    );
  });

  await test("12. Customer cannot resolve an issue themselves (403 Forbidden)", async () => {
    await assert.rejects(
      () =>
        authorizeOrderActor({
          order: baseOrder,
          authCtx: { userId: "cust_alice", email: "alice@example.com", isAdmin: false },
          trackingToken: validToken,
          requireRole: "OWNER_OR_ADMIN",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.statusCode === 403
    );
  });

  await test("13. Rejects corrupted/disguised/empty/oversized uploads cleanly", () => {
    assert.throws(
      () =>
        validateIssueFileUpload({
          fileName: "fake.pdf",
          mimeType: "application/pdf",
          fileSize: 100,
          bytes: new TextEncoder().encode("NOT_A_PDF"),
          kind: "CORRECTED_FILE",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.code === "CORRUPTED_PDF"
    );

    assert.throws(
      () =>
        validateIssueFileUpload({
          fileName: "empty.pdf",
          mimeType: "application/pdf",
          fileSize: 0,
          kind: "CORRECTED_FILE",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.code === "EMPTY_FILE"
    );

    assert.throws(
      () =>
        validateIssueFileUpload({
          fileName: "script.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          fileSize: 500,
          kind: "PAYMENT_PROOF",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.code === "UNSUPPORTED_FILE_TYPE"
    );
  });

  await test("14. Concurrent / duplicate mutations rejected with 409 Conflict", () => {
    const freshOrder = makeOrder();
    const created = applyCreateIssue({
      order: freshOrder,
      existingIssues: [],
      existingVersions: [],
      type: "CORRUPT_PDF",
      category: "FILE",
      title: "Corrupt PDF",
      message: "Fix PDF",
      createdBy: "owner_a",
    });

    // Duplicate open issue creation blocked
    assert.throws(
      () =>
        applyCreateIssue({
          order: created.updatedOrder,
          existingIssues: [created.newIssue],
          existingVersions: created.initializedVersions,
          type: "CORRUPT_PDF",
          category: "FILE",
          title: "Corrupt PDF",
          message: "Fix PDF",
          createdBy: "owner_a",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.statusCode === 409
    );

    // Optimistic version mismatch blocked (stale expectedVersion)
    assert.throws(
      () =>
        applyCustomerRespond({
          order: created.updatedOrder,
          issue: { ...created.newIssue, version: 2 },
          expectedVersion: 1,
          message: "Fixed",
          respondedBy: "cust_alice",
        }),
      (err: unknown) => err instanceof IssueOperationError && err.statusCode === 409
    );
  });

  await test("15. Legacy orders without issue fields remain backward compatible", () => {
    const legacyOrder = makeOrder({
      status: "READY",
      pickupCode: "4829",
      acceptedAt: "2026-12-08T10:02:00.000Z",
      readyAt: "2026-12-08T10:10:00.000Z",
    });
    const versions = buildBaselineVersions(legacyOrder);
    const activity = buildBaselineActivity(legacyOrder);

    assert.equal(versions.length, 1);
    assert.equal(versions[0].isActivePrintSource, true);
    assert.ok(activity.some((e) => e.actionType === "ORDER_SUBMITTED"));
    assert.ok(activity.some((e) => e.actionType === "ORDER_READY"));
    assert.equal(ALLOWED_STATUS_TRANSITIONS["READY"].includes("COLLECTED"), true);
    assert.equal(ALLOWED_STATUS_TRANSITIONS["ACTION_REQUIRED"].includes("CUSTOMER_RESPONDED"), true);
  });

  console.log(`\n=======================================================`);
  console.log(`SUMMARY: ${passed}/${total} Tests Passed.`);
  console.log(`=======================================================\n`);
}

main();
