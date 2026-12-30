import { describe, expect, it } from "vitest";
import {
  buildSetuWhatsAppUrl,
  calculateSetuFeeBreakdown,
  canSafelyDeleteCustomer,
  DEFAULT_SETU_SERVICE_CATALOG,
  isValidApplicationTransition,
  reconcileReceiptStatus,
} from "@/lib/setu-logic";
import {
  applicationCreateSchema,
  billingPaymentSchema,
  customerCreateSchema,
  receiptCreateSchema,
  vaultMetadataSchema,
} from "@/lib/validation/setu";

describe("Setu Application Status State Machine", () => {
  it("allows valid application progression", () => {
    expect(isValidApplicationTransition("DRAFT", "DOCUMENTS_PENDING")).toBe(true);
    expect(isValidApplicationTransition("DOCUMENTS_PENDING", "READY_TO_SUBMIT")).toBe(true);
    expect(isValidApplicationTransition("READY_TO_SUBMIT", "SUBMITTED")).toBe(true);
    expect(isValidApplicationTransition("SUBMITTED", "UNDER_PROCESSING")).toBe(true);
    expect(isValidApplicationTransition("UNDER_PROCESSING", "APPROVED")).toBe(true);
    expect(isValidApplicationTransition("APPROVED", "COMPLETED")).toBe(true);
  });

  it("blocks invalid status jumps and terminal transitions", () => {
    expect(isValidApplicationTransition("DRAFT", "COMPLETED")).toBe(false);
    expect(isValidApplicationTransition("SUBMITTED", "COMPLETED")).toBe(false);
    expect(isValidApplicationTransition("COMPLETED", "DRAFT")).toBe(false);
    expect(isValidApplicationTransition("CANCELLED", "SUBMITTED")).toBe(false);
    expect(isValidApplicationTransition("APPROVED", "APPROVED")).toBe(false);
  });
});

describe("Setu Billing, Reconciliation & Customer Safeguards", () => {
  it("separates government pass-through fees from shop net revenue", () => {
    const breakdown = calculateSetuFeeBreakdown({
      govFee: 100,
      serviceCharge: 50,
      printingCharge: 20,
      scanningCharge: 10,
      otherCharge: 5,
    });
    expect(breakdown.shopRevenue).toBe(85);
    expect(breakdown.totalAmount).toBe(185);
  });

  it("reconciles unpaid, partial, paid, and refunded receipts accurately", () => {
    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 0, refundedAmount: 0 })
    ).toEqual({ netCollected: 0, balanceDue: 170, status: "UNPAID" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 100, refundedAmount: 0 })
    ).toEqual({ netCollected: 100, balanceDue: 70, status: "PARTIAL" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 170, refundedAmount: 0 })
    ).toEqual({ netCollected: 170, balanceDue: 0, status: "PAID" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 100, refundedAmount: 100 })
    ).toEqual({ netCollected: 0, balanceDue: 170, status: "REFUNDED" });
  });

  it("prevents customer deletion when active applications remain", () => {
    expect(canSafelyDeleteCustomer(0)).toBe(true);
    expect(canSafelyDeleteCustomer(1)).toBe(false);
  });

  it("builds valid Indian click-to-WhatsApp notification links", () => {
    const url = buildSetuWhatsAppUrl({
      phone: "9876543210",
      shopName: "Jitesh Setu",
      customerName: "Suresh",
      serviceName: "Income Certificate",
      applicationNumber: "SETU-2026-0001",
      template: "COMPLETED",
    });
    expect(url).toContain("https://wa.me/919876543210?text=");
    expect(url).toContain("Income%20Certificate");
  });

  it("ships complete default Indian Setu catalog categories", () => {
    expect(DEFAULT_SETU_SERVICE_CATALOG.length).toBeGreaterThanOrEqual(11);
  });
});

describe("Setu Phase 3 Zod Validation Schemas", () => {
  it("enforces explicit citizen consent in vault metadata", () => {
    expect(
      vaultMetadataSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        category: "AADHAAR",
        label: "Aadhaar Front",
        consentAccepted: false,
      }).success
    ).toBe(false);

    expect(
      vaultMetadataSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        category: "AADHAAR",
        label: "Aadhaar Front",
        consentAccepted: true,
        retentionDays: 60,
      }).success
    ).toBe(true);
  });

  it("requires idempotency key on billing transactions and rejects malformed Aadhaar", () => {
    expect(
      billingPaymentSchema.safeParse({
        shopId: "center_001",
        receiptId: "rcp_1",
        customerId: "cust_1",
        idempotencyKey: "short",
        amount: 50,
        method: "CASH",
      }).success
    ).toBe(false);

    expect(
      customerCreateSchema.safeParse({
        shopId: "center_001",
        name: "Test Citizen",
        phone: "9876543210",
        aadhaarLast4: "123456789012",
      }).success
    ).toBe(false);

    expect(
      applicationCreateSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        serviceId: "gsvc_1",
      }).success
    ).toBe(true);

    expect(
      receiptCreateSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        govFee: 34,
        serviceCharge: 66,
      }).success
    ).toBe(true);
  });
});

describe("Setu Core API Routes Reject Unauthenticated Callers", () => {
  it("rejects anonymous access across all Setu Phase 3 endpoints (401)", async () => {
    const [
      custRes,
      svcRes,
      appRes,
      statusRes,
      vaultListRes,
      vaultViewRes,
      billingRes,
      txRes,
      expRes,
    ] = await Promise.all([
      (await import("@/app/api/setu/customers/route")).GET(
        new Request("http://localhost:3000/api/setu/customers?shopId=center_001")
      ),
      (await import("@/app/api/setu/services/route")).GET(
        new Request("http://localhost:3000/api/setu/services?shopId=center_001")
      ),
      (await import("@/app/api/setu/applications/route")).GET(
        new Request("http://localhost:3000/api/setu/applications?shopId=center_001")
      ),
      (await import("@/app/api/setu/applications/status/route")).POST(
        new Request("http://localhost:3000/api/setu/applications/status", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            applicationId: "app_1",
            toStatus: "SUBMITTED",
          }),
        })
      ),
      (await import("@/app/api/setu/vault/route")).GET(
        new Request("http://localhost:3000/api/setu/vault?shopId=center_001")
      ),
      (await import("@/app/api/setu/vault/[docId]/view/route")).GET(
        new Request("http://localhost:3000/api/setu/vault/vdoc_1/view?shopId=center_001"),
        { params: Promise.resolve({ docId: "vdoc_1" }) }
      ),
      (await import("@/app/api/setu/billing/route")).GET(
        new Request("http://localhost:3000/api/setu/billing?shopId=center_001")
      ),
      (await import("@/app/api/setu/billing/transactions/route")).POST(
        new Request("http://localhost:3000/api/setu/billing/transactions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            receiptId: "rcp_1",
            customerId: "cust_1",
            idempotencyKey: "key_12345678",
            amount: 50,
            method: "CASH",
          }),
        })
      ),
      (await import("@/app/api/setu/expenses/route")).GET(
        new Request("http://localhost:3000/api/setu/expenses?shopId=center_001")
      ),
    ]);

    for (const r of [
      custRes,
      svcRes,
      appRes,
      statusRes,
      vaultListRes,
      vaultViewRes,
      billingRes,
      txRes,
      expRes,
    ]) {
      expect(r.status).toBe(401);
    }
  });
});
